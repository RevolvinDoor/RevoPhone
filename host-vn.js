import {findVnPortrait,vnPortraitChoices,vnTagList} from './core/vn-portraits.js';
import {NARRATOR} from './core/narration.js';
import {tagTextAnswer} from './core/draw.js';
import {effectiveEntityView,getEntity,resolveLineRoute} from './core/xeno.js';
import {hasVoiceForRoute} from './core/player.js';
import {pages as paginate} from './core/vn-presentation.js';
// Read the host's rendered message, after regex filters and markdown processing.
const IGNORE = 'button,input,textarea,select,script,style,template,noscript,iframe,pre,think,thinking,[data-sttts-owned="lint"],[role="button"],[data-sttts-wave]';
const BLOCK = new Set(['P','DIV','LI','BLOCKQUOTE','SECTION','H1','H2','H3','H4','HR']);
const NO_OVERFLOW = /^(hidden|clip)$/;

function visible(el) {
  if (el.hidden || el.getAttribute('aria-hidden')?.toLowerCase()==='true') return false;
  const s = el.ownerDocument.defaultView.getComputedStyle(el);
  if (s.display==='none' || ['hidden','collapse'].includes(s.visibility) || s.contentVisibility==='hidden'
    || Number(s.opacity)===0 || /\bopacity\(0(?:\.0+)?%?\)/.test(s.filter)) return false;
  const rect = /^rect\(([^)]+)\)$/.exec(s.clip)?.[1].split(/[,\s]+/).map(parseFloat);
  if (rect?.length===4 && (rect[1]<=rect[3] || rect[2]<=rect[0])) return false;
  const inset = /^inset\(([^)]+)\)$/.exec(s.clipPath)?.[1].split(/\s+round\s+/)[0].trim().split(/\s+/);
  const percent = value => /^\d+(?:\.\d+)?%$/.test(value) ? parseFloat(value) : 0;
  if (inset) {
    const [top,right=top,bottom=top,left=right] = inset;
    if (percent(top)+percent(bottom)>=100 || percent(left)+percent(right)>=100) return false;
  }
  if (/^circle\(0(?:px|%)?(?:\s|\))/.test(s.clipPath)) return false;
  if (s.display!=='contents' && (NO_OVERFLOW.test(s.overflowX) || NO_OVERFLOW.test(s.overflowY) || s.transform!=='none')) {
    const box = el.getBoundingClientRect();
    if (s.transform!=='none' && (!box.width || !box.height)) return false;
    if (NO_OVERFLOW.test(s.overflowX) && box.width<=1 || NO_OVERFLOW.test(s.overflowY) && box.height<=1) return false;
  }
  return true;
}

