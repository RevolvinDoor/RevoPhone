// The chat protocol accepts short English visual tags, including engine weights and character qualifiers.
export function englishPhotoTags(raw) {
  const source = String(raw ?? '').trim().replace(/[，、]/g, ',');
  if (!source || source.length > 6000 || /[^\x20-\x7e]/.test(source)) return '';
  const tags = source.split(',').map(tag => tag.trim().replace(/ +/g, ' ')).filter(Boolean);
  if (tags.some(tag => !/[a-z]/i.test(tag) || /[!?;=<>`#"]|\.(?!\d)|:(?!\d)/.test(tag.replaceAll('::', ''))
    || /^(?:here |there |(?:he|she|they|this|it)(?: |'))|\b(?:is|are|shows|depicts|wears)\b/i.test(tag)
    || tag.split(' ').length > 8)) return '';
  return tags.join(', ');
}

export const chatPhotoDirection = '照片以用户指定的主体、地点、穿搭和动作优先，同一场景保留连续性。未指定的部分按角色正在做的事选镜头，参考本次聊天最近的照片，变化动作、取景、光线或道具。拍物品或风景时镜头就对准它；避免每次都自拍或摆同一姿势。竖线后只写逗号分隔的英文视觉短标签，不写中文、标题或完整句子。';

export function photoTagRequest(caption, draft, recentShots = []) {
  return [{role:'system', content:'把照片说明和已有草稿整理为可直接绘图的英文 Danbooru 风格短标签。以说明中的主体和画面为准，保留已有草稿中吻合的具体细节。recentShots 只供比对；在本张说明留白的地方，可以改变取景或视角，不复制以前照片的主体。只输出一行英文标签，用逗号分隔，不加标题、解释或完整句子。'},
    {role:'user', content:JSON.stringify({caption, draft, ...(recentShots.length ? {recentShots} : {})})}];
}
