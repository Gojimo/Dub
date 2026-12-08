export const MAX_FILE=512*1024*1024,CHUNK=16*1024;
export function roomCode(){const a=crypto.getRandomValues(new Uint8Array(8));return Array.from(a,n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('');}
export function validCode(code){return /^[A-HJ-NP-Z2-9]{8}$/.test(code);}
export async function encodeBundle(entries){
 const header=new TextEncoder().encode(JSON.stringify(entries.map(e=>({id:e.id,duration:e.duration,type:e.blob.type,size:e.blob.size}))));
 const n=new Uint8Array(4);new DataView(n.buffer).setUint32(0,header.length,true);return new Blob([n,header,...entries.map(e=>e.blob)]);
}
export async function decodeBundle(blob){
 if(blob.size<6||blob.size>MAX_FILE)throw Error('녹음 묶음 크기가 올바르지 않아요.');
 const n=new DataView(await blob.slice(0,4).arrayBuffer()).getUint32(0,true);if(n>65536||n+4>blob.size)throw Error('녹음 정보가 손상됐어요.');
 const meta=JSON.parse(await blob.slice(4,4+n).text());if(!Array.isArray(meta)||meta.length>200)throw Error('녹음 개수가 올바르지 않아요.');
 const out=Object.create(null);let at=4+n;
 for(const e of meta){if(typeof e.id!=='string'||Object.hasOwn(out,e.id)||!Number.isFinite(e.duration)||e.duration<=0||!Number.isSafeInteger(e.size)||e.size<44||at+e.size>blob.size)throw Error('녹음 묶음이 불완전해요.');out[e.id]={blob:blob.slice(at,at+e.size,'audio/wav'),duration:e.duration};at+=e.size;}
 if(at!==blob.size)throw Error('녹음 묶음 크기가 맞지 않아요.');return out;
}
// One acknowledged chunk in flight: bounded queues on both phones.
export class FileWire{
 constructor(conn,{message,file,progress=()=>{},error=()=>{},allow=()=>true}){this.conn=conn;this.onMessage=message;this.onFile=file;this.progress=progress;this.error=error;this.allow=allow;this.pending=new Map();this.queue=Promise.resolve();this.closed=false;conn.on('data',m=>this.receive(m));conn.on('close',()=>this.close());conn.on('error',()=>this.close());}
 send(m){if(this.closed||!this.conn.open)throw Error('연결이 끊겼어요.');this.conn.send(m);}
 ack(id,n){this.send({t:'ack',id,n});}
 async receive(m){try{
  if(!m||typeof m!=='object')return;
  if(m.t==='ack'){const p=this.pending.get(m.id+':'+m.n);if(p){this.pending.delete(m.id+':'+m.n);clearTimeout(p.timer);p.resolve();}return;}
  if(m.t==='file-start'){
   if(this.incoming||typeof m.id!=='string'||!Number.isSafeInteger(m.size)||m.size<=0||m.size>MAX_FILE||!this.allow(m.meta))throw Error('받을 수 없는 파일이에요.');
   this.incoming={id:m.id,size:m.size,meta:m.meta,parts:[],bytes:0,n:0};this.arm();this.ack(m.id,-1);return;
  }
  if(m.t==='file-chunk'){
   const f=this.incoming;if(!f||m.id!==f.id||m.n!==f.n||!(m.bytes instanceof ArrayBuffer)||m.bytes.byteLength>CHUNK||!m.bytes.byteLength||f.bytes+m.bytes.byteLength>f.size)throw Error('파일 전송 순서가 맞지 않아요.');
   f.parts.push(m.bytes);f.bytes+=m.bytes.byteLength;f.n++;this.arm();this.progress('받는 중',f.bytes/f.size);this.ack(m.id,m.n);return;
  }
  if(m.t==='file-end'){
   const f=this.incoming;if(!f||f.id!==m.id||f.bytes!==f.size)throw Error('파일 전송이 끝나지 않았어요.');clearTimeout(this.timer);this.incoming=null;
   await this.onFile(new Blob(f.parts),f.meta);this.ack(m.id,-2);return;
  }
  await this.onMessage(m);
 }catch(e){this.error(e);this.conn.close();this.close();}}
 arm(){clearTimeout(this.timer);this.timer=setTimeout(()=>{this.error(Error('파일 전송 시간이 초과됐어요.'));this.conn.close();this.close();},45000);}
 request(m,n){return new Promise((resolve,reject)=>{const key=m.id+':'+n;const timer=setTimeout(()=>{this.pending.delete(key);reject(Error('파일 전송 응답이 없어요. 연결을 확인해 주세요.'));},45000);this.pending.set(key,{resolve,reject,timer});try{this.send(m);}catch(e){clearTimeout(timer);this.pending.delete(key);reject(e);}});}
 file(blob,meta){const run=async()=>{if(!blob.size||blob.size>MAX_FILE)throw Error('멀티 전송 파일은 512MB 이하로 준비해 주세요.');const id=crypto.randomUUID();await this.request({t:'file-start',id,size:blob.size,meta},-1);let n=0;for(let at=0;at<blob.size;at+=CHUNK){await this.request({t:'file-chunk',id,n,bytes:await blob.slice(at,at+CHUNK).arrayBuffer()},n++);this.progress('보내는 중',Math.min(1,(at+CHUNK)/blob.size));}await this.request({t:'file-end',id},-2);};const job=this.queue.then(run);this.queue=job.catch(()=>{});return job;}
 close(){if(this.closed)return;this.closed=true;clearTimeout(this.timer);this.incoming=null;for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(Error('파일 전송 중 연결이 끊겼어요.'));}this.pending.clear();}
}
