import {STATUS_OUTFIT_FIELDS} from './character-status.js';
import {extractXenoSession, itemOccupant, resolveWear} from './xeno.js';
import {sameVisit, storyVisit} from './story-scope.js';

const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const stale = () => Error('穿戴或聊天存档已变化，请重新打开衣柜核对');
// Native metadata can round-trip the same JSON object with reordered keys.
const metadata = value => JSON.stringify(value, (_,v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);

// The active target and its pool entry can be aliases in memory and separate
// objects on disk. Never write the card baseline or another chat's copy.
function outfits(xeno, {wearer, slot, text, item}, unlink) {
  const person = [xeno.protagonist,...xeno.targets].find(e => e.id === wearer.id);
  if (!person || (person.name || '主角') !== wearer.name) throw stale();
  const copies = person === xeno.protagonist ? [person] :
    [person,...xeno.targetPool.filter(e => e.id === wearer.id || e.name === person.name)];
  if (copies.length > 2 || copies.some(e => e.id !== wearer.id || e.name !== person.name ||
      e.statusLocks?.[slot] || e.outfit[slot] !== text || e.outfit[slot+'ItemId'] !== (unlink ? item.id : '')))
    throw stale();
  return copies.map(e => e.outfit);
}

// Serialize with ordinary chat saves. The existing xeno-chat document is the
// local commit point. No inventory purchase, equip action or settings save.
export function saveWornLink(backend, link, check, openUndo) {
  return changeLink(backend,link,check,openUndo,false);
}

function changeLink(backend, link, check, openUndo, unlink) {
  if (link.kind !== 'link' || !STATUS_OUTFIT_FIELDS.includes(link.slot) || !link.item?.id) throw stale();
  check();
  const {activeChatKey:key, apps, xenoChatWrites:writes} = backend;
  const previous = writes.get(key);
  const pending = Promise.resolve(previous).then(async () => {
    check();
    const {wearer, slot, item} = link;
    const visit = storyVisit(backend);
    const record = backend.xenoChatRecords.get(key);
    const store = backend.xenoChatStores.get(key);
    const id = 'xeno-chat:'+key, field = slot+'ItemId';
    const nextId = unlink ? '' : item.id;
    if (!record?.sessionId || record.chatKey !== key || record.version !== 2 ||
        !Number.isSafeInteger(record.updatedAt) || record.session?.cardKey !== backend.cardKey()) throw stale();

    function current() {
      check();
      if (backend.apps !== apps || backend.xenoChatRecords.get(key) !== record ||
          !same(record.session,extractXenoSession(backend.settings.xeno,true))) throw stale();
      if (backend.operationDraft.some(r => r.type === 'outfit' && r.id === wearer.id && r.field === slot))
        throw Error('该栏尚有待输出的正文操作，请先处理再关联');
      const xeno = backend.settings.xeno;
      const target = [xeno.protagonist,...xeno.targets].find(e => e.id === wearer.id);
      if (!target || (target.currentBody || target.originalBody) !== wearer.body ||
          (resolveWear(xeno,target).body?.itemId || '') !== wearer.bodyItemId) throw stale();
      const pieces = xeno.items.filter(i => i.id === item.id);
      const occupied = itemOccupant(xeno,item.id);
      if (pieces.length !== 1 || !pieces[0].owned || pieces[0].category !== 'apparel' || pieces[0].slot !== slot ||
          (unlink ? occupied?.entity.id !== wearer.id || occupied.slot !== slot : occupied)) throw stale();
      return outfits(xeno,link,unlink);
    }

    const remote = await store?.read();
    if (remote && (remote.version !== record.version || remote.sessionId !== record.sessionId || remote.chatKey !== key ||
        !Number.isSafeInteger(remote.updatedAt) || remote.updatedAt > record.updatedAt ||
        (remote.updatedAt === record.updatedAt && metadata(remote.session) !== metadata(record.session))))
      throw stale();
    const saved = await apps.change(id, doc => {
      current();
      if (doc.kind !== 'xeno-chat' || doc.chatKey !== key || doc.version !== 2 ||
          doc.sessionId !== record.sessionId || doc.updatedAt !== record.updatedAt || doc.at !== doc.updatedAt ||
          !same(doc.session,record.session) || !same(doc.operationDraft,backend.operationDraft)) throw stale();
      for (const outfit of outfits(doc.session,link,unlink)) outfit[field] = nextId;
      doc.at = doc.updatedAt = Math.max(Date.now(),record.updatedAt+1);
    });

    // A visit or edit can change between the IDB request and tx.oncomplete.
    // Compensate only our exact write, never replay a whole older snapshot.
    let live;
    try { live = current(); }
    catch (error) {
      try {
        await apps.change(id, doc => {
          const {scope,...publicDoc} = doc;
          if (!same(publicDoc,saved)) throw stale();
          for (const outfit of outfits(doc.session,link,!unlink)) outfit[field] = unlink ? item.id : '';
          doc.at = doc.updatedAt = record.updatedAt;
        });
      } catch {
        throw Error('穿戴记录已变化，无法确认本机恢复结果，请重新打开原聊天核对');
      }
      throw error;
    }
    for (const outfit of live) outfit[field] = nextId;
    const {id:docId, kind, at, ...payload} = saved;
    backend.xenoChatRecords.set(key,payload);
    backend.xenoSessions.set(key,saved.session);
    backend.revision++;
    const after = openUndo();
    backend.emit('xeno',{xeno:backend.cardState().xeno});
    // Never promote an older file's other fields or overwrite independent edits.
    // A missing/lagging file can catch up on the next regular chat save.
    let mirrored = false;
    const latest = remote?.updatedAt === record.updatedAt ? await store.read().catch(() => null) : null;
    if (latest?.updatedAt === record.updatedAt && latest.sessionId === record.sessionId && latest.chatKey === key &&
        metadata(latest.session) === metadata(record.session) && sameVisit(backend,visit) &&
        backend.xenoChatRecords.get(key) === payload) {
      mirrored = await store.write({...latest, session:structuredClone(saved.session), updatedAt:saved.updatedAt})
        .catch(() => false);
    }
    try {
      after();
      if (backend.xenoChatRecords.get(key) !== payload) throw stale();
    } catch {
      throw Error('本机已保存，请回原聊天核对穿戴记录');
    }
    return {mirrored, ...(!unlink && {undo:() => changeLink(backend,link,after,openUndo,true)})};
  });
  writes.set(key,pending.then(() => {}, () => {}));
  return pending;
}
