import {pcmToWav} from './audio.js';
const clamp=(v,min,max,fallback)=>Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):fallback;
export function soundSettings(value={}){
 const s=value&&typeof value==='object'?value:{};
 return {normalize:s.normalize!==false,volume:clamp(s.volume,0,200,100),distance:clamp(s.distance,0,100,0),room:['none','room','hall','cave'].includes(s.room)?s.room:'none',reverb:clamp(s.reverb,0,100,30),decay:clamp(s.decay,.2,4,1.2),echo:clamp(s.echo,0,100,0),delay:clamp(s.delay,.08,.8,.25),repeats:Math.round(clamp(s.repeats,1,5,3)),robot:clamp(s.robot,0,100,0),robotHz:clamp(s.robotHz,20,100,45),filter:['none','phone','radio'].includes(s.filter)?s.filter:'none',filterMix:clamp(s.filterMix,0,100,100)};
}
export function soundTail(value){const s=soundSettings(value);return (s.echo>0?s.delay*s.repeats:0)+(s.room!=='none'&&s.reverb>0?s.decay:0);}
export function soundSummary(value){const s=soundSettings(value),parts=[];if(s.volume!==100)parts.push(`음량 ${s.volume}%`);if(s.distance)parts.push(`거리 ${s.distance}%`);if(s.room!=='none'&&s.reverb)parts.push({room:'작은 방',hall:'큰 홀',cave:'동굴'}[s.room]);if(s.echo)parts.push('에코');if(s.robot)parts.push('기계음');if(s.filter!=='none')parts.push(s.filter==='phone'?'전화':'무전기');return parts.join(' · ')||'기본 목소리';}
// A bounded, gated level correction. Intentional line gain is applied afterwards.
export function recordingGain(channels,rate){
 let sum=0,count=0,peak=0;const frame=Math.max(1,Math.round(rate*.05));
 for(const data of channels){for(let at=0;at<data.length;at+=frame){let power=0,n=Math.min(frame,data.length-at);for(let i=at;i<at+n;i++){power+=data[i]*data[i];peak=Math.max(peak,Math.abs(data[i]));}if(Math.sqrt(power/n)>.008){sum+=power;count+=n;}}}
 if(!count||!peak)return 1;return Math.min(4,.16/Math.sqrt(sum/count),.9/peak);
}
export function makeImpulse(context,seconds,room){
 const b=context.createBuffer(1,Math.max(1,Math.ceil(seconds*context.sampleRate)),context.sampleRate),a=b.getChannelData(0);let seed=1729;
 const predelay=Math.round(context.sampleRate*({room:.012,hall:.032,cave:.055}[room]||.012));let last=0;
 for(let i=predelay;i<a.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const noise=seed/2147483648-1;last=last*.45+noise*.55;a[i]=last*Math.exp(-7*(i-predelay)/Math.max(1,a.length-predelay));}return b;
}
export async function processTake(blob,line,decodeContext){
 const s=soundSettings(line.sound),buffer=await decodeContext.decodeAudioData(await blob.arrayBuffer());
 const dryDuration=Math.min(buffer.duration,line.end-line.start);if(!(dryDuration>0))throw Error('녹음 길이를 확인해 주세요.');
 const tail=soundTail(s),rate=32000,context=new OfflineAudioContext(1,Math.ceil((dryDuration+tail+.02)*rate),rate);
 const source=context.createBufferSource();source.buffer=buffer;
 const input=context.createGain();input.gain.value=s.normalize?recordingGain(Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)),buffer.sampleRate):1;source.connect(input);let node=input;
 const gain=(value)=>{const g=context.createGain();g.gain.value=value;return g;};
 if(s.distance){const low=context.createBiquadFilter();low.type='lowpass';low.frequency.value=16000*Math.pow(.08,s.distance/100);const far=gain(Math.pow(10,-18*s.distance/100/20));node.connect(low);low.connect(far);node=far;}
 if(s.filter!=='none'&&s.filterMix){const mix=s.filterMix/100,out=gain(1),dry=gain(1-mix),wet=gain(mix),high=context.createBiquadFilter(),low=context.createBiquadFilter();high.type='highpass';high.frequency.value=s.filter==='phone'?300:500;low.type='lowpass';low.frequency.value=s.filter==='phone'?3400:2400;node.connect(dry);dry.connect(out);node.connect(high);high.connect(low);
  if(s.filter==='radio'){const shape=context.createWaveShaper();shape.curve=Float32Array.from({length:1024},(_,i)=>Math.tanh((i/1023*2-1)*2));low.connect(shape);shape.connect(wet);}else low.connect(wet);wet.connect(out);node=out;}
 if(s.robot){const mix=s.robot/100,out=gain(1),dry=gain(1-mix),wet=gain(0),osc=context.createOscillator(),mod=gain(mix);osc.frequency.value=s.robotHz;osc.connect(mod);mod.connect(wet.gain);node.connect(dry);dry.connect(out);node.connect(wet);wet.connect(out);osc.start();osc.stop(dryDuration+tail+.02);node=out;}
 if(s.echo){const out=gain(1);node.connect(out);for(let i=1;i<=s.repeats;i++){const delay=context.createDelay(5),tap=gain(Math.pow(.55,i)*s.echo/100);delay.delayTime.value=s.delay*i;node.connect(delay);delay.connect(tap);tap.connect(out);}node=out;}
 if(s.room!=='none'&&s.reverb){const out=gain(1),convolver=context.createConvolver(),wet=gain(s.reverb/100);convolver.buffer=makeImpulse(context,s.decay,s.room);node.connect(out);node.connect(convolver);convolver.connect(wet);wet.connect(out);node=out;}
 const volume=gain(s.volume/100);node.connect(volume);volume.connect(context.destination);source.start(0,0,dryDuration);
 const rendered=await context.startRendering(),data=rendered.getChannelData(0);let peak=0;for(const v of data)peak=Math.max(peak,Math.abs(v));if(peak>.98)for(let i=0;i<data.length;i++)data[i]*=.98/peak;
 return {blob:pcmToWav([data],rate),duration:rendered.duration};
}
