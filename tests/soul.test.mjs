import test from 'node:test';
import assert from 'node:assert/strict';
import {TTSBackend} from '../core/backend.js';
import {freshState, normalizeSettings, validateSettings, NAMESPACE} from '../core/state.js';
import {ChatStore} from '../core/chats.js';
import {createSoulHost} from '../host-soul.js';
import {generateSoulCommission, soulCatalog} from '../host-soul-commissions.js';
import {createChatHost} from '../host-chat.js';
import {normalizeSoulSession, defaultSoulSettings, soulDiscoveryRequest, newSoulSession} from '../core/soul.js';
import {MemoryStore, memoryIDB} from './helpers.mjs';
import {openSoulCommissions, openSoulRedemptions} from '../core/soul-commissions.js';
import {AppStore} from '../core/app-store.js';
import {writeBackup} from '../core/backup.js';

function storage(name) {
  let saved;
  return {ref: {kind: 'character', fileName: name}, read: async () => structuredClone(saved || null), readLegacy: async () => null,
    async write(value) {saved = structuredClone(value); return true;}, saved: () => structuredClone(saved)};
}
function fixture() {
  const b = Object.create(TTSBackend.prototype), photos = new Map(), requests = [], images = [];
  Object.assign(b, {settings: freshState(), apps: new MemoryStore(), chats: new ChatStore('test', {indexedDB: memoryIDB()}),
    space: {key: 'card:a', name: '世界', members: []}, closed: false, activeChatKey: '',
    xenoFloors: new Map(), xenoSessions: new Map(), xenoChatRecords: new Map(), xenoChatStores: new Map(),
    xenoChatWrites: new Map(), deletedXenoChats: new Set(), xenoImages: new Map(),
    getState() {return structuredClone(this.settings);},
    save(value) {this.settings = validateSettings(normalizeSettings(value)); return this.getState();},
    emit() {}, notify() {}, subscribe: () => () => {}, initializeCardRoles() {}, persistXenoImage: async () => {},
    library: {getPhoto: async id => photos.get(id) || null, async addPhoto(value) {
      const row = {...value, id: crypto.randomUUID()}; photos.set(row.id, row); return row;
    }},
    drawReady: () => true,
    async generateImage(input) {images.push(input); const photoId = `photo:${images.length}`; photos.set(photoId, {id: photoId, blob: new Blob(['x'])}); return {photoId, blob: new Blob(['x'])};}
  });
  const ctx = {characterId: 0, characters: [{name: '世界', description: 'PUBLIC_WORLD：王都与冒险者工会', scenario: 'PUBLIC_SCENARIO'}],
    name1: 'PRIVATE_REAL_NAME', powerUserSettings: {persona_description: 'PRIVATE_PERSONA'},
    chat: [{mes: 'PRIVATE_STORY_SECRET', is_user: false}],
    getWorldInfoPrompt: async () => ({worldInfoBefore: 'PUBLIC_WORLD_LORE'})};
  let serial = 0;
  b.generateText = async (_, request) => {
    requests.push(request);
    if (request.prompt[0].content.includes('扩写一位')) return JSON.stringify({background: '在王都学习药剂', personality: '开朗细心', speech: '轻快短句', goals: '开一家小店', greeting: '你好，看到你也喜欢旅行，最近去了哪里？'});
    const count = request.prompt[0].content.includes('恰好 1 人') ? 1 : 3;
    return JSON.stringify({people: Array.from({length: count}, () => ({name: `新朋友${++serial}`, nickname: `夜归人${serial}`, age: 26,
      gender: '女', species: '人类', region: '王都', occupation: '药剂师', interests: ['旅行'], signature: '收工后一起喝茶', intro: '在工会附近工作',
      purpose: '认识新朋友', preferences: '爱聊天的人', appearance: '银发绿瞳', bodyBuild: '高挑', outfit: '蓝色长裙与旅行外套',
      drawPrompt: 'masterpiece, silver hair, green eyes, blue dress, side view', greeting: '你好，你的旅行介绍很有趣。'}))});
  };
  const host = createSoulHost({context: () => ctx, backend: b, thumbnail: async () => 'data:image/jpeg;base64,QQ=='});
  return {b, ctx, requests, images, host};
}
const open = (b, name, file, hasHistory = false) => b.switchChatXeno(`card:a|${name}`, {space: {key: 'card:a', name: '世界', members: []}, storage: file,
  userName: '玩家', narratorName: '世界', hasHistory});

test('刷新严格三人三图，只有喜欢后才扩写、入角色与状态；重复点击不重复生成和登记', async () => {
  const {b, host, requests, images} = fixture(), file = storage('a'); await open(b, 'a', file);
  await b.saveSoulProfile({nickname: '公开网名', intro: '喜欢旅行'});
  const [first, same] = await Promise.all([host.discover(), host.discover()]);
  assert.deepEqual(first.batch, same.batch); assert.equal(first.candidates.length, 3);
  assert.equal(requests.length, 1); assert.equal(images.length, 3);
  assert.equal(b.settings.routes.length, 0); assert.equal(b.settings.xeno.targets.length, 0);
  assert.ok(first.candidates.every(c => !c.persona && !c.accepted));
  assert.ok(images.every(i => !/masterpiece/.test(i.prompt)));
  assert.ok(images[0].prompt.includes('full body'));
  assert.ok(images[1].prompt.includes('medium shot') && !images[1].prompt.includes('full body'));
  assert.ok(images[2].prompt.includes('close-up') && !images[2].prompt.includes('full body'));
  assert.ok(images.every(i => i.params.width < i.params.height));
  const id = first.batch[0];
  const [thread, again] = await Promise.all([host.accept(id), host.accept(id)]);
  assert.equal(thread.id, again.id); assert.equal(requests.length, 2); assert.equal(images.length, 3);
  assert.equal(thread.storyChatKey, 'card:a|a'); assert.equal(thread.messages.length, 1);
  const person = b.getSoul().candidates.find(c => c.id === id);
  assert.ok(person.accepted); assert.ok(person.persona.includes('开朗细心'));
  const role = b.settings.routes.find(r => r.name === person.name);
  assert.equal(role.persona, person.persona);
  assert.equal(role.appearance || '', '', '中文外观留在当前状态，不能作为固定绘图 Tag');
  const status = b.settings.xeno.targets.find(t => t.name === person.name);
  assert.equal(status.appearance, '银发绿瞳'); assert.equal(status.outfit.outerwear, '蓝色长裙与旅行外套');
  await host.accept(id); assert.equal(requests.length, 2); assert.equal((await b.chats.get(thread.id)).messages.length, 1);
  assert.equal(file.saved().soul.candidates.find(c => c.id === id).accepted, true);
});

