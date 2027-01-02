import {esc} from './common.js';
import {indexPossessions} from '../core/possession-groups.js';
import {equippedAbilities} from '../core/abilities.js';
import {FUSION_MODES, POSSESSION_MODES, canChangeBodyLook, canChangeCognition} from '../core/xeno.js';

const option = (value,label) => `<option value="${esc(value)}">${esc(label)}</option>`;

const sourceLabel = a => a ? a.itemName+' · '+a.name : '异构终端';
const actorLabel = actor => actor.id === '__protagonist__' ? (actor.name ? actor.name+'（主角）' : '主角') : actor.name;

// A row may outlive its original chat or be promoted from extraPairs to pair.
// Never use display position or the terminal's current target as identity.
function rowKey(visit,g) {
  return JSON.stringify([visit,g.id,g.actor.id,g.target.id,g.actor.name,g.target.name,
    g.mode,g.entryWay,g.abilitySource,g.organSync]);
}

export function activePossessions(api,state,canAdd) {
  const visit = api.statusVisit();
  const groups = [...indexPossessions(state).byId.values()];
  const add = canAdd ? `<button type="button" class="xeno-btn primary full" data-action="group-add"
    data-visit="${esc(visit)}">新增独立附身</button>` : '';
  const cards = groups.map(g => `<div class="xeno-active-banner">
    <p><b>发动者：</b>${esc(actorLabel(g.actor))} → <b>宿主：</b>${esc(g.target.name)}</p>
    <p>${esc(g.entryWay)} · ${esc(g.mode)}${g.organSync ? ' · 器官同步中' : ''}</p>
    <p>能力来源：${esc(sourceLabel(g.abilitySource))}</p>
    <button type="button" class="xeno-btn danger" data-action="group-release"
      data-relation="${esc(g.id)}" data-row="${esc(rowKey(visit,g))}">脱离此组并结算记忆</button>
  </div>`).join('');
  return `<div class="xeno-module-card">
    <div class="xeno-sec-title"><strong>附身之术</strong><span class="xeno-state-pill on">${groups.length} 组附身中</span></div>
    ${cards}${add}<p class="xeno-hint">每人只能参与一组。主角的锚点和互换仍在原单人面板管理。</p>
  </div>`;
}

function openGroupSession(ctx, fusion = false) {
  const {api} = ctx, visit = api.statusVisit();
  const controller = new ctx.win.AbortController();
  const session = fusion ? api.openRolePlan('fusion',controller.signal) : api.openPossessionPlan(controller.signal);
  function watch(d) {
    const stop = api.subscribe(() => {
      if (d.live && visit !== api.statusVisit()) d.close();
    });
    d.onClose(() => { controller.abort(); stop(); });
  }
  return {session,watch};
}

async function saveGroup(ctx,d,plan,message) {
  const fields = [...d.body.querySelectorAll('select,textarea,button:not([data-sheet-close])')].filter(e => !e.disabled);
  fields.forEach(e => e.disabled = true);
  try {
    const {mirrored} = await plan.confirm();
    if (!d.live) return;
    d.close();
    const result = message || (plan.actorRef
      ? (plan.action === 'release' ? plan.actorRef.name+' 与 '+plan.targetRef.name+' 已正常分离'
        : plan.actorRef.name+' 已对 '+plan.targetRef.name+' 发动'+plan.mode)
      : (plan.action.startsWith('release') ? plan.actor+' 已脱离 '+plan.target+' 并回归原身' : plan.actor+' 已附身 '+plan.target));
    const hint = message ? '。可在「输出到正文」查看净变化' : plan.pendingOutput === false ? '，待输出的融合变化已抵消' : '，可在「输出到正文」中预览';
    ctx.notify(result + hint + (mirrored ? '' : '。本机已保存，聊天文件同步未确认'));
  } catch (error) {
    if (!d.live) return;
    fields.forEach(e => e.disabled = false);
    ctx.notify(error.message,{error:true});
  }
}

function fusionSummary(plan) {
  const leader = plan.controller === '目标意志主导' ? plan.targetRef : plan.actorRef;
  return `<p>发动者：${esc(plan.actorRef.name)} → 目标：${esc(plan.targetRef.name)}</p>
    <p>${esc(plan.mode)} · ${esc(plan.resultingGender)} · 由${esc(leader.name)}主导</p>
    <p>能力来源：${esc(sourceLabel(plan.ability))}</p>`;
}

