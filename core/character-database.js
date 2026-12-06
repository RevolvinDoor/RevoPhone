import {sha256Hex} from './hash.js';
import {effectiveEntityView, normalizeEntity} from './xeno.js';
import {STATUS_OUTFIT_FIELDS} from './character-status.js';

const tables = ['rp_people', 'rp_bodies', 'rp_links'];
const ids = ['person_id', 'body_id', 'person_id'];
const bodyFields = ['appearance', 'bodyBuild', ...STATUS_OUTFIT_FIELDS, 'gender', 'physiology',
  'lowerBodyAppearance', 'lowerBodyState', 'coatPose', ...STATUS_OUTFIT_FIELDS.map(k => k + 'ItemId')];
const outfitFields = new Set([...STATUS_OUTFIT_FIELDS, 'coatPose', ...STATUS_OUTFIT_FIELDS.map(k => k + 'ItemId')]);
const columns = [['person_id','name','identity','home_body'], ['body_id',...bodyFields], ['person_id','body_id','state','visibleAppearance','visibleBuild','visibleWear']];
const persons = x => [x.protagonist, ...x.targets];
const home = e => e.databaseHomeBody || 'body-' + e.id;
const modeKey = scope => 'RevoPhone.characterDatabase.' + scope;
export const databaseOn = b => !!b.activeChatKey && globalThis.localStorage?.getItem(modeKey(b.activeChatKey)) === '1';

