import {cleanSource} from './abilities.js';
import {cardRoutes} from './routes.js';
import {
  POSSESSION_MODES, FUSION_MODES, PARASITE_MODES,
  possessionRoster, relationPlayer, validatePossessions
} from './xeno.js';

// Only physical participants of this particular result count. For a layered
// body, callers must first establish the participants of its inputs. Neither
// sharing a caster with another result nor owning an item is such a link.
export function bodyControlPriority(protagonist, participants, modeControllerId) {
  const members = new Map();
  for (const person of participants) {
    const prior = members.get(person.id);
    if (!person.id || (prior && (prior.name !== person.name || prior.routeId !== person.routeId)))
      throw Error('结果身体的参与者身份不一致');
    members.set(person.id,person);
  }
  if (modeControllerId != null && !members.has(modeControllerId))
    throw Error('主导者未参与该身体，无法确认控制关系');
  const member = protagonist?.routeId && members.get(protagonist.id);
  if (member && (member.routeId !== protagonist.routeId || member.name !== protagonist.name))
    throw Error('主角身份与结果身体记录不一致');
  // Priority in a dispute is separate from the current mode or a voluntary handoff.
  return {modeControllerId, highestControllerId:member ? member.id : modeControllerId};
}

// Read one already loaded local chat. No normalization, host creation, storage
// writes or action handles. Never use this snapshot as permission to mutate:
// even a stable relation ID is not a chat, swipe or revision check.
export function readControlRelations({xeno,routes}) {
  const registered = cardRoutes(routes,xeno.cardKey);
  const role = relationPlayer(xeno,registered);
  const player = xeno.protagonist;
  const verified = role?.routeId && registered.filter(r => r.id === role.routeId).length === 1 &&
    !registered.some(r => r.id !== role.routeId && (r.name === player.name || r.aliases?.includes(player.name))) &&
    !xeno.targets.some(t => t.id === player.id || t.name === player.name);
  const slot = {id:player.id,name:player.name,routeId:verified ? role.routeId : ''};
  const protagonist = verified ? slot : null;
  const roster = possessionRoster({xeno,routes:registered});
  function participant(entity) {
    if (entity === player) return slot;
    const ref = roster.find(r => r.id === entity.id && r.name === entity.name);
    if (!ref) throw Error('关系中的角色无法唯一对应当前角色页');
    return ref;
  }
  // Legacy fusion and parasite entries store the host by name only. Require
  // an exact unique match and keep the weaker binding visible to callers.
  function namedHost(name) {
    const ref = roster.find(r => r.name === name);
    if (!ref) throw Error('旧记录中的宿主无法唯一对应当前角色页');
    return ref;
  }

  const relations = [], ids = new Set();
  function add(kind,id,actor,target,entry,body,controller,nameOnly) {
    if (!id || ids.has(id) || actor.id === target.id) throw Error('控制关系标识缺失或重复');
    ids.add(id);
    relations.push({
      kind,id,nameOnly,actor,target,body,mode:entry.mode,
      abilitySource:cleanSource(entry.abilitySource),
      ...bodyControlPriority(protagonist,[actor,target],controller)
    });
  }

  const groups = validatePossessions(xeno,registered);
  for (const group of groups.byId.values()) {
    const actor = participant(group.actor), target = participant(group.target);
    if (!POSSESSION_MODES.includes(group.mode)) throw Error('无法识别附身模式');
    add('possession',group.id,actor,target,group,{kind:'host',ownerId:target.id},
      group.mode === '浅层共鸣' ? target.id : actor.id, !group.pair && !xeno.possession.playerLink);
  }

  const fusion = xeno.fusion;
  if (fusion.active) {
    const target = namedHost(fusion.targetName);
    if (!FUSION_MODES.includes(fusion.mode) ||
        !['目标意志主导','暂时授予目标','使用者主导'].includes(fusion.controller))
      throw Error('无法识别融合控制状态');
    // Display key only. A split followed by a new fusion can reuse it.
    const id = 'legacy-fusion:' + JSON.stringify([slot.id,target.id]);
    add('fusion',id,slot,target,fusion,{kind:'fusion',ownerId:null},
      fusion.controller === '使用者主导' ? slot.id : target.id,true);
  }

  const {bodyHost,scions} = xeno.parasite;
  for (const entry of [bodyHost,...scions]) {
    if (!entry) continue;
    if (!PARASITE_MODES.includes(entry.mode) || entry.kind !== (entry === bodyHost ? 'body' : 'scion'))
      throw Error('无法识别寄生关系');
    const target = namedHost(entry.targetName);
    // A remote scion is its own component, never the caster's external body.
    // The mode alone does not establish control over the whole host.
    const expanded = entry.site === 'back_hulk' && entry.form.startsWith('激活态');
    add('parasite',entry.id,slot,target,entry,
      {kind:'component',type:entry.kind,hostId:target.id,site:entry.site,form:entry.form},
      expanded ? target.id : null,true);
  }
  return {protagonist,relations};
}
