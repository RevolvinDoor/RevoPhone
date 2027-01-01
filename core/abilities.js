import {englishPhotoTags} from './photo-tags.js';
import {resolveWear} from './xeno-wear.js';
import {rolePairs} from './possession-groups.js';

export const modules = {
  possession:'附身', fusion:'融合', parasite:'寄生', vore:'丸吞',
  body_mod:'肉体改造', cognition_mod:'认知修改', form:'变形'
};
const patterns = [
  ['body_mod',/肉体改造|身体改造|丸吞尾|捕食尾/], ['cognition_mod',/认知修改|认知改造|认知覆写|常识改写/],
  ['vore',/丸吞|吞食收纳|吞噬收纳/i], ['possession',/附身|凭依/], ['fusion',/融合/],
  ['parasite',/寄生/], ['form',/变形|形态切换|拟态|模仿外貌/]
];
const keyOf = a => JSON.stringify([a.itemId, a.name]);
export function equippedAbilities(state, entity, wear = resolveWear(state,entity)) {
  const result = new Map();
  for (const item of wear.equipped) {
    for (const line of (item.abilities || '').split(/[\n；;]/)) {
      const raw = line.trim().replace(/^[-•\d.、\s]+/,'');
      const type = raw.match(/^[【\[]?(主动|被动|条件|自定义)[】\]·：:\s]/)?.[1] || '主动';
      const name = raw.replace(/^[【\[]?(主动|被动|条件|自定义)[】\]·：:\s]+/,'').split(/[：:（(【]/)[0].trim().slice(0,80);
      if (!name) continue;
      const module = type !== '自定义' && type !== '被动' && !/免疫|抵抗|防止|禁止|无法|不能/.test(name)
        ? patterns.find(([id,re]) => (id !== 'form' || item.category === 'skin_suit') && re.test(name))?.[0] || '' : '';
      const tags = englishPhotoTags(raw.match(/【绘图[：:]([^】]+)】/)?.[1]);
      const a = {itemId:item.id, itemName:item.name, name, type, module, tags, condition:item.abilityConditions || ''};
      a.key = keyOf(a);
      a.passive = type === '被动' && !a.condition;
      a.active = a.passive || !!entity.abilityEffects?.includes(a.key);
      result.set(a.key,a);
    }
  }
  return [...result.values()];
}

export function toggleAbility(state, entity, key, enabled) {
  const a = equippedAbilities(state,entity).find(row => row.key === key);
  if (!a || a.module || a.passive || typeof enabled !== 'boolean' || a.active === enabled) return false;
  const effects = new Set(entity.abilityEffects || []);
  if (enabled) effects.add(key); else effects.delete(key);
  entity.abilityEffects = [...effects];
  return true;
}

export function sourceOf(state, entity, module, key) {
  if (!key) return null;
  const a = equippedAbilities(state,entity).find(row => row.key === key && row.module === module);
  if (!a) throw Error('能力来源已变化，请重新选择装备能力');
  return {itemId:a.itemId, itemName:a.itemName, name:a.name};
}

export function cleanSource(source) {
  if (!source?.itemId || !source?.name) return null;
  return {itemId:String(source.itemId).slice(0,120), itemName:String(source.itemName || '').slice(0,160), name:String(source.name).slice(0,80)};
}

export function terminalState(state, e, abilities) {
  const lines = [], tags = [], sources = new Set();
  const add = (label, source) => {
    lines.push(source ? label + '（来源：' + source.itemName + ' · ' + source.name + '）' : label);
    if (source) sources.add(keyOf(source));
  };
  const pair = rolePairs(state.possession).find(p => p.actor.id === e.id || p.target.id === e.id);
  if (pair && e.id === pair.actor.id && e.name === pair.actor.name)
    add('附身 · '+pair.target.name+' · '+pair.mode,pair.abilitySource);
  if (pair && e.id === pair.target.id && e.name === pair.target.name)
    add('被附身 · '+pair.actor.name+' · '+pair.mode);
  if (e.id === '__protagonist__') {
    for (const key of ['possession','fusion']) {
      const entry = state[key];
      if (entry?.active) add(modules[key] + ' · ' + entry.targetName + ' · ' + entry.mode,entry.abilitySource);
    }
    for (const entry of [state.parasite?.bodyHost,...(state.parasite?.scions || [])]) {
      if (entry) add('寄生 · ' + entry.targetName + ' · ' + entry.mode,entry.abilitySource);
    }
  }
  for (const entry of e.voreStorage || []) add('丸吞 · ' + entry.preyName + ' · ' + entry.location,entry.abilitySource);
  if (e.voreStorage?.length) tags.push('distended belly, stomach bulge, vore, belly bulge, squirming bulge');
  if (e.predatorTail === 'deployed') tags.push('monster tail, thick biological tail, tail mouth');
  if (e.predatorTail && e.predatorTail !== 'none') add('丸吞尾 · ' + (e.predatorTail === 'deployed' ? '展开' : '隐藏'), e.bodySourceAbility);
  else if (e.bodySourceAbility) add('肉体改造', e.bodySourceAbility);
  const cog = e.cognitionState;
  if (cog?.relationOverride || cog?.fakeMemory || cog?.rules?.some(r=>r.enabled && !r.origin)) add('认知修改生效中', e.cognitionSourceAbility);
  if (cog?.possessionMemory) add('附身脱离记忆生效中');
  if (cog?.rules?.some(r=>r.enabled && r.origin)) add('角色间常识改写生效中');
  for (const a of abilities) {
    if (!a.module && a.active) add(a.type + '生效',a);
    if (sources.has(a.key) && a.tags) tags.push(a.tags);
  }
  return {summary:lines.join('\n'), tags:tags.join(', ')};
}

export function abilityRule(state) {
  const rows = [];
  for (const e of [state.protagonist,...state.targets]) {
    const actor = e === state.protagonist ? '主角' : e.name;
    for (const a of equippedAbilities(state,e)) {
      if (a.passive || (a.module && a.module !== 'vore')) continue;
      rows.push([actor,a.itemId,a.name,a.module === 'vore' ? '丸吞' : a.active ? '已开启' : '未开启']);
    }
  }
  return rows.length ? ['【装备能力同步】'+JSON.stringify(rows),
    '仅正文明确发动或结束上列能力且满足条件时，在同一个闭合的 <xeno_update> 中另写六列能力行。没有变化则省略。穿戴者、物品id、能力名照抄列表。',
    '能力状态|穿戴者|物品id|能力名|开启或结束|目标',
    '普通能力目标填 -。丸吞只填已有目标的准确姓名，开启仅用于明确经口收纳至胃部，结束仅用于明确释放。不要推测、删除、消化或更换装备。其他终端操作由玩家控制。'].join('\n') : '';
}
