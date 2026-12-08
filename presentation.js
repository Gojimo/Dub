export const validAvatar=v=>typeof v==='string'&&v.length<=100000&&/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
export const roleLineCount=(clip,id)=>clip.lines.filter(l=>l.role===id).length;
export const activePerformers=(clip,assignments,time)=>[...new Set(clip.lines.filter(l=>time>=l.start&&time<l.end).map(l=>assignments[l.role]).filter(Boolean))];
export function exportFormat(supported){for(const mime of ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp8,opus','video/webm'])if(supported(mime))return{mime,extension:mime.startsWith('video/mp4')?'mp4':'webm'};throw Error('이 브라우저에서는 영상 저장을 지원하지 않아요. 최신 Android Chrome에서 열어주세요.');}
export async function avatarFromFile(file){
 if(!file?.type.startsWith('image/'))throw Error('이미지 파일을 선택해 주세요.');
 const image=await createImageBitmap(file);try{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),s=Math.min(image.width,image.height);g.fillStyle='#171c3b';g.fillRect(0,0,128,128);g.drawImage(image,(image.width-s)/2,(image.height-s)/2,s,s,0,0,128,128);return c.toDataURL('image/jpeg',.82);}finally{image.close();}
}