export function activeRoleFusion(api,pair) {
  return `<div class="xeno-module-card">
    <div class="xeno-sec-title"><strong>融合之术</strong><span class="xeno-state-pill on">角色融合中</span></div>
    <div class="xeno-active-banner">
      ${fusionSummary({...pair,actorRef:pair.actor.ref,targetRef:pair.target.ref,ability:pair.abilitySource})}
      <p class="xeno-hint">双方共用一具身体。修改双方身体或穿戴前，请先正常分离。</p>
      <button type="button" class="xeno-btn secondary full" data-action="role-fusion-release"
        data-visit="${esc(api.statusVisit())}" data-relation="${esc(pair.id)}">正常分离</button>
      <div class="xeno-row-controls">
        ${['皮躯化','肉躯化'].map(branch => `<button type="button" class="xeno-btn secondary" data-action="role-fusion-convert"
          data-visit="${esc(api.statusVisit())}" data-relation="${esc(pair.id)}" data-branch="${branch}">${branch}解除</button>`).join('')}
      </div>
      <p class="xeno-hint">转化解除时发动者回归原身，目标变为本聊天装备。可在衣柜还原目标。</p>
    </div></div>`;
}

export function releaseRoleFusion(ctx,state,{visit,relation}) {
  const pair = state.fusion.pair;
  if (!pair || pair.id !== relation || ctx.api.statusVisit() !== visit) throw Error('融合关系已变化，请重新选择');
  const {session,watch} = openGroupSession(ctx,true);
  const plan = session.preview({action:'release',relationId:relation,actorId:pair.actor.ref.id,targetId:pair.target.ref.id});
  const d = ctx.dialog('确认正常分离',`<div class="xeno-sheet-form">
    ${fusionSummary(plan)}
    <p>解除${esc(plan.currentBody)}，双方分别回归融合前的身体，保留各自穿戴。不会转化为装备。</p>
    <p class="help-copy">${plan.pendingOutput ? '分离后，可手动预览并追加分离记录。' : '分离会抵消待输出的融合记录。'}已填入的酒馆草稿保持不变。</p>
    <div class="actions"><button type="button" class="secondary" data-sheet-close>取消</button>
      <button type="button" class="primary" data-release>确认分离</button></div></div>`);
  watch(d);
  const button = d.body.querySelector('[data-release]');
  button.onclick = () => {
    if (d.live && !button.disabled) return saveGroup(ctx,d,plan);
  };
}

export function convertRoleFusion(ctx,state,{visit,relation,branch}) {
  const pair = state.fusion.pair;
  if (!pair || pair.id !== relation || ctx.api.statusVisit() !== visit) throw Error('融合关系已变化，请重新选择');
  const {session,watch} = openGroupSession(ctx,true);
  const choice = session.convert({relationId:relation,actorId:pair.actor.ref.id,targetId:pair.target.ref.id,branch});
  const {identities,restores,converts,itemName} = choice.preview;
  const d = ctx.dialog('确认'+branch+'解除',`<div class="xeno-sheet-form">
    ${fusionSummary({...pair,actorRef:restores,targetRef:converts,ability:pair.abilitySource})}
    <p>${esc(restores.name)}回归原身（${esc(restores.body || restores.name+'的肉体')}），${esc(converts.name)}转化为「${esc(itemName)}」。</p>
    <label>剧情所有者<select class="xeno-select" data-owner>
      ${option('','请手动选择')}${identities.map((ref,i) => option(String(i),actorLabel(ref))).join('')}
    </select></label>
    <p class="help-copy">名义归属只作剧情记录。装备仅在当前聊天登记，不会自动穿戴。其他角色也可正常穿戴，手动脱下并解除相关状态锁后可在衣柜还原。</p>
    <p data-summary aria-live="polite"></p>
    <div class="actions"><button type="button" class="secondary" data-sheet-close>取消</button>
      <button type="button" class="primary" data-convert disabled>确认转化并入柜</button></div></div>`);
  watch(d);
  const owner = d.body.querySelector('[data-owner]'), button = d.body.querySelector('[data-convert]');
  const summary = d.body.querySelector('[data-summary]');
  let plan;
  owner.onchange = () => {
    button.disabled = true;
    plan = null;
    summary.textContent = '';
    if (!d.live || !owner.value) return;
    try {
      plan = choice.chooseOwner(identities[owner.value]);
      summary.textContent = '「'+itemName+'」的剧情所有者为'+actorLabel(plan.preview.ownerRef)+'。正文需另行预览并手动追加。';
      button.disabled = false;
    } catch (error) { summary.textContent = error.message; }
  };
  button.onclick = () => {
    if (!d.live || button.disabled || !plan || identities[owner.value]?.id !== plan.preview.ownerRef.id) return;
    return saveGroup(ctx,d,plan,restores.name+'已回归原身，「'+itemName+'」已存入本聊天衣柜');
  };
}

