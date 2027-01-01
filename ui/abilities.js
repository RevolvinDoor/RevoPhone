import {esc} from './common.js';
import {modules, equippedAbilities} from '../core/abilities.js';
import {getEntity} from '../core/xeno.js';
import {editSkinForm} from './skin-form.js';

export function abilityControls(view, targetKey) {
  const summary = view.effects.summary;
  const buttons = view.abilities.map(a => {
    const unavailable = targetKey !== '__protagonist__' && ['possession','fusion','parasite'].includes(a.module);
    const action = unavailable ? (a.module === 'possession' ? '请在附身之术指定发动者' : '仅主角可发动') : a.module ? '打开' + modules[a.module] : a.passive ? '被动生效' : a.active ? '结束' : '开启';
    return `<button type="button" class="xeno-mini-btn${a.active ? ' primary' : ''}" data-action="use-ability"
      data-person="${esc(targetKey)}" data-key="${esc(a.key)}" ${unavailable || a.passive ? 'disabled' : ''}>${esc(a.itemName)} · ${esc(a.name)} · ${action}</button>`;
  }).join('');
  return (summary ? `<div class="xeno-hint"><b>终端能力状态</b><br>${esc(summary).replace(/\n/g,'<br>')}</div>` : '')
    + (buttons ? `<div class="xeno-row-controls" style="flex-wrap:wrap">${buttons}</div>` : '');
}

export async function useAbility(ctx, el, open = request => ctx.open('xeno',request)) {
  const {api} = ctx, state = api.getState().xeno, chatKey = api.statusChatKey();
  const {person,key} = el.dataset;
  const entity = getEntity(state,person);
  const a = entity && equippedAbilities(state,entity).find(row=>row.key === key);
  if (!a) throw Error('穿戴已变化，请重新选择');
  if ((a.module || !a.active) && (a.condition || a.type === '条件')
    && !await ctx.confirm('确认满足「'+a.name+'」的条件？',a.condition || '请核对单品中的生效条件与代价。')) return;
  if (chatKey !== api.statusChatKey()) throw Error('聊天已切换，请重新选择');
  if (a.module === 'form') {
    const item = state.items.find(i=>i.id === a.itemId);
    return editSkinForm(ctx,state,item);
  }
  if (!a.module) return api.xenoAct('toggleAbility',{targetKey:person,key,enabled:!a.active,chatKey});
  if (['body_mod','cognition_mod'].includes(a.module)) await api.xenoAct('selectTarget',{name:person,chatKey});
  open({person,key,chatKey});
}
