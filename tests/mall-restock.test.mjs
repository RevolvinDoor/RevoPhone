import test from 'node:test';
import assert from 'node:assert/strict';
import {freshState} from '../core/state.js';
import {normalizeXeno, defaultXenoPreset, xenoMallPosePromptText, XENO_PROMPT_DEFAULTS} from '../core/xeno.js';
import {buildMallRestockRequest, formatMallRestockRequest} from '../core/xeno-restock.js';
import {TTSBackend} from '../core/backend.js';
import {createXenoHost} from '../host-xeno.js';
import {mallApp} from '../ui/mall.js';

const options = {category: 'skin_suit', slot: 'skin_suit', text: '银发，身高170cm', gender: '女'};
const reply = '<skin_suit_design name="银霜">\n[体态参数]：身高170cm\n[生图提示词 (Prompt)]：silver hair, standing\n</skin_suit_design>';
function fixture(customReply = reply) {
  const state = freshState(), requests = [];
  const preset = state.xeno.presets[0];
  for (const entry of preset.entries.filter(entry => entry.scope === 'mall')) {
    entry.text = `CUSTOM:${entry.id}`;
  }
  const backend = {cardState: () => structuredClone(state), emit() {},
    async generateText(ctx, request) {requests.push(structuredClone(request)); return customReply;},
    saveXeno(update) {state.xeno = normalizeXeno(update(structuredClone(state.xeno)));}};
  const host = createXenoHost({backend, settings: () => state, context: () => ({})});
  return {state, preset, backend, host, requests};
}
const system = request => request.messages.find(message => message.role === 'system').content;

test('同人AI进货采用NovelAI cosplay Tag；支持指定、模型识别，未识别不静默上架', async () => {
  for (const category of ['skin_suit', 'flesh_ring']) {
    const xml = category === 'skin_suit' ? 'skin_suit_design' : 'flesh_ring_design';
    const response = `<${xml} name="初音同人">\n[同人角色Tag]：hatsune_miku\n[角色生图提示词 (Character Prompt)]：masterpiece, best quality, aqua hair\n</${xml}>`;
    const {host, state, requests} = fixture(response);
    const item = await host.mallRestock({category, fanwork: true});
    assert.equal(item.fanwork, true); assert.equal(item.cosplayCharacter, 'hatsune miku');
    assert.equal(item.drawPrompt, 'hatsune miku (cosplay), aqua hair');
    assert.doesNotMatch(item.organDrawPrompt, /cosplay/);
    assert.equal(state.xeno.items.find(i => i.id === item.id).cosplayCharacter, 'hatsune miku');
    assert.match(requests[0].prompt.find(m => m.role === 'system').content, /NovelAI.*cosplay/);
    const explicit = await host.mallRestock({category, fanwork: true, cosplayCharacter: 'test_character (series)'});
    assert.match(explicit.drawPrompt, /^test character \(series\) \(cosplay\),/);
  }
  const {host, state} = fixture(), count = state.xeno.items.length;
  await assert.rejects(host.mallRestock({...options, fanwork: true}), /未识别到同人角色/);
  assert.equal(state.xeno.items.length, count);
});

test('进货只使用当前预设、选中分类及一份自定义比例尺，保留独立前置消息和参考图', () => {
  const {state, preset} = fixture();
  const inactive = defaultXenoPreset(); inactive.id = 'inactive';
  inactive.entries.find(entry => entry.id === 'scaleRule').text = 'INACTIVE-SCALE';
  state.xeno.presets.push(inactive);
  const input = {...options, imageData: 'data:image/png;base64,AA=='};
  const request = buildMallRestockRequest(state.xeno, input), sys = system(request);
  assert.deepEqual(request.messages.map(message => message.role), ['user', 'assistant', 'system', 'user']);
  assert.equal(sys.split('CUSTOM:scaleRule').length - 1, 1);
  assert.ok(sys.endsWith('CUSTOM:scaleRule')); assert.ok(sys.includes('CUSTOM:skinWorkbench'));
  assert.doesNotMatch(sys, /CUSTOM:ringWorkbench|CUSTOM:apparelWorkbench|INACTIVE-SCALE/);
  assert.ok(!sys.includes(XENO_PROMPT_DEFAULTS.scaleRule));
  assert.equal(request.messages.at(-1).content[1].image_url.url, input.imageData);
  assert.ok(request.messages.at(-1).content[0].text.includes('本次比例尺'));
  const formatted = formatMallRestockRequest(request);
  assert.match(formatted, /参考图片附件/); assert.ok(!formatted.includes(input.imageData));
  assert.equal(preset.entries.find(entry => entry.id === 'scaleRule').text, 'CUSTOM:scaleRule');
});

