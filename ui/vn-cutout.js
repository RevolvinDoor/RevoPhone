import {cutPortraitAt,cutPortraitBackground,transparentPortrait} from '../core/vn-cutout.js';
import {loadImage} from './draw-images.js';

/** Reviews an opaque portrait locally. The caller saves the confirmed image as its own album entry. */
export async function reviewPortraitBackground(ctx,blob,{verify,always=false}={}) {
  const image = await loadImage(ctx.win,blob);
  verify();
  const canvas = ctx.doc.createElement('canvas');
  const scale = Math.min(1,2048/Math.max(image.naturalWidth,image.naturalHeight));
  const width = canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
  const height = canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
  const g = canvas.getContext('2d',{willReadFrequently:true});
  if (!g) throw Error('当前浏览器无法处理图片');
  g.drawImage(image,0,0,width,height);
  const original = g.getImageData(0,0,width,height);
  const hasTransparency = transparentPortrait(original.data);
  if (!always && hasTransparency) return blob;
  const preview = g.createImageData(width,height), taps = [];
  canvas.setAttribute('aria-label','立绘去背景预览');
  canvas.style.cssText = 'display:block;max-width:100%;max-height:49vh;margin:auto;cursor:crosshair;background:conic-gradient(#c9ccd3 25%,#fff 0 50%,#c9ccd3 0 75%,#fff 0) 0 0/16px 16px';

  return new Promise(resolve=>{
    let result = null, saving = false;
    const d = ctx.dialog('立绘去背景',`<div data-cutout-preview></div>
      <label class="field"><span>去底强度</span><input type="range" min="8" max="96" value="36" data-cutout-strength></label>
      <p class="hint" data-cutout-note role="status"></p>
      <div class="actions">
        <button type="button" class="secondary" data-cutout-undo>撤回点选</button>
        <button type="button" class="secondary" data-cutout-original>使用原图</button>
        <button type="button" class="primary" data-cutout-save>用透明立绘</button>
      </div>`);
    d.onClose(()=>resolve(result));
    d.body.querySelector('[data-cutout-preview]').append(canvas);
    const strength = d.body.querySelector('[data-cutout-strength]');
    const note = d.body.querySelector('[data-cutout-note]');
    const undo = d.body.querySelector('[data-cutout-undo]');
    const useOriginal = d.body.querySelector('[data-cutout-original]');
    const save = d.body.querySelector('[data-cutout-save]');

    function render() {
      const data = preview.data, amount = Number(strength.value);
      data.set(original.data);
      let removed = hasTransparency ? 0 : cutPortraitBackground(data,width,height,amount);
      for (const [x,y] of taps) removed += cutPortraitAt(data,width,height,x,y,amount);
      g.putImageData(preview,0,0);
      let subject = false;
      for (let i=3;i<data.length;i+=4) if (data[i]>16) {subject=true;break;}
      save.disabled = !removed || !subject;
      undo.disabled = !taps.length;
      note.textContent = !subject ? '预览里没有可见内容。可以降低强度或撤回点选。'
        : removed ? '棋盘格是透明区域。点画面可以去掉剩下的底色。'
        : '可以调整强度，或点画面里的背景颜色。';
    }
    strength.onchange = ()=>{if (!saving) render();};
    canvas.onclick = event=>{
      if (saving) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((event.clientX-rect.left)*width/rect.width);
      const y = Math.floor((event.clientY-rect.top)*height/rect.height);
      if (x>=0 && x<width && y>=0 && y<height && preview.data[(y*width+x)*4+3]>0) {
        taps.push([x,y]);
        render();
      }
    };
    undo.onclick = ()=>{taps.pop();render();};
    useOriginal.onclick = ()=>{result=blob;d.close(true);};
    save.onclick = ()=>{
      if (save.disabled) return;
      saving = save.disabled = useOriginal.disabled = undo.disabled = strength.disabled = true;
      canvas.toBlob(png=>{
        if (!d.live) return;
        if (!png) {
          saving = useOriginal.disabled = strength.disabled = false;
          render();
          note.textContent = '无法保存透明 PNG，请再试一次。';
          return;
        }
        result = png;
        d.close(true);
      },'image/png');
    };
    render();
  });
}
