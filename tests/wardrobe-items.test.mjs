import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryStore} from './helpers.mjs';
import {freshState} from '../core/state.js';
import {TTSBackend} from '../core/backend.js';
import {normalizeXeno, normalizeCatalogItem, xenoRegisterItem, xenoEquipItem, xenoUnequipSlot, xenoUpdateMountOption,
  effectiveEntityView, resolveWear, xenoPromptPlan, extractXenoSession, buildEntityPortraitPrompt,
  parseItemTextBlock, splitItemDrawPrompts} from '../core/xeno.js';
import {createXenoHost} from '../host-xeno.js';
import {createAssistantTools} from '../core/assistant-tools.js';
import {itemStructureFields, openItemEditor} from '../ui/xeno-item-editor.js';
import {generateItemPreview, generateEntityPortrait} from '../xeno-images.js';
import {stripQualityDrawTags, normalizeCharacterDrawPrompt} from '../core/xeno-wear.js';
import {mergeXenoSession} from '../core/xeno.js';
import {wardrobeApp} from '../ui/wardrobe.js';
import {mallApp} from '../ui/mall.js';

test('文本进货识别同人字段和已有cosplay Tag，支持XML及JSON且保留作品消歧', () => {
  for (const [category, xml] of [['skin_suit', 'skin_suit_design'], ['flesh_ring', 'flesh_ring_design']]) {
    for (const content of [
      `<${xml} name="同人测试">\n[同人角色Tag]：hatsune_miku (vocaloid)\n[角色生图提示词]：aqua hair\n</${xml}>`,
      JSON.stringify({name: '同人测试', category, fanwork: true, cosplayCharacter: 'hatsune_miku (vocaloid)', drawPrompt: 'aqua hair'}),
      `<${xml} name="同人测试">\n[角色生图提示词]：hatsune_miku (vocaloid) (cosplay), aqua hair\n</${xml}>`,
      `[分类]：${category}\n[同人卡]：是 [同人角色Tag]：hatsune_miku (vocaloid) [角色生图提示词]：aqua hair`
    ]) {
      const parsed = parseItemTextBlock(content);
      assert.equal(parsed.fanwork, true); assert.equal(parsed.cosplayCharacter, 'hatsune miku (vocaloid)');
      const item = normalizeCatalogItem(parsed);
      assert.equal(item.drawPrompt, 'hatsune miku (vocaloid) (cosplay), aqua hair');
    }
  }
});

test('文本进货不把原创或服饰误判为同人，明确取消同人时不自动恢复', () => {
  const original = parseItemTextBlock('[名称]：原创测试\n[角色生图提示词]：silver hair, blue eyes');
  assert.notEqual(original.fanwork, true);
  const disabled = parseItemTextBlock(JSON.stringify({category: 'skin_suit', fanwork: false, cosplayCharacter: 'hatsune_miku', drawPrompt: 'aqua hair'}));
  assert.equal(disabled.fanwork, false);
  const apparel = parseItemTextBlock('[分类]：apparel\n[同人角色Tag]：hatsune_miku\n[生图提示词]：blue coat');
  assert.notEqual(apparel.fanwork, true);
  assert.equal(parseItemTextBlock(JSON.stringify({category: 'apparel', fanwork: true, cosplayCharacter: 'hatsune_miku'})).fanwork, false);
  assert.equal(parseItemTextBlock('[生图提示词]：blue coat', {fallbackCategory: 'apparel'}).category, 'apparel');
});

test('智能识别与直接保存都自动勾选同人并填Tag，手动取消后保持取消且不调用模型', () => {
  for (const mode of ['parse', 'save', 'disable']) {
    const b = backendFixture(), handlers = {}, fields = {category: 'skin_suit', price: '0',
      smartInput: '<skin_suit_design name="同人测试">\n[同人角色Tag]：hatsune_miku\n[角色生图提示词]：hatsune miku (cosplay), aqua hair\n</skin_suit_design>'};
    const checkbox = {checked: false}, fanFields = {hidden: true}, errors = [];
    const ctx = {api: new Proxy({getState: () => b.settings, xenoAct: b.xenoAct.bind(b)}, {get(target, key) {
      if (key in target) return target[key]; throw Error('不应调用模型或绘图接口');
    }}), dialog() {return {body: {addEventListener(type, fn) {handlers[type] = fn;}, querySelector(selector) {
      if (selector === '[data-item-fanwork]') return checkbox;
      if (selector === '[data-item-fanwork-fields]') return fanFields;
      if (selector === '[data-item-consumable]') return {hidden: true};
      const key = selector.match(/data-item="([^"]+)"/)?.[1]; if (!key) return null;
      return {get value() {return fields[key] || '';}, set value(v) {fields[key] = String(v);}};
    }}, close() {}};}, notify(message, options) {if (options?.error) errors.push(message);}};
    const click = selector => handlers.click({target: {closest: s => s === selector ? {} : null}});
    openItemEditor(ctx, {destination: 'mall'});
    if (mode !== 'save') {
      click('[data-editor-smart-parse]');
      assert.equal(checkbox.checked, true); assert.equal(fields.cosplayCharacter, 'hatsune miku'); assert.equal(fanFields.hidden, false);
    }
    if (mode === 'disable') {checkbox.checked = false; handlers.change({target: {dataset: {itemFanwork: ''}, checked: false}});}
    click('[data-editor-save]');
    assert.deepEqual(errors, []);
    const item = b.settings.xeno.items.find(i => i.name === '同人测试'); assert.ok(item);
    assert.equal(item.fanwork, mode !== 'disable');
    if (mode === 'disable') assert.doesNotMatch(item.drawPrompt, /cosplay/);
    else assert.equal(item.cosplayCharacter, 'hatsune miku');
  }
});

test('商城和衣柜商品图统一状态Tag格式，女性结构使用female且不替服饰猜测身体', async () => {
  const state = freshState(); let prompt;
  const ctx = {api: {getState: () => state, drawReady: () => true, async generateImage(input) {prompt = input.prompt; throw Error('captured');}}};
  for (const category of ['skin_suit', 'flesh_ring']) {
    const item = normalizeCatalogItem({name: '状态测试', category, gender: '扶她', lowerBodyMode: 'replace', lowerBodyType: 'dual',
      drawPrompt: 'silver hair', organDrawPrompt: 'futanari, erection'});
    await assert.rejects(generateItemPreview(ctx, item), /captured/);
    assert.match(prompt, /erect/); assert.doesNotMatch(prompt, /erection/);
    item.lowerBodyType = 'female';
    await assert.rejects(generateItemPreview(ctx, item), /captured/);
    assert.match(prompt, /female/); assert.doesNotMatch(prompt, /erect|flaccid|futanari/);
    item.lowerBodyMode = 'preserve';
    await assert.rejects(generateItemPreview(ctx, item), /captured/);
    assert.match(prompt, /futanari, erect/); assert.doesNotMatch(prompt, /female/);
  }
  await assert.rejects(generateItemPreview(ctx, normalizeCatalogItem({name: '外套', category: 'apparel', drawPrompt: 'blue coat'})), /captured/);
  assert.doesNotMatch(prompt, /female/);
  state.xeno = normalizeXeno({protagonist: {name: '旅人', gender: '扶她', lowerBodyState: '勃起'}});
  state.draw.styles[0].positive = 'flaccid, masterpiece';
  await assert.rejects(generateEntityPortrait(ctx, '__protagonist__', 'silver hair'), /captured/);
  assert.match(prompt, /erect/); assert.doesNotMatch(prompt, /flaccid|masterpiece/);
  state.xeno.protagonist.lowerBodyState = '缩回';
  state.draw.styles[0].positive = '{futanari}, erect';
  await assert.rejects(generateEntityPortrait(ctx), /captured/);
  assert.match(prompt, /female/); assert.doesNotMatch(prompt, /erect|futanari/);
});

const base = () => normalizeXeno({protagonist: {id: '__protagonist__', name: '旅人', gender: '男'}, cardKey: 'card:a'});
const itemInput = {name: '星霜', category: 'skin_suit', gender: '女', abilities: '夜视：低光中看清道路',
  abilityConditions: '仅低光环境；不提供透视', lowerBodyMode: 'replace', lowerBodyType: 'auto'};
const command = (evidence = '你制作完成了名为星霜的女性皮躯。', extra = []) =>
  evidence + (extra.length ? '\n你穿上了星霜。' : '') + '<xeno_action>' + JSON.stringify([
    {action: 'register', target: '主角', item: itemInput, evidence}, ...extra
  ]) + '</xeno_action>';
function backendFixture() {
  const b = new TTSBackend({settings: freshState()});
  b.settings.xeno = base();
  Object.assign(b, {space: {key: 'card:a', name: '卡A', members: []},
    activeChatKey: 'chat:a', emit() {}, notify() {}, routesHere: () => [],
    cardState() {return structuredClone(this.settings);},
    saveXeno(update) {
      const next = structuredClone(this.settings);
      next.xeno = normalizeXeno(typeof update === 'function' ? update(next.xeno, next, 'card:a') : {...next.xeno, ...update});
      this.settings = next; return next.xeno;
    }, persistActiveChatXeno: async () => {}, persistXenoImage: async () => {}});
  return b;
}

function pendingWardrobeAction(action, setup, category='skin_suit', dialog, upload) {
  const settings = freshState();
  settings.xeno.protagonist.name = '旅人';
  settings.xeno.items.push({id:'outer', name:'星霜', category, owned:!['upload-mall-img','draw-mall-img','view-mall-item'].includes(action)});
  const b = new TTSBackend({settings, library:{listPhotos:async()=>[]}});
  b.apps = new MemoryStore();
  b.chats.exportThreads = b.chats.list = b.moments.list = async()=>[];
  b.setSpace({key:'card:a', name:'世界', members:[]}, {syncRoles:false});
  b.activeChatKey = 'card:a|A';
  const api = b.api(), act = api.xenoAct, targetKey = '__protagonist__';
  act('addTarget', {name:'小晴'});
  const id = setup(api, targetKey, b);
  const clicks = [], notices = [], decision = Promise.withResolvers();
  const doc = {activeElement:null, createElement:()=>root, addEventListener() {}};
  const root = {dataset:{}, ownerDocument:doc, contains:Boolean, querySelectorAll:()=>[],
    querySelector:s=>upload?.input && s==='#'+upload.input.dataset.change ? upload.input : null,
    addEventListener(type, fn) {
      if (type==='click') clicks.push(fn);
      if (type==='change' && upload) upload.change=fn;
    }};
  if (upload || action==='view-mall-item' || action==='view-design') b.persistXenoImage=async()=>{};
  const app = action.includes('mall') ? mallApp : wardrobeApp;
  if (action==='pick-item-list-voice' || action==='view-mall-item' || action==='view-design') b.providers.voices = async()=>({voices:[{id:'v1',name:'测试音色'}]});
  const view = app({doc, win:{AbortController,...upload?.win}, api, dialog, notify:msg=>notices.push(msg), confirm:()=>decision.promise});
  const click = dataset => {
    const target = {dataset, matches:()=>false, closest:s=>s==='[data-action]' ? target : null};
    for (const fn of clicks) fn({target, preventDefault() {}});
  };
  if (category !== 'skin_suit') click({action:'wardrobe-tab',tab:category});
  assert.ok(root.innerHTML.includes(`data-action="${action}" data-id="${id}"`));
  click({action,id});
  const finish = async ok => {
    decision.resolve(ok);
    await new Promise(resolve=>setImmediate(resolve));
    view.dispose();
  };
  return {b, act, id, targetKey, notices, finish};
}

