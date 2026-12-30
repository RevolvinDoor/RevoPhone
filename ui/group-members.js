import {activeSpace, chatContacts} from '../core/chat.js';
import {roleTypeOf} from '../core/routes.js';
import {effectiveEntityView, resolveWear} from '../core/xeno.js';
import {STATUS_FIELDS, STATUS_OUTFIT_FIELDS} from '../core/character-status.js';
import {esc, groupTitle, btn} from './common.js';
import {icon} from './icons.js';

const only = rows => rows.length === 1 ? rows[0] : null;

// Threads store names, not role IDs. Never use voice aliases, remarks or a fallback target.
function member(state, contacts, name) {
  const contact = only(contacts.filter(c => c.name === name));
  if (!contact) return {};
  if (contact.source === 'manual') return {contact};
  const {routes, xeno} = state;
  const role = only(routes.filter(r => r.name === name));
  if (!role?.id || roleTypeOf(role) !== 'normal' || !only(routes.filter(r => r.id === role.id))) return {};
  const target = only(xeno.targets.filter(t => t.name === name));
  if (!target?.id || target.id === xeno.protagonist.id || !only(xeno.targets.filter(t => t.id === target.id))) return {contact, role};
  return {contact, role, target};
}

function card(name, {contact, role, target}, xeno) {
  const view = target && effectiveEntityView(xeno, target);
  const status = view && [view.identity, view.appearance, view.bodyBuild].filter(Boolean).join(' · ');
  const clothes = target ? STATUS_OUTFIT_FIELDS.filter(k => target.outfit[k]).map(k => STATUS_FIELDS[k] + ' · ' + target.outfit[k]) : [];
  const items = target ? resolveWear(xeno, target).equipped.map(item => item.name).filter(Boolean) : [];
  if (items.length) clothes.push('已装备 · ' + items.join('、'));
  const section = (title, value) => groupTitle(title) + `<section class="group"><p class="help-copy">${esc(value || '尚未记录')}</p></section>`;
  return `<div class="list-row static">${icon('person')}<span><strong>${esc(name)}</strong></span>${btn('members-back', '返回名册', 'chip-button')}</div>`
    + (contact ? section('本地简介', contact.persona) + section('当前状态', status) + section('穿戴与装备', clothes.join('\n'))
      : '<p class="help-copy">当前聊天中无法唯一确认这位成员的资料。</p>')
    + (role ? `<div class="actions">${btn('member-role', '角色资料')}${target ? btn('member-status', '角色状态', 'primary') : ''}</div>` : '');
}

export function groupMembers(ctx, group, current) {
  const {api} = ctx;
  const valid = () => current() && (group.storyChatKey || '') === (api.statusChatKey?.() || '');
  if (group.type !== 'group' || !valid()) return;
  const names = [...new Set(group.members.filter(n => typeof n === 'string' && n.trim()))];
  const read = () => {
    const state = api.getState();
    const contacts = chatContacts(state, activeSpace(state, api.phoneSpace?.()));
    return {state, lookup: name => member(state, contacts, name)};
  };
  function roster() {
    const {lookup} = read();
    return `<div class="pick-list">${names.map((name, i) => {
      const {contact, role} = lookup(name);
      return `<button type="button" class="list-row" data-member="${i}">${icon('person')}<span><strong>${esc(name)}</strong><small>${role ? '角色' : contact ? '手动联系人' : '资料未知'}</small></span>${icon('next')}</button>`;
    }).join('') || '<p class="help-copy">暂无已确认的群成员。</p>'}</div>`;
  }
  const d = ctx.dialog('群成员 · ' + names.length + ' 人', roster());
  let selected;
  d.body.addEventListener('click', event => {
    if (!d.live || !valid()) return d.close();
    const button = event.target.closest('[data-member],[data-action]');
    if (!button) return;
    const {action, member: index} = button.dataset;
    if (action === 'members-back') {
      selected = null;
      d.body.innerHTML = roster();
    } else if (index !== undefined && names[index]) {
      const name = names[index], {state, lookup} = read(), info = lookup(name);
      selected = {name, role: info.role?.id, target: info.target?.id};
      d.body.innerHTML = card(name, info, state.xeno);
    } else if (selected && (action === 'member-role' || action === 'member-status')) {
      const {role, target} = read().lookup(selected.name);
      if (!role || role.id !== selected.role || (action === 'member-status' && (!target || target.id !== selected.target))) {
        d.close();
        return ctx.notify('成员资料已变化，请重新打开名册');
      }
      d.close();
      return action === 'member-role' ? ctx.open('roles', {profile: role.id}) : ctx.open('character-status', target.id);
    }
    d.body.scrollTop = 0;
  });
  return d;
}
