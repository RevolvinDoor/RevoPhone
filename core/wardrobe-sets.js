import {STATUS_OUTFIT_FIELDS} from './character-status.js';
import {getEntity, xenoEquipItem} from './xeno.js';

export const OUTFIT_LABELS = {outerwear:'外搭', underwear:'内衣', privacyCover:'遮挡', accessories:'饰品'};
export const clothingItems = xeno => xeno.items.filter(item => item.owned && item.category === 'apparel' && STATUS_OUTFIT_FIELDS.includes(item.slot));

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
