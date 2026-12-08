import {DEMO,encodePack,decodePack,validateClip} from './core.js';
import {FileWire,roomCode,validCode,encodeBundle,decodeBundle} from './party-wire.js';
import {peerOptions} from './party-config.js';
const prefix='dpm-v1-';
const fail=()=>Error('연결하지 못했어요. 방 코드와 인터넷 연결을 확인해 주세요. 일부 통신망은 별도 중계 서버가 필요해요.');
export class Party{
 constructor({name,onChange=()=>{},onStart=()=>{},onResult=()=>{},onError=()=>{}}){this.name=name.trim().slice(0,20);if(!this.name)throw Error('이름을 입력해 주세요.');Object.assign(this,{onChange,onStart,onResult,onError});this.links=new Map();this.members=[];this.phase='lobby';this.assignment={};this.takes=Object.create(null);this.version=0;this.round=null;this.status='연결 준비 중…';this.closed=false;}
 change(){if(!this.closed)this.onChange(this);}
 error(e){if(this.closed)return;this.status=e.message;this.onError(e);this.change();}
 async open(code){
  this.host=!code;this.code=code?code.trim().toUpperCase():roomCode();if(!validCode(this.code))throw Error('방 코드 8자리를 확인해 주세요.');
  if(!globalThis.Peer)throw Error('연결 프로그램을 불러오지 못했어요. 새로고침해 주세요.');
  this.peer=new Peer(this.host?prefix+this.code:undefined,peerOptions);
  this.peer.on('error',()=>this.error(fail()));this.peer.on('disconnected',()=>{if(!this.closed){this.status='연결 안내 서비스 재접속 중…';this.change();this.peer.reconnect();}});
  this.peer.on('connection',c=>{if(!this.host||this.phase!=='lobby'||this.links.size>=7){c.on('open',()=>{c.send({t:'reject',reason:'방이 가득 찼거나 이미 게임을 시작했어요.'});setTimeout(()=>c.close(),200);});return;}this.attach(c);});
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(fail()),20000);this.peer.on('open',id=>{clearTimeout(timer);this.id=id;resolve();});this.peer.on('error',()=>{clearTimeout(timer);reject(fail());});});
  if(this.closed)return;
  if(this.host){this.members=[{id:this.id,name:this.name,ready:0,done:false,online:true}];this.status='방 코드를 친구에게 알려주세요.';this.change();}
  else{const c=this.peer.connect(prefix+this.code,{reliable:true,serialization:'binary'});this.attach(c);this.status='방장에게 연결 중…';this.change();this.joinTimer=setTimeout(()=>{if(!this.members.length){this.error(fail());c.close();}},25000);}
 }
 attach(conn){
  const id=conn.peer;const wire=new FileWire(conn,{message:m=>this.message(id,m),file:(b,m)=>this.file(id,b,m),allow:m=>this.host?m?.kind==='takes'&&this.phase==='recording'&&m.round===this.round&&this.members.some(p=>p.id===id):id===prefix+this.code&&['clip','result'].includes(m?.kind),progress:(label,p)=>{this.status=`${label} · ${Math.round(p*100)}%`;this.change();},error:e=>this.error(e)});this.links.set(id,wire);
  conn.on('open',()=>{if(!this.host)wire.send({t:'hello',name:this.name});});
  conn.on('close',()=>{this.links.delete(id);if(this.closed)return;const p=this.members.find(p=>p.id===id);if(p){p.online=false;if(this.phase==='lobby')this.members=this.members.filter(p=>p.id!==id);}if(this.host){this.status='참가자 연결이 끊겼어요.';this.broadcast();}else this.status='방장 연결이 끊겼어요. 현재 방을 계속할 수 없어요. 새 방에서는 다시 녹음해야 해요.';this.change();});
 }
 send(id,m){this.links.get(id)?.send(m);}
 snapshot(){return {t:'state',members:this.members,assignment:this.assignment,phase:this.phase,version:this.version,title:this.clip?.title||'',round:this.round};}
 broadcast(){for(const [id,w]of this.links)if(this.members.some(p=>p.id===id&&p.online))try{w.send(this.snapshot());}catch{}this.change();}
 async message(id,m){
  if(this.host){
   if(m.t==='hello'){
    if(this.phase!=='lobby'||this.members.length>=8||this.members.some(p=>p.id===id))return;
    const name=String(m.name||'').trim().slice(0,20);if(!name||this.members.some(p=>p.name===name)){this.send(id,{t:'reject',reason:'다른 참가자와 겹치지 않는 이름을 사용해 주세요.'});return;}
    this.members.push({id,name,online:true,ready:0,done:false});this.broadcast();if(this.clip)this.shareClip(id).catch(e=>this.error(e));
   }else if(m.t==='ready'&&m.version===this.version){const p=this.members.find(p=>p.id===id);if(p){p.ready=m.version;this.broadcast();}}
  }else if(id===prefix+this.code){
   if(m.t==='reject')throw Error(m.reason||'참가할 수 없어요.');
   if(m.t==='state'){clearTimeout(this.joinTimer);this.members=m.members;this.assignment=m.assignment;this.phase=m.phase;this.version=m.version;this.round=m.round;this.title=m.title;this.status='방에 연결됐어요.';this.change();}
   if(m.t==='demo'){this.clip=structuredClone(DEMO);this.clipVersion=m.version;this.send(id,{t:'ready',version:m.version});this.change();}
   if(m.t==='start'){if(!this.clip||this.clipVersion!==m.version)throw Error('영상 수신이 완료되지 않았어요.');this.phase='recording';this.round=m.round;this.assignment=m.assignment;this.onStart(this);}
  }
 }
 async choose(clip){if(!this.host||this.phase!=='lobby')return;validateClip(clip);if(this.sharing)throw Error('영상 전송이 끝난 후 선택해 주세요.');this.sharing=true;try{this.pack=clip.demo?null:await encodePack(clip);if(this.pack?.size>512*1024*1024)throw Error('멀티 영상 팩은 512MB 이하로 준비해 주세요.');this.clip=clip;this.version++;this.clipVersion=this.version;this.assignment={};for(const p of this.members)p.ready=p.id===this.id?this.version:0;this.broadcast();for(const p of this.members)if(p.id!==this.id&&p.online)await this.shareClip(p.id);}finally{this.sharing=false;this.change();}}
 async shareClip(id){if(this.clip.demo)this.send(id,{t:'demo',version:this.version});else await this.links.get(id).file(this.pack,{kind:'clip',version:this.version});}
 assign(role,id){if(this.host&&this.phase==='lobby'&&this.clip.roles.some(r=>r.id===role)&&(id===''||this.members.some(p=>p.id===id&&p.online))){if(id)this.assignment[role]=id;else delete this.assignment[role];this.broadcast();}}
 canStart(){return !!this.id&&this.members.some(p=>p.id===this.id)&&!!this.clip&&!this.sharing&&this.members.every(p=>p.online&&p.ready===this.version)&&this.clip.roles.filter(r=>this.clip.lines.some(l=>l.role===r.id)).every(r=>this.members.some(p=>p.id===this.assignment[r.id]&&p.online));}
 start(){if(!this.host||!this.canStart())throw Error('모두 영상을 받은 뒤 모든 배역을 배정해 주세요.');this.round=crypto.randomUUID();this.phase='recording';this.takes=Object.create(null);for(const p of this.members)p.done=!this.clip.lines.some(l=>this.assignment[l.role]===p.id);this.broadcast();for(const p of this.members)if(p.id!==this.id)this.send(p.id,{t:'start',version:this.version,round:this.round,assignment:this.assignment});this.onStart(this);}
 async accept(id,entries){const expected=this.clip.lines.filter(l=>this.assignment[l.role]===id);if(expected.length!==Object.keys(entries).length||expected.some(l=>!entries[l.id]||entries[l.id].duration>l.end-l.start+30))throw Error('배정된 대사의 녹음만 보낼 수 있어요.');Object.assign(this.takes,entries);const p=this.members.find(p=>p.id===id);if(p)p.done=true;this.broadcast();}
 async submit(entries){if(this.phase!=='recording')throw Error('녹음 중인 방이 아니에요.');if(this.host)await this.accept(this.id,entries);else{const blob=await encodeBundle(Object.entries(entries).map(([id,t])=>({id,...t})));const w=this.links.get(prefix+this.code);if(!w)throw fail();await w.file(blob,{kind:'takes',round:this.round});}this.status='녹음을 방장에게 보냈어요.';this.change();}
 async file(id,blob,meta){if(this.host){if(meta.kind!=='takes'||meta.round!==this.round||this.phase!=='recording')throw Error('지난 게임의 파일이에요.');await this.accept(id,await decodeBundle(blob));}else if(id===prefix+this.code){if(meta.kind==='clip'){this.clip=await decodePack(blob);this.clipVersion=meta.version;this.send(id,{t:'ready',version:meta.version});this.change();}else if(meta.kind==='result'){if(meta.round!==this.round)throw Error('다른 게임의 완성본이에요.');this.takes=await decodeBundle(blob);if(this.clip.lines.some(l=>!this.takes[l.id]))throw Error('완성본 녹음이 부족해요.');this.phase='result';this.onResult(this);}}}
 async reveal(){if(!this.host||this.phase!=='recording'||!this.clip.lines.every(l=>this.takes[l.id]))throw Error('아직 모든 녹음이 도착하지 않았어요.');this.phase='result';this.broadcast();const blob=await encodeBundle(Object.entries(this.takes).map(([id,t])=>({id,...t})));for(const p of this.members)if(p.id!==this.id&&p.online)try{await this.links.get(p.id).file(blob,{kind:'result',round:this.round});}catch(e){this.error(e);}this.onResult(this);}
 close(){this.closed=true;clearTimeout(this.joinTimer);for(const w of this.links.values()){w.close();w.conn.close();}this.links.clear();this.peer?.destroy();}
}
