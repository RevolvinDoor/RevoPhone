import {ORIFICE_SLOTS, xenoPromptPlan, stripXenoUpdate} from './xeno.js';
import {wardrobeActionPlan} from './xeno-actions.js';
import {STATUS_OUTFIT_FIELDS} from './character-status.js';

const clean = text => stripXenoUpdate(String(text || ''))
  .replace(/<(think|thinking|analysis|thought|cot|reasoning|script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,' ')
  .replace(/<[^>]+>/g,' ').normalize('NFKC').toLowerCase();

function active(entity) {
  const mind = entity.cognitionState;
  return Object.keys(entity.statusLocks || {}).length || entity.livingMount?.layers?.length ||
    STATUS_OUTFIT_FIELDS.some(slot=>entity.outfit?.[slot+'ItemId']) || entity.baseSnapshot || entity.voreStorage?.length ||
    mind?.fakeMemory || mind?.relationOverride || mind?.rules?.some(r=>r.enabled) ||
    (entity.predatorTail && entity.predatorTail!=='none') || ORIFICE_SLOTS.some(([key])=>entity.orificeMods?.[key] && entity.orificeMods[key]!=='常态');
}

// Filter a view only. Inventory validation, automatic actions and history still see the complete state.
export function storyBlocks(xeno, preset, {chat=[],input='',generationType='',balance=0,local=true,routes=[]}={}) {
  const history = ['regenerate','swipe'].includes(generationType) && !chat.at(-1)?.is_user ? chat.slice(0,-1) : chat;
  const compact = local && xeno.compactContext === true;
  let state = xeno, wardrobe = true;
  if (compact) {
    const recent = history.filter(m=>m && !m.is_system).slice(-6);
    const lines = recent.map(m=>clean((m.name || '')+' '+m.mes));
    const scan = [...lines,clean(input),clean(xeno.pendingActionNote)].join('\n');
    const related = JSON.stringify([xeno.possession,xeno.parasite,xeno.fusion,xeno.wardrobePending,
      ...[xeno.protagonist,...xeno.targets].flatMap(e=>e.voreStorage || [])]);
    const targets = xeno.targets.filter(e=>active(e) || related.includes(JSON.stringify(e.name)) ||
      [e.name,...(routes.find(r=>r.name===e.name)?.aliases || [])].some(name=>name && scan.includes(clean(name))));
    const query = [clean(input),...lines.slice(-2),clean(xeno.pendingActionNote)].join('\n');
    const mention = xeno.items.some(i=>[i.name,i.shortName].some(s=>s?.length>=2 && query.includes(clean(s))));
    wardrobe = Boolean(xeno.wardrobePending || mention || /穿|戴|换装|脱|衣柜|商城|商店|购买|买|下单|试衣|披上|套上|装备|皮躯|肉躯|肉环|延展|制作|缝制|购物|wear|equip|dress|buy|shop/i.test(query));
    state = {...xeno,targets};
  }
  const entries = xenoPromptPlan(state,preset,{chat,input,generationType});
  if (wardrobe) entries.push(...wardrobeActionPlan(state,{chat:history,input,balance,compact}));
  return entries;
}

const labels = {'xeno-status':'角色状态','xeno-rules':'异构规则','character-status-locks':'锁定约束',
  'xeno-actions':'衣柜与商城',characterDatabase:'角色表摘要',bring:'带进剧情',memory:'手机记忆',
  friends:'好友关系',phone:'主动消息',sound:'音效',draw:'绘图','zz-keep':'保留正文'};
export function describeStory(entries) {
  const parts = Object.fromEntries([...new Set([...Object.values(labels),'语音'])].map(name=>[name,[]]));
  for (const {key,text} of entries) {
    const name = labels[key.replace(/^sttts\.entry\./,'').split('.')[0]] || '语音';
    if (text) parts[name].push(text);
  }
  return Object.entries(parts).map(([name,list])=>({name,chars:list.reduce((n,s)=>n+Array.from(s).length,0),text:list.join('\n\n')}));
}