const compressed = 'data:image/jpeg;base64,QUJD';
test('商品图生成回写拒绝同编号重建和新主图，正常重画保留其他编辑',async()=>{
  const images = [], notices = [], newer = 'data:image/jpeg;base64,REVG';
  for (const change of ['重建','新图','正常']) {
    const draw = Promise.withResolvers(), calls = [];
    const win = {
      FileReader:class {readAsDataURL() {this.result=compressed; this.onload();}},
      Image:class {set src(value) {this.onerror();}}
    };
    const p = pendingWardrobeAction(change==='新图' ? 'draw-item-img' : 'draw-mall-img', ({xenoAct},_,b)=>{
      b.drawReady = ()=>true;
      b.generateImage = input=>{calls.push(input); return draw.promise;};
      b.library.getPhoto = async()=>({blob:new Blob(['test'])});
      if (change==='正常') xenoAct('saveItem',{id:'outer',imageData:newer});
      return 'outer';
    },'skin_suit',null,{win});
    const {b,act,id} = p;
    assert.equal(calls.length,1);
    if (change==='重建') {
      const original = structuredClone(b.settings.xeno.items.find(i=>i.id===id));
      act('deleteItem',{itemId:id});
      act('saveItem',original);
    } else if (change==='新图') act('saveItem',{id,imageData:newer});
    else act('saveItem',{id,summary:'新说明'});
    draw.resolve({photoId:'fake'});
    await p.finish(true);
    const item = b.cardState().xeno.items.find(i=>i.id===id);
    images.push(item.imageData || '');
    notices.push(p.notices[0]);
    assert.equal(calls.length,1);
    if (change==='正常') assert.equal(item.summary,'新说明');
  }
  assert.deepEqual(images,['',newer,compressed]);
  assert.match(notices[0],/保留在相册/);
  assert.match(notices[1],/保留在相册/);
  assert.match(notices[2],/已生成/);
});

function pendingItemUpload(app='wardrobe') {
  let decode, opened = false;
  const upload = {
    input:{click() {opened=true;}, dataset:{change:app+'-item-file'}, files:[new Blob(['test'])],
      closest(s) {return s==='[data-change]' ? this : null;}},
    win:{
      FileReader:class {readAsDataURL() {this.result='data:image/png;base64,QUJD'; this.onload();}},
      Image:class {set src(value) {decode=()=>this.onload();}},
      document:{createElement:()=>({getContext:()=>({fillRect(){},drawImage(){}}),toDataURL:()=>compressed})}
    }
  };
  const pending = pendingWardrobeAction(app==='mall' ? 'upload-mall-img' : 'upload-item-img', ()=>'outer','skin_suit',null,upload);
  assert.ok(opened);
  upload.change({target:upload.input});
  assert.equal(typeof decode,'function');
  return {...pending, async complete() {decode(); await pending.finish(true);}};
}

test('衣柜上传图片在压缩期间删除单品后不得复活或写入图片',async()=>{
  const {b,act,id,notices,complete} = pendingItemUpload();
  act('deleteItem',{itemId:id});
  await complete();
  assert.deepEqual(b.settings.xeno.items.filter(i=>i.id===id).map(i=>i.name),[]);
  assert.equal(b.xenoImages.has('item:'+id),false);
  assert.match(notices[0],/重新选择/);
});

for (const [app,label] of [['wardrobe','衣柜上传图片'], ['mall','商城上传主图']]) {
  test(label+'拒绝同编号重建、换聊天或图片已更新的过期结果',async()=>{
    const changes = [
      ['同编号重建',({b,act,id})=>{
        const original = structuredClone(b.settings.xeno.items.find(i=>i.id===id));
        act('deleteItem',{itemId:id});
        act('saveItem',original);
      }],
      ['切聊',({b})=>{b.activeChatKey='card:a|B';}],
      ['新图',({act,id})=>act('saveItem',{id,imageData:'data:image/jpeg;base64,REVG'})]
    ];
    if (app==='wardrobe') changes.push(['换人',({act})=>act('selectWardrobeTarget',{key:'小晴'})]);
    else changes.push(['删除',({act,id})=>act('deleteItem',{itemId:id})],
      ['下架',({act,id})=>act('saveItem',{id,listed:false})]);
    for (const [scenario,change] of changes) {
      const pending = pendingItemUpload(app), {b,notices,complete} = pending;
      change(pending);
      const before = structuredClone(b.cardState().xeno);
      await complete();
      assert.match(notices[0],/重新选择/,scenario);
      assert.deepEqual(b.cardState().xeno,before,scenario);
    }
  });
}

test('衣柜上传图片保留压缩期间的描述修改和手动穿戴',async()=>{
  const {b,act,id,targetKey,notices,complete} = pendingItemUpload();
  act('saveItem',{id,summary:'修改后的描述'});
  act('equipItem',{itemId:id,targetKey});
  await complete();
  const x = b.cardState().xeno, item = x.items.find(i=>i.id===id);
  assert.equal(item.imageData,compressed);
  assert.equal(item.summary,'修改后的描述');
  assert.equal(x.protagonist.livingMount.layers[0].itemId,id);
  assert.match(notices[0],/已上传/);
});

test('商城上传主图允许未购买商品并保留价格和描述更新',async()=>{
  const {b,act,id,notices,complete} = pendingItemUpload('mall');
  act('saveItem',{id,price:88,summary:'更新后的说明'});
  await complete();
  const item = b.cardState().xeno.items.find(i=>i.id===id);
  assert.deepEqual([item.imageData,item.owned,item.price,item.summary],[compressed,false,88,'更新后的说明']);
  assert.match(notices[0],/已更新/);
});