test('关闭或清空工作台条目不会补回默认，旧预设缺失条目仍兼容默认值', () => {
  for (const empty of [false, true]) {
    const {state, preset} = fixture();
    const ids = ['scaleRule', 'restockSysHeader', 'skinWorkbench', 'restockPreUser', 'restockPreAssistant'];
    for (const entry of preset.entries.filter(entry => ids.includes(entry.id))) {
      if (empty) entry.text = '';
      else entry.enabled = false;
    }
    const request = buildMallRestockRequest(state.xeno, options), sys = system(request);
    assert.deepEqual(request.messages.map(message => message.role), ['system', 'user']);
    for (const id of ids) {assert.ok(!sys.includes('CUSTOM:' + id)); assert.ok(!sys.includes(XENO_PROMPT_DEFAULTS[id]));}
    assert.doesNotMatch(sys, /【本次比例尺】/);
  }
  const {state, preset} = fixture();
  preset.entries = preset.entries.filter(entry => !['scaleRule', 'skinWorkbench'].includes(entry.id));
  const sys = system(buildMallRestockRequest(state.xeno, options));
  assert.ok(sys.includes(XENO_PROMPT_DEFAULTS.scaleRule)); assert.ok(sys.includes(XENO_PROMPT_DEFAULTS.skinWorkbench));
});

test('每类实际进货请求与同一组装器完全一致，图片不会被偷偷丢弃，成功只上架一次', async () => {
  for (const [category, tag, workbench] of [
    ['skin_suit', 'skin_suit_design', 'skinWorkbench'], ['flesh_ring', 'flesh_ring_design', 'ringWorkbench'],
    ['apparel', 'apparel_design', 'apparelWorkbench'], ['consumable', 'apparel_design', 'apparelWorkbench']
  ]) {
    const {state, backend, host, requests} = fixture();
    const expectedReply = reply.replaceAll('skin_suit_design', tag);
    backend.generateText = async (ctx, request) => {requests.push(structuredClone(request)); return expectedReply;};
    const input = {...options, category, slot: category === 'apparel' ? 'accessories' : category, imageData: 'data:image/png;base64,AA=='};
    const expected = buildMallRestockRequest(state.xeno, input), count = state.xeno.items.length;
    const item = await host.mallRestock(input);
    assert.equal(requests.length, 1); assert.deepEqual(requests[0].prompt, expected.messages);
    assert.ok(system(expected).includes('CUSTOM:' + workbench));
    assert.equal(state.xeno.items.length, count + 1);
    assert.equal(item.owned, false); assert.equal(item.imageData, input.imageData);
  }
});

test('空回复、拒答、截断档案或接口错误均不切换模板、不静默重试、不创建商品', async () => {
  for (const result of ['', '抱歉，无法满足这个请求。请换一种设计。', '<skin_suit_design name="未完成">', '<skin_suit_design name="空档案">  </skin_suit_design>', '<apparel_design name="错误分类"></apparel_design>', Error('图片接口连接失败')]) {
    const {state, backend, host, requests} = fixture(), original = structuredClone(state.xeno);
    backend.generateText = async (ctx, request) => {
      requests.push(request);
      if (result instanceof Error) throw result;
      return result;
    };
    await assert.rejects(host.mallRestock({...options, imageData: 'data:image/png;base64,AA=='}), /未上架|图片接口连接失败/);
    assert.equal(requests.length, 1); assert.deepEqual(state.xeno, original);
    assert.ok(requests[0].prompt.find(message => message.role === 'system').content.includes('CUSTOM:scaleRule'));
    assert.equal(host.busy('restock'), false);
  }
});

