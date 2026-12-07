import {pickVnPortrait,vnTagList} from './core/vn-portraits.js';
import {NARRATOR} from './core/narration.js';
import {tagTextAnswer} from './core/draw.js';
import {effectiveEntityView,getEntity,resolveLineRoute} from './core/xeno.js';
import {hasVoiceForRoute} from './core/player.js';
// Read the host's rendered message, after regex filters and markdown processing.
const IGNORE = 'button,input,textarea,select,script,style,template,iframe,pre,[data-sttts-owned="lint"],[role="button"],[data-sttts-wave]';
const BLOCK = new Set(['P','DIV','LI','BLOCKQUOTE','SECTION','H1','H2','H3','H4','HR']);

function visible(el) {
  if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
  const style = el.ownerDocument.defaultView.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.visibility !== 'collapse'
    && style.contentVisibility !== 'hidden' && style.opacity !== '0';
}

function pictureSource(img) {
  const source = img.currentSrc || img.getAttribute('src') || img.getAttribute('data-src');
  if (!source) return '';
  try {
    const url = new URL(source,img.baseURI);
    return ['https:','http:','blob:'].includes(url.protocol) || /^data:image\/(?:png|jpeg|webp|gif|avif);base64,/i.test(source)
      ? url.href : '';
  } catch { return ''; }
}

const compact = text => String(text || '').replace(/\s+/g,' ').trim();
const QUOTES = {'“':'”','「':'」','『':'』','"':'"'};
function dialogueText(text) {
  const value = compact(text);
  return value.length>1 && QUOTES[value[0]] && value.endsWith(QUOTES[value[0]]) ? value.slice(1,-1).trim() : value;
}

function tavernBackground(doc) {
  for (const id of ['bg_custom','bg1']) {
    const el = doc.getElementById(id);
    if (!el || !visible(el)) continue;
    const {backgroundImage,backgroundSize,backgroundPosition,backgroundRepeat} = doc.defaultView.getComputedStyle(el);
    if (backgroundImage !== 'none' && backgroundImage && !/\b__transparent\.png\b/.test(backgroundImage)) {
      return {backgroundImage,backgroundSize,backgroundPosition,backgroundRepeat};
    }
  }
}

const displayName = card => card?.name || card?.data?.name || '';
function tavernCast(ctx) {
  const cards = ctx?.characters || [];
  if (!ctx?.groupId) {
    const card = cards[ctx?.characterId];
    return card ? [card] : [];
  }
  const group = ctx.groups?.find(row=>String(row.id)===String(ctx.groupId));
  return (group?.members || []).map(avatar=>cards.find(card=>card?.avatar===avatar)).filter(Boolean);
}

export function vnTavernNames(ctx) {
  return tavernCast(ctx).map(displayName).filter(Boolean);
}

function appearanceData(ctx,state,cardKey,name) {
  const xeno = state.xeno;
  const saved = xeno.vnSprites?.find(row=>row.card===cardKey && row.name===name)?.base;
  const role = state.routes.find(row=>row.name===name);
  const entity = getEntity(xeno,name) || (name==='主角' ? xeno.protagonist : null);
  const view = xeno.enabled && entity ? effectiveEntityView(xeno,entity,{forDrawing:true}) : entity;
  const current = [view?.gender==='男' ? '1boy' : view?.gender==='女' ? '1girl' : '',view?.appearance,view?.bodyBuild]
    .filter(Boolean).join(', ');
  const listed = (ctx?.characters || []).filter(card=>displayName(card)===name);
  const active = tavernCast(ctx).find(card=>displayName(card)===name);
  const card = active || (listed.length===1 ? listed[0] : null);
  const isUser = entity===xeno.protagonist || name===ctx?.name1;
  const description = isUser ? ctx?.powerUserSettings?.persona_description : card?.description || card?.data?.description;
  const source = saved ? '已保存的基础外貌词' : role?.appearance ? '角色 App 的外貌' : current ? '当前角色外观'
    : description ? (isUser ? '酒馆玩家设定' : '酒馆角色卡') : role?.persona ? '角色 App 的人物设定' : '';
  return {base:saved || role?.appearance || current,source,current,description,role};
}

export function vnAppearancePreview(ctx,state,cardKey,name) {
  const {base,source} = appearanceData(ctx,state,cardKey,name);
  return {base,source};
}

