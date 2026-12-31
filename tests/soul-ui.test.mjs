import test from 'node:test';
import assert from 'node:assert/strict';
import {TTSBackend} from '../core/backend.js';
import {MemoryStore} from './helpers.mjs';
import {soulPanel} from '../ui/soul.js';
import {freshState} from '../core/state.js';
import {newSoulSession, normalizeSoulCandidate, SOUL_PROFILE_FIELDS} from '../core/soul.js';

function fixture(extra = {}) {
  const settings = freshState(), handlers = new Map(), calls = [], dialogs = [], errors = [];
  let state = newSoulSession('story:a', settings.soul), opened;
  const person = normalizeSoulCandidate({id: 'one', name: '林', nickname: '"><script>alert(1)</script>', age: 25, gender: '女',
    intro: '<img src=x onerror=alert(1)>', interests: ['<script>'], signature: '夜班药剂师', region: '王都', occupation: '药剂师',
    appearance: '银发', bodyBuild: '高挑', outfit: '长裙', imageData: 'javascript:alert(1)', imageError: '需要补画'});
  state.candidates = [person]; state.batch = ['one'];
  const v = {root: {querySelectorAll: () => []}, draw(html) {this.html = html;}, on(type, selector, fn) {handlers.set(`${type}:${selector}`, fn);}};
  let panel;
  const api = {getState: () => settings, getSoul: () => structuredClone(state), soulBusy: () => false,
    async saveSoul(patch) {calls.push(['saveSoul', patch]); state = {...state, ...patch};},
    async soulDiscover(value) {calls.push(['discover', value]);},
    async soulAccept(id) {calls.push(['accept', id]); return {id: 'private:one'};},
    async soulPicture(id, options) {calls.push(['picture', id, options]); if (!options?.allowPaid) throw Object.assign(Error('需要确认费用'), {code: 'PAID'});},
    paidPrompt: () => ({title: '费用确认', text: '需要额度'}),
    listPhotos: async () => [],
    async saveSoulProfile(profile, options) {calls.push(['profile', structuredClone(profile), options]);},
    soulClearHistory: async () => calls.push(['clear']), legacySoulThreads: async () => []};
  const ctx = {api, win: {URL: {revokeObjectURL() {}}}, notify(text, options) {if (options?.error) errors.push(text);}, confirm: async () => true,
    dialog(title, html) {
      const fields = new Map([...Object.keys(SOUL_PROFILE_FIELDS), 'photoId'].map(k => [`[data-soul-field="${k}"]`, {value: state.profile[k]}]));
      fields.set('[data-soul-template]', {value: ''}); fields.set('[data-soul-template-name]', {value: '旅行者'});
      fields.set('[data-soul-default]', {checked: true});
      const listeners = {}, d = {title, html, fields, body: {querySelector: s => fields.get(s), addEventListener: (type, fn) => {listeners[type] = fn;}},
        close() {d.closed = true;}, listeners};
      dialogs.push(d); return d;
    }};
  Object.assign(ctx,extra);
  panel = soulPanel(ctx, {v, frame: html => html, render: () => panel.render(), open: async id => {opened = id;}});
  const click = (action, extra = {}) => handlers.get('click:[data-soul]')({dataset: {soul: action, ...extra}});
  return {panel, v, calls, dialogs, errors, click, handlers, opened: () => opened};
}