test('姿势选择与工坊显示一致，旧数据多选时只用第一项，关闭或清空不会叠加其他姿势', () => {
  const {state, preset} = fixture();
  const poses = preset.entries.filter(entry => ['mallPosePrompt', 'mallPoseStand', 'mallPoseSolo'].includes(entry.id));
  poses.forEach(entry => {entry.enabled = true;});
  const original = structuredClone(state.xeno);
  assert.equal(xenoMallPosePromptText(state.xeno), 'CUSTOM:mallPosePrompt');
  assert.deepEqual(state.xeno, original);
  poses[0].enabled = false;
  assert.equal(xenoMallPosePromptText(state.xeno), 'CUSTOM:mallPoseStand');
  poses[1].text = '';
  assert.equal(xenoMallPosePromptText(state.xeno), '');
  poses.forEach(entry => {entry.enabled = false;});
  assert.equal(xenoMallPosePromptText(state.xeno), '');
});

test('异构预设发送预览使用指定草稿及单一分类，和实际请求共用组装器', () => {
  const {state, backend} = fixture(), draft = defaultXenoPreset();
  draft.id = 'draft'; draft.entries.find(entry => entry.id === 'scaleRule').text = 'DRAFT-SCALE';
  const before = structuredClone(state), b = Object.create(TTSBackend.prototype);
  b.cardState = backend.cardState;
  const preview = b.previewXenoPrompt(draft, {mallCategory: 'flesh_ring'});
  const expected = buildMallRestockRequest({...state.xeno, presets: [draft], activePreset: draft.id}, {
    category: 'flesh_ring', slot: 'flesh_ring', text: '（本次进货要求；商城「查看本次请求」会显示当前实际输入）'
  });
  const mallPart = preview.slice(preview.indexOf('━━ 商城进货示例'));
  assert.match(mallPart, /肉躯/); assert.ok(mallPart.endsWith(formatMallRestockRequest(expected)));
  assert.doesNotMatch(mallPart, /CUSTOM:scaleRule|<skin_suit_design_workbench>|<apparel_design_workbench>/);
  assert.deepEqual(state, before);
});

test('商城查看本次请求读取表单草稿但不保存或请求模型，点击进货发送同一内容', async () => {
  const {state, host, requests} = fixture(), listeners = new Map(), errors = [];
  let dialogContent = '', saved = 0;
  const inputs = {'#mall-restock-text': {value: options.text}, '#mall-pose-prompt-input': {value: 'draft standing pose'}};
  const doc = {activeElement: null, addEventListener() {}, createElement: () => root};
  const root = {dataset: {}, ownerDocument: doc, scrollTop: 0,
    contains: element => !!element, querySelectorAll: () => [], querySelector: selector => inputs[selector] || null,
    addEventListener(type, handler) {if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(handler);}};
  const api = {getState: () => state, subscribe: () => () => {}, mallRestock: host.mallRestock,
    saveXenoPreset(preset) {saved++; state.xeno.presets = [preset];}};
  const ctx = {api, doc, win: {AbortController}, dialog(title, content) {dialogContent = content;},
    notify(message, opts) {if (opts?.error) errors.push(message);}};
  const view = mallApp(ctx);
  function click(action) {
    const target = {dataset: {action}, matches: () => false,
      closest: selector => selector === '[data-action]' ? target : null};
    for (const fn of listeners.get('click')) fn({target, preventDefault() {}});
  }
  click('toggle-restock');
  assert.match(root.innerHTML, /data-change="restock-fanwork"/);
  for (const [change, extra] of [['restock-fanwork', {checked: true}], ['restock-cosplay', {value: 'hatsune_miku'}]]) {
    const target = {dataset: {change}, ...extra,
      closest: selector => selector === '[data-change]' ? target : null};
    for (const fn of listeners.get('change')) fn({target});
  }
  const before = structuredClone(state);
  click('preview-restock');
  assert.equal(requests.length, 0); assert.equal(saved, 0); assert.deepEqual(state, before);
  assert.match(dialogContent, /draft standing pose|CUSTOM:scaleRule/);
  assert.ok(dialogContent.includes('draft standing pose')); assert.ok(dialogContent.includes(options.text));
  assert.ok(dialogContent.includes('hatsune_miku'));
  click('run-restock');
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(errors, []); assert.equal(requests.length, 1); assert.equal(saved, 1);
  assert.ok(requests[0].prompt.find(message => message.role === 'system').content.includes('draft standing pose'));
  assert.equal(requests[0].prompt.at(-1).content.includes(options.text), true);
  const created = state.xeno.items.find(item => item.source === 'restock');
  assert.equal(created.fanwork, true); assert.match(created.drawPrompt, /hatsune miku \(cosplay\)/);
  view.dispose();
});

