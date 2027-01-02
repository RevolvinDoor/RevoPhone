import {equippedAbilities} from './abilities.js';
import {rolePairs} from './possession-groups.js';
import {STATUS_FIELDS, STATUS_OUTFIT_FIELDS} from './character-status.js';
import {ORIFICE_SLOTS, VENOM_TYPES, parasiteSiteLabel, getEntity, possessionRoster, relationPlayer} from './xeno.js';
import {parseBoundVoiceRef} from './xeno-voice.js';

// Only player actions can start an entry. Store the first value and the latest value,
// never a click log, whole characters, generated commands, images or voice credentials.
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const join = parts => parts.filter(Boolean).join('，');
const names = {name:'姓名',identity:'身份',gender:'性别',originalBody:'原始肉体',currentBody:'当前肉体',
  voiceRole:'声线',physiology:'生理特征',...STATUS_FIELDS};
const tail = {none:'无',hidden:'隐藏',deployed:'展开'};
const settings = {front:'前方延展',back:'后方延展',face:'头部覆盖',organ:'独立部位外观'};
const ignore = new Set(['selectTarget','selectWardrobeTarget','selectBodyModTarget','selectModTarget','selectCogModTarget',
  'saveWardrobeSet','deleteWardrobeSet','tagWardrobeItem','setVnBase','setVnSprite','importItems','saveItem','addTarget','deleteAnchor']);

function profileValue(entity,field) {
  if (field !== 'voiceRole') return entity[field] || '';
  const voice = parseBoundVoiceRef(entity.voiceRole);
  if (voice) return voice.name && voice.name !== voice.voice ? voice.name : '自定义音色';
  return entity.voiceRole && !entity.voiceRole.includes(':') ? entity.voiceRole : entity.voiceRole ? '自定义音色' : '';
}
function layerState(layer,items) {
  const ring = layer.kind === 'flesh_ring';
  return {id:layer.itemId, name:items.get(layer.itemId)?.name || (ring?'肉躯':'皮躯'),
    ...(ring && {front:['forward','both'].includes(layer.extendMode),back:['backward','both'].includes(layer.extendMode)}),
    face:layer.faceMode !== 'neck',organ:layer.organOut !== false};
}

// Keep net changes per pair of people. A fresh relation ID is checked on
// output but isn't a change of its own when the same form is restored.
function roleFusionFact(pair) {
  const {actor,target,mode,controller,resultingGender,abilitySource} = pair;
  return {name:target.ref.name,actorRoute:actor.ref.routeId,targetRoute:target.ref.routeId,
    mode,controller,gender:resultingGender,sourceId:abilitySource?.itemId || '',
    source:abilitySource ? abilitySource.itemName+' · '+abilitySource.name : '异构终端'};
}

// Fusion, conversion and restoration are successive states of the same
// pair. Keep the first and last state when the player has not appended yet.
function roleConversionFact({pair,branch,itemId,ownerRef},item) {
  return {...roleFusionFact(pair),conversion:branch,relationId:pair.id,itemId,itemName:item.name,
    ownerId:ownerRef.id,ownerRoute:ownerRef.routeId,ownerName:ownerRef.name};
}

function sameFact(type,a,b) {
  // Native chat metadata may reorder the keys of a saved fusion row.
  if (type !== 'roleFusion' || !a || !b) return same(a,b);
  return Object.keys(a).length === Object.keys(b).length && Object.keys(b).every(key => a[key] === b[key]);
}