export async function extractVnAppearanceTags(ctx,backend,name,draft,signal) {
  const {base,current,description,role} = appearanceData(ctx,backend.cardState(),backend.cardKey(),name);
  const content = [[draft || base,1800],[current,1400],[role?.appearance,1400],[description,5000],[role?.persona,1500]]
    .map(([value,limit])=>String(value || '').trim().slice(0,limit)
      .replace(/\{\{char\}\}/gi,()=>name).replace(/\{\{user\}\}/gi,()=>ctx?.name1 || '玩家')).filter(Boolean);
  const sources = [...new Set(content)];
  if (!sources.length) throw Error('没有找到这个角色的外貌资料，请先填一段外貌描述');
  const reply = await backend.generateText(ctx,{signal,plainText:true,trimNames:false,responseLength:260,prompt:[
    {role:'system',content:'只提取指定角色的稳定外貌。保留明确写出的发型、发色、瞳色、脸部特征、肤色、体态和可见的固定特征。资料冲突时优先使用前面的来源。只输出逗号分隔的英文绘图 tag，比如 silver hair, green eyes, freckles。不要输出姓名、身份、性格、服装、动作、场景、画风、解释或完整句子。资料没有具体外貌时只输出 NONE。'},
    {role:'user',content:'目标角色：'+name+'\n\n'+sources.join('\n\n')}
  ]});
  const tags = vnTagList(tagTextAnswer(reply)).split(', ').filter(tag=>tag && !/^(?:none|unknown|n\/a)$/i.test(tag)).join(', ');
  if (!tags || tags.length>1800) throw Error('没有取得可用的英文外貌 Tag，请补充外貌资料或手动填写');
  return tags;
}

export function visibleStoryPages(box,{id,speaker='',lines=[],marker}={}) {
  for (let el=box; el; el=el.parentElement) if (!visible(el)) return [];
  const pages = [];
  const byText = new Map();
  if (!speaker) for (const line of lines) {
    const value = dialogueText(line.translation || line.text);
    if (value) byText.set(value,byText.has(value) ? null : line);
  }
  let text = '';
  const flush = () => {
    const display = text.trim();
    if (display) {
      // Without wave markers, only associate an exact, unambiguous line. Synthesize the visible words in that case.
      const value = dialogueText(display), match = byText.get(value);
      pages.push({id,text:display,speaker:match?.role || speaker,audio:match
        ? {...match,text:value} : {role:NARRATOR,narration:true,text:display,translation:display}});
    }
    text = '';
  };
  function walk(node, utterance = false) {
    if (node.nodeType === 3) { text += node.nodeValue; return; }
    if (node.nodeType !== 1 || !visible(node)) return;
    if (node.matches(IGNORE)) {
      if (node.matches('button.sttts-pic-zoom') && node.closest('[data-sttts-pic]')?.dataset.stttsToken === marker) {
        for (const image of node.querySelectorAll('img')) walk(image,utterance);
      }
      return;
    }
    if (node.tagName === 'DETAILS' && !node.open) return;
    if (node.tagName === 'BR') { text += '\n'; return; }
    if (!utterance && node.dataset.stttsToken === marker && node.hasAttribute('data-sttts-line')) {
      const line = lines[Number(node.dataset.stttsLine)];
      const translation = node.querySelector('[data-sttts-translation]');
      if (line && translation) {
        flush();
        walk(translation,true);
        if (compact(text)) pages.push({id,text:text.trim(),speaker:line.role || speaker,
          audio:dialogueText(text)===dialogueText(line.translation || line.text) ? line : null});
        text = '';
        return;
      }
    }
    if (node.tagName === 'IMG') {
      if (utterance) return;
      const image = pictureSource(node);
      if (image) { flush(); pages.push({id,image}); }
      return;
    }
    if (BLOCK.has(node.tagName) && !utterance) flush();
    for (const child of node.childNodes) walk(child,utterance);
    if (BLOCK.has(node.tagName) && !utterance) flush();
  }
  walk(box); flush();
  return pages;
}

const canVoice = (state,line) => hasVoiceForRoute(state,resolveLineRoute(state,line));

function selectedNarrator(state,card) {
  const voices = state.narration.vnVoices;
  return voices && Object.hasOwn(voices,card) ? voices[card] : '';
}

