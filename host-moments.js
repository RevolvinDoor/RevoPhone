// 朋友圈, tavern side. Posts, reactions and replies are generated separately from the story with the tavern's connected
// model (generateRaw), like phone chat replies; nothing is written into the story. Pictures go through the drawing
// queue and only when they are free (NovelAI's free tier); others wait for the user to ask.
import {buildMomentsRequest, parseMoments, storyLines, MOMENTS_LIMITS} from './core/moments.js';
import {getActiveChatKey} from './host-tt.js';
import {storyVisit, checkVisit} from './core/story-scope.js';
import {publicMoment, inMomentChat, momentReaders, allowsReader} from './core/moment-audience.js';
import {inSpace, activeChatPreset, cleanTagged} from './core/chat.js';
import {worldInfoFor, loreOptions} from './host-lore.js';
import {pictureInputs, photoCast, photoTags} from './core/draw.js';

export function createMomentsHost({context, settings, backend, notice, memory = null}) {
  // 记忆: what each of them talked about with the user in private (written-up layers only).
  const remembered = names => memory ? memory.aboutPeople(names).catch(() => '') : Promise.resolve('');
  let busy = null, busyKey, since = 0;

  const userName = () => context()?.name1 || '我';
  const userPersona = () => String(context()?.powerUserSettings?.persona_description || '').slice(0, 1500);
  function card(name) {
    const c = context()?.characters?.find(ch => ch?.name === name);
    if (!c) return '';
    return [c.description, c.personality && '性格：' + c.personality].filter(Boolean).join('\n')
      .replaceAll('{{char}}', name).replaceAll('{{user}}', userName()).slice(0, 1500);
  }
  /** Everyone who can post: story roles first, then manual contacts, at most MOMENTS_LIMITS.people. */
  const people = () => backend.crowd().slice(0, MOMENTS_LIMITS.people).map(c => ({name: c.name, persona: c.persona, card: c.persona ? '' : card(c.name)}));
  const emit = extra => backend.emit('moments', {busy: !!busy, ...extra});
  /** 世界书 for these people: scanned over their names, the recent story and the posts in question. */
  const lore = (preset, crowd, story, texts) => preset.lore === false ? Promise.resolve('') : worldInfoFor(context, {...loreOptions(preset), report: (...args) => backend.reportDiagnostic?.(...args), persona: userPersona(), characters: crowd.map(p => p.persona || p.card).join('\n'),
    texts: [crowd.map(p => p.name).join('、'), ...story.map(r => `${r.name}: ${r.text}`), ...texts]});

  /** One model request at a time; the phone shows it as busy. */
  function run(kind, task, target = []) {
    // Never return another post's (possibly private) result to a concurrent caller.
    const visit = storyVisit(backend), key = JSON.stringify([visit,kind,...target]);
    if (busy) return key === busyKey ? busy : Promise.reject(Error('朋友圈正在处理其他请求，请稍后再试'));
    busyKey = key;
    const check = () => checkVisit(backend,visit);
    busy = (async () => {
      const ctx = context();
      check();
      return task(ctx,check);
    })().finally(() => { busy = null; emit({kind}); });
    emit({kind});
    return busy;
  }
  async function ask(ctx, request) {
    const text = await backend.generateText(ctx, {prompt: request, trimNames: false});
    return cleanTagged(String(text || ''), activeChatPreset(settings().chat).cleanTags);
  }
  const base = () => {
    const s = settings(), preset = activeChatPreset(s.chat), crowd = people();
    if (!crowd.length) throw Error('还没有能发朋友圈的人：先在角色 App 里添加角色，或在聊天里添加联系人');
    return {s, preset, crowd, user: userName(), names: crowd.map(p => p.name)};
  };

  /** New posts from the characters. auto: made by the story counter, not by the user. */
  function refresh({auto = false} = {}) {
    return run('refresh', async (ctx,check) => {
      const space = backend.cardKey(), {s, preset, crowd, user, names} = base();
      const recent = (await backend.moments.list()).filter(p => publicMoment(p) && inSpace(p, backend.here())).slice(0, 6);
      check();
      const story = storyLines(ctx.chat, preset, user);
      const earlierStory = memory?.recallStory
        ? await memory.recallStory(names.join(' '), {recentCount: preset.context})
        : (memory?.storyMemory() || '');
      check();
      const request = buildMomentsRequest({prompts: settings().promptRules, preset, earlier: earlierStory, mode: 'posts', people: crowd, story, user, userPersona: userPersona(), recent, images: s.moments.images, memory: await remembered(crowd.map(p => p.name)), lore: await lore(preset, crowd, story, recent.map(p => `${p.author}: ${p.text}`))});
      check();
      const found = parseMoments(await ask(ctx, request), {names, user, mode: 'posts'});
      check();
      if (!found.posts.length) throw Error('这次没有收到新动态，可以再刷新一次');
      const posts = await backend.momentsMutate(() => backend.moments.add(found.posts.map(p => ({...p, space, source: auto ? 'auto' : 'manual', imageState: p.imageTags && s.moments.images ? 'waiting' : undefined})), check));
      check();
      for (const post of posts) if (post.imageTags && s.moments.images) drawImage(post.id).catch(() => {});
      return posts;
    });
  }
  // Only direct interactions have a known audience. Public refreshes must never quote restricted posts.
  const react = postId => interact('react',postId);
  const reply = (postId,commentId) => interact('reply',postId,commentId);
  function interact(mode,postId,commentId) {
    return run(mode, async (ctx,check) => {
      const post = await backend.moments.get(postId);
      check();
      if (!post || !inSpace(post,backend.here()) || !inMomentChat(backend,post)) throw Error('当前聊天中找不到这条动态');
      const restricted = !publicMoment(post);
      const readers = () => momentReaders(backend).filter(r=>r.name!==userName() && allowsReader(post.audience,r)).slice(0,MOMENTS_LIMITS.people);
      const crowd = restricted ? readers() : people();
      if (!crowd.length) {
        if (restricted) return null;
        throw Error('还没有能发朋友圈的人：先在角色 App 里添加角色，或在聊天里添加联系人');
      }
      const comment = mode==='reply' && post.comments.find(c=>c.id===commentId);
      if (mode==='reply' && !comment) throw Error('这条评论已经不在了');
      const snapshot = JSON.stringify(crowd);
      const verify = row => {
        check();
        if (restricted && (!inMomentChat(backend,post) || getActiveChatKey(context,backend.cardKey())!==backend.activeChatKey ||
            JSON.stringify(readers())!==snapshot)) throw Error('聊天或可见人员已变化，已取消互动');
        if (row && (JSON.stringify(row.audience)!==JSON.stringify(post.audience) || row.text!==post.text ||
            (commentId && !row.comments.some(c=>c.id===commentId && c.text===comment.text)))) throw Error('动态或评论已变化');
      };
      const names = crowd.map(p=>p.name), user = userName(), preset = activeChatPreset(settings().chat);
      if (restricted && comment?.to && comment.to!=='me' && !names.includes(comment.to)) return null;
      verify();
      const story = storyLines(ctx.chat, preset, user);
      // Keep restricted text out of auxiliary searches and world-book scans.
      const query = restricted ? names.join(' ') : post.text+' '+(comment ? comment.text : names.join(' '));
      const earlier = memory?.recallStory ? await memory.recallStory(query,{recentCount:preset.context}) : (memory?.storyMemory() || '');
      check();
      const memories = await remembered(names);
      check();
      const info = await lore(preset,crowd,story,restricted ? [] : comment ? [post.text,comment.text] : [post.text]);
      if (restricted) {
        const latest = await backend.moments.get(postId);
        if (!latest || JSON.stringify(latest)!==JSON.stringify(post)) throw Error('动态已变化，已取消互动');
      }
      verify();
      const request = buildMomentsRequest({prompts:settings().promptRules,preset,earlier,mode,people:crowd,story,user,
        userPersona:userPersona(),post,comment,memory:memories,lore:info});
      const found = parseMoments(await ask(ctx,request),{names,user,mode});
      verify();
      const result = await backend.momentsMutate(()=>backend.moments.react(postId,comment ? {comments:found.comments} : found,verify));
      check();
      return result;
    }, [postId,commentId]);
  }

  /**
   * Draws a post's picture. Without allowPaid, only when NovelAI's free tier covers it. tags: changed tags (改提示词再画),
   * kept for the next time. The pictures drawn before stay as its versions.
   */
  async function drawImage(postId, {allowPaid = false, tags = ''} = {}) {
    const check = row => { if (!publicMoment(row)) throw Error('不能为受限动态生成配图'); };
    const set = patch => backend.momentsMutate(() => backend.moments.setImage(postId, patch, check));
    if (String(tags).trim()) await set({imageTags: String(tags).trim()});
    const post = await backend.moments.get(postId);
    check(post);
    if (!post?.imageTags) throw Error('这条动态没有配图描述');
    if (!backend.drawReady()) { await set({imageState: 'failed', imageNote: backend.drawMissing()}); return null; }
    try {
      // The saved looks of who the picture shows: the people the post names, else the poster (a selfie).
      const names = [...settings().routes.map(r => r.name), userName()], drawn = photoTags({text: post.text, tags: post.imageTags, owner: post.author, names});
      const cast = photoCast({text: post.text, tags: drawn, owner: post.author, names});
      const input = pictureInputs(settings(), {prompt: drawn, characters: cast}, '');
      await set({imageState: 'waiting', imageNote: ''});
      const result = await backend.generateImage({...input, allowPaid, name: `朋友圈-${post.author}`, key: `moments:${postId}`, label: `朋友圈 · ${post.author}`});
      const now = await backend.moments.get(postId);
      await set({photoId: result.photoId, imageVersions: [...(now?.imageVersions || []), now?.photoId, result.photoId].filter(Boolean), imageState: 'done', imageNote: ''});
      return result.photoId;
    } catch (error) {
      await set({imageState: 'failed', imageNote: error.code === 'PAID' ? backend.paidPrompt().note : error.message});
      throw error;
    }
  }

  /** Counts finished story replies; every `every` of them the characters may post, up to `dailyMax` a day. */
  async function storyReplied() {
    const m = settings().moments;
    if (!m.auto) { since = 0; return; }
    if (++since < m.every || busy) return;
    since = 0;
    try {
      const visit = storyVisit(backend);
      if (await backend.moments.autoToday() >= m.dailyMax) return;
      checkVisit(backend,visit);
      const posts = await refresh({auto: true});
      if (posts?.length) notice(`${posts.map(p => p.author).join('、')} 发了朋友圈`);
    } catch { /* A failed automatic post is not worth interrupting the story. */ }
  }

  return {refresh, react, reply, drawImage, storyReplied, busy: () => !!busy};
}
