import {esc} from './common.js';
import {equippedAbilities} from '../core/abilities.js';
import {POSSESSION_MODES, canChangeBuild} from '../core/xeno.js';

const option = (value,label) => `<option value="${esc(value)}">${esc(label)}</option>`;

export function chooseRoleAction(ctx, module) {
  const cognition = module === 'cognition_mod';
  const body = module === 'body_mod';
  const label = body ? '体型改造' : cognition ? '常识改写' : '附身';
  const session = ctx.api.openRolePlan(module);
  if (session.activeId) throw Error('附身状态已变化，请重新打开');
  if (session.roster.length < 2) throw Error('需要两位姓名和身份唯一的已登记普通角色，请先检查角色列表');
  const state = ctx.api.getState().xeno;
  const people = session.roster.map(r => option(r.id,r.name)).join('');
  const d = ctx.dialog('指定其他角色发动'+label, `
    <div class="xeno-sheet-form">
      <label class="xeno-field-inline"><span>发动者</span>
        <select class="xeno-select" data-actor><option value="">请选择发动者</option>${people}</select></label>
      <label class="xeno-field-inline"><span>${label}目标</span>
        <select class="xeno-select" data-target><option value="">请选择目标</option>${people}</select></label>
      <label class="xeno-field-inline"><span>能力来源</span><select class="xeno-select" data-source disabled></select></label>
      ${body ? `
      <label class="xeno-field-inline"><span>新体型</span>
        <textarea class="xeno-textarea" rows="3" data-build placeholder="填写目标改造后的体型"></textarea></label>
      <p class="help-copy">仅修改目标独立原身的体型。确认前会显示原体型和能力来源。</p>` : cognition ? `
      <label class="xeno-field-inline"><span>新增常识词条</span>
        <textarea class="xeno-textarea" rows="3" data-rule placeholder="只对所选角色本人新增一条规则"></textarea></label>
      <p class="help-copy">只新增本条规则，保留已有词条、对主角的认知和记忆。</p>` : `
      <label class="xeno-field-inline"><span>切入途径</span><select class="xeno-select" data-way>
        <option>近距锁定</option><option>灵体游离</option></select></label>
      <label class="xeno-field-inline"><span>附身状态</span><select class="xeno-select" data-mode>
        ${POSSESSION_MODES.map(m => option(m,m)).join('')}</select></label>
      <p class="help-copy">本次不会切换主角，也不会使用主角的锚点。发动后可在「附身之术」中脱离。</p>`}
      <div class="actions"><button type="button" class="secondary" data-sheet-close>取消</button>
        <button type="button" class="primary" data-review disabled>核对${label}</button></div>
    </div>`);
  const find = key => d.body.querySelector('[data-'+key+']');
  const actor = find('actor'), target = find('target'), source = find('source'), review = find('review');
  d.body.addEventListener('change', event => {
    if (event.target === actor) {
      if (actor.value === target.value) target.value = '';
      for (const o of target.options) o.disabled = !!o.value && o.value === actor.value;
      const entity = state.targets.find(e => e.id === actor.value);
      const abilities = entity ? equippedAbilities(state,entity).filter(a => a.module === module && (!body || canChangeBuild(a))) : [];
      source.innerHTML = option('terminal','异构终端') + abilities.map(a => option(a.key,a.itemName+' · '+a.name)).join('');
      source.disabled = !entity;
    }
    if (module === 'possession' && event.target === find('way')) find('mode').value = event.target.value === '灵体游离' ? '完全占据' : '浅层共鸣';
    review.disabled = !actor.value || !target.value || actor.value === target.value || !source.value;
  });
  review.onclick = async () => {
    if (!d.live || review.disabled) return;
    try {
      const plan = session.preview({actorId:actor.value,targetId:target.value,
        entryWay:find('way')?.value,mode:find('mode')?.value,rule:find('rule')?.value,build:find('build')?.value,
        abilityKey:source.value === 'terminal' ? null : source.value});
      const a = plan.ability;
      const details = [plan.words.text,plan.words.more];
      if (module === 'possession') details.push('来源：'+(a ? a.itemName+' · '+a.name : '异构终端'));
      if (a && (a.condition || a.type === '条件')) details.push('确认已满足条件与代价：'+(a.condition || '请核对单品说明'));
      if (!await ctx.confirm(plan.actorRef.name+' → '+plan.targetRef.name+' · 确认'+label+'？',details.join('。\n'))) return;
      plan.confirm();
      const result = body ? ' 已改造 '+plan.targetRef.name+' 的体型'
        : cognition ? ' 已为 '+plan.targetRef.name+' 添加常识词条' : ' 已附身 '+plan.targetRef.name;
      ctx.notify(plan.actorRef.name+result+'，可在「输出到正文」中预览');
    } catch (error) { ctx.notify(error.message,{error:true}); }
  };
}

export function releaseRoleDialog(ctx,pair) {
  const session = ctx.api.openRolePlan('possession');
  if (!pair || session.activeId !== pair.id) throw Error('附身关系已变化，请重新选择');
  const d = ctx.dialog('确认脱离附身',`
    <div class="xeno-sheet-form">
      <p class="help-copy">${esc(pair.actor.name)} 将回归原身，并对 ${esc(pair.target.name)} 进行认知篡改结算。</p>
      <label class="xeno-field-inline"><span>写入目标的虚假记忆（留空使用默认内容）</span>
        <textarea class="xeno-textarea" rows="3" maxlength="500"></textarea></label>
      <div class="actions"><button type="button" class="secondary" data-sheet-close>取消</button>
        <button type="button" class="primary" data-release>确认脱离</button></div>
    </div>`);
  d.body.querySelector('[data-release]').onclick = () => {
    if (!d.live) return;
    try {
      session.release(d.body.querySelector('textarea').value);
      d.close();
      ctx.notify(pair.actor.name+' 已脱离并回归原身');
    } catch (error) { ctx.notify(error.message,{error:true}); }
  };
}
