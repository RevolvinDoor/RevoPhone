import test from 'node:test';
import assert from 'node:assert/strict';
import {editCharacterStatus, normalizeStatusLocks, statusLockText} from '../core/character-status.js';
import {normalizeXeno, effectiveEntityView, applyXenoUpdateFromText, xenoPromptPlan, extractXenoSession, mergeXenoSession,
  xenoEquipItem, xenoUnequipSlot, xenoUpdateMountOption, defaultXenoPreset, extractCardProtagonistProfile,
  buildEntityPortraitPrompt, syncXenoWithRoutes} from '../core/xeno.js';
import {createPictureHost} from '../host-pictures.js';
import {pictureInputs, storyPictureInputs, parsePictures} from '../core/draw.js';
import {MemoryStore} from './helpers.mjs';
import {freshState} from '../core/state.js';
import {TTSBackend} from '../core/backend.js';
import {statusHistory} from '../core/status-history.js';
import {characterStatusApp} from '../ui/character-status.js';
import {APPS, HOME} from '../ui/apps.js';

const base = () => normalizeXeno({cardKey: 'card:a', protagonist: {name: '旅人', gender: '男', appearance: '黑发', bodyBuild: '高挑', outfit: {outerwear: '蓝色外套'}}});
function lock(xeno, field) {editCharacterStatus(xeno.protagonist, {field, locked: true}, effectiveEntityView(xeno, xeno.protagonist));}
const reply = '<xeno_update>旅人|旅客|男|银发|匀称|正常|红色外套|棉质内衣</xeno_update>';

test('锁定外观和衣物后，剧情同步只改变未锁字段，解锁后可再次更新', () => {
  const xeno = base(); lock(xeno, 'appearance'); lock(xeno, 'outerwear');
  const next = applyXenoUpdateFromText(xeno, reply);
  assert.equal(next.protagonist.appearance, '黑发');
  assert.equal(next.protagonist.outfit.outerwear, '蓝色外套');
  assert.equal(next.protagonist.bodyBuild, '匀称');
  assert.equal(xeno.protagonist.bodyBuild, '高挑');
  assert.throws(() => editCharacterStatus(next.protagonist, {field: 'appearance', value: '白发'}, {}), /解锁/);
  editCharacterStatus(next.protagonist, {field: 'appearance', locked: false}, {});
  assert.equal(applyXenoUpdateFromText(next, reply).protagonist.appearance, '银发');
});

test('锁定值随聊天存档恢复，新聊天不继承锁；空记录可锁定且无效字段不保存', () => {
  const xeno = base(); lock(xeno, 'appearance'); lock(xeno, 'accessories');
  assert.deepEqual(normalizeStatusLocks({unknown: {value: 'x'}, appearance: false}), {});
  const saved = JSON.parse(JSON.stringify(extractXenoSession(xeno)));
  assert.equal(mergeXenoSession(xeno, saved, 'card:a').protagonist.statusLocks.appearance.value, '黑发');
  assert.deepEqual(mergeXenoSession(xeno, null, 'card:a').protagonist.statusLocks, {});
  xeno.protagonist.outfit.accessories = '帽子';
  assert.equal(normalizeXeno(xeno).protagonist.outfit.accessories, '');
});

test('正文锁定清单包含角色与固定值，异构开关关闭后仍保持约束；旧预设增加说明而不改自定义文本', () => {
  const xeno = base(); lock(xeno, 'appearance');
  for (const enabled of [true, false]) {
    const block = xenoPromptPlan({...xeno, enabled}).find(block => block.key === 'sttts.entry.character-status-locks');
    assert.match(block.text, /旅人/); assert.match(block.text, /黑发/); assert.equal(block.role, 0);
  }
  assert.equal(statusLockText(base()), '');
  const preset = defaultXenoPreset();
  preset.entries = preset.entries.filter(entry => entry.id !== 'statusLockGuidance');
  preset.entries.find(entry => entry.id === 'autoSync').text = '自定义同步';
  const migrated = normalizeXeno({...xeno, presets: [preset], activePreset: preset.id}).presets[0];
  assert.equal(migrated.entries.find(entry => entry.id === 'autoSync').text, '自定义同步');
  assert.ok(migrated.entries.some(entry => entry.id === 'statusLockGuidance'));
});

