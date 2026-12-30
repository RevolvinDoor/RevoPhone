import {STATUS_OUTFIT_FIELDS} from './character-status.js';
import {effectiveEntityView, getEntity, itemVoiceRef, wearLayers, xenoEquipItem} from './xeno.js';

export const OUTFIT_LABELS = {outerwear:'外搭', underwear:'内衣', privacyCover:'遮挡', accessories:'饰品'};
export const clothingItems = xeno => xeno.items.filter(item => item.owned && item.category === 'apparel' && STATUS_OUTFIT_FIELDS.includes(item.slot));

// Rewriting the text also clears the linked item. Identical descriptions need not mean the same item.
export function wardrobeSlotSignature(xeno, targetKey, slot) {
  const wearer = getEntity(xeno, targetKey);
  if (!wearer || xeno.wardrobeTarget !== targetKey || !STATUS_OUTFIT_FIELDS.includes(slot)) {
    throw Error('穿戴目标已变化，请重新打开衣柜改写');
  }
  return JSON.stringify([wearer.id, wearer.name, wearer.databaseCurrentBody || wearer.currentBody,
    wearer.livingMount.layers.map(layer => layer.itemId), slot, wearer.outfit[slot], wearer.outfit[slot + 'ItemId']]);
}

// The item editor also accepts unworn owned items. Mall listings can be edited before purchase.
export function wardrobeVoiceSignature(xeno, item, scope = 'wardrobe') {
  const wearer = getEntity(xeno, xeno.wardrobeTarget);
  const layer = scope === 'wardrobe' && item?.owned && wearLayers(wearer).find(row => row.itemId === item.id);
  const editable = scope === 'mall' ? item?.listed !== false : scope === 'editor' && item?.owned;
  const eligible = item && (layer ? layer.kind === item.category
    : editable && ['skin_suit','flesh_ring'].includes(item.category));
  if (!wearer || !eligible) throw Error('装备已变化，请重新选择音色');
  return JSON.stringify([xeno.wardrobeTarget, wearer.id, wearer.name, item.id, item.category,
    item.name, item.source, item.voiceRoleExplicit, itemVoiceRef(xeno, item, layer)]);
}

// Discard also clears bindings outside the visible wardrobe, including saved card outfits.
export function wardrobeDiscardSignature(xeno, item, {permanent = false} = {}) {
  if (!item || (permanent ? item.listed === false : !item.owned)) throw Error('单品归属已变化，请重新确认删除');
  const refs = [];
  function record(scope, e) {
    const layers = e.livingMount.layers;
    const slots = STATUS_OUTFIT_FIELDS.filter(slot => e.outfit[slot+'ItemId'] === item.id);
    if (!slots.length && !layers.some(layer => layer.itemId === item.id)) return;
    const view = effectiveEntityView(xeno, e);
    refs.push([scope, e.id, e.name, e.databaseCurrentBody, e.currentBody, view.currentBody,
      layers, view.bodySource, slots.map(slot => [slot, e.outfit[slot], e.statusLocks?.[slot]])]);
  }
  record('protagonist', xeno.protagonist);
  for (const e of xeno.targets) record('target', e);
  for (const e of xeno.targetPool) record('pool', e);
  for (const [key,e] of Object.entries(xeno.cardProtagonists)) record('card:'+key, e);
  // Display images are hydrated separately from the saved item.
  return JSON.stringify([{...item, imageData:undefined}, refs]);
}

export function wardrobePreview(xeno, targetKey, pieces) {
  const wearer = getEntity(xeno,targetKey);
  if (!wearer) throw Error('穿戴目标已不存在');
  const changes = [], errors = [];
  let next = xeno;
  for (const slot of STATUS_OUTFIT_FIELDS) {
    const id = pieces?.[slot];
    if (!id) continue;
    const item = xeno.items.find(row => row.id === id);
    if (!item?.owned || item.category !== 'apparel' || item.slot !== slot) {
      errors.push(OUTFIT_LABELS[slot] + '：' + (item?.name || '单品') + '已移出衣柜或更换了槽位');
      continue;
    }
    if (wearer.outfit[slot+'ItemId'] === id) continue;
    try {
      next = xenoEquipItem(next,{targetKey,itemId:id});
      changes.push({slot,before:wearer.outfit[slot] || '无',after:item.name, itemId:id});
    } catch (error) {
      errors.push(OUTFIT_LABELS[slot] + '：' + error.message);
    }
  }
  const signature = JSON.stringify([wearer.id,wearer.databaseCurrentBody || wearer.currentBody,
    wearer.livingMount.layers.map(layer => layer.itemId),changes.map(({slot,before,after,itemId}) =>
      [slot,wearer.outfit[slot+'ItemId'],before,after,itemId,getEntity(next,targetKey).outfit[slot]])]);
  return {next,changes,errors,signature,wearer:wearer.name || '主角'};
}
