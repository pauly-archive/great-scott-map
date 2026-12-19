'use strict';
const $=id=>document.getElementById(id);
const KEY='great-scott-map-places-v1';
const map=$('map'), tiles=$('tiles'), pins=$('pins');
let base=[], local=[], all=[], visible=[], selected=null, updateAt=null, loadError=false;
let center={lat:36.45,lng:127.8}, zoom=7;
const KINDS=['맛집','카페','영화','여행','문화','기타'];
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
 r.id=[r.name,r.address,r.lat,r.lng].join('|');return r;
}
function merge(){const unique=new Map();for(const r of [...base,...local])unique.set(r.id,r);all=[...unique.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name,'ko'));}
function saveLocal(){localStorage.setItem(KEY,JSON.stringify(local));}
function readLocal(){try{const raw=JSON.parse(localStorage.getItem(KEY)||'[]');local=Array.isArray(raw)?raw.map(normalize):[];}catch{local=[];}}
function notify(msg){const t=$('message');t.textContent=msg;t.hidden=false;}
function element(tag,className,content){const node=document.createElement(tag);if(className)node.className=className;if(content!==undefined)node.textContent=content;return node;}
function options(id,items,label){const sel=$(id),prev=sel.value;sel.replaceChildren(new Option(label,''),...items.map(x=>new Option(x,x)));if(items.includes(prev))sel.value=prev;}
function refresh(){
 merge(); const regions=[...new Set(all.map(x=>x.region))].sort((a,b)=>a.localeCompare(b,'ko'));
 options('region',regions,'전체');
 $('total').textContent=all.length;$('regionCount').textContent=regions.length;
 $('dataStatus').textContent=all.length?'확인된 장소 '+all.length+'개가 등록되어 있습니다. 직접 등록한 장소는 다른 기기와 공유되지 않습니다.':(loadError?'기본 데이터 파일을 불러오지 못했습니다. 장소를 직접 등록하거나 JSON을 가져올 수 있습니다.':'확인된 장소가 아직 없습니다. 원본 블로그의 게시글과 위치를 확인한 뒤 등록합니다.');
 if(updateAt)$('syncStatus').textContent='공유 데이터 최근 갱신: '+updateAt;
 filter();
}
function filter(){const needle=$('query').value.trim().toLowerCase(),r=$('region').value,c=$('category').value;visible=all.filter(x=>(!needle||[x.name,x.address,x.region,x.kind,x.category,x.work].join(' ').toLowerCase().includes(needle))&&(!r||x.region===r)&&(!c||x.kind===c));if(!visible.some(x=>x.id===selected))selected=null;document.querySelectorAll('.legend-item').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===c)));drawList();drawPins();}
function drawList(){
 $('count').textContent=visible.length+'개 장소';$('mapStatus').textContent=visible.length?visible.length+'개 장소를 표시합니다.':'등록된 장소가 없습니다.'; $('selection').textContent=visible.find(x=>x.id===selected)?.name||'';
 const holder=$('list');holder.replaceChildren();
 if(!visible.length){const empty=element('div','empty');empty.append(element('strong','',all.length?'검색 결과가 없습니다.':'등록된 장소가 없습니다.'),element('p','',all.length?'다른 검색어 또는 장르를 선택합니다.':'확인된 원문과 위치를 등록하면 지도에 표시합니다.'));holder.append(empty);return;}
 visible.forEach((x,i)=>{const card=element('article','restaurant'+(selected===x.id?' selected':''));const b=element('button','name',x.name);b.addEventListener('click',()=>focusPlace(x));const tag=element('span','tag',[x.kind,x.category].filter(Boolean).join(' / '));tag.dataset.kind=x.kind;card.append(b,tag,element('p','',x.address),element('p','',[x.region,x.work,x.date].filter(Boolean).join(' / ')));const links=element('div','links');const post=element('a','','원본 후기');post.href=x.url;post.target='_blank';post.rel='noopener noreferrer';const nav=element('a','','지도에서 찾기');nav.href='https://map.naver.com/p/search/'+encodeURIComponent(x.name+' '+x.address);nav.target='_blank';nav.rel='noopener noreferrer';links.append(post,nav);if(local.some(r=>r.id===x.id)){const del=element('button','plain','삭제');del.addEventListener('click',()=>{local=local.filter(r=>r.id!==x.id);try{saveLocal();notify(x.name+' 장소를 삭제했습니다.')}catch{notify('저장하지 못했습니다.');}refresh();});links.append(del);}card.append(links);holder.append(card);});
}
function project(lat,lng,z){const n=256*2**z,s=Math.sin(clamp(lat,-MAX_LAT,MAX_LAT)*Math.PI/180);return {x:(lng+180)/360*n,y:(.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n};}
function inverse(x,y,z){const n=256*2**z;return {lng:((x/n*360)%360+360)%360-180,lat:clamp(Math.atan(Math.sinh(Math.PI*(1-2*clamp(y,0,n)/n)))*180/Math.PI,-MAX_LAT,MAX_LAT)};}
function view(){const p=project(center.lat,center.lng,zoom);return {x:p.x-map.clientWidth/2,y:p.y-map.clientHeight/2,w:map.clientWidth,h:map.clientHeight};}
const tileCache=new Map();
function drawMap(){const v=view(),n=2**zoom,needed=new Set();for(let x=Math.floor(v.x/256); x<=Math.floor((v.x+v.w)/256);x++)for(let y=Math.floor(v.y/256);y<=Math.floor((v.y+v.h)/256);y++){if(y<0||y>=n)continue;const key=zoom+'/'+x+'/'+y;needed.add(key);let img=tileCache.get(key);if(!img){img=document.createElement('img');img.alt='';img.draggable=false;img.src='https://tile.openstreetmap.org/'+zoom+'/'+((x%n+n)%n)+'/'+y+'.png';img.addEventListener('error',()=>{img.style.visibility='hidden';});tiles.append(img);tileCache.set(key,img);}img.style.left=(x*256-v.x)+'px';img.style.top=(y*256-v.y)+'px';}for(const [key,img] of tileCache)if(!needed.has(key)){img.remove();tileCache.delete(key);}drawPins();}
function drawPins(){const v=view(),world=256*2**zoom;pins.replaceChildren();visible.forEach((x,i)=>{const p=project(x.lat,x.lng,zoom);let px=p.x-v.x;px+=Math.round((v.w/2-px)/world)*world;const py=p.y-v.y;if(px< -30||px>v.w+30||py< -30||py>v.h+30)return;const b=element('button','pin'+(selected===x.id?' active':''));b.style.left=px+'px';b.style.top=py+'px';b.title=x.name;b.setAttribute('aria-label',x.name);b.dataset.kind=x.kind;b.append(element('span','',x.kind));b.addEventListener('pointerdown',e=>e.stopPropagation());b.addEventListener('click',e=>{e.stopPropagation();focusPlace(x);});pins.append(b);});}
function focusPlace(x){selected=x.id;center={lat:x.lat,lng:x.lng};zoom=15;drawList();drawMap();}
function fit(){if(!all.length){center={lat:36.45,lng:127.8};zoom=7;}else if(all.length===1){center={lat:all[0].lat,lng:all[0].lng};zoom=14;}else{const lat=all.map(x=>x.lat),lng=all.map(x=>x.lng);center={lat:(Math.min(...lat)+Math.max(...lat))/2,lng:(Math.min(...lng)+Math.max(...lng))/2};zoom=3;for(let z=3;z<=15;z++){const lo=project(Math.min(...lat),Math.min(...lng),z),hi=project(Math.max(...lat),Math.max(...lng),z);if(Math.abs(lo.x-hi.x)<map.clientWidth*.75&&Math.abs(lo.y-hi.y)<map.clientHeight*.75)zoom=z;else break;}}drawMap();}
function zoomBy(d){zoom=clamp(zoom+d,2,18);drawMap();}
let drag=null;
map.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('button'))return;drag={x:e.clientX,y:e.clientY,p:project(center.lat,center.lng,zoom)};map.setPointerCapture(e.pointerId);});
map.addEventListener('pointermove',e=>{if(!drag)return;center=inverse(drag.p.x-(e.clientX-drag.x),drag.p.y-(e.clientY-drag.y),zoom);drawMap();});
for(const t of ['pointerup','pointercancel'])map.addEventListener(t,()=>drag=null);
map.addEventListener('wheel',e=>{e.preventDefault();if(!map._wheel){zoomBy(e.deltaY<0?1:-1);map._wheel=true;setTimeout(()=>map._wheel=false,150)}},{passive:false});
map.addEventListener('keydown',e=>{const p=project(center.lat,center.lng,zoom);const steps={ArrowLeft:[-100,0],ArrowRight:[100,0],ArrowUp:[0,-100],ArrowDown:[0,100]};if(steps[e.key]){e.preventDefault();center=inverse(p.x+steps[e.key][0],p.y+steps[e.key][1],zoom);drawMap();}else if(e.key==='+'||e.key==='='){e.preventDefault();zoomBy(1);}else if(e.key==='-'){e.preventDefault();zoomBy(-1);}});
$('plus').onclick=()=>zoomBy(1);$('minus').onclick=()=>zoomBy(-1);$('resetMap').onclick=fit;
new ResizeObserver(drawMap).observe(map);
$('query').oninput=filter;$('region').onchange=filter;$('category').onchange=filter;
$('clearFilter').onclick=()=>{$('query').value='';$('region').value='';$('category').value='';filter()};
document.querySelectorAll('.legend-item').forEach(b=>b.onclick=()=>{$('category').value=$('category').value===b.dataset.kind?'':b.dataset.kind;filter();});
const theme=$('theme');try{theme.value=localStorage.getItem('great-scott-theme')||'system';}catch{}function applyTheme(){document.documentElement.dataset.theme=theme.value;try{localStorage.setItem('great-scott-theme',theme.value)}catch{}}theme.onchange=applyTheme;applyTheme();
$('placeForm').addEventListener('submit',e=>{e.preventDefault();try{const r=normalize(Object.fromEntries(new FormData(e.target)));local=local.filter(x=>x.id!==r.id);local.push(r);saveLocal();e.target.reset();refresh();focusPlace(r);notify('장소를 등록했습니다.');}catch(err){$('formError').textContent=err.message;}});
$('importBtn').onclick=()=>$('importFile').click();$('importFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>2e6)throw Error('2MB 이하의 JSON 파일을 사용하세요.');const data=JSON.parse(await file.text()),records=Array.isArray(data)?data:data.places;if(!Array.isArray(records)||records.length>2000)throw Error('places 배열이 필요합니다(최대 2,000개).');const imported=records.map(normalize);local=[...new Map([...local,...imported].map(r=>[r.id,r])).values()];saveLocal();refresh();fit();notify(imported.length+'개 장소를 가져왔습니다.');}catch(err){notify(err.message);}e.target.value='';};
$('exportBtn').onclick=()=>{const blob=new Blob([JSON.stringify({places:all,updated_at:new Date().toISOString(),source:'Great Scott | 짜증이'},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='great-scott-places.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
(async()=>{readLocal();try{const response=await fetch('./places.json',{cache:'no-cache'});if(!response.ok)throw Error('Data unavailable');const data=await response.json();base=data.places.map(normalize);updateAt=data.updated_at;}catch{loadError=true;}refresh();fit();})();