function facts(state, action, payload) {
  const result = new Map();
  const items = new Map(state.items.map(i=>[i.id,i]));
  const put = (type, owner, field, value) => {
    if (value == null || value === '') return;
    const id = owner?.id || '';
    const key = JSON.stringify([type,id,field]);
    result.set(key,{type,field,id,who:owner===state.protagonist?'我':owner?.name || '',value});
  };
  const p = state.possession, f = state.fusion;
  if (p.active) put('possession',null,'',{name:p.targetName,mode:p.mode,way:p.entryWay,sync:p.organSync});
  for (const {actor,target,mode,entryWay} of rolePairs(p)) {
    const owner = state.targets.find(e => e.id === actor.id && e.name === actor.name);
    if (owner) put('rolePossession',owner,target.id,{name:target.name,mode,way:entryWay,sync:false,
      actorRoute:actor.routeId,targetRoute:target.routeId});
  }
  if (f.active) put('fusion',null,'',{name:f.targetName,mode:f.mode,controller:f.controller,gender:f.resultingGender});
  if (f.pair) put('roleFusion',f.pair.actor.ref,f.pair.target.ref.id,roleFusionFact(f.pair));
  const converted = new Set();
  for (const entry of f.conversions || []) {
    if (!entry.registered) continue;
    converted.add(entry.itemId);
    const item = items.get(entry.itemId);
    if (item) put('roleFusion',entry.pair.actor.ref,entry.pair.target.ref.id,roleConversionFact(entry,item));
  }
  for (const entry of [state.parasite.bodyHost,...state.parasite.scions]) {
    if (!entry) continue;
    const {kind,targetName,site,form,mode,hulkFutaMode,hulkAppearance} = entry;
    put('parasite',null,kind==='body'?'body':targetName,{kind,targetName,site,form,mode,
      ...(site==='back_hulk' && {hulkFutaMode,hulkAppearance})});
  }

  const edit = ['roleBodyLook','applyBodyMod','editCharacterStatus','undoStatus','useConsumable','buyXenoItem'].includes(action);
  const person = payload.id ? [state.protagonist,...state.targets].find(t=>t.id===payload.id)
    : getEntity(state,payload.targetKey || payload.equipTargetKey || '__protagonist__');
  for (const e of [state.protagonist,...state.targets]) {
    for (const slot of STATUS_OUTFIT_FIELDS) {
      const item = items.get(e.outfit[slot+'ItemId']);
      const name = item?.name || e.outfit[slot];
      if (!item && (!name || /^(无|真空(?:（.*）)?)$/.test(name))) continue;
      put('outfit',e,slot,{id:item?.id || '',name,open:slot==='outerwear' && e.outfit.coatPose==='open'});
    }
    if (e.livingMount.layers.length) put('layers',e,'',e.livingMount.layers.map(l=>layerState(l,items)));
    if (e.abilityEffects?.length) {
      for (const a of equippedAbilities(state,e)) {
        if (a.active && !a.passive && !a.module) put('ability',e,a.key,{item:a.itemName,name:a.name});
      }
    }
    const c = e.cognitionState;
    put('mind',e,'关系认知',c.relationOverride);
    put('mind',e,'记忆',c.fakeMemory);
    put('mind',e,'附身脱离记忆',c.possessionMemory);
    // Disabled rules have no story effect. Rule UUIDs and display order are irrelevant.
    for (const rule of c.rules) if (rule.enabled) put('rule',e,rule.text,true);
    if (e.predatorTail !== 'none') put('body',e,'捕食尾',tail[e.predatorTail]);
    for (const [key,label] of ORIFICE_SLOTS) if (e.orificeMods[key]!=='常态') put('body',e,label,e.orificeMods[key]);
    if (e.orificeMods.venomType!==VENOM_TYPES[0]) put('body',e,'毒液',e.orificeMods.venomType);
    for (const {preyName,channel,location,status,digestion} of e.voreStorage) {
      put('vore',e,preyName,{channel,location,status,digestion});
    }
    if (e.hostingState==='已消融') put('digested',e,'',true);
    if (e.databaseHomeBody && e.databaseHomeBody!=='body-'+e.id) put('swap',e,'',e.databaseHomeBody);
    // Do not report derived profile changes from a transformation as a second body edit.
    if (action==='refresh' || (edit && person===e) ||
        (action==='releaseParasite' && payload.branch==='永久器官固化' && e!==state.protagonist)) {
      for (const field of Object.keys(names)) {
        if (STATUS_OUTFIT_FIELDS.includes(field)) continue;
        put('profile',e,field,profileValue(e,field));
      }
      for (const [source,record] of Object.entries(e.lowerBodyRecords)) {
        const item = items.get(source.slice(5));
        if (!item) continue;
        for (const field of ['lowerBodyAppearance','lowerBodyState']) put('body',e,item.name+'的'+names[field],record[field]);
      }
    }
  }
  for (const item of state.items) {
    if (converted.has(item.id)) continue;
    if (item.source==='fusion' && item.sourceTargetName) {
      // A removed transformed item may still be listed in the mall.
      if (item.owned) put('conversion',null,item.id,{name:item.name,target:item.sourceTargetName});
    } else if (item.owned || item.listed !== false) {
      put('inventory',null,item.id,{name:item.name,owned:item.owned,listed:item.listed});
    }
  }
  return result;
}

