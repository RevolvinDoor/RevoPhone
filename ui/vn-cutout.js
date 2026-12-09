import {cutPortraitAt,cutPortraitBackground,portraitBackground,portraitBounds,restorePortraitStroke,transparentPortrait} from '../core/vn-cutout.js';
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
  const original = g.getImageData(0,0,width,height).data;
  const hasTransparency = transparentPortrait(original);
  if (!always && hasTransparency) return blob;
  const background = hasTransparency ? null : portraitBackground(original,width,height);
  const preview = g.createImageData(width,height), data = preview.data;
  canvas.setAttribute('aria-label','立绘去背景预览');

  return new Promise(resolve=>{
    let result = null, saving = false, stroke = null, cropBox = null;
    const edits = [], future = [];
    const d = ctx.dialog('立绘去背景',`<div class="vn-cutout-preview" data-cutout-preview></div>
      <div class="vn-cutout-tools" role="group" aria-label="修整立绘">
        <button type="button" class="secondary" aria-pressed="true" data-cutout-erase>去掉</button>
        <button type="button" class="secondary" aria-pressed="false" data-cutout-restore>补回</button>
        <button type="button" class="secondary" data-cutout-undo>撤回</button>
        <button type="button" class="secondary" data-cutout-redo>重做</button>
      </div>
      <p class="hint" data-cutout-note role="status"></p>
      <label class="field"><span>去底强度</span><input type="range" min="8" max="96" value="36" data-cutout-strength></label>
      <div class="vn-cutout-options">
        ${background?.key ? '<label><input type="checkbox" checked data-cutout-chroma> 清理发缝和色边</label>' : ''}
        <label><input type="checkbox" data-cutout-crop> 保存时裁掉透明空边</label>
      </div>
      <div class="actions">
        <button type="button" class="secondary" data-cutout-original>使用原图</button>
        <button type="button" class="primary" data-cutout-save>用透明立绘</button>
      </div>`);
    d.onClose(()=>resolve(result));
    const field = name => d.body.querySelector('[data-cutout-'+name+']');
    field('preview').append(canvas);
    const strength = field('strength'), chroma = field('chroma'), crop = field('crop');
    const erase = field('erase'), restore = field('restore'), undo = field('undo'), redo = field('redo');
    const note = field('note'), useOriginal = field('original'), save = field('save');
    const controls = [strength,chroma,crop,erase,restore,useOriginal].filter(Boolean);

    function syncControls() {
      const locked = saving || Boolean(stroke);
      for (const control of controls) control.disabled = locked;
      undo.disabled = locked || !edits.length;
      redo.disabled = locked || !future.length;
      if (locked) {save.disabled=true;return;}
      let visible = false, changed = false;
      for (let i=3;i<data.length;i+=4) {
        visible ||= data[i]>16;
        changed ||= data[i]<original[i];
        if (visible && changed) break;
      }
      const box = crop.checked && visible && (changed || hasTransparency) ? portraitBounds(data,width,height) : null;
      cropBox = box && (box.width<width || box.height<height) ? box : null;
      save.disabled = !visible || (!changed && !cropBox);
      note.textContent = restoring() ? '点按或拖动，把误去掉的部分补回。'
        : !visible ? '预览里没有可见内容。可降低强度或用「补回」。'
        : '点画面可以去掉剩下的底色。';
    }
    const restoring = () => canvas.hasAttribute('data-restore');
    function setMode(restoreOn) {
      erase.setAttribute('aria-pressed',String(!restoreOn));
      restore.setAttribute('aria-pressed',String(restoreOn));
      canvas.toggleAttribute('data-restore',restoreOn);
      syncControls();
    }
    const paint = () => g.putImageData(preview,0,0);
    const restoreSegment = (from,to,radius) => restorePortraitStroke(data,original,width,height,from,to,radius);
    function apply(edit) {
      if (!edit.points) return cutPortraitAt(data,width,height,edit.x,edit.y,Number(strength.value));
      let previous = edit.points[0], changed = 0;
      for (const point of edit.points) {
        changed += restoreSegment(previous,point,edit.radius);
        previous = point;
      }
      return changed;
    }
    function rebuild() {
      data.set(original);
      cutPortraitBackground(data,width,height,Number(strength.value),{background,edgeOnly:!chroma?.checked});
      for (const edit of edits) apply(edit);
      paint();
      syncControls();
    }
    function record(edit) {
      edits.push(edit);
      future.length = 0;
    }
    function position(event) {
      const rect = canvas.getBoundingClientRect();
      return {x:(event.clientX-rect.left)*width/rect.width,y:(event.clientY-rect.top)*height/rect.height};
    }
    erase.onclick = ()=>setMode(false);
    restore.onclick = ()=>setMode(true);
    strength.onchange = rebuild;
    if (chroma) chroma.onchange = rebuild;
    crop.onchange = syncControls;
    canvas.onclick = event=>{
      if (saving || restoring()) return;
      const at = position(event), edit = {x:Math.floor(at.x),y:Math.floor(at.y)};
      if (!apply(edit)) return;
      record(edit);
      paint();
      syncControls();
    };
    canvas.onpointerdown = event=>{
      if (saving || stroke || !restoring() || !event.isPrimary || event.button!==0) return;
      const at = position(event);
      const radius = Math.max(2,10*width/canvas.getBoundingClientRect().width);
      stroke = {id:event.pointerId,edit:{points:[at],radius},changed:restoreSegment(at,at,radius)>0};
      canvas.setPointerCapture?.(event.pointerId);
      if (stroke.changed) paint();
      syncControls();
    };
    canvas.onpointermove = event=>{
      if (stroke?.id!==event.pointerId) return;
      const at = position(event), {points,radius} = stroke.edit;
      const last = points.at(-1);
      if (Math.hypot(at.x-last.x,at.y-last.y)<radius*.2) return;
      points.push(at);
      if (restoreSegment(last,at,radius)) {stroke.changed=true;paint();}
    };
    function finishStroke(event,commit) {
      if (stroke?.id!==event.pointerId) return;
      const {edit,changed} = stroke;
      stroke = null;
      if (!commit && changed) {rebuild();return;}
      if (changed) record(edit);
      syncControls();
    }
    canvas.onpointerup = event=>finishStroke(event,true);
    canvas.onpointercancel = canvas.onlostpointercapture = event=>finishStroke(event,false);
    undo.onclick = ()=>{future.push(edits.pop());rebuild();};
    redo.onclick = ()=>{edits.push(future.pop());rebuild();};
    useOriginal.onclick = ()=>{result=blob;d.close(true);};
    save.onclick = ()=>{
      if (save.disabled) return;
      let output = canvas;
      if (cropBox) {
        const {x,y,width:w,height:h} = cropBox;
        output = ctx.doc.createElement('canvas');
        output.width = w; output.height = h;
        const cropped = output.getContext('2d');
        if (!cropped) {note.textContent='无法裁掉透明空边。可取消裁边后再保存。';return;}
        cropped.drawImage(canvas,x,y,w,h,0,0,w,h);
      }
      saving = true;
      syncControls();
      output.toBlob(png=>{
        if (!d.live) return;
        if (!png) {
          saving = false;
          syncControls();
          note.textContent = '无法保存透明 PNG，请再试一次。';
          return;
        }
        result = png;
        d.close(true);
      },'image/png');
    };
    rebuild();
  });
}