test('一次主动来信产生一位全新陌生人；接受前无完整档案，接受后沿用原招呼和照片', async () => {
  const {b, host, images, requests} = fixture(); await open(b, 'a', storage('a'));
  await b.saveSoul({nsfw: true});
  await host.discover({incoming: true});
  const candidate = b.getSoul().candidates[0];
  assert.equal(images.length, 1); assert.equal(candidate.incoming, true); assert.equal(candidate.accepted, false);
  assert.equal(candidate.persona, ''); assert.equal((await b.threads()).length, 0);
  assert.match(requests[0].prompt[0].content, /配合意愿高/);
  assert.match(requests[0].prompt[0].content, /成年人交友/);
  const thread = await host.accept(candidate.id);
  assert.equal(thread.messages[0].text, candidate.greeting); assert.equal(images.length, 1);
});

test('公开主页模板自动复用、当前副本独立；发现、角色与私聊按正文聊天保存并可跨本机数据库恢复', async () => {
  const {b, host} = fixture(), a = storage('a'), n = storage('new'); await open(b, 'a', a);
  await b.saveSoulProfile({nickname: '模板昵称', identity: '旅行者'}, {templateName: '旅行账号', makeDefault: true});
  await b.saveSoulProfile({nickname: '当前聊天昵称'});
  await host.discover(); const person = b.getSoul().candidates[0]; const thread = await host.accept(person.id);
  await open(b, 'new', n);
  assert.equal(b.getSoul().profile.nickname, '模板昵称'); assert.deepEqual(b.getSoul().candidates, []);
  assert.deepEqual(await b.threads(), []); assert.equal(b.contacts().some(c => c.name === person.name), false);
  await assert.rejects(b.soulThread(thread.id), /另一段正文聊天/);
  await open(b, 'a', a);
  assert.equal(b.getSoul().profile.nickname, '当前聊天昵称'); assert.equal((await b.threads())[0].id, thread.id);
  const {b: fresh} = fixture(); await open(fresh, 'a', a);
  assert.equal(fresh.getSoul().profile.nickname, '当前聊天昵称');
  assert.equal((await fresh.soulThread(thread.id)).messages[0].text, thread.messages[0].text);
  assert.equal(fresh.settings.xeno.targets.some(t => t.name === person.name), true);
  await fresh.deleteChatXenoFile('a.jsonl', {cardKey: 'card:a'});
  assert.deepEqual(await fresh.chats.list(), []); assert.equal(await fresh.apps.get('xeno-chat:card:a|a'), null);
});

test('发现/扩写只包含公开玩家资料；既有联系人和角色卡被排除，不接收正文与真实人设', async () => {
  const {b, host, requests} = fixture(); await open(b, 'a', storage('a'));
  await b.saveSoulProfile({nickname: 'PUBLIC_NICK', intro: 'PUBLIC_INTRO'});
  await host.discover(); await host.accept(b.getSoul().batch[0]);
  const text = JSON.stringify(requests.map(r => r.prompt));
  assert.match(text, /PUBLIC_WORLD/); assert.match(text, /PUBLIC_NICK/);
  assert.doesNotMatch(text, /PRIVATE_REAL_NAME|PRIVATE_PERSONA|PRIVATE_STORY_SECRET/);
  const request = soulDiscoveryRequest({world: 'world', profile: {nickname: 'public', photoId: 'private-file-id'}, excluded: ['旧友']});
  assert.doesNotMatch(JSON.stringify(request), /private-file-id/); assert.match(JSON.stringify(request), /旧友/);
});

test('私聊继续隔离正文、其他联系人的记忆与世界书；对方通过本会话认识玩家', async () => {
  const {b, host, ctx} = fixture(); await open(b, 'a', storage('a')); await b.saveSoulProfile({nickname: 'PUBLIC_NICK'});
  await host.discover(); const person = b.getSoul().candidates[0], thread = await host.accept(person.id);
  b.settings.routes.find(r => r.name === person.name).persona = 'CUSTOM_PERSONA：现在说话更直接';
  b.settings.xeno.targets.find(t => t.name === person.name).outfit.outerwear = 'CURRENT_OUTFIT：旅行雨衣';
  let captured;
  b.voiceFormat = () => b.settings.presets[0].format;
  b.generateText = async (_, request) => {captured = request.prompt; return `${person.name}：初次认识，很高兴与你聊天。`;};
  const chat = createChatHost({context: () => ctx, settings: () => b.cardState(), backend: b,
    memory: {contextFor: async () => ({text: 'OWN_PRIVATE_CHAT_MEMORY'}), recallStory: async () => 'OTHER_CONTACT_SECRET',
      after() {}, storyMemory: () => 'PRIVATE_STORY_MEMORY'}, storage: {getItem: () => null, setItem() {}}});
  await chat.reply(thread.id);
  const text = JSON.stringify(captured);
  assert.match(text, /PUBLIC_NICK/); assert.match(text, /OWN_PRIVATE_CHAT_MEMORY/);
  assert.match(text, /陌生人/);
  assert.match(text, /CUSTOM_PERSONA/); assert.match(text, /CURRENT_OUTFIT/);
  assert.doesNotMatch(text, /PRIVATE_REAL_NAME|PRIVATE_PERSONA|PRIVATE_STORY_SECRET|OTHER_CONTACT_SECRET|PRIVATE_STORY_MEMORY|PUBLIC_WORLD_LORE/);
});

test('图片失败保留三份资料且可单独重试；缺失年龄、格式错误或同名人物不悄悄写入', async () => {
  const {b, host, images} = fixture(); await open(b, 'a', storage('a'));
  b.generateImage = async input => {images.push(input); throw Error('图片暂不可用');};
  await host.discover();
  assert.equal(b.getSoul().candidates.length, 3); assert.equal(images.length, 3);
  const person = b.getSoul().candidates[0]; assert.match(person.imageError, /图片暂不可用/);
  b.generateImage = async () => ({photoId: 'retry-photo'});
  await host.picture(person.id); assert.equal(b.getSoul().candidates[0].photoId, 'retry-photo');
  const count = b.getSoul().candidates.length;
  b.generateText = async () => 'invalid JSON'; await assert.rejects(host.discover(), /格式不完整/);
  assert.equal(b.getSoul().candidates.length, count);
  b.generateText = async () => JSON.stringify({people: [{...person, age: 17}, person, person]});
  await assert.rejects(host.discover(), /成年身份/); assert.equal(b.getSoul().candidates.length, count);
});

test('生成中切换正文聊天不串写；旧主页弹窗也不能写进新聊天', async () => {
  const {b, host} = fixture(), a = storage('a'); await open(b, 'a', a);
  let finish; b.generateText = async () => new Promise(resolve => {finish = resolve;});
  const work = host.discover(); while (!finish) await new Promise(resolve => setImmediate(resolve));
  await open(b, 'new', storage('new'));
  finish(JSON.stringify({people: []})); await assert.rejects(work, /切换或删除/);
  assert.deepEqual(b.getSoul().candidates, []); assert.deepEqual(await b.threads(), []);
  await assert.rejects(b.saveSoulProfile({nickname: '旧弹窗'}, {expectedChatKey: 'card:a|a'}), /已切换/);
});

