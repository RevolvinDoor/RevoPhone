import test from 'node:test';
import assert from 'node:assert/strict';
import {equippedAbilities, toggleAbility} from '../core/abilities.js';
import {normalizeXeno,xenoRegisterItem,xenoEquipItem,xenoUnequipSlot,applyXenoUpdateFromText,
  effectiveEntityView,xenoStartVore,xenoRemoveVore,xenoStartPossession,xenoStartFusion,xenoStartParasite,
  xenoApplyBodyMod,xenoApplyCognitionMod,buildEntityPortraitPrompt,xenoPromptPlan,extractXenoSession,mergeXenoSession} from '../core/xeno.js';
import {drawingChoices,pictureRoles} from '../core/draw.js';
import {abilityControls,useAbility} from '../ui/abilities.js';

const fixture = (targetKey='__protagonist__') => {
  const x = normalizeXeno({protagonist:{name:'旅人'},targets:[{name:'林秋'},{name:'阿玉'}]});
  const abilities = '主动·丸吞\n附身\n融合\n寄生\n肉体改造\n认知修改\n自由变形\n被动·夜视【绘图：glowing eyes】\n条件·护盾【绘图：blue aura】';
  return xenoEquipItem(xenoRegisterItem(x,{id:'skin',name:'星霜',category:'skin_suit',abilities,drawPrompt:'silver hair'}),{itemId:'skin',targetKey});
};
const key = (x, name) => equippedAbilities(x,x.protagonist).find(a=>a.name === name).key;
const view = x => effectiveEntityView(x,x.protagonist);
const draw = xeno => drawingChoices({xeno,routes:[{name:'旅人',appearance:'black hair'}]})[0].appearance;
const update = (x,row) => applyXenoUpdateFromText(x,'<xeno_update>能力状态|主角|skin|'+row+'</xeno_update>');

test('六个终端模块记录装备来源，未穿戴不能冒用来源',()=>{
  const x = fixture(), targetName = '林秋';
  for (const [name,fn,params] of [['附身',xenoStartPossession,{targetName}],['融合',xenoStartFusion,{targetName}],
    ['寄生',xenoStartParasite,{targetName}],['丸吞',xenoStartVore,{preyName:targetName}],
    ['肉体改造',xenoApplyBodyMod,{patch:{predatorTail:'deployed'}}],['认知修改',xenoApplyCognitionMod,{targetKey:'__protagonist__',addRule:'夜间休息'}]]) {
    const p = {...params,abilityKey:key(x,name)};
    const y = normalizeXeno(fn(x,p));
    assert.ok(view(y).effects.summary.includes('来源：星霜 · '+name),view(y).effects.summary);
    assert.throws(()=>fn(xenoUnequipSlot(x,{slot:'all'}),p),/能力来源/);
  }
});

test('丸吞记录在手机、正文、形态图同步，多人收纳直到最后一人释放才还原',()=>{
  let x = fixture();
  const original = draw(x);
  for (const preyName of ['阿玉','林秋']) x = xenoStartVore(x,{preyName});
  for (const p of [draw(x),pictureRoles({xeno:x,routes:[{name:'旅人'}]},{characters:['旅人']})[0].appearance,
      buildEntityPortraitPrompt(x,x.protagonist).prompt]) assert.match(p,/distended belly/);
  x = xenoRemoveVore(x,{entryId:x.protagonist.voreStorage[0].id});
  assert.match(draw(x),/distended belly/);
  x = xenoRemoveVore(x,{entryId:x.protagonist.voreStorage[0].id});
  assert.equal(draw(x),original);
  x = xenoUnequipSlot(x,{slot:'all'});
  x = xenoApplyBodyMod(x,{patch:{predatorTail:'deployed'}});
  assert.match(draw(x),/monster tail/);
  assert.doesNotMatch(draw(xenoApplyBodyMod(x,{patch:{predatorTail:'hidden'}})),/monster tail/);
});

