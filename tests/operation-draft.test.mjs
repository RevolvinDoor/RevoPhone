import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryStore} from './helpers.mjs';
import {TTSBackend} from '../core/backend.js';
import {freshState} from '../core/state.js';
import {normalizeXenoPreset,defaultXenoPreset,stripXenoUpdate} from '../core/xeno.js';
import {LEGACY_SYNC_PROMPTS} from '../core/xeno-catalog.js';
import {storyBlocks} from '../core/story-context.js';
import {wardrobePreview} from '../core/wardrobe-sets.js';
import {appendOperationText} from '../host-tt.js';
import {openOperationReview} from '../ui/operations.js';

const hero = '__protagonist__', world = {key:'card:a',name:'世界',members:[]};
const outfit = (id,name,slot='outerwear')=>({id,name,slot,owned:true,category:'apparel',source:'restock'});
function fixture() {
  const settings = freshState();
  Object.assign(settings.xeno.protagonist,{name:'林遥',appearance:'黑发',gender:'男'});
  settings.xeno.items.push(
    {...outfit('blue','蓝色校服'),summary:'白色滚边',abilities:'夜视',abilityConditions:'仅低光下生效',rawDesign:'private raw',drawPrompt:'private tag'},
    outfit('red','红外套'),outfit('white','白风衣'),outfit('hat','小帽子','accessories'),
    {...outfit('paid','雨衣'),price:80,owned:false},
    {id:'ring',category:'flesh_ring',name:'流星',owned:true},
    {id:'skin',category:'skin_suit',name:'星霜',owned:true},
    {id:'potion',category:'consumable',name:'记忆药水',effectKind:'cognition',summary:'记住今天',owned:true});
  settings.chat.wallet.balance = 1000;
  const b = new TTSBackend({settings,library:{listPhotos:async()=>[]}});
  b.apps = new MemoryStore();
  b.chats.exportThreads=b.chats.list=b.moments.list=async()=>[];
  b.setSpace(world,{syncRoles:false}); b.activeChatKey='card:a|A';b.xenoChatEpoch=1;
  const api = b.api(), review = ()=>api.reviewOperations();
  const clear = ()=>api.discardOperations(review());
  const wear = (itemId,targetKey=hero,mode='')=>api.xenoAct('equipItem',{itemId,targetKey,mode});
  const act = (action,payload)=>api.xenoAct(action,payload);
  const brief = ()=>review().rows.map(r=>r.brief).join('\n');
  return {b,api,review,clear,wear,act,brief};
}

test('按穿戴者和栏位累计，换回、开关复原和无效点击都不留记录',()=>{
  const {api,act,wear,brief,review,clear}=fixture();
  act('addTarget',{name:'小晴'});
  act('selectWardrobeTarget',{key:'小晴'});
  act('tagWardrobeItem',{id:'red',tags:['收藏']});
  assert.equal(api.operationCount(),0);
  wear('red'); wear('white'); wear('blue'); wear('hat','小晴');
  assert.equal(api.operationCount(),2);
  assert.equal(brief(),'我换上了蓝色校服。\n小晴戴上了小帽子。');
  const [blue]=review().rows;
  assert.match(blue.detail,/白色滚边.*夜视.*仅低光下生效/);
  assert.doesNotMatch(blue.detail,/private|红外套|白风衣/);
  assert.throws(()=>wear('hat'),/已由/);
  assert.equal(api.operationCount(),2);
  act('unequipSlot',{targetKey:'小晴',slot:'accessories'});
  assert.equal(api.operationCount(),1);
  clear();
  wear('red'); wear('white'); assert.equal(brief(),'我脱下了蓝色校服，换上了白风衣。');
  act('updateMountOption',{patch:{coatPose:'open'}});
  assert.match(brief(),/展开/);
  wear('blue'); assert.equal(brief(),'');
  act('unequipSlot',{slot:'outerwear'}); assert.equal(brief(),'我脱下了蓝色校服。');
  wear('blue'); assert.equal(brief(),'');
});

