import {btn,esc} from './common.js';

function turnHTML(turn) {
  const time = new Date(turn.at).toLocaleString();
  return `<div class="day">${turn.here?'当前正文':'其他正文'} · ${esc(turn.label)} · ${esc(time)}</div>
    <div class="msg me"><div class="chat-bubble">${esc(turn.user)}</div></div>
    <div class="msg"><div class="chat-bubble">${esc(turn.reply)}</div></div>`;
}

// Keep local edits per story session. Persist the draft before requesting a reply.
export function companionChatSheet(ctx,unsaved,profileRevision) {
  const {api} = ctx;
  const sheet = ctx.dialog('伴侣私聊','',{top:true});
  const body = sheet.body, find = selector => body.querySelector(selector);
  let busy = false, chat, source, draft, visit, sending, autoRevision;
  const back = '<button type="button" class="secondary" data-sheet-close>返回档案</button>';

  function stale() {
    const input = find('textarea');
    if (!input || visit === api.statusVisit()) return false;
    sending?.abort();
    input.readOnly = true;
    for (const el of body.querySelectorAll('[data-action], [data-story]')) el.disabled = true;
    find('[data-state]').textContent = '正文已切换。请返回档案后重新打开，原草稿不会带到新聊天。';
    return true;
  }
  const stop = api.subscribe(event => {
    if (sheet.live && ['space','settings','chat'].includes(event.type)) stale();
  });
  sheet.onClose(() => { sending?.abort(); stop(); });

  async function load() {
    if (busy) return;
    busy = true;
    body.innerHTML = '<p class="hint">正在读取本机私聊记录…</p>';
    try {
      visit = api.statusVisit();
      chat = api.openCompanionChat(profileRevision);
      const data = await chat.read();
      if (!sheet.live) return;
      source = data.source;
      draft = data.draft;
      autoRevision = data.autoRevision;
      body.innerHTML = `<p class="hint">所有世界的记录都可在这里查看。点击发送会把已保存的伴侣文字档案（含自定义字段）、当前正文下的近期私聊和本条消息发给「引擎 → 文字模型」配置的模型，可能产生费用。</p>
        <div class="companion-history" role="log">${data.turns.map(turnHTML).join('') || '<p class="hint">还没有私聊记录</p>'}</div>
        ${draft ? `<label class="field"><span>当前正文 · ${esc(data.label)}</span>
          <textarea rows="4" placeholder="写给伴侣，草稿只保存在本机"></textarea></label>
          <label class="setting-row">本次附带当前正文最近两层的可见文字<input class="switch" type="checkbox" data-story></label>
          ${autoRevision ? '<p class="hint">自动记忆已开启。发送时可从本条私聊和本次附带的可见正文记录原句，每次最多两条。可在「伴侣 → 记忆」关闭。</p>' : ''}
          <p class="hint" data-state role="status"></p>`
          : '<p class="hint">请打开有明确编号的正文聊天后再写草稿。</p>'}
        <div class="actions">${back}${draft ? btn('save-draft','保存草稿','secondary','disabled')
          + btn('send','发送','primary','disabled') + btn('stop','停止等待','secondary','hidden') : ''}</div>`;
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
    find('[data-action="send"]').disabled = !find('textarea').value.trim();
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
    if (!sheet.live || !action) return;
    if (action === 'stop') { sending?.abort(); return; }
    if (busy) return;
    if (action === 'retry') return load();
    if (stale()) return;
    if (action === 'discard') { unsaved.delete(source); return load(); }
    const send = action === 'send';
    if (!send && action !== 'save-draft') return;
    const input = find('textarea'), pending = unsaved.get(source);
    if (input.readOnly || (send ? !input.value.trim() : !pending)) return;
    const story = find('[data-story]'), status = find('[data-state]');
    busy = input.readOnly = story.disabled = true;
    find('[data-action="save-draft"]').disabled = find('[data-action="send"]').disabled = true;
    let error, sent = false, added;
    try {
      if (pending || input.value !== draft.text || (send && !ctx.win.navigator.locks?.request)) {
        // Without Web Locks, take a fresh revision even for an already saved draft.
        // Two tabs submitting the same revision cannot both pass this write.
        status.textContent = '正在保存草稿…';
        draft = await chat.saveDraft(input.value,draft.revision);
        if (unsaved.get(source) === pending) unsaved.delete(source);
      }
      if (send && sheet.live && !stale()) {
        sending = new ctx.win.AbortController();
        status.textContent = '草稿已保存，正在等待伴侣回复…';
        find('[data-action="send"]').hidden = true;
        find('[data-action="stop"]').hidden = false;
        const includeStory = story.checked;
        story.checked = false;
        added = await chat.send(draft.revision,{signal:sending.signal,includeStory,autoRevision});
        sent = true;
      }
    } catch (err) {
      error = err?.message || '本次操作未完成，请重新读取私聊。';
    } finally {
      sending = null;
      busy = false;
    }
    if (!sheet.live || stale()) return;
    if (sent) {
      if (added === null) ctx.notify('回复已保存，自动记忆未写入。无需重新发送。',{error:true});
      else if (added) ctx.notify('新增 '+added+' 条伴侣记忆，可在「记忆」中查看');
      return load();
    }
    input.readOnly = story.disabled = false;
    find('[data-action="send"]').hidden = false;
    find('[data-action="stop"]').hidden = true;
    update();
    if (error) status.textContent = error;
  });
  load();
}
