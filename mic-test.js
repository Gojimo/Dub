import {openPhoneMicrophone,microphoneSettingsText} from './microphone.js';
import {recordingCountdown,normalizeRecording} from './audio.js';

// A deliberately separate route: no video, effects, analyser or volume changes.
// Keep the browser's original encoded blob so WAV conversion can be compared.
export function openMicrophoneTest({mode,onSettings=()=>{}}){
 const dialog=document.createElement('dialog');dialog.className='mic-test-dialog';
 dialog.innerHTML=`<h2>마이크만 테스트</h2><p class="sub">영상 소리 없이 5초 동안 말해보세요. 같은 녹음을 두 가지로 들어보며 어디서 소리가 달라지는지 확인합니다.</p><p class="hint" data-settings>실제 마이크 설정은 녹음을 시작하면 표시됩니다.</p><p class="record-info" role="status" data-status>2 → 1 후 녹음을 시작해요.</p><div class="actions"><button class="btn record-btn" data-start>5초 녹음 시작</button><button class="btn secondary" data-close>닫기</button></div><section class="mt" data-results hidden><label>① 원본 녹음 · 파일 변환 전</label><audio controls preload="metadata" data-raw></audio><label class="mt">② WAV 저장본 · 게임과 같은 변환</label><audio controls preload="metadata" data-wav></audio><p class="hint">둘 다 뭉개지면 마이크 입력·브라우저 녹음 단계를, ②만 뭉개지면 저장 변환 단계를 확인해야 합니다. 둘 다 깨끗하면 영상 소리가 나오는 상황과 비교해 주세요.</p></section>`;
 document.body.append(dialog);dialog.showModal();
 const $=s=>dialog.querySelector(s),start=$('[data-start]'),status=$('[data-status]'),rawAudio=$('[data-raw]'),wavAudio=$('[data-wav]');
 let dead=false,busy=false,operation=0,mic,recorder,timer,context,urls=[];
 const live=token=>!dead&&operation===token;
 function release(){clearTimeout(timer);if(recorder?.state==='recording')recorder.stop();recorder=null;mic?.release();mic=null;const c=context;context=null;if(c&&c.state!=='closed')c.close().catch(()=>{});}
 function clearResults(){for(const audio of [rawAudio,wavAudio]){audio.pause();audio.removeAttribute('src');audio.load();}urls.forEach(u=>URL.revokeObjectURL(u));urls=[];$('[data-results]').hidden=true;}
 function cancel(message='녹음을 취소했어요.'){operation++;release();busy=false;start.textContent='5초 녹음 시작';status.textContent=message;}
 function dispose(){if(dead)return;dead=true;operation++;release();clearResults();document.removeEventListener('visibilitychange',hidden);dialog.close();dialog.remove();}
 async function run(){
  if(busy){cancel();return;}const token=++operation;busy=true;clearResults();start.textContent='취소';status.textContent='마이크 준비 중…';
  try{
   if(!globalThis.MediaRecorder)throw Error('마이크 녹음을 지원하는 Chrome에서 열어주세요.');
   const opened=await openPhoneMicrophone({mode,cancelled:()=>!live(token),onLost:message=>cancel(message)});
   if(!live(token)){opened.release();return;}mic=opened;onSettings(mic.settings);$('[data-settings]').textContent='실제 입력 · '+microphoneSettingsText(mic.settings);
   await recordingCountdown({cancelled:()=>!live(token),onTick:n=>{if(live(token)&&n!==null)status.textContent=`${n}초 후 시작`;}});
   if(!live(token))return;
   const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(m=>MediaRecorder.isTypeSupported(m));
   const capture=new MediaRecorder(mic.stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:128000});recorder=capture;const chunks=[];
   const done=new Promise((resolve,reject)=>{capture.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};capture.onstop=()=>resolve(new Blob(chunks,{type:capture.mimeType||mime}));capture.onerror=()=>reject(Error('테스트 녹음을 저장하지 못했어요.'));capture.onstart=()=>{status.textContent='녹음 중 · 5초 동안 말해주세요.';timer=setTimeout(()=>{if(capture.state==='recording')capture.stop();},5000);};});
   capture.start(250);const raw=await done;if(!live(token))return;release();
   if(raw.size<64)throw Error('녹음 데이터가 없어요.');
   const rawUrl=URL.createObjectURL(raw);urls.push(rawUrl);rawAudio.src=rawUrl;$('[data-results]').hidden=false;status.textContent='WAV 저장본을 준비하고 있어요…';
   context=new AudioContext();const wav=await normalizeRecording(raw,context);if(!live(token))return;
   const wavUrl=URL.createObjectURL(wav.blob);urls.push(wavUrl);wavAudio.src=wavUrl;status.textContent='두 녹음을 차례로 들어보세요. 효과와 음량 보정은 적용하지 않았어요.';
  }catch(e){if(live(token))status.textContent=e.name==='NotAllowedError'?'마이크 권한을 허용해 주세요.':e.message||'테스트를 완료하지 못했어요.';}
  finally{if(live(token)){release();busy=false;start.textContent='다시 테스트';}}
 }
 const hidden=()=>{if(document.hidden){if(busy)cancel('화면을 벗어나 테스트를 취소했어요.');rawAudio.pause();wavAudio.pause();}};
 rawAudio.onplay=()=>wavAudio.pause();wavAudio.onplay=()=>rawAudio.pause();
 start.onclick=run;$('[data-close]').onclick=dispose;dialog.addEventListener('cancel',e=>{e.preventDefault();dispose();});document.addEventListener('visibilitychange',hidden);
 return dispose;
}
