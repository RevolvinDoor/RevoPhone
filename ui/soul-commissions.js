import {esc} from './common.js';

const tabs = {available:'可接取', active:'进行中', history:'完成历史', custom:'自定义委托'};

function editor(draft, publishers) {
  const publisher = publishers
    ? `<select data-task="publisher">${publishers.map(name=>`<option${name===draft.publisher?' selected':''}>${esc(name)}</option>`).join('')}</select>`
    : `<input data-task="publisher" value="${esc(draft.publisher)}">`;
  return `<div class="soul-profile-form">
    <label>委托名称<input data-task="title" value="${esc(draft.title)}"></label>
    <label>说明<textarea data-task="description" rows="3">${esc(draft.description)}</textarea></label>
    <label>发布人${publisher}</label>
    <label>奖励点数<input data-task="reward" inputmode="numeric" placeholder="请填写正整数" value="${esc(draft.reward)}"></label>
    ${publishers ? `<p class="hint" data-keep-hint>请核对模型建议的内容和点数。加入后仍需手动接取。</p>
      <div class="actions"><button type="button" class="secondary" data-commission="discard">放弃草稿</button>
      <button type="button" class="primary" data-commission="save">确认加入可接取</button></div>`
    : `<p class="hint" data-keep-hint>接取后内容固定。完成后由你确认领取，每份委托只能领取一次。</p>
      <button type="button" class="primary" data-commission="accept">接取委托</button>`}
  </div>`;
}

function card(task, tab, confirming) {
  const history = tab === 'history';
  const actions = tab === 'available'
    ? '<div class="soul-card-actions"><button type="button" class="primary" data-commission="take">接取委托</button></div>'
    : confirming
      ? `<p class="hint" data-keep-hint>确认已完成这份委托并领取 ${esc(task.reward)} 点？</p>
       <div class="soul-card-actions"><button type="button" class="secondary" data-commission="cancel">取消</button>
       <button type="button" class="primary" data-commission="claim">确认领取</button></div>`
      : `<div class="soul-card-actions"><button type="button" class="primary" data-commission="review">完成并领取</button></div>`;
  return `<article class="soul-card soul-card-body" data-task-id="${esc(task.id)}">
    <div class="soul-control-row"><strong>${esc(task.title)}</strong><span>${history ? '已领取' : '奖励'} ${esc(task.reward)} 点</span></div>
    <p class="soul-signature">${esc(task.description)}</p>
    <small>发布人 · ${esc(task.publisher)}</small>
    ${history ? '' : actions}
  </article>`;
}

