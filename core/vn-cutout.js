function edges(width,height) {
  const pixels = [];
  for (let x=0;x<width;x++) {
    pixels.push(x);
    if (height>1) pixels.push((height-1)*width+x);
  }
  for (let y=1;y<height-1;y++) {
    pixels.push(y*width);
    if (width>1) pixels.push(y*width+width-1);
  }
  return pixels;
}

export function transparentPortrait(data) {
  const enough = Math.ceil(data.length/4*.01);
  let count = 0;
  for (let i=3;i<data.length;i+=4) {
    if (data[i]<16 && ++count>=enough) return true;
  }
  return false;
}

function distance(data,p,[r,g,b]) {
  const i = p*4;
  return Math.max(Math.abs(data[i]-r),Math.abs(data[i+1]-g),Math.abs(data[i+2]-b));
}

const CHROMA_KEYS = [
  {channels:[1], other:[0,2], contrast:(r,g,b)=>g-Math.max(r,b)},
  {channels:[2], other:[0,1], contrast:(r,g,b)=>b-Math.max(r,g)},
  {channels:[0,2], other:[1], contrast:(r,g,b)=>Math.min(r,b)-g}
];

/** Clear enclosed areas too when the border indicates a green, blue or magenta screen. */
function removeChroma(data,{color,key},strength) {
  const full = key.contrast(...color);
  const opening = Math.max(18,full*(.44-strength/420));
  const clear = opening+full*.25;
  let changed = 0;
  for (let i=0;i<data.length;i+=4) {
    const alpha = data[i+3];
    if (!alpha) continue;
    const contrast = key.contrast(data[i],data[i+1],data[i+2]);
    if (contrast<=opening) continue;
    const keep = Math.max(0,(clear-contrast)/(clear-opening));
    data[i+3] = Math.round(alpha*keep);
    if (data[i+3]===alpha) continue;
    changed++;
    if (data[i+3]) {
      // Reduce colour spill where compression or antialiasing mixed the subject and background.
      const neutral = key.other.length===1 ? data[i+key.other[0]] : Math.max(data[i+key.other[0]],data[i+key.other[1]]);
      for (const channel of key.channels) data[i+channel] = neutral+(data[i+channel]-neutral)*keep;
    }
  }
  return changed;
}

/** Remove similar pixels connected to the seeds. Separate areas of the same color stay. */
function removeConnected(data,width,height,seeds,color,strength) {
  const size = width*height, seen = new Uint8Array(size), queue = new Uint32Array(size);
  let head = 0, tail = 0;
  function visit(p) {
    if (seen[p] || !data[p*4+3]) return;
    seen[p] = 1;
    if (distance(data,p,color)>strength) return;
    seen[p] = 2;
    queue[tail++] = p;
  }
  for (const p of seeds) visit(p);
  while (head<tail) {
    const p = queue[head++], x = p%width;
    data[p*4+3] = 0;
    if (x>0) visit(p-1);
    if (x+1<width) visit(p+1);
    if (p>=width) visit(p-width);
    if (p+width<size) visit(p+width);
  }
  // Keep a soft edge when JPEG compression mixes the background and subject.
  for (let p=0;p<size;p++) if (seen[p]===1) {
    const fade = Math.min(1,Math.max(.35,(distance(data,p,color)-strength)/18));
    data[p*4+3] = Math.round(data[p*4+3]*fade);
  }
  return tail;
}

export function portraitBackground(data,width,height) {
  const border = edges(width,height).filter(p=>data[p*4+3]>16), buckets = new Map();
  let largest;
  for (const p of border) {
    const i = p*4, r = data[i], g = data[i+1], b = data[i+2];
    const key = (r>>4)*256+(g>>4)*16+(b>>4);
    const bucket = buckets.get(key) || {count:0,r:0,g:0,b:0};
    bucket.count++; bucket.r+=r; bucket.g+=g; bucket.b+=b;
    buckets.set(key,bucket);
    if (!largest || bucket.count>largest.count) largest = bucket;
  }
  if (!largest) return null;
  const color = [largest.r,largest.g,largest.b].map(sum=>sum/largest.count);
  const flat = border.filter(p=>distance(data,p,color)<=28).length>=border.length*.6;
  const key = flat ? CHROMA_KEYS.find(candidate=>candidate.contrast(...color)>=70) : null;
  return {color,border,key};
}

export function cutPortraitBackground(data,width,height,strength,{background=portraitBackground(data,width,height),edgeOnly=false}={}) {
  if (!background) return 0;
  const {color,border,key} = background;
  if (key && !edgeOnly) return removeChroma(data,background,strength);
  const seeds = border.filter(p=>distance(data,p,color)<=strength);
  if (seeds.length<border.length/2) return 0;
  return removeConnected(data,width,height,seeds,color,strength);
}

export function cutPortraitAt(data,width,height,x,y,strength) {
  if (x<0 || x>=width || y<0 || y>=height) return 0;
  const p = y*width+x, i = p*4;
  return removeConnected(data,width,height,[p],[data[i],data[i+1],data[i+2]],strength);
}

/** Restore original pixels inside a brush stroke between two points. */
export function restorePortraitStroke(data,original,width,height,from,to,radius) {
  const left = Math.max(0,Math.ceil(Math.min(from.x,to.x)-radius));
  const right = Math.min(width-1,Math.floor(Math.max(from.x,to.x)+radius));
  const top = Math.max(0,Math.ceil(Math.min(from.y,to.y)-radius));
  const bottom = Math.min(height-1,Math.floor(Math.max(from.y,to.y)+radius));
  const dx = to.x-from.x, dy = to.y-from.y, lengthSquared = dx*dx+dy*dy;
  let changed = 0;
  for (let y=top;y<=bottom;y++) for (let x=left;x<=right;x++) {
    const i = (y*width+x)*4;
    if (data[i+3]===original[i+3] && data[i]===original[i] && data[i+1]===original[i+1] && data[i+2]===original[i+2]) continue;
    const rx = x-from.x, ry = y-from.y;
    const t = lengthSquared ? Math.min(1,Math.max(0,(rx*dx+ry*dy)/lengthSquared)) : 0;
    if ((rx-t*dx)**2+(ry-t*dy)**2>radius*radius) continue;
    data[i] = original[i]; data[i+1] = original[i+1];
    data[i+2] = original[i+2]; data[i+3] = original[i+3];
    changed++;
  }
  return changed;
}

export function portraitBounds(data,width,height,pad=6) {
  let left = width, right = -1, top = height, bottom = -1;
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
    if (data[(y*width+x)*4+3]<=8) continue;
    left = Math.min(left,x); right = Math.max(right,x);
    top = Math.min(top,y); bottom = Math.max(bottom,y);
  }
  if (right<0) return null;
  left = Math.max(0,left-pad); top = Math.max(0,top-pad);
  right = Math.min(width-1,right+pad); bottom = Math.min(height-1,bottom+pad);
  return {x:left,y:top,width:right-left+1,height:bottom-top+1};
}
