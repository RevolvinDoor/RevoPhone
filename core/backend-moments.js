import {inSpace} from './chat.js';
import {storyVisit, sameVisit, checkVisit} from './story-scope.js';
import {audienceOptions, makeAudience, inMomentChat, publicMoment} from './moment-audience.js';

// Player actions and the assistant use the same store, but the assistant has no character identity.
export function momentActions(backend, publicOnly) {
  const store = backend.moments;
  const visible = post => post && inSpace(post,backend.here()) &&
    (publicOnly ? publicMoment(post) : inMomentChat(backend,post));
  const mutate = task => {
    const visit = storyVisit(backend);
    const check = row => {
      checkVisit(backend,visit);
      if (row && !visible(row)) throw Error('当前聊天中找不到这条动态');
    };
    return backend.momentsMutate(async()=>{
      check();
      const result = await task(check);
      check();
      return result;
    });
  };
  return {
    momentAudience: () => audienceOptions(backend),
    listMoments: async () => {
      const visit = storyVisit(backend), posts = await store.list();
      return sameVisit(backend,visit) ? posts.filter(visible) : [];
    },
    getMoment: async id => {
      const visit = storyVisit(backend), post = await store.get(id);
      return sameVisit(backend,visit) && visible(post) ? post : null;
    },
    postMoment: ({text,photoId,audience,visit}={}) => mutate(async check=>{
      if (visit !== undefined) checkVisit(backend,visit);
      const post = {author:'me',source:'me',text,photoId,space:backend.cardKey()};
      if (audience !== undefined) {
        if (publicOnly) throw Error('请在朋友圈中手动选择可见范围');
        post.audience = makeAudience(backend,audience);
      }
      return (await store.add([post],()=>{
        check();
        if (post.audience && JSON.stringify(makeAudience(backend,post.audience)) !== JSON.stringify(post.audience))
          throw Error('聊天已变化，请重新选择可见范围');
      }))[0];
    }),
    likeMoment: (id,on=true) => mutate(check=>store.like(id,'me',on,check)),
    momentsPickImage: (id,photoId) => mutate(check=>store.setImage(id,{photoId},row=>{
      check(row);
      if (![row.photoId,...(row.imageVersions || [])].includes(photoId)) throw Error('这张配图已经不在了');
    })),
    commentMoment: (id,{text,to}={}) => mutate(check=>store.comment(id,{from:'me',text,to},check)),
    deleteMoment: id => mutate(async check=>{
      const done = await store.remove(id,check);
      backend.noteGone('moments',[id]);
      return done;
    }),
    deleteMomentComment: (id,commentId) => mutate(async check=>{
      const post = await store.removeComment(id,commentId,check);
      backend.noteGone('moments',[id+'/'+commentId]);
      return post;
    }),
    clearMoments: () => mutate(check=>backend.dropping('moments',()=>store.list(),()=>store.clear(row=>{
      check();
      const here = backend.here();
      return (!here || row.space === here.key) && visible(row);
    }))),
  };
}