export function beginOperation(state,action,payload={}) {
  if (!action || ignore.has(action)) return null;
  return {action,payload,previous:facts(state,action,payload)};
}

export function mergeOperation(rows,operation,state) {
  if (!operation) {
    // Story sync may supersede a manual profile edit. Never attribute that new value to the player.
    if (!rows.length) return rows;
    const live = facts(state,'refresh',{});
    const kept = rows.filter(row=>sameFact(row.type,row.after,live.get(row.key)?.value ?? null));
    return kept.length===rows.length ? rows : kept;
  }
  const {action,payload,previous} = operation;
  if (action==='resetProtagonist') return [];
  const current = facts(state,action,payload);
  const people = new Map([state.protagonist,...state.targets].map(e=>[e.id,e]));
  const pending = new Map(rows.filter(row=>!row.id || people.has(row.id)).map(row=>[row.key,row]));
  const used = action==='useConsumable' || (action==='buyXenoItem' && payload.equipTargetKey)
    ? state.items.find(i=>i.id===payload.itemId && i.category==='consumable') : null;
  for (const key of new Set([...previous.keys(),...current.keys()])) {
    const old = previous.get(key), now = current.get(key);
    if (same(old?.value,now?.value)) continue;
    const {type,id,who,field} = now || old;
    const saved = pending.get(key);
    const before = saved ? saved.before : old?.value ?? null;
    const after = now?.value ?? null;
    if (sameFact(type,before,after) || (action==='deleteTarget' && !now)) {
      pending.delete(key);
      continue;
    }
    const row = {key,type,id,who,field,before,after};
    if (type==='roleFusion' && after) row.relationId = after.relationId || state.fusion.pair.id;
    if (type==='inventory' && after?.owned && action==='buyXenoItem') {
      row.cost = state.freeShop ? 0 : state.items.find(i=>i.id===field)?.price;
    }
    if (action==='roleBodyLook' && type==='profile' && field===payload.field && id===payload.id)
      row.bodyOrigin = payload.origin;
    if (action==='roleRelation' && type==='mind' && field==='关系认知' && id===payload.id)
      row.relationOrigin = payload.origin;
    if (action==='roleMemory' && type==='mind' && field==='记忆' && id===payload.id)
      row.memoryOrigin = payload.origin;
    if (action==='addRoleRule' && type==='rule' && after && id===payload.targetRef.id) {
      const rule = people.get(id).cognitionState.rules.find(r => r.text === field && r.enabled);
      row.ruleOrigin = {...payload.actorRef,targetRoute:payload.targetRef.routeId,ruleId:rule.id};
    }
    if (type==='swap') row.swapType = payload.swapType;
    if (type==='conversion' && !after) row.restored = action==='restoreLivingItem';
    if (used && ['profile','rule'].includes(type)) row.used = {name:used.name,id:used.id};
    pending.set(key,row);
  }
  const all = [...pending.values()];
  const digested = new Set(all.filter(r=>r.type==='digested' && r.after).map(r=>r.who));
  const remaining = all.filter(r=>!(r.type==='vore' && !r.after && digested.has(r.field)));
  return remaining.length===rows.length && remaining.every((r,i)=>r===rows[i]) ? rows : remaining;
}

function itemDetails(item) {
  if (!item) return '';
  const look = join([...new Set([item.summary,item.appearance,item.bodyBuild])]);
  return join([look,item.abilities && '能力为'+item.abilities,item.abilityConditions && '生效条件为'+item.abilityConditions]);
}
function switches(layer,old) {
  return join(Object.entries(settings).filter(([key])=>key in layer && old?.[key]!==layer[key])
    .map(([key,label])=> (layer[key]?'开启':'关闭')+label));
}
function layersText(who,before,after) {
  const changes = [];
  const removed = before.filter(b=>!after.some(a=>a.id===b.id)).reverse();
  if (removed.length) changes.push('脱下了'+removed.map(l=>l.name).join('、'));
  for (const layer of after) {
    const old = before.find(b=>b.id===layer.id);
    const text = switches(layer,old);
    if (!old) changes.push('穿上了'+layer.name+'（'+text+'）');
    else if (text) changes.push('将'+layer.name+'调整为'+text);
  }
  const kept = list => list.filter(l=>before.some(b=>l.id===b.id) && after.some(a=>l.id===a.id)).map(l=>l.id);
  if (!same(kept(before),kept(after))) changes.push('把穿戴顺序调整为从内到外依次是'+after.map(l=>l.name).join('、'));
  return who+join(changes);
}

