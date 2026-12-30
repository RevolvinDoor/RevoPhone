import test from 'node:test';
import assert from 'node:assert/strict';
import {freshState} from '../core/state.js';
import {syncXenoWithRoutes} from '../core/xeno.js';
import {groupMembers} from '../ui/group-members.js';

function fixture() {
  const state = freshState(), opened = [];
  state.routes = [{id: 'lin', name: '林遥', aliases: ['遥遥'], persona: '经营花店 <b>店长</b>'},
    {id: 'other', name: '林遥月', persona: '群外资料'}];
  state.chat.contacts = [{id: 'manual', name: '沈月', persona: '图书管理员'}];
  state.xeno = syncXenoWithRoutes(state.xeno, state.routes);
  const person = state.xeno.targets[0];
  person.appearance = '短发';
  person.outfit.outerwear = '蓝色外套';
  person.outfit.outerwearItemId = 'coat';
  state.xeno.items = [{id: 'coat', name: '旅行外套', category: 'apparel', slot: 'outerwear', owned: true}];
  const group = {type: 'group', storyChatKey: 'A', members: ['林遥', '沈月', '遥遥'], messages: [{from: '林遥月'}]};
  let key = 'A', click;
  const ctx = {api: {statusChatKey: () => key, getState: () => {assert.equal(key, 'A'); return state;}},
    dialog(title, html) {
      return {live: true, close() {this.live = false;}, body: {innerHTML: html, addEventListener(_, fn) {click = dataset => fn({target: {closest: () => ({dataset})}});}}};
    }, open: (...args) => opened.push(args), notify() {}};
  return {state, group, person, opened, show: () => groupMembers(ctx, group, () => true),
    tap: dataset => click(dataset), switchChat: () => {key = 'B';}};
}

test('群名册只认成员名单，简介、实时外观、实际装备分开只读，详情按 ID 打开', () => {
  const f = fixture(), before = structuredClone(f.state), d = f.show();
  assert.doesNotMatch(d.body.innerHTML, /林遥月|群外资料/);
  f.tap({member: '0'});
  assert.match(d.body.innerHTML, /本地简介.*经营花店 &lt;b&gt;店长.*当前状态.*短发.*穿戴与装备.*蓝色外套.*旅行外套/s);
  f.tap({action: 'member-status'});
  f.show();
  f.tap({member: '0'});
  f.tap({action: 'member-role'});
  assert.deepEqual(f.opened, [['character-status', f.person.id], ['roles', {profile: 'lin'}]]);
  assert.deepEqual(f.state, before);
});

test('手动联系人、别名、同名角色和空名册均不猜测状态或跳转', () => {
  const f = fixture(), d = f.show();
  f.tap({member: '1'});
  assert.match(d.body.innerHTML, /图书管理员/);
  assert.doesNotMatch(d.body.innerHTML, /短发|member-status|member-role/);
  f.tap({action: 'members-back'});
  f.tap({member: '2'});
  assert.match(d.body.innerHTML, /无法唯一确认/);
  f.state.routes.push({...f.state.routes[0], id: 'duplicate'});
  f.tap({action: 'members-back'});
  f.tap({member: '0'});
  assert.doesNotMatch(d.body.innerHTML, /花店|短发|member-status|member-role/);
  f.group.members = [];
  assert.match(f.show().body.innerHTML, /暂无已确认/);
});

test('点击详情前重新核对身份，目标更换或切聊不沿用原角色', () => {
  const f = fixture();
  f.show();
  f.tap({member: '0'});
  f.person.id = 'new';
  f.tap({action: 'member-status'});
  const d = f.show();
  f.tap({member: '0'});
  f.switchChat();
  f.tap({action: 'member-role'});
  assert.equal(d.live, false);
  assert.equal(f.show(), undefined);
  assert.deepEqual(f.opened, []);
});