test('商城 AI 进货自动分离角色生图提示词与肉棒生图提示词：角色提示词不带 futanari，肉棒提示词固定带 futanari', async () => {
  const reply = `<flesh_ring_design name="【绯月修女·活体肉躯】">
[身体类型]：扶她
[下体处理]：replace
[下体类型]：dual
[静息环体外观]：绯红温热肉环。
[前方延展·器官重构]：向前方重构出粗壮青筋扶她巨根与饱满玉囊。
[后方延展·躯体重构]：向后方蔓延包裹全身，化作银发红瞳的丰满修女。
[角色生图提示词 (Character Prompt)]：(1girl, solo, futanari, silver hair, red eyes, nun habit, huge breasts)
[肉棒生图提示词 (Penis Prompt)]：(huge penis, thick shaft, veins, glans, testicles, dripping precum)
</flesh_ring_design>`;
  const {host} = fixture(reply);
  const created = await host.mallRestock({category: 'flesh_ring', slot: 'flesh_ring', text: '绯月修女肉躯', gender: '扶她'});
  assert.equal(created.drawPrompt, '1girl, solo, silver hair, red eyes, nun habit, huge breasts');
  assert.doesNotMatch(created.drawPrompt, /\bfutanari\b/i);
  assert.equal(created.organDrawPrompt, 'futanari, huge penis, thick shaft, veins, glans, testicles, dripping precum');
});

const clothingReply = (name = '银霜外套', slot = 'outerwear', price = 420) => `<apparel_design name="${name}" type="纯衣物">
价格：${price}
[服饰槽位]：${slot}
[款式与定位]：短款外套
[材质与色彩]：蓝色棉布
[剪裁与暴露结构]：立领长袖
[穿戴互动与机关]：前排扣合
[生图提示词]：blue coat, cotton, silver buttons
</apparel_design>`;

test('皮躯默认请求配套衣物；明确取消、其他分类与自定义预设保持正确', () => {
  const {state, preset} = fixture(), before = structuredClone(preset);
  const request = buildMallRestockRequest(state.xeno, {...options, imageData: 'data:image/png;base64,AA=='});
  assert.equal(request.includeApparel, true);
  assert.match(system(request), /默认附带.*参考图/);
  assert.match(system(request), /独立 apparel_design/);
  assert.match(system(request), /身体提示词只保留身体特征/);
  for (const text of ['不附带衣物', '不要衣服', '只要皮躯', '只生成皮躯']) {
    const request = buildMallRestockRequest(state.xeno, {...options, text});
    assert.equal(request.includeApparel, false);
    assert.match(system(request), /本次不附带衣物/);
  }
  for (const category of ['flesh_ring', 'apparel', 'consumable']) {
    const request = buildMallRestockRequest(state.xeno, {...options, category});
    assert.equal(request.includeApparel, false);
    assert.doesNotMatch(system(request), /【皮躯配套衣物】/);
  }
  assert.deepEqual(preset, before);
});