export function manageRoleConversion(ctx,{visit,relation,id,target,action}) {
  if (ctx.api.statusVisit() !== visit) throw Error('聊天已变化，请重新打开衣柜');
  const {session,watch} = openGroupSession(ctx,true);
  const register = action === 'register-role-item';
  const plan = register ? session.register(relation) : session.restore({relationId:relation,itemId:id,targetId:target});
  if (plan.itemId !== id || plan.targetRef.id !== target) throw Error('转化记录已变化，请重新打开衣柜');
  const name = plan.targetRef.name;
  const d = ctx.dialog(register ? '补登记转化装备' : '还原转化角色',`<div class="xeno-sheet-form">
    <p>${register ? esc(name+' · '+plan.branch+'，剧情所有者为'+actorLabel(plan.ownerRef)+'。仅补登记到本聊天衣柜，不重新转化或穿戴。')
      : esc('将「'+plan.itemName+'」还原为'+name+'的原身（'+(plan.originalBody || name+'的肉体')+'），并从当前衣柜移除这件转化装备。')}</p>
    <p class="help-copy">保留其他角色的当前状态。正文需另行预览并手动追加。</p>
    <div class="actions"><button type="button" class="secondary" data-sheet-close>取消</button>
      <button type="button" class="primary" data-save-conversion>${register ? '确认补登记' : '确认还原'}</button></div></div>`);
  watch(d);
  const button = d.body.querySelector('[data-save-conversion]');
  button.onclick = () => {
    if (d.live && !button.disabled) return saveGroup(ctx,d,plan,register ? '已补登记转化装备' : name+'已还原');
  };
}