// The database owns the current facts. Floor history, route definitions and
// wardrobe inventory have independent lifetimes and keep their own records.
export function stripCurrentCharacterFacts(x,b) {
  // Older templates store only six body fields. Keep everything else on disk
  // until the upgraded template has actually been verified for this chat.
  const rows = b?.characterDbCache?.scope === b?.activeChatKey ? b?.characterDbCache?.rows : null;
  if (b && !rows) return x;
  const managed = rows ? bodyFields.filter(k=>rows[1].every(body=>k in body)) : bodyFields;
  const active = new Set(x.targets.map(e=>e.id));
  const copies = [x.protagonist,...x.targets,...(x.targetPool || []).filter(e=>active.has(e.id))];
  if (x.cardProtagonists?.[x.cardKey]) copies.push(x.cardProtagonists[x.cardKey]);
  for (const e of copies) {
    delete e.identity;
    for (const k of managed) delete (outfitFields.has(k) ? e.outfit : e)[k];
  }
  return x;
}
function fingerprint(rows) {
  return sha256Hex(JSON.stringify(rows.map((group,i)=>group.map(r=>columns[i].map(k=>r[k] ?? ''))
    .sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))));
}
function api() {
  const plugin = globalThis.AutoCardUpdaterAPI;
  if (!plugin) throw Error('数据库未连接，请启用龙血玄黄数据库');
  if (typeof plugin.executeSqlQuery !== 'function') {
    throw Error('龙血玄黄的 SQLite 查询尚未就绪，请确认存储模式为 SQLite。若当前聊天反复加载失败，请打开「数据管理 → 诊断 V2 数据恢复」。');
  }
  return plugin;
}
function readRows(scope) {
  const legacyColumns = [['person_id','name','identity'], ['body_id',...bodyFields.slice(0,6)], ['person_id','body_id','state']];
  return tables.map((table,i) => {
    const query = fields => {
      const projection = fields.map((k,n)=>k+' AS rp_value_'+n).join(',');
      const result = api().executeSqlQuery('SELECT row_id AS rp_row_id,'+projection+' FROM '+table+' WHERE scope = ?', [scope], {limit:1000});
      if (!Array.isArray(result?.rows) || result.errors?.length) return null;
      if (result.rows.length >= 1000) throw Error('角色三表超出单次读取上限');
      return result.rows.map(r=>({row_id:r.rp_row_id,...Object.fromEntries(fields.map((k,n)=>[k,r['rp_value_'+n]]))}));
    };
    // A 1.4.17 chat can still be read and switched back before template upgrade.
    const group = query(columns[i]) || query(legacyColumns[i]);
    if (!group) throw Error('角色三表读取失败，请检查模板与聊天');
    return group;
  });
}
function validateRows(rows) {
  if (rows[2].some(link=>!rows[0].some(p=>p.person_id===link.person_id))) throw Error('肉体关系表包含未登记角色');
  for (const p of rows[0]) {
    if (p.home_body && !rows[1].some(body=>body.body_id===p.home_body)) throw Error('角色本体缺失，请检查肉体表');
    const link = rows[2].find(r => r.person_id === p.person_id);
    if (!link || !rows[1].some(r => r.body_id === link.body_id)) throw Error('角色缺少肉体映射，请检查三表');
  }
  return rows;
}
const read = scope => validateRows(readRows(scope));
function project(x, rows) {
  const known = new Set(rows[0].map(p=>p.person_id));
  const names = new Set(rows[0].map(p=>p.name));
  x.targets = x.targets.filter(e=>known.has(e.id) || names.has(e.name));
  for (const p of rows[0]) {
    let e = persons(x).find(e => e.id === p.person_id);
    if (!e) {
      e = x.targets.find(e => e.name === p.name);
      if (!e) { e = normalizeEntity({id:p.person_id, name:p.name}); x.targets.push(e); }
      e.id = p.person_id;
    }
    const link = rows[2].find(r => r.person_id === p.person_id);
    const body = rows[1].find(r => r.body_id === link.body_id);
    e.name = p.name; e.identity = p.identity;
    e.databaseHomeBody = p.home_body || home(e);
    e.databaseCurrentBody = link.body_id;
    e.databaseRelation = link.state;
    for (const k of bodyFields) if (k in body) (outfitFields.has(k) ? e.outfit : e)[k] = body[k] || '';
  }
  return x;
}
export function databaseView(b, x) {
  if (!databaseOn(b)) return x;
  try {
    const rows = read(b.activeChatKey);
    if (!rows[0].some(p=>p.person_id===x.protagonist.id)) throw Error('数据库缺少当前聊天的主角记录');
    b.characterDbCache = {scope:b.activeChatKey, rows}; b.characterDbError = '';
    return project(x, rows);
  } catch (error) {
    b.characterDbError = error.message;
    return b.characterDbCache?.scope === b.activeChatKey ? project(x, b.characterDbCache.rows) : x;
  }
}
function bodyOf(e, id) {
  return {body_id:id, ...Object.fromEntries(bodyFields.map(k => [k,(outfitFields.has(k) ? e.outfit : e)[k] || '']))};
}
function relation(x, e) {
  for (const kind of ['fusion','possession']) {
    const op = x[kind];
    const target = op.active && x.targets.find(t => t.name === op.targetName);
    if (target && (e === x.protagonist || target === e)) {
      if (kind === 'fusion') return ['fusion-' + target.id, '融合 · ' + op.controller];
      return [home(target), (target === e ? '宿主 · ' : '附身 · ') + op.mode];
    }
  }
  if (x.parasite.bodyHost?.targetName === e.name) return [home(e), '寄生宿主'];
  if (x.parasite.bodyHost && e === x.protagonist) return [home(e), '寄生于' + x.parasite.bodyHost.targetName];
  if (x.parasite.scions.some(sc=>sc.targetName===e.name)) return [home(e),'子体寄生宿主'];
  return [home(e), e.hostingState || '本人主控'];
}
function plan(x, before, rows, restore) {
  const people = [], links = [];
  const bodies = new Map(rows[1].map(row => [row.body_id, {...row}]));
  const previous = new Map((before ? persons(before) : []).map(e => [e.id,e]));
  // Initialize every home before building shared-body links. An occupant may
  // precede the owner in the list during migration of an ongoing possession.
  for (const e of persons(x)) {
    const id = home(e);
    if (!bodies.has(id)) {
      const base = bodyOf(e,id);
      if (e.baseSnapshot) for (const k of ['appearance','bodyBuild','gender','physiology']) base[k] = e.baseSnapshot[k];
      bodies.set(id,base);
    }
  }
  for (const e of persons(x)) {
    const old = previous.get(e.id);
    const [computed, state] = relation(x,e);
    const [priorBody,priorState] = old ? relation(before,old) : [];
    const sameRelation = priorBody === computed && priorState === state;
    const id = (restore && e.databaseCurrentBody) || (sameRelation && old.databaseCurrentBody) || computed;
    let description = state;
    if (restore && e.databaseRelation) description = e.databaseRelation;
    else if (sameRelation && old.databaseRelation) description = old.databaseRelation;
    people.push({person_id:e.id, name:e.name || (e === x.protagonist ? '主角' : ''), identity:e.identity, home_body:home(e)});
    links.push({person_id:e.id, body_id:id, state:description});
    const values = bodyOf(e,id), existing = bodies.get(id);
    if (!existing) {
      bodies.set(id,values);
      continue;
    }
    // A change of occupant leaves the physical body's clothing in place.
    // Compare individual fields so a passive occupant cannot undo an edit.
    const prior = old && bodyOf(old,id);
    for (const k of bodyFields) {
      if (restore || (old && id === old.databaseCurrentBody && values[k] !== prior[k])) existing[k] = values[k];
    }
  }
  const keep = new Set([...people.map(p=>p.home_body), ...links.map(l=>l.body_id)]);
  for (const row of rows[1]) {
    const owner = rows[0].find(p=>'body-'+p.person_id===row.body_id);
    if (!row.body_id.startsWith('fusion-') && (!owner || people.some(p=>p.person_id===owner.person_id))) keep.add(row.body_id);
  }
  const desired = [people,[...bodies.values()].filter(r=>keep.has(r.body_id)),links];
  const visible = project(structuredClone(x),desired);
  for (const e of persons(visible)) {
    const link = links.find(r=>r.person_id===e.id), view = effectiveEntityView(visible,e);
    Object.assign(link,{visibleAppearance:view.appearance, visibleBuild:view.bodyBuild, visibleWear:[view.outfitText, e.livingMount.layers.length && view.layerText].filter(Boolean).join(' ｜ ')});
  }
  return desired;
}
// Batch SQL has no parameter binding. Only fixed identifiers occur in SQL;
// UTF-8 hex also survives the plugin's comment removal and statement splitter.
function literal(value) {
  const hex = Array.from(new TextEncoder().encode(String(value ?? '')), b => b.toString(16).padStart(2,'0')).join('');
  return "CAST(X'" + hex + "' AS TEXT)";
}
const matches = (a,b) => Object.keys(b).every(k => String(a?.[k] ?? '') === String(b[k] ?? ''));
const businessData = (i,row) => Object.fromEntries(Object.entries(row).filter(([key])=>columns[i].includes(key)));
function rowChanges(old,next) {
  const changes = [];
  for (const i of tables.keys()) {
    const id = ids[i];
    const oldById = new Map(old[i].map(row=>[row[id],row]));
    for (const after of next[i]) {
      const before = oldById.get(after[id]);
      oldById.delete(after[id]);
      if (!before || !matches(before,businessData(i,after))) changes.push({i,before,after});
    }
    for (const before of oldById.values()) changes.push({i,before,after:null});
  }
  return changes;
}
function mutationSql(scope,{i,before,after}) {
  const table = tables[i];
  const id = ids[i];
  const equals = ([key,value]) => key+'='+literal(value);
  if (!before) {
    const data = {scope,...businessData(i,after)};
    if (after.row_id != null) data.row_id = after.row_id;
    return 'INSERT INTO '+table+' ('+Object.keys(data).join(',')+') VALUES ('+Object.values(data).map(literal).join(',')
      +') ON CONFLICT(scope,'+id+') DO NOTHING';
  }
  const where = Object.entries({scope,...businessData(i,before)}).map(equals).join(' AND ');
  if (!after) return 'DELETE FROM '+table+' WHERE '+where;
  const updated = Object.entries(businessData(i,after)).filter(([key,value])=>key!==id && !matches(before,{[key]:value}));
  return 'UPDATE '+table+' SET '+updated.map(equals).join(',')+' WHERE '+where;
}
function changeMatches(rows,{i,before,after}) {
  const id = ids[i];
  const row = rows[i].find(candidate=>candidate[id]===(after || before)[id]);
  return after ? !!row && matches(row,businessData(i,after)) : !row;
}
async function writeBatch(scope,changes,check) {
  const plugin = api();
  if (typeof plugin.executeSqlBatch !== 'function') throw Error('当前数据库缺少批量写入接口，请更新龙血玄黄数据库');
  check();
  const result = await plugin.executeSqlBatch(changes.map(change=>mutationSql(scope,change)).join(';\n'));
  if (!result?.success || result.saved === false || result.errors?.length) throw Error(result?.errors?.join('；') || '角色三表保存失败，请检查模板版本');
  check();
}
async function flush(scope,old,next,check) {
  const changes = rowChanges(old,next);
  if (!changes.length) return old;
  // The plugin persists these statements and replays them against checkpoints.
  // A write can already be reflected in a checkpoint, so a no-op is valid SQL.
  await writeBatch(scope,changes,check);
  const fresh = readRows(scope);
  if (!rowChanges(fresh,next).length) return validateRows(fresh);
  // If only some rows passed their optimistic predicates, undo only rows still
  // matching this batch's result. Leave conflicting external edits in place.
  const undo = changes.filter(change=>changeMatches(fresh,change))
    .reverse().map(({i,before,after})=>({i,before:after,after:before}));
  if (undo.length) {
    await writeBatch(scope,undo,check);
    const restored = readRows(scope);
    if (!undo.every(change=>changeMatches(restored,change))) throw Error('角色三表有保存冲突，部分记录需核对');
  }
  throw Error('角色三表在保存期间已有变动，请重新读取后再试');
}
export function queueCharacterChange(b,fn) {
  const scope = b.activeChatKey, epoch = b.xenoChatEpoch;
  const check = () => {
    if (!scope || b.closed || b.soulNavigating || scope !== b.activeChatKey || epoch !== b.xenoChatEpoch) throw Error('聊天已切换，请重试');
  };
  const pending = (b.characterDbPending || Promise.resolve()).catch(()=>{}).then(()=>{check(); return fn(scope,check);});
  b.characterDbPending = pending;
  return pending;
}
export function changeCharacterDatabase(b,prepare,commit,{restore=false}={}) {
  return queueCharacterChange(b, async(scope,check)=>{
    if (!databaseOn(b)) throw Error('存储方式已切换，请重试');
    const rows = read(scope);
    if (!rows[0].some(p=>p.person_id==='__protagonist__')) throw Error('数据库缺少当前聊天的主角记录');
    const before = project(b.cardState().xeno,rows);
    const change = prepare(structuredClone(before));
    const desired = plan(change.xeno,before,rows,restore);
    const fresh = await flush(scope,rows,desired,check);
    check();
    try {
      return commit(project(change.xeno,fresh),change);
    } catch (error) {
      check();
      await flush(scope,fresh,rows,check);
      throw error;
    }
  });
}
export function switchCharacterDatabase(b, enabled) {
  return queueCharacterChange(b, async(scope,check)=>{
    if (enabled === databaseOn(b)) return;
    const x = b.cardState().xeno, old = read(scope);
    if (enabled) {
      for (const [i,t] of tables.entries()) {
        const probe = api().executeSqlQuery('SELECT '+columns[i].join(',')+' FROM '+t+' LIMIT 0',[]);
        if (!Array.isArray(probe?.rows)) throw Error('请导入并应用 1.5.0 角色三表模板');
      }
      const occupied = new Set([...old[0].map(p=>p.home_body),...old[2].map(l=>l.body_id)]);
      const parked = old[1].filter(body=>!occupied.has(body.body_id));
      const desired = plan(x,null,[[],parked,[]],false);
      const previous = globalThis.localStorage.getItem(modeKey(scope)+'.baseline');
      const unchanged = previous && previous === await fingerprint(old);
      if (!unchanged) for (const [i,group] of old.entries()) for (const row of group) {
        const proposed = desired[i].find(r=>r[ids[i]]===row[ids[i]]);
        if (!proposed || !matches(row,proposed)) throw Error('已有不同的数据库记录，未覆盖，请核对后重试');
      }
      const rows = await flush(scope,old,desired,check);
      check(); b.characterDbCache = {scope,rows};
      globalThis.localStorage.setItem(modeKey(scope),'1');
      try { await b.persistCharacterStorage?.(); }
      catch (error) { globalThis.localStorage.removeItem(modeKey(scope)); throw error; }
    } else {
      if (!old[0].some(r=>r.person_id===x.protagonist.id)) throw Error('缺少主角记录，未切换');
      const hydrated = project(x,old);
      const baseline = await fingerprint(old);
      check();
      globalThis.localStorage.setItem(modeKey(scope)+'.baseline',baseline);
      globalThis.localStorage.removeItem(modeKey(scope));
      try { b.saveXeno(()=>hydrated); } catch(error) {globalThis.localStorage.setItem(modeKey(scope),'1'); throw error;}
    }
    b.emit('settings',{state:b.cardState()});
  });
}
