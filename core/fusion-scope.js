// These predicates only exclude writes. A name collision may block an edit,
// never select a body to mutate or authorize separation.
export function fusionInvolves(state,entity,name) {
  const pair = state?.fusion?.pair;
  const refs = (state?.fusion?.conversions || []).map(entry => entry.pair.target.ref);
  if (pair) refs.push(pair.actor?.ref,pair.target?.ref);
  return refs.some(ref => ref?.id &&
    (ref.id === entity?.id || ref.name === entity?.name || ref.id === name || ref.name === name));
}

export function requireSeparateBody(state,entity) {
  if (fusionInvolves(state,entity)) throw Error('请先正常分离或在衣柜还原角色，再修改身体或穿戴');
}

// A replay replaces the swipe snapshot with a view of today's manual state.
// Preserve the exclusions even after separation and subsequent replays.
// Never replay a combined body's tags onto either original person.
export function fusionReplay(...snapshots) {
  const refs = new Map();
  for (const snap of snapshots) {
    const pair = snap?.fusion?.pair;
    const prior = Array.isArray(snap?.fusionOrigin) ? snap.fusionOrigin : [];
    const converted = Array.isArray(snap?.fusion?.conversions) ? snap.fusion.conversions.map(e => e?.pair?.target?.ref) : [];
    for (const ref of [pair?.actor?.ref,pair?.target?.ref,...converted,...prior]) {
      if (!ref?.id || !ref.name) continue;
      const {id,name} = ref;
      refs.set(JSON.stringify([id,name]),{id,name});
    }
  }
  if (!refs.size) return null;
  const origin = [...refs.values()];
  return {origin,skip:(entity,name) => origin.some(ref => ref.id === entity?.id || ref.name === entity?.name ||
    ref.id === name || ref.name === name)};
}

// Positive identification requires both exact live members. Never copy the
// actor's entire entity (including gear and personal data) into the target.
export function fusionView(state,entity) {
  const pair = state.fusion?.pair;
  if (!pair || pair.cardKey !== state.cardKey || state.fusion.active ||
      ![pair.actor,pair.target].some(m => m.ref.id === entity.id && m.ref.name === entity.name)) return null;
  const members = [pair.actor,pair.target].map(({ref,after}) => {
    const matches = state.targets.filter(t => t.id === ref.id || t.name === ref.name);
    const person = matches[0];
    if (matches.length !== 1 || person.id !== ref.id || person.name !== ref.name ||
        Object.keys(after).some(key => person[key] !== after[key])) return null;
    return person;
  });
  const [actor,target] = members;
  if (!actor || !target) return null;
  const leader = pair.controller === '目标意志主导' ? target : actor;
  const {gender,appearance,bodyBuild,physiology} = actor;
  return {body:{gender,appearance,bodyBuild,physiology},
    summary:actor.name+' 对 '+target.name+' 发动'+pair.mode+'，两人共用一具身体，由'+leader.name+'主导'};
}
