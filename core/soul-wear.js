// A catalog ID can be reused. Only a local instance issued for a skin can match a debit.
export const validInstance = id => typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
export const instanceKey = (id, instance) => JSON.stringify([id, instance]);

// A structured clone, backup or snapshot has no authority. Carry the read view only
// through trusted, in-memory normalizations of this visit.
const views = new WeakMap();
export function setSoulWear(xeno, current, receipts) {
  views.delete(xeno);
  if (receipts?.size) views.set(xeno, {current, receipts});
}
export function copySoulWear(source, target) {
  const view = views.get(source);
  if (view?.current()) views.set(target,view);
  return target;
}
export function hasSoulWear(xeno) {
  return !!views.get(xeno)?.current();
}
export function soulWearId(xeno, item) {
  if (item?.category !== 'skin_suit' || !validInstance(item.instanceId) || item.owned) return '';
  const view = views.get(xeno);
  if (!view?.current()) return '';
  const receipt = view.receipts.get(instanceKey(item.id,item.instanceId));
  if (!receipt || xeno.items.filter(i=>i.id===item.id || i.instanceId===item.instanceId).length !== 1) return '';
  return receipt.id;
}
