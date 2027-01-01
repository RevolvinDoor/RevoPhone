import {cleanSource} from './abilities.js';
import {cardRoutes} from './routes.js';
import {STATUS_OUTFIT_FIELDS} from './character-status.js';
import {
  POSSESSION_MODES, FUSION_MODES, PARASITE_MODES,
  possessionRoster, relationPlayer, validatePossessions, projectRoleFusion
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

function fusionControllerId(fusion,actor,target) {
  if (!FUSION_MODES.includes(fusion.mode) ||
      !['目标意志主导','暂时授予目标','使用者主导'].includes(fusion.controller))
    throw Error('无法识别融合控制状态');
  return fusion.controller === '使用者主导' ? actor.id : target.id;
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
  if (fusion.pair) {
    const pair = fusion.pair;
    const members = [pair.actor,pair.target].map(({ref,originalBody,databaseHomeBody,databaseCurrentBody,after}) => {
      const member = roster.find(r => r.id === ref.id && r.name === ref.name && r.routeId === ref.routeId);
      const entity = xeno.targets.find(e => e.id === ref.id);
      if (!member || entity.originalBody !== originalBody || entity.databaseHomeBody !== databaseHomeBody ||
          entity.databaseCurrentBody !== databaseCurrentBody || entity.currentBody !== after.currentBody ||
          entity.baseSnapshot || entity.livingMount.layers.length || groups.byMember.has(ref.id))
        throw Error('融合双方身份或身体已变化，请核对原关系');
      return member;
    });
    const [actor,target] = members;
    if (fusion.active || pair.cardKey !== xeno.cardKey) throw Error('融合记录与当前角色卡或形态冲突');
    add('fusion',pair.id,actor,target,pair,{kind:'fusion',ownerId:null},fusionControllerId(pair,actor,target),false);
  }
  if (fusion.active) {
    const target = namedHost(fusion.targetName);
    // Display key only. A split followed by a new fusion can reuse it.
    const id = 'legacy-fusion:' + JSON.stringify([slot.id,target.id]);
    add('fusion',id,slot,target,fusion,{kind:'fusion',ownerId:null},
      fusionControllerId(fusion,slot,target),true);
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

// Only the dedicated transaction may add/remove a pair. A generic settings,
// role or catalog save can otherwise invalidate a later split without ever
// going through the body editor. Keep unrelated changes (e.g. cognition).
export function preserveRoleFusion(previous,{xeno,routes},chatKey,sessionId) {
  const pair = previous.fusion?.pair;
  if (!pair && !xeno.fusion?.pair) return;
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  if (!pair || pair.chatKey !== chatKey || pair.sessionId !== sessionId || !same(pair,xeno.fusion.pair))
    throw Error('融合关系或聊天已变化，请重新读取当前状态');
  const {relations} = readControlRelations({xeno,routes});
  if (relations.length !== 1 || relations[0].id !== pair.id) throw Error('请先解除角色间融合');
  const fields = ['originalBody','currentBody','changeReason','hostingState','gender','appearance',
    'bodyBuild','physiology','bodySourceAbility','lowerBodyAppearance','lowerBodyState','organs',
    'predatorTail','orificeMods','voreStorage','statusLocks','outfit','livingMount','abilityEffects'];
  for (const {ref} of [pair.actor,pair.target]) {
    const before = previous.targets.find(e => e.id === ref.id);
    const after = xeno.targets.find(e => e.id === ref.id);
    if (!before || !after || fields.some(k => !same(before[k],after[k])))
      throw Error('请先正常分离，再修改双方身体或穿戴');
    for (const slot of STATUS_OUTFIT_FIELDS) {
      const id = after.outfit[slot+'ItemId'];
      if (!id) continue;
      const items = xeno.items.filter(i => i.id === id);
      if (items.length !== 1 || !items[0].owned || items[0].category !== 'apparel' || items[0].slot !== slot)
        throw Error('该单品由融合中的角色穿戴，请先正常分离');
    }
  }
}

// One ID per proposed relationship, reused on revalidation. The host supplies
// a live chat/session/swipe reader. No caller-provided ID, controller or
// recovery values can enter the plan. No relationship is installed here.
export function prepareRoleFusion(read,{actorId,targetId,mode,abilityKey}) {
  const id = crypto.randomUUID();
  const project = () => {
    const state = read();
    const {protagonist,relations} = readControlRelations(state);
    if (relations.length) throw Error('已有附身、融合或寄生，暂不预览叠加形态');
    const plan = projectRoleFusion(state,{actorId,targetId,mode,abilityKey});
    const actor = plan.actor.ref, target = plan.target.ref;
    const control = bodyControlPriority(protagonist,[actor,target],fusionControllerId(plan,actor,target));
    const relation = {id,kind:'fusion',body:{kind:'fusion',ownerId:null},actor,target,mode,...control,
      controller:plan.controller,resultingGender:plan.resultingGender,
      abilitySource:cleanSource(plan.ability),ability:plan.ability,
      recovery:{actor:plan.actor,target:plan.target}};
    // Different inputs can produce identical fields (e.g. the same resulting
    // gender). Compare the inputs too, without adding them to the restore set.
    const inputs = [actor,target].map(ref => {
      const e = state.xeno.targets.find(t => t.id === ref.id);
      return [e.gender,e.statusLocks,e.outfit,e.databaseHomeBody,e.databaseCurrentBody];
    });
    return {relation,signature:JSON.stringify([relation,inputs])};
  };
  const {relation,signature} = project();
  return {relation, recheck() {
    const fresh = project();
    if (fresh.signature !== signature) throw Error('融合双方的身份、身体或能力已变化，请重新预览');
    return fresh.relation;
  }};
}
