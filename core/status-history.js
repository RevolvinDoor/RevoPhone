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

export function statusHistory(state,floors,id,visible,chat) {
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
      if (text===undefined) text = visible?.(floor) ?? null;
      const terms = [value.split(/[（(·，,]/)[0].trim(),...itemIds(after,field).map(key=>state.items.find(i=>i.id===key)?.name)];
      if (value==='无') terms.push(old.split(/[（(·，,]/)[0].trim());
      rows.push({id,floor,swipe,field,label,old,value,evidence:text===null ? null : evidenceLine(text,terms,state,id),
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
  return state;
}
