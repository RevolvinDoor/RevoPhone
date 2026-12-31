import {normalizeCatalogItem} from './xeno.js';

// Preview and commit share the same constraints. A shop file contains product data only.
export function catalogImportPlan(state, items, replace = false) {
  if (!Array.isArray(items) || !items.length) throw Error('进货列表为空');
  const ids = new Map(state.items.map(i => [i.id, i]));
  const key = item => [item.category || 'apparel', item.name.trim()].join(':');
  const byName = new Map();
  for (const item of state.items) byName.set(key(item), byName.has(key(item)) ? null : item);
  const keep = state.items.filter(i => !replace || i.source !== 'restock' || i.owned || i.storyPurchaseId || i.storyCraftId);
  const retained = new Map(keep.map(i => [i.id,i])), seen = new Set(), additions = [], errors = [];
  const changes = [];
  let added = 0, updated = 0;
  for (const [index, raw] of items.entries()) {
    if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) {
      errors.push('第 ' + (index + 1) + ' 项缺少名称'); continue;
    }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const old = id ? ids.get(id) : byName.get(key(raw));
    const unique = id || old?.id || 'name:' + key(raw);
    if (old === null || seen.has(unique) || id.length > 120) {
      errors.push(raw.name + ' 编号重复、过长或同名不明确'); continue;
    }
    seen.add(unique);
    const next = normalizeCatalogItem({...old, ...raw, instanceId:undefined, id: old?.id || id || 'restock_' + crypto.randomUUID(),
      source: old?.source || 'restock', owned: old?.owned || false, listed: old?.listed ?? true,
      storyPurchaseId: old?.storyPurchaseId || '', storyCraftId: old?.storyCraftId || '', imageData: old?.imageData || '',
      ...(old && {voiceRole:old.voiceRole, voiceRoleExplicit:old.voiceRoleExplicit, wardrobeTags:old.wardrobeTags, sourceTargetName:old.sourceTargetName})});
    if ((old && (old.category !== next.category || old.slot !== next.slot)) ||
        (raw.category && raw.category !== next.category) || (raw.slot && raw.slot !== next.slot) ||
        (next.category === 'apparel' ? !['outerwear','underwear','accessories','privacyCover'].includes(next.slot) : next.slot !== next.category)) {
      errors.push(raw.name + ' 类别或槽位冲突'); continue;
    }
    // Compare the matched item and proposed replacement. Local pictures are preserved,
    // and a new unnamed ID is generated independently on each validation pass.
    changes.push([old && {...old,imageData:undefined}, {...next,id:old?.id || id,imageData:undefined}]);
    // The file cannot transfer access, even when it reuses the previous catalog ID.
    if (next.category === 'skin_suit') next.instanceId = crypto.randomUUID();
    if (old) updated++; else added++;
    if (retained.has(next.id)) retained.set(next.id,next);
    else additions.push(next);
  }
  const list = [...additions, ...retained.values()];
  const removed = state.items.length + added - list.length;
  const summary = '新增 ' + added + ' 件，更新 ' + updated + ' 件，替换移除 ' + removed + ' 件，冲突 ' + errors.length + ' 件。合计 ' + list.length + ' / 200 件。';
  if (errors.length || list.length > 200) throw Error(summary + (list.length > 200 ? '超出容量 ' + (list.length - 200) + ' 件。' : '') + errors.slice(0,3).join('、') + ' 整批未导入。');
  const remaining = new Set(list.map(i=>i.id));
  const removals = state.items.filter(i=>!remaining.has(i.id)).map(i=>({...i,imageData:undefined}));
  const signature = JSON.stringify([replace,summary,changes,removals]);
  return {list, summary, signature, removals};
}
