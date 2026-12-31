import {btn,esc} from './common.js';

function turnHTML(turn) {
  const time = new Date(turn.at).toLocaleString();
  return `<div class="day">${turn.here?'当前正文':'其他正文'} · ${esc(turn.label)} · ${esc(time)}</div>
    <div class="msg me"><div class="chat-bubble">${esc(turn.user)}</div></div>
    <div class="msg"><div class="chat-bubble">${esc(turn.reply)}</div></div>`;
}

// Unsaved edits belong to the open phone, keyed by exact story session. Only
// “保存草稿” persists them. Closing the sheet returns to the untouched profile editor.
export function companionChatSheet(ctx,unsaved) {
  const {api} = ctx;
  const sheet = ctx.dialog('伴侣私聊 · 预览','',{top:true});
  const body = sheet.body, find = selector => body.querySelector(selector);
  let busy = false, chat, source, draft, visit;
  const back = '<button type="button" class="secondary" data-sheet-close>返回档案</button>';

  function stale() {
    const input = find('textarea');
    if (!input || visit === api.statusVisit()) return false;
    input.readOnly = true;
    find('[data-action="save-draft"]').disabled = true;
    find('[data-state]').textContent = '正文已切换。请返回档案后重新打开，原草稿不会带到新聊天。';
    return true;
  }
  const stop = api.subscribe(event => {
    if (sheet.live && ['space','settings','chat'].includes(event.type)) stale();
  });
  sheet.onClose(stop);

  async function load() {
    if (busy) return;
    busy = true;
    body.innerHTML = '<p class="hint">正在读取本机私聊记录…</p>';
    try {
      visit = api.statusVisit();
      chat = api.openCompanionDraft();
      const data = await chat.read();
      if (!sheet.live) return;
      source = data.source;
      draft = data.draft;
      body.innerHTML = `<p class="hint">所有世界共用这个私聊窗口。草稿分正文聊天保存，尚未开放发送或模型回复。</p>
        <div class="companion-history" role="log">${data.turns.map(turnHTML).join('') || '<p class="hint">还没有私聊记录</p>'}</div>
        ${draft ? `<label class="field"><span>当前正文 · ${esc(data.label)}</span>
          <textarea rows="4" placeholder="写下想说的话，点保存草稿后留在本机"></textarea></label>
          <p class="hint" data-state role="status"></p>`
          : '<p class="hint">请打开有明确编号的正文聊天后再写草稿。</p>'}
        <div class="actions">${back}${draft ? btn('save-draft','保存草稿','primary','disabled') : ''}</div>`;
      const log = find('[role="log"]');
      log.scrollTop = log.scrollHeight;
      if (!draft) return;
      const local = unsaved.get(source);
      if (local?.text === draft.text) unsaved.delete(source);
      const input = find('textarea');
      input.value = unsaved.get(source)?.text ?? draft.text;
      if (unsaved.has(source) && local.revision !== draft.revision) {
        input.readOnly = true;
        find('[data-state]').innerHTML = '另一窗口已修改草稿。请先复制上方未保存的内容，再放弃本页修改。' +
          btn('discard','放弃本页修改并重新读取','chip-button');
      } else update();
      stale();
    } catch (error) {
      if (sheet.live) body.innerHTML = `<p class="hint">${esc(error.message)}</p><div class="actions">${back}${btn('retry','重新读取')}</div>`;
    } finally { busy = false; }
  }

  function update() {
    const changed = find('textarea').value !== draft.text;
    find('[data-action="save-draft"]').disabled = !changed;
    find('[data-state]').textContent = changed ? '尚未保存到本机' : draft.text ? '草稿已保存在本机' : '';
  }
  body.addEventListener('input',event=>{
    if (!sheet.live || !event.target.matches('textarea') || event.target.readOnly || stale()) return;
    const text = event.target.value;
    if (text === draft.text) unsaved.delete(source);
    else unsaved.set(source,{text,revision:draft.revision});
    update();
  });
  body.addEventListener('click',async event=>{
    const action = event.target.closest('button')?.dataset.action;
    if (!sheet.live || busy || !action) return;
    if (action === 'retry') return load();
    if (stale()) return;
    if (action === 'discard') { unsaved.delete(source); return load(); }
    if (action !== 'save-draft' || !unsaved.has(source)) return;
    const input = find('textarea'), pending = unsaved.get(source);
    busy = input.readOnly = true;
    find('[data-action="save-draft"]').disabled = true;
    try {
      draft = await chat.saveDraft(pending.text,pending.revision);
      if (unsaved.get(source) === pending) unsaved.delete(source);
      if (sheet.live && !stale()) { input.readOnly = false; update(); }
    } catch (error) {
      if (sheet.live && !stale()) {
        input.readOnly = false;
        update();
        find('[data-state]').textContent = error.message;
      }
    } finally { busy = false; }
  });
  load();
}
