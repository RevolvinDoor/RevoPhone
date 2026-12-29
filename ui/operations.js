import {esc} from './common.js';

// Keep wording in this phone only. Never put it in the net changes saved with the chat.
const drafts = new WeakMap();

export function openOperationReview({api,dialog,notify,run}) {
  const review = api.reviewOperations();
  if (!review.rows.length) {
    drafts.delete(api);
    notify('还没有待输出的变化。手动换装或使用异构终端后，点这里预览。');
    return;
  }
  let draft = drafts.get(api);
  if (!draft || draft.visit!==review.visit || draft.revision!==review.revision) {
    draft = {visit:review.visit,revision:review.revision,format:'brief',edits:new Map()};
    drafts.set(api,draft);
  }
  const rows = review.rows.slice();
  const d = dialog('输出到正文', `
    <div class="operation-review">
      <div class="segmented" aria-label="输出格式">
        <button type="button" data-format="brief" aria-pressed="true">简洁</button>
        <button type="button" data-format="detail" aria-pressed="false">详细</button>
      </div>
      <p class="operation-hint" data-format-help></p>
      <div data-operation-list></div>
      <p class="operation-hint">移除只清掉待输出的文字。填入后可以继续编辑，由你发送。</p>
      <div class="actions">
        <button type="button" class="secondary" data-clear>清空</button>
        <button type="button" class="primary" data-append>追加到输入框</button>
      </div>
    </div>`);
  const list = d.body.querySelector('[data-operation-list]');
  const clear = d.body.querySelector('[data-clear]');
  const wording = row => draft.edits.get(row.key)?.[draft.format] ?? row[draft.format];
  const render = () => {
    const {format} = draft;
    clear.textContent = '清空';
    d.body.querySelector('[data-format-help]').textContent = format==='brief'
      ? '只写最后发生的变化。可以逐条修改。'
      : '补充已有的外观、能力和生效条件。两种格式可分别编辑。';
    for (const b of d.body.querySelectorAll('[data-format]')) b.setAttribute('aria-pressed',String(b.dataset.format===format));
    // HTML strips the first newline after <textarea>. Supply one to preserve the user's own.
    list.innerHTML = rows.map((row,index)=>`
      <section class="operation-row">
        <header><label for="operation-${index}">${esc(row.title)}</label>
          <button type="button" data-remove="${index}">移除</button>
        </header>
        <textarea id="operation-${index}" data-line="${index}" rows="${format==='detail'?4:2}">\n${esc(wording(row))}</textarea>
      </section>`).join('');
  };
  render();
  d.body.addEventListener('input',event=>{
    const line = event.target.dataset.line;
    if (!d.live || line===undefined) return;
    const {key} = rows[Number(line)];
    draft.edits.set(key,{...draft.edits.get(key),[draft.format]:event.target.value});
    clear.textContent = '清空';
  });
  d.body.addEventListener('click',event=>run(()=>{
    const b = event.target.closest('button');
    if (!b || !d.live) return;
    if (b.dataset.format) {
      draft.format = b.dataset.format;
      render();
    } else if (b.dataset.remove!==undefined) {
      const index = Number(b.dataset.remove);
      const {key} = rows[index];
      review.revision = api.discardOperations(review,key);
      draft.revision = review.revision;
      draft.edits.delete(key);
      rows.splice(index,1);
      if (rows.length) render();
      else { drafts.delete(api); d.close(); }
    } else if (b===clear) {
      if (clear.textContent==='清空') { clear.textContent='确认清空'; return; }
      api.discardOperations(review);
      drafts.delete(api);
      d.close();
    } else if (b.hasAttribute('data-append')) {
      const text = rows.map(row=>wording(row).trim()).filter(Boolean).join('\n');
      if (!text) { notify('请先填写要输出的内容'); return; }
      api.appendOperations(review,text);
      drafts.delete(api);
      d.close();
    }
  }));
  function checkReview() {
    if (!d.live) return;
    try {
      const current = api.reviewOperations();
      if (current.visit===review.visit && current.revision===review.revision) return;
    } catch {}
    d.close();
  }
  const unsubscribe = api.subscribe(event=>{
    // A removal emits synchronously, before discardOperations returns the new revision.
    if (event.type==='operations') queueMicrotask(checkReview);
    else if (['space','soul','xeno'].includes(event.type)) checkReview();
  });
  d.onClose(unsubscribe);
}
