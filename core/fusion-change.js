import {cleanSource} from './abilities.js';
import {commitBodyRelation, relationSignature} from './body-relation-store.js';
import {databaseOn} from './character-database.js';
import {beginOperation,mergeOperation} from './operation-draft.js';
import {checkVisit, storyVisit} from './story-scope.js';
import {prepareRoleFusion, readControlRelations} from './xeno-control.js';
import {extractXenoSession, itemOccupant, normalizeXeno, projectRoleFusion} from './xeno.js';

const stale = () => Error('融合关系、双方状态或存档已变化，请重新预览');
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);

function record(scope,id,plan) {
  const {actor,target} = plan.recovery || plan;
  return {version:1,id,...scope,mode:plan.mode,controller:plan.controller,resultingGender:plan.resultingGender,
    abilitySource:cleanSource(plan.ability),actor,target};
}

// Only these fields, on normalized detached people. Never apply a client
// snapshot, switch on a display name, or restore an entire old entity.
function replaceFields(next,pair,release) {
  for (const member of [pair.actor,pair.target]) {
    const entity = next.targets.find(e => e.id === member.ref.id);
    const from = release ? member.after : member.before;
    const to = release ? member.before : member.after;
    if (!entity || entity.name !== member.ref.name || entity.originalBody !== member.originalBody ||
        entity.databaseHomeBody !== member.databaseHomeBody || entity.databaseCurrentBody !== member.databaseCurrentBody ||
        Object.keys(from).some(field => entity[field] !== from[field]))
      throw Error('融合涉及的身体或状态已变化，不能覆盖后来的修改');
    Object.assign(entity,to);
  }
}

// Rebuild the forward projection on the proposed originals. Refuse to save
// even a start if this exact pair cannot safely split back to its originals.
function split({xeno,routes},scope,request) {
  const next = normalizeXeno(xeno);
  const pair = next.fusion.pair;
  if (!pair || pair.id !== request.relationId || pair.actor.ref.id !== request.actorId ||
      pair.target.ref.id !== request.targetId || pair.chatKey !== scope.chatKey ||
      pair.sessionId !== scope.sessionId || pair.cardKey !== scope.cardKey) throw stale();
  const {relations} = readControlRelations({xeno:next,routes});
  if (relations.length !== 1 || relations[0].id !== pair.id) throw stale();
  replaceFields(next,pair,true);
  delete next.fusion.pair;
  const restored = normalizeXeno(next);
  // A lock may reapply its raw value on normalization. Neither side may
  // silently diverge from what the recovery record actually restores.
  // Normal separation does not activate the ability a second time. Keep the
  // historical source even if the original item has since been unequipped.
  // The shared wardrobe may now contain an unused, same-name conversion
  // from another chat. It blocks a new start, but isn't a participant in
  // this split. Keep every worn item in the check and the full catalog in
  // the returned state. Never restore a person by matching an item name.
  const items = restored.items.filter(item => item.source !== 'fusion' || itemOccupant(restored,item.id));
  const plan = projectRoleFusion({xeno:{...restored,items},routes},{actorId:request.actorId,targetId:request.targetId,
    mode:pair.mode,abilityKey:null});
  if (!same(record(scope,pair.id,{...plan,ability:pair.abilitySource}),pair)) throw stale();
  return restored;
}

function transition(state,scope,request,expectedPair) {
  if (request.action === 'release') return split(state,scope,request);
  const next = normalizeXeno(state.xeno);
  const plan = projectRoleFusion({xeno:next,routes:state.routes},request);
  const pair = record(scope,request.relationId,plan);
  if (!same(pair,expectedPair)) throw stale();
  replaceFields(next,pair,false);
  next.fusion.pair = pair;
  const saved = normalizeXeno(next);
  const original = split({xeno:saved,routes:state.routes},scope,request);
  if (!same(extractXenoSession(original,true),extractXenoSession(state.xeno,true))) throw stale();
  return saved;
}

// Only the phone holds this confirmation. Its reader also checks the open
// panel, last floor, swipe and chat visit. Never expose the recovery record.
export function prepareFusionChange(backend,read,input) {
  const {activeChatKey:chatKey,xenoSwipeEpoch,revision,operationRevision} = backend;
  const visit = storyVisit(backend), cardKey = backend.cardKey();
  const sessionId = backend.xenoChatRecords.get(chatKey)?.sessionId;
  const scope = {chatKey,sessionId,cardKey};
  function current() {
    checkVisit(backend,visit);
    if (!chatKey || !cardKey || !sessionId || chatKey === cardKey+'|default' ||
        backend.xenoChatRecords.get(chatKey)?.sessionId !== sessionId || databaseOn(backend) ||
        backend.switchingCharacterStorage || backend.xenoSwipeEpoch !== xenoSwipeEpoch ||
        backend.revision !== revision || backend.operationRevision !== operationRevision || backend.writingOperations)
      throw stale();
    const state = read();
    if (state.xeno.cardKey !== cardKey) throw stale();
    return state;
  }
  const {action,actorId,targetId,mode,abilityKey} = input;
  if (!['start','release'].includes(action) || [input.branch,input.releaseBranch].some(b => b != null && b !== '正常分离'))
    throw Error('仅支持独立角色融合和正常分离');
  const initial = current();
  const preview = action === 'start' && prepareRoleFusion(current,{actorId,targetId,mode,abilityKey});
  const relationId = preview ? preview.relation.id : input.relationId;
  const request = {action,actorId,targetId,mode,abilityKey,relationId};
  const expected = relationSignature(initial,request);
  const pair = preview ? record(scope,relationId,preview.relation) : initial.xeno.fusion.pair;
  const actionName = action === 'start' ? 'startRoleFusion' : 'releaseRoleFusion';
  const projected = transition(initial,scope,request,pair);
  const projectedRows = mergeOperation(backend.operationDraft,beginOperation(initial.xeno,actionName),projected);
  const pendingOutput = projectedRows.some(r => r.type === 'roleFusion' && r.id === actorId && r.field === targetId);
  function check() {
    if (relationSignature(current(),request) !== expected) throw stale();
    if (preview) preview.recheck();
  }
  let pending;
  const {currentBody,appearance,bodyBuild} = pair.actor.after;
  return {action,relationId,pendingOutput,actorRef:{...pair.actor.ref},targetRef:{...pair.target.ref},
    mode:pair.mode,controller:pair.controller,resultingGender:pair.resultingGender,
    currentBody,appearance,bodyBuild,ability:structuredClone(preview ? preview.relation.ability : pair.abilitySource),
    confirm() {
      check();
      if (!pending) pending = commitBodyRelation(backend,{request,expected,check,stale,label:'融合',change(state,draft) {
        const next = transition(state,scope,request,pair);
        const rows = mergeOperation(draft,beginOperation(state.xeno,actionName),next);
        if (!same(rows,projectedRows)) throw stale();
        return {next,rows};
      }}).catch(error => { pending = null; throw error; });
      return pending;
    }};
}