test('衣柜与剧情穿脱拒绝改动已锁衣物，保留绑定和穿着姿态', () => {
  let xeno = base();
  xeno.items = [{id: 'coat', name: '旅行外套', category: 'apparel', slot: 'outerwear', summary: '蓝色', owned: true}];
  xeno = xenoEquipItem(xeno, {itemId: 'coat'}); lock(xeno, 'outerwear');
  assert.throws(() => xenoUnequipSlot(xeno, {slot: 'outerwear'}), /锁定/);
  assert.throws(() => xenoUpdateMountOption(xeno, {patch: {coatPose: 'open'}}), /锁定/);
  const result = applyXenoUpdateFromText(xeno, reply+'旅人脱下了旅行外套。<xeno_action>[{"action":"unequip","target":"主角","slot":"outerwear"}]</xeno_action>');
  assert.equal(result.protagonist.outfit.outerwearItemId, 'coat');
  const next = normalizeXeno(xeno); next.protagonist.outfit.outerwearItemId = '';
  assert.equal(normalizeXeno(next).protagonist.outfit.outerwearItemId, 'coat');
});

test('有效外观服从锁定值，手动保存拒绝旧聊天上下文', () => {
  const b = Object.create(TTSBackend.prototype);
  Object.assign(b, {settings: {...freshState(), xeno: base()}, activeChatKey: 'chat:a',
    saveXeno(update) {const next = structuredClone(this.settings); next.xeno = normalizeXeno(update(next.xeno, next, 'card:a')); this.settings = next; return next.xeno;}});
  b.xenoAct('editCharacterStatus', {field: 'appearance', locked: true, chatKey: 'chat:a'});
  assert.throws(() => b.xenoAct('editCharacterStatus', {field: 'appearance', locked: false, chatKey: 'chat:b'}), /切换/);
  b.settings.xeno.protagonist.appearance = '银发';
  assert.equal(effectiveEntityView(b.settings.xeno, b.settings.xeno.protagonist).appearance, '黑发');
});

test('楼层切换与删除回退恢复锁定快照，不保留后续解锁', () => {
  const b = Object.create(TTSBackend.prototype);
  Object.assign(b, {settings: {...freshState(), xeno: base()}, space: {key: 'card:a', members: []},
    activeChatKey: 'chat:a', xenoFloors: new Map(), routesHere: () => [], notify() {},
    cardState() {return structuredClone(this.settings);},
    saveXeno(update) {const next = structuredClone(this.settings); next.xeno = normalizeXeno(update(next.xeno, next, 'card:a')); this.settings = next; return next.xeno;},
    persistActiveChatXeno: async () => {}});
  lock(b.settings.xeno, 'appearance');
  b.applyXenoFloorReply(2, 0, reply);
  assert.equal(b.settings.xeno.protagonist.appearance, '黑发');
  b.xenoAct('editCharacterStatus', {field: 'appearance', locked: false});
  b.applyXenoFloorReply(3, 0, reply);
  assert.equal(b.settings.xeno.protagonist.appearance, '银发');
  b.rollbackXenoOnDelete(2);
  assert.equal(b.settings.xeno.protagonist.statusLocks.appearance.value, '黑发');
});

test('状态入口渲染转义文字，来源默认折叠，勾选调用共享状态且关闭页面取消订阅', () => {
  const state = {xeno: base()}, listeners = new Map(), calls = [];
  state.xeno.protagonist.appearance = '<img src=x onerror=bad>';
  let unsubscribed = false;
  const doc = {activeElement: null, addEventListener() {}, createElement: () => root};
  const root = {dataset: {}, ownerDocument: doc, scrollTop: 0, contains: element => !!element,
    querySelectorAll: () => [], querySelector: () => null,
    addEventListener(type, fn) {if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn);}};
  const api = {getState: () => state, subscribe: () => () => {unsubscribed = true;}, xenoAct: (...args) => calls.push(args)};
  const view = characterStatusApp({api, doc, win: {AbortController}, notify() {}});
  assert.ok(APPS['character-status']); assert.ok(HOME.pages.flat().includes('character-status'));
  assert.match(root.innerHTML, /&lt;img src=x onerror=bad&gt;/);
  assert.doesNotMatch(root.innerHTML, /<details[^>]*\bopen\b/);
  const el = {dataset: {lock: 'appearance'}, checked: true, closest: selector => selector === '[data-lock]' ? el : null};
  for (const fn of listeners.get('change')) fn({target: el});
  assert.deepEqual(calls, [['editCharacterStatus', {targetKey: '__protagonist__', field: 'appearance', locked: true}]]);
  view.dispose(); assert.equal(unsubscribed, true);
});

