import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {databaseOn,databaseView,switchCharacterDatabase,stripCurrentCharacterFacts} from '../core/character-database.js';
import {freshState} from '../core/state.js';
import {normalizeXeno} from '../core/xeno.js';
import {TTSBackend} from '../core/backend.js';

function fixture(t) {
  const db=new DatabaseSync(':memory:');
  const template=JSON.parse(readFileSync(new URL('../templates/RevoPhone-角色三表.json',import.meta.url)));
  for (const sheet of Object.values(template).filter(s=>s.sourceData)) db.exec(sheet.sourceData.ddl);
  const mode=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>mode.get(k),setItem:(k,v)=>mode.set(k,v),removeItem:k=>mode.delete(k)}});
  const api={executeSqlQuery:(sql,params)=>({rows:db.prepare(sql).all(...params)}),
    executeSqlBatch:async sql=>{db.exec('BEGIN');try{db.exec(sql);db.exec('COMMIT');return {success:true};}catch(e){db.exec('ROLLBACK');throw e;}}};
  globalThis.AutoCardUpdaterAPI=api;
  let x=normalizeXeno({protagonist:{name:'林遥'},items:[{id:'coat',name:'雨青风衣',slot:'outerwear',category:'apparel',owned:true}]});
  const b=Object.assign(Object.create(TTSBackend.prototype),{activeChatKey:'A',xenoChatEpoch:1,xenoFloors:new Map(),settings:freshState(),
    emit(){},notify(){},cardKey:()=>'',routesHere:()=>[],persistActiveChatXeno:async()=>{},
    cardState:()=>({xeno:databaseView(b,structuredClone(x))}),commitXeno(updated,next){x=next.xeno=normalizeXeno(updated);this.settings=next;return x;}});
  b.settings.xeno=x;
  t.after(()=>{delete globalThis.AutoCardUpdaterAPI;delete globalThis.localStorage;db.close();});
  return {b,db,api};
}

test('三表迁移、换装读回、正文、断连和按聊天切回',async t=>{
    const {b,db,api}=fixture(t);
    await switchCharacterDatabase(b,true);

    assert.ok(databaseOn(b));
    await b.xenoAct('equipItem',{targetKey:'__protagonist__',itemId:'coat'});
    assert.match(db.prepare('select outerwear from rp_bodies').get().outerwear,/风衣/);
    db.exec("update rp_bodies set outerwear='红色风衣'");
    assert.equal(b.cardState().xeno.protagonist.outfit.outerwear,'红色风衣');
    assert.match(TTSBackend.prototype.characterStoryEntries.call(b,b.cardState().xeno)[0].text,/外搭：红色风衣/);
    globalThis.AutoCardUpdaterAPI = {executeSqlBatch:api.executeSqlBatch};
    await assert.rejects(b.xenoAct('unequipSlot',{slot:'outerwear'}),/SQLite 查询尚未就绪/);
    delete globalThis.AutoCardUpdaterAPI;
    await assert.rejects(b.xenoAct('unequipSlot',{slot:'outerwear'}),/未连接/);
    assert.equal(b.cardState().xeno.protagonist.outfit.outerwear,'红色风衣');
    b.activeChatKey='B';assert.equal(databaseOn(b),false);
    b.activeChatKey='A';globalThis.AutoCardUpdaterAPI=api;
    await b.xenoAct('unequipSlot',{targetKey:'__protagonist__',slot:'outerwear'});
    await switchCharacterDatabase(b,false);
    assert.equal(b.settings.xeno.protagonist.outfit.outerwear,'无');
});

test('附身共享穿戴、脱离、永久换体及写入失败回滚',async t=>{
    const {b,db,api}=fixture(t);
    await switchCharacterDatabase(b,true);
    await b.xenoAct('addTarget',{name:'方晴',appearance:"赤发；O'Brien"});
    const target=b.cardState().xeno.targets[0];
    await b.xenoAct('startPossession',{targetName:target.name,mode:'完全占据'});
    const links=()=>db.prepare('select body_id from rp_links order by row_id').all().map(r=>r.body_id);
    assert.deepEqual(links(),['body-'+target.id,'body-'+target.id]);
    await b.xenoAct('equipItem',{itemId:'coat'});
    assert.match(b.cardState().xeno.targets[0].outfit.outerwear,/风衣/);
    await b.xenoAct('releasePossession',{});
    assert.doesNotMatch(b.cardState().xeno.protagonist.outfit.outerwear,/风衣/);
    await b.xenoAct('startPossession',{targetName:target.name,mode:'完全占据'});
    await b.xenoAct('bodySwap',{swapType:'both'});
    assert.deepEqual(links(),['body-'+target.id,'body-__protagonist__']);
    await Promise.all(['蓝衣','白衣'].map(value=>b.xenoAct('editCharacterStatus',{field:'outerwear',value})));
    assert.equal(b.cardState().xeno.protagonist.outfit.outerwear,'白衣');
    const batch=api.executeSqlBatch;
    api.executeSqlBatch=async()=>({success:false,errors:['模拟断电']});
    await assert.rejects(b.xenoAct('deleteTarget',{name:target.name}),/模拟断电/);
    assert.equal(b.cardState().xeno.targets.length,1);
    api.executeSqlBatch=batch;
    await switchCharacterDatabase(b,false);
    assert.equal(databaseOn(b),false);assert.equal(b.settings.xeno.protagonist.outfit.outerwear,'白衣');
});

