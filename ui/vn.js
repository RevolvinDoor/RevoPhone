import {createView, esc, heading} from './common.js';
import {getEntity} from '../core/xeno.js';
import {STATUS_OUTFIT_FIELDS} from '../core/character-status.js';
import {sizeFor} from '../core/draw.js';
import {vnPortraitRequest,vnTagList,VN_DEFAULT_POSE} from '../core/vn-portraits.js';

export function visualNovelApp(ctx) {
  const {api} = ctx, v = createView(ctx,'vn');
  let selected = '', selectedLook = '', uploadScope = null;
  const state = () => api.getState();
  const cast = s => [...new Set([s.xeno.protagonist.name || '主角',...s.xeno.targets.map(row=>row.name),
    ...api.vnTavernNames(),...s.routes.filter(row=>row.roleType!=='narrator').map(row=>row.name)].filter(Boolean))];
  const portraitOf = (s,scope) => s.xeno.vnSprites?.find(row=>row.card===scope.cardKey && row.name===scope.name);
  function binding() {
    const scope = {name:selected,cardKey:api.vnCardKey(),chatKey:api.statusChatKey()};
    const variant = portraitOf(state(),scope)?.variants?.find(row=>row.id===selectedLook);
    return variant ? {...scope,variant} : scope;
  }
  function checkScope(scope) {
    if (v.disposed || api.statusChatKey?.()!==scope.chatKey || api.vnCardKey()!==scope.cardKey) {
      throw Error('聊天已切换，图片已保留在相册');
    }
  }
  async function bind(scope,photo,details={}) {
    checkScope(scope);
    await api.xenoAct('setVnSprite',{...scope,photo,...details});
    v.refresh();
  }
  v.refresh = () => {
    const s = state(), names = cast(s);
    if (!names.includes(selected)) selected = names[0];
    const portrait = portraitOf(s,{cardKey:api.vnCardKey(),name:selected});
    const variants = portrait?.variants || [];
    if (!variants.some(row=>row.id===selectedLook)) selectedLook = '';
    const ref = selectedLook ? variants.find(row=>row.id===selectedLook) : portrait;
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
        <label class="field"><span>立绘版本</span><select class="xeno-select" data-vn-look>
          <option value="">默认立绘</option>
          ${variants.map(row=>`<option value="${esc(row.id)}" ${selectedLook===row.id?'selected':''}>${esc(row.label)}</option>`).join('')}
        </select></label>
        <div class="xeno-row-controls">
          <button class="xeno-mini-btn" data-vn="base">编辑基础外貌词</button>
          <button class="xeno-mini-btn" data-vn="new-look">生成新动作或表情</button>
          ${selectedLook ? '<button class="xeno-mini-btn" data-vn="look-label">编辑名称和触发词</button>' : ''}
        </div>
        <div class="xeno-row-controls"><button class="xeno-mini-btn" data-vn="upload">上传立绘</button>
        <button class="xeno-mini-btn" data-vn="album">从相册选</button>
        <button class="xeno-mini-btn" data-vn="draw">生成立绘</button>
        ${ref?.photo ? '<button class="xeno-mini-btn" data-vn="view">查看立绘</button><button class="xeno-mini-btn" data-vn="clear">解除绑定</button>' : ''}</div>
        <input type="file" accept="image/png,image/jpeg,image/webp,image/avif" data-vn-file hidden>
        <p class="hint">${ref?.photo?'当前版本已有绑定立绘。':'可上传透明 PNG，或使用已有的角色形态图。'}</p>
      </section>`);
  };
  function outfitFor(s,scope) {
    const entity = getEntity(s.xeno,scope.name) || (scope.name==='主角' ? s.xeno.protagonist : null);
    return STATUS_OUTFIT_FIELDS.map(slot=>{
      const item = s.xeno.items.find(row=>row.id===entity?.outfit?.[slot+'ItemId']);
      const current = entity?.outfit?.[slot] || '';
      if (slot==='outerwear' && entity?.outfit?.coatPose==='open' && item?.drawPromptOpen) return item.drawPromptOpen;
      return item?.drawPrompt || (/^(?:无|真空（无内衣）)$/.test(current) ? '' : current);
    }).filter(Boolean).join(', ');
  }
  const textField = (label,key,value,max) => `<label class="field"><span>${label}</span>
    <textarea class="xeno-textarea" data-portrait="${key}" maxlength="${max}" rows="2">${esc(value)}</textarea></label>`;
  const baseField = ({base,source}) => `
    ${textField('基础外貌 Tag','base',base,1800)}
    ${source ? `<p class="hint">资料来源 · ${esc(source)}</p>` : ''}
    <button class="xeno-mini-btn" type="button" data-extract title="使用设置中的文字模型">从角色资料提取英文 Tag</button>`;

  function bindTagExtraction(d,scope) {
    const button = d.body.querySelector('[data-extract]'), input = d.body.querySelector('[data-portrait="base"]');
    const submit = d.body.querySelector('[data-apply]');
    let pending;
    d.onClose(()=>pending?.abort());
    button.onclick = async () => {
      if (submit.disabled) return;
      const controller = new AbortController();
      pending = controller;
      button.disabled = submit.disabled = input.readOnly = true;
      button.textContent = '正在提取…';
      try {
        checkScope(scope);
        const tags = await api.vnAppearanceTags(scope.name,input.value,controller.signal);
        if (!d.live) return;
        checkScope(scope);
        input.value = tags;
        input.dispatchEvent(new Event('input',{bubbles:true}));
      } catch(error) {
        if (!controller.signal.aborted && d.live) ctx.notify(error.message,{error:true});
      } finally {
        if (pending===controller) pending = null;
        button.disabled = submit.disabled = input.readOnly = false;
        button.textContent = '从角色资料提取英文 Tag';
      }
    };
  }

  function editBase(scope) {
    const d = ctx.dialog('基础外貌词 · '+scope.name,
      `<p class="hint">记录稳定的脸、发型、瞳色和体态。服装与动作在生成时单独填写。</p>
      ${baseField(api.vnAppearance(scope.name))}
      <div class="actions"><button type="button" class="primary" data-apply>保存基础词</button></div>`);
    bindTagExtraction(d,scope);
    const save = d.body.querySelector('[data-apply]');
    save.onclick = async () => {
      save.disabled = true;
      try {
        checkScope(scope);
        const value = d.body.querySelector('[data-portrait="base"]').value.trim(), base = vnTagList(value);
        if (value && !base) throw Error('请先提取或手动填写英文外貌 Tag');
        await api.xenoAct('setVnBase',{...scope,base});
        d.close(true); v.refresh(); ctx.notify('已保存基础外貌词');
      } catch(error) {save.disabled=false;ctx.notify(error.message,{error:true});}
    };
  }

  function editLookLabel(scope) {
    const {variant} = scope;
    const d = ctx.dialog('编辑立绘版本',`<label class="field"><span>版本名称</span>
      <input class="xeno-input" data-label maxlength="60" value="${esc(variant.label)}"></label>
      <label class="field"><span>可见台词触发词</span>
      <input class="xeno-input" data-triggers maxlength="300" value="${esc(variant.triggers)}"></label>
      <div class="actions"><button class="primary" type="button" data-apply>保存</button></div>`);
    const save = d.body.querySelector('[data-apply]');
    save.onclick = async () => {
      save.disabled = true;
      try {
        const label = d.body.querySelector('[data-label]').value.trim();
        if (!label) throw Error('请填写版本名称');
        const triggers = d.body.querySelector('[data-triggers]').value.trim();
        await bind({...scope,variant:{...variant,label,triggers}},variant.photo);
        d.close(true);
      } catch(error) {save.disabled=false;ctx.notify(error.message,{error:true});}
    };
  }

  async function review(scope,draft,result,style) {
    const photo = result.blob ? result : await api.getPhoto(result.photoId);
    checkScope(scope);
    if (!photo?.blob) throw Error('相册里没有找到生成的立绘');
    const url = ctx.win.URL.createObjectURL(photo.blob);
    const d = ctx.dialog('立绘预览 · '+(scope.variant?.label || scope.name),
      `<img src="${esc(url)}" alt="生成的立绘" style="max-width:100%;max-height:60vh;object-fit:contain">
        <div class="actions"><button class="secondary" type="button" data-again>调整后重画</button>
        <button class="primary" type="button" data-use>用作立绘</button></div>`);
    d.onClose(()=>ctx.win.URL.revokeObjectURL(url));
    d.body.querySelector('[data-again]').onclick=()=>{d.close(); draw(scope,draft);};
    const use = d.body.querySelector('[data-use]');
    use.onclick = async () => {
      use.disabled = true;
      try {
        await bind(scope,result.photoId,{seed:result.seed,engine:result.engine,model:result.params?.model,style});
        selectedLook = scope.variant?.id || '';
        d.close(true); v.refresh(); ctx.notify('已绑定立绘');
      } catch(error) {use.disabled=false;ctx.notify(error.message,{error:true});}
    };
  }

  function draw(scope,previous) {
    if (!api.drawReady()) throw Error(api.drawMissing?.() || '请先配置绘图引擎');
    const s = state(), variant = scope.variant, portrait = portraitOf(s,scope);
    const appearance = api.vnAppearance(scope.name);
    const draft = previous || {
      label:variant?.label || '', triggers:variant?.triggers || '', clothes:variant?.clothes ?? outfitFor(s,scope),
      action:variant?.action || (variant ? '' : VN_DEFAULT_POSE), reuseSeed:true
    };
    const {engine,params,gpt,comfy,styles,activeStyle} = s.draw;
    const model = engine==='gpt' ? gpt?.model : engine==='comfy' ? comfy?.model || '工作流' : params?.model;
    const style = (variant && portrait?.style) || styles.find(row=>row.id===activeStyle);
    const d = ctx.dialog('生成立绘 · '+scope.name,
      `${variant ? `<label class="field"><span>版本名称</span><input class="xeno-input" data-portrait="label" maxlength="60" value="${esc(draft.label)}"></label>
      <label class="field"><span>触发词（在该角色可见台词中匹配，逗号分隔）</span><input class="xeno-input" data-portrait="triggers" maxlength="300" value="${esc(draft.triggers)}"></label>` : ''}
      ${baseField({...appearance,base:draft.base ?? appearance.base})}
      ${textField('本次穿搭','clothes',draft.clothes,1000)}
      ${textField('本次动作或表情','action',draft.action,600)}
      ${variant && portrait?.seed>=0 && portrait.engine===engine && (!portrait.model || portrait.model===model)
        ? `<label class="field"><input type="checkbox" data-portrait-seed ${draft.reuseSeed?'checked':''}> 复用默认立绘种子</label>` : ''}
      <label class="field"><span>发给绘图引擎的角色词</span><textarea class="xeno-textarea" data-person-prompt rows="3" readonly></textarea></label>
      <label class="field"><span>构图与画风</span><textarea class="xeno-textarea" data-prompt rows="2" readonly></textarea></label>
      <div class="actions"><button class="primary" type="button" data-apply>生成预览</button></div>`);
    const read = key => d.body.querySelector('[data-portrait="'+key+'"]')?.value.trim() || '';
    const form = () => ({base:read('base'),label:read('label'),triggers:read('triggers'),clothes:read('clothes'),action:read('action'),
      reuseSeed:d.body.querySelector('[data-portrait-seed]')?.checked === true});
    const request = values => vnPortraitRequest({...values,style,portrait,variant,engine,model});
    const refresh = () => {
      const {prompt,characters} = request(form());
      d.body.querySelector('[data-prompt]').value = prompt;
      d.body.querySelector('[data-person-prompt]').value = characters[0]?.prompt || '';
    };
    d.body.addEventListener('input',refresh); refresh();
    bindTagExtraction(d,scope);
    const submit = d.body.querySelector('[data-apply]');
    submit.onclick = async () => {
      submit.disabled = true;
      try {
        checkScope(scope);
        const values = form();
        if (!vnTagList(values.base)) throw Error('请先提取或手动填写角色的英文外貌 Tag');
        if (variant && (!values.label || !values.action)) throw Error('请填写变体名称和动作或表情');
        const {prompt,negative,characters,seed} = request(values);
        const input = {prompt,negative,characters,params:{...sizeFor(params,'竖'),seed},name:'立绘-'+scope.name,
          label:'视觉小说立绘',key:'vn:'+crypto.randomUUID(),allowPaid:false};
        let result, approved = false;
        try {result=await api.generateImage(input);}
        catch(error) {
          if (error.code!=='PAID') throw error;
          if (d.live===false) return;
          const offer = api.paidPrompt?.();
          approved = await ctx.confirm(offer?.title || '确认使用付费绘图',offer?.text || error.message);
          if (!approved) return;
          checkScope(scope);
          result=await api.generateImage({...input,allowPaid:true});
        }
        if (!result?.photoId) throw Error('未能取得生成的立绘');
        if (d.live===false && !approved) return;
        checkScope(scope);
        d.close(true);
        const {label,triggers,clothes,action} = values;
        await review(variant ? {...scope,variant:{id:variant.id,label,triggers,clothes,action}} : scope,values,result,style);
      } catch(error) {ctx.notify(error.message,{error:true});}
      finally {submit.disabled=false;}
    };
  }

  v.on('change','[data-vn-cast]',el=>{selected=el.value;selectedLook='';v.refresh();});
  v.on('change','[data-vn-look]',el=>{selectedLook=el.value;v.refresh();});
  v.on('change','[data-vn-file]',async el=>{
    const file = el.files?.[0];
    if (!file) return;
    el.value = '';
    const scope = uploadScope || binding();
    uploadScope = null;
    const photo = await api.addPhoto({name:file.name,blob:file});
    await bind(scope,photo.id);
  });
  v.on('click','[data-vn]',async el=>{
    const action = el.dataset.vn;
    if (['first','latest','floor'].includes(action)) {
      await api.openVn(action==='floor' ? Number(v.root.querySelector('[data-vn-floor]').value) : action);
      return;
    }
    const scope = binding(), current = state();
    if (action==='base') { editBase(scope); return; }
    if (action==='look-label' && scope.variant) { editLookLabel(scope); return; }
    if (action==='new-look') { draw({...scope,variant:{id:crypto.randomUUID()}}); return; }
    if (action==='draw') { draw(scope); return; }
    if (action==='upload') { uploadScope=scope;v.root.querySelector('[data-vn-file]').click(); return; }
    if (action==='clear') { await bind(scope,''); return; }
    if (action==='view') {
      const id = scope.variant?.photo || portraitOf(current,scope)?.photo;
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
  });
  v.refresh();
  return v;
}