function roleFixture() {
  const b = new TTSBackend({settings:freshState(),library:{listPhotos:async()=>[]}});
  b.apps = new MemoryStore();
  b.chats.exportThreads = b.chats.list = b.moments.list = async()=>[];
  b.setSpace({key:'card:a',name:'世界',members:[]},{syncRoles:false});
  b.activeChatKey = 'card:a|A';
  b.xenoChatEpoch = 1;
  const api = b.api();
  const hero = api.saveRoute({name:'林遥',roleType:'protagonist',engine:'fish',voice:'',persona:'性格爽快，说话简短。',appearance:'black hair, green eyes'});
  const guest = api.saveRoute({name:'陆晴',aliases:['小晴'],roleType:'normal',engine:'fish',voice:'',persona:'喜欢下棋。',appearance:'red hair, blue eyes'});
  return {api, b, hero, guest, read:()=>api.getState(), act:(a,p)=>api.xenoAct(a,p)};
}

test('角色状态旧编辑不能解绑同描述的新装备，其他栏换装不影响正常手写', async () => {
  const {b, api, act, read, guest} = roleFixture();
  b.settings.xeno.items.push(...['first','second'].map(id => ({
    id, name:'旅行外套', category:'apparel', slot:'outerwear', summary:'蓝色', owned:true
  })), {id:'hat', name:'帽子', category:'apparel', slot:'accessories', owned:true});
  const outfit = () => read().xeno.targets[0].outfit;
  const equip = itemId => act('equipItem', {targetKey:guest.name, itemId});
  equip('first');
  const clicks = [], notices = [], doc = {createElement:()=>root, addEventListener(){}};
  const root = {dataset:{}, ownerDocument:doc, contains:Boolean, querySelectorAll:()=>[], querySelector:()=>null,
    addEventListener(type,fn) {if (type === 'click') clicks.push(fn);}};
  let save;
  const view = characterStatusApp({api, doc, win:{AbortController}, notify:msg=>notices.push(msg),
    dialog() {
      return {close() {}, body:{querySelector:()=>({value:'手写描述'}),
        addEventListener(type,fn) {save = () => fn({target:{closest:s=>s==='[data-save]'}});}}};
    }});
  view.edit(read().xeno.targets[0].id);
  function open() {
    const el = {dataset:{edit:'outerwear'}, matches:()=>false, closest:s=>s==='[data-edit]' ? el : null};
    for (const fn of clicks) fn({target:el, preventDefault(){}});
  }
  open();
  const first = outfit();
  equip('second');
  const second = outfit();
  assert.equal(first.outerwear, second.outerwear);
  assert.equal(second.outerwearItemId, 'second');
  await save();
  assert.match(notices.pop(), /衣物已变化/);
  assert.deepEqual(outfit(), second);
  open();
  equip('hat');
  await save();
  assert.deepEqual([outfit().outerwear, outfit().outerwearItemId, outfit().accessoriesItemId], ['手写描述', '', 'hat']);
  view.dispose();
});