export function chooseRoleAction(ctx, module, {additional = false, bodyField = 'bodyBuild', mindField, fusionMode} = {}) {
  const fusion = module === 'fusion';
  const cognition = module === 'cognition_mod';
  const relation = mindField === 'relationOverride', memory = mindField === 'fakeMemory';
  const body = module === 'body_mod';
  const bodyLabel = bodyField === 'appearance' ? '外貌' : '体型';
  const label = fusion ? '融合' : body ? bodyLabel+'改造' : relation ? '关系认知覆写' : memory ? '虚假记忆植入' : cognition ? '常识改写' : '附身';
  const group = additional || fusion ? openGroupSession(ctx,fusion) : null;
  const session = group ? group.session : ctx.api.openRolePlan(module);
  if (session.activeId) throw Error(label+'状态已变化，请重新打开');
  if (!additional && session.roster.length < 2) throw Error('需要两位姓名和身份唯一的已登记普通角色，请先检查角色列表');
  const state = ctx.api.getState().xeno;
  const busy = additional && indexPossessions(state).byMember;
  function person(r) {
    const occupied = busy && busy.get(r.id);
    if (!occupied) return option(r.id,actorLabel(r));
    return `<option disabled data-occupied value="${esc(r.id)}">${esc(actorLabel(r))}（已参与 · ${occupied.actor.id === r.id ? '发动者' : '宿主'}）</option>`;
  }
  const people = session.roster.map(person).join('');
  const player = additional ? person(state.protagonist) : '';
  if (additional && session.roster.filter(r => !busy.has(r.id)).length < (busy.has(state.protagonist.id) ? 2 : 1))
    throw Error('未参与附身的已登记角色不足，请先脱离已有关系，或核对角色姓名与别名');
  const d = ctx.dialog(additional ? '新增独立附身' : '指定其他角色发动'+label, `
    <div class="xeno-sheet-form" data-options>
      <label class="xeno-field-inline"><span>发动者</span>
        <select class="xeno-select" data-actor><option value="">请选择发动者</option>${player}${people}</select></label>
      <label class="xeno-field-inline"><span>${label}目标</span>
        <select class="xeno-select" data-target><option value="">请选择目标</option>${people}</select></label>
      <label class="xeno-field-inline"><span>能力来源</span><select class="xeno-select" data-source disabled></select></label>
      ${fusion ? `
      <label class="xeno-field-inline"><span>融合状态</span><select class="xeno-select" data-mode>
        ${FUSION_MODES.map(m => option(m,m)).join('')}</select></label>
      <p class="help-copy">浅层融合由目标主导，其他模式由发动者主导。仅支持两位独立原身，解除时可正常分离或转化目标。</p>` : body ? `
      <label class="xeno-field-inline"><span>新${bodyLabel}</span>
        <textarea class="xeno-textarea" rows="3" data-look placeholder="填写目标改造后的${bodyLabel}"></textarea></label>
      <p class="help-copy">仅修改目标独立原身的${bodyLabel}。确认前会显示原${bodyLabel}和能力来源。${bodyField === 'appearance' ? '长期资料与固定绘图 Tag 保持不变。' : ''}</p>` : relation ? `
      <label class="xeno-field-inline"><span>目标对主角的关系认知</span>
        <textarea class="xeno-textarea" rows="3" data-relation placeholder="例如：相信主角是多年前的旅伴"></textarea></label>
      <p class="help-copy">发动者只改写目标对主角的认知。确认时将显示原认知和新内容，保留记忆与常识词条。</p>` : memory ? `
      <label class="xeno-field-inline"><span>新的虚假记忆</span>
        <textarea class="xeno-textarea" rows="3" data-memory maxlength="600"></textarea></label>
      <p class="help-copy">确认后替换目标虚假记忆栏的原内容（可能含旧档记忆）。独立保存的附身脱离记忆、关系认知和常识词条会保留。</p>` : cognition ? `
      <label class="xeno-field-inline"><span>新增常识词条</span>
        <textarea class="xeno-textarea" rows="3" data-rule placeholder="只对所选角色本人新增一条规则"></textarea></label>
      <p class="help-copy">只新增本条规则，保留已有词条、对主角的认知和记忆。</p>` : `
      <label class="xeno-field-inline"><span>切入途径</span><select class="xeno-select" data-way>
        <option>近距锁定</option><option>灵体游离</option></select></label>
      <label class="xeno-field-inline"><span>附身状态</span><select class="xeno-select" data-mode>
        ${POSSESSION_MODES.map(m => option(m,m)).join('')}</select></label>
      <p class="help-copy">${group ? '仅可选择未参与附身且身份唯一的角色。主角发动沿用原锚点规则，其他角色不使用主角锚点。' : '本次不会切换主角，也不会使用主角的锚点。发动后可在「附身之术」中脱离。'}</p>`}
      <div class="actions"><button type="button" class="secondary" data-sheet-close>取消</button>
        <button type="button" class="primary" data-review disabled>核对${label}</button></div>
    </div>
    ${group ? '<div data-summary class="xeno-sheet-form" hidden></div>' : ''}`);
  const find = key => d.body.querySelector('[data-'+key+']');
  const actor = find('actor'), target = find('target'), source = find('source'), review = find('review');
  group?.watch(d);
  function update(changed) {
    if (changed === actor) {
      if (actor.value === target.value) target.value = '';
      for (const o of target.options) o.disabled = o.hasAttribute('data-occupied') || (!!o.value && o.value === actor.value);
      const entity = group && actor.value === state.protagonist.id ? state.protagonist : state.targets.find(e => e.id === actor.value);
      const abilities = entity ? equippedAbilities(state,entity).filter(a => a.module === module &&
        (!body || canChangeBodyLook(a)) && (!mindField || canChangeCognition(a,mindField))) : [];
      source.innerHTML = option('terminal','异构终端') + abilities.map(a => option(a.key,a.itemName+' · '+a.name)).join('');
      source.disabled = !entity;
    }
    if (module === 'possession' && changed === find('way')) find('mode').value = changed.value === '灵体游离' ? '完全占据' : '浅层共鸣';
    review.disabled = !actor.value || !target.value || actor.value === target.value || !source.value;
  }
  d.body.addEventListener('change', event => update(event.target));
  if (fusion && FUSION_MODES.includes(fusionMode)) find('mode').value = fusionMode;
  if (additional && !busy.has(state.protagonist.id)) {
    actor.value = state.protagonist.id;
    update(actor);
  }
  review.onclick = async () => {
    if (!d.live || review.disabled) return;
    try {
      const plan = session.preview({action:'start',actorId:actor.value,targetId:target.value,
        entryWay:find('way')?.value,mode:find('mode')?.value,rule:find('rule')?.value,
        ...(body && {field:bodyField,look:find('look').value}),
        ...(relation && {field:'relationOverride',relation:find('relation').value}),
        ...(memory && {field:'fakeMemory',fakeMemory:find('memory').value}),
        abilityKey:source.value === 'terminal' ? null : source.value});
      if (group) {
        const summary = find('summary');
        const a = plan.ability;
        const projection = fusion ? `${fusionSummary(plan)}
          <p>当前身体：${esc(plan.currentBody)}</p>
          <p>外貌：${esc(plan.appearance)}</p><p>体型：${esc(plan.bodyBuild)}</p>` :
          `<p>发动者：${esc(actor.selectedOptions[0].textContent)} → 宿主：${esc(plan.target)}</p>
          <p>${esc(find('way').value)} · ${esc(find('mode').value)}</p>
          <p>能力来源：${esc(sourceLabel(a))}</p>`;
        summary.innerHTML = `${projection}
          ${a && (a.type === '条件' || a.condition) ? '<p>确认已满足条件与代价：'+esc(a.condition || '请核对单品说明')+'</p>' : ''}
          <p>${fusion ? '双方保持各自穿戴，转化解除另需选择剧情所有者。' : '只新增这组关系。'}${plan.pendingOutput === false ? '此次融合会抵消待输出的分离记录。' : '正文需另行预览、手动追加。'}</p>
          <div class="actions"><button type="button" class="secondary" data-back>返回修改</button>
            <button type="button" class="primary" data-start>确认发动</button></div>`;
        find('options').hidden = true;
        summary.hidden = false;
        find('back').onclick = () => { summary.hidden = true; find('options').hidden = false; };
        const start = find('start');
        start.onclick = () => {
          if (d.live && !start.disabled && !summary.hidden && summary.contains(start)) return saveGroup(ctx,d,plan);
        };
        return;
      }
      const a = plan.ability;
      const details = [plan.words.text,plan.words.more];
      if (module === 'possession') details.push('来源：'+(a ? a.itemName+' · '+a.name : '异构终端'));
      if (a && (a.condition || a.type === '条件')) details.push('确认已满足条件与代价：'+(a.condition || '请核对单品说明'));
      if (!await ctx.confirm(plan.actorRef.name+' → '+plan.targetRef.name+' · 确认'+label+'？',details.join('。\n'))) return;
      plan.confirm();
      const result = body ? ' 已改造 '+plan.targetRef.name+' 的'+bodyLabel
        : memory ? ' 已为 '+plan.targetRef.name+' 植入虚假记忆'
        : relation ? ' 已覆写 '+plan.targetRef.name+' 对主角的关系认知'
        : cognition ? ' 已为 '+plan.targetRef.name+' 添加常识词条' : ' 已附身 '+plan.targetRef.name;
      ctx.notify(plan.actorRef.name+result+'，可在「输出到正文」中预览');
    } catch (error) { ctx.notify(error.message,{error:true}); }
  };
}