// A staged pair uses the same wording as the manual output, without adding a draft row.
export function possessionWords(who, actor, before, after) {
  if (!after) return {text:who+'解除了对'+before.name+'的附身', more:''};
  const sameTarget = before?.name === after.name;
  let text;
  if (sameTarget && before.mode === after.mode && before.way === after.way) {
    text = who+(after.sync?'开启':'关闭')+'了与'+after.name+'的器官同步';
  } else {
    text = who+(sameTarget?'将对'+after.name+'的附身调整为':'附身于'+after.name+'，采用')+after.mode
      +(after.sync?'，开启器官同步':before?.sync?'，关闭器官同步':'');
  }
  return {text, more:join(['切入方式为'+after.way,actor.appearance,actor.bodyBuild])};
}

export function roleRuleWords(actor,target,text,ability) {
  return {text:actor+'对'+target+'施加了常识改写「'+text+'」',
    more:'来源：'+(ability ? ability.itemName+' · '+ability.name : '异构终端')};
}

export function roleRelationWords(actor,target,player,text,before,ability) {
  const who = player.name && player.name!=='主角' ? '主角（'+player.name+'）' : '主角';
  return {text:actor+'将'+target+'对'+who+'的关系认知改为「'+text+'」',
    more:join(['原认知：'+(before || '未覆写'),'来源：'+(ability ? ability.itemName+' · '+ability.name : '异构终端')])};
}

export function roleBodyLookWords(actor,target,field,text,before,body,ability) {
  const label = field === 'appearance' ? '外貌' : '体型';
  return {text:actor+'将'+target+'的'+label+'改为「'+text+'」',
    more:join(['当前身体：'+body,'原'+label+'：'+(before || '未记录'),'来源：'+(ability ? ability.itemName+' · '+ability.name : '异构终端')])};
}

export function roleMemoryWords(actor,target,text,before,ability) {
  return {text:actor+'给'+target+'植入虚假记忆「'+text+'」',
    more:join(['原记忆栏：'+(before || '空'),'来源：'+(ability ? ability.itemName+' · '+ability.name : '异构终端')])};
}

export const explicitRoleRow = row => row.type === 'rolePossession' || row.type === 'roleFusion' ||
  !!row.ruleOrigin || !!row.bodyOrigin || !!row.relationOrigin || !!row.memoryOrigin;