test('成套穿戴、叠穿、独立开关和整层脱卸按最终值对比',()=>{
  const {b,api,act,wear,brief,clear}=fixture();
  const pieces={outerwear:'blue',accessories:'hat'};
  const {signature}=wardrobePreview(b.settings.xeno,hero,pieces);
  act('wearWardrobeSet',{targetKey:hero,pieces,signature});
  assert.equal(api.operationCount(),2);
  wear('skin'); wear('ring',hero,'idle'); clear();
  const set=patch=>act('updateMountOption',{itemId:'ring',patch});
  set({fleshForwardEnabled:true}); set({fleshBackwardEnabled:true});
  set({fleshForwardEnabled:false}); set({fleshBackwardEnabled:true});
  assert.equal(api.operationCount(),1);
  assert.match(brief(),/开启后方延展/); assert.doesNotMatch(brief(),/前方|星霜/);
  set({fleshBackwardEnabled:false}); assert.equal(brief(),'');
  act('updateMountOption',{itemId:'skin',patch:{skinFaceMode:'neck'}});
  assert.match(brief(),/星霜.*关闭头部覆盖/);
  act('unequipSlot',{slot:'all'}); assert.match(brief(),/脱下了流星、星霜/);
  wear('skin'); wear('ring',hero,'idle'); assert.equal(brief(),'');
});

test('附身、融合、寄生的模式开关可抵消，转化后还原也抵消，实际改变的记忆仍保留',()=>{
  const {act,brief,clear,api}=fixture();
  const targetName='小晴';
  act('addTarget',{name:targetName});
  act('startPossession',{targetName}); act('setPossessionMode',{mode:'完全占据'});
  act('toggleOrganSync'); act('toggleOrganSync');
  assert.equal(api.operationCount(),1);
  assert.match(brief(),/小晴.*完全占据/); assert.doesNotMatch(brief(),/浅层|开启/);
  act('releasePossession',{fakeMemory:'今天去了公园'});
  assert.equal(api.operationCount(),1);
  assert.match(brief(),/今天去了公园/); clear();
  act('startFusion',{targetName}); act('toggleFusionController'); act('toggleFusionController');
  assert.equal(api.operationCount(),1);
  act('releaseFusion',{branch:'皮躯化'});
  assert.equal(api.operationCount(),1); assert.match(brief(),/小晴.*转化/);
  const item=api.getState().xeno.items.find(i=>i.source==='fusion');
  act('restoreLivingItem',{itemId:item.id}); assert.equal(brief(),'');
  act('startParasite',{kind:'scion',targetName,site:'spine'}); clear();
  act('updateParasite',{kind:'scion',targetName,patch:{mode:'合作共生'}});
  assert.match(brief(),/小晴.*合作共生/);
  act('updateParasite',{kind:'scion',targetName,patch:{mode:'潜伏共生'}});
  assert.equal(brief(),'');
});

test('身体、认知与丸吞不按记录编号重复累计，永久变化和道具作用可见',()=>{
  const {act,brief,api,clear}=fixture();
  act('addTarget',{name:'小晴'});
  const body = patch=>act('applyBodyMod',{targetKey:hero,patch});
  body({appearance:'短发',predatorTail:'deployed'});body({appearance:'金发',predatorTail:'none'});
  assert.equal(api.operationCount(),1);assert.match(brief(),/金发/);
  body({appearance:'黑发'});assert.equal(brief(),'');
  const mind = params=>act('applyCognitionMod',{targetKey:'小晴',...params});
  mind({addRule:'戴上帽子'}); mind({addRule:'戴上帽子'});
  assert.equal(api.operationCount(),1);
  const rules=api.getState().xeno.targets[0].cognitionState.rules;
  mind({toggleRuleId:rules[0].id});mind({removeRuleId:rules[1].id});
  assert.equal(brief(),'');
  act('useConsumable',{itemId:'potion'});assert.match(brief(),/记忆药水/);clear();
  act('startVore',{preyName:'小晴'});
  const entryId=api.getState().xeno.protagonist.voreStorage[0].id;
  act('updateVore',{entryId,patch:{location:'新位置'}});
  assert.equal(api.operationCount(),1);
  act('removeVore',{entryId}); assert.equal(brief(),'');
  act('startPossession',{targetName:'小晴',mode:'完全占据'});
  act('bodySwap',{swapType:'both'});assert.match(brief(),/我现在使用小晴的身体/);
  assert.doesNotMatch(brief(),/body-|__protagonist__|附身于/);
});

