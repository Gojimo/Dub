// Warm the microphone without retaining countdown input. Output stays silent.
class PcmCaptureProcessor extends AudioWorkletProcessor {
 constructor(){
  super();this.active=false;this.finished=false;this.used=0;this.buffer=new Float32Array(2048);
  this.port.onmessage=({data})=>{
   if(data.type==='start'&&!this.finished){this.active=true;this.minimum=data.frame;}
   if(data.type==='stop'){this.active=false;this.flush();this.finished=true;this.port.postMessage({type:'stopped'});}
  };
 }
 flush(){if(!this.used)return;const samples=this.buffer.slice(0,this.used);this.port.postMessage({type:'samples',frame:this.first,samples},[samples.buffer]);this.used=0;}
 process(inputs){
  if(this.finished)return false;
  const input=inputs[0]?.[0];
  if(this.active&&input){
   const from=Math.max(0,this.minimum-currentFrame);
   if(from<input.length&&!this.started){this.started=true;this.port.postMessage({type:'started',frame:currentFrame+from});}
   for(let i=from;i<input.length;i++){
    if(this.used&&this.first+this.used!==currentFrame+i)this.flush();
    if(!this.used)this.first=currentFrame+i;
    this.buffer[this.used++]=input[i];if(this.used===this.buffer.length)this.flush();
   }
  }
  return true;
 }
}
registerProcessor('dpm-pcm-capture',PcmCaptureProcessor);