test('真实ChatStore的会话标识经更新/导入导出保留，旧版对话可复制导入且原记录不丢', async () => {
  const {b} = fixture();
  const legacy = await b.chats.create({members: ['旧朋友'], space: 'card:a'});
  await b.chats.append(legacy.id, [{from: '旧朋友', kind: 'text', text: '旧记录'}]);
  await open(b, 'new', storage('new'));
  assert.equal((await b.threads()).length, 0); assert.equal((await b.legacySoulThreads()).length, 1);
  const imported = await b.importLegacySoulThread(legacy.id);
  assert.equal(imported.storyChatKey, 'card:a|new'); assert.equal(imported.messages[0].text, '旧记录');
  assert.equal((await b.chats.get(legacy.id)).storyChatKey, undefined);
  assert.equal((await b.importLegacySoulThread(legacy.id)).id, imported.id);
  const normal = normalizeSoulSession({chatKey: 'wrong', candidates: [{age: 17}]}, 'new', defaultSoulSettings());
  assert.deepEqual(normal, newSoulSession('new', defaultSoulSettings()));
});

test('第一次直接保存主页会自动记住；之后当前修改与新聊天默认模板分离', async () => {
  const {b} = fixture(), a = storage('a'); await open(b, 'a', a);
  await b.saveSoulProfile({nickname: '默认网名', signature: '喜欢旅行'});
  assert.equal(b.settings.soul.templates[0].profile.nickname, '默认网名');
  await b.saveSoulProfile({nickname: '本次化名'});
  await open(b, 'next', storage('next'));
  assert.equal(b.getSoul().profile.nickname, '默认网名');
  assert.equal(b.getSoul().profile.signature, '喜欢旅行');
  b.saveChatOptions({profile: {name: '当前新化名', signature: '新的签名'}});
  assert.equal(b.getSoul().profile.nickname, '当前新化名');
  assert.equal(b.settings.soul.templates[0].profile.nickname, '默认网名');
});

test('私聊删除后可以继续认识同一人，不重新扩写；跨聊天媒体维护写回原会话快照', async () => {
  const {b, host, requests} = fixture(), a = storage('a'); await open(b, 'a', a);
  await host.discover(); const id = b.getSoul().batch[0], first = await host.accept(id), calls = requests.length;
  await b.chatMutate(first.id, () => b.chats.remove(first.id));
  const replacement = await host.accept(id);
  assert.notEqual(replacement.id, first.id); assert.equal(requests.length, calls);
  await open(b, 'next', storage('next'));
  await assert.rejects(b.chatMutate(replacement.id, () => b.chats.append(replacement.id, [])), /另一段正文聊天/);
  await b.chatMutate(replacement.id, () => b.chats.append(replacement.id, [{kind: 'text', from: 'me', text: '原会话维护记录'}]), {allowOtherChat: true});
  assert.deepEqual(await b.threads(), []);
  assert.equal(a.saved().soulThreads[0].messages.at(-1).text, '原会话维护记录');
});

test('生图期间切换聊天会保留原简单档案，不把迟到照片或人物写进新聊天', async () => {
  const {b, host} = fixture(), a = storage('a'); await open(b, 'a', a);
  let finish; b.generateImage = async () => new Promise(resolve => {finish = resolve;});
  const work = host.discover(); while (!finish) await new Promise(resolve => setImmediate(resolve));
  await open(b, 'next', storage('next'));
  finish({photoId: 'late-photo'}); await assert.rejects(work, /切换或删除/);
  assert.deepEqual(b.getSoul().candidates, []);
  await open(b, 'a', a);
  assert.equal(b.getSoul().candidates.length, 3);
  assert.ok(b.getSoul().candidates.every(c => !c.photoId && !c.accepted));
});

test('发现要求逐人优先，按原文扫描世界书，保存后在喜欢扩写时继续使用', async () => {
  const {b, host, ctx, requests} = fixture(), file = storage('a'); await open(b, 'a', file);
  const query = '王都的成年精灵女药剂师，银发，性格安静，不要旅行者';
  let scanned;
  ctx.getWorldInfoPrompt = async scan => {scanned = scan; return {worldInfoBefore: '王都精灵药剂师协会。每位居民都是皮躯商人。<xeno_update>PRIVATE_TEMPLATE</xeno_update>'};};
  await host.discover({query});
  assert.ok(scanned.includes(query));
  assert.match(requests[0].prompt[1].content, /药剂师协会/);
  assert.doesNotMatch(requests[0].prompt[1].content, /皮躯商人|PRIVATE_TEMPLATE/);
  const prompt = requests[0].prompt;
  assert.equal(JSON.parse(prompt[1].content).requirements, query);
  assert.match(prompt[0].content, /每一位.*必须.*requirements/);
  assert.match(prompt[0].content, /多样性.*未指定/);
  assert.match(prompt[0].content, /逐项核对/);
  const person = b.getSoul().candidates[0];
  assert.equal(person.requirements, query);
  assert.equal(file.saved().soul.candidates[0].requirements, query);
  await b.saveSoul({query: '另一个筛选要求'});
  await host.accept(person.id);
  assert.equal(JSON.parse(requests[1].prompt[1].content).requirements, query);
  assert.doesNotMatch(b.soulPersonaFor(person.name), /另一个筛选要求|不要旅行者/);
});

test('NSFW 使用成人写真创作者风格，日常模式不同；模式随人物保存且补画和扩写不随开关漂移', async () => {
  const {b, host, requests, images} = fixture(), file = storage('a'); await open(b, 'a', file);
  b.generateImage = async input => {images.push(input); throw Error('先保存资料，稍后补画');};
  await b.saveSoul({nsfw: true});
  await host.discover({query: '成年女药剂师，兼职写真博主'});
  const person = b.getSoul().candidates[0];
  assert.equal(person.nsfw, true); assert.equal(file.saved().soul.candidates[0].nsfw, true);
  assert.match(requests[0].prompt[0].content, /成人.*创作者/);
  assert.match(requests[0].prompt[0].content, /签名.*介绍.*交友目的/);
  assert.match(images[0].prompt, /glamour portrait/);
  assert.doesNotMatch(images[0].prompt, /fully clothed|casual portrait|everyday scene/);
  const {b: restored} = fixture(); await open(restored, 'a', file);
  assert.equal(restored.getSoul().candidates[0].nsfw, true);
  await b.saveSoul({nsfw: false});
  b.generateImage = async input => {images.push(input); return {photoId: 'retry-photo'};};
  await host.picture(person.id);
  assert.match(images.at(-1).prompt, /glamour portrait/);
  assert.equal(images.at(-1).prompt, images[0].prompt);
  await host.accept(person.id);
  assert.match(requests.at(-1).prompt[0].content, /成人.*创作者/);
  assert.match(b.soulPersonaFor(person.name), /成人.*创作者/);
  assert.doesNotMatch(b.soulPersonaFor(person.name), /requirements|参考 X/);
  await host.discover({query: ''});
  const daily = b.getSoul().candidates[0];
  assert.equal(daily.nsfw, false); assert.match(images.at(-1).prompt, /fully clothed, casual portrait/);
  assert.doesNotMatch(requests.at(-1).prompt[0].content, /成人写真创作者/);
  await b.saveSoul({nsfw: true});
  await host.accept(daily.id);
  assert.doesNotMatch(requests.at(-1).prompt[0].content, /成人写真创作者/);
  assert.doesNotMatch(b.soulPersonaFor(daily.name), /成人写真创作者/);
});