function describe(row,state,roster,routes) {
  const {type,field,before:a,after:b,used} = row;
  const who = row.id===state.protagonist.id ? '我' : state.targets.find(e=>e.id===row.id)?.name || row.who;
  const v = b || a;
  const item = key=>state.items.find(i=>i.id===key);
  const label = names[field] || field;
  let title, text, more = '';
  const origin = row.ruleOrigin || row.bodyOrigin || row.relationOrigin || row.memoryOrigin;
  if (origin) {
    if (!state.targets.some(e => e.id === origin.id && e.name === origin.name)) return null;
    if (roster && (!roster.some(r => r.id === origin.id && r.routeId === origin.routeId) ||
        !roster.some(r => r.id === row.id && r.routeId === origin.targetRoute))) return null;
  }
  switch (type) {
    case 'outfit': {
      const accessory = field==='accessories';
      const remove = accessory?'摘下了':'脱下了';
      title = label;
      if (!b) text = who+remove+a.name;
      else if (a && a.id===b.id && a.name===b.name) text = who+(b.open?'展开了':'合上了')+b.name;
      else text = who+(a ? remove+a.name+'，':'')+(accessory?'戴上了':'换上了')+b.name+(b.open?'并展开衣襟':'');
      if (b) more = itemDetails(item(b.id));
      break;
    }
    case 'layers':
      title = '叠层穿戴';
      text = layersText(who,a || [],b || []);
      more = (b || []).map(l=>[l.name,itemDetails(item(l.id))]).filter(([,info])=>info).map(pair=>pair.join(' · ')).join('。');
      break;
    case 'possession':
      title = '附身';
      ({text,more} = possessionWords('我',state.protagonist,a,b));
      break;
    case 'roleFusion':
    case 'rolePossession': {
      const target = state.targets.find(e => e.id === field);
      if (type === 'roleFusion' && !b && a?.conversion) {
        // Restoration only requires the original C, not a still-existing
        // caster or owner. Never infer a return from a missing catalog row.
        if (!target || target.name !== a.name || !roster?.some(r => r.id === field && r.routeId === a.targetRoute) ||
            !a.relationId || a.itemId !== 'role_fusion_'+a.relationId || item(a.itemId) ||
            state.fusion.conversions?.some(e => e.pair.target.ref.id === field || e.pair.id === a.relationId)) return null;
        title = '还原角色';
        text = target.name+'已从「'+a.itemName+'」还原为原身，转化装备已移出衣柜';
        break;
      }
      const actor = state.targets.find(e => e.id === row.id);
      if (!actor || !target || actor === target || actor.name !== row.who || target.name !== v.name) return null;
      if (roster && (!roster.some(r => r.id === actor.id && r.routeId === v.actorRoute) ||
          !roster.some(r => r.id === target.id && r.routeId === v.targetRoute))) return null;
      if (type === 'roleFusion') {
        const pair = state.fusion.pair;
        const together = pair && pair.actor.ref.id === actor.id && pair.target.ref.id === target.id;
        if (b?.conversion) {
          const entry = state.fusion.conversions?.find(e => e.registered && e.pair.id === row.relationId);
          const gear = item(b.itemId);
          const owner = b.ownerId === '__protagonist__' ? routes && relationPlayer(state,routes)
            : roster && roster.find(r => r.id === b.ownerId);
          if (!roster || !entry || !gear || entry.pair.actor.ref.id !== actor.id || entry.pair.target.ref.id !== target.id ||
              !sameFact(type,b,roleConversionFact(entry,gear)) || !owner ||
              owner.name !== b.ownerName || owner.routeId !== b.ownerRoute) return null;
          title = '融合转化';
          text = actor.name+'与'+target.name+'解除融合，'+actor.name+'回归原身，'+target.name+'经'+b.conversion+
            '转为「'+gear.name+'」，剧情所有者为'+owner.name;
          more = join([b.mode,'来源：'+b.source]);
          break;
        }
        if (!roster || (b ? !together || pair.id !== row.relationId || !sameFact(type,b,roleFusionFact(pair)) : together)) return null;
        title = b ? '角色融合' : '正常分离';
        if (b) {
          const leader = b.controller === '目标意志主导' ? target : actor;
          text = actor.name+'对'+target.name+'发动了'+b.mode+'，由'+leader.name+'主导融合身体';
          more = join([b.gender,actor.appearance,actor.bodyBuild,'来源：'+b.source]);
        } else text = actor.name+'与'+target.name+'已解除融合，分别回归原身';
        break;
      }
      const pair = rolePairs(state.possession).find(p => p.actor.id === actor.id);
      if (b && (pair?.actor.id !== actor.id || pair.target.id !== target.id ||
          pair.actor.routeId !== b.actorRoute || pair.target.routeId !== b.targetRoute)) return null;
      title = '附身';
      ({text,more} = possessionWords(actor.name,actor,a,b));
      break;
    }
    case 'fusion':
      title = '融合';
      text = b ? '我与'+b.name+'处于'+b.mode+'状态，控制权为'+b.controller : '我与'+a.name+'解除了融合';
      more = b ? join([b.gender,state.protagonist.appearance,state.protagonist.bodyBuild]) : '';
      break;
    case 'parasite':
      title = v.kind==='body'?'本体寄生':'子体寄生';
      text = b ? '我对'+v.targetName+'的'+title+'位于'+parasiteSiteLabel(v.site).split('（')[0]+'，'+join([v.mode,v.form,v.hulkFutaMode,v.hulkAppearance])
        : '我解除了对'+v.targetName+'的'+title;
      break;
    case 'ability':
      title = '装备能力';
      text = who + (b ? '开启了' : '结束了') + '「' + v.item + '」的' + v.name;
      break;
    case 'vore':
      title = '丸吞';
      text = b ? (a?'':who+'通过'+b.channel+'吞入了'+field+'，')+field+'现位于'+who+'的'+b.location+'，'+join([b.status,b.digestion]) : who+'释放了'+field;
      break;
    case 'digested': title='丸吞'; text = b ? who+'已被彻底消化吸收' : who+'恢复了自由'; break;
    case 'conversion':
      title = '转化与还原';
      text = b ? '我将'+v.target+'转化为'+v.name+'，收入衣柜'
        : row.restored ? '我将'+v.name+'还原为'+v.target : '我从衣柜移除了'+v.name;
      break;
    case 'swap': {
      title = '肉体互换';
      const owner = [state.protagonist,...state.targets].find(e=>'body-'+e.id===b);
      text = who+(b ? (row.swapType==='oneway'?'单向接管了':'现在使用')+(owner===state.protagonist?'我':owner?.name || '对方')+'的身体':'回到了自己的身体');
      break;
    }
    case 'inventory':
      title = '衣柜与商城';
      if (!b) text = '我从'+(a.owned?'衣柜':'商城')+'移除了'+a.name;
      else if (b.owned) text = row.cost!=null ? (row.cost?'我花了 '+row.cost+' 元买下了':'我免费领到了')+b.name : '我将'+b.name+'收入衣柜';
      else text = a?.owned ? '我从衣柜移除了'+b.name : '我把'+b.name+'上架到了商城';
      if (b) more = itemDetails(item(field));
      break;
    case 'mind': {
      title = '认知修改';
      if (row.memoryOrigin) {
        const target = state.targets.find(e => e.id===row.id && e.name===row.who);
        if (!roster || field!=='记忆' || !b || target?.cognitionState.fakeMemory!==b) return null;
        ({text,more} = roleMemoryWords(origin.name,who,b,a,origin.source));
        break;
      }
      if (!row.relationOrigin) {
        text=b ? who+'的'+field+'变为「'+b+'」' : who+'的'+field+'修改已解除';
        break;
      }
      const player = routes && relationPlayer(state,routes);
      const target = state.targets.find(e => e.id===row.id && e.name===row.who);
      if (!player || player.name!==origin.player?.name || player.routeId!==origin.player?.routeId ||
          field!=='关系认知' || !b || target?.cognitionState.relationOverride!==b) return null;
      ({text,more} = roleRelationWords(origin.name,who,player,b,a,origin.source));
      break;
    }
    case 'rule': {
      title = '认知规则';
      if (!origin) { text=who+(b?'开始遵循':'不再遵循')+'「'+field+'」'; break; }
      const target = state.targets.find(e => e.id === row.id && e.name === row.who);
      const rule = target?.cognitionState.rules.find(r => r.id === origin.ruleId && r.text === field && r.enabled);
      if (!rule || rule.origin?.actor !== origin.name) return null;
      ({text,more} = roleRuleWords(origin.name,who,field,rule.origin.ability));
      break;
    }
    case 'body':
    case 'profile':
      title = type==='body'?'身体改造':label;
      if (row.bodyOrigin) {
        const target = state.targets.find(e => e.id === row.id && e.name === row.who);
        if (!target || !['bodyBuild','appearance'].includes(field) || target[field] !== b ||
            (target.currentBody || target.originalBody || target.name+'的肉体') !== origin.body) return null;
        ({text,more} = roleBodyLookWords(origin.name,who,field,b,a,origin.body,origin.source));
        break;
      }
      text = b ? who+'的'+label+'变为'+b : who+'的'+label+(field==='捕食尾'?'已收回':'恢复原状');
      if (a && b) more = '原先为'+a;
      break;
    default: return null;
  }
  if (used) {
    title = '使用道具';
    more = join([itemDetails(item(used.id)),text]);
    text = who+'使用了'+used.name;
  }
  const sentence = s=>s.replace(/[。\s]+$/u,'')+'。';
  return {key:row.key,title,brief:sentence(text),detail:sentence(text)+(more?sentence(more):'')};
}

export function previewOperations(rows,state,routes) {
  const roster = routes && rows.some(explicitRoleRow) && possessionRoster({xeno:state,routes});
  const acquired = row=>row.type==='inventory' && row.after?.owned;
  const equipped = new Set(rows.flatMap(row=>row.type==='layers' ? (row.after || []).map(l=>l.id)
    : [row.used?.id,row.type==='outfit' && row.after?.id]));
  return [...rows].sort((a,b)=>Number(acquired(b))-Number(acquired(a))).map(row=>{
    const line = describe(row,state,roster,routes);
    if (line && acquired(row) && equipped.has(row.field)) line.detail = line.brief;
    return line;
  }).filter(Boolean);
}
