import {activePerformers,exportFormat} from './presentation.js';
export function drawExportFrame(ctx,canvas,player,assignments){
 const {width:w,height:h}=canvas,t=player.time;ctx.fillStyle='#090b20';ctx.fillRect(0,0,w,h);
 if(player.video?.readyState>=2)ctx.drawImage(player.video,0,0,w,h);
 else if(player.clip.demo){ctx.fillStyle='#e6bf6b';ctx.textAlign='center';ctx.font=`700 ${Math.round(w*.06)}px sans-serif`;ctx.fillText('DPM 더빙게임',w/2,h*.32);ctx.font=`${Math.round(w*.025)}px sans-serif`;ctx.fillStyle='#eee';ctx.fillText(player.clip.lines.find(l=>t>=l.start&&t<l.end)?.text||player.clip.title,w/2,h*.55,w*.9);}
 const names=activePerformers(player.clip,assignments,t);if(!names.length)return;
 const font=Math.max(12,Math.round(h*.033)),pad=Math.max(8,Math.round(h*.025)),line=font*1.5;ctx.textAlign='left';ctx.font=`500 ${font}px sans-serif`;
 const width=Math.min(w-pad*2,Math.max(...names.map(n=>ctx.measureText(n).width))+pad*2),height=names.length*line+pad;
 ctx.fillStyle='rgba(4,6,18,.72)';ctx.fillRect(pad,h-pad-height,width,height);ctx.fillStyle='#fff4d3';names.forEach((n,i)=>ctx.fillText(n,pad*2,h-pad-height+pad+font+i*line,width-pad*2));
}
function ready(media,signal){if(media.readyState>=2)return Promise.resolve();return new Promise((resolve,reject)=>{const finish=error=>{clearTimeout(timer);media.removeEventListener('loadeddata',ok);media.removeEventListener('error',bad);signal.removeEventListener('abort',abort);error?reject(error):resolve();},ok=()=>finish(),bad=()=>finish(Error('영상 파일을 읽지 못했어요.')),abort=()=>finish(Error('저장을 취소했어요.'));const timer=setTimeout(()=>finish(Error('영상 준비 시간이 초과됐어요.')),10000);media.addEventListener('loadeddata',ok);media.addEventListener('error',bad);signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();});}
export async function renderVideo({player,assignments,signal,onProgress=()=>{}}){
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)throw Error('이 브라우저에서는 영상 저장을 지원하지 않아요.');
 const format=exportFormat(m=>MediaRecorder.isTypeSupported(m)),context=new AudioContext(),nodes=[],canvas=document.createElement('canvas'),g=canvas.getContext('2d');
 let capture,recorder,raf,watchdog,wakeLock,abort,hidden,complete=false,lastProgress=performance.now(),lastTime=-1;
 try{
  await context.resume();if(signal.aborted)throw Error('저장을 취소했어요.');if(player.video)await ready(player.video,signal);
  const output=context.createMediaStreamDestination(),mix=context.createDynamicsCompressor();mix.connect(output);mix.connect(context.destination);nodes.push(mix);
  player.takeOutput={context,destination:mix};
  if(player.bg){const source=context.createMediaElementSource(player.bg),gain=context.createGain();player.bgGain=gain;source.connect(gain);gain.connect(mix);nodes.push(source,gain);}
  player.setMix(player.mix);
  canvas.width=player.video?.videoWidth||1280;canvas.height=player.video?.videoHeight||720;
  drawExportFrame(g,canvas,player,assignments);capture=canvas.captureStream(30);output.stream.getAudioTracks().forEach(t=>capture.addTrack(t));
  recorder=new MediaRecorder(capture,{mimeType:format.mime,videoBitsPerSecond:4000000,audioBitsPerSecond:128000});const chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  const done=new Promise((resolve,reject)=>{
   const fail=e=>{complete=false;player.pause();if(recorder.state!=='inactive')recorder.stop();reject(e);};abort=()=>fail(Error('저장을 취소했어요.'));hidden=()=>{if(document.hidden)fail(Error('화면을 벗어나 저장을 중단했어요. 화면을 켜둔 채 다시 시도해 주세요.'));};
   signal.addEventListener('abort',abort,{once:true});document.addEventListener('visibilitychange',hidden);recorder.onerror=()=>fail(Error('영상 파일을 만들지 못했어요. 다시 시도해 주세요.'));
   recorder.onstop=()=>{if(!complete)return reject(Error('영상 저장이 중단됐어요.'));const blob=new Blob(chunks,{type:recorder.mimeType||format.mime});blob.size?resolve({blob,extension:format.extension}):reject(Error('생성된 영상이 비어 있어요.'));};player.onMediaError=message=>fail(Error(message));
   watchdog=setInterval(()=>{if(player.time>lastTime+.02){lastTime=player.time;lastProgress=performance.now();}else if(performance.now()-lastProgress>15000)fail(Error('영상 재생이 멈춰 저장을 중단했어요. 다시 시도해 주세요.'));},1000);
  });done.catch(()=>{});
  if(signal.aborted)throw Error('저장을 취소했어요.');try{wakeLock=await navigator.wakeLock?.request('screen');}catch{}
  const draw=()=>{drawExportFrame(g,canvas,player,assignments);onProgress(Math.min(1,player.time/player.duration));raf=requestAnimationFrame(draw);};
  await player.play(0,player.duration,()=>{complete=true;drawExportFrame(g,canvas,player,assignments);if(recorder.state==='recording')recorder.stop();},async()=>{if(signal.aborted)throw Error('저장을 취소했어요.');await new Promise((resolve,reject)=>{recorder.onstart=resolve;try{recorder.start(1000);}catch(e){reject(e);}});draw();});return await done;
 }finally{cancelAnimationFrame(raf);clearInterval(watchdog);if(abort)signal.removeEventListener('abort',abort);if(hidden)document.removeEventListener('visibilitychange',hidden);player.onMediaError=null;player.pause();player.takePlayback?.destroy();player.takePlayback=null;player.takeOutput=null;player.bgGain=null;player.setMix(player.mix);if(recorder?.state==='recording')recorder.stop();capture?.getTracks().forEach(t=>t.stop());nodes.forEach(n=>n.disconnect());await context.close().catch(()=>{});if(wakeLock)await wakeLock.release().catch(()=>{});}
}
