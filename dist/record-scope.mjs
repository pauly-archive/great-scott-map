// Personal records store references to existing places, never the RSS content.
import { createStatusLog } from './pauly-common.mjs';
export const APP = 'great-scott-map';
export const PREFIX = APP + ':';
export const OWNER_KEY = PREFIX + 'active-owner';
export const REPLACE = APP + ':replaced';
const CHANGE = APP + ':changed';
// 최근 문제 기록은 계정 공간이 아니라 앱 전체에 하나이고 동기화하지 않습니다.
export const STATUS_LOG_KEY = PREFIX + 'status-log';
const logStorage = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
export const statusLog = createStatusLog(STATUS_LOG_KEY, logStorage());
export const STORAGE_FULL = '브라우저 저장 공간이 부족해 기록을 저장하지 못했습니다. 저장 상태에서 기록 파일을 내보내고 공간을 확인해 주세요.';
const isQuota = e => typeof DOMException !== 'undefined' && e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22);
// localStorage 에 씁니다. 가득 차면 최근 문제에 남기고 알기 쉬운 오류로 바꿉니다. 기존 값은 그대로 남습니다.
export function saveItem(key, value) {
  try { localStorage.setItem(key, value); }
  catch (e) {
    if (!isQuota(e)) throw e;
    statusLog.add('storage', STORAGE_FULL);
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(APP + ':storage-error'));
    throw Error(STORAGE_FULL);
  }
}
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
// 내 메모는 사용자가 장소에 붙이는 짧은 글입니다. 공개 글 내용이나 주소 원문은 넣지 않습니다.
export const MEMO_MAX = 200;
export function validPersonal(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 5000 &&
    Object.entries(v).every(([id,p]) => /^p-[a-f0-9]{16}$/.test(id) && p && typeof p === 'object' &&
      Object.keys(p).every(k => ['favorite','visited','visitedAt','memo'].includes(k)) &&
      typeof p.favorite === 'boolean' && typeof p.visited === 'boolean' &&
      (p.visitedAt === undefined || (typeof p.visitedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.visitedAt))) &&
      (p.memo === undefined || (typeof p.memo === 'string' && p.memo.length > 0 && p.memo.length <= MEMO_MAX)));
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
  if ('personal' in data) saveItem(progressKey(),JSON.stringify(data.personal));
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
  if (!next.favorite && !next.visited && !next.memo) delete data[id]; else data[id]=next;
  writePersonal(data, scope);
}
// 장소에 내 메모를 남기거나 지웁니다. 빈 칸이면 메모를 지우고 즐겨찾기와 방문 기록이 없으면 장소 기록도 지웁니다.
export function setMemo(id, text, scope = owner()) {
  if (scope !== owner()) throw Error('계정이 변경되었습니다. 다시 선택해 주세요.');
  if (!/^p-[a-f0-9]{16}$/.test(id)) throw Error('장소 기록 형식이 맞지 않습니다.');
  const memo = String(text ?? '').normalize('NFC').replace(/\s+/g,' ').trim();
  if (memo.length > MEMO_MAX) throw Error('메모는 ' + MEMO_MAX + '자까지 남길 수 있습니다.');
  const data = readPersonal(scope), next = { ...(data[id] ?? { favorite:false, visited:false }) };
  if (memo) next.memo = memo; else delete next.memo;
  if (!next.favorite && !next.visited && !next.memo) delete data[id]; else data[id]=next;
  writePersonal(data, scope);
}
// 지금 저장 공간의 내 장소 기록 전체를 바꾸고 자동 동기화에 알립니다.
export function writePersonal(data, scope = owner()) {
  if (scope !== owner()) throw Error('계정이 변경되었습니다. 다시 선택해 주세요.');
  if (!validPersonal(data)) throw Error('내 장소 기록이 너무 많거나 형식이 맞지 않습니다.');
  saveItem(progressKey(scope),JSON.stringify(data));
  window.dispatchEvent(new CustomEvent(CHANGE,{detail:'personal'}));
}
export function onLocalChange(fn) {
  const h = e => fn(String(e.detail));
  window.addEventListener(CHANGE,h);
  return () => window.removeEventListener(CHANGE,h);
}