function pictureUrl(source,base) {
  if (!source) return '';
  try {
    const url = new URL(source,base);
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
  const saved = findVnPortrait(xeno.vnSprites,cardKey,name)?.base;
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
  let text = '', concealed = false;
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
  const shown = node => visible(node) && (node.tagName!=='DETAILS' || node.open);
  // Zoom buttons contribute only images. Check wrappers too, without reading button labels.
  function walkPictures(button, utterance) {
    for (const child of button.childNodes) {
      if (child.nodeType!==1) continue;
      if (child.tagName==='IMG') walk(child,utterance);
      else if (shown(child)) walkPictures(child,utterance);
    }
  }
  function walk(node, utterance = false) {
    if (node.nodeType===3) {
      if (node.parentElement.ownerDocument.defaultView.getComputedStyle(node.parentElement).fontSize==='0px') {
        if (utterance && compact(node.nodeValue)) concealed = true;
      } else text += node.nodeValue;
      return;
    }
    if (node.nodeType!==1) return;
    if (!shown(node)) {
      if (utterance && compact(node.textContent)) concealed = true;
      return;
    }
    if (node.matches(IGNORE)) {
      if (node.matches('button.sttts-pic-zoom') && node.closest('[data-sttts-pic]')?.dataset.stttsToken === marker) {
        walkPictures(node,utterance);
      }
      return;
    }
    if (node.tagName === 'BR') { text += '\n'; return; }
    if (!utterance && node.dataset.stttsToken === marker && node.hasAttribute('data-sttts-line')) {
      const line = lines[Number(node.dataset.stttsLine)];
      const translation = node.querySelector('[data-sttts-translation]');
      if (line && translation) {
        flush();
        concealed = false;
        walk(translation,true);
        if (compact(text)) pages.push({id,text:text.trim(),speaker:line.role || speaker,
          audio:!concealed && dialogueText(text)===dialogueText(line.translation || line.text) ? line : null});
        text = '';
        return;
      }
    }
    if (node.tagName === 'IMG') {
      if (utterance) return;
      const image = pictureUrl(node.getAttribute('src') || node.currentSrc,node.baseURI);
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

/** Convert only checked DOM pages into the stage's events. */
export function vnSteps(pages, {user=false,isNarrated=()=>false}={}) {
  return pages.flatMap((page,index)=>{
    const {id,text,speaker,audio,image} = page;
    if (image) return [{id,kind:'bg',url:image},{id,kind:'narrate',text:'',imageOnly:true}];
    const pieces = paginate(text);
    const narrated = !!audio && (audio.narration || isNarrated(audio));
    return pieces.map((chunk,part)=>({
      id,kind:speaker?'say':'narrate',role:speaker,text:chunk,user,narrated,part,line:index,emotion:audio?.emotion || '',
      audio:narrated ? {...audio,text:chunk,translation:chunk} : audio
    }));
  });
}

const LOOK = {speed:2,wait:1,font:'m',box:'night',opacity:.88,effects:true};
const FLOOR = '#chat .mes[mesid] .mes_text';
const changed = '正文显示已变化，请重新打开视觉小说';

export function replayOutfit(floors,chat,id,name) {
  const message = chat?.[id], record = floors?.[id];
  if (!message || message.is_user || message.is_system ||
      !chat.slice(id+1).some(m=>m && !m.is_user && !m.is_system)) return null;
  const swipe = String(message.swipe_id ?? 0);
  const snapshot = record?.activeSwipe === swipe && record.texts?.[swipe] === message.mes ? record.swipes?.[swipe] : null;
  const entity = snapshot && (snapshot.protagonist?.name === name || name === '主角'
    ? snapshot.protagonist : snapshot.targets?.find(e=>e.name===name));
  return {outfit:entity?.outfit};
}

export function createVisualNovel({doc = document, context, backend, messageLines, onVoiceStart, marker, notice, loadStage = () => import('./vn-stage.js')}) {
  let active = null, stageCode, opening = 0;
  const chatKey = ctx => ctx?.getCurrentChatId?.() ?? ctx?.chatId ?? ctx?.chat;
  const generating = ctx => ctx?.streamingProcessor?.isFinished===false || ctx?.isGenerating===true || ctx?.is_generating===true;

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

  function floor(box,ctx,waitForReply=true) {
    const id = Number(box.closest('[mesid]').getAttribute('mesid')), message = ctx?.chat?.[id];
    if (!message || message.is_system || box.querySelector('textarea')) return null;
    if (waitForReply && generating(ctx) && !message.is_user && id===ctx.chat.length-1) return null;
    const lines = message.is_user ? [] : messageLines({raw:message.mes || ''});
    const pages = visibleStoryPages(box,{id,lines,marker,speaker:message.is_user ? message.name || ctx.name1 : ''});
    return pages.length ? {id,box,message,pages} : null;
  }
  function floors(ctx = context()) {
    return [...doc.querySelectorAll(FLOOR)].map(box=>floor(box,ctx)).filter(Boolean);
  }
  function unlockAudio() {
    // Resume during the tap that opens the stage or enables automatic speech.
    try { Promise.resolve(backend.player.sink?.unlock?.()).catch(()=>{}); } catch { /* The player reports audio errors on playback. */ }
  }

  async function open(from) {
    const request = ++opening;
    const ctx = context(), key = chatKey(ctx), card = backend.cardKey();
    const entries = floors(ctx);
    if (!entries.length) throw Error('当前聊天没有已显示的正文楼层');
    const latest = entries.findLastIndex(row=>!row.message.is_user);
    const previous = entries[latest-1], reply = entries[latest];
    const start = from==='first' ? 0 : from==null || from==='latest' ? (
      previous?.message.is_user && previous.id===reply.id-1 ? latest-1 : latest>=0 ? latest : entries.length-1)
      : entries.findIndex(row=>row.id===Number(from));
    if (start<0) throw Error('该楼层没有可播放正文');
    let state = backend.cardState();
    if (state.general.voiceEnabled!==false && state.narration.vnPlayback?.voice) unlockAudio();
    const {openVnStage} = await (stageCode ||= loadStage().catch(error=>{stageCode=null;throw error;}));
    if (request!==opening || key!==chatKey(context()) || card!==backend.cardKey()) return false;
    active?.stage.close(false);

    state = backend.cardState();
    let stage, voiceEpoch = null, cursor = entries[start].id;
    let refresh = 0, endTimer = 0, unsubscribe, observer;
    const win = doc.defaultView, player = backend.player, rendered = new Map(), photos = new Map();
    const canRead = () => active?.stage===stage && key===chatKey(context()) && card===backend.cardKey();
    const look = () => ({...LOOK,...state.narration.vnPlayback});
    const boxFor = id => doc.querySelector(`#chat .mes[mesid="${id}"] .mes_text`);
    const consistent = (id = null) => {
      if (!canRead()) return false;
      const ctxNow = context();
      const stored = id==null ? rendered.values() : [rendered.get(id)].filter(Boolean);
      for (const before of stored) {
        const box = boxFor(before.id);
        const now = box && floor(box,ctxNow,false);
        if (!now || JSON.stringify(now.pages)!==before.snapshot) return false;
      }
      return true;
    };
    const valid = id => {
      if (consistent(id)) return true;
      notice(changed);
      return false;
    };

    function next() {
      const ctxNow = context();
      if (!canRead()) return null;
      for (const box of doc.querySelectorAll(FLOOR)) {
        const id = Number(box.closest('[mesid]').getAttribute('mesid'));
        if (id<cursor) continue;
        const row = floor(box,ctxNow);
        if (!row) continue;
        cursor = id+1;
        rendered.set(id,{id,snapshot:JSON.stringify(row.pages)});
        return {id,steps:vnSteps(row.pages,{user:row.message.is_user,isNarrated:line=>!canVoice(state,line)})};
      }
      return null;
    }

    // start/stop emit synchronously while changing the shared player's epoch.
    let controllingVoice = false, renderOnClose;
    const ownsVoice = () => voiceEpoch!==null && player.epoch===voiceEpoch;
    function controlVoice(action) {
      controllingVoice = true;
      try { action(); } finally { controllingVoice = false; }
    }
    function deferPlaybackRender(render) {
      if (!controllingVoice && !ownsVoice()) return false;
      renderOnClose = render;
      return true;
    }
    function stopAudio() {
      const owned = ownsVoice();
      voiceEpoch = null;
      if (owned) controlVoice(()=>player.stop());
      stage?.status('idle');
    }
    function playback(event) {
      if (event.type==='settings' || event.type==='xeno') {state=backend.cardState();stage.refresh();return;}
      if (event.type!=='playback' || voiceEpoch===null) return;
      if (player.epoch!==voiceEpoch) {voiceEpoch=null;stage.status('idle');return;}
      if (['idle','error'].includes(event.phase)) voiceEpoch=null;
      stage.status(event.phase);
      if (event.phase==='error') notice(event.message);
    }
    function play(step,manual=false) {
      if (!valid(step.id)) {stage.close(false);return;}
      if (state.general.voiceEnabled===false) {if (manual) notice('请先打开 RevoPhone 正文语音');return;}
      try {
        const line = vnVoiceLine(state,card,step);
        if (!line) {if (manual) notice('本页没有可播放语音');return;}
        onVoiceStart?.();
        const config = line.narration ? {...state,narration:{...state.narration,voice:'role'}} : state;
        controlVoice(()=>player.start([line],()=>consistent(step.id),config));
        voiceEpoch = player.epoch;
        playback({type:'playback',...player.snapshot()});
      } catch(error) {if (manual) notice(error.message);}
    }

    function photo(id) {
      if (photos.has(id)) return photos.get(id);
      const pending = backend.library.getPhoto(id).then(row=>{
        const url = !stage.closed && row?.blob ? URL.createObjectURL(row.blob) : '';
        photos.set(id,url);
        return url;
      }).catch(()=>{photos.delete(id);return '';});
      photos.set(id,pending);
      return pending;
    }
    let warnedOutfit = false;
    function sprite(name,how) {
      const xeno = state.xeno;
      const entity = getEntity(xeno,name) || (name==='主角' ? xeno.protagonist : null);
      const history = replayOutfit(backend.getChatFloors?.(),context()?.chat,how?.floorId,name);
      if (history && !history.outfit && !warnedOutfit) {
        warnedOutfit = true;
        notice?.('部分旧楼没有匹配的穿搭记录，这些楼层使用当前搭配');
      }
      const ids = vnPortraitChoices(xeno,{...how,card,name,outfit:history?.outfit || entity?.outfit});
      const fallback = pictureUrl(entity?.portraitData,doc.baseURI);
      function firstAvailable(index) {
        if (index>=ids.length) return fallback;
        const choice = photo(ids[index]);
        const next = () => firstAvailable(index+1);
        return typeof choice==='string' ? choice || next() : choice.then(url=>url || next());
      }
      return firstAvailable(0);
    }

    function send(text) {
      const ctxNow = context();
      if (generating(ctxNow)) throw Error('酒馆还在写上一条，请稍候');
      const box = doc.querySelector('#send_textarea'), button = doc.querySelector('#send_but');
      if (!box || !button || !visible(button) || button.disabled) throw Error('酒馆暂时无法发送');
      if (!text) throw Error('请填写接下来的剧情');
      // The Tavern input stays behind the stage, so preserve an unrelated draft there.
      if (box.value.trim() && box.value.trim()!==text) throw Error('酒馆输入框还有草稿，请先处理这段草稿');
      box.value = text;
      box.dispatchEvent(new win.Event('input',{bubbles:true}));
      button.click();
      return true;
    }
    function queueUpdate() {
      if (refresh || !canRead()) return;
      refresh = win.requestAnimationFrame(()=>{
        refresh = 0;
        if (!valid()) stage.close(false);
        else stage.more();
      });
    }

    const title = ctx?.groupId ? ctx.groups?.find(row=>String(row.id)===String(ctx.groupId))?.name : ctx?.name2;
    stage = openVnStage({
      doc,source:{next,valid,pending:()=>generating(context())},look,voice:{
        play,stop:stopAudio,on:()=>state.general.voiceEnabled!==false,
        available:step=>{
          if (!step?.audio) return false;
          try {return Boolean(vnVoiceLine(state,card,step));} catch {return false;}
        }
      },
      save:patch=>{
        if (patch.voice) unlockAudio();
        const vnPlayback = {...state.narration.vnPlayback,...patch};
        try {
          backend.saveNarration({vnPlayback});
          state = backend.cardState();
        } catch(error) {notice(error.message);}
      },
      title,scene:tavernBackground(doc),sprite,send,
      face:(name,user)=>{
        const card = context()?.characters?.find(row=>displayName(row)===name);
        return !user && card?.avatar && card.avatar!=='none' ? '/thumbnail?type=avatar&file='+encodeURIComponent(card.avatar) : '';
      },
      onClose:id=>{
        if (active?.stage===stage) active=null;
        observer?.disconnect();
        win.cancelAnimationFrame(refresh);
        win.clearTimeout(endTimer);
        unsubscribe?.();
        renderOnClose?.();
        for (const url of photos.values()) if (typeof url==='string' && url) URL.revokeObjectURL(url);
        if (id!=null) boxFor(id)?.scrollIntoView({block:'center'});
      }
    });
    active={stage,deferPlaybackRender,rendered:queueUpdate,ended(){
      queueUpdate();
      win.clearTimeout(endTimer);
      endTimer = win.setTimeout(()=>{if (valid()) stage.more(); if (!generating(context())) stage.failed();},800);
    }};
    unsubscribe=backend.subscribe(playback);
    const host = doc.getElementById('chat');
    if (win.MutationObserver) {
      observer=new win.MutationObserver(records=>{
        if (records.some(({target})=>!target.closest?.('[data-sttts-wave]'))) queueUpdate();
      });
      const attributes={attributes:true,attributeFilter:['class','style','hidden','aria-hidden','open','src']};
      if (host) observer.observe(host,{...attributes,childList:true,characterData:true,subtree:true});
      if (doc.head) observer.observe(doc.head,{childList:true,characterData:true,subtree:true,attributes:true});
      observer.observe(doc.body,attributes);
    }
    return true;
  }

  return {open,close:()=>{opening++;active?.stage.close(false);},back:()=>active?.stage.backAction(),
    deferPlaybackRender:render=>active?.deferPlaybackRender(render),
    rendered:()=>active?.rendered(),ended:()=>active?.ended(),choices:()=>floors().map(({id,message})=>({id,name:message.name || ''})),
    narrators:()=>narrators(backend.cardState(),backend.cardKey()),selectNarrator};
}
