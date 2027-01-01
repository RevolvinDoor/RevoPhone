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

// A recomputed swipe describes the live bodies for status history. Keep the
// original relationship keys separately if recomputation would replace them.
function possessionOrigin(session) {
  if (!session?.possession) return null;
  const person = e => [e.id,e.name,e.originalBody || '',e.currentBody || '',e.databaseCurrentBody || ''];
  try {
    return [...indexPossessions(session).byId.values()].map(({id,actor,target,pair}) =>
      [id,person(actor),person(target),pair?.actor.routeId || '',pair?.target.routeId || '']);
  } catch {
    // A malformed legacy record cannot authorize a write to a current group.
    return null;
  }
}

export function replayPossessions(current, snapshot, verified) {
  const live = possessionOrigin(current);
  const recorded = snapshot?.possessionOrigin;
  const prior = recorded ? recorded.groups : possessionOrigin(snapshot);
  const valid = groups => Array.isArray(groups) && groups.every(g => Array.isArray(g) && g[0] &&
    [g[1],g[2]].every(p => Array.isArray(p) && p[0]));
  const known = verified && !recorded?.unknown && valid(prior) && valid(live);
  const old = valid(prior) ? prior : [];
  const now = live || [];
  const ids = new Set(), names = new Set();
  function protect(id,name) {
    if (id) ids.add(id);
    if (name) names.add(name);
  }
  function excludeUnresolved(session) {
    const p = session?.possession;
    if (p?.active) {
      protect('__protagonist__',session.protagonist?.name);
      protect(p.playerLink?.targetId,p.targetName);
    }
    for (const pair of [p?.pair,...(Array.isArray(p?.extraPairs) ? p.extraPairs : [])]) {
      for (const ref of [pair?.actor,pair?.target]) protect(ref?.id,ref?.name);
    }
  }
  if (recorded?.unknown) {
    if (Array.isArray(recorded.ids)) for (const id of recorded.ids) protect(id);
    if (Array.isArray(recorded.names)) for (const name of recorded.names) protect(null,name);
  }
  if (!valid(prior)) excludeUnresolved(snapshot);
  if (!live) excludeUnresolved(current);
  function excludeChanged(groups, others) {
    const keys = new Set(others.map(row => JSON.stringify(row)));
    for (const g of groups) {
      if (known && keys.has(JSON.stringify(g))) continue;
      for (const [id,name] of [g[1],g[2]]) protect(id,name);
    }
  }
  excludeChanged(old,now);
  excludeChanged(now,old);
  // An unverified swipe only records exclusions. Its recomputed relationship
  // must never authorize a later replay.
  if (!ids.size && !names.size) return {};
  for (const entity of [current.protagonist,...current.targets]) {
    if (ids.has(entity.id) && entity.name) names.add(entity.name);
  }
  return {
    skip: (entity,name) => ids.has(entity?.id) || names.has(entity?.name) || names.has(name) || ids.has(name),
    origin: known ? {groups:old} : {unknown:true,ids:[...ids],names:[...names]}
  };
}
