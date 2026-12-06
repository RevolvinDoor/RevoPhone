import {pickVnPortrait} from './core/vn-portraits.js';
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

export function visibleStoryPages(box,{id,speaker='',lines=[],marker}={}) {
  for (let el=box; el; el=el.parentElement) if (!visible(el)) return [];
  const pages = [];
  let text = '';
  const flush = () => {
    if (compact(text)) pages.push({id,text:text.trim(),speaker});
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
          audio:compact(text)===compact(line.translation || line.text) ? line : null});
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

export function createVisualNovel({doc = document, context, backend, messageLines, marker, notice}) {
  let closeStage;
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
      <nav aria-label="视觉小说翻页"><button type="button" data-vn-prev>上一页</button><button type="button" data-vn-audio>播放缓存语音</button><button type="button" data-vn-next>下一页</button></nav>`;
    const find = selector => dialog.querySelector('[data-vn-'+selector+']');
    const backdrop = dialog.querySelector('.sttts-vn-backdrop');
    const urls = new Map();
    let cursor = 0, ticket = 0, sound = null, soundUrl = '', audioAttempt = 0;
    function stopAudio() {
      audioAttempt++;
      sound?.pause(); sound = null;
      if (soundUrl) URL.revokeObjectURL(soundUrl);
      soundUrl = '';
    }
    function close(restore = true) {
      if (closeStage !== close) return;
      closeStage = null;
      stopAudio();
      for (const url of urls.values()) URL.revokeObjectURL(url);
      dialog.close(); dialog.remove();
      if (restore) entries.find(row=>row.id===pages[cursor].id)?.box.scrollIntoView({block:'center'});
    }
    async function draw(delta = 0) {
      cursor = Math.max(0,Math.min(pages.length-1,cursor+delta));
      const page = pages[cursor], aim = ++ticket;
      stopAudio();
      find('floor').textContent = '第 '+page.id+' 楼 · '+(cursor+1)+' / '+pages.length;
      find('speaker').textContent = page.speaker || '';
      find('text').textContent = page.text || '';
      dialog.querySelector('.sttts-vn-caption').hidden = !page.text;
      find('prev').disabled = !cursor;
      find('next').textContent = cursor === pages.length-1 ? '完成' : '下一页';
      find('audio').hidden = !page.audio;
      find('picture').hidden = !page.image;
      if (page.image) find('picture').src = page.image;
      else find('picture').removeAttribute('src');
      const bg = pages.slice(0,cursor+1).reverse().find(row=>row.image)?.image;
      backdrop.style.backgroundImage = bg ? 'url('+JSON.stringify(bg)+')' : '';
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
    find('audio').onclick = async () => {
      stopAudio();
      const attempt = audioAttempt, aim = ticket;
      try {
        const file = await backend.audioFile({line:pages[cursor].audio});
        if (closeStage!==close || aim!==ticket || attempt!==audioAttempt) return;
        soundUrl = URL.createObjectURL(file.blob);
        sound = new doc.defaultView.Audio(soundUrl);
        await sound.play();
      } catch { if (closeStage===close && aim===ticket && attempt===audioAttempt) notice('这一句没有可播放的缓存语音'); }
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
    draw().catch(error=>notice(error.message));
  }
  return {open, close:()=>closeStage?.(false), choices:()=>floors().map(({id,name})=>({id,name}))};
}
