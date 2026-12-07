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

export function cutPortraitBackground(data,width,height,strength) {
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
  if (!largest) return 0;
  const color = [largest.r,largest.g,largest.b].map(sum=>sum/largest.count);
  const seeds = border.filter(p=>distance(data,p,color)<=strength);
  if (seeds.length<border.length/2) return 0;
  return removeConnected(data,width,height,seeds,color,strength);
}

export function cutPortraitAt(data,width,height,x,y,strength) {
  if (x<0 || x>=width || y<0 || y>=height) return 0;
  const p = y*width+x, i = p*4;
  return removeConnected(data,width,height,[p],[data[i],data[i+1],data[i+2]],strength);
}
