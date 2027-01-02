import {cleanSource} from './abilities.js';
import {commitBodyRelation, relationSignature} from './body-relation-store.js';
import {registerConversion, restorationTarget, restoreConversion} from './fusion-wardrobe.js';
import {databaseOn} from './character-database.js';
import {beginOperation,mergeOperation} from './operation-draft.js';
import {checkVisit, storyVisit} from './story-scope.js';
import {prepareRoleFusion, readControlRelations} from './xeno-control.js';
import {extractXenoSession, itemOccupant, normalizeXeno, possessionRoster, projectConversionItem, projectRoleFusion} from './xeno.js';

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
function split({xeno,routes},scope,request,{conversion = false} = {}) {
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
  // A conversion preview, unlike normal separation, must also detect
  // collisions with unused conversions in the shared catalog.
  const items = conversion ? restored.items
    : restored.items.filter(item => item.source !== 'fusion' || itemOccupant(restored,item.id));
  const source = pair.abilitySource;
  const abilityKey = conversion && source ? JSON.stringify([source.itemId,source.name]) : null;
  const plan = projectRoleFusion({xeno:{...restored,items},routes},{actorId:request.actorId,targetId:request.targetId,
    mode:pair.mode,abilityKey});
  if (!same(record(scope,pair.id,{...plan,ability:conversion ? plan.ability : source}),pair)) throw stale();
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

// The host reader also checks the panel, last floor, swipe and chat visit.
function fusionSession(backend,read) {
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
  function register(state,relationId) {
    const roles = backend.xenoChatRecords.get(chatKey)?.roles;
    const next = registerConversion(state,scope,relationId,roles);
    const entry = next.fusion.conversions.find(e => e.pair.id === relationId);
    // Check the inverse on a detached state before committing either branch.
    restoreConversion({xeno:next,routes:state.routes},scope,
      {relationId,itemId:entry.itemId,targetId:entry.pair.target.ref.id},roles);
    return next;
  }
  return {current,scope,register};
}

// The existing conversion rule restores the caster and converts
// the target, even when the target controls the combined body. The identity
// list is not a grant of ownership, an equip target or a list of permissions.
export function previewFusionConversion(backend,read,{relationId,actorId,targetId,branch}) {
  const category = branch === '皮躯化' ? 'skin_suit' : branch === '肉躯化' ? 'flesh_ring' : null;
  if (!category) throw Error('请选择皮躯化或肉躯化');
  const {current,scope,register} = fusionSession(backend,read);
  const request = {relationId,actorId,targetId};
  function project(state) {
    const restored = split(state,scope,request,{conversion:true});
    const pair = state.xeno.fusion.pair;
    const actor = restored.targets.find(e => e.id === actorId);
    const target = restored.targets.find(e => e.id === targetId);
    // Never reuse the player's deterministic item IDs or inherit their
    // previous images and voice bindings in a different chat.
    const itemId = 'role_fusion_'+pair.id;
    const reserved = [itemId,'fusion_skin_'+targetId,'fusion_ring_'+targetId];
    if (reserved.some(id => itemOccupant(restored,id) || restored.items.some(item => item.id === id) ||
        restored.deletedItemIds.includes(id) || restored.itemVoiceBindings[id]))
      throw Error('发现已有转化装备编号或绑定，请先核对衣柜');
    if (restored.items.length >= 200) throw Error('衣柜已满，请先整理再转化');
    if (restored.fusion.conversions?.some(row => row.pair.chatKey !== scope.chatKey ||
        row.pair.sessionId !== scope.sessionId || row.pair.cardKey !== scope.cardKey ||
        [actorId,targetId].includes(row.pair.target.ref.id))) throw stale();
    const {identity,gender,appearance,bodyBuild,physiology,voiceRole} = target;
    const source = {identity,gender,appearance,bodyBuild,physiology,voiceRole};
    const seed = {version:1,pair,branch,itemId,source};
    const {item,after} = projectConversionItem(seed);
    if (item.category !== category || item.id !== itemId) throw stale();
    const {protagonist} = readControlRelations(state);
    const identities = possessionRoster(state);
    if (protagonist?.name && typeof protagonist.routeId === 'string' &&
        protagonist.routeId.trim() === protagonist.routeId && protagonist.routeId.length <= 120)
      identities.push(protagonist);
    const view = {relationId,branch,category,itemId,itemName:item.name,mode:pair.mode,controller:pair.controller,
      restores:{...pair.actor.ref,body:actor.currentBody || actor.originalBody},
      converts:{...pair.target.ref,body:target.currentBody || target.originalBody},
      identities,ownerRef:null};
    return {view,restored,entry:{...seed,after},signature:relationSignature(state,request)};
  }
  const {view:initial,signature:expected} = project(current());
  let selection;
  function checked(state = current()) {
    const fresh = project(state);
    if (fresh.signature !== expected || !same(fresh.view,initial)) throw stale();
    return fresh;
  }
  return {preview:structuredClone(initial),recheck:() => checked().view,
    chooseOwner(ref) {
      selection = null;
      const {view} = checked();
      const ownerRef = view.identities.find(r => r.id === ref?.id && r.name === ref.name && r.routeId === ref.routeId);
      if (!ownerRef) throw Error('请手动选择登记唯一的剧情所有者');
      // Bind the confirmation to the canonical identity, not the mutable selection.
      selection = ownerRef;
      const check = () => {
        if (selection !== ownerRef) throw stale();
        checked();
      };
      let pending;
      return {preview:structuredClone({...view,ownerRef}),confirm() {
        if (!pending) pending = commitBodyRelation(backend,{
          request,expected,check,stale,label:'融合转化',
          change(state,draft) {
            const {restored,entry} = checked(state);
            const target = restored.targets.find(e => e.id === targetId);
            Object.assign(target,entry.after);
            const receipt = {...entry,ownerRef};
            (restored.fusion.conversions ??= []).push(receipt);
            const next = normalizeXeno(restored);
            const saved = next.targets.find(e => e.id === targetId);
            if (!same(next.fusion.conversions.at(-1),receipt) ||
                Object.keys(entry.after).some(k => saved[k] !== entry.after[k])) throw stale();
            const registered = register({xeno:next,routes:state.routes},relationId);
            const rows = mergeOperation(draft,beginOperation(state.xeno,'convertRoleFusion'),registered);
            return {next:registered,rows};
          }
        }).then(result => ({...result,relationId,itemId:initial.itemId,catalogPending:false}))
          .catch(error => { pending = null; throw error; });
        return pending;
      }};
    }};
}

// Resume a pre-registration handoff by its original relationship. Never
// substitute a different target, change the nominal owner, or convert twice.
export function prepareFusionRegistration(backend,read,relationId) {
  const {current,register} = fusionSession(backend,read);
  const state = current();
  const row = state.xeno.fusion.conversions?.find(e => e.pair.id === relationId);
  if (!row || row.registered) throw Error('没有对应的待登记转化装备');
  const {actor,target} = row.pair;
  const request = {relationId,actorId:actor.ref.id,targetId:target.ref.id};
  const expected = relationSignature(state,request);
  const check = () => {
    if (relationSignature(current(),request) !== expected) throw stale();
  };
  const project = ({xeno,routes}) => register({xeno:normalizeXeno(xeno),routes},relationId);
  project(state);
  let pending;
  return {itemId:row.itemId,ownerRef:{...row.ownerRef},targetRef:{...target.ref},branch:row.branch,
    confirm() {
      if (!pending) pending = commitBodyRelation(backend,{
        request,expected,check,stale,label:'转化装备登记',
        change(live,draft) {
          const next = project(live);
          return {next,rows:mergeOperation(draft,beginOperation(live.xeno,'convertRoleFusion'),next)};
        }
      }).catch(error => { pending = null; throw error; });
      return pending;
    }};
}

// Only the role-conversion wardrobe entry can open this plan. Never accept
// an owner, serialized body, equipment template or replacement role from UI.
export function prepareFusionRestoration(backend,read,{relationId,itemId,targetId}) {
  const {current,scope} = fusionSession(backend,read);
  const roles = () => backend.xenoChatRecords.get(scope.chatKey)?.roles;
  const request = {relationId,itemId,targetId};
  const state = current();
  const {entry,item} = restorationTarget(state,scope,request,roles());
  const expected = relationSignature(state,request);
  function check() {
    const live = current();
    if (relationSignature(live,request) !== expected) throw stale();
    restorationTarget(live,scope,request,roles());
  }
  let pending;
  return {relationId,itemId,itemName:item.name,targetRef:{...entry.pair.target.ref},
    originalBody:entry.pair.target.originalBody,confirm() {
      if (!pending) pending = commitBodyRelation(backend,{
        request,expected,check,stale,label:'转化角色还原',
        change(live,draft) {
          const next = restoreConversion(live,scope,request,roles());
          const rows = mergeOperation(draft,beginOperation(live.xeno,'restoreRoleFusion'),next);
          return {next,rows,retiredItemId:itemId};
        }
      }).catch(error => { pending = null; throw error; });
      return pending;
    }};
}

// Only the phone holds this confirmation. Never expose the recovery record.
export function prepareFusionChange(backend,read,input) {
  const {current,scope} = fusionSession(backend,read);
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
