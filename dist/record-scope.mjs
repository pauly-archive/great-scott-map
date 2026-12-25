// Personal records store references to existing places, never the RSS content.
export const APP = 'great-scott-map';
export const PREFIX = APP + ':';
export const OWNER_KEY = PREFIX + 'active-owner';
export const REPLACE = APP + ':replaced';
const CHANGE = APP + ':changed';
export const owner = () => typeof localStorage === 'undefined' ? null : localStorage.getItem(OWNER_KEY);
export const recordPrefix = (id = owner()) => id ? PREFIX + 'account:' + encodeURIComponent(id) + ':' : PREFIX;
export const progressKey = (id = owner()) => recordPrefix(id) + 'personal';
export const placeId = (name, address) => {
  let hash = 0xcbf29ce484222325n;
  for (const char of (name.trim().normalize('NFC') + '\n' + address.trim().normalize('NFC'))) {
    hash = ((hash ^ BigInt(char.codePointAt(0))) * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return 'p-' + hash.toString(16).padStart(16,'0');
};
export function selectOwner(id) {
  if (id) localStorage.setItem(OWNER_KEY,id);
  else localStorage.removeItem(OWNER_KEY);
  window.dispatchEvent(new Event(REPLACE));
}
export function validPersonal(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 5000 &&
    Object.entries(v).every(([id,p]) => /^p-[a-f0-9]{16}$/.test(id) && p && typeof p === 'object' &&
      Object.keys(p).every(k => ['favorite','visited','visitedAt'].includes(k)) &&
      typeof p.favorite === 'boolean' && typeof p.visited === 'boolean' &&
      (p.visitedAt === undefined || (typeof p.visitedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.visitedAt))));
}
export function readPersonal(id = owner()) {
  const raw = localStorage.getItem(progressKey(id));
  if (raw === null) return {};
  const data = JSON.parse(raw);
  if (!validPersonal(data)) throw Error('내 장소 기록 형식이 맞지 않습니다. 기존 기록을 유지합니다.');
  return data;
}
export function records(id = owner()) {
  const data = readPersonal(id);
  return localStorage.getItem(progressKey(id)) === null ? {} : { personal: data };
}
export function validateRecords(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(k => k !== 'personal') ||
      ('personal' in v && !validPersonal(v.personal))) throw Error('내 장소 기록 형식이 맞지 않습니다.');
  return v;
}
export function replaceLocal(data, _keep) {
  validateRecords(data);
  if ('personal' in data) localStorage.setItem(progressKey(),JSON.stringify(data.personal));
  else localStorage.removeItem(progressKey());
  window.dispatchEvent(new Event(REPLACE));
}
export function togglePlace(id, field, scope = owner()) {
  if (scope !== owner()) throw Error('계정이 변경되었습니다. 다시 선택해 주세요.');
  if (!['favorite','visited'].includes(field) || !/^p-[a-f0-9]{16}$/.test(id)) throw Error('장소 기록 형식이 맞지 않습니다.');
  const data = readPersonal(scope), prev = data[id] ?? { favorite:false, visited:false };
  const next = { ...prev, [field]: !prev[field] };
  if (field === 'visited') {
    if (next.visited) next.visitedAt = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
    else delete next.visitedAt;
  }
  if (!next.favorite && !next.visited) delete data[id]; else data[id]=next;
  writePersonal(data, scope);
}
// 지금 저장 공간의 내 장소 기록 전체를 바꾸고 자동 동기화에 알립니다.
export function writePersonal(data, scope = owner()) {
  if (scope !== owner()) throw Error('계정이 변경되었습니다. 다시 선택해 주세요.');
  if (!validPersonal(data)) throw Error('내 장소 기록이 너무 많거나 형식이 맞지 않습니다.');
  localStorage.setItem(progressKey(scope),JSON.stringify(data));
  window.dispatchEvent(new CustomEvent(CHANGE,{detail:'personal'}));
}
export function onLocalChange(fn) {
  const h = e => fn(String(e.detail));
  window.addEventListener(CHANGE,h);
  return () => window.removeEventListener(CHANGE,h);
}