test('旧状态块、自然语言和隐藏指令不改穿搭与钱包，重选回复、改楼、删楼仍保护手动结果',()=>{
  const {b,act,wear,brief,api}=fixture();
  const reply='你买下并穿上雨衣。<xeno_update>林遥|旅客|男|金发|高挑|健康|雨衣|衬衫</xeno_update><xeno_action>[{"action":"buy","itemId":"paid"}]</xeno_action>';
  assert.equal(stripXenoUpdate(reply).trim(),'你买下并穿上雨衣。');
  b.settings.xeno.autoWardrobe=true;
  b.settings.xeno.pendingActionNote='旧操作残留';
  b.settings.xeno.wardrobePurchases=[{id:'old',amount:200,itemId:'paid'}];
  b.applyXenoFloorReply(1,0,reply);
  assert.equal(b.settings.xeno.protagonist.appearance,'金发');
  assert.equal(b.settings.xeno.protagonist.outfit.outerwear,'');
  assert.equal(api.operationCount(),0);
  assert.equal(b.settings.chat.wallet.balance,1000);
  api.buyXenoItem('paid',{equipTargetKey:hero});
  wear('blue');wear('ring');act('updateMountOption',{itemId:'ring',patch:{fleshBackwardEnabled:true}});
  const manual=structuredClone(b.settings.xeno.protagonist),draft=brief();
  assert.match(draft,/80 元.*雨衣/);assert.match(draft,/换上了蓝色校服/);
  const check=()=>{
    const x=b.settings.xeno;
    assert.equal(x.items.find(i=>i.id==='paid').owned,true);
    assert.equal(b.settings.chat.wallet.balance,920);
    assert.deepEqual(x.protagonist.outfit,manual.outfit);
    assert.deepEqual(x.protagonist.livingMount,manual.livingMount);
    assert.equal(brief(),draft);
  };
  assert.deepEqual(b.xenoGenerationState('swipe',[{},{}]).xeno.protagonist.outfit,manual.outfit);
  b.rollbackXenoOnSwipe(1,1,reply);check();
  assert.ok(!b.statusHistory(hero,()=>reply).some(row=>['outerwear','livingMount'].includes(row.field)));
  b.rollbackXenoOnEdit(1,1,reply+'改动');check();
  b.rollbackXenoOnDelete(1);check();
  assert.doesNotMatch(JSON.stringify(storyBlocks(b.settings.xeno,null,{input:'买下雨衣'})),/旧操作残留|本轮强制执行指令|xeno_action|我换上了蓝色校服|¥80/);
});

test('旧默认预设迁移到六列，保留自定义内容和开关',()=>{
  const preset=defaultXenoPreset();
  for (const e of preset.entries) if (LEGACY_SYNC_PROMPTS[e.id]) e.text=LEGACY_SYNC_PROMPTS[e.id];
  const find=(p,key)=>normalizeXenoPreset(p).entries.find(e=>e.id===key);
  assert.doesNotMatch(find(preset,'autoSync').text,/内衣裤装|外搭衣物|xeno_action/);
  assert.doesNotMatch(find(preset,'syncPrompt').text,/外搭衣物|内衣裤装/);
  Object.assign(preset.entries.find(e=>e.id==='autoSync'),{text:'自定义同步规则',enabled:false});
  assert.equal(find(preset,'autoSync').text,'自定义同步规则');
  assert.equal(find(preset,'autoSync').enabled,false);
});