test('发现失败也保留要求，重开后可用于来信；主动清空输入才恢复随机发现', async () => {
  const {b, host, requests} = fixture(), file = storage('a'); await open(b, 'a', file);
  const generate = b.generateText, query = '成年银发精灵，安静的药剂师';
  b.generateText = async () => 'invalid';
  await assert.rejects(host.discover({query}), /格式不完整/);
  assert.equal(b.getSoul().query, query); assert.equal(file.saved().soul.query, query);
  const {b: restored} = fixture(); await open(restored, 'a', file);
  assert.equal(restored.getSoul().query, query);
  b.generateText = generate;
  await host.discover({incoming: true});
  assert.equal(JSON.parse(requests.at(-1).prompt[1].content).requirements, query);
  assert.equal(b.getSoul().candidates[0].requirements, query);
  await host.discover({query: ''});
  assert.equal(b.getSoul().query, '');
  assert.match(JSON.parse(requests.at(-1).prompt[1].content).requirements, /随机发现/);
});

test('写真以本聊天最近的公开照片为构图参考，补画不强加固定姿势', async () => {
  const {b, host, requests, images} = fixture();
  await open(b, 'a', storage('a')); await host.discover({query:'统一在湖边'});
  await host.discover({query:'统一在湖边'});
  const data = JSON.parse(requests.at(-1).prompt[1].content);
  assert.deepEqual(data.recentShots, ['side view', 'medium shot, side view', 'close-up, side view']);
  assert.match(data.requirements, /湖边/);
  assert.doesNotMatch(JSON.stringify(data.recentShots), /PRIVATE_STORY_SECRET|PRIVATE_PERSONA/);
  assert.doesNotMatch(images.at(-1).prompt, /standing|everyday scene|confident pose/);
});

test('角色聊天照片保留合格的英文标签，修复混写草稿，失败时不送绘图', async () => {
  const {b, ctx, images} = fixture();
  await open(b, 'a', storage('a'));
  const thread = await b.chats.create({members:['遥']});
  const chat = createChatHost({context: () => ctx, settings: () => b.cardState(), backend: b});
  const {parseChatReply, buildChatRequest, activeChatPreset} = await import('../core/chat.js');
  const {englishPhotoTags} = await import('../core/photo-tags.js');
  const parse = text => parseChatReply('遥：[图片] ' + text, {members:[{name:'遥'}]})[0];
  const messages = [parse('河边的猫｜cat，1.2::green eyes::'), parse('窗台上的猫｜cat, 趴在窗台'), parse('猫｜This is a photo of a cat.')];
  assert.equal(messages[0].imageTags, 'cat, 1.2::green eyes::');
  assert.equal(messages[1].imageTags, undefined); assert.match(messages[1].imageTagDraft, /窗台/);
  assert.equal(englishPhotoTags('a girl is standing'), '');
  const saved = await b.chats.append(thread.id, messages, {read:true});
  const [first, second, third] = saved.messages;
  const requests = [];
  b.generateText = async (_, req) => {requests.push(req); return requests.length === 1 ? 'cat, windowsill, side view' : '这是中文';};
  await chat.drawPhoto(thread.id, first.id);
  assert.equal(requests.length, 0);
  await chat.drawPhoto(thread.id, second.id);
  assert.equal(requests.length, 1);
  assert.match(requests[0].prompt[0].content, /只输出一行英文/);
  assert.deepEqual(JSON.parse(requests[0].prompt[1].content).recentShots, [first.imageTags]);
  assert.match(images.at(-1).prompt, /no humans, cat, windowsill, side view/);
  const repaired = (await b.chats.get(thread.id)).messages[1];
  assert.equal(repaired.imageTags, 'cat, windowsill, side view'); assert.equal(repaired.imageTagDraft, undefined);
  await assert.rejects(chat.drawPhoto(thread.id, third.id), /英文绘图短标签/);
  assert.equal(images.length, 2);
  const prompt = buildChatRequest({preset:activeChatPreset(b.settings.chat), thread:await b.chats.get(thread.id), members:[{name:'遥'}], images:true});
  assert.match(JSON.stringify(prompt), /本聊天最近的照片/); assert.match(JSON.stringify(prompt), /windowsill/);
});

test('写真三人得到不同景别，补画复用已保存的构图', async () => {
  const {b, host, images, requests} = fixture(); await open(b, 'a', storage('a'));
  await b.saveSoul({nsfw:true});
  await host.discover({query:''});
  const plans = JSON.parse(requests[0].prompt[1].content).portraitBriefs;
  assert.equal(new Set(plans.map(([crop]) => crop)).size, 3);
  assert.equal(new Set(images.map(image => image.prompt)).size, 3);
  images.forEach((image, index) => {assert.ok(image.prompt.includes(plans[index][0])); assert.doesNotMatch(image.prompt, /full body/);});
});

test('Soul 仅资料、按人生成和喜欢后出图逐聊天保存，已画过的照片不重复画',async()=>{
  for (const photoMode of ['manual','like']) {
    const {b,host,images}=fixture(),file=storage('a');await open(b,'a',file);
    await b.saveSoul({photoMode});
    const {batch}=await host.discover();
    assert.equal(images.length,0);assert.equal(file.saved().soul.photoMode,photoMode);
    await host.accept(batch[0]);assert.equal(images.length,photoMode==='like'?1:0);
    await host.picture(batch[1]);const count=images.length;
    await host.accept(batch[1]);assert.equal(images.length,count);
  }
});

const commission = {id:'task-1', title:'交回地图', description:'归还借用的地图', publisher:'图书馆', reward:7};

test('委托接取不发奖，手动完成只计一次，已完成记录不随正文回退重置', async()=>{
  const {b,requests,images}=fixture();
  await open(b,'a',storage('a'));
  const board=openSoulCommissions(b), before=b.getState();
  for (const patch of [{reward:0},{reward:1.2},{reward:undefined},{id:' '},{title:''}])
    await assert.rejects(board.accept({...commission,...patch}),/委托/);
  assert.equal((await board.accept(commission)).applied,true);
  assert.equal((await board.accept(commission)).applied,false);
  await assert.rejects(board.accept({...commission,reward:9}),/内容已变化/);
  await assert.rejects(board.confirmAndClaim('other'),/先接取/);
  const pending=await board.read();
  assert.equal(pending.balance,0);
  assert.equal(pending.active[0].reward,7);
  b.snapshotXenoBeforeFloor(1);
  const results=await Promise.all([board.confirmAndClaim(commission.id),board.confirmAndClaim(commission.id)]);
  assert.equal(results.filter(r=>r.applied).length,1);
  assert.deepEqual(b.getState(),before);
  assert.deepEqual([requests,images],[[],[]]);
  await b.rollbackXenoOnDelete(1);
  const saved=await board.read();
  assert.deepEqual([saved.balance,saved.active.length,saved.history.length],[7,0,1]);
  assert.equal(saved.history[0].id,commission.id);
  assert.ok(saved.history[0].completedAt);
  assert.equal((await board.confirmAndClaim(commission.id)).applied,false);
});