test('音色档案和当前状态独立，清空后不会被角色卡缓存、长资料或 Tag 回填',()=>{
  const {api,hero,guest,act,read} = roleFixture();
  const profile = extractCardProtagonistProfile({},read().routes,'card:a');
  assert.equal(profile.appearance,'');
  assert.equal(profile.identity,'');
  for (const role of [hero,guest]) {
    const person = ()=>role===hero ? read().xeno.protagonist : read().xeno.targets[0];
    const targetKey = role===hero ? '__protagonist__' : role.name;
    assert.equal(person().appearance,'');
    assert.equal(person().identity,'');
    act('applyBodyMod',{targetKey,patch:{identity:'旅客',appearance:'银发',bodyBuild:'高挑'}});
    act('editCharacterStatus',{targetKey,field:'appearance',value:'金发'});
    const after = read().routes.find(r=>r.id===role.id);
    assert.equal(after.persona,role.persona);
    assert.equal(after.appearance,role.appearance);
    api.saveRoute({...role,voice:'new-voice'});
    assert.equal(person().appearance,'金发');
    assert.equal(person().identity,'旅客');
    act('editCharacterStatus',{targetKey,field:'appearance',value:''});
    act('applyBodyMod',{targetKey,patch:{bodyBuild:'',identity:''}});
    assert.deepEqual([person().appearance,person().identity,person().bodyBuild],['','','']);
  }
  const legacy = syncXenoWithRoutes({protagonist:{name:'林遥',appearance:'原记录'}}, [hero,guest], 'card:a');
  assert.equal(legacy.protagonist.appearance,'原记录');
  assert.equal(legacy.targets[0].id,syncXenoWithRoutes({},[hero,guest],'card:a').targets[0].id);
});

test('状态和终端同步附身外貌，遵守两侧锁定，脱离还原空白的原身与固定词',()=>{
  const {hero,guest,act,read} = roleFixture();
  const portrait = ()=>{const {xeno,routes}=read();return buildEntityPortraitPrompt(xeno,xeno.protagonist,routes).prompt;};
  const picture = ()=>{
    const mes = '<img>\n场景：1girl\n角色：林遥｜smile\n</img>';
    return storyPictureInputs(read(),[{mes}],0,parsePictures(mes)[0]).characters[0].prompt;
  };
  for (const prompt of [picture(),portrait()]) assert.match(prompt,/black hair/);
  act('startPossession',{targetName:guest.name});
  for (const prompt of [picture(),portrait()]) {
    assert.match(prompt,/red hair/);
    assert.doesNotMatch(prompt,/black hair/);
  }
  act('editCharacterStatus',{field:'appearance',value:'短发'});
  assert.equal(read().xeno.targets[0].appearance,'短发');
  act('applyBodyMod',{targetKey:guest.name,patch:{bodyBuild:'高挑'}});
  assert.equal(read().xeno.protagonist.bodyBuild,'高挑');
  act('editCharacterStatus',{field:'appearance',targetKey:guest.name,locked:true});
  assert.throws(()=>act('applyBodyMod',{patch:{appearance:'长发'}}),/解锁/);
  assert.throws(()=>act('editCharacterStatus',{field:'appearance',value:'长发'}),/解锁/);
  const next = applyXenoUpdateFromText(read().xeno,'<xeno_update>小晴|医生|女|金发|纤细|健康</xeno_update>',{routes:read().routes});
  assert.equal(next.targets.length,1);
  assert.equal(next.targets[0].identity,'医生');
  assert.equal(next.protagonist.bodyBuild,'纤细');
  assert.equal(next.protagonist.appearance,'短发');
  act('releasePossession',{});
  assert.equal(read().xeno.protagonist.appearance,'');
  assert.equal(read().xeno.targets[0].appearance,'短发');
  assert.equal(read().routes.find(r=>r.id===hero.id).appearance,hero.appearance);
});

test('目标选择、两处改名和同名保护都保留角色绑定，切换聊天后拒绝旧编辑',()=>{
  const {api,guest,act,read} = roleFixture();
  const id=read().xeno.targets[0].id;
  api.saveRoute({name:'林双',roleType:'normal',engine:'fish',voice:''});
  const select=name=>act('selectTarget',{name,chatKey:'card:a|A'});
  select('林双'); select('__protagonist__');
  assert.equal(read().xeno.cogModTarget,'__protagonist__');
  select(guest.name);
  act('selectWardrobeTarget',{key:guest.name});
  assert.equal(api.operationCount(),0);
  act('applyBodyMod',{targetKey:guest.name,patch:{name:'陈晴',appearance:'黑色短发'}});
  const saved = read().routes.find(r=>r.id===guest.id);
  assert.equal(saved.name,'陈晴');
  api.saveRoute({...saved,name:'何晴'});
  const {xeno,routes} = read();
  for (const key of ['selectedTarget','wardrobeTarget','bodyModTarget','cogModTarget']) assert.equal(xeno[key],'何晴');
  assert.deepEqual(xeno.targets.map(t=>t.name),['何晴','林双']);
  assert.equal(xeno.targets[0].id,id);
  assert.equal(xeno.targets[0].appearance,'黑色短发');
  assert.equal(routes.find(r=>r.id===guest.id).appearance,guest.appearance);
  assert.throws(()=>act('applyBodyMod',{targetKey:'何晴',patch:{name:'林双'}}),/同名/);
  assert.throws(()=>act('applyBodyMod',{targetKey:guest.name,patch:{appearance:'旧角色'}}),/不存在/);
  assert.throws(()=>act('applyBodyMod',{chatKey:'card:a|B',patch:{appearance:'旧聊天'}}),/聊天已切换/);
  assert.equal(read().xeno.protagonist.appearance,'');
});