test('剧情同步、重生成与删楼恢复数据库外观',async t=>{
  const {b,db}=fixture(t);
  await switchCharacterDatabase(b,true);
  await b.xenoAct('editCharacterStatus',{field:'appearance',value:'黑发'});
  const text = color=>'<xeno_update>林遥|旅客|女|'+color+'|高挑|正常|蓝衣|内衣</xeno_update>';
  await b.applyXenoFloorReply(2,0,text('银发'),{protagonistName:'林遥'});
  const hair=()=>db.prepare('SELECT appearance FROM rp_bodies').get().appearance;
  assert.equal(hair(),'银发');
  await b.rollbackXenoOnSwipe(2,1,text('金发'),{protagonistName:'林遥'});
  assert.equal(hair(),'金发');
  await b.rollbackXenoOnDelete(2);
  assert.equal(hair(),'黑发');
});

test('本地库存独立、当前事实剥离、重复切换与跨窗口冲突',async t=>{
  const {b,db,api}=fixture(t);
  await switchCharacterDatabase(b,true);
  await b.xenoAct('equipItem',{itemId:'coat'});
  const stored=stripCurrentCharacterFacts(structuredClone(b.settings.xeno));
  assert.equal(stored.protagonist.outfit.outerwear,undefined);
  assert.equal(stored.items.find(i=>i.id==='coat').owned,true);
  await switchCharacterDatabase(b,false);
  await b.xenoAct('editCharacterStatus',{field:'appearance',value:'金发'});
  await switchCharacterDatabase(b,true);
  assert.equal(db.prepare('select appearance from rp_bodies').get().appearance,'金发');
  const batch=api.executeSqlBatch;
  api.executeSqlBatch=sql=>{
    db.exec("update rp_bodies set appearance='外部改动'");
    return batch(sql);
  };
  await assert.rejects(b.xenoAct('editCharacterStatus',{field:'appearance',value:'覆盖'}));
  assert.equal(db.prepare('select appearance from rp_bodies').get().appearance,'外部改动');
  assert.equal(db.prepare('select visibleAppearance from rp_links').get().visibleAppearance,'金发');
});

test('聊天检查点已包含这次更新时，重复回放 SQL 不会破坏三表',async t=>{
  const {b,db,api}=fixture(t);
  const batch = api.executeSqlBatch;
  const journal = [];
  api.executeSqlBatch = async sql => {
    const result = await batch(sql);
    journal.push(sql);
    return result;
  };
  await switchCharacterDatabase(b,true);
  await batch(journal.at(-1));
  await b.xenoAct('editCharacterStatus',{field:'appearance',value:'金发'});
  await batch(journal.at(-1));
  await b.xenoAct('addTarget',{name:'方晴',appearance:'黑发'});
  await b.xenoAct('deleteTarget',{name:'方晴'});
  const latest = journal.at(-1);
  await batch(latest);
  assert.equal(db.prepare('SELECT appearance FROM rp_bodies').get().appearance,'金发');
  assert.equal(db.prepare('SELECT count(*) AS n FROM rp_people').get().n,1);
});

test('融合与解除保留双方基础外观',async t=>{
  const {b,db}=fixture(t);
  await switchCharacterDatabase(b,true);
  await b.xenoAct('editCharacterStatus',{field:'appearance',value:'黑发'});
  await b.xenoAct('addTarget',{name:'方晴',appearance:'短发'});
  await b.xenoAct('startFusion',{targetName:'方晴'});
  const bodies=()=>db.prepare('select body_id from rp_links').all().map(r=>r.body_id);
  assert.equal(new Set(bodies()).size,1);
  assert.match(bodies()[0],/^fusion-/);
  await b.xenoAct('releaseFusion',{branch:'正常分离'});
  assert.equal(new Set(bodies()).size,2);
  assert.equal(b.cardState().xeno.protagonist.appearance,'黑发');
  assert.equal(b.cardState().xeno.targets[0].appearance,'短发');
});

