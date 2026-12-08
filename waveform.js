const cache=new WeakMap();
export function peakEnvelope(channels,sampleRate,perSecond=80){
 const length=channels[0]?.length||0,stride=Math.max(1,Math.ceil(sampleRate/perSecond)),peaks=new Float32Array(Math.ceil(length/stride));
 for(const data of channels)for(let i=0;i<length;i++)peaks[Math.floor(i/stride)]=Math.max(peaks[Math.floor(i/stride)],Math.abs(data[i]));
 return {peaks,duration:length/sampleRate,step:stride/sampleRate};
}
export async function readPeaks(blob){
 if(cache.has(blob))return cache.get(blob);
 const promise=(async()=>{const context=new AudioContext({sampleRate:16000});try{const b=await context.decodeAudioData(await blob.arrayBuffer());const stride=Math.max(1,Math.ceil(b.sampleRate/80)),peaks=new Float32Array(Math.ceil(b.length/stride));for(let channel=0;channel<b.numberOfChannels;channel++){const data=b.getChannelData(channel);for(let at=0;at<data.length;at+=262144){const end=Math.min(data.length,at+262144);for(let i=at;i<end;i++)peaks[Math.floor(i/stride)]=Math.max(peaks[Math.floor(i/stride)],Math.abs(data[i]));await new Promise(resolve=>setTimeout(resolve,0));}}return{peaks,duration:b.duration,step:stride/b.sampleRate};}finally{await context.close();}})();
 cache.set(blob,promise);promise.catch(()=>cache.delete(blob));return promise;
}
export class Waveform{
 constructor(root,{title='원본 파형',duration=1,onSeek=null,color='#59cbd8',lines=[]}={}){
  this.root=root;this.duration=duration;this.start=0;this.end=duration;this.time=0;this.color=color;this.layers=[];this.dirty=true;this.base=document.createElement('canvas');this.lines=lines;this.destroyed=false;this.generation=0;this.onSeek=onSeek;
  root.innerHTML='<div class="wave-title"><span></span><small class="wave-status"></small></div><canvas class="wave-canvas"></canvas><div class="wave-scale"><span></span><span></span></div>';
  root.querySelector('.wave-title span').textContent=title;this.status=root.querySelector('.wave-status');this.canvas=root.querySelector('canvas');this.ctx=this.canvas.getContext('2d');
  if(onSeek){this.canvas.tabIndex=0;this.canvas.setAttribute('role','slider');this.canvas.setAttribute('aria-label',title+' 재생 위치');this.canvas.onpointerdown=e=>{const rect=this.canvas.getBoundingClientRect();onSeek(this.start+Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))*(this.end-this.start));};this.canvas.onkeydown=e=>{let target;if(e.key==='ArrowRight')target=this.time+.1;if(e.key==='ArrowLeft')target=this.time-.1;if(e.key==='Home')target=this.start;if(e.key==='End')target=this.end;if(target!==undefined){e.preventDefault();onSeek(Math.max(this.start,Math.min(this.end,target)));}};}else{this.canvas.setAttribute('role','img');this.canvas.setAttribute('aria-label',title);}
  this.observer=new ResizeObserver(()=>this.draw());this.observer.observe(root);this.draw();
 }
 async load(sources){const generation=++this.generation;this.layers=[];this.dirty=true;this.status.textContent=sources.length?'파형 분석 중…':'음성 없음';this.draw();
  const results=await Promise.allSettled(sources.map(async source=>({...await readPeaks(source.blob),offset:source.offset||0})));
  if(this.destroyed||generation!==this.generation)return;this.dirty=true;this.layers=results.filter(x=>x.status==='fulfilled').map(x=>x.value);this.status.textContent=results.some(x=>x.status==='rejected')?'파형을 읽지 못했어요 · 재생은 가능':sources.length?'':'';this.draw();
 }
 setLines(lines){this.lines=lines;this.dirty=true;this.draw();}
 range(start,end){this.dirty=true;this.start=start;this.end=Math.max(start+.01,end);this.draw();}
 position(time){this.time=time;this.draw();}
 live(context,stream,start,end){this.stopLive();++this.generation;const analyser=context.createAnalyser();analyser.fftSize=1024;const source=context.createMediaStreamSource(stream);source.connect(analyser);const samples=new Float32Array(analyser.fftSize),layer={peaks:new Float32Array(Math.ceil((end-start)*80)+1),step:1/80,duration:end-start,offset:start};this.layers=[layer];this.range(start,end);this.status.textContent='실시간 녹음';
  const tick=()=>{if(this.destroyed)return;analyser.getFloatTimeDomainData(samples);let peak=0;for(const s of samples)peak=Math.max(peak,Math.abs(s));const at=Math.floor((this.time-start)*80);if(at>=0&&at<layer.peaks.length)layer.peaks[at]=Math.max(layer.peaks[at],peak);this.dirty=true;this.draw();this.liveFrame=requestAnimationFrame(tick);};
  this.liveSource=source;this.liveAnalyser=analyser;tick();return()=>this.stopLive();
 }
 stopLive(){cancelAnimationFrame(this.liveFrame);this.liveSource?.disconnect();this.liveAnalyser?.disconnect();this.liveSource=null;this.liveAnalyser=null;}
 draw(){if(this.destroyed)return;const width=Math.max(1,this.root.clientWidth),height=70,ratio=Math.min(2,globalThis.devicePixelRatio||1),c=this.canvas,g=this.ctx;if(c.width!==Math.round(width*ratio)||c.height!==height*ratio){c.width=Math.round(width*ratio);c.height=height*ratio;this.dirty=true;}g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,width,height);if(this.dirty){g.fillStyle='#090e24';g.fillRect(0,0,width,height);const span=this.end-this.start;
  for(const line of this.lines){if(line.end<=this.start||line.start>=this.end)continue;g.fillStyle='#e6bf6b13';g.fillRect((line.start-this.start)/span*width,0,(line.end-line.start)/span*width,height);}
  g.strokeStyle='#34385e';g.lineWidth=1;g.beginPath();g.moveTo(0,height/2);g.lineTo(width,height/2);g.stroke();g.fillStyle=this.color;
  for(let x=0;x<width;x+=2){const a=this.start+x/width*span,b=this.start+(x+2)/width*span;let peak=0;for(const l of this.layers){const first=Math.max(0,Math.floor((a-l.offset)/l.step)),last=Math.min(l.peaks.length,Math.ceil((b-l.offset)/l.step));for(let i=first;i<last;i++)peak=Math.max(peak,l.peaks[i]);}const h=Math.min(1,Math.sqrt(peak))*58;if(h>.2)g.fillRect(x,(height-h)/2,1.5,Math.max(1,h));}
  this.base.width=c.width;this.base.height=c.height;this.base.getContext('2d').drawImage(c,0,0);this.dirty=false;}else g.drawImage(this.base,0,0,width,height);const span=this.end-this.start;
  if(this.time>=this.start&&this.time<=this.end){g.fillStyle='#f2d27d';g.fillRect(Math.max(0,Math.min(width-2,(this.time-this.start)/span*width)),0,2,height);}
  const format=t=>`${Math.floor(t/60)}:${(t%60).toFixed(1).padStart(4,'0')}`;const scale=this.root.querySelector('.wave-scale');scale.children[0].textContent=format(this.start);scale.children[1].textContent=format(this.end);if(this.onSeek){c.setAttribute('aria-valuemin',String(this.start));c.setAttribute('aria-valuemax',String(this.end));c.setAttribute('aria-valuenow',String(Math.max(this.start,Math.min(this.end,this.time))));c.setAttribute('aria-valuetext',format(this.time));}
 }
 destroy(){this.destroyed=true;++this.generation;this.stopLive();this.observer.disconnect();}
}
