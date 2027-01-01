import {equippedAbilities} from './abilities.js';
import {beginOperation, mergeOperation} from './operation-draft.js';
import {sameVisit, storyVisit} from './story-scope.js';
import {changePossessionGroup, extractXenoSession, possessionRoster, resolveWear} from './xeno.js';

const stale = () => Error('附身关系、正文或存档已变化，请重新确认');
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const metadata = value => JSON.stringify(value, (_,v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);

// Capture the original bodies as well as the projected result. An actor's
// pre-possession appearance and the source gear can disappear from the latter.
function signature({xeno,routes}, request) {
  const participants = [xeno.protagonist,...xeno.targets].filter(e =>
    e.id === request.actorId || e.id === request.targetId);
  return JSON.stringify([extractXenoSession(xeno,true),possessionRoster({xeno,routes}),
    participants.map(e => {
      const wear = resolveWear(xeno,e);
      return [e.id,wear.bodySource,wear.body?.itemId,wear.equipped.map(i => [i.id,i.instanceId]),
        equippedAbilities(xeno,e,wear)];
    })]);
}

// read() is the host's visit/session/revision/swipe guard. The caller receives
// labels and a one-shot confirmation, never a writable projected session.
export function preparePossessionChange(backend,read,input) {
  const request = structuredClone(input);
  const initial = read(), expected = signature(initial,request);
  const operationRevision = backend.operationRevision;
  const relationId = request.action === 'start' ? crypto.randomUUID() : request.relationId;
  const {next,action} = changePossessionGroup(initial,request,relationId);
  const source = request.abilityKey && [initial.xeno.protagonist,...initial.xeno.targets].find(e => e.id === request.actorId);
  const ability = source ? equippedAbilities(initial.xeno,source).find(a => a.key === request.abilityKey && a.module === 'possession') : null;
  const members = [next.protagonist,...next.targets];
  const name = id => members.find(e => e.id === id)?.name || '主角';
  function check() {
    if (signature(read(),request) !== expected || backend.operationRevision !== operationRevision ||
        backend.writingOperations) throw stale();
  }
  let pending;
  return {action,relationId,ability,actor:name(request.actorId),target:name(request.targetId),confirm() {
    check();
    if (!pending) {
      pending = commit(backend,request,relationId,expected,check).catch(error => { pending = null; throw error; });
    }
    return pending;
  }};
}

function commit(backend,request,relationId,expected,check) {
  const {activeChatKey:key,apps,xenoChatWrites:writes,xenoSwipeEpoch,revision,operationRevision} = backend;
  const visit = storyVisit(backend);
  const pending = Promise.resolve(writes.get(key)).then(async () => {
    check();
    const record = backend.xenoChatRecords.get(key), store = backend.xenoChatStores.get(key);
    if (!record?.sessionId || record.version !== 2 || record.chatKey !== key ||
        record.session?.cardKey !== backend.cardKey() || !Number.isSafeInteger(record.updatedAt)) throw stale();
    const id = 'xeno-chat:'+key;
    const draft = backend.operationDraft;
    const current = () => {
      check();
      const state = {xeno:backend.settings.xeno,routes:backend.routesHere()};
      if (backend.apps !== apps || backend.xenoChatRecords.get(key) !== record ||
          backend.operationDraft !== draft || signature(state,request) !== expected ||
          !same(record.session,extractXenoSession(state.xeno,true))) throw stale();
      return state;
    };
    const remote = await store?.read();
    const matches = value => value?.chatKey === key && value.version === record.version &&
      value.sessionId === record.sessionId && value.updatedAt === record.updatedAt &&
      metadata(value.session) === metadata(record.session) && metadata(value.operationDraft) === metadata(draft);
    if (remote && !matches(remote)) throw stale();
    const state = current();
    const {next,action} = changePossessionGroup(state,request,relationId);
    const rows = mergeOperation(draft,beginOperation(state.xeno,action),next);
    const session = extractXenoSession(next,true);
    const unaffected = s => [s.protagonist,...s.targets,...s.targetPool]
      .filter(e => e.id !== request.actorId && e.id !== request.targetId);
    if (!same(unaffected(session),unaffected(record.session))) throw stale();
    const saved = await apps.change(id,doc => {
      current();
      if (doc.kind !== 'xeno-chat' || doc.at !== record.updatedAt || !matches(doc)) throw stale();
      doc.session = session;
      doc.operationDraft = rows;
      doc.at = doc.updatedAt = Math.max(Date.now(),record.updatedAt+1);
    });
    // A navigation or parallel edit may land between the IDB request and
    // transaction completion. Revert only if the entire committed row is ours.
    try { current(); } catch (error) {
      try {
        await apps.change(id,doc => {
          const {scope,...publicDoc} = doc;
          if (!same(publicDoc,saved)) throw stale();
          doc.session = record.session;
          doc.operationDraft = draft;
          doc.at = doc.updatedAt = record.updatedAt;
        });
      } catch {
        throw Error('存档已再次变化，无法确认恢复结果，请回原聊天核对附身记录');
      }
      throw error;
    }
    const {id:docId,kind,at,...payload} = saved;
    backend.xenoChatRecords.set(key,payload);
    backend.xenoSessions.set(key,payload.session);
    backend.settings.xeno = next;
    backend.operationDraft = rows;
    backend.operationRevision++;
    backend.revision++;
    backend.emit('xeno',{xeno:backend.cardState().xeno});
    const live = () => sameVisit(backend,visit) && backend.xenoChatRecords.get(key) === payload &&
      backend.xenoSwipeEpoch === xenoSwipeEpoch && backend.revision === revision+1 &&
      backend.operationRevision === operationRevision+1;
    const latest = remote && await store.read().catch(() => null);
    const mirrored = !!(matches(latest) && live() && await store.write({...latest,
      session:payload.session,operationDraft:payload.operationDraft,updatedAt:payload.updatedAt}).catch(() => false));
    if (!live()) throw Error('本机已保存，请回原聊天核对附身记录');
    return {mirrored};
  });
  writes.set(key,pending.then(() => {}, () => {}));
  return pending;
}
