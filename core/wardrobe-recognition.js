import {STATUS_OUTFIT_FIELDS, statusValue} from './character-status.js';
import {rolePairs} from './possession-groups.js';
import {requireSeparateBody} from './fusion-scope.js';
import {itemOccupant, possessionRoster, resolveWear} from './xeno.js';

const empty = new Set(['', '无', '未记录', '未知', '未提及', '无内衣', '无内衣裤', '真空',
  '真空（无内衣）', '真空（未穿内衣裤）']);
const key = text => text.trim().toLowerCase();

// The overview displays the selected entity's own outfit. Never redirect a
// borrowed body to another person's slots or fall back to the protagonist.
function selectedWearer(state, wearerId) {
  const {xeno} = state;
  const {wardrobeTarget, protagonist, targets, possession, fusion, parasite} = xeno;
  const player = wardrobeTarget === '__protagonist__';
  const ref = !player && possessionRoster(state).find(r => r.name === wardrobeTarget && r.id === wearerId);
  const e = player ? protagonist : ref && targets.find(t => t.id === ref.id);
  if (!e || e.id !== wearerId || !wearerId || [protagonist,...targets].filter(t => t.id === wearerId).length !== 1)
    throw Error('衣柜角色已变化或身份不唯一，请重新选择');
  const involved = name => player || name === e.name;
  requireSeparateBody(xeno,e);
  if (e.baseSnapshot || (possession.active && involved(possession.targetName)) ||
      rolePairs(possession).some(pair => pair.actor.id === e.id || pair.target.id === e.id) ||
      (fusion.active && involved(fusion.targetName)) || (parasite.bodyHost && involved(parasite.bodyHost.targetName)) ||
      parasite.scions.some(s => s.targetName === e.name) ||
      ['已消融','原意识沉睡或消散'].includes(e.hostingState) ||
      (e.currentBody && e.currentBody !== (e.originalBody || e.name+'的肉体')))
    throw Error('当前身体归属不明确，请先恢复独立形态再识别');
  return e;
}

// Exact aliases and the format written by xenoEquipItem are hints only.
// A matching shop entry, another wearer's item or an ambiguous ID must not
// silently turn into a new owned copy. Do not return another wearer's details.
function matchesFor(xeno, slot, text, name) {
  const names = new Set([key(text), key(name), key(name.slice(0,80))].filter(Boolean));
  const label = text.match(/^([^（）]+)（[^（）]*）$/u)?.[1];
  if (label) names.add(key(label));
  return xeno.items.filter(item =>
    [item.name, item.shortName, item.name+'（'+item.summary+'）'].some(alias => names.has(key(alias))) ||
    (item.category === 'apparel' && item.slot === slot && key(item.summary) === key(text))
  ).map(item => {
    const conflict = !item.id || xeno.items.filter(i => i.id === item.id).length !== 1 ? '单品编号不唯一'
      : !item.owned ? '尚未拥有'
      : item.category !== 'apparel' || item.slot !== slot ? '类别或槽位不符'
      : itemOccupant(xeno,item.id) ? '已在使用' : '';
    return conflict ? {name:item.owned || item.listed ? item.name : '', conflict} : {id:item.id, name:item.name, summary:item.summary,
      abilities:item.abilities, abilityConditions:item.abilityConditions};
  });
}

// One draft per displayed slot. Never split a compound description into
// several items competing for the same slot or clip the original evidence.
function wornReview(state, wearerId) {
  const e = selectedWearer(state,wearerId);
  const wear = resolveWear(state.xeno,e);
  const rows = [], skipped = [];
  for (const slot of STATUS_OUTFIT_FIELDS) {
    const {value, itemId} = statusValue(e,slot);
    if (itemId || e.statusLocks[slot]) {
      skipped.push({slot, reason:itemId ? '已绑定' : '已锁定'});
      continue;
    }
    if (empty.has(value.trim())) continue;
    const name = value.length <= 160 ? value : '';
    rows.push({slot, text:value, draft:{category:'apparel', slot, name, summary:value},
      matches:matchesFor(state.xeno,slot,value,name)});
  }
  return {wearer:{id:e.id, name:e.name || '主角', body:e.currentBody || e.originalBody,
    bodySource:wear.bodySource, bodyItemId:wear.body?.itemId || ''}, rows, skipped};
}

// Rebuild from current state, never trust an edited source, item record,
// price, ability or ownership flag. A conflict has no confirmation action.
export function openWornReview(current, wearerId, saveLink) {
  const review = wornReview(current(),wearerId);
  const expected = JSON.stringify(review);
  let version = 0;
  return {...review, preview(sourceSlot,draft) {
    const selected = ++version;
    function read() {
      const state = current();
      const fresh = wornReview(state,wearerId);
      if (selected !== version || JSON.stringify(fresh) !== expected) throw Error('穿戴状态已变化，请重新识别');
      return previewWornPiece(state.xeno,fresh,sourceSlot,draft);
    }
    const plan = read();
    if (!['link','register'].includes(plan.kind) || !saveLink) return plan;
    const signature = JSON.stringify(plan);
    return {...structuredClone(plan), confirm:() => saveLink(plan, () => {
      if (JSON.stringify(read()) !== signature) throw Error('所选单品已变化，请重新预览');
    })};
  }};
}

function previewWornPiece(xeno, {wearer, rows}, sourceSlot, draft) {
  const row = rows.find(r => r.slot === sourceSlot);
  if (!row) throw Error('原穿戴栏已变化、锁定或已有绑定，请重新识别');
  if (draft?.category !== 'apparel' || draft.slot !== sourceSlot)
    throw Error('当前穿戴只能原栏关联服饰，不能转换类别或移动栏位');
  const name = typeof draft.name === 'string' ? draft.name.trim() : '';
  const matches = matchesFor(xeno,sourceSlot,row.text,name);
  const source = {wearer, slot:sourceSlot, text:row.text};
  if (draft.itemId) {
    const item = matches.find(m => m.id === draft.itemId);
    if (!item) throw Error('单品不可用或与当前描述不匹配，请重新选择');
    return {...source, kind:'link', item};
  }
  if (matches.length) return {...source, kind:matches.some(m => m.id) ? 'choose' : 'conflict', matches};
  if (empty.has(name) || name.length > 160) throw Error('请核对单品名称，限 1–160 字');
  if (typeof draft.summary !== 'string' || draft.summary.trim().length > 400)
    throw Error('请核对单品描述，最多 400 字，原穿戴记录不变');
  if (xeno.items.length >= 200) throw Error('装备目录已满，请先清理单品');
  return {...source, kind:'register', item:{category:'apparel', slot:sourceSlot, name, summary:draft.summary.trim()}};
}