test('发现页渲染公开资料并转义模型文字；按钮正确调用三人刷新、一人来信和私聊入口', async () => {
  const f = fixture(); await f.panel.render();
  assert.match(f.v.html, /刷新发现 · 3 人/); assert.match(f.v.html, /陌生人来信 · 1 人/);
  assert.ok(f.v.html.includes('&lt;script&gt;')); assert.ok(f.v.html.includes('&lt;img'));
  assert.doesNotMatch(f.v.html, /<script>|<img[^>]*onerror|src="javascript:/);
  f.handlers.get('input:#soul-query')({value: '爱旅行的药剂师'});
  await f.click('discover'); await f.click('incoming');
  assert.deepEqual(f.calls.filter(c => c[0] === 'discover'), [
    ['discover', {query: '爱旅行的药剂师', filters: [], incoming: false}], ['discover', {query: '爱旅行的药剂师', filters: [], incoming: true}]]);
  await f.handlers.get('change:[data-soul-nsfw]')({checked: true});
  assert.ok(f.calls.some(c => c[0] === 'saveSoul' && c[1].nsfw));
  assert.match(f.v.html, /NSFW · 成人写真/);
  assert.match(f.v.html, /创作者.*性感穿搭/);
  assert.match(f.v.html, /刷新.*生效/);
  assert.match(f.v.html, /已有.*保留/);
  await f.click('accept', {id: 'one'}); assert.equal(f.opened(), 'private:one');
  assert.deepEqual(f.errors, []); f.panel.dispose();
});

test('图片需要付费确认时由用户确认后再补画，忽略与清理记录保留独立操作', async () => {
  const f = fixture(); await f.panel.render();
  await f.click('picture', {id: 'one'});
  assert.deepEqual(f.calls.filter(c => c[0] === 'picture'), [['picture', 'one', undefined], ['picture', 'one', {allowPaid: true}]]);
  await f.click('ignore', {id: 'one'});
  assert.equal(f.calls.find(c => c[0] === 'saveSoul')[1].candidates[0].ignored, true);
  await f.click('clear'); assert.ok(f.calls.some(c => c[0] === 'clear'));
  assert.deepEqual(f.errors, []); f.panel.dispose();
});

test('公开主页可以只保存当前副本或另存默认模板，并携带原正文聊天标识', async () => {
  const f = fixture(); await f.click('profile'); const first = f.dialogs[0];
  assert.match(first.html, /保存本聊天/); assert.match(first.html, /另存模板/);
  first.fields.get('[data-soul-field="nickname"]').value = '匿名旅人';
  const save = async (dialog, mode) => {
    const button = {dataset: {soulProfileSave: mode}}, target = {closest: s => s === '[data-soul-profile-save]' ? button : null};
    await dialog.listeners.click({target});
  };
  await save(first, 'current');
  assert.equal(f.calls[0][1].nickname, '匿名旅人'); assert.deepEqual(f.calls[0][2], {expectedChatKey: 'story:a'});
  await f.click('profile'); await save(f.dialogs[1], 'template');
  assert.deepEqual(f.calls[1][2], {expectedChatKey: 'story:a', templateId: '', templateName: '旅行者', makeDefault: true});
  assert.deepEqual(f.errors, []); f.panel.dispose();
});

test('选择标签后可多选、取消和清空，仅点击发现或来信时请求', async () => {
  const f = fixture(); await f.panel.render();
  await f.click('filter', {tag:'旅行'}); await f.click('filter', {tag:'温柔'});
  assert.match(f.v.html, /data-tag="旅行" aria-pressed="true"/);
  assert.equal(f.calls.length, 0);
  await f.click('discover'); assert.deepEqual(f.calls.at(-1)[1].filters, ['温柔','旅行']);
  await f.click('filter', {tag:'旅行'}); await f.click('incoming');
  assert.deepEqual(f.calls.at(-1)[1].filters, ['温柔']);
  await f.click('reset-filters'); await f.click('discover');
  assert.deepEqual(f.calls.at(-1)[1].filters, []);
});

async function commissionFixture(task) {
  const b = new TTSBackend({settings:freshState()});
  b.apps = new MemoryStore();
  b.space = {key:'card:a', name:'世界', members:[]};
  b.activeChatKey = 'card:a|A';
  b.xenoChatRecords.set(b.activeChatKey,{sessionId:'session-A'});
  const api = b.api(), listeners = {}, notices = [];
  const body = {addEventListener(type,fn) {listeners[type]=fn;}, contains:()=>true, querySelectorAll:()=>[]};
  const dialog = {body, live:true, close() {this.live=false;}};
  const board = api.openSoulCommissions();
  if (task) await board.accept(task);
  const {panel,click,v} = fixture({api, dialog:()=>dialog, notify:msg=>notices.push(msg)});
  await panel.render();
  assert.match(v.html,/data-soul="commissions"/);
  await click('commissions');
  await new Promise(resolve=>setImmediate(resolve));
  const press = (commission,taskId) => {
    const button = {dataset:{commission}, closest:()=>({dataset:{taskId}})};
    return listeners.click({target:{closest:()=>button}});
  };
  const type = (task,value) => listeners.input({target:{dataset:{task},value}});
  return {b, board, panel, dialog, body, press, type, notices};
}

test('委托页手填奖励，接取不发奖，确认前可取消，事务失败可重试，重复点按仅到账一次', async()=>{
  const {b,board,panel,body,press,type,notices} = await commissionFixture();
  await press('custom');
  type('title','交回地图'); type('publisher','图书馆'); type('description','<地图>');
  for (const amount of ['', '0', '1.5', '9007199254740993']) {
    type('reward',amount); await press('accept');
    assert.match(notices.pop(),/正整数/);
  }
  type('reward','17');
  await Promise.all([press('accept'),press('accept')]);
  const {active,balance} = await board.read(), id = active[0].id;
  assert.deepEqual([active.length,balance],[1,0]);
  assert.match(body.innerHTML,/&lt;地图&gt;/);
  await press('review',id); await press('cancel',id); await press('claim',id);
  assert.equal((await board.read()).balance,0);
  await press('review',id);
  const change = b.apps.change.bind(b.apps);
  b.apps.change = async()=>{throw Error('事务未提交');};
  await press('claim',id);
  assert.equal(notices.pop(),'事务未提交');
  assert.match(body.innerHTML,/data-balance>0</);
  const gate = Promise.withResolvers();
  let attempts = 0;
  b.apps.change = async(...args)=>{attempts++; await gate.promise; return change(...args);};
  const pending = press('claim',id);
  await press('claim',id);
  assert.equal(attempts,1);
  assert.deepEqual(notices,['已接取委托']);
  assert.match(body.innerHTML,/data-balance>0</);
  gate.resolve(); await pending;
  assert.match(body.innerHTML,/data-balance>17</);
  assert.match(body.innerHTML,/已领取 17 点/);
  assert.equal((await board.read()).history.length,1);
  panel.dispose();
});

test('委托页切回同聊天后旧窗口不能领取，已提交的迟到结果不在新窗口报到账', async()=>{
  for (const committed of [false,true]) {
    const {b,panel,dialog,press,notices} = await commissionFixture({id:'t',title:'任务',reward:5});
    await press('review','t');
    const change = b.apps.change.bind(b.apps), saved = Promise.withResolvers(), gate = Promise.withResolvers();
    b.apps.change = async(...args)=>{const row = await change(...args); saved.resolve(); await gate.promise; return row;};
    const pending = committed && press('claim','t');
    if (committed) await saved.promise;
    b.xenoChatEpoch = 2;
    await panel.render();
    assert.equal(dialog.live,false);
    await press('claim','t');
    gate.resolve(); await pending;
    assert.deepEqual(notices,[]);
    assert.equal((await b.api().openSoulCommissions().read()).balance,committed ? 5 : 0);
    panel.dispose();
  }
});