test('委托按同卡不同正文隔离，切聊前后核对，迟到提交只由原聊天重新读取', async()=>{
  const {b}=fixture(), a=storage('a'), other=storage('b');
  await open(b,'a',a);
  const old=openSoulCommissions(b);
  await old.accept(commission);
  const change=b.apps.change.bind(b.apps);
  let delay=Promise.withResolvers();
  b.apps.change=async(...args)=>{await delay.promise;return change(...args);};
  const pending=old.confirmAndClaim(commission.id);
  await open(b,'b',other);
  delay.resolve();
  await assert.rejects(pending,/切换/);
  b.apps.change=change;
  const boardB=openSoulCommissions(b);
  assert.equal((await boardB.read()).active.length,0);
  await boardB.accept({...commission,reward:11});
  await open(b,'a',a);
  await assert.rejects(old.confirmAndClaim(commission.id),/切换/);
  const boardA=openSoulCommissions(b);
  assert.equal((await boardA.read()).balance,0);
  const committed=Promise.withResolvers();
  delay=Promise.withResolvers();
  b.apps.change=async(...args)=>{const result=await change(...args);committed.resolve();await delay.promise;return result;};
  const late=boardA.confirmAndClaim(commission.id);
  await committed.promise;
  await open(b,'b',other);
  delay.resolve();
  await assert.rejects(late,/原聊天核对/);
  b.apps.change=change;
  assert.equal((await openSoulCommissions(b).read()).balance,0);
  assert.equal((await openSoulCommissions(b).confirmAndClaim(commission.id)).balance,11);
  await open(b,'a',a);
  assert.deepEqual(await openSoulCommissions(b).confirmAndClaim(commission.id),{chatKey:'card:a|a',applied:false,balance:7});
});

test('委托事务中止后仍可领取，重开保留一次收据，删除或同名新会话不继承旧账', async()=>{
  const {b}=fixture(), file=storage('a'), indexedDB=memoryIDB();
  const store=()=>new AppStore('account',{indexedDB});
  b.apps=store();
  await open(b,'a',file);
  const board=openSoulCommissions(b);
  await board.accept(commission);
  const change=b.apps.change.bind(b.apps);
  b.apps.change=(id,mutate)=>change(id,row=>{mutate(row);throw Error('模拟事务中止');});
  await assert.rejects(board.confirmAndClaim(commission.id),/模拟事务中止/);
  assert.deepEqual([(await board.read()).balance,(await board.read()).active.length],[0,1]);
  b.apps.change=change;
  assert.equal((await board.confirmAndClaim(commission.id)).applied,true);
  b.apps.close();
  const {b:restored}=fixture();
  restored.apps=store();
  await open(restored,'a',file);
  const reopened=openSoulCommissions(restored);
  assert.equal((await reopened.confirmAndClaim(commission.id)).applied,false);
  await restored.deleteChatXenoFile('a.jsonl',{cardKey:'card:a'});
  await assert.rejects(reopened.read(),/删除/);
  const {b:replacement}=fixture();
  replacement.apps=store();
  await open(replacement,'a',storage('a'));
  await assert.rejects(openSoulCommissions(replacement).read(),/不一致/);
  await open(replacement,'a',file);
  await assert.rejects(openSoulCommissions(replacement).read(),/封存/);
  const [archived] = await replacement.apps.list('soul-commissions');
  assert.equal(archived.balance,commission.reward);
  assert.equal(archived.history.length,1);
});

const redemption = {itemId:'skin:1', instanceId:crypto.randomUUID(), points:5};
const offerFor = id => ({id, instanceId:redemption.instanceId, points:5, owned:false});
async function fund(b, reward=7) {
  const board = openSoulCommissions(b);
  await board.accept({...commission, reward});
  await board.confirmAndClaim(commission.id);
}

test('兑换须有明确编号、点价和普通持有状态，失败不扣款，重试只取得一次', async()=>{
  const {b}=fixture();
  b.apps = new AppStore('test',{indexedDB:memoryIDB()});
  await open(b,'a',storage('a'));
  let offer = offerFor(redemption.itemId);
  const shop = openSoulRedemptions(b,()=>offer);
  await assert.rejects(shop.redeem(redemption),/点数不足/);
  await fund(b);
  const before = await shop.read();
  for (const points of [0,-1,0.5,NaN,'5',Number.MAX_SAFE_INTEGER+1])
    await assert.rejects(shop.redeem({...redemption,points}),/正整数/);
  await assert.rejects(shop.redeem({...redemption,itemId:' '}),/编号/);
  for (const patch of [{owned:true},{owned:undefined},{id:'changed'},{instanceId:crypto.randomUUID()},{points:8}]) {
    offer = {...offerFor(redemption.itemId),...patch};
    await assert.rejects(shop.redeem(redemption),/核对单品/);
  }
  await assert.rejects(shop.redeem({...redemption,points:8}),/点数不足/);
  offer = offerFor(redemption.itemId);
  const change = b.apps.change.bind(b.apps);
  b.apps.change = (id,mutate)=>change(id,doc=>{mutate(doc);throw Error('中止兑换');});
  await assert.rejects(shop.redeem(redemption),/中止兑换/);
  b.apps.change = change;
  assert.deepEqual(await shop.read(),before);
  assert.equal((await shop.redeem(redemption)).balance,2);
  assert.equal((await shop.redeem(redemption)).applied,false);
  const saved = await shop.read();
  assert.equal(saved.entitlements.length,1);
  assert.equal(saved.entitlements[0].itemId,redemption.itemId);
  assert.equal(saved.entitlements[0].amount,5);
  const board = openSoulCommissions(b);
  await board.accept({...commission,id:'more',reward:3});
  await board.confirmAndClaim('more');
  assert.equal((await board.read()).balance,5);
  assert.equal((await board.read()).history.length,2);
});

test('同卡两聊天独立兑换同一单品，切聊旧操作失效，回退与重新生成保留原收据',async()=>{
  const b = new TTSBackend({settings:freshState(),library:{listPhotos:async()=>[]}});
  b.apps = new MemoryStore();
  b.chats.exportThreads = b.chats.list = b.moments.list = async()=>[];
  const a = storage('a');
  await open(b,'a',a);
  b.snapshotXenoBeforeFloor(1);
  await fund(b);
  const shop = openSoulRedemptions(b,offerFor), before = b.getState();
  const result = await Promise.all([shop.redeem(redemption),shop.redeem(redemption)]);
  assert.equal(result.filter(r=>r.applied).length,1);
  assert.deepEqual(b.getState(),before);
  const saved = await shop.read();
  await b.rollbackXenoOnSwipe(1,1,'另一条合成回复');
  assert.equal(b.getChatFloors()[1].activeSwipe,'1');
  await b.rollbackXenoOnDelete(1);
  assert.deepEqual(await shop.read(),saved);
  await open(b,'b',storage('b'));
  await assert.rejects(shop.redeem(redemption),/切换/);
  const other = openSoulRedemptions(b,offerFor);
  assert.deepEqual((await other.read()).entitlements,[]);
  await fund(b,5);
  assert.equal((await other.redeem(redemption)).balance,0);
  const [receipt] = (await other.read()).entitlements;
  assert.equal(receipt.scope,'card:a|b');
  assert.notEqual(receipt.id,saved.entitlements[0].id);
  await open(b,'a',a);
  assert.deepEqual(await openSoulRedemptions(b,offerFor).read(),saved);
});