test('自动配图登记新外貌时不向同名片段、括号注释不同的角色写入',async()=>{
  const state=freshState(), saved=[];
  Object.assign(state.draw,{enabled:true,auto:false,mode:'inline'});
  state.routes=[
    {id:'short',name:'艾琳',appearance:''},
    {id:'older',name:'陆晴（姐姐）',appearance:''},
    {id:'younger',name:'陆晴（妹妹）',appearance:'',voice:'voice-b'},
    {id:'alias',name:'林遥',aliases:['艾琳（同桌）'],appearance:''}
  ];
  const chat=[{mes:['<img>','场景：2girls','角色：艾琳｜standing','角色：艾琳·诺瓦｜sitting',
    '新外貌：艾琳·诺瓦｜green eyes','</img>',
    '<img>','场景：2girls','角色：陆晴（妹妹）｜wave','角色：艾琳（同桌）｜smile',
    '新外貌：陆晴（妹妹）｜silver hair','新外貌：艾琳（同桌）｜blue eyes','</img>'].join('\n')}];
  const host=createPictureHost({context:()=>({chat}),settings:()=>state,notice(){},
    backend:{saveRoute:row=>saved.push(row)}});
  await host.autoPictures(0);
  assert.deepEqual(saved.map(r=>[r.id,r.name,r.appearance]),[
    [undefined,'艾琳·诺瓦','green eyes'],['younger','陆晴（妹妹）','silver hair'],['alias','林遥','blue eyes']
  ]);
  assert.equal(saved[1].voice,'voice-b');
});

test('正文新外貌优先保留同名角色已有固定词，重名别名不猜归属',()=>{
  const routes=[{name:'秋月',aliases:['小月','月儿']},{name:'小月',appearance:'red hair',aliases:['月儿']}];
  const saved=[];
  const host=createPictureHost({settings:()=>({routes}),notice(){},backend:{saveRoute:r=>saved.push(r)}});
  host.registerAppearances({mes:'<img>\n场景：garden\n新外貌：小月｜brown eyes\n新外貌：月儿｜green eyes\n</img>'});
  assert.deepEqual(saved,[]);
});

test('正文新外貌只登记空白英文标签，按别名归一且不改当前状态',()=>{
  const {b,api,guest,read,act} = roleFixture();
  const host = createPictureHost({settings:read,backend:b,notice(){}});
  const register = text=>host.registerAppearances({mes:'<img>\n场景：1girl\n角色：小晴｜smile\n新外貌：小晴｜'+text+'\n</img>'});
  act('editCharacterStatus',{targetKey:guest.name,field:'appearance',value:'银发'});
  assert.deepEqual(register('brown eyes'),[]);
  api.saveRoute({...guest,appearance:''});
  assert.deepEqual(register('中文剧情外貌'),[]);
  assert.equal(register('silver hair, green eyes').length,1);
  assert.equal(read().routes.length,2);
  assert.equal(read().routes.find(r=>r.id===guest.id).appearance,'silver hair, green eyes');
  assert.equal(read().xeno.targets[0].appearance,'银发');
});

