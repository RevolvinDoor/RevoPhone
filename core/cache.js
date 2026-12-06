import {sha256Hex} from './hash.js';
import {connectionLost, openSharedDb} from './idb.js';

// The most it keeps (the oldest go first) when not told: core/storage-budget.js gives the share of this browser.
const MAX_BYTES = 200 * 1024 * 1024;
export async function requestHash(request) {
 // A Fish line is the same audio straight or through a relay: the address is left out, so switching keeps the cache.
 if (request?.engine === 'fish' && request.transport !== 'mcp' && typeof request.url === 'string') { const {official, headers, viaTavern, ...rest} = request; request = {...rest, url: 'https://api.fish.audio/compat/v1/audio/speech', body: official?.body ?? request.body}; }
 return sha256Hex(JSON.stringify(request));
}
export class AudioCache {
 constructor(scope, notify = () => {}, factory = globalThis.indexedDB, {limit = async () => MAX_BYTES, keep = () => {}} = {}) { Object.assign(this, { scope, notify, factory, limit, keep, epoch: 0, db: null, failed: false, closed: false }); }
 async room() { try { const n = await this.limit(); return Number.isFinite(n) && n > 0 ? n : MAX_BYTES; } catch { return MAX_BYTES; } }
 async open() {
  if (this.failed || this.closed) return null;
  if (!this.db) this.db = openSharedDb(this.factory,'st-tts-audio-v1',1,['audio'],
   db => db.createObjectStore('audio',{keyPath:'id'}),'缓存正在被另一个页面使用').then(db => {
   if (this.closed) { db.close(); return null; }
   const invalidate = () => { this.db = null; };
   db.onversionchange = () => { db.close(); invalidate(); }; db.onclose = invalidate;
   return db;
  }).catch(() => { this.failed = true; if (!this.closed) this.notify('本机无法保存语音缓存；仍可生成和播放'); return null; });
  return this.db;
 }
 // A dropped connection (iPhone Safari after the page sat in the background) is reopened once; nothing was written.
 async transaction(mode, action, again = true) {
  const db = await this.open(); if (!db) return null;
  try {
   return await new Promise((resolve, reject) => {
    const track = mode === 'readwrite' && db.objectStoreNames.contains('meta') && db.objectStoreNames.contains('sums');
    const tx = db.transaction(track ? ['audio','meta','sums'] : 'audio', mode); let value;
    try {
     const ledger = track ? {meta:tx.objectStore('meta'),sums:tx.objectStore('sums')} : null;
     value = action(tx.objectStore('audio'),ledger);
    } catch (error) { tx.abort(); reject(error); return; }
    tx.oncomplete = () => resolve(value && typeof value === 'object' && 'onsuccess' in value ? value.result : value);
    tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || Error('缓存操作中止'));
   });
  } catch (error) {
   if (!again || this.closed || !connectionLost(error)) throw error;
   if (await this.db === db) { try { db.close(); } catch {} this.db = null; }
   return this.transaction(mode, action, false);
  }
 }
 id(key) { return this.scope + ':' + key; }
 async getRecord(key) { try { return await this.transaction('readonly', store => store.get(this.id(key))) || null; } catch { return null; } }
 async get(key) { const row = await this.getRecord(key); return row?.blob instanceof Blob && row.blob.size ? row.blob : null; }
 async has(key) { return Boolean(await this.get(key)); }
 async put(key, blob, epoch = this.epoch, metadata = {}) {
  if (epoch !== this.epoch || !(blob instanceof Blob) || !blob.size) return;
  const max = await this.room(); this.keep();
  if (blob.size > max) return;
  try { await this.transaction('readwrite', (store,ledger) => {
   if (epoch !== this.epoch) return;
   const request = store.getAll(); request.onsuccess = () => {
    if (epoch !== this.epoch) return;
    const own = request.result.filter(row => row.scope === this.scope && row.id !== this.id(key)).sort((a,b) => a.at-b.at);
    let total = own.reduce((sum,row) => sum + row.size,0) + blob.size;
    let count = own.length+1;
    for (const row of own) {
     if (total <= max) break;
     total -= row.size; count--; store.delete(row.id); ledger?.meta.delete(row.id);
    }
    const row = {id:this.id(key),key,scope:this.scope,at:Date.now(),size:blob.size,metadata:structuredClone(metadata)};
    store.put({...row,blob});
    ledger?.meta.put(row);
    ledger?.sums.put({scope:this.scope,bytes:total,count});
   };
  }); } catch { this.notify('语音已生成，但本机缓存未能保存'); }
 }
 async list() {
  const rows = await this.transaction('readonly',store => store.getAll()).catch(() => null);
  return (rows || []).filter(row => row.scope===this.scope).sort((a,b) => b.at-a.at).map(row => ({key:row.key || row.id.slice(this.scope.length+1),at:row.at,bytes:row.size,metadata:structuredClone(row.metadata || {})}));
 }
 async stats() { const rows=await this.list(); return {count:rows.length,bytes:rows.reduce((sum,row)=>sum+row.bytes,0),limit:await this.room(),available:!this.failed&&!this.closed}; }
 async remove(key) {
  this.epoch++; if(!await this.open()) throw Error('无法访问本机语音缓存');
  await this.transaction('readwrite',(store,ledger)=>{
   const id = this.id(key);
   store.delete(id);
   if (!ledger) return;
   ledger.meta.delete(id);
   const request = ledger.meta.index('scope').getAll(this.scope);
   request.onsuccess = () => {
    const rows = request.result;
    ledger.sums.put({scope:this.scope,bytes:rows.reduce((sum,row)=>sum+row.size,0),count:rows.length});
   };
  });
 }
 async clear() {
  this.epoch++; if(!await this.open()) throw Error('无法访问本机语音缓存');
  await this.transaction('readwrite',(store,ledger)=>{
   const cursor=store.openCursor();
   cursor.onsuccess=()=>{
    const row=cursor.result;
    if(!row){ledger?.sums.put({scope:this.scope,bytes:0,count:0});return;}
    if(row.value.scope===this.scope){ledger?.meta.delete(row.value.id);row.delete();}
    row.continue();
   };
  });
 }
 async close() {
  if (this.closed) return this.closing;
  this.closed = true; this.epoch++;
  this.closing = (async () => { const db = await this.db; db?.close(); this.db = null; })();
  return this.closing;
 }
}
