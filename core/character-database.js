import {effectiveEntityView, getEntity, xenoEquipItem, xenoUnequipSlot, xenoUpdateMountOption} from './xeno.js';
import {editCharacterStatus, STATUS_OUTFIT_FIELDS} from './character-status.js';

const selects = ['rp_people','rp_bodies','rp_links'];
const attributes = ['appearance','bodyBuild', ...STATUS_OUTFIT_FIELDS];
const persons = x => [x.protagonist, ...x.targets];
const modeKey = scope => 'RevoPhone.characterDatabase.' + scope;
export const databaseOn = b => !!b.activeChatKey && globalThis.localStorage?.getItem(modeKey(b.activeChatKey)) === '1';
function tableApi() {
  const api = globalThis.AutoCardUpdaterAPI;
  if (!api?.executeSqlQuery || !api.executeSqlMutation) throw Error('数据库未连接，请启用龙血玄黄数据库并导入三表模板');
  return api;
}
function read(scope) {
  const api = tableApi();
  const [people,bodies,links] = selects.map(table => {
    const result = api.executeSqlQuery('SELECT * FROM '+table+' WHERE scope = ?', [scope], {limit:200});
    if (!Array.isArray(result?.rows)) throw Error('无法读取角色三表，请检查当前聊天模板');
    return result.rows;
  });
  return people.map(person => {
    const relations = links.filter(row => row.person_id === person.person_id);
    const body = bodies.find(row => row.body_id === relations[0]?.body_id);
    if (relations.length !== 1 || relations[0].state !== '本人主控' || !body || links.filter(row => row.body_id === body.body_id).length !== 1)
      throw Error('当前映射不是普通角色的一人一体，试用版无法载入');
    return {person,body};
  });
}
function apply(xeno, rows) {
  for (const {person, body} of rows) {
    const e = persons(xeno).find(p => p.id === person.person_id);
    if (!e) continue;
    e.identity = person.identity || '';
    for (const key of attributes) (STATUS_OUTFIT_FIELDS.includes(key) ? e.outfit : e)[key] = body[key] || '';
  }
  return xeno;
}
export function databaseView(b, xeno) {
  if (!databaseOn(b)) return xeno;
  try {
    const rows = read(b.activeChatKey);
    b.characterDbCache = {scope:b.activeChatKey, rows};
    b.characterDbError = '';
    return apply(xeno, rows);
  } catch (error) {
    b.characterDbError = error.message;
    return b.characterDbCache?.scope === b.activeChatKey ? apply(xeno,b.characterDbCache.rows) : xeno;
  }
}
async function write(api, sql, params) {
  const result = await api.executeSqlMutation(sql,params);
  if (!result || result.saved === false || result.errors?.length || result.changes !== 1) throw Error(result?.errors?.join('；') || '数据库写入失败或记录已变化');
}
async function task(b, run) {
  if (b.characterDbBusy) throw Error('正在保存角色数据');
  const scope = b.activeChatKey, epoch = b.xenoChatEpoch;
  const check = () => {if (!scope || b.closed || b.soulNavigating || b.activeChatKey !== scope || b.xenoChatEpoch !== epoch) throw Error('聊天已切换，请重新打开设置');};
  check(); b.characterDbBusy = true;
  try {return await run(scope,check,tableApi());} finally {b.characterDbBusy=false;}
}
export function switchCharacterDatabase(b, enabled) {
  return task(b, async (scope,check,api) => {
    const x = b.cardState().xeno;
    if (!enabled) {
      const rows = read(scope);
      if (rows.length !== persons(x).length || persons(x).some(e=>!rows.some(r=>r.person.person_id === e.id))) throw Error('数据库角色不齐，未切换存储');
      b.saveXeno(current => apply(current,rows));
      globalThis.localStorage.removeItem(modeKey(scope));
    } else {
      if (x.possession.active || x.fusion.active || x.parasite.active || persons(x).some(e => e.livingMount.layers.length)) throw Error('请使用没有特殊形态的测试聊天');
      const inserts = [];
      // Check all existing rows before the first mutation. Retrying fills missing rows only.
      for (const e of persons(x)) {
        const bodyId = 'body-'+e.id;
        const groups = [[selects[0],{person_id:e.id,name:e.name || '主角',identity:e.identity}],
          [selects[1],{body_id:bodyId,...Object.fromEntries(attributes.map(k=>[k,(STATUS_OUTFIT_FIELDS.includes(k)?e.outfit:e)[k] || '']))}],
          [selects[2],{person_id:e.id,body_id:bodyId,state:'本人主控'}]];
        for (const [table,data] of groups) {
          check();
          const keys = Object.keys(data), id=keys[0];
          const found = api.executeSqlQuery('SELECT * FROM '+table+' WHERE scope = ? AND '+id+' = ?', [scope,data[id]]);
          if (!Array.isArray(found?.rows)) throw Error('请先在当前聊天导入 RevoPhone 三表模板');
          if (found.rows.length) {
            if (found.rows.length !== 1 || keys.some(k=>String(found.rows[0][k] ?? '') !== String(data[k] ?? ''))) throw Error('已有不同的数据库记录，未覆盖，请核对后重试');
            continue;
          }
          inserts.push(['INSERT INTO '+table+' (scope,'+keys.join(',')+') VALUES ('+Array(keys.length+1).fill('?').join(',')+')',[scope,...Object.values(data)]]);
        }
      }
      for (const [sql,params] of inserts) {check(); await write(api,sql,params);}
      check(); const rows = read(scope);
      if (rows.length !== persons(x).length || persons(x).some(e => {
        const r = rows.find(row => row.person.person_id === e.id);
        return !r || r.person.name !== (e.name || '主角') || attributes.some(k=>r.body[k] !== ((STATUS_OUTFIT_FIELDS.includes(k)?e.outfit:e)[k] || ''));
      })) throw Error('数据库与当前聊天角色数量不同，未切换');
      globalThis.localStorage.setItem(modeKey(scope),'1');
    }
    b.emit('settings',{state:b.cardState()});
  });
}
export function databaseAction(b,action,p) {
  return task(b,async(scope,check,api)=>{
    const x = apply(b.cardState().xeno,read(scope));
    let next;
    if (action === 'equipItem' && x.items.find(i=>i.id===p.itemId)?.category==='apparel') next=xenoEquipItem(x,p);
    else if (action==='unequipSlot' && STATUS_OUTFIT_FIELDS.includes(p.slot)) next=xenoUnequipSlot(x,p);
    else if (action==='updateMountOption' && Object.keys(p.patch||{}).every(k=>STATUS_OUTFIT_FIELDS.includes(k))) next=xenoUpdateMountOption(x,p);
    else if (action==='editCharacterStatus' && attributes.includes(p.field) && !('locked' in p)) {
      if (p.chatKey && p.chatKey!==scope) throw Error('聊天已切换');
      next=structuredClone(x);
      const e=getEntity(next,p.targetKey);
      editCharacterStatus(e,p,effectiveEntityView(next,e));
    } else throw Error('数据库试用模式支持普通衣物及外观编辑；其他操作请切回本地');
    const e=getEntity(next,p.targetKey || '__protagonist__'), old=getEntity(x,p.targetKey || '__protagonist__');
    const row=read(scope).find(r=>r.person.person_id===e.id);
    if (!row) throw Error('当前角色未迁入数据库');
    const value=(entity,k)=>(STATUS_OUTFIT_FIELDS.includes(k)?entity.outfit:entity)[k] || '';
    const keys=attributes.filter(k=>value(old,k)!==value(e,k));
    if (keys.length) await write(api,'UPDATE rp_bodies SET '+keys.map(k=>k+' = ?').join(',')+' WHERE scope = ? AND body_id = ? AND '+keys.map(k=>"COALESCE("+k+",'') = ?").join(' AND '),[...keys.map(k=>value(e,k)),scope,row.body.body_id,...keys.map(k=>value(old,k))]);
    check();
    const fresh=read(scope);
    if (!fresh.some(r=>r.body.body_id===row.body.body_id && keys.every(k=>r.body[k]===value(e,k)))) throw Error('数据库读回核对失败');
    return b.saveXeno(current=>{
      const target=getEntity(current,p.targetKey || '__protagonist__');
      target.outfit={...e.outfit}; current.pendingActionNote=next.pendingActionNote;
      return apply(current,fresh);
    });
  });
}
