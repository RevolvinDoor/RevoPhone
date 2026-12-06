import {normalizeCatalogItem, GENDERS, xenoPromptEntryText, xenoMallPosePromptText} from './xeno.js';
import {englishPhotoTags} from './photo-tags.js';
import {parseItemTextBlock} from './xeno-wear.js';

export function skinSuitIncludesApparel({category, text = ''} = {}) {
  return category === 'skin_suit' && !/(?:不(?:要|用)?附带|无需附带|不需要|不要|去掉)\s*(?:图中|原图|配套|任何|所有)?\s*(?:衣物|衣服|服装)|(?:只要|仅要|仅生成|只生成|仅设计|只设计)\s*皮躯/.test(text);
}

export function parseSkinSuitApparel(raw) {
  const source = String(raw || '');
  const blocks = [...source.matchAll(/<apparel_design\b[^>]*>([\s\S]*?)<\/apparel_design\s*>/gi)];
  if (blocks.length !== (source.match(/<apparel_design\b/gi) || []).length
    || blocks.length !== (source.match(/<\/apparel_design\s*>/gi) || []).length) {
    throw Error('配套衣物档案不完整，未上架任何商品');
  }
  const items = blocks.map(([block, body]) => {
    const name = block.match(/<apparel_design\b[^>]*\bname=["']([^"']+)["']/i)?.[1]?.trim();
    const item = parseItemTextBlock(block);
    const slot = body.match(/(?:^|\n)\s*(?:\[|【)?(?:服饰槽位|穿戴槽位|槽位|slot)(?:\]|】)?\s*[:：]\s*([^\n]+)/i)?.[1]?.trim();
    if (!body.trim() || !name || !['outerwear', 'underwear', 'privacyCover', 'accessories'].includes(slot)) {
      throw Error('配套衣物缺少名称、内容或有效穿戴槽位，未上架任何商品');
    }
    return normalizeCatalogItem({...item, id: 'restock_' + crypto.randomUUID(), name,
      category: 'apparel', slot, price: item.price ?? 1280, gender: '', fanwork: false,
      source: 'restock', listed: true, owned: false, imageData: '', rawDesign: block});
  });
  if (new Set(items.map(item => item.name.toLowerCase())).size !== items.length) {
    throw Error('配套衣物名称重复，未上架任何商品');
  }
  return items;
}