export function vnVoiceLine(state,card,page) {
  const line = page.audio;
  if (!line) return null;
  if (!line.narration && canVoice(state,line)) return line;
  const id = selectedNarrator(state,card);
  const role = state.routes.find(row=>row.id===id);
  const narrated = {role:role?.name,narration:true,emotion:'calm',text:page.text,translation:page.text};
  if (role && canVoice(state,narrated)) return narrated;
  throw Error('请在小手机「视觉小说」中选择已配置音色的旁白角色');
}

export function createVisualNovel({doc = document, context, backend, messageLines, onVoiceStart, marker, notice}) {
  let closeStage;
  function narrators(state,card) {
    return {selected:selectedNarrator(state,card),roles:state.routes.filter(role=>canVoice(state,{role:role.name}))
      .map(({id,name})=>({id,name}))};
  }
  function selectNarrator(id) {
    const state = backend.cardState(), card = backend.cardKey();
    if (id && !narrators(state,card).roles.some(role=>role.id===id)) throw Error('请先为该角色配置音色');
    const vnVoices = {...state.narration.vnVoices,[card]:id};
    if (!id) delete vnVoices[card];
    backend.saveNarration({vnVoices});
  }
  function floors() {
    const ctx = context(), chat = ctx?.chat || [];
    const generating = ctx?.streamingProcessor?.isFinished===false || ctx?.isGenerating===true || ctx?.is_generating===true;
    return [...doc.querySelectorAll('#chat .mes[mesid] .mes_text')].flatMap(box=>{
      const id = Number(box.closest('[mesid]').getAttribute('mesid')), message = chat[id];
      if (!message || message.is_system || box.querySelector('textarea')) return [];
      if (generating && !message.is_user && id===chat.length-1) return [];
      const lines = message.is_user ? [] : messageLines({raw:message.mes || ''});
      const pages = visibleStoryPages(box,{id,lines,marker,speaker:message.is_user ? message.name || context()?.name1 : ''});
      return pages.length ? [{id,box,name:message.name || '',pages}] : [];
    });
  }

  function open(from) {
    const entries = floors();
    if (!entries.length) throw Error('当前聊天没有已显示的正文楼层');
    const index = from === 'first' ? 0 : from == null || from === 'latest' ? entries.length-1 : entries.findIndex(row=>row.id===Number(from));
    if (index < 0) throw Error('该楼层没有可播放正文');
    closeStage?.();
    const pages = entries.slice(index).flatMap(row=>row.pages);
    const state = backend.cardState();
    const card = backend.cardKey();
    const background = tavernBackground(doc);
    const sprites = new Map((state.xeno.vnSprites || []).filter(row=>row.card===card).map(row=>[row.name,row]));
    const portraits = new Map([state.xeno.protagonist,...state.xeno.targets].filter(row=>row.name && row.portraitData)
      .map(row=>[row.name,row.portraitData]));
    const dialog = doc.createElement('dialog');
    dialog.className = 'sttts-vn';
    dialog.setAttribute('aria-label','视觉小说');
    dialog.innerHTML = `<div class="sttts-vn-backdrop" aria-hidden="true"></div>
      <header><span data-vn-floor></span><button type="button" data-vn-close>退出</button></header>
      <div class="sttts-vn-canvas"><img data-vn-picture alt="正文插图" hidden><img data-vn-sprite alt="角色立绘" hidden></div>
      <section class="sttts-vn-caption" aria-live="polite"><strong data-vn-speaker></strong><p data-vn-text></p></section>
      <nav aria-label="视觉小说翻页"><button type="button" data-vn-prev>上一页</button>
      <div class="sttts-vn-voice"><button type="button" data-vn-audio>播放语音</button><small data-vn-voice-status role="status"></small></div>
      <button type="button" data-vn-next>下一页</button></nav>`;
    const find = selector => dialog.querySelector('[data-vn-'+selector+']');
    const backdrop = dialog.querySelector('.sttts-vn-backdrop');
    if (background) Object.assign(backdrop.style,background);
    const urls = new Map();
    const player = backend.player;
    const audio = find('audio'), voiceStatus = find('voice-status');
    let cursor = 0, ticket = 0, voiceEpoch = null, unsubscribe;
    function showVoice(state) {
      audio.textContent = state && !['idle','error'].includes(state.phase) ? '停止语音' : '播放语音';
      voiceStatus.textContent = state?.message || '';
    }
    function playback(state) {
      if ((state.type && state.type!=='playback') || voiceEpoch===null) return;
      if (player.epoch!==voiceEpoch) {voiceEpoch=null;showVoice();return;}
      if (['idle','error'].includes(state.phase)) voiceEpoch = null;
      showVoice(state);
    }
    function stopAudio() {
      const owned = voiceEpoch!==null && player.epoch===voiceEpoch;
      voiceEpoch = null;
      if (owned) player.stop();
      showVoice();
    }
    function close(restore = true) {
      if (closeStage !== close) return;
      closeStage = null;
      unsubscribe?.();
      stopAudio();
      for (const url of urls.values()) URL.revokeObjectURL(url);
      dialog.close(); dialog.remove();
      if (restore) entries.find(row=>row.id===pages[cursor].id)?.box.scrollIntoView({block:'center'});
    }
    async function draw(delta = 0) {
      const next = Math.max(0,Math.min(pages.length-1,cursor+delta));
      if (delta && next===cursor) return;
      cursor = next;
      const page = pages[cursor], aim = ++ticket;
      stopAudio();
      find('floor').textContent = '第 '+page.id+' 楼 · '+(cursor+1)+' / '+pages.length;
      find('speaker').textContent = page.speaker || '';
      find('text').textContent = page.text || '';
      dialog.querySelector('.sttts-vn-caption').hidden = !page.text;
      find('prev').disabled = !cursor;
      find('next').textContent = cursor === pages.length-1 ? '完成' : '下一页';
      audio.hidden = !page.audio;
      find('picture').hidden = !page.image;
      if (page.image) find('picture').src = page.image;
      else find('picture').removeAttribute('src');
      if (!background) {
        const bg = pages.slice(0,cursor+1).findLast(row=>row.image)?.image;
        backdrop.classList.toggle('soft',Boolean(bg));
        backdrop.style.backgroundImage = bg ? 'url('+JSON.stringify(bg)+')' : '';
      }
      const sprite = find('sprite');
      sprite.hidden = true; sprite.removeAttribute('src');
      if (!page.speaker) return;
      const portrait = sprites.get(page.speaker);
      let url;
      for (const id of new Set([pickVnPortrait(portrait,page.text),portrait?.photo].filter(Boolean))) {
        url = urls.get(id);
        if (!url) {
          const photo = await backend.library.getPhoto(id).catch(()=>null);
          if (closeStage !== close || aim !== ticket) return;
          if (photo?.blob) { url = URL.createObjectURL(photo.blob); urls.set(id,url); }
        }
        if (url) break;
      }
      url ||= portraits.get(page.speaker);
      const face = context()?.characters?.find(row=>row.name===page.speaker)?.avatar;
      if (!url && face && face!=='none') url = '/thumbnail?type=avatar&file='+encodeURIComponent(face);
      if (url && closeStage===close && aim===ticket) { sprite.src = url; sprite.alt = page.speaker+'的立绘'; sprite.hidden = false; }
    }
    const next = () => cursor === pages.length-1 ? close() : draw(1);
    find('close').onclick = () => close();
    find('prev').onclick = () => draw(-1);
    find('next').onclick = next;
    audio.onclick = () => {
      if (voiceEpoch!==null) {stopAudio();return;}
      const page = pages[cursor], aim = ticket;
      if (!page.audio) return;
      try {
        const s = backend.cardState();
        if (s.general.voiceEnabled===false) throw Error('请先在 RevoPhone 设置中打开正文语音');
        const line = vnVoiceLine(s,card,page);
        onVoiceStart?.();
        const config = line.narration ? {...s,narration:{...s.narration,voice:'role'}} : s;
        player.start([line],()=>closeStage===close && aim===ticket,config);
        voiceEpoch = player.epoch;
        playback(player.snapshot());
      } catch(error) {showVoice({phase:'error',message:error.message});}
    };
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    dialog.addEventListener('keydown',event=>{
      if (event.key==='ArrowRight' || event.key==='ArrowLeft') {
        event.preventDefault(); if(event.key==='ArrowRight')next();else draw(-1);
      }
    });
    doc.body.append(dialog);
    try { dialog.showModal(); } catch(error) { dialog.remove(); throw error; }
    closeStage = close;
    unsubscribe = backend.subscribe(playback);
    draw().catch(error=>notice(error.message));
  }
  return {open, close:()=>closeStage?.(false), choices:()=>floors().map(({id,name})=>({id,name})),
    narrators:()=>narrators(backend.cardState(),backend.cardKey()), selectNarrator};
}
