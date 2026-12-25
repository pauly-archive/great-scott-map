import assert from 'node:assert/strict';
import { beforeEach,test } from 'node:test';
class Storage {
  data = new Map();
  getItem(k){return this.data.get(k)??null}
  setItem(k,v){this.data.set(k,String(v))}
  removeItem(k){this.data.delete(k)}
  clear(){this.data.clear()}
}
Object.defineProperty(globalThis,'localStorage',{value:new Storage(),configurable:true});
Object.defineProperty(globalThis,'sessionStorage',{value:new Storage(),configurable:true});
globalThis.window=new EventTarget();
const {owner,selectOwner,placeId,togglePlace,records,readPersonal,statusLog,setMemo,validPersonal}=await import('../dist/record-scope.mjs');
const {storageUsage,minutesLeft}=await import('../dist/pauly-common.mjs');
const {connect,disconnect,syncNow,reloadAccount,importGuest,getCloud,withdraw,startAutoSync,exportBackup,readBackup,applyImport,conflictBackupFile,resolveConflict,loginExpiry}=await import('../dist/account.mjs');
const jwt=id=>'x.'+Buffer.from(JSON.stringify({sub:id,name:id,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.x';
const a=placeId('합성 장소 1','합성 주소 1'),b=placeId('합성 장소 2','합성 주소 2');
function fake(){
 const db=new Map(),calls=[];
 const f=async(u,i={})=>{const h=new Headers(i.headers),id=JSON.parse(Buffer.from(h.get('Authorization').split(' ')[1].split('.')[1],'base64url').toString()).sub,m=i.method??'GET';
 calls.push({id,m,u:String(u)});
 if(String(u).endsWith('/me'))return Response.json({data:{userId:id}});
 const r=db.get(id);
 if(m==='GET')return r?Response.json({data:r}):new Response(null,{status:404});
 if(m==='DELETE'){db.delete(id);return new Response(null,{status:204})}
 if(r?h.get('If-Match')!=='"'+r.version+'"':h.get('If-None-Match')!=='*')return new Response(null,{status:409});
 const v={version:(r?.version??0)+1,value:JSON.parse(i.body)};db.set(id,v);return Response.json({data:{version:v.version}})};
 return {db,calls,f}
}
beforeEach(()=>{disconnect();localStorage.clear();sessionStorage.clear();reloadAccount()});
test('장소 참조는 안정적이고 공개 이름과 주소 원문을 동기화하지 않습니다',()=>{
 assert.equal(a,placeId('합성 장소 1','합성 주소 1'));assert.notEqual(a,b);
 togglePlace(a,'favorite');togglePlace(a,'visited');const personal=records().personal;
 assert.equal(personal[a].favorite,true);assert.equal(personal[a].visited,true);assert.match(personal[a].visitedAt,/^\d{4}-\d{2}-\d{2}$/);assert.equal(JSON.stringify(personal).includes('합성'),false);
 togglePlace(a,'favorite');togglePlace(a,'visited');assert.deepEqual(readPersonal(),{});
});
test('게스트와 계정을 분리하고 선택할 때만 복사합니다',async()=>{
 const s=fake();togglePlace(a,'favorite');await connect(jwt('a'),s.f);assert.deepEqual(records(),{});assert.equal(s.db.size,0);
 const prev=globalThis.fetch;globalThis.fetch=s.f;try{await importGuest()}finally{globalThis.fetch=prev}
 assert.equal(records(null).personal[a].favorite,true);assert.equal(s.db.get('a').value.data.personal[a].favorite,true);
 await connect(jwt('b'),s.f);assert.deepEqual(records(),{});togglePlace(b,'visited');await syncNow(s.f);disconnect();assert.equal(records().personal[a].favorite,true);
 await connect(jwt('a'),s.f);assert.equal(readPersonal()[a].favorite,true);assert.equal(readPersonal()[b],undefined);
});
test('다른 탭에서 전환하면 앞 계정의 토큰으로 새 기록을 저장하지 않습니다',async()=>{
 const s=fake();await connect(jwt('a'),s.f);togglePlace(a,'favorite');await syncNow(s.f);const n=s.calls.length;
 selectOwner('b');togglePlace(b,'visited');await syncNow(s.f);reloadAccount();await syncNow(s.f);
 assert.equal(s.calls.length,n);assert.equal(s.db.get('a').value.data.personal[b],undefined);
});
test('충돌과 네트워크 오류일 때 개인 기록을 덮어쓰지 않습니다',async()=>{
 const s=fake();await connect(jwt('a'),s.f);togglePlace(a,'favorite');await syncNow(s.f);togglePlace(b,'visited');
 s.db.set('a',{version:9,value:{data:{personal:{[a]:{favorite:false,visited:true}}}}});await syncNow(s.f);assert.equal(getCloud().status,'conflict');assert.equal(readPersonal()[b].visited,true);
 await syncNow(async()=>{throw Error('offline')});assert.equal(readPersonal()[b].visited,true);
});
test('삭제는 지도 프로젝트 기록만 요청합니다',async()=>{
 const s=fake();await connect(jwt('a'),s.f);togglePlace(a,'favorite');await syncNow(s.f);await withdraw({clearLocal:true},s.f);
 assert.equal(owner(),null);assert.match(s.calls.at(-1).u,/projects\/great-scott-map\/records\/data$/);
});
test('새 탭에서도 계정 선택을 유지하고 토큰이 없으면 서버에 쓰지 않습니다',async()=>{
 const s=fake();await connect(jwt('a'),s.f);togglePlace(a,'favorite');await syncNow(s.f);const n=s.calls.length;
 sessionStorage.clear();reloadAccount();
 assert.equal(owner(),'a');assert.equal(readPersonal()[a].favorite,true);
 togglePlace(b,'visited');await syncNow(s.f);assert.equal(s.calls.length,n);assert.equal(readPersonal('a')[b].visited,true);
});
test('다른 탭이 먼저 첫 기록을 만들면 덮어쓰지 않고 충돌로 멈춥니다',async()=>{
 const s=fake();await connect(jwt('a'),s.f);
 const other={version:1,value:{data:{personal:{[b]:{favorite:true,visited:false}}}}};s.db.set('a',other);
 togglePlace(a,'favorite');await syncNow(s.f);
 assert.equal(getCloud().status,'conflict');assert.deepEqual(s.db.get('a'),other);assert.equal(readPersonal()[a].favorite,true);
});
test('로그아웃 뒤 기록은 게스트에만 저장하고 계정 기록과 서버는 그대로 둡니다',async()=>{
 const s=fake();await connect(jwt('a'),s.f);togglePlace(a,'favorite');await syncNow(s.f);const n=s.calls.length,saved=JSON.stringify(s.db.get('a'));
 disconnect();assert.equal(owner(),null);togglePlace(b,'visited');await syncNow(s.f);
 assert.equal(records(null).personal[b].visited,true);assert.equal(readPersonal('a')[b],undefined);assert.equal(s.calls.length,n);assert.equal(JSON.stringify(s.db.get('a')),saved);
});
test('토큰이 없거나 끝나면 포커스와 화면 복귀로 Google 로그인을 부르지 않습니다',async()=>{
 const gsi=[],id={};for(const k of ['initialize','prompt','renderButton','disableAutoSelect','cancel'])id[k]=()=>gsi.push(k);
 window.google={accounts:{id}};
 const doc=new EventTarget();let cookies=0;doc.visibilityState='visible';Object.defineProperty(doc,'cookie',{get:()=>'',set:()=>{cookies++}});
 globalThis.document=doc;
 try{
  const s=fake();await connect(jwt('a'),s.f);togglePlace(a,'favorite');await syncNow(s.f);
  sessionStorage.clear();reloadAccount();
  const prev=globalThis.fetch;let fetched=0;globalThis.fetch=async(...x)=>{fetched++;return s.f(...x)};
  const stop=startAutoSync(0);
  try{
   for(let i=0;i<3;i++){doc.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));window.dispatchEvent(new Event('pageshow'))}
   togglePlace(b,'visited');await new Promise(r=>setTimeout(r,20));
  }finally{stop();globalThis.fetch=prev}
  assert.equal(getCloud().status,'reconnect');assert.equal(fetched,0);assert.equal(owner(),'a');assert.equal(readPersonal()[b].visited,true);
  const old='x.'+Buffer.from(JSON.stringify({sub:'a',exp:Math.floor(Date.now()/1000)-60})).toString('base64url')+'.x';
  await connect(old,s.f);assert.equal(getCloud().status,'reconnect');assert.equal(sessionStorage.getItem('great-scott-map:id-token'),null);
  disconnect();
  assert.deepEqual(gsi,[]);assert.equal(cookies,0);
 }finally{delete window.google;delete globalThis.document}
});
test('자동 다시 로그인 코드와 쿠키 쓰기가 없습니다',async()=>{
 const {readdir,readFile}=await import('node:fs/promises');const dir=new URL('../dist/',import.meta.url);
 for(const f of (await readdir(dir)).filter(f=>/\.m?js$/.test(f))){
  assert.doesNotMatch(await readFile(new URL(f,dir),'utf8'),/auto_select|\.prompt\(|resumeSession|document\.cookie|disableAutoSelect/,f);
 }
});
test('백업 파일은 공통 형식으로 왕복하고 다른 앱과 다른 버전과 깨진 파일을 거절합니다',()=>{
 togglePlace(a,'favorite');togglePlace(b,'visited');
 const file=exportBackup(new Date('2026-12-25T03:00:00Z'));
 assert.equal(file.name,'great-scott-map-backup-2026-12-25.json');
 const raw=JSON.parse(file.text);
 assert.deepEqual([raw.format,raw.version,raw.app,raw.kind,raw.exportedAt],['pauly-archive-backup',1,'great-scott-map','export','2026-12-25T03:00:00.000Z']);
 assert.deepEqual(raw.data,records());
 const back=readBackup(file.text);
 assert.ok(back.ok&&!back.legacy&&back.count===2&&back.dropped===0);assert.deepEqual(back.personal,records().personal);
 assert.match(readBackup(JSON.stringify({...raw,app:'art-lab'})).error,/다른 앱/);
 assert.match(readBackup(JSON.stringify({...raw,version:2})).error,/버전/);
 assert.match(readBackup('{').error,/JSON/);
 assert.equal(readBackup(JSON.stringify({app:'art-lab',data:{personal:{}}})).ok,false);
 assert.match(readBackup(JSON.stringify({...raw,data:{}})).error,/없습니다/);
});
test('예전 형식을 읽고 모양이 틀린 항목과 원형 키를 버립니다',()=>{
 const old=JSON.stringify({app:'great-scott-map',exportedAt:'2026-12-01T00:00:00.000Z',data:{personal:{[a]:{favorite:true,visited:false}}}});
 const r=readBackup(old);assert.ok(r.ok&&r.legacy&&r.count===1&&r.personal[a].favorite===true);
 const text='{"format":"pauly-archive-backup","version":1,"app":"great-scott-map","kind":"export","exportedAt":"2026-12-25T00:00:00.000Z","data":{"__proto__":{"polluted":1},"other":1,"personal":{"__proto__":{"favorite":true,"visited":false},"'+a+'":{"favorite":true,"visited":true,"visitedAt":"2026-12-01"},"'+b+'":{"favorite":"yes","visited":false},"bad-id":{"favorite":true,"visited":false}}}}';
 const p=readBackup(text);
 assert.ok(p.ok);assert.deepEqual(Object.keys(p.personal),[a]);assert.equal(p.dropped,4);
 assert.equal(({}).polluted,undefined);assert.equal(Object.getPrototypeOf(p.personal),Object.prototype);
});
test('가져오기는 지금 기록을 충돌 사본으로 남기고 같은 장소만 파일 내용으로 바꿉니다',()=>{
 const c=placeId('합성 장소 3','합성 주소 3');
 togglePlace(a,'favorite');togglePlace(c,'favorite');const before=records();
 const r=applyImport({[a]:{favorite:false,visited:true,visitedAt:'2026-12-02'},[b]:{favorite:true,visited:false}});
 assert.deepEqual(r,{total:3,preserved:true});
 assert.deepEqual(readPersonal()[a],{favorite:false,visited:true,visitedAt:'2026-12-02'});assert.equal(readPersonal()[b].favorite,true);assert.equal(readPersonal()[c].favorite,true);
 const copy=conflictBackupFile();assert.match(copy.name,/^great-scott-map-conflict-backup-\d{4}-\d{2}-\d{2}\.json$/);
 const saved=JSON.parse(copy.text);assert.equal(saved.format,'pauly-archive-backup');assert.equal(saved.kind,'conflict-backup');assert.deepEqual(saved.data,before);
 localStorage.removeItem('great-scott-map:personal');
 assert.deepEqual(applyImport({[b]:{favorite:true,visited:false}}),{total:1,preserved:false});assert.deepEqual(JSON.parse(conflictBackupFile().text).data,before);
});
test('예전 형식으로 남은 충돌 사본도 공통 형식으로 내려받습니다',()=>{
 assert.equal(conflictBackupFile(),null);
 localStorage.setItem('great-scott-map:conflict-backup',JSON.stringify({app:'great-scott-map',exportedAt:'2026-12-20T10:00:00.000Z',data:{personal:{[a]:{favorite:true,visited:false}}}},null,2));
 const f=conflictBackupFile();assert.equal(f.name,'great-scott-map-conflict-backup-2026-12-20.json');
 const j=JSON.parse(f.text);assert.deepEqual([j.format,j.version,j.kind,j.exportedAt],['pauly-archive-backup',1,'conflict-backup','2026-12-20T10:00:00.000Z']);
 assert.equal(j.data.personal[a].favorite,true);assert.equal(readBackup(f.text).ok,true);
});
test('충돌을 고를 때 남기는 사본도 공통 형식입니다',async()=>{
 const s=fake();await connect(jwt('a'),s.f);togglePlace(a,'favorite');await syncNow(s.f);togglePlace(b,'visited');
 s.db.set('a',{version:9,value:{data:{personal:{[a]:{favorite:false,visited:true}}}}});await syncNow(s.f);assert.equal(getCloud().status,'conflict');
 const prev=globalThis.fetch;globalThis.fetch=s.f;try{await resolveConflict('local')}finally{globalThis.fetch=prev}
 const saved=JSON.parse(conflictBackupFile().text);assert.equal(saved.kind,'conflict-backup');assert.deepEqual(saved.data,{personal:{[a]:{favorite:false,visited:true}}});
 assert.equal(s.db.get('a').value.data.personal[b].visited,true);
});
test('로그인 중에 가져오면 평소 자동 동기화가 서버에 올립니다',async()=>{
 const doc=new EventTarget();doc.visibilityState='visible';globalThis.document=doc;
 try{
  const s=fake();await connect(jwt('a'),s.f);togglePlace(a,'favorite');await syncNow(s.f);
  const prev=globalThis.fetch;globalThis.fetch=s.f;const stop=startAutoSync(0);
  try{
   applyImport({[b]:{favorite:true,visited:false}});
   for(let i=0;i<50&&!s.db.get('a').value.data.personal[b];i++)await new Promise(r=>setTimeout(r,10));
  }finally{stop();globalThis.fetch=prev}
  const server=s.db.get('a').value.data.personal;assert.equal(server[a].favorite,true);assert.equal(server[b].favorite,true);
  assert.equal(JSON.parse(localStorage.getItem('great-scott-map:account:a:conflict-backup')).kind,'conflict-backup');
 }finally{delete globalThis.document}
});
test('동기화 오류와 충돌과 로그인 거절과 저장 공간 부족을 최근 문제에 남기고 동기화하지 않습니다',async()=>{
 statusLog.clear();
 const s=fake();await connect(jwt('a'),s.f);togglePlace(a,'favorite');await syncNow(s.f);
 await syncNow(async()=>{throw Error('offline')});assert.equal(statusLog.list()[0].kind,'sync');
 togglePlace(b,'visited');s.db.set('a',{version:9,value:{data:{personal:{[a]:{favorite:false,visited:true}}}}});await syncNow(s.f);
 assert.equal(statusLog.list()[0].kind,'conflict');
 await syncNow(async()=>new Response(null,{status:401}));assert.equal(statusLog.list()[0].kind,'auth');assert.equal(getCloud().status,'reconnect');
 const before=localStorage.getItem('great-scott-map:account:a:personal');
 localStorage.setItem=()=>{throw new DOMException('full','QuotaExceededError')};
 try{assert.throws(()=>togglePlace(b,'favorite'),/저장 공간이 부족/)}finally{delete localStorage.setItem}
 assert.equal(statusLog.list()[0].kind,'storage');assert.equal(localStorage.getItem('great-scott-map:account:a:personal'),before);
 assert.deepEqual(statusLog.list().map(e=>e.kind),['storage','auth','conflict','sync']);
 assert.ok(localStorage.getItem('great-scott-map:status-log'));
 assert.deepEqual(Object.keys(records()),['personal']);assert.equal(JSON.parse(exportBackup().text).data['status-log'],undefined);
 assert.equal(JSON.stringify([...s.db.values()]).includes('status-log'),false);
 statusLog.clear();assert.equal(statusLog.list().length,0);assert.equal(localStorage.getItem('great-scott-map:status-log'),null);
});
test('쓰던 중 로그인이 끝나면 남은 시간이 없어지고 최근 문제에 남깁니다',async()=>{
 statusLog.clear();const s=fake();await connect(jwt('a'),s.f);
 assert.equal(minutesLeft(loginExpiry()),60);
 sessionStorage.clear();assert.equal(loginExpiry(),null);assert.equal(getCloud().status,'reconnect');
 assert.equal(statusLog.list()[0].kind,'auth');assert.equal(statusLog.list().length,1);
 assert.equal(loginExpiry(),null);assert.equal(statusLog.list().length,1);
});
test('브라우저 저장 공간 사용량은 이 앱의 모든 키를 이 앱 줄에 셉니다',()=>{
 const m=new Map(Object.entries({'great-scott-map:personal':'{}','great-scott-map:account:a:personal':'{}','great-scott-map:status-log':'[]','great-scott-theme':'dark','art-lab:theme':'light','x':'y'}));
 const rows=storageUsage({get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null});
 const by=Object.fromEntries(rows.map(r=>[r.app,r]));
 assert.equal(by['great-scott-map'].keys,4);assert.equal(by['art-lab'].keys,1);assert.equal(by['기타'].keys,1);
 assert.equal(by['great-scott-map'].bytes,[...m].slice(0,4).reduce((n,[k,v])=>n+(k.length+v.length)*2,0));
});
test('내 메모는 200자 안에서 저장하고 메모만 있는 장소 기록도 남깁니다',()=>{
 setMemo(a,'  창가   자리가\n좋음  ');assert.deepEqual(readPersonal()[a],{favorite:false,visited:false,memo:'창가 자리가 좋음'});
 togglePlace(a,'favorite');togglePlace(a,'favorite');assert.equal(readPersonal()[a].memo,'창가 자리가 좋음');
 setMemo(a,'카페'.normalize('NFD'));assert.equal(readPersonal()[a].memo,'카페');
 assert.throws(()=>setMemo(a,'가'.repeat(201)),/200자/);setMemo(a,'가'.repeat(200));assert.equal(readPersonal()[a].memo.length,200);
 setMemo(a,'   ');assert.equal(readPersonal()[a],undefined);
 assert.equal(validPersonal({[a]:{favorite:true,visited:false,memo:''}}),false);
 assert.equal(validPersonal({[a]:{favorite:true,visited:false,memo:1}}),false);
 assert.equal(validPersonal({[a]:{favorite:true,visited:false,note:'x'}}),false);
 setMemo(b,'메모');const back=readBackup(exportBackup().text);assert.equal(back.personal[b].memo,'메모');
});