test('正文不自动穿戴、手动穿戴写表、移出衣柜保留商城上架',async t=>{
  const {b,db}=fixture(t);
  await switchCharacterDatabase(b,true);
  await b.applyXenoFloorReply(1,0,'你披上了雨青风衣。',{protagonistName:'林遥'});
  assert.equal(db.prepare('select outerwearItemId from rp_bodies').get().outerwearItemId,'');
  await b.xenoAct('equipItem',{itemId:'coat'});
  assert.equal(db.prepare('select outerwearItemId from rp_bodies').get().outerwearItemId,'coat');
  await b.xenoAct('discardWardrobeItem',{itemId:'coat'});
  assert.equal(db.prepare('select outerwearItemId from rp_bodies').get().outerwearItemId,'');
  assert.equal(b.settings.xeno.items.find(i=>i.id==='coat').owned,false);
});

test('Soul 接纳成功后登记角色并读取外部更新供私聊使用',async t=>{
  const {b,db}=fixture(t);
  await switchCharacterDatabase(b,true);
  Object.assign(b,{contacts:()=>[],chats:{create:async()=>({id:'dm'}),append:async()=>({id:'dm'}),remove:async()=>{}},
    soulSession:{chatKey:'A',profile:{},candidates:[{id:'p',name:'方晴',occupation:'画家',persona:'喜欢速写',
      greeting:'你好',gender:'女',appearance:'短发',bodyBuild:'高挑',outfit:'风衣'}]}});
  await b.soulAdopt('p');
  assert.equal(db.prepare("select identity from rp_people where name='方晴'").get().identity,'画家');
  db.exec("update rp_bodies set appearance='长发' where body_id <> 'body-__protagonist__'");
  assert.match(b.soulPersonaFor('方晴'),/长发/);
});

test('后端正常入口通过路由保存、重新打开角色并切回本地',async t=>{
  const {db}=fixture(t);
  const settings=freshState();
  settings.xeno=normalizeXeno({protagonist:{name:'旅人',appearance:'黑发'}});
  const b=new TTSBackend({settings,indexedDB:null});
  t.after(()=>b.close());
  Object.assign(b,{activeChatKey:'real-backend',space:{key:'card:a',name:'测试',members:[]},
    persistActiveChatXeno:async()=>{}});
  await switchCharacterDatabase(b,true);
  await b.xenoAct('addTarget',{name:'林遥',appearance:'卷发'});
  await b.xenoAct('editCharacterStatus',{targetKey:'林遥',field:'outerwear',value:'灰外套'});
  assert.ok(b.routesHere().some(r=>r.name==='林遥'));
  assert.equal(b.cardState().xeno.targets.find(e=>e.name==='林遥').outfit.outerwear,'灰外套');
  db.exec("update rp_people set identity='作家' where name='林遥'");
  await switchCharacterDatabase(b,false);
  assert.equal(b.cardState().xeno.targets.find(e=>e.name==='林遥').identity,'作家');
});

test('普通搭配整套写入三表，槽位锁定和失效引用时保留当前穿戴',async t=>{
  const {b,db}=fixture(t);
  const {wardrobePreview}=await import('../core/wardrobe-sets.js');
  await switchCharacterDatabase(b,true);
  await b.xenoAct('registerItem',{id:'test-hat',name:'软帽',category:'apparel',slot:'accessories'});
  await b.xenoAct('editCharacterStatus',{field:'underwear',value:'白衬衫'});
  const pieces = {outerwear:'coat',accessories:'test-hat'};
  await b.xenoAct('saveWardrobeSet',{name:'通勤',pieces});
  const view = () => b.cardState().xeno;
  const targetKey = '__protagonist__';
  const plan = wardrobePreview(view(),targetKey,view().wardrobeSets[0].pieces);
  await b.xenoAct('editCharacterStatus',{field:'accessories',locked:true});
  await assert.rejects(b.xenoAct('wearWardrobeSet',{targetKey,chatKey:'A',pieces,signature:plan.signature}),/锁定/);
  const read = () => db.prepare('select outerwearItemId, accessoriesItemId, underwear from rp_bodies').get();
  assert.equal(read().outerwearItemId,'');
  await b.xenoAct('editCharacterStatus',{field:'accessories',locked:false});
  await b.xenoAct('wearWardrobeSet',{targetKey,chatKey:'A',pieces,signature:wardrobePreview(view(),targetKey,pieces).signature});
  assert.deepEqual({...read()},{outerwearItemId:'coat',accessoriesItemId:'test-hat',underwear:'白衬衫'});
  await b.xenoAct('discardWardrobeItem',{itemId:'coat'});
  assert.match(wardrobePreview(view(),targetKey,pieces).errors[0],/已移出衣柜/);
});
