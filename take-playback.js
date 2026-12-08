// Translate the rendering clock to the sample currently reaching the output.
// A wall-clock timer (or currentTime alone) can lead audible playback by a buffer.
export function outputContextTime(context,now=performance.now()){
 const current=context.currentTime;
 try{
  const stamp=context.getOutputTimestamp?.();
  if(stamp&&Number.isFinite(stamp.contextTime)&&Number.isFinite(stamp.performanceTime)&&stamp.performanceTime>0&&stamp.contextTime>=0&&now>=stamp.performanceTime&&now-stamp.performanceTime<250){
   return Math.min(current,stamp.contextTime+(context.state==='running'?(now-stamp.performanceTime)/1000:0));
  }
 }catch{}
 const positive=v=>Number.isFinite(v)?Math.max(0,v):0;
 return Math.max(0,current-positive(context.baseLatency)-positive(context.outputLatency));
}
// Decode once before the picture starts. Schedule all lines on one audio clock,
// rather than calling HTMLAudioElement.play() after a line boundary has passed.
export class TakePlayback {
 constructor(output){
  this.output=output;this.ownsContext=!output;this.context=output?.context||new AudioContext({latencyHint:'interactive'});
  this.destination=output?.destination||this.context.destination;this.gainNode=this.context.createGain();this.gainNode.connect(this.destination);this.cache=new Map();this.entries=[];this.sources=[];this.generation=0;this.epoch=null;this.destroyed=false;
 }
 setVolume(value,immediate=false){
  const v=Number.isFinite(value)?Math.max(0,Math.min(1,value)):1,gain=this.gainNode.gain;
  gain.cancelScheduledValues(this.context.currentTime);
  if(immediate)gain.setValueAtTime(v,this.context.currentTime);else gain.setTargetAtTime(v,this.context.currentTime,.015);
 }
 async prepare(tracks,start,end){
  this.stop();const generation=this.generation;await this.context.resume();
  if(this.destroyed||generation!==this.generation)return;
  const entries=await Promise.all(tracks.filter(t=>t.line.start<end&&t.line.start+t.duration>start).map(async track=>{
   let buffer=this.cache.get(track.blob);if(!buffer){buffer=track.blob.arrayBuffer().then(bytes=>this.context.decodeAudioData(bytes));this.cache.set(track.blob,buffer);buffer.catch(()=>this.cache.delete(track.blob));}
   return {track,buffer:await buffer};
  }));
  if(!this.destroyed&&generation===this.generation)this.entries=entries;
 }
 clearSources(){for(const source of this.sources){try{source.stop();}catch{}source.disconnect();}this.sources=[];this.epoch=null;}
 start(time,end){
  this.clearSources();if(this.destroyed)return;
  const now=this.context.currentTime+(this.ownsContext ? .02 : 0);this.epoch=now-time;this.startTime=time;this.end=end;
  for(const {track,buffer} of this.entries){
   const begin=Math.max(time,track.line.start),finish=Math.min(end,track.line.start+track.duration,track.line.start+buffer.duration);
   if(finish<=begin)continue;
   const source=this.context.createBufferSource();source.buffer=buffer;source.connect(this.gainNode);
   source.start(now+Math.max(0,track.line.start-time),Math.max(0,time-track.line.start),finish-begin);this.sources.push(source);
  }
 }
 position(){if(this.epoch===null)return null;const clock=this.ownsContext?outputContextTime(this.context):this.context.currentTime;return Math.max(this.startTime,Math.min(this.end,clock-this.epoch));}
 async waitForOutput(valid=()=>true){
  const generation=this.generation,until=performance.now()+5000;
  while(valid()&&!this.destroyed&&generation===this.generation){
   if(this.epoch!==null&&outputContextTime(this.context)>=this.epoch+this.startTime)return true;
   if(performance.now()>until)throw Error('소리 재생 준비가 지연됐어요. 다시 재생해 주세요.');
   await new Promise(resolve=>requestAnimationFrame(resolve));
  }
  return false;
 }
 sync(time,end){if(this.destroyed)return;if(this.epoch===null||Math.abs((this.context.currentTime-this.epoch)-time)>.06||end!==this.end)this.start(time,end);}
 stop(){this.generation++;this.clearSources();}
 destroy(){if(this.destroyed)return;this.destroyed=true;this.stop();this.entries=[];this.cache.clear();this.gainNode.disconnect();if(this.ownsContext&&this.context.state!=='closed')this.context.close().catch(()=>{});}
}