// Keep the actual review listeners, backend and Tavern handoff. Only the DOM is simulated.
function reviewPanel({b,api}) {
  const events=[], box={value:'原稿',dispatchEvent:e=>events.push(e.type)};
  const phone={...api,appendOperations:(review,text)=>appendOperationText(b,review,text,
    {doc:{querySelector:()=>box},chatKey:b.activeChatKey})};
  function open() {
    const listeners={}, list={}, clear={dataset:{}};
    let unsubscribe;
    const d={live:true,onClose:fn=>{unsubscribe=fn;},close(){d.live=false;unsubscribe();},body:{
      querySelector:s=>s==='[data-clear]'?clear:s==='[data-operation-list]'?list:{},
      querySelectorAll:()=>[],addEventListener:(type,fn)=>{listeners[type]=fn;}
    }};
    openOperationReview({api:phone,dialog:()=>d,run:fn=>fn(),notify:()=>{}});
    return {d,list,edit:(line,value)=>listeners.input({target:{dataset:{line:String(line)},value}}),
      click:(action,value)=>listeners.click({target:{closest:()=>action==='clear'?clear:
        {dataset:{[action]:String(value)},hasAttribute:key=>key==='data-'+action}}})};
  }
  return {open,box,events};
}

test('临时关闭按条目保留两种措辞，移除不串行，取消清空和追加失败不丢稿',async()=>{
  const f=fixture(), {open,box,events}=reviewPanel(f);
  f.wear('blue'); f.wear('hat');
  let p=open();
  p.edit(0,'去掉这条'); p.edit(1,'手写简洁');
  p.click('format','detail'); p.edit(1,'手写详细');
  p.click('remove',0); await Promise.resolve();
  assert.ok(p.d.live);
  p.click('clear'); p.d.close();
  p=open();
  assert.match(p.list.innerHTML,/手写详细/);
  assert.doesNotMatch(p.list.innerHTML,/去掉这条/);
  p.click('format','brief'); assert.match(p.list.innerHTML,/手写简洁/);
  box.readOnly=true;
  assert.throws(()=>p.click('append'),/不可用/);
  assert.equal(box.value,'原稿'); assert.equal(f.api.operationCount(),1);
  p.d.close(); box.readOnly=false;
  p=open(); p.click('append');
  assert.equal(box.value,'原稿\n手写简洁'); assert.deepEqual(events,['input']);
  assert.equal(f.api.operationCount(),0);
  f.act('unequipSlot',{slot:'accessories'});
  p=open(); assert.doesNotMatch(p.list.innerHTML,/手写/);
  p.edit(0,'新稿'); p.click('clear'); p.click('clear');
  assert.equal(f.api.operationCount(),0); assert.equal(box.value,'原稿\n手写简洁');
});

test('手写预览不跨回复、聊天访问或操作修订，换回原状仍抵消',async()=>{
  const f=fixture(), {open,box}=reviewPanel(f), {b,wear,api}=f;
  b.applyXenoFloorReply(1,0,'回复'); wear('blue');
  let p=open(); p.edit(0,'旧回复');
  const old=f.review();
  b.rollbackXenoOnSwipe(1,1,'回复');
  assert.equal(p.d.live,false); assert.throws(()=>api.discardOperations(old),/重新预览/);
  p=open(); assert.doesNotMatch(p.list.innerHTML,/旧回复/);
  p.edit(0,'旧聊天'); p.d.close();
  const chat=b.activeChatKey;
  await b.switchChatXeno('card:a|B',{space:world});
  await b.switchChatXeno(chat,{space:world});
  p=open(); assert.doesNotMatch(p.list.innerHTML,/旧聊天/);
  p.edit(0,'旧操作'); p.d.close();
  wear('red'); wear('blue');
  p=open(); assert.doesNotMatch(p.list.innerHTML,/旧操作/);
  assert.match(p.list.innerHTML,/蓝色校服/);
  p.d.close(); f.act('unequipSlot',{slot:'outerwear'});
  assert.equal(api.operationCount(),0); assert.equal(box.value,'原稿');
});

