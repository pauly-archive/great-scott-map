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
const {owner,selectOwner,placeId,togglePlace,records,readPersonal}=await import('../dist/record-scope.mjs');
const {connect,disconnect,syncNow,reloadAccount,importGuest,getCloud,withdraw}=await import('../dist/account.mjs');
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
