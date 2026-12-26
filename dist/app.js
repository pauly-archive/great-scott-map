import { placeId, readPersonal, togglePlace, setMemo, MEMO_MAX, owner, progressKey, REPLACE } from './record-scope.mjs';
import { searchText, matchText, memoMatch, sortPlaces } from './place-tools.mjs';
import { startAutoSync } from './account.mjs';
import { mountAccount, showPersonalError } from './account-ui.mjs';
import { mountStorage } from './storage-ui.mjs';
'use strict';
const $=id=>document.getElementById(id);
const map=$('map'), tiles=$('tiles'), pins=$('pins');
let base=[], posts=[], all=[], visible=[], selected=null, updateAt=null, checkedAt=null, syncState='pending', syncDetail='', lookupStatus='', loadError=false;
let center={lat:37.5665,lng:126.978}, zoom=11;
const KINDS=['맛집','카페','영화','여행','문화','교육','기타'];
const MAX_LAT=85.05112878;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
function validUrl(url){
 try {const u=new URL(url);return u.protocol==='https:' && ['blog.naver.com','m.blog.naver.com'].includes(u.hostname) && ( /^\/zazenna0113\/\d+\/?$/i.test(u.pathname) || (u.pathname.toLowerCase()==='/postview.naver' && u.searchParams.get('blogId')==='zazenna0113' && /^\d+$/.test(u.searchParams.get('logNo')||'')) );}catch{return false}
}
function normalize(record){
 if(!record || typeof record!=='object')throw Error('장소 데이터 형식이 올바르지 않습니다.');
 const r={};for(const k of ['name','region','address','url']) {r[k]=typeof record[k]==='string'?record[k].trim():'';if(!r[k]||r[k].length>(k==='url'?600:200))throw Error(k+' 정보가 올바르지 않습니다.');}
 if(!validUrl(r.url))throw Error('대상 블로그의 실제 게시글 URL만 등록할 수 있습니다.');
 if(record.lat===''||record.lng===''||record.lat==null||record.lng==null)throw Error('좌표를 입력하세요.');
 r.lat=Number(record.lat);r.lng=Number(record.lng);
 if(!Number.isFinite(r.lat)||!Number.isFinite(r.lng)||Math.abs(r.lat)>MAX_LAT||Math.abs(r.lng)>180)throw Error('위도 또는 경도가 올바르지 않습니다.');
 r.kind=KINDS.includes(record.kind)?record.kind:'맛집';r.category=typeof record.category==='string'?record.category.trim().slice(0,100):'';r.work=typeof record.work==='string'?record.work.trim().slice(0,100):'';
 r.date=typeof record.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(record.date)?record.date:'';
 r.evidence=typeof record.evidence==='string'?record.evidence:'';r.candidate=record.candidate===true;r.coordinate_source=record.coordinate_source;r.address_source=record.address_source;r.id=[r.name,r.address,r.lat,r.lng].join('|');return r;
}
function merge(){const unique=new Map();for(const r of base)unique.set(r.id,r);all=[...unique.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name,'ko'));}
function element(tag,className,content){const node=document.createElement(tag);if(className)node.className=className;if(content!==undefined)node.textContent=content;return node;}
function options(id,items,label){const sel=$(id),prev=sel.value;sel.replaceChildren(new Option(label,''),...items.map(x=>new Option(x,x)));if(items.includes(prev))sel.value=prev;}
function refresh(){
 merge(); const regions=[...new Set(all.map(x=>x.region))].sort((a,b)=>a.localeCompare(b,'ko'));
 options('region',regions,'전체');
 $('total').textContent=all.length;$('regionCount').textContent=regions.length;
 $('dataStatus').textContent=loadError?'데이터 파일을 불러오지 못했습니다.':syncState==='unavailable'?'공개 RSS에 접근하지 못했습니다. 기존 데이터는 유지됩니다.':syncState==='ok'?'최근 게시글 '+posts.length+'개와 좌표 공개 '+all.filter(x=>!x.candidate).length+'개, 외부 자료로 찾은 장소 '+all.filter(x=>x.candidate).length+'개를 확인했습니다.':'공개 RSS를 확인하고 있습니다.';
 if(checkedAt)$('syncStatus').textContent='최근 확인: '+new Date(checkedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+(syncDetail?' / '+syncDetail:'');
 else if(updateAt)$('syncStatus').textContent='최근 갱신: '+updateAt;
 if(lookupStatus==='unavailable')$('syncStatus').textContent+=' / 공개 지도 조회 실패, 일치하는 기존 장소 유지';
 filter();
}
let needles={query:'',memo:''};
function filter(){const raw={query:searchText($('query').value,composing.query),memo:searchText($('memoQuery').value,composing.memoQuery)},r=$('region').value,c=$('category').value,personalFilter=$('personalFilter').value;let personal={};try{personal=readPersonal()}catch{}const pick=(n,m)=>all.filter(x=>{const rec=personal[placeId(x.name,x.address)];return (!personalFilter||rec?.[personalFilter])&&memoMatch(x,rec,m)&&matchText([x.name,x.address,x.region,x.kind,x.category,x.work,posts.find(p=>p.url===x.url)?.title].join(' '),n)&&(!r||x.region===r)&&(!c||x.kind===c)});needles=raw;visible=pick(raw.query,raw.memo);
 // 조합 중인 마지막 글자 때문에 결과가 비면(예: 카페를 치는 도중의 캎) 그 글자를 빼고 다시 찾습니다.
 if(!visible.length&&(composing.query||composing.memoQuery)){const less=(s,on)=>on?s.slice(0,-1).trimEnd():s;needles={query:less(raw.query,composing.query),memo:less(raw.memo,composing.memoQuery)};visible=pick(needles.query,needles.memo);}visible=sortPlaces(visible,$('sortPlaces').value,{personalOf:x=>personal[placeId(x.name,x.address)],ratingOf:x=>posts.find(p=>p.url===x.url)?.facts?.rating??-1});
 if(!visible.some(x=>x.id===selected))selected=null;document.querySelectorAll('.legend-item').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===c)));drawList();drawPins();drawPosts();}