// Read-only character-panel drafts. Keep each full block for the normal text importer.
export function readEquipmentDrafts(raw) {
  const source = raw.replace(/^[ \t]*```(?:xml|text)?[ \t]*\r?$/gim, '').trim();
  if (source === 'NONE') return [];
  const design = /<(skin_suit|flesh_ring|apparel|consumable)_design\b([^>]*)>([\s\S]*?)<\/\1_design\s*>/gi;
  const drafts = [];
  const names = new Set();
  let end = 0;
  for (const match of source.matchAll(design)) {
    const [block, kind, attrs, body] = match;
    if (source.slice(end, match.index).trim() || /<\/?[\w-]+_design\b/i.test(body)) throw Error('装备档案有缺失或嵌套，请重新读取');
    end = match.index + block.length;
    const category = kind.toLowerCase(), item = parseItemTextBlock(block);
    const name = attrs.match(/(?:^|\s)name\s*=\s*(["'])(.*?)\1/i)?.[2].trim();
    if (!name || !body.trim() || item.category !== category || name !== item.name) throw Error('装备档案缺少名称或分类不一致，请重新读取');
    if (category === 'apparel' && !['outerwear', 'underwear', 'privacyCover', 'accessories'].includes(item.slot)) throw Error('服饰缺少可识别的穿戴槽位，请重新读取');
    if (!englishPhotoTags(item.drawPrompt)) throw Error('装备档案缺少英文绘图标签，请重新读取');
    if (names.has(name.toLowerCase())) throw Error('装备档案重名，请重新读取');
    names.add(name.toLowerCase());
    drafts.push({category, slot:item.slot, name, shortName:item.shortName, text:block});
  }
  if (!drafts.length || source.slice(end).trim()) throw Error('未得到完整的装备档案，请重新读取');
  return drafts;
}

// One recipe for actual restocking and previews. Missing built-ins are resolved
// by xenoPromptEntryText; explicitly disabled or empty entries stay empty.
export function buildMallRestockRequest(xeno, {category = 'apparel', slot = 'outerwear', text = '', imageData = '', gender = '', fanwork = false, cosplayCharacter = ''} = {}) {
  const xmlTag = category === 'skin_suit' ? 'skin_suit_design' : category === 'flesh_ring' ? 'flesh_ring_design' : 'apparel_design';
  const includeApparel = skinSuitIncludesApparel({category, text});
  const workbenchId = category === 'skin_suit' ? 'skinWorkbench' : category === 'flesh_ring' ? 'ringWorkbench' : 'apparelWorkbench';
  const catTitle = {skin_suit: '活体皮躯', flesh_ring: '活体肉躯', apparel: '高定特殊服饰', consumable: '异构生物道具'}[category];
  const get = id => xenoPromptEntryText(xeno, id).trim();
  const scale = get('scaleRule'), pose = xenoMallPosePromptText(xeno).trim();
  const metadataRule = '【装备结构与能力字段】在设计块中另列 [身体类型]：女/男/扶她/未设定；[下体处理]：replace 或 preserve；[下体类型]：auto/female/male/dual/none/custom；[下体设定]：结构与覆盖方式；[特殊能力]：能力说明；[能力生效条件]：触发、代价及限制。'
    + '以上字段按输入要求，优先于模板中的固定性别假设。女性装备不添加男性部位，前方延展按该件结构重构，不固定为男性结构。可用 [生理构造] 记录生理特征。未要求特殊能力时留空，不擅自添加。'
    + '【提示词分离规则】必须将 [角色生图提示词 (Character Prompt)] 与 [肉棒生图提示词 (Penis Prompt)] 分开输出：角色生图提示词一律禁止包含 futanari 及任何男性生殖器 Tag；肉棒生图提示词（仅在具备男性/扶她肉棒结构或前方延展肉棒时填写，纯女性无肉棒留空）必须固定以 futanari 开头并包含肉棒外观 Tag。'
    + (GENDERS.includes(gender) ? `本次指定身体类型为「${gender}」，设计正文、结构字段及绘图提示词必须一致。` : '身体类型根据明确输入或参考设定；无法确定时写未设定，不统一默认为扶她。');
  const system = [
    get('restockSysHeader'),
    get(workbenchId),
    metadataRule,
    '【生图格式】使用 NovelAI 的英文逗号分隔 Tag，括号不加反斜杠转义。所有生图提示词禁止加入 masterpiece、best quality、high quality、very aesthetic、absurdres、highres、ultra-detailed 等质量词。',
    fanwork && ['skin_suit', 'flesh_ring'].includes(category)
      ? `【同人躯体】按参考角色还原身体，将 NovelAI 格式的「角色英文 Tag (cosplay)」放入角色／身体生图提示词，不放入肉棒提示词。${cosplayCharacter ? `指定角色 Tag：${cosplayCharacter}；` : '请从文字或参考图识别角色，'}另列 [同人角色Tag]：角色的英文 Tag（不含 cosplay 后缀，空格分词，保留作品消歧括号）。` : '',
    pose ? `【商品图固定姿势与构图 Tag 要求】：在生成 [角色生图提示词 (Character Prompt)] / [生图提示词 (Prompt)] 时，请包含或优先适配以下构图与姿势 Tag：${pose}` : '',
    category === 'skin_suit' ? [
      '【皮躯配套衣物】默认附带当前参考图里目标角色可确认的衣物，按本轮要求指定范围；无可见衣物或无图且无衣物描述时不凭空补套装。用户明确不要衣物时只输出皮躯。',
      includeApparel ? '本次默认附带：先输出一个完整 skin_suit_design，再逐件输出独立 apparel_design，放在同一代码块，不嵌套。每件衣物使用 name 属性，并分别填写 [服饰槽位]（outerwear/underwear/privacyCover/accessories 单选）、[款式与定位]、[材质与色彩]、[剪裁与暴露结构]、[穿戴互动与机关]、[生图提示词]；每块内部可写价格：整数及简称：文本。不重复生成同一衣物。'
        : '本次不附带衣物：只输出 skin_suit_design，不输出任何 apparel_design。',
      '【身体与衣物分离】身体及器官参数不写衣物；角色身体提示词只保留身体特征与同人身份 Tag，不写衣服、配饰、姿势、光影、背景或质量词。衣物提示词只写本件衣物特征，忠实原图，不强加开窗或改款。'
    ].join('\n') : '',
    includeApparel ? '每个皮躯和衣物 XML 块内分别填写价格：整数 200~3500、简称：4~8字；不要在多个块外混写定价。'
      : '请额外在设计块外层附上简要上架元数据（价格：数字 200~3500；简称：4~8字），或直接严格输出上述 XML 设计块。',
    scale ? '【本次比例尺】以下是当前使用预设中已保存且启用的比例尺。设计正文和生图提示词须保持一致；模板中的示例、默认范围或默认风格与它冲突时，以这条比例尺为准。\n' + scale : ''
  ].filter(Boolean).join('\n\n');
  const cleanInput = String(text || '').trim();
  const userText = [
    `【设计工作台输入】：${cleanInput || (imageData ? '请根据所附参考图生成设定档案。' : '请设计一件全新的商品。')}`,
    `【目标分类】：${catTitle}（槽位：${slot}）`,
    imageData ? '请观察所附参考图中的人物外貌、身材或服装剪裁款式，结合文字要求与本次比例尺生成工作台设定档案。' : '',
    `请严格按照 <${xmlTag} name="..."> 格式输出设定档案：`
  ].filter(Boolean).join('\n');
  const preUser = get('restockPreUser'), preAssistant = get('restockPreAssistant');
  return {xmlTag, includeApparel, messages: [
    ...(preUser ? [{role: 'user', content: preUser}] : []),
    ...(preAssistant ? [{role: 'assistant', content: preAssistant}] : []),
    {role: 'system', content: system},
    {role: 'user', content: imageData
      ? [{type: 'text', text: userText}, {type: 'image_url', image_url: {url: imageData}}]
      : userText}
  ]};
}

export function formatMallRestockRequest(request) {
  return request.messages.map((message, index) => {
    const content = Array.isArray(message.content)
      ? message.content.map(part => part.type === 'text' ? part.text : '（参考图片附件）').join('\n')
      : message.content;
    return `【第 ${index + 1} 条 · ${message.role}】\n${content}`;
  }).join('\n\n');
}
