import {STATUS_FIELDS,STATUS_OUTFIT_FIELDS,restoreStatusField,statusValue} from './character-status.js';
import {itemOccupant} from './xeno-wear.js';
import {indexPossessions,replayPossessions} from './possession-groups.js';
import {writeBodyLook} from './xeno.js';
import {fusionReplay} from './fusion-scope.js';

const person = (snapshot,id)=>snapshot && [snapshot.protagonist,...(snapshot.targets || [])].find(e=>e?.id===id);
const equal = (a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fields = {...STATUS_FIELDS,livingMount:'穿戴层次'};
const itemIds = (entity,field)=>field==='livingMount' ? entity.livingMount.layers.map(l=>l.itemId)
  : STATUS_OUTFIT_FIELDS.includes(field) ? [entity.outfit[field+'ItemId']].filter(Boolean) : [];
const show = (state,entity,field) => {
  if (field==='livingMount') return itemIds(entity,field).map(id=>state.items.find(i=>i.id===id)?.name || '已移除的装备').join(' → ') || '无';
  if (!STATUS_OUTFIT_FIELDS.includes(field)) return entity[field] || '未记录';
  const value = statusValue(entity,field);
  return [value.value || '无', value.itemId && '已关联', value.coatPose==='open' && '展开'].filter(Boolean).join(' · ');
};

// Evidence must come from visible story text or the selected private chat. Never show hidden model blocks.
export function evidenceLine(sources, terms, state, id) {
  const words = terms.filter(term=>term?.length>=2 && !/^(未记录|无变化|未提及)$/.test(term));
  if (!words.length) return '';
  const others = state ? [state.protagonist,...state.targets].filter(e=>e.id!==id && e.name) : [];
  let match = '';
  for (const {text,source} of Array.isArray(sources) ? sources : [{text:sources}]) {
    const lines = String(text || '').split(/\n+|(?<=[。！？!?])/u).filter(line=>line.trim());
    for (const [i,line] of lines.entries()) {
      const term = words.find(word=>line.includes(word));
      if (!term) continue;
      // A term is only a mention. Don't select one of several candidates or skip a denial to find an older match.
      if (match || others.some(e=>line.includes(e.name))) return '';
      if (/[?？]|没有|并非|不是|不再|从未|并未|没穿|未穿|否认|并不/.test(line) || /否认|并非如此|不是这样/.test(lines[i+1] || '')) return '';
      const start = Math.max(0,line.indexOf(term)-55);
      match = (source ? source+' · ' : '')+(start?'…':'')+line.slice(start,start+160).trim()+(line.length>start+160?'…':'');
    }
  }
  return match;
}

function canRestore(state,entity,before,after,field) {
  if (!entity || entity.statusLocks?.[field] || !equal(statusValue(entity,field),statusValue(after,field))) return false;
  if (field==='livingMount' && (entity.statusLocks?.lowerBodyAppearance || entity.statusLocks?.lowerBodyState)) return false;
  if (['lowerBodyAppearance','lowerBodyState'].includes(field) && (before.livingMount.layers.length || entity.livingMount.layers.length)) return false;
  return itemIds(before,field).every(id=>{
    const item = state.items.find(i=>i.id===id), occupant = itemOccupant(state,id);
    return item?.owned && (field==='livingMount' ? before.livingMount.layers.some(layer=>layer.itemId===id && item.category===layer.kind) : item.slot===field)
      && (!occupant || occupant.entity.id===entity.id);
  });
}

// A name-derived legacy group key cannot distinguish two visits to the same host.
// Authorize a shared edit only when both copies agree at all three points.
function lookUndo(state,floors,floor,id,field) {
  const record = floors[floor];
  const blocked = {undoReason:'身体归属、附身记录或双方状态不一致，无法单项撤销'};
  const body = e => [e.id,e.name,e.originalBody,e.currentBody,e.databaseHomeBody,e.databaseCurrentBody,e.bodySourceAbility];
  const snapshots = [record.before,record.swipes[record.activeSwipe],state];
  let scope, partner;
  for (const snap of snapshots) {
    const p = snap.possession, entity = person(snap,id);
    if (!id || !snap.protagonist || !Array.isArray(snap.targets) || !p || typeof p.active!=='boolean' ||
        (p.extraPairs && (!p.pair || !Array.isArray(p.extraPairs))) ||
        snap.cardKey!==state.cardKey || typeof entity[field]!=='string' ||
        [snap.protagonist,...snap.targets].filter(e=>e && (e.id===id || (entity.name && e.name===entity.name))).length!==1) return blocked;
    let group;
    try { group = indexPossessions(snap).byMember.get(id); } catch { return blocked; }
    if (snap.possessionOrigin && (!Array.isArray(snap.possessionOrigin.groups) || snap.possessionOrigin.unknown ||
        replayPossessions(state,snap,true).skip?.(entity))) return blocked;
    let key;
    if (group) {
      const {actor,target,pair} = group;
      if ((!pair && !p.playerLink?.id) || !actor.baseSnapshot || target.baseSnapshot ||
          actor.currentBody!==(target.originalBody || target.name+'的肉体') ||
          (target.currentBody && target.currentBody!==actor.currentBody) ||
          actor[field]!==target[field] || [actor,target].some(e=>e.livingMount?.layers?.length!==0)) return blocked;
      if (actor.statusLocks?.[field] || target.statusLocks?.[field])
        return {undoReason:'当前或历史记录中有一方锁定此项，无法撤销'};
      partner = actor===entity ? target : actor;
      key = [group.id,body(actor),body(target),pair?.actor.routeId,pair?.target.routeId || p.playerLink?.targetRouteId];
    } else {
      if (entity.baseSnapshot) return blocked;
      key = [null,body(entity),entity.livingMount?.layers?.map(l=>[l.kind,l.itemId])];
    }
    if (scope && !equal(scope,key)) return blocked;
    scope = key;
  }
  // The selected person's history alone cannot rule out a later edit to the other copy.
  if (partner && Object.entries(floors).some(([n,r])=>Number(n)>floor && r.activeSwipe!=null &&
      person(r.before,partner.id)?.[field]!==person(r.swipes?.[r.activeSwipe],partner.id)?.[field]))
    return {undoReason:'附身另一方有后续变化，无法撤销'};
  return {lookScope:JSON.stringify([scope,...snapshots.map(s=>person(s,id)[field])]),
    ...(partner && {partner:partner.name || '主角',partnerId:partner.id})};
}

export function statusHistory(state,floors,id,visible,chat) {
  const rows = [], seen = new Set(), current = person(state,id);
  if (!current) return rows;
  for (const floor of Object.keys(floors).map(Number).sort((a,b)=>b-a)) {
    const record = floors[floor], swipe = record.activeSwipe, message = chat?.[floor];
    if (swipe==null || chat && (!message || String(message.swipe_id ?? 0)!==swipe || message.mes!==record.texts?.[swipe])) continue;
    const before = person(record.before,id), after = person(record.swipes?.[swipe],id);
    if (!before || !after) continue;
    const fused = fusionReplay(state,record.before,record.swipes[swipe])?.skip(current);
    let text;
    for (const [field,label] of Object.entries(fields)) {
      if (equal(statusValue(before,field),statusValue(after,field))) continue;
      const old = show(state,before,field), value = show(state,after,field);
      if (text===undefined) text = visible?.(floor) ?? null;
      const terms = [value.split(/[（(·，,]/)[0].trim(),...itemIds(after,field).map(key=>state.items.find(i=>i.id===key)?.name)];
      if (value==='无') terms.push(old.split(/[（(·，,]/)[0].trim());
      const look = fused ? {undoReason:'涉及角色间融合，无法单项撤销身体或穿戴'}
        : field==='appearance' || field==='bodyBuild' ? lookUndo(state,floors,floor,id,field) : {};
      rows.push({id,floor,swipe,field,label,old,value,evidence:text===null ? null : evidenceLine(text,terms,state,id),
        ...look, undo:!look.undoReason && !seen.has(field) && canRestore(state,current,before,after,field)});
      seen.add(field);
    }
  }
  return rows;
}

export function undoStatus(state,floors,request) {
  const {id,floor,swipe,field} = request;
  const match = statusHistory(state,floors,id).find(row=>row.floor===floor && row.swipe===swipe && row.field===field);
  if (match?.undoReason) throw Error(match.undoReason);
  if (!match?.undo || match.old!==request.old || match.value!==request.value || match.lookScope!==request.lookScope ||
      match.partnerId!==request.partnerId) throw Error('这项状态已变化、被锁定或装备不可用，请重新检查');
  const current = person(state,id);
  const original = person(floors[floor].before,id);
  if (match.partnerId) writeBodyLook(state,current,{[field]:original[field]});
  else restoreStatusField(current,original,field);
  return state;
}