function pendingItemVoice(initial='', list=false, scope='wardrobe') {
  const mall = scope==='mall', editor = scope==='editor';
  const fields = {name:'星霜',category:'skin_suit',price:'0'};
  let pick, detail;
  const voices = {dataset:{}}, label = {};
  const dialog = (_,html) => ({
    live:true, onClose(fn) {this.cleanup=fn;},
    body:{querySelector:s=>s==='[data-voices]' ? voices : s==='[data-item-voice-label]' ? label :
      s==='[data-item-listed]' ? {checked:false} : {value:fields[s.match(/data-item="([^"]+)"/)?.[1]] ?? ''},
      addEventListener(type,fn) {
        if (type!=='click') return;
        if (html.includes('data-item-voice-label')) detail=fn;
        else pick=fn;
      }},
    close() {this.live=false; this.cleanup?.();}
  });
  const action = editor ? 'view-design' : mall ? 'view-mall-item' : list ? 'pick-item-list-voice' : 'pick-item-fav-voice';
  const pending = pendingWardrobeAction(action, ({xenoAct,saveVoicePool},targetKey)=>{
    saveVoicePool([{engine:'fish',voice:'v1',name:'测试音色',language:'zh'}]);
    if (initial) xenoAct('saveItem',{id:'outer',voiceRole:initial});
    if (!mall && !editor) xenoAct('equipItem',{targetKey,itemId:'outer'});
    return 'outer';
  },'skin_suit',dialog);
  const click = selector=>detail({target:{closest:s=>s===selector ? {dataset:{editorVoice:list?'list':'favorites'}} : null}});
  const open = ()=>editor ? click('[data-editor-voice]') : detail({target:{closest:s=>s.includes(list ? '[data-pick-list-voice]' : '[data-pick-fav-voice]')}});
  if (mall || editor) open();
  return {...pending, label, open, click, dialog, fields, async select(clear=false,again=false) {
    if (list) {
      await new Promise(resolve=>setImmediate(resolve));
      assert.match(voices.innerHTML,/data-voice="v1"/);
      pick({target:{closest:()=>({dataset:{voice:'v1'}})}});
    } else {
      const selector = clear ? '[data-pool-clear]' : '[data-pick-pool-idx]';
      pick({target:{closest:s=>s===selector ? {dataset:{pickPoolIdx:'0'}} : null}});
    }
    if (again) await new Promise(resolve=>setImmediate(resolve));
    else await pending.finish(true);
  }};
}

test('装备编辑弹窗音色选择器拒绝删除、同编号重建、换目标和后来绑定',async()=>{
  for (const change of ['删除','重建','换人','切聊','新绑定']) {
    const p = pendingItemVoice('原音色',change==='重建','editor');
    const original = structuredClone(p.b.settings.xeno.items.find(i=>i.id===p.id));
    if (change==='删除' || change==='重建') p.act('deleteItem',{itemId:p.id});
    if (change==='重建') p.act('saveItem',original);
    if (change==='换人') p.act('selectWardrobeTarget',{key:'小晴'});
    if (change==='切聊') p.b.activeChatKey='card:a|B';
    if (change==='新绑定') p.act('saveItem',{id:p.id,voiceRole:'后来绑定'});
    const before = structuredClone(p.b.settings.xeno);
    await p.select(change==='新绑定');
    assert.equal(p.b.settings.xeno.items.some(i=>i.id===p.id), change!=='删除',change);
    assert.deepEqual(p.b.settings.xeno,before,change);
    assert.match(p.notices[0],/重新/,change);
    assert.equal(p.label.textContent,undefined);
    if (change==='重建') {
      await p.click('[data-editor-save]');
      assert.deepEqual(p.b.settings.xeno,before);
    }
  }
});

test('装备编辑弹窗音色可绑定和清除，保存其他字段不重放旧绑定',async()=>{
  const p = pendingItemVoice('',false,'editor');
  const item = ()=>p.b.settings.xeno.items.find(i=>i.id===p.id);
  p.act('saveItem',{id:p.id,price:88,listed:false});
  await p.select(false,true);
  assert.equal(JSON.parse(item().voiceRole.slice(6)).voice,'v1');
  assert.equal(item().price,88);
  p.open();
  await p.select(true,true);
  assert.equal(item().voiceRole,'');
  p.act('saveItem',{id:p.id,voiceRole:'后来绑定'});
  p.fields.price='88';
  p.fields.summary='新简介';
  await p.click('[data-editor-save]');
  assert.equal(item().summary,'新简介');
  assert.equal(item().voiceRole,'后来绑定');
  await p.finish(true);
});

test('装备编辑弹窗音色在新建时只保留于草稿，确认后才登记',async()=>{
  const p = pendingItemVoice('',false,'editor');
  await p.click('[data-editor-close]');
  const original = structuredClone(p.b.settings.xeno.items);
  await p.select(false,true);
  assert.deepEqual(p.b.settings.xeno.items,original);
  p.fields.name='新单品';
  openItemEditor({api:p.b.api(),dialog:p.dialog,notify:(msg,opt)=>{if(opt?.error) assert.fail(msg);}});
  p.open();
  await p.select(false,true);
  assert.deepEqual(p.b.settings.xeno.items,original);
  await p.click('[data-editor-save]');
  const item = p.b.settings.xeno.items.find(i=>i.name==='新单品');
  assert.equal(JSON.parse(item.voiceRole.slice(6)).voice,'v1');
  await p.finish(true);
});

test('商城详情音色选择器拒绝商品删除、同编号重建、下架、绑定更新、切聊和换人后的旧回调',async()=>{
  for (const [label,change] of [
    ['删除',({act,id})=>act('deleteItem',{itemId:id})],
    ['同编号重建',({act,id,b})=>{
      const original = structuredClone(b.settings.xeno.items.find(i=>i.id===id));
      act('deleteItem',{itemId:id});
      act('saveItem',original);
    }],
    ['下架',({act,id})=>act('saveItem',{id,listed:false})],
    ['改音色',({act,id})=>act('saveItem',{id,voiceRole:'后来绑定'})],
    ['切聊',({b})=>{b.activeChatKey='card:a|B';}],
    ['换人',({act})=>act('selectWardrobeTarget',{key:'小晴'})]
  ]) {
    const p = pendingItemVoice('原音色',label==='同编号重建','mall');
    change(p);
    const before = structuredClone(p.b.settings.xeno);
    await p.select(label==='改音色');
    assert.equal(p.b.settings.xeno.items.some(i=>i.id===p.id),label!=='删除',label);
    assert.deepEqual(p.b.settings.xeno,before,label);
    assert.match(p.notices[0],/重新选择/,label);
    assert.equal(p.label.textContent,undefined);
  }
});

test('商城详情允许购买前选音色并在同一详情清除，保留价格变化', async()=>{
  for (const list of [false,true]) {
    const p = pendingItemVoice('',list,'mall');
    p.act('saveItem',{id:p.id,price:88});
    await p.select(false,!list);
    const item = ()=>p.b.settings.xeno.items.find(i=>i.id===p.id);
    assert.equal(JSON.parse(item().voiceRole.slice(6)).voice,'v1');
    assert.equal(item().owned,false);
    assert.equal(item().price,88);
    if (!list) {
      p.open();
      await p.select(true);
      assert.equal(item().voiceRole,'');
      assert.match(p.label.textContent,/未绑定/);
    }
  }
});

test('衣柜音色选择器不能复活已删除的装备', async()=>{
  for (const list of [false,true]) {
    const {b,act,id,notices,select} = pendingItemVoice('',list);
    act('deleteItem',{itemId:id});
    assert.equal(b.settings.xeno.items.some(i=>i.id===id),false);
    const before = structuredClone(b.settings.xeno);
    await select();
    assert.deepEqual(b.settings.xeno,before);
    assert.match(notices[0],/重新选择/);
  }
});

test('衣柜音色选择器拒绝过期的清除与绑定，保留已有单品和后来绑定', async()=>{
  for (const change of [
    ({act,id})=>act('discardWardrobeItem',{itemId:id}),
    ({act})=>act('selectWardrobeTarget',{key:'小晴'}),
    ({b})=>{b.xenoChatEpoch=2;},
    ({act,id})=>act('saveItem',{id,voiceRole:'后来绑定'})
  ]) {
    const pending = pendingItemVoice('原音色'), {b,select,notices} = pending;
    change(pending);
    const before = structuredClone(b.settings.xeno);
    await select(true);
    assert.match(notices[0],/重新选择/);
    assert.deepEqual(b.settings.xeno,before);
  }
});

test('衣柜音色选择器正常绑定和清除，保留无关衣物编辑', async()=>{
  for (const clear of [false,true]) {
    const {b,act,id,targetKey,notices,select} = pendingItemVoice('原音色');
    act('updateMountOption',{targetKey,patch:{accessories:'手表'}});
    await select(clear);
    const x = b.settings.xeno, item = x.items.find(i=>i.id===id);
    assert.match(notices[0],clear ? /已清除/ : /已为.*绑定/);
    if (clear) assert.equal(item.voiceRole,'');
    else assert.equal(JSON.parse(item.voiceRole.slice(6)).voice,'v1');
    assert.equal(x.itemVoiceBindings[id] || '',item.voiceRole);
    assert.equal(x.protagonist.livingMount.layers[0].voiceRole,item.voiceRole);
    assert.equal(x.protagonist.outfit.accessories,'手表');
  }
});

function pendingRestore() {
  return pendingWardrobeAction('restore-fusion-item', ({xenoAct, getState})=>{
    xenoAct('startFusion', {targetName:'小晴'});
    xenoAct('releaseFusion', {branch:'皮躯化'});
    return getState().xeno.items.find(i=>i.source==='fusion').id;
  });
}

function pendingDiscard(worn, category) {
  return pendingWardrobeAction('delete-wardrobe-item', ({xenoAct},targetKey)=>{
    if (worn) xenoAct('equipItem',{targetKey,itemId:'outer'});
    return 'outer';
  },category);
}

test('衣柜删除单品拒绝新增穿戴、换人、身体、商城归属或聊天变化后的旧确认', async()=>{
  for (const [label,worn,change,category] of [
    ['新增衣物绑定',false,({act,id,targetKey})=>act('equipItem',{targetKey,itemId:id}),'apparel'],
    ['新增穿戴',false,({act,id})=>act('equipItem',{targetKey:'小晴',itemId:id})],
    ['换人',true,({act,id,targetKey})=>{
      act('unequipSlot',{targetKey,slot:'outermost'});
      act('equipItem',{targetKey:'小晴',itemId:id});
    }],
    ['身体',true,({b})=>{b.settings.xeno.protagonist.currentBody='新身体';}],
    ['商城归属',false,({b,id})=>{b.settings.xeno.items.find(i=>i.id===id).listed=false;}],
    ['切聊',true,({b})=>{b.activeChatKey='card:a|B';}],
    ['切回',true,({b})=>{b.xenoChatEpoch=20;}]
  ]) {
    const pending = pendingDiscard(worn,category), {b,finish,notices} = pending;
    change(pending);
    const before = structuredClone(b.settings.xeno);
    await finish(true);
    assert.match(notices[0],/重新确认删除/,label);
    assert.deepEqual(b.settings.xeno,before,label);
  }
});

test('衣柜删除单品允许无关饰品更新，正常解除穿戴并保留商城商品', async()=>{
  const {b,act,id,targetKey,notices,finish} = pendingDiscard(true);
  act('updateMountOption',{targetKey,patch:{accessories:'手表'}});
  await finish(true);
  const x = b.settings.xeno, item = x.items.find(i=>i.id===id);
  assert.deepEqual(notices,['单品已删除']);
  assert.equal(item.owned,false);
  assert.equal(item.listed,true);
  assert.deepEqual(x.protagonist.livingMount.layers,[]);
  assert.equal(x.protagonist.outfit.accessories,'手表');
});

test('衣柜还原角色拒绝切聊、同名换人、目标状态或穿戴层变化后的旧确认', async()=>{
  for (const [label,change] of [
    ['切聊', ({b})=>{b.activeChatKey='card:a|B';}],
    ['切回', ({b})=>{b.xenoChatEpoch=20;}],
    ['总览目标', ({act})=>act('selectWardrobeTarget',{key:'小晴'})],
    ['换人', ({act})=>act('addTarget',{name:'小晴',id:'other'})],
    ['身体', ({act})=>act('addTarget',{name:'小晴',currentBody:'新身体'})],
    ['意识', ({act})=>act('addTarget',{name:'小晴',hostingState:'新状态'})],
    ['外层', ({act,targetKey})=>act('equipItem',{targetKey,itemId:'outer'})],
    ['被穿戴', ({act,targetKey,id})=>{act('equipItem',{targetKey,itemId:id}); act('equipItem',{targetKey,itemId:'outer'});}],
    ['装备', ({act,id})=>act('saveItem',{id,name:'更名'})]
  ]) {
    const pending = pendingRestore(), {b,finish,notices} = pending;
    change(pending);
    const before = structuredClone(b.settings.xeno);
    await finish(true);
    assert.match(notices[0],/重新确认/,label);
    assert.deepEqual(b.settings.xeno,before,label);
  }
});

test('衣柜还原角色允许无关栏位变化，保留取消与正常还原', async()=>{
  for (const ok of [false,true]) {
    const {b,act,id,targetKey,notices,finish} = pendingRestore();
    act('updateMountOption',{targetKey,patch:{accessories:'手表'}});
    const before = structuredClone(b.settings.xeno);
    await finish(ok);
    const x = b.settings.xeno;
    if (!ok) { assert.deepEqual(x,before); assert.deepEqual(notices,[]); continue; }
    assert.match(notices[0],/成功还原/);
    assert.ok(!x.items.some(i=>i.id===id));
    assert.deepEqual(x.protagonist.livingMount.layers,[]);
    assert.equal(x.protagonist.outfit.accessories,'手表');
    assert.equal(x.targets[0].currentBody,x.targets[0].originalBody);
  }
});

function openCoatEdit() {
  const b = backendFixture(), clicks = [], notices = [];
  const coats = ['one', 'two'].map(id => ({id, name: '外套', summary: '蓝色', owned: true, category: 'apparel', slot: 'outerwear'}));
  b.settings.xeno = normalizeXeno({...b.settings.xeno, items: coats, wardrobeTarget: '林遥', targets: [{id: 'lin', name: '林遥'}]});
  b.xenoAct('equipItem', {targetKey: '林遥', itemId: 'one'});
  const doc = {activeElement: null, createElement: () => root, addEventListener() {}};
  const root = {dataset: {}, ownerDocument: doc, contains: Boolean, querySelectorAll: () => [],
    addEventListener(type, fn) {if (type === 'click') clicks.push(fn);}};
  let save;
  const view = wardrobeApp({doc, win: {AbortController}, api: b.api(), notify: msg => notices.push(msg),
    dialog() {
      return {live: true, close() {this.live = false;}, body: {
        querySelector: () => ({value: '手写外套'}),
        addEventListener(type, fn) {save = () => fn({target: {closest: s => s === '[data-sheet-save]'}});}
      }};
    }});
  const target = {dataset: {action: 'edit-slot-text', slot: 'outerwear'}, matches: () => false, closest: s => s === '[data-action]' ? target : null};
  for (const fn of clicks) fn({target, preventDefault() {}});
  return {b, save, notices, view};
}

test('衣柜改写拒绝跨聊天、返回原聊天、切换目标和同名替换的旧弹窗', async () => {
  for (const change of [
    b => {b.activeChatKey = 'chat:b';},
    b => {b.xenoChatEpoch = 2;},
    b => b.xenoAct('selectWardrobeTarget', {key: '__protagonist__'}),
    b => {b.settings.xeno.targets[0].id = 'new';},
    b => {b.settings.xeno.targets[0].outfit.outerwear = '剧情更新';},
    b => b.xenoAct('equipItem', {targetKey: '林遥', itemId: 'two'})
  ]) {
    const {b, save, notices, view} = openCoatEdit();
    change(b);
    const before = structuredClone(b.settings.xeno);
    await save();
    assert.match(notices[0], /聊天已切换|穿戴目标已变化|穿戴状态已变化/);
    assert.deepEqual(b.settings.xeno, before);
    view.dispose();
  }
});

test('衣柜改写允许其他栏变化，正常手写只解除本栏单品绑定', async () => {
  const {b, save, notices, view} = openCoatEdit();
  b.xenoAct('updateMountOption', {targetKey: '林遥', patch: {accessories: '手表'}});
  await save();
  const {outfit} = b.settings.xeno.targets[0];
  assert.deepEqual(notices, []);
  assert.equal(outfit.outerwear, '手写外套');
  assert.equal(outfit.outerwearItemId, '');
  assert.equal(outfit.accessories, '手表');
  view.dispose();
});

test('删除所有初始商品后序列化、重新载入及旧聊天快照均不会复活；清理穿戴、音色和待购买引用', () => {
  const b = backendFixture(), builtinIds = b.settings.xeno.items.map(item => item.id);
  const living = b.settings.xeno.items.find(item => item.category === 'skin_suit');
  living.owned = true; living.voiceRole = 'bound:test';
  b.settings.xeno = xenoEquipItem(b.settings.xeno, {itemId: living.id});
  const session = extractXenoSession(b.settings.xeno);
  b.settings.xeno.targetPool = [{...structuredClone(b.settings.xeno.protagonist), name: '候选'}];
  b.settings.xeno.wardrobePending = {itemId: living.id};
  const balance = b.settings.chat.wallet.balance;
  for (const itemId of builtinIds) b.xenoAct('deleteItem', {itemId});
  const reloaded = normalizeXeno(JSON.parse(JSON.stringify(b.settings.xeno)));
  assert.deepEqual(reloaded.items, []);
  assert.deepEqual(reloaded.protagonist.livingMount.layers, []);
  assert.deepEqual(reloaded.targetPool[0].livingMount.layers, []);
  assert.equal(reloaded.itemVoiceBindings[living.id], undefined);
  assert.equal('wardrobePending' in reloaded, false);
  assert.equal(b.settings.chat.wallet.balance, balance);
  const merged = mergeXenoSession(reloaded, session, 'card:a');
  assert.deepEqual(merged.items, []); assert.deepEqual(merged.protagonist.livingMount.layers, []);
  assert.equal(merged.itemVoiceBindings[living.id], undefined);
});

async function importWithChange(change, {file=false,confirmAgain=false}={}) {
  const b = backendFixture(), clicks = [], prompts = [], notices = [];
  b.settings.xeno = normalizeXeno({...b.settings.xeno,items:[
    {id:'old',name:'旧单品',source:'restock'},
    {id:'keep',name:'已买单品',source:'restock',owned:true},
    {id:'edit',name:'待更新',source:'restock'}
  ]});
  const text = JSON.stringify([{name:'新品'},{name:'待更新',slot:'outerwear',price:30}]);
  const doc = {activeElement:null, createElement:()=>root, addEventListener() {}};
  const root = {dataset:{}, ownerDocument:doc, contains:Boolean, querySelectorAll:()=>[],
    addEventListener(type,fn) {if (type==='click') clicks.push(fn);}};
  const handlers = {}, input = {files:[{text:async()=>text}],addEventListener(type,fn){handlers[type]=fn;}};
  const fields = {'[data-batch-json]':{value:text},'[data-batch-replace]':{checked:true},'[data-batch-file]':input};
  const sheet = {body:{querySelector:s=>fields[s],addEventListener(type,fn){handlers[type]=fn;}},close() {}};
  const view = mallApp({doc,win:{AbortController},api:b.api(),dialog:()=>sheet,notify:msg=>notices.push(msg),
    async confirm(title,summary) {
      prompts.push({title,summary});
      if (prompts.length>1) return prompts.length===2 && confirmAgain;
      change(b);
      return true;
    }});
  const target = {dataset:{action:'open-mall-batch'},matches:()=>false,closest:s=>s==='[data-action]' ? target : null};
  for (const fn of clicks) fn({target,preventDefault() {}});
  if (file) await handlers.change();
  else await handlers.click({target:{closest:s=>s==='[data-batch-import-text]'}});
  await new Promise(resolve=>setImmediate(resolve));
  view.dispose();
  return {items:b.settings.xeno.items.filter(i=>i.source==='restock'), prompts, notices};
}

test('商城批量导入在替换数量不变但对象变化时重新确认，取消后保留新商品',async()=>{
  const {items,prompts,notices}=await importWithChange(b=>{
    b.settings.xeno.items.find(i=>i.id==='old').id='replacement';
  });
  assert.deepEqual(notices,[]);
  assert.equal(prompts.length,2);
  assert.match(prompts[0].summary,/替换移除 1 件.*\n.*（old）/);
  assert.match(prompts[1].title,/重新确认/);
  assert.match(prompts[1].summary,/替换移除 1 件.*\n.*（replacement）/);
  assert.deepEqual(items.map(i=>i.id),['replacement','keep','edit']);
  assert.equal(items.find(i=>i.id==='edit').price,500);
});

test('商城批量导入文件复核持有状态，重新确认保留购买，槽位冲突不写入',async()=>{
  const purchased = await importWithChange(b=>b.buyXenoItem('old'),{file:true,confirmAgain:true});
  assert.equal(purchased.prompts.length,2);
  assert.match(purchased.prompts[1].summary,/替换移除 0 件/);
  assert.equal(purchased.items.find(i=>i.id==='old').owned,true);
  assert.equal(purchased.items.find(i=>i.id==='edit').price,30);
  assert.equal(purchased.items.filter(i=>i.name==='新品').length,1);
  const conflict = await importWithChange(b=>b.xenoAct('saveItem',{id:'edit',slot:'underwear'}),{file:true});
  assert.match(conflict.notices[0],/槽位冲突/);
  assert.deepEqual(conflict.items.map(i=>i.id),['old','keep','edit']);
});

test('商城批量导入不因未涉及商品的价格或新增商品的临时编号而要求重复确认',async()=>{
  const {prompts,items}=await importWithChange(b=>b.xenoAct('saveItem',{id:'keep',price:88}));
  assert.equal(prompts.length,1);
  assert.equal(items.find(i=>i.id==='keep').price,88);
  assert.equal(items.find(i=>i.id==='edit').price,30);
  assert.ok(!items.some(i=>i.id==='old'));
});

test('商城批量导入最终写入前再次核对同名命中的商品编号',async()=>{
  const {items,prompts,notices}=await importWithChange(b=>{
    const save = b.saveXeno.bind(b);
    b.saveXeno = update=>{
      b.settings.xeno.items.find(i=>i.id==='edit').id='another';
      return save(update);
    };
  });
  assert.equal(prompts.length,1);
  assert.match(notices[0],/重新预检并确认/);
  assert.deepEqual(items.map(i=>i.id),['old','keep','another']);
  assert.equal(items.find(i=>i.id==='another').price,500);
});

test('商城永久下架拒绝购买、穿戴、绑定和切聊后的旧确认，保持原确认时正常删除', async()=>{
  for (const [label,change] of [
    ['购买',({b,id})=>b.buyXenoItem(id)],
    ['穿戴',({act,id})=>act('equipItem',{targetKey:'小晴',itemId:id})],
    ['音色',({act,id})=>act('saveItem',{id,voiceRole:'测试音色'})],
    ['配图',({b,id})=>b.xenoImages.set('item:'+id,'data:image/png;base64,QQ==')],
    ['切聊',({b})=>{b.activeChatKey='card:a|B';}],
    ['切回',({b})=>{b.xenoChatEpoch=20;}],
    ['正常下架',null]
  ]) {
    const pending = pendingWardrobeAction('delete-mall-item',({xenoAct},targetKey)=>{
      if (label==='购买') xenoAct('saveItem',{id:'outer',owned:false,price:1});
      if (!change) xenoAct('equipItem',{targetKey,itemId:'outer'});
      return 'outer';
    });
    const {b,id,notices,finish} = pending, images=[];
    b.persistXenoImage = async (...args)=>images.push(args);
    b.settings.chat.wallet.balance=10;
    b.settings.xeno.freeShop=false;
    if (change) await change(pending);
    const before = b.getState();
    await finish(true);
    if (change) {
      assert.match(notices[0],/重新确认删除/,label);
      assert.deepEqual(b.getState(),before,label);
      assert.deepEqual(images,[],label);
    } else {
      assert.deepEqual(notices,[]);
      assert.ok(!b.settings.xeno.items.some(i=>i.id===id));
      assert.deepEqual(b.settings.xeno.protagonist.livingMount.layers,[]);
      assert.deepEqual(images,[['item:'+id,'']]);
      assert.deepEqual(b.settings.chat.wallet,before.chat.wallet);
    }
  }
});

test('衣柜和商城初始商品均有删除入口；取消不改数据，确认后删除', async () => {
  for (const [app, action] of [[wardrobeApp, 'delete-wardrobe-item'], [mallApp, 'delete-mall-item']]) {
    const b = backendFixture(), listeners = new Map();
    const item = b.settings.xeno.items.find(item => item.category === 'skin_suit');
    item.owned = true;
    const doc = {activeElement: null, addEventListener() {}, createElement: () => root};
    const root = {dataset: {}, ownerDocument: doc, scrollTop: 0, contains: el => !!el,
      querySelectorAll: () => [], querySelector: () => null,
      addEventListener(type, handler) {if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(handler);}};
    let confirmed = false;
    const view = app({api: {getState: () => b.settings, statusVisit:b.api().statusVisit, subscribe: () => () => {},
      xenoAct: (action, input) => b.xenoAct(action, input)}, doc, win: {AbortController},
      confirm: async () => confirmed, notify() {}});
    assert.ok(root.innerHTML.includes(`data-action="${action}" data-id="${item.id}"`));
    const click = async () => {
      const target = {dataset: {action, id: item.id}, matches: () => false,
        closest: selector => selector === '[data-action]' ? target : null};
      for (const fn of listeners.get('click')) fn({target, preventDefault() {}});
      await new Promise(resolve => setImmediate(resolve));
    };
    await click(); assert.ok(b.settings.xeno.items.some(i => i.id === item.id));
    assert.equal(b.settings.xeno.items.find(i => i.id === item.id).owned, true);
    confirmed = true; await click();
    const listing = b.settings.xeno.items.find(i => i.id === item.id);
    if (app === wardrobeApp) {
      assert.equal(listing.listed, true);
      assert.equal(listing.owned, false);
    } else assert.equal(listing, undefined);
    view.dispose();
  }
});

test('购买后丢弃只解除持有和穿戴，商品与预览保留，旧快照不再穿戴，可按原价重购', () => {
  const b = backendFixture(), images = [];
  b.persistXenoImage = async (...args) => images.push(args);
  b.settings.chat.wallet.balance = 5000;
  b.settings.xeno.freeShop = false;
  b.xenoAct('stockItem', {id:'stock:coat', name:'红外套', category:'apparel', slot:'outerwear', price:300});
  b.buyXenoItem('stock:coat', {equipTargetKey:'__protagonist__'});
  const snapshot = extractXenoSession(b.settings.xeno);
  const previous = structuredClone(b.settings.xeno.items.find(i => i.id === 'stock:coat'));
  images.length = 0;
  b.xenoAct('discardWardrobeItem', {itemId:'stock:coat'});
  const reloaded = normalizeXeno(JSON.parse(JSON.stringify(b.settings.xeno)));
  assert.deepEqual(reloaded.items.find(i => i.id === previous.id), {...previous, owned:false});
  assert.equal(reloaded.deletedItemIds.includes(previous.id), false);
  assert.deepEqual(images, []);
  assert.equal(b.settings.chat.wallet.balance, 4700);
  assert.equal(mergeXenoSession(reloaded, snapshot).protagonist.outfit.outerwearItemId, '');
  b.buyXenoItem(previous.id);
  assert.equal(b.settings.chat.wallet.balance, 4400);
  assert.equal(b.settings.xeno.items.find(i => i.id === previous.id).owned, true);
});

test('删除自制服饰后清理穿戴；已删除的剧情制作记录不重复入柜', () => {
  const b = backendFixture();
  b.xenoAct('registerItem', {name: '旅行外套', id: 'coat:delete', category: 'apparel', slot: 'outerwear'});
  b.settings.xeno = xenoEquipItem(b.settings.xeno, {itemId: 'coat:delete'});
  b.xenoAct('discardWardrobeItem', {itemId: 'coat:delete'});
  assert.equal(b.settings.xeno.protagonist.outfit.outerwearItemId, '');
  assert.equal(b.settings.xeno.protagonist.outfit.outerwear, '无');
  b.applyXenoFloorReply(1,0,command());
  assert.ok(!b.settings.xeno.items.some(i=>i.name==='星霜'));
});

test('同人Tag随商品导入保存，仅随有效身体输出；商品图与形态图去除质量词，保留cosplay括号', async () => {
  const b = backendFixture();
  b.xenoAct('stockItem', {...itemInput, category: 'flesh_ring', price: 800, id: 'fan:body',
    fanwork: true, cosplayCharacter: 'hatsune_miku (cosplay)',
    drawPrompt: 'masterpiece, best quality, silver hair, very aesthetic, absurdres'});
  const item = b.settings.xeno.items.find(item => item.id === 'fan:body');
  assert.equal(item.drawPrompt, 'hatsune miku (cosplay), silver hair');
  b.xenoAct('importItems', {items: [JSON.parse(JSON.stringify(item))]});
  b.settings.xeno.items.find(i => i.id === item.id).owned = true;
  b.settings.xeno = xenoEquipItem(b.settings.xeno, {itemId: item.id, mode: 'forward'});
  assert.doesNotMatch(buildEntityPortraitPrompt(b.settings.xeno, b.settings.xeno.protagonist).prompt, /cosplay/);
  b.settings.xeno = xenoUpdateMountOption(b.settings.xeno, {itemId: item.id, patch: {fleshExtendMode: 'backward'}});
  const portrait = buildEntityPortraitPrompt(b.settings.xeno, b.settings.xeno.protagonist).prompt;
  assert.match(portrait, /hatsune miku \(cosplay\)/);
  assert.doesNotMatch(portrait, /masterpiece|best quality|aesthetic|absurdres/);
  assert.equal(normalizeCharacterDrawPrompt('1girl, hatsune miku (cosplay)'), '1girl, hatsune miku (cosplay)');
  assert.equal(stripQualityDrawTags('{masterpiece}, 1.2::best quality::, detailed eyes, hatsune miku (cosplay)'), 'detailed eyes, hatsune miku (cosplay)');
  let submitted;
  b.settings.draw.styles = [{id: 'test', artist: 'artist:test', positive: 'masterpiece, best quality, soft lighting'}];
  b.settings.draw.activeStyle = 'test';
  const ctx = {api: {drawReady: () => true, getState: () => b.settings,
    async generateImage(input) {submitted = input.prompt; throw Error('captured');}}};
  await assert.rejects(generateItemPreview(ctx, item), /captured/);
  assert.match(submitted, /artist:test, soft lighting/);
  assert.match(submitted, /hatsune miku \(cosplay\)/);
  assert.doesNotMatch(submitted, /masterpiece|best quality|high quality/);
});

test('自制装备直接入柜且不上架；属性经编辑、JSON导入及替换进货后保留', () => {
  const b = backendFixture(), balance = b.settings.chat.wallet.balance;
  b.settings.voicePool = [{engine: 'fish', voice: 'voice1', name: '音色', model: 'model1', language: 'zh'}];
  b.xenoAct('registerItem', {...itemInput, id: 'crafted:manual', forwardExtension: '按本件结构', lowerBodyDescription: '完整覆盖',
    voiceRole: 'pool:fish:voice1:音色', source: 'shop', owned: false, listed: true, price: 9000});
  let item = b.settings.xeno.items.find(item => item.id === 'crafted:manual');
  assert.equal(item.owned, true); assert.equal(item.source, 'crafted'); assert.equal(item.listed, false); assert.equal(item.price, 0);
  assert.match(item.voiceRole, /^voice:/); assert.equal(JSON.parse(item.voiceRole.slice(6)).model, 'model1');
  b.settings.voicePool = [];
  b.xenoAct('saveItem', {id: item.id, abilities: '夜视与轻身', abilityConditions: '穿戴且主动使用'});
  item = b.settings.xeno.items.find(row => row.id === item.id);
  const imported = normalizeCatalogItem(JSON.parse(JSON.stringify(item)));
  assert.equal(imported.lowerBodyDescription, '完整覆盖'); assert.equal(imported.abilities, '夜视与轻身');
  b.xenoAct('importItems', {items: [{id: 'new-stock', category: 'skin_suit', name: '新商品'}], replaceRestock: true});
  assert.ok(b.settings.xeno.items.find(row => row.id === item.id)?.owned);
  assert.equal(b.settings.chat.wallet.balance, balance);
});

test('女性结构覆盖男性本体；保留内层、关闭本层及脱下可恢复原来源', () => {
  let state = xenoRegisterItem(base(), {...itemInput, id: 'female'});
  state = xenoEquipItem(state, {itemId: 'female'});
  assert.equal(effectiveEntityView(state, state.protagonist).gender, '女');
  assert.equal(resolveWear(state, state.protagonist).lowerBodyType, 'female');
  const portrait = buildEntityPortraitPrompt(state, state.protagonist).prompt;
  assert.doesNotMatch(portrait, /futanari/);
  assert.equal(state.protagonist.gender, '男');
  state = xenoUpdateMountOption(state, {itemId: 'female', patch: {skinOrganOut: false}});
  assert.equal(resolveWear(state, state.protagonist).organ, null);
  assert.equal(effectiveEntityView(state, state.protagonist).gender, '扶她');
  state = xenoUnequipSlot(state, {slot: 'all'});
  assert.equal(effectiveEntityView(state, state.protagonist).gender, '男');
  state.items.find(item => item.id === 'female').lowerBodyMode = 'preserve';
  state = xenoEquipItem(state, {itemId: 'female'});
  assert.equal(resolveWear(state, state.protagonist).organ, null);
});

test('女性肉躯仅前方生效时提供女性结构；后方、部位开关和多层来源相互独立', () => {
  let state = xenoRegisterItem(base(), {...itemInput, id: 'skin'});
  state = xenoRegisterItem(state, {...itemInput, category: 'flesh_ring', name: '白露', id: 'ring', lowerBodyType: 'dual'});
  state = xenoEquipItem(state, {itemId: 'skin'});
  state = xenoEquipItem(state, {itemId: 'ring', mode: 'backward'});
  assert.equal(resolveWear(state, state.protagonist).organ.itemId, 'skin');
  assert.equal(resolveWear(state, state.protagonist).body.itemId, 'ring');
  state = xenoUpdateMountOption(state, {itemId: 'ring', patch: {fleshForwardEnabled: true}});
  assert.equal(resolveWear(state, state.protagonist).lowerBodyType, 'dual');
  state.items.find(item => item.id === 'ring').lowerBodyType = 'female';
  assert.equal(effectiveEntityView(state, state.protagonist).gender, '女');
  state = xenoUpdateMountOption(state, {itemId: 'ring', patch: {organOut: false}});
  assert.equal(resolveWear(state, state.protagonist).organ.itemId, 'skin');
  state = xenoUpdateMountOption(state, {itemId: 'ring', patch: {fleshBackwardEnabled: false, organOut: true}});
  assert.equal(resolveWear(state, state.protagonist).body.itemId, 'skin');
  assert.equal(resolveWear(state, state.protagonist).organ.itemId, 'ring');
});

test('旧装备保留兼容语义；明确女性结构不会在形态图中继续携带冲突标签', () => {
  const old = normalizeCatalogItem({id: 'old', name: '旧装备', category: 'skin_suit', owned: true});
  assert.equal(old.gender, '扶她'); assert.equal(old.lowerBodyMode, 'legacy');
  const state = xenoEquipItem(xenoRegisterItem(base(), {...itemInput, id: 'female', drawPrompt: 'silver hair, futanari, penis, blue eyes'}), {itemId: 'female'});
  assert.doesNotMatch(buildEntityPortraitPrompt(state, state.protagonist).prompt, /futanari|penis/);
  state.possession.active = true; state.possession.organSync = true;
  assert.doesNotMatch(buildEntityPortraitPrompt(state, state.protagonist).prompt, /futanari/);
});

test('能力与限制仅由实际穿戴装备提供；内外层都记录，脱下后停止注入', () => {
  let state = xenoRegisterItem(base(), {...itemInput, id: 'female'});
  assert.equal(effectiveEntityView(state, state.protagonist).equipmentAbilities, '');
  state = xenoEquipItem(state, {itemId: 'female'});
  assert.match(effectiveEntityView(state, state.protagonist).equipmentAbilities, /夜视.*低光/s);
  assert.match(xenoPromptPlan(state).map(row => row.text).join('\n'), /仅低光环境；不提供透视/);
  state = xenoUnequipSlot(state, {slot: 'all'});
  assert.equal(effectiveEntityView(state, state.protagonist).equipmentAbilities, '');
  assert.doesNotMatch(xenoPromptPlan(state).map(row => row.text).join('\n'), /仅低光环境；不提供透视/);
});

test('旧回复中的制作、购买和穿戴指令在收到、重放、编辑与删楼时都不执行', () => {
  const b=backendFixture(), balance=b.settings.chat.wallet.balance;
  const before = b.settings.xeno.items.map(i=>[i.id,i.owned]);
  const text=command(undefined,[
    {action:'equip',target:'主角',query:'星霜',evidence:'你穿上了星霜。'},
    {action:'buy',target:'主角',itemId:before[0][0]}
  ]);
  b.settings.xeno.autoWardrobe=true;
  const unchanged = ()=>{
    assert.deepEqual(b.settings.xeno.items.map(i=>[i.id,i.owned]),before);
    assert.deepEqual(b.settings.xeno.protagonist.livingMount.layers,[]);
    assert.equal(b.settings.chat.wallet.balance,balance);
  };
  b.applyXenoFloorReply(2,0,text); unchanged();
  b.applyXenoFloorReply(2,0,text); unchanged();
  b.rollbackXenoOnSwipe(2,1,text); unchanged();
  b.rollbackXenoOnEdit(2,1,'花园休息。'); unchanged();
  b.rollbackXenoOnDelete(2); unchanged();
});

test('商城工作台保存明确身体类型与特殊能力，保留原 user→assistant→system 顺序', async () => {
  const s = freshState(); let sent;
  const backend = {emit() {}, cardState: () => s, generateText: async (ctx, request) => {
    sent = request.prompt;
    return '<skin_suit_design name="星霜">\n[身体类型]：女\n[下体处理]：replace\n[下体类型]：female\n[下体设定]：按自身结构覆盖\n[特殊能力]：夜视\n[能力生效条件]：仅低光环境\n[生理构造]：女性结构\n[生图提示词]：silver hair\n</skin_suit_design>';
  }, saveXeno(update) {s.xeno = normalizeXeno(update(s.xeno));}};
  const host = createXenoHost({backend, context: () => ({}), settings: () => s});
  const item = await host.mallRestock({category: 'skin_suit', text: '女性装备，附带夜视能力', gender: '女'});
  assert.equal(item.gender, '女'); assert.equal(item.lowerBodyType, 'female');
  assert.equal(item.abilities, '夜视'); assert.equal(item.abilityConditions, '仅低光环境');
  assert.equal(item.owned, false); assert.equal(item.listed, true);
  assert.deepEqual(sent.slice(0, 3).map(row => row.role), ['user', 'assistant', 'system']);
});

test('助手可登记自制装备；编辑界面具备完整结构字段并保存为已拥有', async () => {
  const b = backendFixture(), tools = createAssistantTools({backend: {api: () => ({xenoAct: b.xenoAct.bind(b)})}, settings: () => b.settings});
  const created = await tools.execute({id: 'a', name: 'wardrobeCreate', args: [itemInput]});
  assert.equal(created.owned, true); assert.equal(created.abilities, itemInput.abilities);
  const html = itemStructureFields({...itemInput, abilities: '<script>bad()</script>'});
  assert.match(html, /data-item="gender"/); assert.match(html, /data-item="abilityConditions"/);
  assert.doesNotMatch(html, /<script>/);
  let handler, content, captured;
  const values = {...itemInput, category: 'skin_suit', shortName: '星霜', slot: 'outerwear', lowerBodyType: 'auto'};
  const ctx = {api: {getState: () => b.settings, xenoAct(action, value) {captured = {action, value};}},
    dialog(title, html) {content = html; return {body: {addEventListener(event, fn) {if (event === 'click') handler = fn;},
      querySelector(selector) {const key = selector.match(/data-item="([^"]+)"/)?.[1]; return {value: values[key] || ''};}}, close() {}};}, notify() {}};
  openItemEditor(ctx);
  handler({target: {closest: selector => selector === '[data-editor-save]' ? {} : null}});
  assert.equal(captured.action, 'registerItem'); assert.equal(captured.value.gender, '女');
  assert.equal(captured.value.abilities, itemInput.abilities); assert.match(content, /收入衣柜/);
});

test('商品图实际提交的提示词遵循指定结构，过滤画风中的冲突标签，男性备用提示词正确', async () => {
  const s = freshState(); s.draw.styles[0].positive = 'futanari, best quality';
  let prompt;
  const ctx = {api: {drawReady: () => true, getState: () => s, generateImage: async input => {
    prompt = input.prompt; throw Error('captured');
  }}};
  const female = normalizeCatalogItem({...itemInput, drawPrompt: 'silver hair, penis', lowerBodyType: 'female'});
  await assert.rejects(generateItemPreview(ctx, female), /captured/);
  assert.match(prompt, /silver hair/); assert.doesNotMatch(prompt, /futanari|penis/);
  await assert.rejects(generateItemPreview(ctx, normalizeCatalogItem({...itemInput, gender: '男'})), /captured/);
  assert.match(prompt, /1boy/); assert.doesNotMatch(prompt, /1girl/);
});

test('手动进货保留完整设定和永久音色；强制未购买上架，实际购买后才入柜扣款', () => {
  const b = backendFixture();
  b.settings.chat.wallet.balance = 5000;
  b.settings.voicePool = [{engine: 'fish', voice: 'voice1', name: '音色', model: 'model1', language: 'zh'}];
  const details = {...itemInput, id: 'manual-stock', price: 1800, voiceRole: 'pool:fish:voice1:音色',
    lowerBodyDescription: '完整覆盖', appearance: '银发', bodyBuild: '修长', physiology: '与本件结构一致',
    ringAppearance: '静息设定', forwardExtension: '前方设定', backwardExtension: '后方设定',
    summary: '手动简介', drawPrompt: 'silver hair', rawDesign: '直接填写，无需 XML'};
  b.xenoAct('stockItem', {...details, owned: true, listed: false, source: 'crafted', slot: 'accessories',
    storyPurchaseId: 'old-purchase', storyCraftId: 'old-craft', sourceTargetName: '旧目标'});
  let item = b.settings.xeno.items.find(row => row.id === details.id);
  assert.equal(item.owned, false); assert.equal(item.listed, true); assert.equal(item.source, 'restock');
  assert.equal(item.slot, 'skin_suit'); assert.equal(item.storyPurchaseId, ''); assert.equal(item.storyCraftId, '');
  assert.equal(item.sourceTargetName, ''); assert.equal(b.settings.chat.wallet.balance, 5000);
  for (const key of Object.keys(details).filter(key => key !== 'voiceRole')) assert.equal(item[key], details[key], key);
  assert.match(item.voiceRole, /^voice:/); assert.equal(JSON.parse(item.voiceRole.slice(6)).model, 'model1');
  assert.throws(() => b.xenoAct('equipItem', {itemId: item.id}), /先购买/);
  b.settings.voicePool = [];
  b.xenoAct('saveItem', {id: item.id, summary: '修改简介'});
  assert.equal(b.settings.xeno.items.find(row => row.id === item.id).voiceRole, item.voiceRole);
  b.buyXenoItem(item.id);
  item = b.settings.xeno.items.find(row => row.id === item.id);
  assert.equal(item.owned, true); assert.equal(b.settings.chat.wallet.balance, 3200);
  b.buyXenoItem(item.id);
  assert.equal(b.settings.chat.wallet.balance, 3200);
  const restored = normalizeXeno(JSON.parse(JSON.stringify(b.settings.xeno))).items.find(row => row.id === item.id);
  assert.equal(restored.abilities, details.abilities); assert.equal(restored.lowerBodyDescription, details.lowerBodyDescription);
  for (const [category, slot, effectKind] of [['flesh_ring', 'flesh_ring', ''], ['apparel', 'accessories', ''], ['consumable', 'consumable', 'cognition']]) {
    b.xenoAct('stockItem', {name: category, id: category, category, slot, effectKind, price: 0});
    const stocked = b.settings.xeno.items.find(row => row.id === category);
    assert.equal(stocked.slot, slot); assert.equal(stocked.price, 0); assert.equal(stocked.owned, false);
    assert.equal(stocked.gender, '');
  }
});

test('手动进货拒绝缺失或非法价格、分类、槽位、道具效果、重复编号和满目录，失败不写入', () => {
  const b = backendFixture(), original = structuredClone(b.settings);
  const valid = {...itemInput, id: 'valid-stock', price: 0};
  for (const patch of [
    {name: ''}, {name: 'a'.repeat(161)}, {category: 'unknown'}, {category: 'apparel', slot: 'skin_suit'},
    {category: 'consumable', effectKind: 'custom-script'},
    ...[undefined, null, '', '1200', NaN, Infinity, -1, 1000000, 1.5].map(price => ({price})),
    {id: b.settings.xeno.items[0].id}
  ]) {
    assert.throws(() => b.xenoAct('stockItem', {...valid, ...patch}));
    assert.deepEqual(b.settings, original);
  }
  b.settings.xeno.items.push(...Array.from({length: 200}, (_, index) => normalizeCatalogItem({id: 'extra-' + index})));
  const full = structuredClone(b.settings);
  assert.throws(() => b.xenoAct('stockItem', valid), /目录已满/);
  assert.deepEqual(b.settings, full);
});

test('手动录入表单校验后直接持久上架，取消不保存，全程不调用设计或绘图接口', () => {
  const b = backendFixture(), handlers = {}, errors = [], calls = [];
  let content, closed = false, saved;
  const values = {...itemInput, price: '1800', category: 'skin_suit', slot: 'outerwear', fanwork: true, cosplayCharacter: 'hatsune_miku'};
  const effectBlock = {hidden: true};
  const api = new Proxy({getState: () => b.settings, xenoAct(action, value) {
    calls.push(action); return b.xenoAct(action, value);
  }}, {get(target, name) {
    if (name in target) return target[name];
    throw Error('手动录入不应访问额外接口：' + String(name));
  }});
  const ctx = {api, dialog(title, html) {
    assert.equal(title, '手动录入商品'); content = html;
    return {body: {addEventListener(type, handler) {handlers[type] = handler;},
      querySelector(selector) {
        if (selector === '[data-item-consumable]') return effectBlock;
        if (selector === '[data-item-fanwork]') return {checked: values.fanwork};
        const key = selector.match(/data-item="([^"]+)"/)?.[1]; return {value: values[key] ?? ''};
      }}, close() {closed = true;}};
  }, notify(text, options) {if (options?.error) errors.push(text);}};
  const click = selector => handlers.click({target: {closest: candidate => candidate === selector ? {} : null}});
  openItemEditor(ctx, {destination: 'mall', onSaved(value) {saved = value;}});
  assert.match(content, /直接上架/); assert.match(content, /value="consumable"/);
  for (const price of ['', '-1', '1.5', '1000000', 'NaN']) {
    values.price = price; click('[data-editor-save]');
    assert.equal(closed, false); assert.equal(calls.length, 0);
  }
  values.price = '1800'; values.name = ''; click('[data-editor-save]');
  assert.equal(calls.length, 0); assert.equal(errors.length, 6);
  values.name = '手动披风'; values.category = 'apparel'; values.slot = 'accessories';
  handlers.change({target: {dataset: {item: 'category'}, value: 'consumable'}});
  assert.equal(effectBlock.hidden, false);
  handlers.change({target: {dataset: {item: 'category'}, value: 'apparel'}});
  assert.equal(effectBlock.hidden, true);
  click('[data-editor-save]');
  assert.deepEqual(calls, ['stockItem']); assert.equal(closed, true); assert.equal(saved.category, 'apparel');
  const item = b.settings.xeno.items.find(row => row.id === saved.id);
  assert.equal(item.price, 1800); assert.equal(item.owned, false); assert.equal(item.listed, true);
  assert.equal(item.abilities, itemInput.abilities); assert.equal(item.slot, 'accessories');
  const count = b.settings.xeno.items.length;
  openItemEditor(ctx, {destination: 'mall'}); click('[data-editor-close]');
  assert.equal(b.settings.xeno.items.length, count); assert.deepEqual(calls, ['stockItem']);
});

test('小此按已给定资料直接录入复用手动上架，不调用设计工作台或绘图', async () => {
  const b = backendFixture();
  const tools = createAssistantTools({backend: {api: () => ({xenoAct: b.xenoAct.bind(b)})}, settings: () => b.settings,
    hosts: () => ({mallRestock() {assert.fail('不应调用设计模型');}, mallPicture() {assert.fail('不应调用生图');}})});
  assert.ok((await tools.execute({id: 'list', name: 'phone.tools', args: ['mall']})).some(row => row.name === 'mallCreate'));
  const item = await tools.execute({id: 'direct', name: 'mallCreate', args: [{...itemInput, price: 1200}]});
  assert.equal(item.owned, false); assert.equal(item.listed, true); assert.equal(item.price, 1200);
  assert.equal(item.abilities, itemInput.abilities); assert.ok(b.settings.xeno.items.find(row => row.id === item.id));
});

test('角色提示词与肉棒提示词分离：角色提示词一律不含 futanari，肉棒提示词固定以 futanari 开头并按前后延展独立生效', async () => {
  const state0 = base();
  state0.protagonist.gender = '女';
  for (const builtin of state0.items.filter(i => ['skin_suit', 'flesh_ring'].includes(i.category))) {
    assert.doesNotMatch(builtin.drawPrompt, /\bfutanari\b/i);
    assert.match(builtin.organDrawPrompt, /^futanari\b/i);
  }
  const split = splitItemDrawPrompts({
    category: 'flesh_ring',
    gender: '扶她',
    drawPrompt: '1girl, solo, futanari, silver hair, red eyes, huge penis, erection, testicles, dripping precum'
  });
  assert.equal(split.drawPrompt, '1girl, solo, silver hair, red eyes');
  assert.equal(split.organDrawPrompt, 'futanari, huge penis, erection, testicles, dripping precum');

  let state = xenoRegisterItem(state0, {
    id: 'ring_sep',
    name: '赤魇肉躯环',
    category: 'flesh_ring',
    gender: '扶她',
    lowerBodyMode: 'replace',
    lowerBodyType: 'dual',
    forwardExtension: '向前方重构紫黑巨根',
    backwardExtension: '向后方蔓延重构银发红瞳躯体',
    drawPrompt: '1girl, futanari, silver hair, crimson eyes, huge breasts',
    organDrawPrompt: 'huge penis, thick veins, glans, testicles'
  });
  const ringItem = state.items.find(i => i.id === 'ring_sep');
  assert.equal(ringItem.drawPrompt, '1girl, silver hair, crimson eyes, huge breasts');
  assert.equal(ringItem.organDrawPrompt, 'futanari, huge penis, thick veins, glans, testicles');

  // 1. 仅开启前方延展：只输出肉棒提示词（固定含 futanari），不输出后方角色身体提示词
  state = xenoEquipItem(state, {itemId: 'ring_sep', mode: 'forward'});
  let prompt = buildEntityPortraitPrompt(state, state.protagonist).prompt;
  assert.match(prompt, /futanari, huge penis, thick veins/);
  assert.doesNotMatch(prompt, /silver hair/);

  // 2. 仅开启后方延展（关闭前方延展）：只输出角色提示词，不含肉棒提示词与 futanari
  state = xenoUpdateMountOption(state, {itemId: 'ring_sep', patch: {fleshForwardEnabled: false, fleshBackwardEnabled: true}});
  prompt = buildEntityPortraitPrompt(state, state.protagonist).prompt;
  assert.match(prompt, /silver hair, crimson eyes/);
  assert.doesNotMatch(prompt, /futanari|huge penis/);

  // 3. 前后同时开启：同时包含角色提示词与固定 futanari 的肉棒提示词
  state = xenoUpdateMountOption(state, {itemId: 'ring_sep', patch: {fleshForwardEnabled: true, fleshBackwardEnabled: true}});
  prompt = buildEntityPortraitPrompt(state, state.protagonist).prompt;
  assert.match(prompt, /silver hair, crimson eyes/);
  assert.match(prompt, /futanari, huge penis, thick veins/);

  // 4. 商品图生成同样合并不含 futanari 的角色提示词与固定含 futanari 的肉棒提示词
  const s = freshState();
  let capturedPrompt = '';
  const ctx = {api: {drawReady: () => true, getState: () => s, generateImage: async input => {
    capturedPrompt = input.prompt; throw Error('captured');
  }}};
  await assert.rejects(generateItemPreview(ctx, ringItem), /captured/);
  assert.match(capturedPrompt, /silver hair, crimson eyes/);
  assert.match(capturedPrompt, /futanari, huge penis, thick veins/);
});

test('手动进货支持整段提示词与设定智能识别导入（XML、标签块、中英混合大段提示词自动拆分字段与肉棒提示词）', () => {
  const fullBlock = `<flesh_ring_design name="【圣洁修女·凝缩肉躯环】">
简称：修女肉躯
价格：2600
[身体类型]：扶她
[下体处理]：replace
[下体类型]：dual
[静息环体外观]：乳白色温热肉环，内壁布满圣纹肉褶。
[前方延展·器官重构]：向前方增殖重构出 32cm 白皙青筋扶她巨根与饱满玉囊。
[后方延展·躯体重构]：向后方全身蔓延包裹，重构为银发蓝瞳、丰乳肥臀的圣洁修女躯体。
[特殊能力]：圣洁伪装：穿戴期间周围人自动忽略其异样。
[能力生效条件]：后方延展开启时生效。
[角色生图提示词 (Character Prompt)]：(1girl, solo, futanari, nun, white habit, silver hair, blue eyes, huge breasts, wide hips)
[肉棒生图提示词 (Penis Prompt)]：(huge penis, thick shaft, veins, glans, large testicles, dripping precum)
</flesh_ring_design>`;

  const parsed = parseItemTextBlock(fullBlock);
  assert.equal(parsed.category, 'flesh_ring');
  assert.equal(parsed.name, '【圣洁修女·凝缩肉躯环】');
  assert.equal(parsed.shortName, '修女肉躯');
  assert.equal(parsed.price, 2600);
  assert.equal(parsed.gender, '扶她');
  assert.match(parsed.ringAppearance, /乳白色温热肉环/);
  assert.match(parsed.forwardExtension, /32cm 白皙青筋/);
  assert.match(parsed.backwardExtension, /银发蓝瞳/);
  assert.equal(parsed.drawPrompt, '1girl, solo, nun, white habit, silver hair, blue eyes, huge breasts, wide hips');
  assert.equal(parsed.organDrawPrompt, 'futanari, huge penis, thick shaft, veins, glans, large testicles, dripping precum');

  // 测试无标签中英混合大段提示词也能自动识别名称、分类、价格并分离角色/肉棒提示词
  const freeformBlock = `【深渊魅魔·活体皮躯】 售价1980元
白发金瞳的丰满魅魔活体皮躯，身高172cm，J罩杯爆乳与蜜桃臀，胯下生长着粗壮扶她肉棒与饱满玉囊。
1girl, solo, futanari, demon girl, white hair, golden eyes, horns, huge breasts, wide hips, huge penis, erection, veins, testicles`;
  const freeParsed = parseItemTextBlock(freeformBlock);
  assert.equal(freeParsed.category, 'skin_suit');
  assert.equal(freeParsed.name, '【深渊魅魔·活体皮躯】');
  assert.equal(freeParsed.price, 1980);
  assert.equal(freeParsed.drawPrompt, '1girl, solo, demon girl, white hair, golden eyes, horns, huge breasts, wide hips');
  assert.equal(freeParsed.organDrawPrompt, 'futanari, huge penis, erection, veins, testicles');

  // 测试手动录入弹窗粘贴整段内容后点击智能识别或直接保存均可准确导入
  const b = backendFixture(), handlers = {};
  const fields = {smartInput: fullBlock, category: 'apparel', slot: 'outerwear', price: '0'};
  const ctx = {
    api: {getState: () => b.settings, xenoAct: b.xenoAct.bind(b)},
    dialog(_title, _html) {
      return {
        body: {
          addEventListener(type, fn) {handlers[type] = fn;},
          querySelector(selector) {
            if (selector === '[data-item-consumable]') return {hidden: true};
            const key = selector.match(/data-item="([^"]+)"/)?.[1];
            if (!key) return null;
            return {
              get value() {return fields[key] ?? '';},
              set value(v) {fields[key] = String(v);}
            };
          }
        },
        close() {}
      };
    },
    notify() {}
  };
  openItemEditor(ctx, {destination: 'mall'});
  handlers.click({target: {closest: sel => sel === '[data-editor-smart-parse]' ? {} : null}});
  assert.equal(fields.name, '【圣洁修女·凝缩肉躯环】');
  assert.equal(fields.category, 'flesh_ring');
  assert.equal(fields.price, '2600');
  assert.equal(fields.drawPrompt, '1girl, solo, nun, white habit, silver hair, blue eyes, huge breasts, wide hips');
  assert.equal(fields.organDrawPrompt, 'futanari, huge penis, thick shaft, veins, glans, large testicles, dripping precum');
  handlers.click({target: {closest: sel => sel === '[data-editor-save]' ? {} : null}});
  const stocked = b.settings.xeno.items.find(i => i.name === '【圣洁修女·凝缩肉躯环】');
  assert.ok(stocked);
  assert.equal(stocked.price, 2600);
  assert.equal(stocked.drawPrompt, '1girl, solo, nun, white habit, silver hair, blue eyes, huge breasts, wide hips');
  assert.equal(stocked.organDrawPrompt, 'futanari, huge penis, thick shaft, veins, glans, large testicles, dripping precum');
});

test('购物商城悬轨陈列选购提示词（mallShop）只在正文涉及选购时提供，不再自动注入上次购买', () => {
  const b = backendFixture();
  b.settings.chat.wallet.balance = 5000;
  const shopEntry = b.settings.xeno.presets[0].entries.find(e => e.id === 'mallShop');
  assert.ok(shopEntry);
  assert.equal(shopEntry.scope, 'story');
  assert.match(shopEntry.text, /自动化机械传输滑轨/);
  assert.match(shopEntry.text, /急停晃动惯性/);

  // 未触发商城选购时不常驻注入
  const idlePlan = xenoPromptPlan(b.settings.xeno, null, {input: '今天去散步'});
  const idleRules = idlePlan.find(p => p.key === 'sttts.entry.xeno-rules')?.text || '';
  assert.doesNotMatch(idleRules, /自动化机械传输滑轨/);

  const unowned = b.settings.xeno.items.find(i => !i.owned && i.listed !== false);
  b.buyXenoItem(unowned.id);
  const text = input=>xenoPromptPlan(b.settings.xeno,null,{input}).map(e=>e.text).join('\n');
  assert.doesNotMatch(text('继续'),/自动化机械传输滑轨|本轮强制执行指令/);
  assert.match(text('去商城选购'),/自动化机械传输滑轨/);
});

test('即使正文明确描述已穿脱或要求换装，也沿用玩家搭配', () => {
  const b=backendFixture();
  b.xenoAct('registerItem',{name:'红外套',id:'coat:clause',category:'apparel',slot:'outerwear'});
  b.applyXenoFloorReply(1,0,'你披上了红外套。');
  assert.equal(b.settings.xeno.protagonist.outfit.outerwearItemId,'');
  b.xenoAct('equipItem',{itemId:'coat:clause'});
  b.applyXenoFloorReply(2,0,'你脱下了红外套。');
  assert.equal(b.settings.xeno.protagonist.outfit.outerwearItemId,'coat:clause');
});

test('读取衣物审查框只在确认后写入选定目录，手改字段和取消均生效', () => {
  const xml = '<apparel_design name="披肩">\n[服饰槽位]：outerwear\n[生图提示词]：green cape\n</apparel_design>';
  for (const destination of ['cancel', 'stale', 'wardrobe', 'mall']) {
    const b = backendFixture(), count = b.settings.xeno.items.length, fields = {
      smartInput:xml, rawDesign:xml, name:'雨夜披肩', category:'apparel', slot:'outerwear', price:'18', drawPrompt:'green cape, embroidery'
    };
    let onClick, closed, message;
    const ctx = {api:{getState:() => b.settings, xenoAct:b.xenoAct.bind(b)}, notify:text => {message = text;},
      dialog(title, html) {
        assert.match(title, /文本进货/); assert.match(html, /收入衣柜/); assert.match(html, /green cape/);
        return {close:value => {closed = value;}, body:{
          addEventListener(type, handler) {if (type === 'click') onClick = handler;},
          querySelector:selector => ({value:fields[selector.match(/data-item="([^"]+)"/)?.[1]] || ''})
        }};
      }};
    openItemEditor(ctx, {initialText:xml, category:'apparel', destination:'mall', validateReview(name) {
      if (destination === 'stale') throw Error('聊天已切换'); assert.equal(name, '雨夜披肩');
    }});
    assert.equal(b.settings.xeno.items.length, count);
    onClick({target:{closest: selector => selector === (destination === 'cancel' ? '[data-editor-close]' : '[data-editor-save]')
      ? {dataset:{editorSave:destination}} : null}});
    if (destination === 'cancel' || destination === 'stale') {
      assert.equal(b.settings.xeno.items.length, count);
      if (destination === 'stale') assert.match(message, /切换/); else assert.equal(closed, null);
    } else {
      assert.equal(closed, true);
      const item = b.settings.xeno.items.find(row => row.name === '雨夜披肩');
      assert.equal(item.owned, destination === 'wardrobe'); assert.equal(item.listed, destination === 'mall');
      assert.equal(item.drawPrompt, 'green cape, embroidery');
    }
  }
});

test('角色草稿按类型预选，支持审查改类，道具只在选好效果后上架', () => {
  for (const [draft, category, destination] of [
    ['skin_suit','skin_suit','wardrobe'], ['flesh_ring','flesh_ring','wardrobe'],
    ['apparel','flesh_ring','mall'], ['consumable','consumable','mall']
  ]) {
    const b = backendFixture(), count = b.settings.xeno.items.length, handlers = {}, errors = [];
    const xml = `<${draft}_design name="试验装备">\n[生图提示词]：blue silk\n</${draft}_design>`;
    const fields = {name:'试验装备', smartInput:xml, rawDesign:xml, price:'7', category:draft, drawPrompt:'blue silk'};
    const wardrobe = {};
    const ctx = {api:{getState:() => b.settings, xenoAct:b.xenoAct.bind(b)}, notify(message, options) {if (options?.error) errors.push(message);},
      dialog(_, html) {
        const choices = html.match(/<select[^>]*data-item="category"[^>]*>([\s\S]*?)<\/select>/)[1];
        for (const kind of ['skin_suit','flesh_ring','apparel','consumable']) assert.ok(choices.includes(`value="${kind}"`));
        assert.ok(choices.includes(`value="${draft}" selected`));
        return {close() {}, body:{addEventListener(type, handler) {handlers[type] = handler;}, querySelector(selector) {
          if (selector === '[data-editor-save="wardrobe"]') return wardrobe;
          return {value: fields[selector.match(/data-item="([^"]+)"/)?.[1]] || ''};
        }}};
      }};
    openItemEditor(ctx, {initialText:xml, category:draft, destination:'mall', validateReview() {}});
    fields.category = category;
    handlers.change({target:{dataset:{item:'category'}, value:category}});
    const save = where => handlers.click({target:{closest:selector => selector === '[data-editor-save]' ? {dataset:{editorSave:where}} : null}});
    assert.equal(wardrobe.hidden, category === 'consumable');
    if (category === 'consumable') {
      save('wardrobe'); save('mall'); assert.equal(b.settings.xeno.items.length, count);
      assert.deepEqual(errors, ['异构道具请使用「直接上架」','请选择道具效果后上架']);
      fields.effectKind = 'physiology';
    }
    save(destination);
    const item = b.settings.xeno.items.find(item => item.name === '试验装备');
    assert.equal(item?.category, category); assert.equal(item.slot, category);
    assert.equal(item.owned, destination === 'wardrobe'); assert.equal(item.listed, destination === 'mall');
    if (category === 'consumable') assert.equal(item.effectKind, 'physiology');
  }
});

test('衣柜与剧情使用同一份皮躯形态，结束临时变化后恢复手动身材', () => {
  const b = backendFixture();
  b.xenoAct('registerItem', {...itemInput,id:'moon',bodyBuild:'纤细',drawPrompt:'slim, blue eyes'});
  b.xenoAct('equipItem',{itemId:'moon'});
  const manual = {id:'moon',mode:'持久',chatKey:'chat:a',patch:{bodyBuild:{text:'高挑', tags:'tall'}}};
  assert.throws(()=>b.xenoAct('skinForm',{...manual,chatKey:'other'}), /聊天已切换/);
  b.xenoAct('skinForm',manual);
  const view = () => resolveWear(b.settings.xeno,b.settings.xeno.protagonist).body.item;
  assert.equal(view().bodyBuild,'高挑');
  b.applyXenoFloorReply(1,0,'<xeno_update>皮躯形态|moon|临时|-|-|健壮|athletic</xeno_update>');
  assert.equal(view().bodyBuild,'健壮');
  assert.match(view().drawPrompt,/athletic/);
  b.xenoAct('skinForm',{id:'moon',mode:'结束临时'});
  assert.equal(view().bodyBuild,'高挑');
  assert.doesNotMatch(view().drawPrompt,/athletic|slim/);
});