test('逐条移除只改草稿，追加保留输入、触发 input 但绝不自动发送，重复和失效提交被拒绝',()=>{
  const {api,b,review,wear,brief}=fixture();
  wear('blue');const old=review();wear('hat');
  assert.throws(()=>api.discardOperations(old),/重新预览/);
  const r=review();
  api.discardOperations(r,r.rows[1].key);
  assert.equal(b.settings.xeno.protagonist.outfit.accessoriesItemId,'hat');
  assert.equal(brief(),'我换上了蓝色校服。');
  const events=[], box={value:'原有草稿  ',dispatchEvent:event=>events.push([event.type,event.bubbles])};
  const doc={querySelector:q=>{assert.equal(q,'#send_textarea');return box;}};
  const submit=(view,chatKey=b.activeChatKey)=>appendOperationText(b,view,'我穿好蓝色校服，推门离开。',{doc,chatKey});
  const current=review();
  box.disabled=true;assert.throws(()=>submit(current),/不可用/);box.disabled=false;
  assert.throws(()=>submit(current,'card:a|B'),/切换/);
  assert.equal(api.operationCount(),1);assert.equal(box.value,'原有草稿  ');
  submit(current);
  assert.equal(box.value,'原有草稿  \n我穿好蓝色校服，推门离开。');
  assert.deepEqual(events,[['input',true]]);assert.equal(api.operationCount(),0);
  assert.throws(()=>submit(current),/重新预览/);assert.equal(events.length,1);
});

test('聊天独立保存，离开又返回时旧弹窗失效，输出后重载不复活',async()=>{
  const {api,b,review,wear,brief,clear}=fixture();
  const a=b.activeChatKey,other='card:a|B';
  const change=key=>b.switchChatXeno(key,{space:world,userName:'林遥'});
  wear('blue');const old=review();
  await change(other);assert.equal(brief(),'');wear('hat');
  await change(a);assert.equal(brief(),'我换上了蓝色校服。');
  assert.throws(()=>api.discardOperations(old),/切换/);
  clear(); await change(other);assert.equal(brief(),'我戴上了小帽子。');
  await change(a);assert.equal(brief(),'');
  assert.deepEqual((await b.apps.get('xeno-chat:'+a)).operationDraft,[]);
});

test('保存失败、购买失败或只更改界面设置时都不产生待输出操作',()=>{
  const {api,wear,b}=fixture();
  b.settings.chat.wallet.balance=0;
  assert.throws(()=>api.buyXenoItem('paid'),/余额不足/);
  api.saveXeno({compactContext:true});
  b.persist=()=>{throw Error('模拟保存失败');};
  assert.throws(()=>wear('blue'),/模拟保存失败/);
  assert.equal(api.operationCount(),0);
});

test('回退不会解除玩家在剧情后开启的附身、认知与寄生，关闭又重开保持同一结果',()=>{
  const {b,act,brief,clear,api}=fixture(),targetName='小晴';
  act('addTarget',{name:targetName});
  b.applyXenoFloorReply(1,0,'在门口等她。');
  act('startPossession',{targetName,mode:'完全占据'});
  act('startParasite',{kind:'scion',targetName,site:'spine'});
  act('applyCognitionMod',{targetKey:targetName,addRule:'准时到场'});
  const expected=brief();
  b.rollbackXenoOnSwipe(1,1,'一同走到楼下。');
  b.rollbackXenoOnDelete(1);
  const x=api.getState().xeno;
  assert.equal(x.possession.active,true);
  assert.equal(x.parasite.scions[0].targetName,targetName);
  assert.equal(x.targets[0].cognitionState.rules[0].text,'准时到场');
  assert.equal(brief(),expected);
  clear();act('toggleOrganSync');act('toggleOrganSync');
  assert.equal(brief(),'');
  act('toggleOrganSync');assert.equal(brief(),'我开启了与小晴的器官同步。');
});