test('正文配图遇到旧中文固定词，只借用本块同名英文新外貌，不写回角色或当前状态',async()=>{
  const {api,guest,hero,read,act}=roleFixture();
  const legacy='银色长发，绿色眼睛', weighted='1.2::black hair::, {green eyes}';
  api.saveRoute({...guest,appearance:legacy,storyAppearance:true});
  api.saveRoute({...hero,appearance:weighted});
  act('editCharacterStatus',{targetKey:guest.name,field:'appearance',value:'短发'});
  api.saveDraw({enabled:true,auto:true,mode:'inline'});
  const mes=['<img>','场景：2girls, garden','角色：陆晴｜smile','角色：林遥｜sitting',
    '新外貌：林遥｜brown eyes',
    '新外貌：陆晴｜long silver hair, 1.1::green eyes::','外貌变化：陆晴｜发长｜short hair','</img>'].join('\n');
  const chat=[{mes}], inputs=[], writes=[];
  const host=createPictureHost({context:()=>({chat}),settings:read,notice(){},scheduleRender(){},backend:{
    saveRoute:row=>writes.push(row),drawReady:()=>true,naiSubscription:async()=>{},drawQuote:()=>({free:true}),
    generateImage:async input=>{inputs.push(input);throw Object.assign(Error('离线检查'),{cancelled:true});}
  }});
  await host.autoPictures(0);
  assert.equal(inputs.length,1);
  const [guestInput,heroInput]=inputs[0].characters;
  assert.equal(guestInput.prompt,'silver hair, 1.1::green eyes::, short hair, smile');
  assert.equal(heroInput.prompt,weighted+', sitting');
  assert.deepEqual(writes,[]);
  assert.equal(read().routes.find(r=>r.id===guest.id).appearance,legacy);
  assert.equal(read().xeno.targets[0].appearance,'短发');
  assert.match(pictureInputs(read(),parsePictures(mes)[0]).characters[0].prompt,/银色长发/);
});

test('旧中文固定词不从近似人名、其他出图块、正文或无效新外貌推断',()=>{
  const {api,guest,read}=roleFixture();
  api.saveRoute({...guest,appearance:'旧中文外貌'});
  const mes='陆晴的眼睛是 amber eyes。\n<img>\n场景：garden\n新外貌：陆晴｜black hair\n</img>\n'
    +'<img>\n场景：garden\n角色：陆晴｜wave\n新外貌：陆晴姐姐｜purple hair\n新外貌：陆晴｜she is smiling\n</img>';
  const input=storyPictureInputs(read(),[{mes}],0,parsePictures(mes)[1]);
  assert.equal(input.characters[0].prompt,'旧中文外貌, wave');
  const state=read();
  state.routes.unshift({name:'陆晴姐姐',appearance:'purple hair'});
  const pair='<img>\n场景：2girls\n角色：陆晴｜wave\n角色：陆晴姐姐｜smile\n新外貌：陆晴｜blue hair\n</img>';
  const {characters}=storyPictureInputs(state,[{mes:pair}],0,parsePictures(pair)[0]);
  assert.deepEqual(characters.map(c=>c.prompt),['blue hair, wave','purple hair, smile']);
});

