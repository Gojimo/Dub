// Fail closed: a generic/default route is not evidence of a built-in microphone.
export const PHONE_MIC_HELP='폰 내장 마이크를 확인하지 못해 녹음을 시작하지 않았어요. 이 브라우저가 내장 마이크를 별도 장치로 제공해야 사용할 수 있습니다. 이어폰 마이크로 대신 녹음하지 않습니다.';
export function isBuiltInMic(device){
 const label=String(device?.label||'');return device?.kind==='audioinput'&&!!device.deviceId&&!['default','communications'].includes(device.deviceId)&&!/(bluetooth|headset|headphone|usb|wireless|airpods|buds|이어폰|헤드셋|블루투스|외장|default|기본)/i.test(label)&&/(built[\s-]*in.*(mic|audio input)|internal.*mic|내장.*마이크|휴대폰.*마이크|phone microphone)/i.test(label);
}
export async function openPhoneMicrophone({mediaDevices=globalThis.navigator?.mediaDevices,cancelled=()=>false,onLost=()=>{},mode='headphones'}={}){
 if(mode==='speaker')return openSpeakerMicrophone({mediaDevices,cancelled,onLost});
 if(!mediaDevices?.getUserMedia||!mediaDevices?.enumerateDevices||!mediaDevices.getSupportedConstraints?.().deviceId)throw Error(PHONE_MIC_HELP);
 let stream,closed=false,timer,track;const stop=s=>s?.getTracks().forEach(t=>t.stop());
 const changed=()=>{if(!closed){release();onLost('마이크 연결이 바뀌어 녹음을 취소했어요. 폰 마이크를 다시 확인해 주세요.');}};
 function release(){if(closed)return;closed=true;clearInterval(timer);mediaDevices.removeEventListener?.('devicechange',changed);track?.removeEventListener?.('ended',changed);track?.removeEventListener?.('mute',changed);stop(stream);}
 try{
  let devices=await mediaDevices.enumerateDevices();
  if(!devices.some(d=>d.kind==='audioinput'&&d.label)){
   // Permission probe only: never connect this default stream to a recorder.
   const probe=await mediaDevices.getUserMedia({audio:true,video:false});try{devices=await mediaDevices.enumerateDevices();}finally{stop(probe);}
  }
  if(cancelled())throw Error('녹음을 취소했어요.');
  const device=devices.find(isBuiltInMic);if(!device)throw Error(PHONE_MIC_HELP);
  stream=await mediaDevices.getUserMedia({audio:{deviceId:{exact:device.deviceId},echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
  track=stream.getAudioTracks()[0];
  const matches=()=>track?.readyState==='live'&&track.getSettings?.().deviceId===device.deviceId&&isBuiltInMic({kind:'audioinput',deviceId:device.deviceId,label:track.label});
  if(cancelled()||!matches())throw Error(cancelled()?'녹음을 취소했어요.':PHONE_MIC_HELP);
  const current=await mediaDevices.enumerateDevices();if(!current.some(d=>d.deviceId===device.deviceId&&isBuiltInMic(d)))throw Error(PHONE_MIC_HELP);
  mediaDevices.addEventListener?.('devicechange',changed);track.addEventListener?.('ended',changed);track.addEventListener?.('mute',changed);
  timer=setInterval(()=>{if(!matches())changed();},400);
  return {stream,label:device.label,settings:rememberSettings(track),release};
 }catch(error){release();if(['OverconstrainedError','NotFoundError'].includes(error.name))throw Error(PHONE_MIC_HELP);throw error;}
}

// This selection is session-only: the user declares whether accessories are disconnected.
let audioMode='speaker';
export const getAudioMode=()=>audioMode;
export function setAudioMode(mode){audioMode=mode==='headphones'?'headphones':'speaker';}
export function audioModeHint(){return audioMode==='speaker'?'유선 이어폰과 블루투스 오디오 연결을 해제하고 사용하세요. 목소리 보정을 끈 상태라 원본 소리도 녹음될 수 있어요. 스피커 볼륨을 낮춰주세요.':'이어폰으로 듣고 폰 마이크로 녹음해요. 내장 마이크를 구분할 수 없는 브라우저에서는 이 모드를 사용할 수 없어요.';}
export function audioModeMarkup(){return `<div class="audio-mode"><label for="audioMode">오디오 사용 방식</label><select id="audioMode"><option value="speaker" ${audioMode==='speaker'?'selected':''}>이어폰 미사용 · 폰 마이크·스피커</option><option value="headphones" ${audioMode==='headphones'?'selected':''}>이어폰 사용 · 폰 마이크만</option></select><p class="hint" id="audioModeHint"></p><button class="smallbtn mt" id="micTestButton" type="button">마이크만 테스트</button><p class="hint mic-settings" data-mic-settings>${lastMicSummary||'음질 점검 v2 · 에코·잡음 제거·자동 게인 끄기 요청'}</p></div>`;}
export function bindAudioMode(root,onChange=()=>{}){const select=root.querySelector('#audioMode'),hint=root.querySelector('#audioModeHint');if(!select)return;hint.textContent=audioModeHint();root.querySelector('#micTestButton').onclick=async()=>{onChange(audioMode);root.querySelectorAll('audio,video').forEach(el=>el.pause());try{const {openMicrophoneTest}=await import('./mic-test.js');if(!root.isConnected)return;closeMicrophoneTest();closeTest=openMicrophoneTest({mode:audioMode,onSettings:settings=>{const info=root.querySelector('[data-mic-settings]');if(info)info.textContent='음질 점검 v2 · '+microphoneSettingsText(settings);}});}catch{hint.textContent='마이크 테스트를 열지 못했어요. 새로고침 후 다시 시도해 주세요.';}};select.onchange=()=>{audioMode=select.value==='headphones'?'headphones':'speaker';hint.textContent=audioModeHint();onChange(audioMode);};}
const externalMic=label=>/(bluetooth|headset|headphone|usb|wireless|airpods|buds|이어폰|헤드셋|블루투스|외장)/i.test(label||'');
const SPEAKER_HELP='이어폰이나 외장 마이크가 입력으로 잡혀 있어요. 유선 이어폰과 블루투스 오디오 연결을 해제한 뒤 다시 녹음해 주세요.';
async function openSpeakerMicrophone({mediaDevices,cancelled,onLost}){
 if(!mediaDevices?.getUserMedia)throw Error('마이크를 지원하는 Chrome에서 열어주세요.');
 let stream,track,timer,closed=false,initialId;
 const changed=()=>{if(!closed){release();onLost('오디오 연결이 바뀌어 녹음을 취소했어요. 이어폰 연결을 해제한 뒤 다시 녹음해 주세요.');}};
 function release(){if(closed)return;closed=true;clearInterval(timer);mediaDevices.removeEventListener?.('devicechange',changed);track?.removeEventListener?.('ended',changed);track?.removeEventListener?.('mute',changed);stream?.getTracks().forEach(t=>t.stop());}
 try{
  if(cancelled())throw Error('녹음을 취소했어요.');
  stream=await mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});track=stream.getAudioTracks()[0];
  if(cancelled())throw Error('녹음을 취소했어요.');
  if(!track||track.readyState!=='live')throw Error('마이크를 사용할 수 없어요. 연결과 권한을 확인해 주세요.');
  if(externalMic(track.label))throw Error(SPEAKER_HELP);
  initialId=track.getSettings?.().deviceId;
  // An external track can be exposed as 'default'; check its matching device label too.
  if(mediaDevices.enumerateDevices){try{const devices=await mediaDevices.enumerateDevices();if(devices.some(d=>d.kind==='audioinput'&&d.deviceId===initialId&&externalMic(d.label)))throw Error(SPEAKER_HELP);}catch(e){if(e.message===SPEAKER_HELP)throw e;}}
  if(cancelled())throw Error('녹음을 취소했어요.');
  mediaDevices.addEventListener?.('devicechange',changed);track.addEventListener?.('ended',changed);track.addEventListener?.('mute',changed);
  timer=setInterval(()=>{if(track.readyState!=='live'||externalMic(track.label)||(initialId&&track.getSettings?.().deviceId!==initialId))changed();},400);
  return {stream,label:track.label||'기본 마이크',settings:rememberSettings(track),release};
 }catch(e){release();throw e;}
}

let lastMicSummary='',closeTest=null;
export function microphoneSettingsText(settings={}){
 const status=k=>settings[k]===false?'꺼짐':settings[k]===true?'켜짐':'확인 불가';
 return [`에코 제거 ${status('echoCancellation')}`,`잡음 제거 ${status('noiseSuppression')}`,`자동 게인 ${status('autoGainControl')}`,Number.isFinite(settings.sampleRate)?`${settings.sampleRate} Hz`:null,Number.isFinite(settings.channelCount)?`${settings.channelCount}채널`:null].filter(Boolean).join(' · ');
}
function rememberSettings(track){const settings=track.getSettings?.()||{};lastMicSummary='실제 입력 · '+microphoneSettingsText(settings);return settings;}
export function closeMicrophoneTest(){closeTest?.();closeTest=null;}