test('被动与条件能力按穿戴者保存，脱下关闭，剧情仅同步有效的可逆记录',()=>{
  let x = fixture();
  assert.match(draw(x),/glowing eyes/);
  assert.doesNotMatch(draw(x),/blue aura/);
  assert.equal(toggleAbility(x,x.protagonist,key(x,'护盾'),true),true);
  x = mergeXenoSession(x,extractXenoSession(x));
  assert.match(draw(x),/blue aura/);
  assert.match(xenoPromptPlan(x).map(b=>b.text).join(''),/能力状态\|穿戴者/);
  x = update(x,'护盾|结束|-');
  assert.doesNotMatch(draw(x),/blue aura/);
  assert.equal(update(x,'丸吞|开启|未知'),null);
  assert.equal(update(x,'附身|开启|林秋'),null);
  assert.equal(update(xenoStartVore(x,{preyName:'林秋'}),'丸吞|结束|林秋'),null);
  x = update(x,'丸吞|开启|林秋');
  assert.match(draw(x),/distended belly/);
  assert.equal(update(x,'丸吞|开启|林秋'),null);
  x = update(x,'丸吞|结束|林秋');
  assert.doesNotMatch(draw(x),/distended belly/);
  x = update(x,'护盾|开启|-');
  x = xenoUnequipSlot(x,{slot:'all'});
  assert.equal(draw(x),'black hair');
  assert.doesNotMatch(draw(xenoEquipItem(x,{itemId:'skin'})),/blue aura/);
});

test('衣柜用实际穿戴者打开异构终端，非主角不能误用主角模块',async()=>{
  const xeno = fixture('阿玉'), target = xeno.targets.find(e=>e.name==='阿玉');
  const v = effectiveEntityView(xeno,target);
  assert.match(abilityControls(v,'阿玉'),/仅主角可发动/);
  const a = v.abilities.find(a=>a.module==='vore');
  let request;
  const ctx = {api:{getState:()=>({xeno}),statusChatKey:()=>'chat'},open:(...args)=>{request=args;}};
  await useAbility(ctx,{dataset:{key:a.key,person:'阿玉'}});
  assert.deepEqual(request,['xeno',{key:a.key,person:'阿玉',chatKey:'chat'}]);
});

test('从装备打开终端后，发动操作携带同一来源和角色，切换来源后恢复独立操作',async()=>{
  const {xenoApp} = await import('../ui/xeno.js');
  const xeno = fixture('阿玉'), listeners = [], events = [];
  xeno.selectedTarget = '林秋';
  const doc = {activeElement:null,addEventListener(){},createElement:()=>root};
  const root = {dataset:{},ownerDocument:doc,scrollTop:0,contains:()=>true,querySelectorAll:()=>[],querySelector:()=>null,
    addEventListener(type,fn){if (type==='click') listeners.push(fn);}};
  const api = {statusChatKey:()=>'chat',getState:()=>({xeno,routes:[]}),subscribe:()=>()=>{},xenoAct:(...args)=>events.push(args)};
  const v = xenoApp({api,doc,win:{AbortController},notify(){}});
  const a = equippedAbilities(xeno,xeno.targets.find(e=>e.name==='阿玉')).find(a=>a.module==='vore');
  v.edit({key:a.key,person:'阿玉',chatKey:'chat'});
  assert.match(root.innerHTML,/来源：星霜 · 丸吞/);
  const click = async action=>{
    const target = {dataset:{action},matches:()=>false,closest:s=>s==='[data-action]' ? target : null};
    for(const fn of listeners) fn({target,preventDefault(){}});
    await new Promise(resolve=>setImmediate(resolve));
  };
  await click('vore-start');
  assert.equal(events[0][0],'startVore');
  assert.equal(events[0][1].abilityKey,a.key);
  assert.equal(events[0][1].predatorKey,'阿玉');
  await click('unlink-ability');
  await click('vore-start');
  assert.equal(events[1][1].abilityKey,undefined);
  v.dispose();
});
