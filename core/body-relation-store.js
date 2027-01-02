import {equippedAbilities} from './abilities.js';
import {sameVisit, storyVisit} from './story-scope.js';
import {extractXenoSession, possessionRoster, resolveWear} from './xeno.js';

const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const metadata = value => JSON.stringify(value, (_,v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);

// Capture the original bodies as well as the projected result. An actor's
// original appearance and the source gear can disappear from the latter.
export function relationSignature({xeno,routes}, request) {
  const participants = [xeno.protagonist,...xeno.targets].filter(e =>
    e.id === request.actorId || e.id === request.targetId);
  return JSON.stringify([extractXenoSession(xeno,true),possessionRoster({xeno,routes}),
    participants.map(e => {
      const wear = resolveWear(xeno,e);
      return [e.id,wear.bodySource,wear.body?.itemId,wear.equipped.map(i => [i.id,i.instanceId]),
        equippedAbilities(xeno,e,wear)];
    })]);
}

// Serialize with the other saves for this chat. Only a trusted core transition
// can supply the new session. The local chat document is the commit point.
export function commitBodyRelation(backend,{request,expected,check,stale,label,change}) {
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
          backend.operationDraft !== draft || relationSignature(state,request) !== expected ||
          !same(record.session,extractXenoSession(state.xeno,true))) throw stale();
      return state;
    };
    const remote = await store?.read();
    const matches = value => value?.chatKey === key && value.version === record.version &&
      value.sessionId === record.sessionId && value.updatedAt === record.updatedAt &&
      metadata(value.session) === metadata(record.session) && metadata(value.operationDraft) === metadata(draft);
    if (remote && !matches(remote)) throw stale();
    const state = current();
    const {next,rows,retiredItemId} = change(state,draft);
    const session = extractXenoSession(next,true);
    const unaffected = s => [s.protagonist,...s.targets,...s.targetPool]
      .filter(e => e.id !== request.actorId && e.id !== request.targetId);
    const previous = unaffected(record.session);
    if (retiredItemId) {
      // Normalization drops the obsolete per-item state of a former wearer.
      // Permit only that exact key to disappear, never another item's record,
      // a lock, a worn layer, or the former wearer's own body state.
      const retired = record.session.fusion.conversions?.find(e => e.registered &&
        e.pair.id === request.relationId && e.pair.target.ref.id === request.targetId && e.itemId === retiredItemId);
      if (!retired || request.itemId !== retiredItemId || next.items.some(i => i.id === retiredItemId) ||
          session.fusion.conversions?.some(e => e.itemId === retiredItemId)) throw stale();
      const source = 'item:'+retiredItemId;
      for (const [index,person] of previous.entries()) {
        if (!person.lowerBodyRecords?.[source]) continue;
        const lowerBodyRecords = {...person.lowerBodyRecords};
        delete lowerBodyRecords[source];
        previous[index] = {...person,lowerBodyRecords};
      }
    }
    if (!same(unaffected(session),previous)) throw stale();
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
        throw Error('存档已再次变化，无法确认恢复结果，请回原聊天核对' + label + '记录');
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
    if (!live()) throw Error('本机已保存，请回原聊天核对' + label + '记录');
    return {mirrored};
  });
  writes.set(key,pending.then(() => {}, () => {}));
  return pending;
}
