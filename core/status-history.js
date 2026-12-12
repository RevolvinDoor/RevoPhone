import {STATUS_FIELDS,STATUS_OUTFIT_FIELDS,restoreStatusField,statusValue} from './character-status.js';
import {itemOccupant} from './xeno-wear.js';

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
export function evidenceLine(text, terms) {
  const lines = String(text || '').split(/\n+|(?<=[。！？!?])/u);
  for (const term of terms) {
    if (!term || term.length<2 || /^(未记录|无变化|未提及)$/.test(term)) continue;
    const found = lines.findLast(line=>line.includes(term));
    if (!found) continue;
    const start = Math.max(0,found.indexOf(term)-55);
    return (start?'…':'')+found.slice(start,start+160).trim()+(found.length>start+160?'…':'');
  }
  return '';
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

export function statusHistory(state,floors,id,visible=()=>'',chat) {
  const rows = [], seen = new Set(), current = person(state,id);
  if (!current) return rows;
  for (const floor of Object.keys(floors).map(Number).sort((a,b)=>b-a)) {
    const record = floors[floor], swipe = record.activeSwipe, message = chat?.[floor];
    if (swipe==null || chat && (!message || String(message.swipe_id ?? 0)!==swipe || message.mes!==record.texts?.[swipe])) continue;
    const before = person(record.before,id), after = person(record.swipes?.[swipe],id);
    if (!before || !after) continue;
    let text;
    for (const [field,label] of Object.entries(fields)) {
      if (equal(statusValue(before,field),statusValue(after,field))) continue;
      const old = show(state,before,field), value = show(state,after,field);
      text ??= visible(floor);
      const terms = [value.split(/[（(·，,]/)[0].trim(),...itemIds(after,field).map(key=>state.items.find(i=>i.id===key)?.name)];
      if (value==='无') terms.push(old.split(/[（(·，,]/)[0].trim());
      rows.push({id,floor,swipe,field,label,old,value,evidence:evidenceLine(text,terms),
        undo:!seen.has(field) && canRestore(state,current,before,after,field)});
      seen.add(field);
    }
  }
  return rows;
}

export function undoStatus(state,floors,request) {
  const {id,floor,swipe,field} = request;
  const match = statusHistory(state,floors,id).find(row=>row.floor===floor && row.swipe===swipe && row.field===field);
  if (!match?.undo || match.old!==request.old || match.value!==request.value) throw Error('这项状态已变化、被锁定或装备不可用，请重新检查');
  const current = person(state,id);
  restoreStatusField(current,person(floors[floor].before,id),field);
  state.pendingActionNote = [state.pendingActionNote,'【玩家更正】'+(current.name || '主角')+'的'+match.label+'恢复为'+match.old+'。'].filter(Boolean).join('\n');
  return state;
}