export function commissionSheet(ctx) {
  const board = ctx.api.openSoulCommissions();
  const d = ctx.dialog('Soul · 委托', '<p role="status">正在读取委托…</p>');
  let controller, preview;
  let tab = 'active', data, draft = {}, review = '', busy = false;
  const check = () => {
    if (d.live && !board.current()) d.close();
    return d.live;
  };
  function discard() {
    controller?.abort();
    controller = preview = null;
  }
  d.onClose?.(discard);
  async function generate() {
    if (controller) return;
    const request = controller = new AbortController();
    paint();
    try {
      const result = await ctx.api.generateSoulCommission(request.signal);
      if (controller === request && check()) preview = result;
    } catch (error) {
      if (controller === request && check()) ctx.notify(error.message,{error:true});
    } finally {
      if (controller === request && check()) {
        if (!preview) discard();
        paint();
      }
    }
  }
  function generation() {
    if (preview) return editor(preview.draft, preview.publishers);
    if (controller) return `<p role="status">正在生成委托…</p><button type="button" class="secondary" data-commission="discard">取消生成</button>`;
    return `<p class="hint" data-keep-hint>将近期可见剧情和其中出现的联系人姓名发给手机文字模型，可能产生费用。先预览，再决定是否加入。</p>
      <button type="button" class="primary" data-commission="generate">根据剧情生成</button>`;
  }
  function paint() {
    const history = tab === 'history';
    const tasks = history ? data.history.slice().sort((a,b)=>b.completedAt-a.completedAt) : (data[tab] || []).slice().reverse();
    const list = tasks.length ? `<div class="soul-cards">${tasks.map(t=>card(t,tab,review===t.id)).join('')}</div>`
      : `<p class="help-copy">${history ? '还没有完成的委托。' : tab==='available' ? '暂无可接取的委托。' : '还没有进行中的委托。可在「可接取」生成，或自行填写。'}</p>`;
    d.body.innerHTML = `<div class="soul-control-row"><strong>本聊天点数</strong><strong data-balance>${data.balance}</strong></div>
      <p class="hint" data-keep-hint>委托不写入剧情。点数与零钱分开，领取和兑换不随剧情回退。仅保存在本机当前浏览器，不随备份或聊天文件同步。清除浏览器数据会丢失记录，聊天改名或删除后可能无法访问。</p>
      ${data.missingSkins ? `<p role="alert">有 ${data.missingSkins} 件已兑换皮躯被替换或缺少商品编号。原收据仍在，同名新品不会继承兑换权。</p>` : ''}
      <nav class="soul-sections" aria-label="委托记录">${Object.entries(tabs).map(([key,label])=>
        `<button type="button" data-commission="${key}" aria-pressed="${key===tab}">${label}</button>`).join('')}</nav>
      ${tab==='available' ? generation() : ''}
      ${tab==='custom' ? editor(draft) : tab==='available' && controller ? '' : list}`;
  }
  async function load() {
    try {
      data = await board.read();
      if (check()) paint();
    } catch (error) {
      if (check()) d.body.innerHTML = `<p role="alert">${esc(error.message)}</p><button type="button" data-commission="retry" class="secondary">重新读取</button>`;
    }
  }
  d.body.addEventListener('input', e=>{
    const fields = tab==='custom' ? draft : preview?.draft;
    if (fields && e.target.dataset.task && !busy && check()) fields[e.target.dataset.task] = e.target.value;
  });
  d.body.addEventListener('click', async e=>{
    const button = e.target.closest('[data-commission]');
    if (!button || busy || !check() || !d.body.contains(button)) return;
    const action = button.dataset.commission;
    if (Object.hasOwn(tabs,action)) {
      if (controller && !preview && action!==tab) discard();
      tab = action; review = ''; paint(); return;
    }
    if (action==='generate' && tab==='available') return generate();
    if (action==='discard') { discard(); paint(); return; }
    const id = button.closest('[data-task-id]')?.dataset.taskId;
    if (action==='review' || action==='cancel') { review = action==='review' ? id : ''; paint(); return; }
    busy = true;
    const controls = d.body.querySelectorAll('button,input,textarea,select');
    for (const el of controls) el.disabled = true;
    try {
      if (action==='retry') return await load();
      let result;
      if (action==='accept' || action==='save') {
        const fields = action==='save' ? preview?.draft : draft;
        if (!fields?.title?.trim() || !fields.description?.trim() || !fields.publisher?.trim())
          throw Error('请填写委托名称、说明和发布人');
        const reward = Number(fields.reward);
        if (!/^\d+$/.test(fields.reward) || !Number.isSafeInteger(reward) || reward<=0)
          throw Error('请填写有效的正整数点数');
        if (action==='save') {
          result = await preview.confirm({...fields,reward});
          discard();
        } else {
          draft.id ??= crypto.randomUUID();
          result = await board.accept({...draft,reward});
          draft = {};
          tab = 'active';
        }
      } else if (action==='take' && id) {
        result = await board.take(id);
        tab = 'active';
      } else if (action==='claim' && id && id===review) {
        result = await board.confirmAndClaim(id);
        review = '';
        tab = 'history';
      } else return;
      if (!check()) return;
      const notice = action==='save' ? '已加入可接取列表' :
        action==='claim' ? `已领取，本聊天余额 ${result.balance} 点` : '已接取委托';
      ctx.notify(result.applied ? notice : '委托已处理，请核对记录');
      await load();
    } catch (error) {
      if (check()) ctx.notify(error.message,{error:true});
    } finally {
      busy = false;
      for (const el of controls) el.disabled = false;
    }
  });
  load();
  return {check, close:()=>d.close()};
}