test('剧情变化与装备核对只标明提及，排除其他角色、否认和歧义，区分未显示楼层', async () => {
  const before = normalizeXeno({protagonist:{name:'林遥',appearance:'黑发'},targets:[{name:'许晴',id:'other'}]});
  const xeno = structuredClone(before);
  xeno.protagonist.appearance = '银发';
  const floors = {1:{activeSwipe:'0',before,swipes:{0:xeno},texts:{0:'<xeno_update>林遥|旅人|女|银发</xeno_update>'}}};
  let visible, html;
  const clicks = [], doc = {createElement:()=>root,addEventListener(){}};
  const root = {dataset:{},ownerDocument:doc,contains:el=>!!el,querySelectorAll:()=>[],querySelector:()=>null,
    addEventListener(type,fn){if (type==='click') clicks.push(fn);}};
  const api = {getState:()=>({xeno}),subscribe(){},statusChatKey:()=> 'chat',
    statusHistory:id=>statusHistory(xeno,floors,id,()=>visible),
    readWornClothes:async()=>[{name:'披肩',evidence:'正文 #1 · 披肩落在椅上。'}]};
  const view = characterStatusApp({api,doc,win:{AbortController},notify:assert.fail,
    dialog(title,body){html=body;return {body:{addEventListener(){}}};}});
  function click(action) {
    html = '';
    const el = {dataset:{action},matches:()=>false,closest:s=>s==='[data-action]' ? el : null};
    for (const fn of clicks) fn({target:el,preventDefault(){}});
  }
  for (visible of ['', '林遥站在门外。', '林遥望向许晴。许晴一头银发。', '林遥并没有银发。',
    '林遥一头银发。她随即否认了。', '门外有人留着银发。海报上也写着银发。']) {
    click('history');
    assert.match(html,/当前可见内容中未找到/);
    assert.doesNotMatch(html,/提及 · |尚未显示|xeno_update/);
  }
  visible = null;
  click('history');
  assert.match(html,/楼层尚未显示/);
  assert.doesNotMatch(html,/提及 · |xeno_update/);
  for (visible of ['林遥一头银发。','海报上写着银发。']) {
    click('history');
    assert.ok(html.includes('提及 · '+visible));
  }
  click('read-clothes');
  await Promise.resolve();
  assert.match(html,/提及 · 正文 #1 · 披肩落在椅上。/);
  view.dispose();
});

test('穿戴已有单品确认期间核对装备、同栏、形态和聊天，其他栏变化不阻止穿戴', async () => {
  const {b,api,act,read,guest} = roleFixture();
  b.settings.xeno.items.push(...['chosen','other','third'].map(id => ({
    id, name:id==='chosen'?'旅行外套':'同款外套', category:'apparel', slot:'outerwear', summary:'蓝色', owned:true
  })), {id:'hat', name:'帽子', category:'apparel', slot:'accessories', owned:true});
  const equip = itemId => act('equipItem',{targetKey:guest.name,itemId});
  equip('other');
  const person = () => read().xeno.targets[0];
  const clicks = [], notices = [], doc = {createElement:()=>root,addEventListener(){}};
  const root = {dataset:{},ownerDocument:doc,contains:Boolean,querySelectorAll:()=>[],querySelector:()=>null,
    addEventListener(type,fn){if(type==='click') clicks.push(fn);}};
  let link, accept;
  const view = characterStatusApp({api:{...api,readWornClothes:async()=>[{name:'外套',category:'apparel',slot:'outerwear'}]},
    doc,win:{AbortController},notify:msg=>notices.push(msg),
    dialog(title,html){
      assert.match(html,/value="chosen"/);
      return {close(){},body:{querySelector:()=>({value:'chosen'}),addEventListener(type,fn){
        link=()=>fn({target:{closest:()=>({dataset:{link:'0'}})}});
      }}};
    },
    confirm(title,text){assert.match(text,/陆晴.*旅行外套/);return new Promise(resolve=>{accept=resolve;});}
  });
  view.edit(person().id);
  async function confirmDuring(change) {
    link=accept=null;
    const el={dataset:{action:'read-clothes'},matches:()=>false,closest:s=>s==='[data-action]'?el:null};
    for (const fn of clicks) fn({target:el,preventDefault(){}});
    await Promise.resolve();
    const pending=link();
    assert.ok(accept);
    change();
    const revision=b.revision;
    accept(true);
    await pending;
    return b.revision-revision;
  }
  for (const change of [
    ()=>equip('third'),
    ()=>{b.settings.xeno.items.find(item=>item.id==='chosen').summary='绿色';},
    ()=>{b.settings.xeno.targets[0].currentBody='另一形态';},
    ()=>{b.xenoChatEpoch+=2;},
    ()=>view.edit('__protagonist__')
  ]) {
    assert.equal(await confirmDuring(change),0);
    assert.equal(person().outfit.outerwearItemId,'third');
    assert.match(notices.pop(),/重新/);
  }
  view.edit(person().id);
  assert.equal(await confirmDuring(()=>equip('hat')),1);
  assert.deepEqual([person().outfit.outerwearItemId,person().outfit.accessoriesItemId],['chosen','hat']);
  view.dispose();
});

function statusEditor(field, hero=false) {
  const fixture=roleFixture(), {api,read}=fixture;
  const clicks = [], notices = [], doc = {createElement:()=>root,addEventListener(){}};
  const root = {dataset:{},ownerDocument:doc,contains:Boolean,querySelectorAll:()=>[],querySelector:()=>null,
    addEventListener(type,fn){if (type==='click') clicks.push(fn);}};
  let save, input, closed;
  const view = characterStatusApp({api,doc,win:{AbortController},notify:msg=>notices.push(msg),
    dialog(title,html) {
      closed=false;
      input={value:html.match(/<textarea[^>]*>(.*?)<\/textarea>/s)[1]};
      return {close(){closed=true;},body:{querySelector:()=>input,
        addEventListener(type,fn){save=()=>fn({target:{closest:s=>s==='[data-save]'}});}}};
    }});
  if (!hero) view.edit(read().xeno.targets[0].id);
  function open() {
    const el={dataset:{edit:field},matches:()=>false,closest:s=>s==='[data-edit]'?el:null};
    for (const fn of clicks) fn({target:el,preventDefault(){}});
  }
  return {...fixture,view,open,notices,save:()=>save(),get input(){return input;},get closed(){return closed;}};
}

test('外貌编辑保留旧草稿且不覆盖剧情同步，重新打开后可独立保存外貌', async () => {
  const editor=statusEditor('appearance');
  const {b,api,guest,act,read,view,open,save,notices}=editor;
  open();
  assert.equal(editor.input.value,'');
  editor.input.value='手写短发';
  api.saveXeno(xeno=>applyXenoUpdateFromText(xeno,'<xeno_update>陆晴|医生|女|金发|纤细|健康</xeno_update>',{routes:read().routes}));
  assert.equal(read().xeno.targets[0].appearance,'金发');
  const revision=b.revision;
  await save();
  assert.equal(read().xeno.targets[0].appearance,'金发');
  assert.equal(b.revision,revision);
  assert.deepEqual([editor.closed,editor.input.value],[false,'手写短发']);
  assert.match(notices.pop(),/外貌已变化/);
  open();
  assert.equal(editor.input.value,'金发');
  editor.input.value='手写短发';
  act('editCharacterStatus',{targetKey:guest.name,field:'bodyBuild',value:'高挑'});
  await save();
  const {xeno,routes}=read(), person=xeno.targets[0];
  assert.deepEqual([editor.closed,person.appearance,person.bodyBuild],[true,'手写短发','高挑']);
  const route=routes.find(r=>r.id===guest.id);
  assert.deepEqual([route.appearance,route.persona],[guest.appearance,guest.persona]);
  view.dispose();
});

test('体型编辑遇到剧情更新时保留草稿，独立外貌变化不妨碍重新编辑', async()=>{
  const editor=statusEditor('bodyBuild');
  const {api,guest,read,act,open,save,notices,view}=editor;
  open();
  editor.input.value='高挑';
  api.saveXeno(xeno=>applyXenoUpdateFromText(xeno,'<xeno_update>陆晴|医生|女|金发|纤细|健康</xeno_update>',{routes:read().routes}));
  assert.equal(read().xeno.targets[0].bodyBuild,'纤细');
  await save();
  assert.equal(read().xeno.targets[0].bodyBuild,'纤细');
  assert.deepEqual([editor.closed,editor.input.value],[false,'高挑']);
  assert.match(notices.pop(),/体型已变化/);
  open();
  assert.equal(editor.input.value,'纤细');
  editor.input.value='高挑';
  act('editCharacterStatus',{targetKey:guest.name,field:'appearance',value:'短发'});
  await save();
  const person=read().xeno.targets[0];
  assert.deepEqual([editor.closed,person.bodyBuild,person.appearance],[true,'高挑','短发']);
  view.dispose();
});

test('体型文本相同时旧编辑不能跨聊天或写入附身后的共享身体', async()=>{
  const editor=statusEditor('bodyBuild',true);
  const {b,guest,read,act,open,save,view}=editor;
  open();
  editor.input.value='高挑';
  b.activeChatKey='card:a|B';
  await save();
  assert.equal(read().xeno.protagonist.bodyBuild,'');
  b.activeChatKey='card:a|A';
  b.xenoChatEpoch+=2;
  await save();
  assert.equal(read().xeno.protagonist.bodyBuild,'');
  open();
  editor.input.value='高挑';
  act('startPossession',{targetName:guest.name});
  assert.equal(read().xeno.protagonist.bodyBuild,'');
  await save();
  const {protagonist,targets}=read().xeno;
  assert.deepEqual([protagonist.bodyBuild,targets[0].bodyBuild],['','']);
  view.dispose();
});
