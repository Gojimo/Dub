import {pcmToWav,recordingCountdown} from './audio.js';

// Preserve sample positions, not message arrival or encoder event times.
export function assemblePcm(chunks,start,frames,sampleRate){
 const samples=new Float32Array(frames);let copied=0;
 for(const chunk of chunks){
  const from=Math.max(start,chunk.frame),to=Math.min(start+frames,chunk.frame+chunk.samples.length);
  if(to>from){samples.set(chunk.samples.subarray(from-chunk.frame,to-chunk.frame),from-start);copied+=to-from;}
 }
 if(copied<sampleRate*.04||copied<frames-sampleRate*.05)throw Error('녹음 입력이 중단됐어요. 다시 녹음해 주세요.');
 return {blob:pcmToWav([samples],sampleRate),duration:frames/sampleRate};
}
export class PcmCapture {
 static async create(context,stream){
  if(!context.audioWorklet||!globalThis.AudioWorkletNode)throw Error('정확한 녹음을 지원하는 최신 Android Chrome에서 열어주세요.');
  await context.audioWorklet.addModule(new URL('./pcm-capture-worklet.js',import.meta.url));
  return new PcmCapture(context,stream);
 }
 constructor(context,stream){
  this.context=context;this.state='inactive';this.chunks=[];
  this.node=new AudioWorkletNode(context,'dpm-pcm-capture',{channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]});
  this.source=context.createMediaStreamSource(stream);this.source.connect(this.node);this.node.connect(context.destination);
  this.done=new Promise((resolve,reject)=>{this.resolve=resolve;this.reject=reject;});this.done.catch(()=>{});
  this.node.onprocessorerror=()=>this.fail(Error('녹음 처리 중 오류가 발생했어요. 다시 녹음해 주세요.'));
  this.node.port.onmessage=({data})=>{
   if(this.finished)return;
   if(data.type==='started'){this.firstFrame=data.frame;clearTimeout(this.timer);this.startResolve?.();}
   if(data.type==='samples')this.chunks.push(data);
   if(data.type==='stopped'){
    try{const result=this.discard?null:assemblePcm(this.chunks,this.startFrame,this.frames,context.sampleRate);this.finish(result);}catch(e){this.fail(e);}
   }
  };
 }
 start(){
  if(this.finished)return Promise.reject(Error('녹음을 취소했어요.'));
  this.state='recording';
  const ready=new Promise((resolve,reject)=>{this.startResolve=resolve;this.startReject=reject;});
  this.timer=setTimeout(()=>this.fail(Error('마이크 입력이 시작되지 않았어요. 다시 시도해 주세요.')),5000);
  this.node.port.postMessage({type:'start',frame:Math.ceil(this.context.currentTime*this.context.sampleRate)});
  return ready;
 }
 align(elapsed,duration){
  this.startFrame=Math.max(this.firstFrame,Math.round((this.context.currentTime-Math.max(0,elapsed))*this.context.sampleRate));
  this.frames=Math.round(duration*this.context.sampleRate);
 }
 stop(){
  if(this.finished)return;
  if(this.discard||this.context.state==='closed')return this.finish(null);
  if(this.state!=='recording')return;
  this.state='stopping';clearTimeout(this.timer);
  this.timer=setTimeout(()=>this.fail(Error('녹음을 마무리하지 못했어요. 다시 시도해 주세요.')),3000);
  this.node.port.postMessage({type:'stop'});
 }
 finish(result,error){
  if(this.finished)return;this.finished=true;this.state='inactive';clearTimeout(this.timer);
  this.startReject?.(error||Error('녹음을 취소했어요.'));
  this.source.disconnect();this.node.disconnect();this.node.port.close();this.chunks=[];
  if(error)this.reject(error);else this.resolve(result);
 }
 fail(error){this.finish(null,error);}
 destroy(){this.discard=true;this.finish(null);}
}
// Shared order: prepare, full countdown, capture, actual video, sample alignment.
export async function startLineCapture({capture,player,line,cancelled,onTick,onStarted}){
 await player.play(line.start,line.end,()=>capture.stop(),async()=>{
  await recordingCountdown({cancelled,onTick});
  if(cancelled())throw Error('녹음을 취소했어요.');
  await capture.start();
 });
 if(cancelled())throw Error('녹음을 취소했어요.');
 const elapsed=player.video?player.video.currentTime-line.start:(performance.now()-player.playbackStartAt)/1000;
 capture.align(elapsed,line.end-line.start);onStarted();
}
