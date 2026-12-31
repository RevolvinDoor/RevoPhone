import {doneBy,matchesVisualWord,visualEmotion,visualWordEmotion,visualWordHits} from './visual-emotion.js';
import {isV5} from './novelai.js';

const trim = (value,limit) => typeof value==='string' ? value.trim().slice(0,limit) : '';
const seedOf = value => Number.isSafeInteger(value) && value>=0 ? value : -1;
const parts = values => values.map(value=>String(value || '').trim()).filter(Boolean).join(', ');
const FRAME = 'solo, cowboy shot';
export const VN_DEFAULT_POSE = 'standing, facing viewer, arms at sides';
const NEGATIVE = 'multiple views, cropped head, scenery, text, watermark';

export function normalizeVnPortrait(row) {
  const name = trim(row?.name,80), card = trim(row?.card,300);
  if (!name) return null;
  const wardrobeId = trim(row.wardrobeId,120);
  const photo = trim(row.photo,512), base = wardrobeId ? '' : trim(row.base,1800);
  const variants = [...new Map((Array.isArray(row.variants) ? row.variants : []).flatMap(variant=>{
    const id = trim(variant?.id,100), label = trim(variant?.label,60), photo = trim(variant?.photo,512);
    if (!id || !label || !photo) return [];
    return [[id,{id,label,photo,action:trim(variant.action,600),clothes:trim(variant.clothes,1000),
      triggers:trim(variant.triggers,300)}]];
  })).values()].slice(0,24);
  if (!photo && !base && !variants.length) return null;
  const style = photo && row.style ? {
    artist:trim(row.style.artist,2500),positive:trim(row.style.positive,2500),negative:trim(row.style.negative,2500)
  } : null;
  return {card,name,...(wardrobeId ? {wardrobeId} : {}),photo,base,seed:photo ? seedOf(row.seed) : -1,engine:photo ? trim(row.engine,20) : '',
    model:photo ? trim(row.model,100) : '',style,variants};
}

export function findVnPortrait(portraits,card,name,wardrobeId='') {
  return portraits?.find(row=>row.card===card && row.name===name && (row.wardrobeId || '')===wardrobeId);
}

// Only compare what a generated portrait replaces. A fresh variant starts without a row.
export function vnGenerationSnapshot(portrait,variantId) {
  if (!variantId) return JSON.stringify(['',portrait?.photo || '']);
  const row = portrait?.variants?.find(item=>item.id===variantId);
  return JSON.stringify([variantId,row ? [row.photo,row.label,row.triggers,row.clothes,row.action] : null]);
}

/** An outfit may leave slots open. Match every listed piece, most specific first. */
export function matchingVnWardrobeSets(sets,outfit) {
  if (!outfit) return [];
  return (sets || []).map(set=>({set,pieces:Object.entries(set.pieces)}))
    .filter(({pieces})=>pieces.length && pieces.every(([slot,id])=>outfit[slot+'ItemId']===id))
    .sort((a,b)=>b.pieces.length-a.pieces.length).map(({set})=>set);
}

export function vnPortraitChoices(xeno,{card,name,outfit,line='',...how}) {
  const portraits = xeno.vnSprites || [];
  const keys = [...matchingVnWardrobeSets(xeno.wardrobeSets,outfit).map(set=>set.id),''];
  return [...new Set(keys.flatMap(key=>{
    const row = findVnPortrait(portraits,card,name,key);
    return row ? [pickVnPortrait(row,line,{...how,name}),row.photo].filter(Boolean) : [];
  }))];
}

/** All references, including inactive cards and every wardrobe group's action variants. */
export function vnPhotoBindings(xeno) {
  const used = new Map(), sets = new Map((xeno.wardrobeSets || []).map(set=>[set.id,set.name]));
  for (const row of xeno.vnSprites || []) {
    const wardrobe = row.wardrobeId ? sets.get(row.wardrobeId) || '已移除的衣柜搭配' : '';
    const looks = [{photo:row.photo,id:'',label:'默认立绘'},...(row.variants || [])];
    for (const look of looks) {
      if (!look.photo) continue;
      const bindings = used.get(look.photo) || [];
      bindings.push({card:row.card,name:row.name,wardrobeId:row.wardrobeId || '',wardrobe,lookId:look.id,label:look.label});
      used.set(look.photo,bindings);
    }
  }
  return used;
}

export function vnTagList(text) {
  const tags = String(text || '').split(/[,，、;；\n]+/).map(value=>value.trim()).filter(Boolean);
  const usable = tag => /[a-z]/i.test(tag) && /^[\p{Script=Latin}\p{M}\d\s_{}()[\]:'".+&!*/\\-]+$/u.test(tag)
    && tag.length<=90 && tag.split(/\s+/).length<=8 && !/[.?!]$/.test(tag);
  return tags.every(usable) ? tags.join(', ') : '';
}

export function vnPortraitSeed(portrait,draw) {
  if (!portrait || draw.engine!==portrait.engine) return -1;
  const model = draw.engine==='comfy' ? draw.comfy.model || '工作流' : draw.params.model;
  return draw.engine!=='gpt' && (!portrait.model || portrait.model===model) ? seedOf(portrait.seed) : -1;
}

export function vnPortraitRequest({base,clothes,action,variant}) {
  const tags = vnTagList(base);
  const count = tags.split(', ').find(tag=>/^1(?:girl|boy|other)$/i.test(tag));
  const person = parts([tags.replace(/\b1(girl|boy|other)\b/gi,'$1'),clothes,action || (!variant ? VN_DEFAULT_POSE : '')]);
  return {
    prompt:parts([count,FRAME]),
    characters:person ? [{prompt:person,negative:'',position:-1}] : [],
    negative:NEGATIVE
  };
}

export function vnPortraitBackground(draw,prompt,characters,{inpaint=false}={}) {
  const alpha = draw.engine==='nai' && isV5(draw.params.model) && !inpaint;
  if (/\bbackground\b/i.test(prompt)) return {tag:'',transparent:alpha && /\btransparent background\b/i.test(prompt)};
  if (alpha) return {tag:'2::transparent background::',transparent:true};
  const looks = parts(characters.map(row=>row.prompt));
  const color = /green|emerald|jade|olive|mint|绿|翠/i.test(looks)
    ? /blue|azure|navy|cyan|蓝|青/i.test(looks) ? 'magenta' : 'blue'
    : 'green';
  return {tag:'simple background, solid color background, '+color+' background',transparent:false};
}

export function pickVnPortrait(portrait,text,{emotion='',context='',after='',name='',names=[]}={}) {
  let best = '', score = -Infinity;
  const feel = visualEmotion(emotion);
  for (const variant of portrait?.variants || []) {
    for (const word of variant.triggers.split(/[,，、\n]/).map(value=>value.trim().toLowerCase())) {
      if (!word) continue;
      const beforeHits = visualWordHits(context,word).filter(hit=>!name || doneBy(context,hit.at,name,names));
      const afterHits = visualWordHits(after,word).filter(hit=>!name || doneBy(after,hit.at,name,names));
      const near = Math.min(...beforeHits.map(hit=>context.length-hit.end),...afterHits.map(hit=>hit.at));
      const weight = Number.isFinite(near) ? 1000-near+word.length/100
        : matchesVisualWord(text,word) ? 200+word.length
        : matchesVisualWord(emotion,word) || (feel && visualWordEmotion(word)===feel) ? word.length : -Infinity;
      if (weight>score) {best=variant.photo;score=weight;}
    }
  }
  return best || portrait?.photo || '';
}
