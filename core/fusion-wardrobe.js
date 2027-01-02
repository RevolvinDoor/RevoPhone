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
