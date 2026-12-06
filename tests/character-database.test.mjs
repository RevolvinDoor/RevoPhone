import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {databaseOn,databaseView,databaseAction,switchCharacterDatabase} from '../core/character-database.js';
import {normalizeXeno} from '../core/xeno.js';
import {TTSBackend} from '../core/backend.js';

test('三表迁移、换装读回、正文、断连和按聊天切回',async()=>{
  const db=new DatabaseSync(':memory:');
  const template=JSON.parse(readFileSync(new URL('../templates/RevoPhone-角色三表.json',import.meta.url)));
  for (const sheet of Object.values(template).filter(s=>s.sourceData)) db.exec(sheet.sourceData.ddl);
  const mode=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>mode.get(k),setItem:(k,v)=>mode.set(k,v),removeItem:k=>mode.delete(k)}});
  const api={executeSqlQuery:(sql,params)=>({rows:db.prepare(sql).all(...params)}),
    executeSqlMutation:async(sql,params)=>db.prepare(sql).run(...params)};
  globalThis.AutoCardUpdaterAPI=api;
  let x=normalizeXeno({protagonist:{name:'林遥'},items:[{id:'coat',name:'风衣',slot:'outerwear',category:'apparel',owned:true}]});
  const b={activeChatKey:'A',xenoChatEpoch:1,emit(){},cardState:()=>({xeno:databaseView(b,structuredClone(x))}),saveXeno(fn){x=fn(x);}};
  try {
    await switchCharacterDatabase(b,true);
    assert.ok(databaseOn(b));
    await databaseAction(b,'equipItem',{targetKey:'__protagonist__',itemId:'coat'});
    assert.match(db.prepare('select outerwear from rp_bodies').get().outerwear,/风衣/);
    db.exec("update rp_bodies set outerwear='红色风衣'");
    assert.equal(b.cardState().xeno.protagonist.outfit.outerwear,'红色风衣');
    assert.match(TTSBackend.prototype.characterStoryEntries.call(b,b.cardState().xeno)[0].text,/外搭：红色风衣/);
    delete globalThis.AutoCardUpdaterAPI;
    await assert.rejects(databaseAction(b,'unequipSlot',{slot:'outerwear'}),/未连接/);
    assert.equal(b.cardState().xeno.protagonist.outfit.outerwear,'红色风衣');
    b.activeChatKey='B';assert.equal(databaseOn(b),false);
    b.activeChatKey='A';globalThis.AutoCardUpdaterAPI=api;
    await databaseAction(b,'unequipSlot',{targetKey:'__protagonist__',slot:'outerwear'});
    await switchCharacterDatabase(b,false);
    assert.equal(databaseOn(b),false);assert.equal(x.protagonist.outfit.outerwear,'无');
  } finally {delete globalThis.AutoCardUpdaterAPI;delete globalThis.localStorage;db.close();}
});
