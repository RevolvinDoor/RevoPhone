import {esc} from './common.js';

export function openOperationReview({api,dialog,notify,run}) {
  const review = api.reviewOperations();
  if (!review.rows.length) {
    notify('还没有待输出的变化。手动换装或使用异构终端后，点这里预览。');
    return;
  }
  const rows = review.rows.map(row=>({...row}));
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
  let format = 'brief';
  const render = () => {
    clear.textContent = '清空';
    d.body.querySelector('[data-format-help]').textContent = format==='brief'
      ? '只写最后发生的变化。可以逐条修改。'
      : '补充已有的外观、能力和生效条件。两种格式可分别编辑。';
    for (const b of d.body.querySelectorAll('[data-format]')) b.setAttribute('aria-pressed',String(b.dataset.format===format));
    list.innerHTML = rows.map((row,index)=>`
      <section class="operation-row">
        <header><label for="operation-${index}">${esc(row.title)}</label>
          <button type="button" data-remove="${index}">移除</button>
        </header>
        <textarea id="operation-${index}" data-line="${index}" rows="${format==='detail'?4:2}">${esc(row[format])}</textarea>
      </section>`).join('');
  };
  render();
  d.body.addEventListener('input',event=>{
    const line = event.target.dataset.line;
    if (line!==undefined) rows[Number(line)][format] = event.target.value;
    clear.textContent = '清空';
  });
  d.body.addEventListener('click',event=>run(()=>{
    const b = event.target.closest('button');
    if (!b || !d.live) return;
    if (b.dataset.format) {
      format = b.dataset.format;
      render();
    } else if (b.dataset.remove!==undefined) {
      const index = Number(b.dataset.remove);
      review.revision = api.discardOperations(review,rows[index].key);
      rows.splice(index,1);
      if (rows.length) render();
      else d.close();
    } else if (b===clear) {
      if (clear.textContent==='清空') { clear.textContent='确认清空'; return; }
      api.discardOperations(review);
      d.close();
    } else if (b.hasAttribute('data-append')) {
      const text = rows.map(row=>row[format].trim()).filter(Boolean).join('\n');
      if (!text) { notify('请先填写要输出的内容'); return; }
      api.appendOperations(review,text);
      d.close();
    }
  }));
  const unsubscribe = api.subscribe(event=>{
    if (!['space','soul','xeno'].includes(event.type)) return;
    try { if (api.reviewOperations().visit===review.visit) return; } catch {}
    d.close();
  });
  d.onClose(unsubscribe);
}