test('模型后续同步的资料不算玩家操作，过时的手动记录不再追加',()=>{
  const {b,act,review,brief,wear,api}=fixture();
  act('editCharacterStatus',{field:'appearance',value:'短发'});
  wear('blue');const stale=review();
  b.applyXenoFloorReply(1,0,'<xeno_update>林遥|旅人|男|银发|高挑|健康</xeno_update>');
  assert.equal(b.settings.xeno.protagonist.appearance,'银发');
  assert.equal(brief(),'我换上了蓝色校服。');
  assert.throws(()=>api.discardOperations(stale),/重新预览/);
});

test('购买并穿戴按实际发生顺序输出，详细内容不重复，库存回到未持有时穿戴也抵消',()=>{
  const {api,act,review,brief,b}=fixture();
  b.settings.xeno.items.find(i=>i.id==='paid').abilities='防风防雨';
  api.buyXenoItem('paid',{equipTargetKey:hero});
  assert.equal(brief(),'我花了 80 元买下了雨衣。\n我换上了雨衣。');
  assert.equal(review().rows.map(r=>r.detail).join('').match(/防风防雨/g).length,1);
  act('discardWardrobeItem',{itemId:'paid'});
  assert.equal(brief(),'');
  assert.equal(b.settings.chat.wallet.balance,920);
});

test('正文输入框无法写入、字数超限时保留原稿和待输出内容，原稿已有换行时不加空行',()=>{
  const {review,b,wear,api}=fixture();
  wear('blue');
  const box={value:'原稿\n',maxLength:4,dispatchEvent(){throw Error('模拟写入失败');}};
  const r=review();
  const write=()=>appendOperationText(b,r,r.rows[0].brief,{doc:{querySelector:()=>box},chatKey:b.activeChatKey});
  assert.throws(write,/超出/);box.maxLength=400;
  assert.throws(write,/模拟写入失败/);
  assert.equal(api.operationCount(),1);assert.equal(box.value,'原稿\n');
  box.dispatchEvent=()=>{};
  write();assert.equal(box.value,'原稿\n我换上了蓝色校服。');
});

test('从衣柜删除转化装备和还原目标是两种结果，切换聊天期间不接受新操作',()=>{
  for (const restore of [true,false]) {
    const {b,api,act,brief,clear}=fixture();
    act('addTarget',{name:'小晴'});
    act('startFusion',{targetName:'小晴'});
    act('releaseFusion',{branch:'皮躯化'});
    const itemId=api.getState().xeno.items.find(i=>i.source==='fusion').id;
    clear();
    act(restore?'restoreLivingItem':'discardWardrobeItem',{itemId});
    if (restore) assert.match(brief(),/还原为小晴/);
    else {assert.match(brief(),/移除/);assert.doesNotMatch(brief(),/还原/);}
    b.soulNavigating=true;
    assert.throws(()=>act('equipItem',{itemId:'blue'}),/切换中/);
    assert.equal(b.settings.xeno.protagonist.outfit.outerwearItemId,'');
  }
});

test('装备能力手动开关合并到正文，聊天切换或脱下后不能沿用旧入口',()=>{
  const {act,api,wear,clear,brief}=fixture();
  act('saveItem',{id:'skin',abilities:'主动·护盾【绘图：blue aura】'});
  wear('skin');
  clear();
  const p={targetKey:hero,key:JSON.stringify(['skin','护盾']),chatKey:api.statusChatKey(),enabled:true};
  assert.throws(()=>act('toggleAbility',{...p,chatKey:'other'}),/聊天已切换/);
  act('toggleAbility',p);
  assert.match(brief(),/开启了「星霜」的护盾/);
  act('toggleAbility',{...p,enabled:false});
  assert.equal(brief(),'');
  act('unequipSlot',{slot:'all'});
  assert.throws(()=>act('toggleAbility',p),/能力状态已变化/);
});
