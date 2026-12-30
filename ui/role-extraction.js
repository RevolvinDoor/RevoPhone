import {esc, field, input, textArea} from './common.js';
import {icon} from './icons.js';

export async function roleExtractionSheet(ctx, refresh) {
  const {api} = ctx, visit = api.statusVisit();
  const d = ctx.dialog('批量提取角色', '<p class="help-copy">正在读取当前人设和已启用的世界书…</p>');
  const controller = new ctx.win.AbortController();
  const valid = () => {
    if (d.live && api.statusVisit() !== visit) d.close();
    return d.live;
  };
  const stop = api.subscribe(e => { if (['space','soul','settings','xeno'].includes(e.type)) valid(); });
  d.onClose(() => { controller.abort(); stop(); });
  const error = e => {
    if (!valid()) return;
    const box = d.body.querySelector('[data-problem]');
    if (box) { box.textContent = e.message; box.scrollIntoView({block:'nearest'}); }
    else d.body.innerHTML = '<p class="help-copy error-copy">' + esc(e.message) + '</p>';
  };
  let session;
  try { session = await api.roleExtraction(); } catch (e) { return error(e); }
  if (!valid() || session.visit !== visit) return d.close();
  const {sources} = session;
  if (!sources.length) {
    d.body.innerHTML = '<p class="help-copy">没有读到当前人设或已启用的世界书条目。请检查酒馆资料与世界书读取权限。</p>';
    return;
  }
  const chosen = new Set();
  d.body.innerHTML = '<p class="hint" data-keep-hint>仅将勾选资料的标题和全文发给当前文字模型。不会修改世界书或手机过滤设置。搜索不会清除勾选。</p>'
    + '<div class="vibe-search">' + icon('search') + '<input type="search" data-source-search placeholder="搜索书名、标题、关键词或正文" aria-label="搜索角色资料"></div>'
    + '<div class="lore-list" data-sources></div>'
    + '<details><summary data-count>已选 0 项 · 查看发送资料</summary><pre class="help-copy" data-preview></pre></details>'
    + '<p class="help-copy error-copy" role="alert" data-problem></p>'
    + '<div class="actions"><button type="button" class="primary" data-extract disabled>发送所选并提取</button></div>';
  const find = selector => d.body.querySelector(selector);
  const send = find('[data-extract]');
  function paint() {
    const query = find('[data-source-search]').value.trim().toLowerCase();
    find('[data-sources]').innerHTML = sources.map((row, i) => {
      if (query && ![row.book, row.title, ...row.keys, row.content].some(s => s.toLowerCase().includes(query))) return '';
      return '<label class="lore-entry"><span class="row-text"><strong>' + esc(row.title) + '</strong><small>'
        + esc(row.book || '酒馆人设') + ' · ' + row.content.length + ' 字</small><small>' + esc(row.content.slice(0,80)) + '</small></span>'
        + '<input type="checkbox" class="switch" data-source="' + i + '" ' + (chosen.has(i) ? 'checked' : '') + '></label>';
    }).join('') || '<p class="hint">没有匹配的资料。</p>';
  }
  paint();
  find('[data-source-search]').addEventListener('input', paint);
  find('[data-sources]').addEventListener('change', e => {
    if (!valid()) return;
    const i = Number(e.target.dataset.source);
    if (e.target.checked) chosen.add(i); else chosen.delete(i);
    find('[data-count]').textContent = '已选 ' + chosen.size + ' 项 · 查看发送资料';
    find('[data-problem]').textContent = '';
    send.disabled = true;
    try {
      find('[data-preview]').textContent = chosen.size ? session.preview([...chosen]) : '';
      send.disabled = !chosen.size;
    } catch (e) { error(e); }
  });
  send.addEventListener('click', async () => {
    if (!valid() || send.disabled) return;
    send.disabled = true;
    send.textContent = '正在提取…';
    find('[data-sources]').inert = true;
    find('[data-source-search]').disabled = true;
    try {
      const rows = await session.extract([...chosen], controller.signal);
      if (!valid()) return;
      review(rows);
    } catch (e) {
      if (!valid()) return;
      send.disabled = false;
      send.textContent = '重新发送所选并提取';
      find('[data-sources]').inert = false;
      find('[data-source-search]').disabled = false;
      error(e);
    }
  });

  function review(rows) {
    const problems = session.problems(rows);
    d.body.innerHTML = '<p class="hint" data-keep-hint>核对并勾选要新增的普通角色。仅保留长期资料与固定外貌，不填写当前身体、衣物或临时状态。重名不会覆盖，关闭即放弃。</p>'
      + rows.map((r, i) => '<section class="group pad" data-candidate><label class="setting-row"><strong>登记候选 ' + (i + 1)
        + '</strong><input class="switch" type="checkbox" data-include></label>'
        + field('姓名',input('name',r.name)) + field('角色资料',textArea('persona',r.persona,'rows="3"'))
        + field('固定外貌 Tag',textArea('appearance',r.appearance,'rows="2"'))
        + '<p class="hint error-copy" data-issue>' + esc(problems[i]) + '</p></section>').join('')
      + '<p class="help-copy error-copy" role="alert" data-problem></p>'
      + '<div class="actions"><button class="primary" type="button" data-register disabled>确认登记所选</button></div>';
    d.body.scrollTop = 0;
    const blocks = [...d.body.querySelectorAll('[data-candidate]')], save = find('[data-register]');
    const selected = () => blocks.filter(b => b.querySelector('[data-include]').checked);
    d.body.addEventListener('input', e => {
      const block = e.target.closest('[data-candidate]');
      if (!block) return;
      block.querySelector('[data-issue]').textContent = '';
      find('[data-problem]').textContent = '';
      const count = selected().length;
      save.disabled = !count;
      save.textContent = count ? '确认登记 ' + count + ' 人' : '确认登记所选';
    });
    save.addEventListener('click', () => {
      if (!valid() || save.disabled) return;
      save.disabled = true;
      try {
        const count = session.register(selected().map(b => Object.fromEntries(
          [...b.querySelectorAll('[data-field]')].map(el => [el.dataset.field, el.value]))));
        d.close();
        refresh();
        ctx.notify('已新增 ' + count + ' 位角色');
      } catch (e) { save.disabled = false; error(e); }
    });
  }
}