test('皮躯和两件衣物分块解析、一次上架；并发点击共用请求，主件返回形状保持不变', async () => {
  const response = reply + '\n价格：1750\n' + clothingReply() + '\n' + clothingReply('银霜内搭', 'underwear', 180);
  const {state, backend, host, requests} = fixture(response), count = state.xeno.items.length;
  let saves = 0;
  const save = backend.saveXeno;
  backend.saveXeno = update => {saves++; return save(update);};
  const input = {...options, imageData: 'data:image/png;base64,AA=='};
  const [item, again] = await Promise.all([host.mallRestock(input), host.mallRestock(input)]);
  assert.strictEqual(item, again);
  assert.equal(requests.length, 1); assert.equal(saves, 1);
  assert.equal(state.xeno.items.length, count + 3);
  assert.equal(item.category, 'skin_suit'); assert.equal(item.price, 1750);
  assert.equal(item.drawPrompt, 'silver hair, standing');
  assert.doesNotMatch(item.physiology + item.appearance + item.rawDesign, /蓝色棉布|blue coat/);
  const clothes = state.xeno.items.slice(1, 3);
  assert.deepEqual(clothes.map(i => i.slot), ['outerwear', 'underwear']);
  assert.deepEqual(clothes.map(i => i.price), [420, 180]);
  assert.equal(new Set(state.xeno.items.slice(0, 3).map(i => i.id)).size, 3);
  for (const clothing of clothes) {
    assert.equal(clothing.category, 'apparel'); assert.equal(clothing.owned, false);
    assert.equal(clothing.fanwork, false); assert.equal(clothing.imageData, '');
    assert.equal(clothing.drawPrompt, 'blue coat, cotton, silver buttons');
    assert.doesNotMatch(clothing.drawPrompt, /silver hair/);
  }
  assert.ok(requests[0].responseLength > 1800);
});

test('取消附带时忽略模型额外衣物；无衣物回复与原肉躯单件路径仍可正常进货', async () => {
  for (const text of ['不附带衣物', '不要衣服', '只要皮躯']) {
    const {host, state, requests} = fixture(reply + '\n' + clothingReply()), count = state.xeno.items.length;
    const item = await host.mallRestock({...options, text});
    assert.equal(state.xeno.items.length, count + 1);
    assert.equal(item.category, 'skin_suit'); assert.doesNotMatch(item.rawDesign, /apparel_design/);
    assert.equal(requests[0].responseLength, 1800);
  }
  const {host, state} = fixture(), count = state.xeno.items.length;
  await host.mallRestock(options);
  assert.equal(state.xeno.items.length, count + 1);
  const ring = fixture(reply.replaceAll('skin_suit_design', 'flesh_ring_design') + '\n' + clothingReply());
  const ringCount = ring.state.xeno.items.length;
  await ring.host.mallRestock({...options, category: 'flesh_ring'});
  assert.equal(ring.state.xeno.items.length, ringCount + 1);
});

test('皮躯配套衣物截断、空块、无名称/槽位、同名重复或嵌套时整批不写入', async () => {
  const failures = [
    reply + clothingReply() + '<apparel_design name="未完成">',
    reply + '<apparel_design name="空衣物"> </apparel_design>',
    reply + clothingReply().replace('name="银霜外套"', ''),
    reply + clothingReply('布件', 'invalid'),
    reply + clothingReply() + clothingReply(),
    reply.replace('</skin_suit_design>', clothingReply() + '</skin_suit_design>'),
    reply + reply,
  ];
  for (const response of failures) {
    const {host, state, requests} = fixture(response), before = structuredClone(state.xeno);
    await assert.rejects(host.mallRestock(options), /未上架/);
    assert.deepEqual(state.xeno, before);
    assert.equal(requests.length, 1); assert.equal(host.busy('restock'), false);
  }
});

test('配套衣物与皮躯超过200件容量时整批拒绝，不截掉已有商品；恰好填满可保存', async () => {
  for (const [existing, succeeds] of [[199, false], [198, true]]) {
    const {host, state} = fixture(reply + clothingReply());
    state.xeno.items = Array.from({length: existing}, (_, i) => ({id: 'old-' + i, name: '已有' + i, category: 'apparel', source: 'restock', slot: 'outerwear'}));
    const before = structuredClone(state.xeno);
    if (!succeeds) {
      await assert.rejects(host.mallRestock(options), /200/);
      assert.deepEqual(state.xeno, before);
    } else {
      await host.mallRestock(options);
      assert.equal(state.xeno.items.length, 200);
      assert.deepEqual(state.xeno.items.slice(2).map(i => i.id), before.items.map(i => i.id));
    }
  }
});

