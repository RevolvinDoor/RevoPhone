// Keep the original slot for a single ordinary pair. Never store the first
// relationship twice or give a promoted pair a new identity.
export function rolePairs(p) {
  return p?.pair ? [p.pair,...(p.extraPairs || [])] : [];
}

export function setRolePairs(p, pairs) {
  p.pair = pairs[0] || null;
  if (pairs.length > 1) p.extraPairs = pairs.slice(1);
  else delete p.extraPairs;
}

export const multiplePossessions = p => !!(p?.pair && (p.active || p.extraPairs?.length));

// Build a temporary index over one chat's live entities. Never serialize the
// maps or copy a body into a second store. Additional pairs are for preflight.
export function indexPossessions(xeno, additionalPairs = []) {
  const {protagonist, targets = [], possession: p} = xeno;
  const people = [protagonist, ...targets].filter(Boolean);
  const byId = new Map(), byMember = new Map(), routes = new Set();
  const invalid = () => Error('附身关系或角色身份不明确，请重新核对');

  function person(ref) {
    const matches = people.filter(e => e.id === ref?.id);
    const entity = matches[0];
    if (!ref?.id || matches.length !== 1 || entity.name !== ref.name ||
        (entity.name && people.some(other => other !== entity && other.name === entity.name))) throw invalid();
    return entity;
  }
  function add(id, actor, target, pair) {
    if (!id || byId.has(id) || !target.name || target === protagonist || actor === target) throw invalid();
    for (const e of [actor,target]) {
      if (byMember.has(e.id)) throw Error('「' + e.name + '」已参与另一组附身，请先脱离');
    }
    // Body ownership follows the actual host entity, never a free-text body
    // description or the last selected target. Each actor owns its own snapshot.
    const {mode,entryWay,abilitySource} = pair || p;
    const group = {id,actor,target,pair,mode,entryWay,abilitySource,organSync:!pair && p.organSync === true};
    byId.set(id,group);
    byMember.set(actor.id,group);
    byMember.set(target.id,group);
  }
  if (p?.active) {
    const actor = person(protagonist);
    const target = person(targets.find(e => e.name === p.targetName));
    const link = p.playerLink;
    if (link && (link.actorId !== actor.id || link.targetId !== target.id)) throw invalid();
    // Older player saves only have a target name. Give the resolved
    // relationship a deterministic key without changing the saved record.
    add(link ? link.id : 'legacy-player:' + JSON.stringify([actor.id,target.id]),actor,target,null);
  }
  function addPair(pair) {
    const actor = person(pair?.actor), target = person(pair?.target);
    if (actor === protagonist) throw invalid();
    for (const ref of [pair.actor,pair.target]) {
      if (!ref.routeId || routes.has(ref.routeId)) throw invalid();
      routes.add(ref.routeId);
    }
    add(pair.id,actor,target,pair);
  }
  for (const pair of rolePairs(p)) addPair(pair);
  for (const pair of additionalPairs) addPair(pair);
  return {byId,byMember};
}
