import {createView, esc, heading} from './common.js';
import {buildEntityPortraitPrompt,getEntity} from '../core/xeno.js';

export function visualNovelApp(ctx) {
  const {api} = ctx, v = createView(ctx,'vn');
  let selected = '';
  const state = () => api.getState();
  const cast = s => [...new Set([s.xeno.protagonist.name || '主角',...s.xeno.targets.map(row=>row.name),
    ...s.routes.filter(row=>row.roleType!=='narrator').map(row=>row.name)].filter(Boolean))];
  function binding() {
    return {name:selected,cardKey:api.vnCardKey(),chatKey:api.statusChatKey()};
  }
  async function bind(scope,photo) {
    if (v.disposed || api.statusChatKey?.()!==scope.chatKey || api.vnCardKey()!==scope.cardKey) {
      throw Error('聊天已切换，图片已保留在相册');
    }
    await api.xenoAct('setVnSprite',{...scope,photo});
    v.refresh();
  }
  v.refresh = () => {
    const s = state(), names = cast(s);
    if (!names.includes(selected)) selected = names[0];
    const ref = s.xeno.vnSprites?.find(row=>row.card===api.vnCardKey() && row.name===selected);
    const floors = api.vnChoices();
    v.draw(`${heading('视觉小说','')}
      <section class="xeno-module-card">
        <div class="xeno-row-controls"><button class="xeno-btn primary" data-vn="latest" ${floors.length?'':'disabled'}>从最新一楼播放</button>
        <button class="xeno-btn" data-vn="first" ${floors.length?'':'disabled'}>从首个已加载楼层播放</button></div>
        <label class="field"><span>指定楼层</span><select class="xeno-select" data-vn-floor ${floors.length?'':'disabled'}>
          ${floors.map(row=>`<option value="${row.id}">第 ${row.id} 楼 · ${esc(row.name)}</option>`).join('')}
        </select></label>
        <button class="xeno-mini-btn" data-vn="floor" ${floors.length?'':'disabled'}>播放选中楼层</button>
        ${floors.length?'':'<p class="hint">先在酒馆打开并显示要播放的正文。</p>'}
      </section>
      <section class="xeno-module-card">
        <label class="field"><span>角色立绘</span><select class="xeno-select" data-vn-cast>
          ${names.map(name=>`<option value="${esc(name)}" ${name===selected?'selected':''}>${esc(name)}</option>`).join('')}
        </select></label>
        <div class="xeno-row-controls"><button class="xeno-mini-btn" data-vn="upload">上传立绘</button>
        <button class="xeno-mini-btn" data-vn="album">从相册选</button>
        <button class="xeno-mini-btn" data-vn="draw">生成立绘</button>
        ${ref ? '<button class="xeno-mini-btn" data-vn="view">查看立绘</button><button class="xeno-mini-btn" data-vn="clear">解除绑定</button>' : ''}</div>
        <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" data-vn-file hidden>
        <p class="hint">${ref?'当前角色已有绑定立绘。':'可上传透明 PNG，或使用已有的角色形态图。'}</p>
      </section>`);
  };
  v.on('change','[data-vn-cast]',el=>{selected=el.value;v.refresh();});
  v.on('change','[data-vn-file]',async el=>{
    const file = el.files?.[0];
    if (!file) return;
    el.value = '';
    const scope = binding();
    const photo = await api.addPhoto({name:file.name,blob:file});
    await bind(scope,photo.id);
  });
  v.on('click','[data-vn]',async el=>{
    const action = el.dataset.vn;
    if (['first','latest','floor'].includes(action)) {
      await api.openVn(action==='floor' ? Number(v.root.querySelector('[data-vn-floor]').value) : action);
      return;
    }
    if (action==='upload') { v.root.querySelector('[data-vn-file]').click(); return; }
    const scope = binding(), current = state();
    if (action==='clear') { await bind(scope,''); return; }
    if (action==='view') {
      const id = current.xeno.vnSprites?.find(row=>row.card===scope.cardKey && row.name===scope.name)?.photo;
      const photo = id && await api.getPhoto(id);
      if (!photo?.blob) throw Error('相册中的图片已不存在，请重新绑定');
      if (v.disposed) return;
      const url = ctx.win.URL.createObjectURL(photo.blob);
      const d = ctx.dialog('立绘 · '+scope.name,`<img src="${esc(url)}" alt="${esc(scope.name)}" style="max-width:100%;max-height:65vh;object-fit:contain">`);
      d.onClose(()=>ctx.win.URL.revokeObjectURL(url));
      return;
    }
    if (action==='album') {
      const photos = await api.listPhotos();
      if (!photos.length) throw Error('相册还没有图片，请先上传');
      if (v.disposed) return;
      const d = ctx.dialog('为 '+scope.name+' 选择立绘',
        `<label class="field"><span>图片</span><select class="xeno-select">${photos.map(photo=>`<option value="${esc(photo.id)}">${esc(photo.name)}</option>`).join('')}</select></label>
         <div class="actions"><button class="primary" type="button" data-apply>绑定立绘</button></div>`);
      d.body.querySelector('[data-apply]').onclick = async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {await bind(scope,d.body.querySelector('select').value);d.close(true);}
        catch(error){button.disabled=false;ctx.notify(error.message,{error:true});}
      };
      return;
    }
    if (action==='draw') {
      if (!api.drawReady()) throw Error(api.drawMissing?.() || '请先配置绘图引擎');
      const entity = getEntity(current.xeno,scope.name) || (scope.name==='主角'?current.xeno.protagonist:null);
      const appearance = entity ? buildEntityPortraitPrompt(current.xeno,entity).prompt
        : current.routes.find(row=>row.name===scope.name)?.appearance;
      const style = current.draw.styles.find(row=>row.id===current.draw.activeStyle);
      const prompt = [style?.artist,style?.positive,appearance,'solo, full body, standing, simple background'].filter(Boolean).join(', ');
      const d = ctx.dialog('生成立绘 · '+scope.name,`<label class="field"><span>绘图提示词</span>
        <textarea class="xeno-textarea" rows="7">${esc(prompt)}</textarea></label>
        <div class="actions"><button class="primary" type="button" data-apply>生成并绑定</button></div>`);
      d.body.querySelector('[data-apply]').onclick = async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          if (api.statusChatKey?.()!==scope.chatKey) throw Error('聊天已切换');
          const text = d.body.querySelector('textarea').value.trim();
          if (!text) throw Error('请填写绘图提示词');
          const input = {prompt:text,negative:style?.negative || '',name:'立绘-'+scope.name,
            label:'视觉小说立绘',key:'vn:'+crypto.randomUUID(),allowPaid:false};
          let result;
          try {result=await api.generateImage(input);}
          catch(error) {
            if (error.code!=='PAID') throw error;
            const offer = api.paidPrompt?.();
            if (!await ctx.confirm(offer?.title || '确认使用付费绘图',offer?.text || error.message)) return;
            if (api.statusChatKey?.()!==scope.chatKey || v.disposed) throw Error('聊天已切换');
            result=await api.generateImage({...input,allowPaid:true});
          }
          if (!result?.photoId) throw Error('未能取得生成的立绘');
          await bind(scope,result.photoId);d.close(true);ctx.notify('立绘已保存到相册并绑定');
        } catch(error){ctx.notify(error.message,{error:true});}
        finally {button.disabled=false;}
      };
    }
  });
  v.refresh();
  return v;
}
