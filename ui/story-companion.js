import {COMPANION_GROUPS, COMPANION_IMAGES} from '../core/story-companion.js';
import {LIBRARY_LIMITS} from '../core/library.js';
import {createView, heading, field, input, textArea, select, engines, btn} from './common.js';
import {loadImage} from './draw-images.js';
import {companionChatSheet} from './companion-chat.js';
import {companionImageSheet} from './companion-image.js';
import {companionMemorySheet} from './companion-memory.js';

const customRow = ({label = '', value = ''} = {}) => `<div class="group pad" data-custom-row>
  ${field('字段名称',input('customLabel',label))}
  ${field('内容',textArea('customValue',value,'rows="3"'))}
  ${btn('remove-field','移除字段','chip-button')}</div>`;
const pictureControl = (key,label) => `<div class="companion-picture">
  <img hidden data-preview="${key}" alt="${label}">
  <label class="secondary file-button">选择${label}<input type="file" data-picture="${key}" accept="${COMPANION_IMAGES.join(',')}" aria-label="选择${label}"></label>
  <button type="button" class="text-button" data-remove="${key}" hidden>移除${label}</button></div>`;

export function storyCompanionApp(ctx) {
  const {api,win} = ctx, v = createView(ctx,'story-companion');
  const find = selector => v.root.querySelector(selector);
  const control = key => find(`[data-field="${key}"]`);
  const unsaved = new Map();
  const pictures = {avatar:null, portrait:null}, urls = new Map();
  let revision = null, dirty = false, busy = false, favorites = [], voice = null;
  let imageSheet, memorySheet;
  const dispose = v.dispose;
  v.dispose = () => {
    imageSheet?.close();
    memorySheet?.close();
    for (const url of urls.values()) win.URL.revokeObjectURL(url);
    urls.clear();
    dispose();
  };

  function preview(key,blob) {
    if (urls.has(key)) win.URL.revokeObjectURL(urls.get(key));
    urls.delete(key);
    pictures[key] = blob;
    const img = find(`[data-preview="${key}"]`);
    img.hidden = find(`[data-remove="${key}"]`).hidden = !blob;
    if (!blob) { img.removeAttribute('src'); return; }
    const url = win.URL.createObjectURL(blob);
    urls.set(key,url);
    img.src = url;
  }
  function modified() {
    dirty = true;
    find('[data-status]').textContent = '未保存';
  }
  function render(saved) {
    const fields = saved?.fields || {};
    revision = saved?.revision ?? null;
    voice = saved?.voice || null;
    favorites = api.storyCompanionVoices();
    const sections = COMPANION_GROUPS.map(([title,group],index) =>
      `<details data-group="profile-${index}" ${index===0?'open':''}><summary>${title}</summary><div>${group.map(([key,label,rows]) =>
        field(label,rows ? textArea(key,fields[key],`rows="${rows}"`) : input(key,fields[key]))).join('')}</div></details>`).join('');
    v.draw(heading('剧情伴侣',btn('memory','记忆','chip-button') + btn('private-chat','私聊','chip-button'),'Story Companion') + `
      <p class="hint">私聊使用已保存的文字档案，点击发送才会请求文字模型。所有正文聊天共用这一份档案。只有你手动保存才会修改，切换世界不改变外貌。仅保存在本机当前浏览器，不随备份同步。清除站点数据会丢失档案、记忆、私聊和草稿。</p>
      <fieldset class="companion-form">
        <div class="group pad companion-images">${pictureControl('avatar','头像')}${pictureControl('portrait','立绘')}</div>
        <div class="actions">${btn('image-draft','从图片生成外貌和原创人设草稿')}</div>
        ${sections}
        <details data-group="voice"><summary>音色</summary><div>
          <p class="hint">只记录音色，不会试听或调用语音服务。</p>
          ${favorites.length ? field('从本机收藏填入',select('favorite','',[['','选择收藏'],...favorites.map((row,i)=>[i,engines[row.engine]+' · '+row.name])])) : ''}
          ${field('引擎',select('engine',voice?.engine || '',[['','未设置'],...Object.entries(engines)]))}
          ${field('音色 ID',input('voice',voice?.voice))}
          ${field('模型（可选）',input('model',voice?.model))}
          ${btn('clear-voice','清除音色','chip-button')}
        </div></details>
        <details data-group="custom"><summary>自定义字段</summary><div>
          <div data-custom>${(saved?.custom || []).map(customRow).join('')}</div>
          ${btn('add-field','添加字段')}
        </div></details>
        <div class="savebar"><span class="save-state" data-status aria-live="polite">${saved?'已保存':'待填写'}</span>
          ${btn('reload','重新读取')}${btn('save','保存档案','primary')}</div>
      </fieldset>`);
    for (const key of Object.keys(pictures)) preview(key,saved?.[key] || null);
    dirty = false;
  }

  // A space change refreshes phone views. Never replace an open draft with a late read.
  async function load() {
    if (busy || v.disposed) return;
    busy = true;
    const form = find('fieldset');
    if (form) form.disabled = true;
    try {
      const saved = await api.storyCompanionProfile();
      if (v.disposed) return;
      render(saved);
      ctx.setCompanionAvatar(saved?.avatar || null);
    } catch (error) {
      if (v.disposed) return;
      if (!form) v.draw(heading('剧情伴侣') + '<p class="hint">没有读到本机档案，请重试。</p>' + btn('reload','重新读取'));
      ctx.notify(error.message,{error:true});
    } finally {
      if (form) form.disabled = false;
      busy = false;
    }
  }
  v.refresh = () => { if (!dirty && !imageSheet?.live && !memorySheet?.live) return load(); };
  v.on('input','[data-field]',modified);
  v.on('change','[data-field]',modified);
  v.on('change','[data-field="favorite"]', el => {
    if (!el.value) return;
    voice = favorites[Number(el.value)];
    for (const key of ['engine','voice','model']) control(key).value = voice[key] || '';
    el.value = '';
  });
  v.on('change','[data-picture]',async el => {
    const file = el.files?.[0];
    el.value = '';
    if (!file || busy) return;
    if (!COMPANION_IMAGES.includes(file.type) || !file.size || file.size > LIBRARY_LIMITS.photo)
      throw Error('请选择不超过 12 MB 的 PNG、JPEG、WebP 或 AVIF 图片');
    const form = find('fieldset');
    busy = form.disabled = true;
    try {
      await loadImage(win,file);
      if (v.disposed) return;
      preview(el.dataset.picture,file);
      modified();
    } finally { busy = form.disabled = false; }
  });
  v.on('click','[data-remove]',el => {
    if (busy) return;
    preview(el.dataset.remove,null);
    modified();
  });
  v.on('click','[data-action]',async el => {
    if (busy) return;
    switch (el.dataset.action) {
      case 'image-draft': {
        const form = find('fieldset'), original = revision;
        imageSheet = companionImageSheet(ctx,{pictures,revision,control,modified,
          valid:() => !v.disposed && !busy && form === find('fieldset') && revision === original});
        imageSheet.onClose(() => { imageSheet = null; });
        return;
      }
      case 'memory':
        if (!revision) throw Error('请先填写姓名并保存伴侣档案');
        memorySheet = companionMemorySheet(ctx);
        memorySheet.onClose(() => { memorySheet = null; });
        return;
      case 'private-chat':
        if (!revision) throw Error('请先填写姓名并保存伴侣档案');
        companionChatSheet(ctx,unsaved,revision);
        return;
      case 'reload':
        if (!dirty || await ctx.confirm('重新读取档案？','将丢弃本页尚未保存的修改。')) await load();
        return;
      case 'clear-voice':
        voice = null;
        for (const key of ['engine','voice','model']) control(key).value = '';
        break;
      case 'add-field': {
        const list = find('[data-custom]');
        list.insertAdjacentHTML('beforeend',customRow());
        list.lastElementChild.querySelector('input').focus();
        break;
      }
      case 'remove-field': el.closest('[data-custom-row]').remove(); break;
      case 'save': {
        const fields = {};
        for (const [,group] of COMPANION_GROUPS) for (const [key] of group) fields[key] = control(key).value;
        const custom = [...v.root.querySelectorAll('[data-custom-row]')].map(row =>
          ({label:row.querySelector('input').value, value:row.querySelector('textarea').value}));
        const engine = control('engine').value, id = control('voice').value.trim(), model = control('model').value.trim();
        const descriptor = engine || id || model ? {...(engine===voice?.engine && id===voice?.voice ? voice : {}), engine, voice:id, model} : null;
        const form = find('fieldset');
        busy = form.disabled = true;
        try {
          revision = await api.saveStoryCompanion({fields,custom,voice:descriptor,...pictures},revision);
          if (v.disposed) return;
          dirty = false;
          voice = descriptor;
          find('[data-status]').textContent = '已保存';
          ctx.setCompanionAvatar(pictures.avatar);
          ctx.notify('剧情伴侣档案已保存到本机');
        } finally { busy = form.disabled = false; }
        return;
      }
      default: return;
    }
    modified();
  });
  v.draw(heading('剧情伴侣') + '<p class="hint">正在读取本机档案…</p>');
  load();
  return v;
}