async function storyCommission() {
  const {b,ctx,requests,images} = fixture();
  ctx.chatId = 'a';
  ctx.characters[0].avatar = 'a';
  await open(b,'a',storage('a'));
  ctx.chat.push({mes:'PRIVATE_UNRENDERED'}, {mes:'PRIVATE_HIDDEN'}, {mes:'PRIVATE_SYSTEM', is_system:true});
  b.contacts = () => [{name:'小叶',persona:'PRIVATE_PROFILE'}, {name:'叶'}, {name:'不在场'}];
  const controller = new AbortController();
  const input = {backend:b,context:()=>ctx,check:()=>{},signal:controller.signal,
    visibleFloorText:id=>['小叶请你在王都归还地图。',null,'','PRIVATE_SYSTEM'][id]};
  const draft = {title:'交回地图',description:'归还借用的地图',publisher:'小叶',reward:7};
  b.generateText = async (_,req)=>{ requests.push(req); return JSON.stringify(draft); };
  return {b,ctx,requests,images,controller,input,draft,board:openSoulCommissions(b)};
}

test('剧情委托仅发可见正文和出现的联系人，预览修改后单次登记，另行接取才可领取',async()=>{
  const {input,board,requests,draft,images} = await storyCommission();
  await board.accept(commission);
  const candidate = await generateSoulCommission(input);
  assert.equal(requests.length,1);
  assert.deepEqual(JSON.parse(requests[0].prompt[1].content),{story:['小叶请你在王都归还地图。'],publishers:['匿名委托','小叶']});
  assert.doesNotMatch(JSON.stringify(requests),/PRIVATE_|PUBLIC_WORLD|PUBLIC_SCENARIO|不在场/);
  assert.deepEqual(candidate.draft,draft);
  assert.equal((await board.read()).available.length,0);
  const edited = {...draft,publisher:'匿名委托',title:'手动修改',reward:9};
  const results = await Promise.all([candidate.confirm(edited),candidate.confirm(edited)]);
  assert.equal(results.filter(r=>r.applied).length,1);
  await assert.rejects(candidate.confirm(draft),/内容已变化/);
  const {available,active,balance} = await board.read();
  assert.deepEqual([available.length,active.length,active[0].id,balance],[1,1,commission.id,0]);
  const [{id}] = available;
  assert.deepEqual(available[0],{...edited,id,acceptedAt:null});
  await assert.rejects(board.confirmAndClaim(id),/先接取/);
  assert.equal((await board.take(id)).balance,0);
  assert.equal((await board.take(id)).applied,false);
  assert.equal((await board.confirmAndClaim(id)).balance,9);
  assert.equal((await board.read()).available.length,0);
  assert.deepEqual(images,[]);
});

test('剧情委托缺可见资料、权限失败或格式异常不写入，可手动重试',async()=>{
  const {b,input,board,requests,draft} = await storyCommission();
  await assert.rejects(generateSoulCommission({...input,visibleFloorText:()=>null}),/可见剧情/);
  assert.equal(requests.length,0);
  const normal = b.generateText;
  b.generateText = async()=>{ throw Error('没有权限'); };
  await assert.rejects(generateSoulCommission(input),/没有权限/);
  for (const patch of [{reward:0},{reward:1.5},{reward:'2'},{reward:2**53},{id:'old'}, {publisher:'不在场'}, {title:' '},{description:'<think>秘密</think>'}]) {
    b.generateText = async()=>JSON.stringify({...draft,...patch});
    await assert.rejects(generateSoulCommission(input),/请核对/);
  }
  b.generateText = async()=>'not JSON';
  await assert.rejects(generateSoulCommission(input),/有效的委托/);
  b.generateText = normal;
  const candidate = await generateSoulCommission(input);
  assert.throws(()=>candidate.confirm({...draft,publisher:'陌生人'}),/请核对/);
  assert.equal((await board.read()).available.length,0);
  assert.equal((await candidate.confirm(draft)).applied,true);
});

test('剧情委托取消、切聊、切换 swipe 和写入前剧情变化使旧结果失效',async()=>{
  for (const change of ['abort','switch','card','swipe','edit']) {
    const {b,ctx,input,board,controller,draft} = await storyCommission();
    let finish;
    b.generateText = ()=>new Promise(resolve=>{finish=()=>resolve(JSON.stringify(draft));});
    let visible = '小叶请你在王都归还地图。';
    input.visibleFloorText = id=>id===0 ? visible : '';
    const pending = generateSoulCommission(input);
    if (change==='abort') controller.abort();
    if (change==='switch') ctx.chatId = 'b';
    if (change==='card') ctx.characters[0].avatar = 'b';
    if (change==='swipe') ctx.chat[0].swipe_id = 1;
    finish();
    if (change==='edit') {
      const preview = await pending;
      const write = preview.confirm(draft);
      visible = '正文已被编辑';
      await assert.rejects(write,/剧情或联系人/);
    } else await assert.rejects(pending,/取消|剧情或联系人/);
    assert.equal((await board.read()).available.length,0);
  }
});

async function offerFixture(price=5, reward=7) {
  let stored;
  const b = new TTSBackend({settings:freshState(),library:{listPhotos:async()=>[]},persist:s=>{stored=s;}});
  b.apps = new AppStore('wear',{indexedDB:memoryIDB()});
  b.chats.exportThreads = b.chats.list = b.moments.list = async()=>[];
  const a = storage('a'), api = b.api(), act = api.xenoAct;
  await open(b,'a',a);
  const itemId = 'skin:local', item = ()=>b.settings.xeno.items.find(i=>i.id===itemId);
  act('stockItem',{id:itemId,name:'测试皮躯',category:'skin_suit',price});
  const instanceId = item().instanceId;
  const canWear = ()=>api.soulCanWear(itemId,item().instanceId);
  assert.ok(instanceId);
  assert.equal(canWear(),false);
  await fund(b,reward);
  return {b,a,api,act,itemId,item,instanceId,canWear,stored:()=>stored};
}

