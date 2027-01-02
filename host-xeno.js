import {databaseOn} from './core/character-database.js';
// Tavern host bridge for RevoPhone's 异构终端 (xeno) & 购物商城 (mall):
// 1. 洞察推荐 (AI scans current story & generates 《附身价值与颜值评估报告》 + populates targets)
// 2. 从剧情同步状态 (AI extracts protagonist & target 6-field status bars from recent story)
// 3. 商城进货 (AI generates new <skin_suit_design> / <flesh_ring_design> / <apparel_design> items from image and/or text)

import {currentDm} from './core/chats.js';
import {storyLines} from './core/moments.js';
import {activeChatPreset, cleanTagged} from './core/chat.js';
import {cardRoutes, findRoute, roleTypeOf} from './core/routes.js';
import {validatePossessions, possessionRoster, planRoleBodyLook, applyRoleBodyLook, planRoleCognition, applyRoleCognition, planRoleRule, addRoleRule, planRolePossession, startRolePossession, releaseRolePossession, ensureTarget, writeStoryBody, conflictsWithPair, normalizeCatalogItem, GENDERS, XENO_PROMPT_DEFAULTS, xenoPromptEntryText, extractCardProtagonistProfile, applyXenoUpdateFromText, effectiveEntityView, stripXenoUpdate} from './core/xeno.js';
import {storyVisit, checkVisit} from './core/story-scope.js';
import {multiplePossessions} from './core/possession-groups.js';
import {preparePossessionChange} from './core/possession-change.js';
import {prepareFusionChange, prepareFusionRegistration, prepareFusionRestoration, previewFusionConversion} from './core/fusion-change.js';
import {fusionInvolves, requireSeparateBody} from './core/fusion-scope.js';
import {openWornReview} from './core/wardrobe-recognition.js';
import {saveWornLink} from './core/wardrobe-binding.js';
import {NAMESPACE} from './core/state.js';
import {possessionWords, roleRuleWords, roleRelationWords, roleMemoryWords, roleBodyLookWords} from './core/operation-draft.js';
import {getActiveChatKey, searchStoryMessages} from './host-tt.js';
import {buildMallRestockRequest, parseSkinSuitApparel, readEquipmentDrafts} from './core/xeno-restock.js';
import {evidenceLine} from './core/status-history.js';
import {organRecordText, STATUS_OUTFIT_FIELDS} from './core/character-status.js';
import {worldInfoFor, loreOptions} from './host-lore.js';

