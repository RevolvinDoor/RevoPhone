import {readControlRelations} from './xeno-control.js';
import {insertConversionItem, itemOccupant, normalizeXeno, possessionRoster, projectConversionItem} from './xeno.js';

// A converted item is a view of one committed chat record. No second
// settings write, imported item payload or owner-specific permission.
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const invalid = () => Error('转化记录与聊天、角色或原身不一致，请回原聊天核对');
const conflict = () => Error('转化装备编号、目录容量或绑定冲突，未覆盖现有单品');

function convertedTarget(state,entry,scope) {
  const {pair,after} = entry;
  const {ref,originalBody,databaseHomeBody,databaseCurrentBody} = pair.target;
  const entity = state.xeno.targets.find(e => e.id === ref.id);
  if (!scope?.sessionId || pair.sessionId !== scope.sessionId || pair.chatKey !== scope.chatKey ||
      pair.cardKey !== state.xeno.cardKey || pair.cardKey !== scope.cardKey ||
      !possessionRoster(state).some(r => r.id === ref.id && r.routeId === ref.routeId && r.name === ref.name) ||
      !entity || entity.originalBody !== originalBody || entity.databaseHomeBody !== databaseHomeBody ||
      entity.databaseCurrentBody !== databaseCurrentBody || entity.baseSnapshot || entity.livingMount.layers.length ||
      !same(projectConversionItem(entry).after,after) ||
      Object.keys(after).some(key => entity[key] !== after[key])) throw invalid();
  return entity;
}

// The caller supplies a detached, normalized chat. When retrying an older
// pending record, do not split the original pair or write the caster again.
export function registerConversion(state,scope,relationId,persistedRoutes) {
  const {xeno} = state;
  const matches = xeno.fusion.conversions?.filter(row => row.pair.id === relationId);
  if (matches?.length !== 1 || matches[0].registered) throw invalid();
  const entry = matches[0];
  const target = convertedTarget(state,entry,scope);
  // The chat transaction saves the session, not the route list. Ensure
  // the same target will also be resolvable on the next local load.
  if (!Array.isArray(persistedRoutes)) throw invalid();
  convertedTarget({xeno,routes:persistedRoutes},entry,scope);
  const roster = possessionRoster(state);
  const {protagonist} = readControlRelations(state);
  if (protagonist) roster.push(protagonist);
  if (![entry.pair.actor.ref,entry.ownerRef].every(ref => roster.some(r => same(r,ref))) ||
      Object.keys(entry.source).some(key => target[key] !== entry.source[key])) throw invalid();
  if (itemOccupant(xeno,entry.itemId)) throw conflict();
  entry.registered = true;
  entry.after = projectConversionItem(entry).after;
  target.changeReason = entry.after.changeReason;
  insertConversionItem(xeno,entry);
  const next = normalizeXeno(xeno);
  validateConversionWardrobe({xeno:next,routes:state.routes},scope);
  return next;
}

export function validateConversionWardrobe(state,scope) {
  const {xeno} = state;
  for (const entry of xeno.fusion.conversions || []) {
    convertedTarget(state,entry,scope);
    if (!entry.registered) continue;
    const items = xeno.items.filter(i => i.id === entry.itemId ||
      (i.source === 'fusion' && i.sourceTargetName === entry.pair.target.ref.name));
    if (items.length !== 1 || !same(items[0],projectConversionItem(entry).item) ||
        xeno.deletedItemIds.includes(entry.itemId)) throw conflict();
  }
}

// Identify the consumed item and the original body independently. The old
// caster and the story owner are not restore targets or required wearers.
export function restorationTarget(state,scope,{relationId,itemId,targetId},persistedRoutes) {
  const {xeno} = state;
  const matches = xeno.fusion.conversions?.filter(e => e.pair.id === relationId ||
    e.itemId === itemId || e.pair.target.ref.id === targetId);
  const entry = matches?.[0];
  if (matches?.length !== 1 || !entry.registered || entry.pair.id !== relationId ||
      entry.itemId !== itemId || entry.pair.target.ref.id !== targetId ||
      !Array.isArray(persistedRoutes)) throw invalid();
  const target = convertedTarget(state,entry,scope);
  convertedTarget({xeno,routes:persistedRoutes},entry,scope);
  validateConversionWardrobe(state,scope);
  const original = entry.pair.target;
  const home = original.databaseHomeBody || 'body-'+targetId;
  const people = [xeno.protagonist,...xeno.targets];
  const copies = xeno.targetPool.filter(e => e.id === targetId || e.name === target.name);
  if (copies.length > 1 || copies.some(e => !same(e,target))) throw invalid();
  const {relations} = readControlRelations(state);
  if (target.bodySourceAbility || ['已消融','原意识沉睡或消散'].includes(original.before.hostingState) ||
      (original.before.currentBody && original.before.currentBody !== (original.originalBody || target.name+'的肉体')) ||
      (original.databaseCurrentBody && original.databaseCurrentBody !== original.databaseHomeBody) ||
      people.some(e => e !== target && ((e.databaseHomeBody || 'body-'+e.id) === home || e.databaseCurrentBody === home)) ||
      people.some(e => e.voreStorage.some(v => v.preyName === target.name)) ||
      relations.some(r => r.actor.id === targetId || r.target.id === targetId || r.id === relationId))
    throw Error('原身已有其他控制或占用关系，请先核对角色状态');

  const inactive = [...xeno.targetPool,...Object.values(xeno.cardProtagonists)];
  if (itemOccupant(xeno,itemId) || itemOccupant({...xeno,targets:inactive},itemId))
    throw Error('转化装备仍在穿戴，请先手动脱下再还原');
  if ([...people,...inactive].some(e => Object.values(e.statusLocks).some(lock =>
      lock.itemId === itemId || lock.source === 'item:'+itemId)))
    throw Error('状态锁仍引用该转化装备，请先手动解锁');
  const item = xeno.items.find(i => i.id === itemId);
  if (xeno.itemVoiceBindings[itemId] !== item.voiceRole) throw conflict();
  return {entry,item};
}

// Mutate a detached copy only. A role may have been edited since conversion;
// the three body-status fields are the entire write set on the original C.
export function restoreConversion(state,scope,request,persistedRoutes) {
  const {entry,item} = restorationTarget(state,scope,request,persistedRoutes);
  const next = normalizeXeno(state.xeno);
  const target = next.targets.find(e => e.id === request.targetId);
  const {currentBody,changeReason,hostingState} = entry.pair.target.before;
  Object.assign(target,{currentBody,changeReason,hostingState});
  next.fusion.conversions = next.fusion.conversions.filter(e => e.pair.id !== request.relationId);
  if (!next.fusion.conversions.length) delete next.fusion.conversions;
  next.items = next.items.filter(i => i.id !== item.id);
  delete next.itemVoiceBindings[item.id];
  const restored = normalizeXeno(next);
  if (!same(restored.targets.find(e => e.id === target.id),target) ||
      !same(restored.items,next.items) || !same(restored.itemVoiceBindings,next.itemVoiceBindings)) throw invalid();
  return restored;
}
