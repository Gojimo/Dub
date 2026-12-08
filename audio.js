// Store a finite-duration PCM WAV so native audio controls can seek immediately.
export function pcmToWav(channels,sampleRate){
 if(!channels.length||!channels[0].length||!Number.isFinite(sampleRate)||sampleRate<=0)throw Error('녹음된 음성 데이터가 없어요. 다시 녹음해 주세요.');
 const frames=channels[0].length,count=channels.length;if(channels.some(c=>c.length!==frames))throw Error('음성 데이터가 불완전합니다.');
 const bytes=new ArrayBuffer(44+frames*count*2),v=new DataView(bytes);const text=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
 text(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);text(8,'WAVE');text(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,count,true);v.setUint32(24,sampleRate,true);v.setUint32(28,sampleRate*count*2,true);v.setUint16(32,count*2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,frames*count*2,true);
 let o=44;for(let i=0;i<frames;i++)for(let c=0;c<count;c++){const n=Math.max(-1,Math.min(1,channels[c][i]));v.setInt16(o,n<0?n*32768:n*32767,true);o+=2;}return new Blob([bytes],{type:'audio/wav'});
}
export async function normalizeRecording(blob,context,{trimStart=0,duration=Infinity}={}){
 if(!blob||blob.size<64)throw Error('녹음된 데이터가 없어요. 마이크 연결을 확인해 주세요.');
 let buffer;try{buffer=await context.decodeAudioData(await blob.arrayBuffer());}catch{throw Error('녹음 파일을 읽지 못했어요. 마이크를 확인하고 다시 녹음해 주세요.');}
 if(!Number.isFinite(buffer.duration)||buffer.duration<.04)throw Error('녹음이 너무 짧거나 비어 있어요. 다시 녹음해 주세요.');
 const start=Math.max(0,Math.floor(trimStart*buffer.sampleRate)),end=Math.min(buffer.length??buffer.getChannelData(0).length,start+Math.ceil(duration*buffer.sampleRate));if(end-start<buffer.sampleRate*.04)throw Error('영상과 녹음의 시작을 맞추지 못했어요. 다시 녹음해 주세요.');const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i).subarray(start,end));return{blob:pcmToWav(channels,buffer.sampleRate),duration:(end-start)/buffer.sampleRate};
}
export function seekMedia(media,time){
 if(Math.abs(media.currentTime-time)<.002&&!media.seeking)return Promise.resolve();
 return new Promise((resolve,reject)=>{const done=(err)=>{clearTimeout(timer);media.removeEventListener('seeked',ok);media.removeEventListener('error',bad);err?reject(err):resolve();};const ok=()=>done(),bad=()=>done(Error('영상 위치를 이동하지 못했어요.'));const timer=setTimeout(()=>done(Error('영상 탐색이 지연됐어요. 다시 시도해 주세요.')),10000);media.addEventListener('seeked',ok,{once:true});media.addEventListener('error',bad,{once:true});media.currentTime=time;if(!media.seeking&&Math.abs(media.currentTime-time)<.002)done();});
}
// Prepare the microphone during these two seconds; callers start saving only after this resolves.
export async function recordingCountdown({cancelled=()=>false,onTick=()=>{}}={}){
 const check=()=>{if(cancelled())throw Error('녹음을 취소했어요.');};
 try{for(const n of [2,1]){check();onTick(n);const until=performance.now()+1000;while(performance.now()<until){check();await new Promise(resolve=>setTimeout(resolve,Math.min(50,until-performance.now())));}check();}}
 finally{onTick(null);}
}
export function readyMedia(media){
 if(media.readyState>=2)return Promise.resolve();
 return new Promise((resolve,reject)=>{const done=e=>{clearTimeout(timer);media.removeEventListener('loadeddata',ok);media.removeEventListener('canplay',ok);media.removeEventListener('error',bad);e?reject(e):resolve();},ok=()=>{if(media.readyState>=2)done();},bad=()=>done(Error('미디어를 준비하지 못했어요.'));const timer=setTimeout(()=>done(Error('미디어 준비가 지연됐어요. 다시 눌러 주세요.')),10000);media.addEventListener('loadeddata',ok);media.addEventListener('canplay',ok);media.addEventListener('error',bad);});
}
