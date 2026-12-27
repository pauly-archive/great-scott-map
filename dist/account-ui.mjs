import { getCloud, subscribeCloud, renderGoogleButton, connect, syncNow, disconnect, resolveConflict, importGuest, withdraw, STATUS_LABELS as labels } from './account.mjs';
// 장소 기록 저장 실패처럼 계정 영역 밖에서 생긴 문제를 안내 칸에 보여 줍니다. 빈 문자열이면 지웁니다.
let report = () => {};
export function showPersonalError(message) { report(message); }
export function mountAccount() {
  const panel=document.getElementById('personalAccount'), status=document.getElementById('personalStatus');
  const google=document.getElementById('personalGoogle'), actions=document.getElementById('personalActions'), note=document.getElementById('personalNote');
  let busy=false, rendered=false, error='';
  const btn=(title,run,disabled=false)=>{const b=document.createElement('button');b.type='button';b.textContent=title;b.disabled=disabled||busy;b.onclick=()=>void run();return b};
  const run=async fn=>{if(busy)return;busy=true;error='';render();try{await fn()}catch(e){error=e instanceof Error?e.message:'처리하지 못했습니다.'}finally{busy=false;render()}};
  function render(){
    const state=getCloud(), login=!state.enabled||state.status==='reconnect';
    status.textContent=labels[state.status];
    const info=!state.enabled?'로그인하지 않아도 이 브라우저에 내 장소를 저장할 수 있습니다.':state.status==='reconnect'?state.email+' / 로그인이 끝났습니다. 아래 Google 버튼으로 다시 연결합니다. 이 브라우저에서 최대 30일간 로그인을 유지합니다. 로그아웃하면 연결된 앱에서 함께 로그아웃합니다.':state.email+' / '+(state.lastSyncedAt?new Date(state.lastSyncedAt).toLocaleString('ko-KR'):'아직 동기화하지 않았습니다.');
    note.textContent=error||state.error||info;
    google.hidden=!login;
    if(panel.open&&login&&!rendered){rendered=true;void renderGoogleButton(google,t=>void connect(t)).catch(e=>{error=e.message;note.textContent=error;rendered=false})}
    if(!login){google.replaceChildren();rendered=false}
    actions.replaceChildren();
    if(!state.enabled)return;
    actions.append(btn('지금 동기화',()=>run(()=>syncNow()),login||state.status==='syncing'),btn('로그아웃',disconnect));
    if(state.status==='conflict')actions.append(btn('이 기기 기록 사용',()=>run(()=>resolveConflict('local'))),btn('서버 기록 사용',()=>run(()=>resolveConflict('server'))));
    actions.append(btn('기존 기록 복사',()=>run(()=>importGuest()),state.status!=='synced'));
    const del=document.createElement('details'),sum=document.createElement('summary');sum.textContent='서버 기록 삭제';del.append(sum);
    const p=document.createElement('p');p.textContent='이 지도 계정의 개인 기록만 삭제합니다. 다른 앱과 공개 장소 데이터, 기존 비로그인 기록은 변경하지 않습니다.';del.append(p,btn('삭제 및 로그아웃',()=>run(()=>withdraw({clearLocal:true})),login));actions.append(del);
  }
  report=message=>{if(!message){if(error){error='';render()}return}error=message;panel.open=true;render()};
  panel.addEventListener('toggle',render);
  subscribeCloud(render);render();
}
