import {STATUS_OUTFIT_FIELDS} from './character-status.js';
import {extractXenoSession, itemOccupant, possessionRoster, resolveWear, xenoRegisterItem} from './xeno.js';
import {sameVisit, storyVisit} from './story-scope.js';
import {requireSeparateBody} from './fusion-scope.js';
import {readControlRelations} from './xeno-control.js';

const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const stale = () => Error('穿戴或聊天存档已变化，请重新打开衣柜核对');
const registrationId = /^crafted_worn_[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
// Native metadata can round-trip the same JSON object with reordered keys.
const metadata = value => JSON.stringify(value, (_,v) => v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);

// The active target and its pool entry can be aliases in memory and separate
// objects on disk. Never write the card baseline or another chat's copy.
function outfits(xeno, {wearer, slot, text, item}, unlink) {
  const person = [xeno.protagonist,...xeno.targets].find(e => e.id === wearer.id);
  if (!person || (person.name || '主角') !== wearer.name) throw stale();
  requireSeparateBody(xeno,person);
  const copies = person === xeno.protagonist ? [person] :
    [person,...xeno.targetPool.filter(e => e.id === wearer.id || e.name === person.name)];
  if (copies.length > 2 || copies.some(e => e.id !== wearer.id || e.name !== person.name ||
      e.statusLocks?.[slot] || e.outfit[slot] !== text || e.outfit[slot+'ItemId'] !== (unlink ? item.id : '')))
    throw stale();
  return copies.map(e => e.outfit);
}

// A shared item can change slots in another chat while these two people
// cannot edit their outfits until separation. Only extend recovery to the
// exact members of the incoming chat's independent fusion.
function fusedWearers(session,routes) {
  const pair = session.fusion?.pair;
  if (!pair || pair.cardKey !== session.cardKey) return [];
  try {
    const {relations} = readControlRelations({xeno:session,routes});
    const [group] = relations;
    if (relations.length === 1 && group.kind === 'fusion' && group.id === pair.id)
      return [group.actor,group.target];
  } catch { /* No extra recovery on ambiguous identities or bodies. */ }
  return [];
}

// Keep the chat's own description, pose and lock. Never move an item to a
// different slot, mint it from a chat file or change the shared catalog.
// Run before normalizeXeno, which otherwise erases text for a dangling ID.
export function recoverWornSession(xeno, session, routes) {
  const members = fusedWearers(session,routes);
  // The converted target retains the original outfit while unavailable.
  // Check the saved character and route, not the equipment owner's name.
  if (session.fusion?.conversions?.length) {
    const roster = possessionRoster({xeno:session,routes});
    for (const {pair,after} of session.fusion.conversions) {
      const {ref} = pair.target;
      const target = session.targets.find(t => t.id === ref.id && t.name === ref.name);
      if (pair.cardKey === session.cardKey && target && target.currentBody === after.currentBody &&
          roster.some(r => r.id === ref.id && r.routeId === ref.routeId)) members.push(ref);
    }
  }
  let result = session;
  for (const group of ['protagonist','targets','targetPool']) {
    const people = group === 'protagonist' ? [session.protagonist] : session[group];
    if (!Array.isArray(people)) continue;
    for (const [index,e] of people.entries()) {
      const fused = group !== 'protagonist' && members.some(ref => ref.id === e?.id && ref.name === e.name);
      for (const slot of STATUS_OUTFIT_FIELDS) {
        const field = slot+'ItemId', lock = e?.statusLocks?.[slot];
        // enforceStatusLocks reapplies the locked binding on every load.
        const id = fused && typeof lock?.value === 'string' ? lock.itemId : e?.outfit?.[field];
        if (!id || typeof id !== 'string') continue;
        const registered = registrationId.test(id);
        if (!registered && !fused) continue;
        const matches = xeno.items.filter(i => i.id === id);
        const item = matches[0];
        if (matches.length === 1 && item.owned && (!registered || item.source === 'crafted') &&
            item.category === 'apparel' && item.slot === slot && !xeno.deletedItemIds.includes(id)) continue;
        if (result === session) result = structuredClone(session);
        const copy = group === 'protagonist' ? result.protagonist : result[group][index];
        if (copy.outfit?.[field] === id) copy.outfit[field] = '';
        if (copy.statusLocks?.[slot]?.itemId === id) copy.statusLocks[slot].itemId = '';
      }
    }
  }
  return result;
}

// Serialize with ordinary chat saves. The existing xeno-chat document is the
// local commit point. Never buy, equip, or dispatch a story action.
export function saveWornLink(backend, link, check, openUndo, catalogReceived) {
  check();
  if (link.kind === 'register') {
    const {name,summary} = link.item;
    const item = xenoRegisterItem(backend.settings.xeno, {
      id:'crafted_worn_'+crypto.randomUUID(), category:'apparel', slot:link.slot, name, summary
    }).items[0];
    link = {...link,item};
  }
  return changeLink(backend,link,check,openUndo,false,catalogReceived);
}

function changeLink(backend, link, check, openUndo, unlink, catalogReceived) {
  const creating = link.kind === 'register' && !unlink;
  if (!['register','link'].includes(link.kind) || !STATUS_OUTFIT_FIELDS.includes(link.slot) || !link.item?.id) throw stale();
  if (unlink) check();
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
      if (creating) {
        if (pieces.length || occupied || xeno.deletedItemIds.includes(item.id) || xeno.items.length >= 200) throw stale();
      } else if (pieces.length !== 1 || !pieces[0].owned || pieces[0].category !== 'apparel' || pieces[0].slot !== slot ||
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
    let live, catalog;
    const revision = backend.revision;
    try {
      live = current();
      if (creating) {
        // Build on the latest live settings, not the snapshot from the dialog.
        // Only hand off the catalog after the exact chat binding is durable.
        const next = backend.getState();
        next.xeno.items.unshift(item);
        for (const outfit of outfits(next.xeno,link,false)) outfit[field] = nextId;
        if (!same(extractXenoSession(next.xeno,true),saved.session)) throw stale();
        try {
          backend.save(next,revision);
          catalog = 'queued';
        } catch (error) {
          // The host may throw after taking the settings (e.g. during
          // rendering). Never undo the binding beneath an accepted item.
          if (backend.revision === revision) {
            if (!catalogReceived?.(item)) throw error;
            backend.settings.xeno.items.unshift(item);
            for (const outfit of live) outfit[field] = nextId;
            backend.revision++;
          }
          catalog = 'uncertain';
        }
      }
    } catch (error) {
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
    if (!creating) {
      for (const outfit of live) outfit[field] = nextId;
      backend.revision++;
    }
    const {id:docId, kind, at, ...payload} = saved;
    if (backend.revision !== revision+1 || backend.xenoChatRecords.get(key) !== record || !sameVisit(backend,visit))
      throw Error('本机已保存，请回原聊天核对穿戴记录');
    backend.xenoChatRecords.set(key,payload);
    backend.xenoSessions.set(key,saved.session);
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
    return {mirrored, ...(creating && {catalog, createdId:nextId}),
      ...(!unlink && {undo:() => changeLink(backend,link,after,openUndo,true)})};
  });
  writes.set(key,pending.then(() => {}, () => {}));
  return pending;
}
