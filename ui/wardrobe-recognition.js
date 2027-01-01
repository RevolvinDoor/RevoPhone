import {esc} from './common.js';
import {OUTFIT_LABELS} from '../core/wardrobe-sets.js';

const note = text => `<p class="help-copy" data-keep-hint>${esc(text)}</p>`;
const close = '<button type="button" class="secondary" data-sheet-close>关闭</button>';
const slotName = slot => '服饰与饰品 · ' + OUTFIT_LABELS[slot];

function details(item) {
  return note([item.name, item.summary || '未填写单品描述', item.id && '编号 ' + item.id,
    item.abilities && '能力：' + item.abilities, item.abilityConditions && '条件：' + item.abilityConditions
  ].filter(Boolean).join('\n'));
}

// Keep the whole review in one sheet. Closing it invalidates the host-side
// preview, including a pending write that has not reached its commit point.
export function recognizeWorn(ctx, wearerId) {
  const {api} = ctx, visit = api.statusVisit();
  const controller = new ctx.win.AbortController();
  const review = api.openWornReview(wearerId, controller.signal);
  const {wearer,rows,skipped} = review;
  const d = ctx.dialog('识别当前穿戴', '');
  const current = () => {
    if (d.live && visit !== api.statusVisit()) d.close();
    return d.live;
  };
  const stop = api.subscribe(e => {
    if (['space','soul','settings','xeno'].includes(e.type)) current();
  });
  d.onClose(() => { controller.abort(); stop(); });
  const drafts = rows.map(row => ({...row.draft}));
  const find = selector => d.body.querySelector(selector);
  function show(content, back) {
    d.body.innerHTML = `<div class="xeno-sheet-form">
      ${note([wearer.name, wearer.bodySource || wearer.body].filter(Boolean).join(' · '))}
      ${content}
      <div role="alert" class="help-copy error-copy" data-error></div>
      <div class="actions">${back ? '<button type="button" class="secondary" data-back>返回</button>' : ''}${close}</div>
    </div>`;
    if (back) find('[data-back]').onclick = back;
    d.body.scrollTop = 0;
  }
  function problem(error) {
    if (!current()) return;
    const box = find('[data-error]');
    box.textContent = error?.message || '操作未完成，请重新打开衣柜核对';
    box.scrollIntoView({block:'nearest'});
  }
  function list() {
    show(note('仅在本机读取当前记录，每次选择一栏。保留原穿戴文字，不换装，不写入正文。') +
      Object.keys(OUTFIT_LABELS).map(slot => {
        const i = rows.findIndex(r => r.slot === slot);
        if (i < 0) return note(OUTFIT_LABELS[slot] + ' · 跳过 · ' +
          (skipped.find(s => s.slot === slot)?.reason || '无有效穿戴记录'));
        const {text,matches} = rows[i];
        const label = !matches.length ? '编辑新单品' : matches.some(m => m.id) ? '选择已有单品' : '查看冲突';
        return `<section class="group pad"><strong>${slotName(slot)}</strong>${note(text)}
          <button type="button" class="secondary" data-row="${i}">${label}</button></section>`;
      }).join(''));
    for (const button of d.body.querySelectorAll('[data-row]')) {
      const i = Number(button.dataset.row);
      button.onclick = () => rows[i].matches.length ? choose(i, rows[i].matches) : edit(i);
    }
  }
  const source = i => `<strong>${slotName(rows[i].slot)}</strong>${note('原穿戴记录：' + rows[i].text)}`;
  function edit(i) {
    const draft = drafts[i];
    show(source(i) + note('未匹配到单品。可按已有名称重新匹配，或登记到跨聊天共享的衣柜。类别和栏位固定。') +
      `<label class="xeno-field-inline"><span>单品名称（1–160 字）</span><textarea class="xeno-textarea" rows="2" data-name></textarea></label>
       <label class="xeno-field-inline"><span>单品描述（最多 400 字）</span><textarea class="xeno-textarea" rows="4" data-summary></textarea></label>
       <button type="button" class="primary" data-preview>核对匹配并预览</button>`, list);
    for (const key of ['name','summary']) {
      const field = find('[data-'+key+']');
      field.value = draft[key];
      field.oninput = () => { draft[key] = field.value; };
    }
    find('[data-preview]').onclick = () => preview(i, '', () => edit(i));
  }
  function choose(i, matches) {
    show(source(i) + note('已有匹配，不能重复登记。只能选用已拥有、空闲且同栏的服饰。') +
      matches.map((m,n) => m.conflict ? note((m.name || '匹配项') + ' · ' + m.conflict) :
        `<section class="group pad">${details(m)}<button type="button" class="secondary" data-pick="${n}">选择并预览</button></section>`
      ).join(''), rows[i].matches.length ? list : () => edit(i));
    for (const button of d.body.querySelectorAll('[data-pick]')) {
      button.onclick = () => preview(i, matches[Number(button.dataset.pick)].id, () => choose(i, matches));
    }
  }
  function preview(i, itemId, back) {
    if (!current()) return;
    try {
      const plan = review.preview(rows[i].slot, {...drafts[i],itemId});
      if (plan.matches) return choose(i, plan.matches);
      const create = plan.kind === 'register';
      show(source(i) + (create ? '<strong>新建共享衣柜单品</strong>' : '<strong>关联已有单品</strong>') +
        details(plan.item) + note('仅绑定到当前聊天的原栏位。保存后可在此撤销本次绑定，单品仍保留。') +
        `<button type="button" class="primary" data-save>${create ? '确认登记并绑定' : '确认绑定已有单品'}</button>`, back);
      find('[data-save]').onclick = () => save(i, plan.item.name, plan.confirm);
    } catch (error) { problem(error); }
  }
  let busy = false;
  async function save(i, name, commit, catalog = '') {
    if (busy || !current()) return;
    busy = true;
    const button = find('[data-save]'), label = button.textContent;
    button.disabled = true;
    button.textContent = '正在保存，请勿关闭…';
    find('[data-error]').textContent = '';
    const back = find('[data-back]');
    if (back) back.disabled = true;
    try {
      const result = await commit();
      if (!current()) return;
      if (result.catalog) {
        catalog = (result.catalog === 'queued' ? '共享目录已排队保存，尚未确认写入。' : '共享目录保存结果未确认，请先核对衣柜。') +
          '如重新打开聊天后单品缺失，可从原穿戴文字重新识别。';
      }
      show(source(i) + note('单品：' + name) +
        note(result.undo ? '本机已保存绑定。关闭后不再提供本次撤销。' : '本机已撤销本次绑定，衣柜单品保留。') +
        note(result.mirrored ? '聊天文件已同步。' : '聊天文件同步未确认。') + (catalog ? note(catalog) : '') +
        (result.undo ? '<button type="button" class="secondary" data-save>仅撤销本次绑定</button>' : ''));
      if (result.undo) find('[data-save]').onclick = () => save(i, name, result.undo, catalog);
    } catch (error) {
      button.disabled = false;
      button.textContent = label;
      if (back) back.disabled = false;
      problem(error);
    } finally { busy = false; }
  }
  list();
}