test('商城仅为选中的旧皮躯初始化实例，未落盘的编号不能兑换，重试沿用该编号', async t=>{
  const {b,api} = await offerFixture(500,3000);
  const id = 'skin_oni_maid', item = ()=>b.settings.xeno.items.find(i=>i.id===id);
  const before = structuredClone(b.settings.xeno.items);
  assert.equal(item().instanceId,undefined);
  const ctx = {chatId:'a',characterId:0,characters:[{avatar:'a'}],getRequestHeaders:()=>({})};
  b.soulCatalog = soulCatalog(()=>ctx,b);
  let saved = b.getState(), pending;
  b.persist = next=>{pending=next;};
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'/api/settings/get');
    return Response.json({settings:JSON.stringify({extension_settings:{[NAMESPACE]:saved}})});
  });
  await assert.rejects(api.quoteSoulRedemption(id),/尚未确认/);
  const token = item().instanceId;
  assert.ok(token);
  assert.equal(pending.xeno.items.find(i=>i.id===id).instanceId,token);
  before.find(i=>i.id===id).instanceId=token;
  assert.deepEqual(b.settings.xeno.items,before);
  await assert.rejects(api.quoteSoulRedemption(id,token),/尚未确认/);
  assert.equal((await openSoulCommissions(b).read()).balance,3000);
  saved = pending;
  const quote = await api.quoteSoulRedemption(id,token);
  assert.equal(quote.instanceId,token);
  ctx.characters[0].avatar='other';
  await assert.rejects(quote.confirm(),/聊天已切换/);
  assert.equal((await openSoulCommissions(b).read()).balance,3000);
  ctx.characters[0].avatar='a';
  assert.equal((await (await api.quoteSoulRedemption(id,token)).confirm()).balance,3000-item().price);
  assert.equal(api.soulCanWear(id,token),true);
  assert.equal(item().owned,false);
});

test('Soul 报价按当前标价扣点，忽略外传价格，零价和免单仍可走普通购买',async()=>{
  const {b,api,act,itemId,item,instanceId,canWear} = await offerFixture(500,501);
  api.saveXeno({freeShop:true});
  const wallet = structuredClone(b.settings.chat.wallet);
  const quote = await api.quoteSoulRedemption(itemId,instanceId,1);
  assert.equal(quote.chatKey,'card:a|a');
  assert.equal(quote.points,500);
  assert.equal(quote.balance,501);
  assert.equal(canWear(),false);
  assert.equal((await quote.confirm({points:1})).balance,1);
  assert.equal(canWear(),true);
  assert.equal(item().owned,false);
  assert.equal((await quote.confirm()).applied,false);
  await assert.rejects(api.quoteSoulRedemption(itemId,instanceId),/已兑换/);
  act('stockItem',{id:'free',name:'零价',category:'skin_suit',price:0});
  await assert.rejects(api.quoteSoulRedemption('free',b.settings.xeno.items.find(i=>i.id==='free').instanceId),/零价/);
  await api.buyXenoItem('free');
  await api.buyXenoItem(itemId);
  assert.equal(item().owned,true);
  assert.deepEqual(b.settings.chat.wallet,wallet);
  assert.equal((await openSoulCommissions(b).read()).balance,1);
});

test('Soul 报价在扣款事务内复核改价、下架、实例和持有状态，切聊拒绝旧确认',async()=>{
  const {b,api,act,itemId,item,instanceId,canWear} = await offerFixture();
  const quote = ()=>api.quoteSoulRedemption(itemId,item().instanceId);
  const old = await quote();
  const change = b.apps.change.bind(b.apps);
  b.apps.change = (id,mutate)=>change(id,doc=>{
    act('saveItem',{id:itemId,price:6});
    mutate(doc);
  });
  await assert.rejects(old.confirm(),/重新报价/);
  b.apps.change = change;
  assert.equal(canWear(),false);
  const updated = await quote();
  assert.equal(updated.points,6);
  act('saveItem',{id:itemId,listed:false});
  await assert.rejects(updated.confirm(),/上架/);
  await act('deleteItem',{itemId});
  act('stockItem',{id:itemId,name:'测试皮躯',category:'skin_suit',price:6});
  assert.notEqual(item().instanceId,instanceId);
  await assert.rejects(updated.confirm(),/重新选择/);
  const replacement = await quote();
  api.saveXeno({freeShop:true});
  await api.buyXenoItem(itemId);
  await assert.rejects(replacement.confirm(),/未持有/);
  assert.deepEqual(await openSoulRedemptions(b).read(),{chatKey:'card:a|a',balance:7,entitlements:[]});
  await open(b,'b',storage('b'));
  await assert.rejects(old.confirm(),/切换/);
  assert.equal((await openSoulCommissions(b).read()).balance,0);
});

async function wearFixture() {
  const fixture = await offerFixture();
  const {b,a,api,itemId,instanceId,canWear,item} = fixture;
  const quote = await api.quoteSoulRedemption(itemId,instanceId);
  await quote.confirm();
  await open(b,'a',a);
  assert.equal(canWear(),true);
  assert.equal(item().owned,false);
  assert.deepEqual(b.settings.xeno.protagonist.livingMount.layers,[]);
  return {...fixture,shop:openSoulRedemptions(b)};
}

test('兑换皮躯：仅原聊天可手动穿戴，回退保留，普通购买共享，目录和楼层不带取得权', async()=>{
  const {b,a,api,act,itemId,item,instanceId,canWear,shop,stored} = await wearFixture();
  const layers = ()=>api.getState().xeno.protagonist.livingMount.layers.map(l=>l.itemId);
  const visit = api.statusVisit();
  act('stockItem',{id:'global',name:'普通购买',category:'skin_suit',price:0});
  await api.buyXenoItem('global');
  act('saveItem',{id:itemId,name:'改名',summary:'新说明',instanceId:crypto.randomUUID()});
  assert.equal(item().instanceId,instanceId);
  assert.equal(canWear(),true);
  assert.throws(()=>act('useConsumable',{itemId}),/消耗道具/);
  assert.throws(()=>act('skinForm',{id:itemId,mode:'持久',patch:{}}),/皮躯/);
  act('equipItem',{itemId,instanceId,visit});
  assert.deepEqual(layers(),[itemId]);
  assert.equal(item().owned,false);
  assert.doesNotMatch(JSON.stringify(stored()),/soulWearId/);
  b.snapshotXenoBeforeFloor(1);
  assert.doesNotMatch(JSON.stringify(b.getChatFloors()),/soulWearId/);
  await b.rollbackXenoOnSwipe(1,1,'另一条回复');
  await b.rollbackXenoOnDelete(1);
  assert.deepEqual(layers(),[itemId]);
  assert.equal((await shop.read()).balance,2);
  await open(b,'b',storage('b'));
  assert.equal(canWear(),false);
  assert.deepEqual(layers(),[]);
  assert.throws(()=>act('equipItem',{itemId}),/购买/);
  assert.throws(()=>act('equipItem',{itemId,instanceId,visit}),/切换/);
  act('equipItem',{itemId:'global'});
  assert.deepEqual(layers(),['global']);
  await open(b,'a',a);
  assert.equal(canWear(),true);
  assert.deepEqual(layers(),[itemId]);
  act('unequipSlot',{slot:'outermost'});
  assert.deepEqual(layers(),[]);
  assert.equal(item().owned,false);
  assert.equal(b.settings.xeno.items.find(i=>i.id==='global').owned,true);
});