export function releaseGroupDialog(ctx,state,{relation,row}) {
  const g = indexPossessions(state).byId.get(relation);
  if (!g || rowKey(ctx.api.statusVisit(),g) !== row) throw Error('附身关系已变化，请重新选择');
  const {session,watch} = openGroupSession(ctx);
  const d = ctx.dialog('确认脱离此组',`
    <div class="xeno-sheet-form">
      <p>${esc(actorLabel(g.actor))} → ${esc(g.target.name)} · ${esc(g.mode)}</p>
      <p>切入途径：${esc(g.entryWay)} · 能力来源：${esc(sourceLabel(g.abilitySource))}</p>
      <p class="help-copy">${esc(actorLabel(g.actor))} 将回归原身，只对宿主 ${esc(g.target.name)} 结算记忆。其他组保持不变。</p>
      <label class="xeno-field-inline"><span>更新宿主的附身脱离记忆（留空使用默认内容，保留原虚假记忆）</span>
        <textarea class="xeno-textarea" rows="3" maxlength="500"></textarea></label>
      <div class="actions"><button type="button" class="secondary" data-sheet-close>取消</button>
        <button type="button" class="primary" data-release>确认脱离</button></div>
    </div>`);
  watch(d);
  const button = d.body.querySelector('[data-release]');
  button.onclick = () => {
    if (!d.live || button.disabled) return;
    try {
      const plan = session.preview({action:'release',relationId:g.id,actorId:g.actor.id,targetId:g.target.id,
        fakeMemory:d.body.querySelector('textarea').value.trim()});
      return saveGroup(ctx,d,plan);
    } catch (error) { ctx.notify(error.message,{error:true}); }
  };
}