test('角色读取只返回可解析的独立衣物草稿，排除已收录款和失效聊天', async () => {
  const state = freshState(), xeno = state.xeno, calls = [];
  const entity = xeno.protagonist; entity.name = '遥'; entity.outfit.outerwear = '墨绿披肩';
  const pack = name => `<apparel_design name="${name}">\n[服饰槽位]：outerwear\n[款式与定位]：披肩\n[生图提示词]：green cape\n价格：0\n</apparel_design>`;
  const old = xeno.items.find(i => i.listed || i.owned);
  let output = [pack(old.shortName || old.name), pack('墨绿披肩')].join('\n');
  const backend = {activeChatKey:'a', xenoChatEpoch:2,
    threads: async () => [{id:'right', type:'dm', members:['遥']}, {id:'other', type:'dm', members:['其他人']}],
    chats:{get:async id => {assert.equal(id, 'right'); return {storyChatKey:'a', messages:[{from:'遥', kind:'text', text:'我还戴了一枚胸针。'}]};}},
    generateText: async (_, req) => {calls.push(req); return output;}};
  const host = createXenoHost({backend, settings: () => state, context: () => ({name1:'玩家', chat:[{name:'旁白', mes:'旧'.repeat(4000) + '遥刚披上墨绿披肩。'}]})});
  const saved = structuredClone(xeno);
  const drafts = await host.readWornClothes(entity.id);
  assert.deepEqual(drafts, [{name:'墨绿披肩', shortName:'墨绿披肩', category:'apparel', slot:'outerwear', text:pack('墨绿披肩')}]);
  const review = await host.readWornClothes(entity.id,{review:true,visible:()=> '遥刚披上墨绿披肩。'});
  assert.ok(review[0].known);
  assert.equal(review[1].evidence,'正文 #0 · 遥刚披上墨绿披肩。');
  const hidden = await host.readWornClothes(entity.id,{review:true,visible:()=> '已过滤'});
  assert.equal(hidden[1].evidence,'');
  assert.doesNotMatch(JSON.stringify(JSON.parse(calls.at(-1).prompt[1].content).story),/披肩/);
  for (const visible of [undefined,()=>null,()=>'']) {
    const result = await host.readWornClothes(entity.id,{review:true,visible});
    assert.equal(result[1].evidence,visible?.() ?? null);
    assert.deepEqual(JSON.parse(calls.at(-1).prompt[1].content).story,[]);
  }
  const denied = await host.readWornClothes(entity.id,{review:true,visible:()=> '遥没有穿墨绿披肩。'});
  assert.equal(denied[1].evidence,'');
  const data = JSON.parse(calls[0].prompt[1].content);
  assert.equal(data.role, '遥'); assert.match(data.story.join(''), /刚披上/);
  assert.equal(data.outfit.outerwear, '墨绿披肩'); assert.match(data.phone[0].text, /胸针/);
  const design = (category, name, fields) => `<${category}_design name="${name}">\n${fields}\n[生图提示词]：blue ribbon\n</${category}_design>`;
  const skin = design('skin_suit', '月影皮躯', '[身体类型]：女');
  const ring = design('flesh_ring', '碧环', '[特殊能力]：夜视');
  const tool = design('consumable', '迷雾瓶', '[道具效果]：cognition');
  output = [skin, pack('墨绿披肩'), ring, tool].join('\n');
  const mixed = await host.readWornClothes(entity.id);
  assert.deepEqual(mixed.map(draft => [draft.category, draft.slot]), [
    ['skin_suit','skin_suit'], ['apparel','outerwear'], ['flesh_ring','flesh_ring'], ['consumable','consumable']
  ]);
  for (const tag of ['skin_suit_design','flesh_ring_design','consumable_design','apparel_design']) assert.ok(calls[0].prompt[0].content.includes(tag));
  output = skin + tool.replace('</consumable_design>', '');
  await assert.rejects(host.readWornClothes(entity.id), /完整/);
  output = 'NONE'; assert.deepEqual(await host.readWornClothes(entity.id), []);
  output = pack('损坏的草稿').replace('green cape', '绿色的披肩');
  await assert.rejects(host.readWornClothes(entity.id), /绘图标签/);
  backend.generateText = async () => {backend.xenoChatEpoch++; return pack('迟到');};
  await assert.rejects(host.readWornClothes(entity.id), /重新读取/);
  assert.deepEqual(xeno, saved);
});