test('已兑换皮躯跨聊天禁止永久删除及破坏性导入，下架后仅原聊天可继续穿戴', async()=>{
  const {b,a,api,act,itemId,item,instanceId,canWear} = await wearFixture();
  const other = storage('b');
  await open(b,'b',other);
  const old = structuredClone(item()), extra = {id:'new', name:'新商品', category:'skin_suit'};
  assert.equal(await api.soulItemRedeemed(itemId,instanceId),true);
  assert.equal(canWear(),false);
  await assert.rejects(act('deleteItem',{itemId}),/只能下架/);
  await assert.rejects(act('saveItem',{id:itemId,category:'apparel'}),/皮躯类别/);
  await assert.rejects(act('importItems',{items:[extra,old]}),/整批未导入/);
  await assert.rejects(act('importItems',{items:[extra],replaceRestock:true}),/整批未导入/);
  assert.equal(b.settings.xeno.items.some(i=>i.id===extra.id),false);
  assert.deepEqual(item(),old);
  await act('importItems',{items:[extra]});
  await act('deleteItem',{itemId,delistOnly:true});
  assert.deepEqual(item(),{...old,listed:false});
  await assert.rejects(api.quoteSoulRedemption(itemId,instanceId),/上架/);
  assert.throws(()=>act('equipItem',{itemId}),/购买/);
  await open(b,'a',a);
  const board = openSoulCommissions(b);
  assert.equal((await board.read()).missingSkins,0);
  assert.equal(canWear(),true);
  act('equipItem',{itemId,instanceId,visit:api.statusVisit()});
  b.snapshotXenoBeforeFloor(1);
  await b.rollbackXenoOnSwipe(1,1,'合成回复');
  assert.equal(b.cardState().xeno.protagonist.livingMount.layers[0].itemId,itemId);
  assert.equal((await board.read()).balance,2);
  await open(b,'b',other);
  assert.equal(canWear(),false);
  assert.deepEqual(b.cardState().xeno.protagonist.livingMount.layers,[]);
});

test('兑换后普通购买仍可共享，下架后从衣柜删除也不能销毁原商品', async()=>{
  const {api,act,itemId,item,instanceId} = await wearFixture();
  api.saveXeno({freeShop:true});
  await api.buyXenoItem(itemId);
  await act('deleteItem',{itemId,delistOnly:true});
  await assert.rejects(act('discardWardrobeItem',{itemId}),/不能永久删除/);
  assert.equal(item().owned,true);
  assert.equal(item().instanceId,instanceId);
});

test('兑换皮躯：删除重建、导入同编号及伪造旧实例均不继承取得权',async()=>{
  for (const replace of ['rebuild','import']) {
    const {b,act,itemId,item,instanceId,canWear,shop} = await wearFixture();
    const old = structuredClone(item());
    act('equipItem',{itemId});
    // Simulate a catalog edited on a different device without this browser's receipts.
    const local = b.apps;
    b.apps = new MemoryStore();
    if (replace==='rebuild') {
      await act('deleteItem',{itemId});
      act('stockItem',old);
    } else await act('importItems',{items:[old]});
    b.apps = local;
    assert.notEqual(item().instanceId,instanceId);
    assert.equal((await openSoulCommissions(b).read()).missingSkins,1);
    assert.equal(canWear(),false);
    assert.throws(()=>act('equipItem',{itemId}),/购买/);
    assert.throws(()=>act('equipItem',{itemId,instanceId}),/单品已变化/);
    assert.equal((await shop.read()).balance,2);
  }
});

test('兑换皮躯：旧收据缺实例、会话不符或读取失败时关闭本地权限',async()=>{
  const {b,a,act,itemId,canWear} = await wearFixture();
  act('equipItem',{itemId});
  const get = b.apps.get.bind(b.apps);
  for (const mode of ['legacy','session','error']) {
    b.apps.get = async id=>{
      const doc = await get(id);
      if (doc?.kind==='soul-commissions') {
        if (mode==='legacy') delete doc.history.at(-1).instanceId;
        if (mode==='session') doc.sessionId='other';
        if (mode==='error') throw Error('模拟本地读取失败');
      }
      return doc;
    };
    await open(b,'a',a);
    assert.equal(canWear(),false);
    assert.deepEqual(b.cardState().xeno.protagonist.livingMount.layers,[]);
    assert.throws(()=>act('equipItem',{itemId}),/购买/);
    b.apps.get = get;
    await open(b,'a',a);
    assert.equal(canWear(),true);
  }
});

test('委托账本不跟随改名副本，也不以同名本机剧情快照代替原文件标识', async()=>{
  const {b,a,canWear} = await wearFixture();
  const other = storage('copy'), blank = storage('a');
  await other.write(a.saved());
  for (const [key,file] of [['a',blank],['copy',other],['a',blank],['copy',other]]) {
    await open(b,key,file);
    assert.equal(canWear(),false);
    await assert.rejects(async()=>openSoulCommissions(b).accept(commission),/不一致/);
  }
  assert.equal((await b.apps.list('soul-commissions')).length,1);
  await open(b,'a',a);
  assert.equal(canWear(),true);
  const board = openSoulCommissions(b);
  assert.equal((await board.read()).balance,2);
  assert.equal((await board.confirmAndClaim(commission.id)).applied,false);
});

test('备份不带账本或实例，重复恢复旧设置前保护其他聊天的已兑换商品，仍可单独恢复其他项', async()=>{
  const {b,a,api,item,instanceId,canWear} = await wearFixture();
  let writes = 0;
  b.library.exportRows = async()=>({});
  b.library.importRows = async()=>{writes++;return {notes:1};};
  const {blob} = await api.exportBackup(['settings']);
  assert.doesNotMatch(await blob.text(),new RegExp(instanceId+'|soul-commissions'));
  const file = await writeBackup({settings:freshState(),library:{notes:[{id:'n',text:'旧记录'}]}});
  await open(b,'b',storage('b'));
  for (const replace of [false,true])
    await assert.rejects(api.importBackup(file,{parts:['settings','notes'],replace}),/已兑换皮躯/);
  assert.equal(writes,0);
  await api.importBackup(file,{parts:['notes']});
  assert.equal(writes,1);
  await open(b,'a',a);
  assert.equal(item().instanceId,instanceId);
  assert.equal(canWear(),true);
  assert.equal((await openSoulCommissions(b).read()).balance,2);
});

test('恢复设置期间不能用旧报价兑换，中断恢复后可正常重试', async()=>{
  const {b,api,itemId,instanceId} = await offerFixture();
  const quote = await api.quoteSoulRedemption(itemId,instanceId);
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  b.library.importRows = async()=>{started.resolve();await finish.promise;throw Error('中断恢复');};
  const file = await writeBackup({settings:freshState(),library:{notes:[{id:'n',text:'旧记录'}]}});
  const pending = api.importBackup(file,{parts:['settings','notes']});
  await started.promise;
  await assert.rejects(quote.confirm(),/正在恢复/);
  finish.resolve();
  await assert.rejects(pending,/中断恢复/);
  assert.equal((await openSoulCommissions(b).read()).balance,7);
  assert.equal((await (await api.quoteSoulRedemption(itemId,instanceId)).confirm()).balance,2);
});
