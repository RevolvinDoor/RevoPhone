import {equippedAbilities} from './abilities.js';
import {beginOperation, mergeOperation} from './operation-draft.js';
import {changePossessionGroup} from './xeno.js';
import {commitBodyRelation, relationSignature} from './body-relation-store.js';

const stale = () => Error('附身关系、正文或存档已变化，请重新确认');
// read() is the host's visit/session/revision/swipe guard. The caller receives
// labels and a one-shot confirmation, never a writable projected session.
export function preparePossessionChange(backend,read,input) {
  const request = structuredClone(input);
  const initial = read(), expected = relationSignature(initial,request);
  const operationRevision = backend.operationRevision;
  const relationId = request.action === 'start' ? crypto.randomUUID() : request.relationId;
  const {next,action} = changePossessionGroup(initial,request,relationId);
  const source = request.abilityKey && [initial.xeno.protagonist,...initial.xeno.targets].find(e => e.id === request.actorId);
  const ability = source ? equippedAbilities(initial.xeno,source).find(a => a.key === request.abilityKey && a.module === 'possession') : null;
  const members = [next.protagonist,...next.targets];
  const name = id => members.find(e => e.id === id)?.name || '主角';
  function check() {
    if (relationSignature(read(),request) !== expected || backend.operationRevision !== operationRevision ||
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
  return commitBodyRelation(backend,{request,expected,check,stale,label:'附身',change(state,draft) {
    const {next,action} = changePossessionGroup(state,request,relationId);
    return {next,rows:mergeOperation(draft,beginOperation(state.xeno,action),next)};
  }});
}