export function createXenoHost({context, settings, backend, notice = () => {}}) {
  const busy = {insight: null, sync: null, restock: null};
  const userName = () => context()?.name1 || settings()?.xeno?.protagonist?.name || '主角';
  const userPersona = () => String(context()?.powerUserSettings?.persona_description || '').slice(0, 2000);

  function run(kind, task) {
    if (busy[kind]) return busy[kind];
    const p = Promise.resolve()
      .then(() => task(context()))
      .finally(() => {
        busy[kind] = null;
        backend.emit('xeno', {busy: kind, active: false});
      });
    busy[kind] = p;
    backend.emit('xeno', {busy: kind, active: true});
    return p;
  }

  function localPlanReader(checkPanel, staleMessage) {
    const visit = storyVisit(backend), revision = backend.revision, swipe = backend.xenoSwipeEpoch;
    const chatKey = backend.activeChatKey, card = backend.cardKey();
    const session = backend.xenoChatRecords.get(chatKey)?.sessionId;
    const chat = context()?.chat;
    if (!card || !chatKey || chatKey === card+'|default' || !session || !Array.isArray(chat))
      throw Error('请先打开可识别的正文聊天');
    const last = chat.at(-1), lastSwipe = last?.swipe_id, length = chat.length;
    return function current() {
      checkPanel();
      checkVisit(backend,visit);
      const live = context()?.chat;
      if (databaseOn(backend)) throw Error('此操作仅支持本地角色状态');
      if (getActiveChatKey(context,card) !== chatKey ||
          backend.xenoChatRecords.get(chatKey)?.sessionId !== session ||
          backend.xenoSwipeEpoch !== swipe || live?.length !== length ||
          live.at(-1) !== last || last?.swipe_id !== lastSwipe || backend.revision !== revision)
        throw Error(staleMessage);
      return settings();
    };
  }

  function possessionReader(checkPanel) {
    return localPlanReader(() => {
      checkPanel();
      if (backend.switchingCharacterStorage) throw Error('角色存储正在切换，请重新打开附身之术');
    },'正文、角色或装备状态已变化，请重新确认附身关系');
  }

  // Only the phone confirmation holds this closure. Do not expose new write
  // actions to assistant tools or accept projected bodies from the client.
  function openRolePlan(checkPanel, module = 'possession') {
    if (!['possession','cognition_mod','body_mod','fusion'].includes(module)) throw Error('请重新选择操作');
    const cognition = module === 'cognition_mod';
    const body = module === 'body_mod';
    const current = module === 'possession' ? possessionReader(checkPanel)
      : localPlanReader(checkPanel,'正文、角色或装备状态已变化，请重新选择发动者和目标');
    const initial = current();
    if (module === 'possession' && (initial.xeno.possession.active || multiplePossessions(initial.xeno.possession)))
      throw Error('当前附身关系不能通过单组入口修改');
    const activeId = initial.xeno.possession.pair?.id;
    if (module === 'possession' && activeId) return {activeId, release(fakeMemory) {
      current();
      return backend.saveXeno(xeno => releaseRolePossession(xeno,activeId,fakeMemory),
        {action:'releaseRolePossession'});
    }};
    const roster = possessionRoster(initial);
    const registered = new Map(roster.map(r => [r.id, JSON.stringify(r)]));
    function checkRoster(actor,target) {
      if ([actor,target].some(r => registered.get(r.id) !== JSON.stringify(r)))
        throw Error('可选角色已变化，请重新选择');
    }
    if (module === 'fusion') {
      const relationId = initial.xeno.fusion.pair?.id;
      return {roster,activeId:relationId,
        convert(request) {
          if (!relationId || request.relationId !== relationId) throw Error('融合关系已变化，请重新选择');
          return previewFusionConversion(backend,current,request);
        },
        register:id => prepareFusionRegistration(backend,current,id),
        restore:request => prepareFusionRestoration(backend,current,request),
        preview(request) {
          if (relationId ? request.action !== 'release' || relationId !== request.relationId : request.action !== 'start')
            throw Error('融合状态已变化，请重新打开融合之术');
          const plan = prepareFusionChange(backend,current,request);
          checkRoster(plan.actorRef,plan.targetRef);
          return plan;
        }
      };
    }
    function preview({actorId,targetId,mode,entryWay,abilityKey,rule,field,look,relation,fakeMemory}) {
      const mind = cognition && field!==undefined;
      const memory = mind && field==='fakeMemory';
      const [project,apply] = body ? [planRoleBodyLook,applyRoleBodyLook]
        : mind ? [planRoleCognition,applyRoleCognition]
        : cognition ? [planRoleRule,addRoleRule] : [planRolePossession,startRolePossession];
      const request = {actorId,targetId,mode,entryWay,abilityKey,rule,field,look,relation,fakeMemory};
      const plan = project(current(),request);
      const {actorRef, targetRef, actor, ability} = plan;
      checkRoster(actorRef,targetRef);
      const words = body ? roleBodyLookWords(actorRef.name,targetRef.name,plan.field,plan.text,plan.before,plan.body,ability)
        : memory ? roleMemoryWords(actorRef.name,targetRef.name,plan.text,plan.before,ability)
        : mind ? roleRelationWords(actorRef.name,targetRef.name,plan.player,plan.text,plan.before,ability)
        : cognition ? roleRuleWords(actorRef.name,targetRef.name,plan.text,ability)
        : possessionWords(actor.name,actor,null,{name:targetRef.name,mode,way:entryWay,sync:false});
      const expected = JSON.stringify(plan);
      const options = body || mind ? {action:body ? 'roleBodyLook' : memory ? 'roleMemory' : 'roleRelation',payload:{id:targetId,field,origin:{...actorRef,
        targetRoute:targetRef.routeId,...(body && {body:plan.body}),...(plan.player && {player:plan.player}),
        source:ability && {name:ability.name,itemName:ability.itemName}}}}
        : cognition ? {action:'addRoleRule',payload:structuredClone({actorRef,targetRef})}
        : {action:'startRolePossession'};
      return {actorRef,targetRef,ability,words, confirm() {
        current();
        if ((body || mind) && backend.switchingCharacterStorage) throw Error('角色存储正在切换，请重新打开异构终端');
        return backend.saveXeno(xeno => {
          const fresh = project({xeno,routes:backend.routesHere()},request);
          if (JSON.stringify(fresh) !== expected) throw Error('角色或能力已变化，请重新确认');
          return apply(xeno,fresh);
        },options);
      }};
    }
    return {roster, preview};
  }

  async function generateRestockText(ctx, messages, responseLength = 1800) {
    return String(await backend.generateText(ctx, {prompt: messages, responseLength, trimNames: false}) || '');
  }

  async function readWornClothes(entityId,{review=false,visible}={}) {
    const ctx = context(), chatKey = backend.activeChatKey, epoch = backend.xenoChatEpoch;
    const assertCurrent = () => {
      if (!chatKey || backend.closed || backend.soulNavigating || backend.activeChatKey !== chatKey || backend.xenoChatEpoch !== epoch)
        throw Error('请在原正文聊天中重新读取衣物');
    };
    assertCurrent();
    const xeno = settings().xeno;
    const entity = [xeno.protagonist, ...xeno.targets].find(person => person.id === entityId);
    if (!entity) throw Error('找不到所选角色，请重新打开角色面板');
    requireSeparateBody(xeno,entity);
    const name = entity.name || userName();
    const sources = [];
    let unrendered = false;
    if (review) {
      let used = 0;
      for (let id=(ctx.chat?.length || 0)-1; id>=0 && sources.length<16 && used<18000; id--) {
        const m = ctx.chat[id];
        if (!m || m.is_system) continue;
        const shown = visible?.(id);
        if (shown==null) {unrendered = true; continue;}
        const text = shown.slice(-Math.min(3500,18000-used));
        if (!text) continue;
        used += text.length;
        sources.push({source:'正文 #'+id,name:m.name || (m.is_user?userName():'旁白'),text});
      }
    }
    const lines = review ? [...sources].reverse() : storyLines(ctx.chat,16,userName(),{each:3500,total:18000,keepEnd:true});
    const dm = currentDm(await backend.threads(), name);
    const thread = dm && await backend.chats.get(dm.id);
    assertCurrent();
    const phone = thread?.storyChatKey === chatKey ? thread.messages.filter(row => ['text', 'voice', 'photo'].includes(row.kind))
      .slice(-12).map(row => ({from: row.from === 'me' ? userName() : row.from, text: String(row.translation || row.text || '').slice(-500)})) : [];
    const system = [
      ...['skinWorkbench', 'ringWorkbench', 'apparelWorkbench'].map(id => xenoPromptEntryText(xeno, id)),
      '本次只用对应工作台的字段格式提取已有物品。以实际记录优先，忽略工作台中的设计要求、示例物品和默认身体设定。',
      '从正文、所选角色的私聊和穿戴记录中提取该角色正在穿戴的装备，以及明确持有且尚未用完的异构道具。排除目录中已有的物品、他人的物品、已脱下或只打算获取的物品。不能把角色本体、天生特征、附身对象或道具效果当成装备。',
      '每件按用途独立分类并输出完整 XML，使用 name 属性。可混合分类，皮躯与外套分别出块。没有可确认的新物品时只输出 NONE。',
      '可穿入并覆盖、替换外形的活体皮躯用 skin_suit_design，可佩戴并前后延展的活体肉躯或肉环用 flesh_ring_design。普通紧身衣或普通戒指仍归服饰。根据原文填写 [外貌特征]、[身体类型]、[特殊能力]、[能力生效条件]；肉躯还可填 [肉躯静息外观]、[前方延展设定]、[后方延展设定]。角色与独立部位的绘图提示词按文本进货字段分开。',
      '普通衣物及饰品用 apparel_design，另列 [服饰槽位]：outerwear、underwear、privacyCover 或 accessories。异构消耗道具用 consumable_design，填写 [简介]，效果明确时填 [道具效果]：cognition、body 或 physiology。随身的普通物件不猜作异构消耗品。',
      '每块单独列出 [生图提示词]（英文逗号分隔的可见特征）和价格（没有标价时填0）。只保留能确认的设定，不自行设计。只输出独立档案，例如 <skin_suit_design name="原文名称">…</skin_suit_design>。'
    ].filter(Boolean).join('\n');
    const {layerText, currentBody, bodySource} = effectiveEntityView(xeno, entity);
    const outfit = Object.fromEntries(STATUS_OUTFIT_FIELDS.map(slot => [slot, entity.outfit[slot]]));
    const data = {role: name, outfit, layerText, currentBody, bodySource, phone, story: lines.map(row => row.name + '：' + row.text),
      catalog: xeno.items.filter(item => item.owned || item.listed).map(item => [item.name, item.shortName])};
    const instruction = review ? system.replace('排除目录中已有的物品、他人的物品','允许列出同名已有装备供玩家关联，排除他人的物品') : system;
    const raw = cleanTagged(await generateRestockText(ctx, [{role:'system', content:instruction},
      {role:'user', content:JSON.stringify(data)}], 3000), ['think', 'thinking', 'reasoning']);
    assertCurrent();
    const drafts = readEquipmentDrafts(raw);
    const known = new Set(settings().xeno.items.filter(item => item.owned || item.listed).flatMap(item => [item.name, item.shortName])
      .filter(Boolean).map(name => name.trim().toLowerCase()));
    if (review) {
      const corpus = [...sources,...phone.slice().reverse().map(row=>({...row,source:'私聊 · '+row.from}))];
      return drafts.map(item=>{
        const terms = [item.name,item.shortName];
        const evidence = evidenceLine(corpus,terms,xeno,entity.id);
        return {...item,evidence:evidence || (unrendered ? null : ''),
          known:terms.some(name=>known.has(name?.trim().toLowerCase()))};
      });
    }
    return drafts.filter(item => ![item.name, item.shortName].some(name => known.has(name?.trim().toLowerCase())));
  }

  async function recentStoryText(ctx, extraNames = '') {
    const s = settings();
    const preset = activeChatPreset(s.chat);
    const uName = userName();
    const chat = Array.isArray(ctx?.chat) ? ctx.chat : [];
    const lines = storyLines(chat, preset, uName).slice(-16);
    const charCard = ctx?.characters?.[ctx?.characterId];
    const cName = charCard?.name || '';
    const replaceMacros = str => String(str || '')
      .replaceAll('{{user}}', uName)
      .replaceAll('{{char}}', cName)
      .replace(/<user>/gi, uName)
      .replace(/<char>/gi, cName);

    const cardParts = [];
    if (charCard) {
      if (charCard.description) cardParts.push(replaceMacros(charCard.description).slice(0, 5000));
      if (charCard.personality) cardParts.push('性格：' + replaceMacros(charCard.personality).slice(0, 800));
      if (charCard.scenario) cardParts.push('场景与背景设定：' + replaceMacros(charCard.scenario).slice(0, 1500));
      if (!lines.length && charCard.first_mes) cardParts.push('开场白：' + replaceMacros(charCard.first_mes).slice(0, 2500));
    }
    const cardDesc = cardParts.length ? `【当前角色卡：${cName}】\n${cardParts.join('\n')}` : '';

    // Extract embedded character_book entries (especially protagonist & core character settings)
    const rawEntries = charCard?.data?.character_book?.entries || charCard?.character_book?.entries || [];
    const entryList = Array.isArray(rawEntries) ? rawEntries : Object.values(rawEntries || {});
    const embeddedLoreParts = [];
    let embeddedChars = 0;
    for (const entry of entryList) {
      if (!entry || entry.enabled === false || entry.disable === true) continue;
      const comment = String(entry.comment || entry.name || '').trim();
      const keys = Array.isArray(entry.keys || entry.key) ? (entry.keys || entry.key).join(' ') : String(entry.keys || entry.key || '');
      const content = replaceMacros(entry.content || '').trim();
      if (!content) continue;
      const isRelevant = entry.constant === true
        || /主角|男主|女主|使用者|玩家|user|外貌|身材|设定|人设|背景|状态/i.test(comment + ' ' + keys)
        || (uName && (comment.includes(uName) || keys.includes(uName) || content.includes(uName)))
        || (cName && (comment.includes(cName) || keys.includes(cName)));
      if (isRelevant && embeddedChars < 6000) {
        const snippet = content.slice(0, 1500);
        embeddedLoreParts.push(`${comment ? `[${comment}] ` : ''}${snippet}`);
        embeddedChars += snippet.length;
      }
    }
    let activeLore = '';
    if (preset?.lore !== false) {
      activeLore = await worldInfoFor(context, {
        ...loreOptions(preset || {}),
        persona: userPersona(),
        characters: cardDesc.slice(0, 2000),
        texts: [uName, cName, extraNames, ...lines.slice(-6).map(r => `${r.name}: ${r.text}`)].filter(Boolean)
      }).catch(() => '');
    }
    const loreBlock = [embeddedLoreParts.join('\n'), replaceMacros(activeLore).slice(0, 4000)].filter(Boolean).join('\n');
    const fullLoreSection = loreBlock ? `【角色卡世界书与设定条目】\n${loreBlock}` : '';

    const protRoute = (backend.routesHere?.() || []).find(r => roleTypeOf(r) === 'protagonist');
    const personaParts = [];
    if (protRoute?.name) personaParts.push(`角色App绑定主角名：${protRoute.name}`);
    if (protRoute?.persona?.trim()) personaParts.push(`角色App主角资料：${replaceMacros(protRoute.persona).trim()}`);
    if (userPersona().trim()) personaParts.push(`酒馆当前用户人设：${replaceMacros(userPersona()).trim()}`);
    const personaSection = personaParts.length ? `【主角/用户人设参考（若角色卡或世界书对主角有专门设定，以角色卡设定为最高优先）】\n${personaParts.join('\n')}` : '';

    const storyBlock = lines.map(r => `${r.name}: ${r.text}`).join('\n');
    let recalledBlock = '';
    const endIndex = Math.max(0, chat.length - 16);
    if (endIndex > 0) {
      const query = [uName, extraNames, cName, '主角 外貌 身高 三围 罩杯 身材 穿着 衣服 身份 发色 瞳色 器官 生理 状态'].filter(Boolean).join(' ');
      const hits = await searchStoryMessages(ctx, {query, limit: 6, endIndex, scanLimit: 3000}).catch(() => []);
      if (hits.length) {
        recalledBlock = `【早期剧情中的角色设定与状态记录（全文检索召回）】\n` + hits.map(h => `[第${h.index + 1}楼 · ${h.name}] ${h.text}`).join('\n');
      }
    }
    return [cardDesc, fullLoreSection, personaSection, recalledBlock, storyBlock ? `【最新剧情】\n${storyBlock}` : ''].filter(Boolean).join('\n\n');
  }

  /** Synchronizes the current card's protagonist appearance/profile from the open Character Card, opening floor, and `<xeno_update>` history. */
  function syncCardProtagonist(ctx = context(), {forceOpening = false} = {}) {
    if (databaseOn(backend)) return null;
    if (!ctx || !backend) return null;
    const cardKey = backend.cardKey();
    const routes = backend.routesHere();
    const cur = backend.cardState()?.xeno;
    if (!cur || cur.protagonistCleared) return null;

    // 1. If the chat already has `<xeno_update>` blocks and protagonist/targets are still unpopulated, replay them
    const chat = Array.isArray(ctx.chat) ? ctx.chat : [];
    let stateAfterTags = null;
    if (!cur.protagonist.appearance && chat.length > 0) {
      const combinedTags = chat.slice(-20).map(m => String(m?.mes || '')).filter(t => /<xeno_update\b/i.test(t)).join('\n');
      if (combinedTags) {
        stateAfterTags = applyXenoUpdateFromText(cur, combinedTags, {
          routes,
          protagonistName: ctx.name1 || '',
          cardMembers: backend.space?.members || []
        });
      }
    }

    // 2. Extract protagonist profile from the active Character Card / character_book / opening message / protRoute / persona
    const profile = extractCardProtagonistProfile(ctx, routes, cardKey);
    const targetProt = (stateAfterTags || cur).protagonist;
    const needsFill = forceOpening
      || (!targetProt.name && profile.name)
      || (!targetProt.identity && profile.identity)
      || (!targetProt.gender && profile.gender)
      || (!targetProt.appearance && profile.appearance)
      || (!targetProt.bodyBuild && profile.bodyBuild)
      || (!targetProt.physiology && profile.physiology);

    if (!stateAfterTags && !needsFill) return null;

    return backend.saveXeno(xeno => {
      const next = stateAfterTags ? {...xeno, protagonist: stateAfterTags.protagonist, targets: stateAfterTags.targets, targetPool: stateAfterTags.targetPool} : xeno;
      const p = next.protagonist;
      if (profile.name && (!p.name || p.name === '主角')) p.name = profile.name;
      if (profile.identity && (forceOpening || !p.identity)) p.identity = profile.identity;
      if (!next.possession?.active && !next.fusion?.active) {
        if (profile.gender && (forceOpening || !p.gender)) p.gender = profile.gender;
        if (profile.appearance && (forceOpening || !p.appearance)) p.appearance = profile.appearance;
        if (profile.bodyBuild && (forceOpening || !p.bodyBuild)) p.bodyBuild = profile.bodyBuild;
        if (profile.physiology && (forceOpening || !p.physiology)) p.physiology = profile.physiology;
      }
      return next;
    });
  }

  /** 1. 附身之术 · 洞察推荐：扫描当前剧情环境，生成《附身价值与颜值评估报告》并自动登记目标角色 */
  function insightRecommend() {
    return run('insight', async ctx => {
      const valid = captureStoryScope();
      const cur = backend.cardState()?.xeno;
      const knownNames = [cur?.protagonist?.name, ...(cur?.targets || []).map(t => t.name)].filter(Boolean).join(' ');
      const story = await recentStoryText(ctx, knownNames);
      valid();
      if (!story.trim()) throw Error('当前还没有剧情内容可供洞察分析');
      const prompt = [
        {
          role: 'system',
          content: xenoPromptEntryText(cur, 'insightPrompt') || XENO_PROMPT_DEFAULTS.insightPrompt
        },
        {
          role: 'user',
          content: `【当前剧情与角色背景】\n${story}\n\n请立即生成《附身价值与颜值评估报告》：`
        }
      ];
      const raw = cleanTagged(String(await backend.generateText(ctx, {prompt, responseLength: 1400, trimNames: false}) || ''));
      const blocks = [...raw.matchAll(/<insight>([\s\S]*?)<\/insight>/gi)].map(m => m[1]).join('\n') || raw;
      const lines = blocks.split(/\r?\n/).map(l => l.trim()).filter(l => l.includes('｜') || l.includes('|'));
      const reports = [];
      for (const line of lines) {
        const parts = line.split(/[｜|]/).map(s => s.trim());
        if (parts.length < 6) continue;
        const [name, identity, gender, appearance, bodyBuild, physiology, faceScore = '96', bodyScore = '97', valueAnalysis = '身材极品且身份极具支配价值', recommendation = '近距锁定·浅层共鸣'] = parts;
        if (!name || name === '姓名') continue;
        reports.push({
          name,
          identity: identity || '登场角色',
          gender: GENDERS.includes(gender) ? gender : '女',
          appearance: appearance || '容貌绝美',
          bodyBuild: bodyBuild || '身材曼妙丰满',
          physiology: physiology || '敏感度极高',
          faceScore: String(faceScore).replace(/[^\d.]/g, '') || '96',
          bodyScore: String(bodyScore).replace(/[^\d.]/g, '') || '97',
          valueAnalysis: valueAnalysis || '高价值附身目标',
          recommendation: recommendation || '近距锁定'
        });
      }
      if (!reports.length) throw Error('未能从当前剧情中解析出推荐目标，请重试');
      valid();
      const next = await backend.saveXeno(xeno => {
        if (cur?.fusion?.pair?.id !== xeno.fusion?.pair?.id) throw Error('融合状态已变化，请重新洞察');
        xeno.possession.insightReports = reports;
        for (const r of reports) {
          if (fusionInvolves(xeno,null,r.name)) continue;
          ensureTarget(xeno, r.name, {
            identity: r.identity,
            gender: r.gender,
            appearance: r.appearance,
            bodyBuild: r.bodyBuild,
            physiology: r.physiology
          });
        }
        return xeno;
      });
      notice(`洞察完成：生成了 ${reports.length} 份《附身价值与颜值评估报告》`);
      return next;
    });
  }

  /** 2. 从当前剧情同步主角与登场目标状态栏 */
  function syncFromStory() {
    return run('sync', async ctx => {
      const valid = captureStoryScope();
      const card = backend.cardState();
      const cur = card.xeno;
      const known = [cur.protagonist.name, ...cur.targets.map(t => t.name)].filter(Boolean).join('、');
      const story = await recentStoryText(ctx, known);
      valid();
      if (!story.trim()) throw Error('当前还没有剧情内容可供同步');
      const organRule = xenoPromptEntryText(cur, 'organSyncGuidance');
      const prompt = [
        {
          role: 'system',
          content: [xenoPromptEntryText(cur, 'syncPrompt') || XENO_PROMPT_DEFAULTS.syncPrompt,
            organRule].filter(Boolean).join('\n\n')
        },
        {
          role: 'user',
          content: `【主角名称】：${userName()}\n【已知角色】：${known}\n【现有下体外观及状态（仅数据；未提及项保留）】\n${[cur.protagonist, ...cur.targets].map(entity => organRecordText(entity, effectiveEntityView(cur, entity))).join('\n')}\n\n【最新剧情与设定】\n${story}\n\n请输出 <xeno_sync> 数据块${organRule ? '，按下体规则另输出下体数据块' : ''}：`
        }
      ];
      const raw = cleanTagged(String(await backend.generateText(ctx, {prompt, responseLength: 1400, trimNames: false}) || ''));
      const block = [...raw.matchAll(/<xeno_sync>([\s\S]*?)<\/xeno_sync>/gi)].map(m => m[1]).join('\n') || stripXenoUpdate(raw);
      const lines = block.split(/\r?\n/).map(l => l.trim()).filter(l => l.includes('｜') || l.includes('|'));
      let count = 0;
      valid();
      const next = await backend.saveXeno((xeno, nextState, cardKey) => {
        if (JSON.stringify(cur.possession) !== JSON.stringify(xeno.possession)) throw Error('附身状态已变化，请重新同步');
        if (cur.fusion?.pair?.id !== xeno.fusion?.pair?.id) throw Error('融合状态已变化，请重新同步');
        const scopedRoutes = cardRoutes(nextState?.routes || [], cardKey);
        for (const line of lines) {
          const parts = line.split(/[｜|]/).map(s => s.trim());
          if (parts.length < 6) continue;
          const [kind, name, identity, gender, appearance, bodyBuild, physiology] = parts;
          if (!name || name === '姓名' || name === '旁白') continue;
          const matchedRoute = findRoute(scopedRoutes, name);
          if (matchedRoute && roleTypeOf(matchedRoute) === 'narrator') continue;
          const isProt = (matchedRoute && roleTypeOf(matchedRoute) === 'protagonist') || kind.includes('主角') || name === xeno.protagonist.name || name === userName();
          if (conflictsWithPair(xeno,name,matchedRoute,isProt,scopedRoutes)) continue;
          const ent = isProt ? xeno.protagonist : ensureTarget(xeno, matchedRoute?.name || name);
          if (isProt) {
            xeno.protagonistCleared = false;
            if (name) ent.name = matchedRoute?.name || name;
          }
          if (identity) ent.identity = identity;
          writeStoryBody(xeno,ent,{appearance,bodyBuild,gender,physiology});
          count++;
        }
        const withOrgans = applyXenoUpdateFromText(xeno, raw.replace(/<xeno_update\b[^>]*>[\s\S]*?<\/xeno_update\s*>/gi, ''), {
          routes: scopedRoutes, protagonistName: userName()
        });
        if (withOrgans) {count ||= 1; return withOrgans;}
        return xeno;
      });
      if (!count) throw Error('未能从回复中提取到有效状态行，请重试');
      notice(`已从剧情同步 ${count} 名角色的状态栏数据`);
      return next;
    });
  }

  function captureStoryScope() {
    const key = backend.activeChatKey, card = backend.cardKey?.(), epoch = backend.xenoChatEpoch;
    return () => {
      if (backend.closed || backend.soulNavigating || epoch !== backend.xenoChatEpoch || backend.activeChatKey !== key || backend.cardKey?.() !== card || backend.deletedXenoChats?.has(key)) {
        throw Error('正文聊天已切换或删除，未写入异构结果');
      }
    };
  }

  /** 3. 购物商城 AI 进货（支持上传图片 imageData 多模态识图 + 文字描述生成新货上架） */
  function mallRestock({category = 'apparel', slot = 'outerwear', text = '', imageData = '', gender: requestedGender = '', fanwork = false, cosplayCharacter = ''} = {}) {
    return run('restock', async ctx => {
      const cur = backend.cardState()?.xeno;
      const {messages, xmlTag, includeApparel} = buildMallRestockRequest(cur, {category, slot, text, imageData, gender: requestedGender, fanwork, cosplayCharacter});
      const raw = await generateRestockText(ctx, messages, includeApparel ? 3600 : 1800);
      const cleaned = cleanTagged(raw);
      const completedDesign = cleaned.match(new RegExp(`<${xmlTag}\\b[^>]*>([\\s\\S]*?)<\\/${xmlTag}\\s*>`, 'i'));
      if (!completedDesign?.[1]?.trim()) {
        throw Error(`进货未返回完整的 <${xmlTag}> 设计档案，未上架任何商品。请查看「日志」中的文字模型请求与回复；未切换备用进货模板重试。`);
      }
      if (category === 'skin_suit' && ((cleaned.match(/<skin_suit_design\b/gi) || []).length !== 1
        || /<apparel_design\b/i.test(completedDesign[1]))) throw Error('皮躯与衣物必须是独立完整档案，未上架任何商品');
      const apparelItems = includeApparel ? parseSkinSuitApparel(cleaned) : [];
      const body = completedDesign[0];
      const outerMetadata = cleaned.replace(/<(skin_suit_design|flesh_ring_design|apparel_design)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '');
      const pick = label => [body, outerMetadata].map(part => part.match(new RegExp(`(?:^|\\n)\\s*${label}\\s*[:：]\\s*([^\\n]+)`))?.[1]?.trim()).find(Boolean) || '';
      const pickSection = label => {
        const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return body.match(new RegExp(`\\[${escaped}\\]\\s*[:：]?\\s*([\\s\\S]*?)(?=\\n\\s*\\[|\\n\\s*<\\/${xmlTag}>|$)`, 'i'))?.[1]?.trim() || '';
      };
      const xmlAttrName = body.match(new RegExp(`<${xmlTag}\\s+[^>]*name=["']([^"']+)["']`, 'i'))?.[1]?.trim() || '';
      const designMatch = completedDesign[0];

      const rawName = xmlAttrName || pick('名称') || (text.trim() ? text.trim().slice(0, 16) : '异构高定新货');
      const name = rawName.startsWith('【') ? rawName : `【${rawName.replace(/^[【\[]|[】\]]$/g, '')}】`;
      const shortName = pick('简称') || rawName.replace(/[【】\[\]]/g, '').split(/[·・\s]/)[0].slice(0, 12);
      const price = Number(pick('价格').replace(/[^\d]/g, '')) || 1280;
      const genderText = pickSection('身体类型') || pickSection('性别') || pick('身体类型') || pick('性别');
      const declaredGender = /^(?:女性|女)(?:$|[（(，,；;\s])/.test(genderText) ? '女'
        : /^(?:男性|男)(?:$|[（(，,；;\s])/.test(genderText) ? '男' : /^扶她/.test(genderText) ? '扶她' : '';
      const gender = GENDERS.includes(requestedGender) ? requestedGender : declaredGender;

      const secVisual = pickSection('外观视觉还原') || pickSection('款式与定位');
      const secBody = pickSection('体态参数') || pickSection('材质与色彩');
      const secPhysio = pickSection('生理构造') || pickSection('生理特征') || pickSection('扶她生理构造') || pickSection('剪裁与暴露结构');
      const secMech = pickSection('穿戴接口与机能') || pickSection('穿戴互动与机关');
      const secRing = pickSection('静息环体外观');
      const secForward = pickSection('前方延展·器官重构');
      const secBackward = pickSection('后方延展·躯体重构');
      const secCharPrompt = pickSection('角色生图提示词 (Character Prompt)') || pickSection('角色生图提示词') || pick('角色生图提示词');
      const secOrganPrompt = pickSection('肉棒生图提示词 (Penis Prompt)') || pickSection('肉棒生图提示词') || pickSection('器官生图提示词') || pick('肉棒生图提示词') || pick('器官生图提示词');
      const secPrompt = pickSection('生图提示词 (Prompt)') || pickSection('生图提示词');

      const appearance = pick('外貌特征') || secVisual || secBackward || '';
      const bodyBuild = pick('体型身材') || secBody || secBackward || '';
      const physiology = pick('生理特征') || secPhysio || secForward || secMech || '';
      const summary = (pick('简介') || secVisual || secRing || appearance || bodyBuild || '商城定制进货单品').replace(/\s+/g, ' ').slice(0, 90);
      const drawPrompt = (secCharPrompt || pick('生图提示词') || secPrompt || '').trim();
      const rawOrganPrompt = (secOrganPrompt || '').replace(/^[(（]|[)）]$/g, '').trim();
      const resolvedLowerBodyType = ({女: 'female', 男: 'male', 扶她: 'dual'})[requestedGender]
        || pickSection('下体类型') || pick('下体类型') || 'auto';
      const hasPenisStructure = ['skin_suit', 'flesh_ring'].includes(category)
        && !['female', 'none'].includes(resolvedLowerBodyType)
        && (gender === '扶她' || gender === '男' || ['male', 'dual'].includes(resolvedLowerBodyType) || /肉棒|阴茎|巨根|龟头|玉囊|睾丸|futanari|penis/i.test(`${secForward} ${physiology}`));
      const organDrawPrompt = /^(?:无|none|empty|-)$/i.test(rawOrganPrompt)
        ? ''
        : (rawOrganPrompt || (hasPenisStructure && !/futanari|penis|cock|dick|phallus|erection|testicles|balls/i.test(drawPrompt) ? 'futanari, penis' : ''));

      const newItem = normalizeCatalogItem({
        id: 'restock_' + crypto.randomUUID(),
        instanceId: crypto.randomUUID(),
        name,
        shortName,
        category,
        slot: category === 'skin_suit' ? 'skin_suit' : category === 'flesh_ring' ? 'flesh_ring' : category === 'consumable' ? 'consumable' : slot,
        price,
        owned: false,
        source: 'restock',
        effectKind: category === 'consumable' ? 'body' : '',
        gender,
        fanwork,
        cosplayCharacter: cosplayCharacter || pickSection('同人角色Tag') || pick('同人角色Tag')
          || drawPrompt.match(/(?:^|,)\s*([^,]+?)\s+\(cosplay\)/i)?.[1] || '',
        lowerBodyMode: (pickSection('下体处理') || pick('下体处理')) === 'preserve' ? 'preserve' : 'replace',
        lowerBodyType: resolvedLowerBodyType,
        lowerBodyDescription: pickSection('下体设定') || pick('下体设定'),
        abilities: pickSection('特殊能力') || pick('特殊能力'),
        abilityConditions: pickSection('能力生效条件') || pick('能力生效条件'),
        appearance,
        bodyBuild,
        physiology,
        ringAppearance: category === 'flesh_ring' ? (secRing || appearance || '定制活体肉躯环') : '',
        forwardExtension: category === 'flesh_ring' ? (secForward || physiology) : '',
        backwardExtension: category === 'flesh_ring' ? (secBackward || `向后方全身蔓延包裹，重构为：${appearance}；${bodyBuild}`) : '',
        summary,
        drawPrompt,
        organDrawPrompt,
        rawDesign: designMatch,
        imageData: imageData || ''
      });

      if (newItem.fanwork && !newItem.cosplayCharacter) throw Error('未识别到同人角色，请填写角色英文 Tag 后重新进货');

      await backend.saveXeno(xeno => {
        if (xeno.items.length + 1 + apparelItems.length > 200) throw Error('商城目录将超过 200 件，请先清理商品后重试；未上架本次商品');
        xeno.items = [newItem, ...apparelItems, ...xeno.items];
        return xeno;
      });
      notice(`商城进货成功：${newItem.name}${apparelItems.length ? `及 ${apparelItems.length} 件配套衣物` : ''} 已上架！`);
      return newItem;
    });
  }

  return {
    openRolePlan,
    openPossessionPlan(checkPanel) {
      const current = possessionReader(checkPanel);
      const initial = current();
      const {byId} = validatePossessions(initial.xeno,initial.routes);
      if (!byId.size) throw Error('原附身关系已结束，请重新选择');
      return {
        roster:possessionRoster(initial),
        preview: request => preparePossessionChange(backend,current,request)
      };
    },
    openWornReview: (checkPanel, wearerId) => {
      const reader = () => localPlanReader(checkPanel,'正文、角色或穿戴状态已变化，请重新识别');
      const received = item => {
        const settings = context()?.extensionSettings?.[NAMESPACE];
        return settings?.scope === backend.settings.scope && settings?.xeno?.items?.some(i =>
          i.id === item.id && i.source === 'crafted' && i.owned && i.category === 'apparel' && i.slot === item.slot);
      };
      return openWornReview(reader(),wearerId,(link,check) => saveWornLink(backend,link,check,reader,received));
    },
    readWornClothes,
    insightRecommend,
    syncFromStory,
    syncCardProtagonist,
    mallRestock,
    busy: kind => kind ? !!busy[kind] : !!(busy.insight || busy.sync || busy.restock)
  };
}