function drawList(){
 $('count').textContent=visible.length+'개 장소';$('mapStatus').textContent=visible.length?visible.length+'개 장소를 표시합니다.':(all.length?'검색 결과에 지도 장소가 없습니다.':'표시할 좌표를 찾지 못했습니다.'); $('selection').textContent=visible.find(x=>x.id===selected)?.name||'';
 const holder=$('list');if(memoEdit&&document.activeElement?.closest?.('.memo-editor')){listDirty=true;return}listDirty=false;holder.replaceChildren();let personal={};try{personal=readPersonal()}catch{}const scope=owner();
 if(!visible.length){const empty=element('div','empty');empty.append(element('strong','',all.length?'검색 결과가 없습니다.':'등록된 장소가 없습니다.'),element('p','',all.length?'다른 검색어 또는 장르를 선택합니다.':'좌표가 공개되거나 외부 장소 자료에서 확인된 글을 표시합니다. 다른 글은 최근 게시글에서 확인합니다.'));holder.append(empty);return;}
 visible.forEach((x,i)=>{const card=element('article','restaurant'+(selected===x.id?' selected':''));const b=element('button','name',x.name);b.addEventListener('click',()=>focusPlace(x));const tag=element('span','tag',[x.kind,x.category].filter(Boolean).join(' / '));tag.dataset.kind=x.kind;const related=posts.find(p=>p.url===x.url);card.append(b,tag);const rating=related&&related.facts&&related.facts.rating;if(Number.isInteger(rating)&&rating>=0&&rating<=5){const r=element('p','rating');r.setAttribute('aria-label','작성자 별점 5점 중 '+rating+'점');const stars=element('span','stars','★'.repeat(rating)+'☆'.repeat(5-rating));stars.setAttribute('aria-hidden','true');r.append(stars,element('span','',rating+' / 5'));card.append(r);}card.append(element('p','',x.address),element('p','',[x.region,x.work,x.date].filter(Boolean).join(' / ')));const links=element('div','links');const post=element('a','',related?'게시글 보기':'원본 페이지 가기');post.href=related?'./posts/'+related.id.split('/')[1]+'/':x.url;if(!related){post.target='_blank';post.rel='noopener noreferrer';}links.append(post);if(x.evidence)card.append(element('p','',x.evidence));if(x.candidate&&typeof x.coordinate_source==='string'&&x.coordinate_source.startsWith('https://')){const src=element('a','','좌표 출처');src.href=x.coordinate_source;src.target='_blank';src.rel='noopener noreferrer';links.append(src);}if(x.candidate&&typeof x.address_source==='string'&&x.address_source.startsWith('https://')){const src=element('a','','주소 출처');src.href=x.address_source;src.target='_blank';src.rel='noopener noreferrer';links.append(src);}card.append(links);const key=placeId(x.name,x.address),saved=personal[key]||{};const tools=element('div','personal-actions');for(const [field,title] of [['favorite','즐겨찾기'],['visited','방문 기록']]){const control=element('button','',saved[field]?title+' 해제':title);control.type='button';control.setAttribute('aria-pressed',String(!!saved[field]));control.onclick=()=>{try{togglePlace(key,field,scope);showPersonalError('');filter()}catch(e){showPersonalError(e.message)}};tools.append(control)}if(saved.visitedAt)tools.append(element('span','','방문 '+saved.visitedAt));const memoButton=element('button','',saved.memo?'메모 고치기':'메모');memoButton.type='button';memoButton.dataset.memoFor=key;memoButton.setAttribute('aria-expanded',String(memoEdit?.id===key));memoButton.onclick=()=>openMemo(key,saved.memo);tools.append(memoButton);card.append(tools);if(memoEdit?.id===key)card.append(memoEditor(key));else if(saved.memo)card.append(element('p','memo','내 메모: '+saved.memo));holder.append(card);});
}
// 내 메모 편집: 쓰는 동안(한글 조합 중 포함) 목록을 다시 그리지 않고, 초점이 편집 칸을 떠나면 미뤄 둔 그리기를 합니다.
let memoEdit=null,listDirty=false;
function focusMemoButton(key){$('list').querySelector('[data-memo-for="'+key+'"]')?.focus()}
function openMemo(key,memo){memoEdit={id:key,draft:memo||'',scope:owner()};drawList();$('memo-'+key)?.focus()}
function closeMemo(key){memoEdit=null;listDirty=false;filter();focusMemoButton(key)}
function memoEditor(key){
 const box=element('div','memo-editor'),id='memo-'+key,label=element('label','','내 메모'),input=element('input','memo-input'),hint=element('span','memo-hint',MEMO_MAX+'자까지 이 브라우저와 로그인한 계정에만 저장합니다.');
 label.htmlFor=id;input.id=id;input.type='text';input.maxLength=MEMO_MAX;input.autocomplete='off';input.value=memoEdit.draft;hint.id=id+'-hint';input.setAttribute('aria-describedby',hint.id);
 const scope=memoEdit.scope,save=()=>{try{setMemo(key,input.value,scope);showPersonalError('');closeMemo(key)}catch(e){showPersonalError(e.message)}};
 input.addEventListener('input',()=>{if(memoEdit)memoEdit.draft=input.value});
 input.addEventListener('keydown',e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Enter'){e.preventDefault();save()}else if(e.key==='Escape'){e.preventDefault();closeMemo(key)}});
 const ok=element('button','','저장'),cancel=element('button','','취소');ok.type='button';cancel.type='button';ok.onclick=save;cancel.onclick=()=>closeMemo(key);
 const actions=element('div','personal-actions');actions.append(ok,cancel);
 box.addEventListener('focusout',e=>{if(listDirty&&!box.contains(e.relatedTarget))setTimeout(drawList,0)});
 box.append(label,input,hint,actions);return box;
}
// 검색 칸: 한글 조합 중에는 끝나지 않은 낱자를 빼고 거르고, 조합이 끝나면 전체 값으로 다시 거릅니다. 입력 칸 값은 건드리지 않습니다.
const composing={query:false,memoQuery:false};
function bindSearch(id){const input=$(id);input.addEventListener('compositionstart',()=>{composing[id]=true});input.addEventListener('compositionend',()=>{composing[id]=false;filter()});input.addEventListener('input',e=>{if(e.isComposing)composing[id]=true;filter()})}
function drawPosts(){const needle=needles.query,memoNeedle=needles.memo,k=$('category').value;const mode=$('postLocation').value,region=$('region').value,personal=$('personalFilter').value;const list=posts.filter(p=>{const related=all.filter(x=>x.url===p.url);return (!k||p.kind===k)&&(!mode||(mode==='mapped'?related.length>0:related.length===0))&&(!region||related.some(x=>x.region===region))&&(!personal&&!memoNeedle||visible.some(x=>x.url===p.url))&&matchText([p.title,...related.flatMap(x=>[x.name,x.address,x.region])].join(' '),needle);});$('postCount').textContent=list.length+'개 게시글';const host=$('postList');host.replaceChildren();if(!list.length){host.append(element('div','empty',syncState==='unavailable'?'공개 RSS를 불러오지 못했습니다.':'표시할 게시글이 없습니다.'));return;}for(const p of list){let row=element('article','post-row'),tag=element('span','tag',p.kind);tag.dataset.kind=p.kind;const title=element('a','post-title',p.title);title.href='./posts/'+p.id.split('/')[1]+'/';row.append(tag,title,element('span','post-meta',[p.date,p.location_status==='located'?'위치 있음':p.location_status==='candidate'?'관련 장소 찾음':'지도 위치 미확인'].filter(Boolean).join(' / ')));if(p.preview){const teaser=element('p','post-snippet',p.preview.replace(/…+$/u,''));row.append(teaser);}const original=element('a','post-original','원본 페이지 가기');original.href=p.url;original.target='_blank';original.rel='noopener noreferrer';row.append(original);host.append(row);}}
function project(lat,lng,z){const n=256*2**z,s=Math.sin(clamp(lat,-MAX_LAT,MAX_LAT)*Math.PI/180);return {x:(lng+180)/360*n,y:(.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n};}
function inverse(x,y,z){const n=256*2**z;return {lng:((x/n*360)%360+360)%360-180,lat:clamp(Math.atan(Math.sinh(Math.PI*(1-2*clamp(y,0,n)/n)))*180/Math.PI,-MAX_LAT,MAX_LAT)};}
function view(){const p=project(center.lat,center.lng,zoom);return {x:p.x-map.clientWidth/2,y:p.y-map.clientHeight/2,w:map.clientWidth,h:map.clientHeight};}
const tileCache=new Map();
function drawMap(){if(kakaoMap){drawKakaoPins();return;}const v=view(),n=2**zoom,needed=new Set();for(let x=Math.floor(v.x/256); x<=Math.floor((v.x+v.w)/256);x++)for(let y=Math.floor(v.y/256);y<=Math.floor((v.y+v.h)/256);y++){if(y<0||y>=n)continue;const key=zoom+'/'+x+'/'+y;needed.add(key);let img=tileCache.get(key);if(!img){img=document.createElement('img');img.alt='';img.draggable=false;img.src='https://tile.openstreetmap.org/'+zoom+'/'+((x%n+n)%n)+'/'+y+'.png';img.addEventListener('error',()=>{img.style.visibility='hidden';});tiles.append(img);tileCache.set(key,img);}img.style.left=(x*256-v.x)+'px';img.style.top=(y*256-v.y)+'px';}for(const [key,img] of tileCache)if(!needed.has(key)){img.remove();tileCache.delete(key);}drawPins();}
function drawPins(){if(kakaoMap){drawKakaoPins();return;}const v=view(),world=256*2**zoom,focused=document.activeElement?.closest?.('.pin')?.dataset.place;pins.replaceChildren();const occupied=[];const ordered=[...visible].sort((a,b)=>Number(b.id===selected)-Number(a.id===selected));ordered.forEach((x,i)=>{const p=project(x.lat,x.lng,zoom);let px=p.x-v.x;px+=Math.round((v.w/2-px)/world)*world;const py=p.y-v.y;if(px< -30||px>v.w+30||py< -30||py>v.h+30)return;const b=element('button','pin'+(selected===x.id?' active':''));b.style.left=px+'px';b.style.top=py+'px';b.title=x.name;b.setAttribute('aria-label',x.name);b.dataset.kind=x.kind;b.dataset.place=x.id;b.append(element('span','pin-label',x.name));if(x.candidate)b.classList.add('candidate');const width=Math.min(210,Math.max(70,x.name.length*12+20));const box={l:px+8,r:px+8+width,t:py-14,b:py+14};if(x.id!==selected&&occupied.some(o=>box.l<o.r&&box.r>o.l&&box.t<o.b&&box.b>o.t))b.classList.add('compact-pin');else occupied.push(box);b.addEventListener('pointerdown',e=>e.stopPropagation());b.addEventListener('click',e=>{e.stopPropagation();focusPlace(x);});pins.append(b);if(x.id===focused)b.focus({preventScroll:true});});}
function focusPlace(x){selected=x.id;center={lat:x.lat,lng:x.lng};zoom=16;drawList();if(kakaoMap){kakaoMap.setLevel(3);kakaoMap.setCenter(new kakao.maps.LatLng(x.lat,x.lng));drawKakaoPins();}else drawMap();}
function fit(){if(kakaoMap){if(!visible.length){kakaoMap.setCenter(new kakao.maps.LatLng(37.5665,126.978));kakaoMap.setLevel(7);}else if(visible.length===1){kakaoMap.setCenter(new kakao.maps.LatLng(visible[0].lat,visible[0].lng));kakaoMap.setLevel(4);}else{const bounds=new kakao.maps.LatLngBounds();visible.forEach(x=>bounds.extend(new kakao.maps.LatLng(x.lat,x.lng)));kakaoMap.setBounds(bounds);}drawKakaoPins();return;}if(!visible.length){center={lat:37.5665,lng:126.978};zoom=11;}else if(visible.length===1){center={lat:visible[0].lat,lng:visible[0].lng};zoom=14;}else{const lat=visible.map(x=>x.lat),lng=visible.map(x=>x.lng);center={lat:(Math.min(...lat)+Math.max(...lat))/2,lng:(Math.min(...lng)+Math.max(...lng))/2};zoom=3;for(let z=3;z<=15;z++){const lo=project(Math.min(...lat),Math.min(...lng),z),hi=project(Math.max(...lat),Math.max(...lng),z);if(Math.abs(lo.x-hi.x)<map.clientWidth*.75&&Math.abs(lo.y-hi.y)<map.clientHeight*.75)zoom=z;else break;}}drawMap();}
function zoomBy(d){if(kakaoMap){kakaoMap.setLevel(clamp(kakaoMap.getLevel()-d,1,14));return;}zoom=clamp(zoom+d,2,18);drawMap();}
let drag=null;
map.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('button'))return;drag={x:e.clientX,y:e.clientY,p:project(center.lat,center.lng,zoom)};map.setPointerCapture(e.pointerId);});
map.addEventListener('pointermove',e=>{if(!drag)return;center=inverse(drag.p.x-(e.clientX-drag.x),drag.p.y-(e.clientY-drag.y),zoom);drawMap();});
for(const t of ['pointerup','pointercancel'])map.addEventListener(t,()=>drag=null);
map.addEventListener('wheel',e=>{e.preventDefault();if(!map._wheel){zoomBy(e.deltaY<0?1:-1);map._wheel=true;setTimeout(()=>map._wheel=false,150)}},{passive:false});
map.addEventListener('keydown',e=>{const p=project(center.lat,center.lng,zoom);const steps={ArrowLeft:[-100,0],ArrowRight:[100,0],ArrowUp:[0,-100],ArrowDown:[0,100]};if(steps[e.key]){e.preventDefault();center=inverse(p.x+steps[e.key][0],p.y+steps[e.key][1],zoom);drawMap();}else if(e.key==='+'||e.key==='='){e.preventDefault();zoomBy(1);}else if(e.key==='-'){e.preventDefault();zoomBy(-1);}});
$('plus').onclick=()=>zoomBy(1);$('minus').onclick=()=>zoomBy(-1);$('resetMap').onclick=fit;
let kakaoMap=null,kakaoOverlays=[];
function drawKakaoPins(){if(!kakaoMap)return;kakaoOverlays.forEach(o=>o.setMap(null));kakaoOverlays=[];visible.forEach(x=>{const b=element('button','kakao-marker'+(x.candidate?' candidate':'')+(selected===x.id?' active':''),x.name);b.dataset.kind=x.kind;b.setAttribute('aria-label',x.name);b.title=x.name+' / '+x.kind;b.onclick=()=>focusPlace(x);const overlay=new kakao.maps.CustomOverlay({map:kakaoMap,position:new kakao.maps.LatLng(x.lat,x.lng),content:b,yAnchor:1,clickable:true});kakaoOverlays.push(overlay);});}
async function initKakao(){
 try{
  const r=await fetch('./map-config.json',{cache:'no-store'});if(!r.ok)return;
  const config=await r.json();const key=config.kakaoJsKey;if(typeof key!=='string'||!/^[0-9a-f]{32}$/i.test(key))return;
  await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://dapi.kakao.com/v2/maps/sdk.js?appkey='+encodeURIComponent(key)+'&autoload=false';script.onload=()=>{if(window.kakao?.maps?.load)window.kakao.maps.load(resolve);else reject(Error('SDK unavailable'));};script.onerror=()=>reject(Error('SDK unavailable'));document.head.append(script);setTimeout(()=>reject(Error('SDK timeout')),6500);});
  $('kakaoMap').hidden=false;
  kakaoMap=new kakao.maps.Map($('kakaoMap'),{center:new kakao.maps.LatLng(center.lat,center.lng),level:7,mapTypeId:kakao.maps.MapTypeId.ROADMAP});
  map.hidden=true;$('mapProvider').textContent='카카오맵 일반지도';
  document.querySelector('.attribution').hidden=true;
  kakaoMap.relayout();
 }catch{
  kakaoMap=null;$('kakaoMap').hidden=true;map.hidden=false;$('mapProvider').textContent='일반지도 (카카오맵 연결 불가)';
 }
}
new ResizeObserver(()=>{if(kakaoMap)kakaoMap.relayout();else if(map.clientWidth)drawMap();}).observe(map.parentElement);
const filterMap=()=>{filter();fit();};bindSearch('query');bindSearch('memoQuery');$('region').onchange=filterMap;$('category').onchange=filterMap;$('personalFilter').onchange=filterMap;$('sortPlaces').onchange=filter;$('postLocation').onchange=drawPosts;
$('clearFilter').onclick=()=>{$('query').value='';$('memoQuery').value='';$('region').value='';$('category').value='';$('personalFilter').value='';$('sortPlaces').value='date';$('postLocation').value='';filterMap()};
document.querySelectorAll('.legend-item').forEach(b=>b.onclick=()=>{$('category').value=$('category').value===b.dataset.kind?'':b.dataset.kind;filterMap();});
const theme=$('theme');try{theme.value=localStorage.getItem('great-scott-theme')||'system';}catch{}function applyTheme(){document.documentElement.dataset.theme=theme.value;try{localStorage.setItem('great-scott-theme',theme.value)}catch{}}theme.onchange=applyTheme;applyTheme();
// Esc: 열린 펼침 영역 안에서 누르면 닫고 제목으로 초점을 옮깁니다. 입력 칸과 선택 칸의 Esc 는 그 칸에 맡깁니다.
document.addEventListener('keydown',e=>{if(e.key!=='Escape'||e.defaultPrevented||e.target.matches?.('input,select,textarea'))return;const d=e.target.closest?.('details[open]');if(!d)return;e.preventDefault();d.open=false;d.querySelector('summary')?.focus()});
mountAccount();mountStorage();startAutoSync();window.addEventListener(REPLACE,filter);window.addEventListener('storage',e=>{if(e.key===progressKey())filter()});
(async()=>{await initKakao();try{const response=await fetch('./places.json',{cache:'no-store'});if(!response.ok)throw Error('Data unavailable');const data=await response.json();const profile=$('sourceProfile');if(profile&&typeof data.source_profile==='string'){try{const url=new URL(data.source_profile);if(url.protocol==='https:'&&['blogpfthumb-phinf.pstatic.net','blogpfthumb-phinf.naver.net'].includes(url.hostname)&&!url.username&&!url.password&&!url.port){profile.referrerPolicy='no-referrer';profile.onload=()=>{profile.hidden=false;};profile.onerror=()=>{profile.hidden=true;};profile.src=url.href;}}catch{}}base=data.places.map(normalize);posts=(data.posts||[]).filter(p=>p&&validUrl(p.url)&&typeof p.title==='string'&&/^zazenna0113\/\d+$/.test(p.id)&&KINDS.includes(p.kind));updateAt=data.updated_at;checkedAt=data.checked_at;syncState=data.sync_status||'pending';syncDetail=data.sync_detail||'';lookupStatus=data.lookup_status||'';}catch{loadError=true;}refresh();fit();const target=new URLSearchParams(location.search).get('place');if(target){const x=all.find(r=>r.url.endsWith('/'+target));if(x)focusPlace(x);}})();
