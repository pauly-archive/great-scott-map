import { createSession } from './session.mjs';
import { APP, OWNER_KEY, REPLACE, onLocalChange, replaceLocal, owner, recordPrefix, records, selectOwner, validateRecords, progressKey, validPersonal, writePersonal, saveItem, statusLog, STORAGE_FULL } from "./record-scope.mjs";
import { makeBackup, backupText, backupFileName, parseBackup } from "./pauly-common.mjs";


// 자동 다시 로그인(One Tap 자동 선택, 포커스 때 prompt 호출, 쿠키로 세션 잇기)은 쓰지 않습니다. 이 앱은 쿠키를 만들지 않습니다.
const API_BASE = "https://pauly-api.pauly1234.workers.dev";
const session = createSession(API_BASE);
const GOOGLE_CLIENT_ID = "297174594193-r6801jnhgkg6turee9nhutbdujpsqc5s.apps.googleusercontent.com";
const GSI_SRC = "https://accounts.google.com/gsi/client?hl=ko";
const TOKEN_KEY = `${APP}:id-token`;
const CLOUD_KEY = "cloud";
const RECORD_URL = `${API_BASE}/api/v1/projects/${APP}/records/data`;
// 기기에만 두고 동기화하지 않는 키입니다. status-log 는 앱 전체에 하나(great-scott-map:status-log)입니다.
const LOCAL_ONLY = /* @__PURE__ */ new Set(["theme", CLOUD_KEY, "sync-meta", "status-log", "conflict-backup"]);
const STATUS_LABELS = { off: "브라우저 저장", reconnect: "다시 연결 필요", syncing: "동기화 중", synced: "동기화됨", error: "동기화 오류", conflict: "기록 충돌", pending: "저장 대기" };
const EXPIRED = "로그인이 끝났습니다. 내 장소 계정에서 다시 연결해 주세요.";
function readClaims(token) {
  try {
    const p = token.split(".")[1];
    const bin = atob(p.replace(/-/g, "+").replace(/_/g, "/"));
    const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    return {
      exp: typeof json.exp === "number" ? json.exp : null,
      email: typeof json.email === "string" ? json.email : "",
      name: typeof json.name === "string" ? json.name : ""
    };
  } catch {
    return { exp: null, email: "", name: "" };
  }
}
const isIdItem = (x) => !!x && typeof x === "object" && !Array.isArray(x) && (typeof x.id === "string" || typeof x.id === "number");
function mergeData(local, remote) {
  const out = { ...remote, ...local };
  for (const k of Object.keys(local)) {
    const a = local[k];
    const b = remote[k];
    if (Array.isArray(a) && Array.isArray(b) && a.every(isIdItem) && b.every(isIdItem)) {
      const seen = new Set(a.map((x) => String(x.id)));
      out[k] = [...a, ...b.filter((x) => !seen.has(String(x.id)))];
    }
  }
  return out;
}
const sameData = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => x < y ? -1 : x > y ? 1 : 0));
function planSync(local, remote, lastRev, unchanged = false) {
  if (!remote) return { action: lastRev === null ? "upload" : "conflict", data: local };
  if (sameData(local, remote.data)) return { action: "none", data: local };
  if (lastRev === remote.version) return { action: "upload", data: local };
  if (unchanged || lastRev === null && Object.keys(local).length === 0) return { action: "download", data: remote.data };
  return { action: "conflict", data: local };
}
async function fingerprint(data) {
  const value = JSON.stringify(sortKeys(data));
  if (!crypto.subtle) return value;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
const snapshot = () => records();
class AuthExpired extends Error {
}
async function api(token, init, fetcher) {
  const headers = { Authorization: `Bearer ${token}` };
  if (init.body) headers["Content-Type"] = "application/json";
  if (init.ifMatch !== void 0) headers["If-Match"] = `"${init.ifMatch}"`;
  if (init.createOnly) headers["If-None-Match"] = "*";
  let res;
  try {
    res = await session.request(token, RECORD_URL, { method: init.method, body: init.body, headers }, fetcher);
  } catch {
    throw new Error("\uC11C\uBC84\uC5D0 \uC5F0\uACB0\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uC774 \uBE0C\uB77C\uC6B0\uC800\uC758 \uAE30\uB85D\uC740 \uADF8\uB300\uB85C \uB0A8\uC544 \uC788\uC2B5\uB2C8\uB2E4.");
  }
  if (res.status === 401) throw new AuthExpired("\uB85C\uADF8\uC778\uC774 \uB9CC\uB8CC\uB418\uC5C8\uC2B5\uB2C8\uB2E4. \uB2E4\uC2DC \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694.");
  return res;
}
async function readRemote(token, fetcher = fetch) {
  const res = await api(token, { method: "GET" }, fetcher);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("\uC11C\uBC84\uC5D0\uC11C \uAE30\uB85D\uC744 \uC77D\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.");
  const j = await res.json();
  if (!Number.isSafeInteger(j.data.version) || j.data.version < 1) throw new Error("\uC11C\uBC84 \uBC84\uC804\uC774 \uC62C\uBC14\uB974\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.");
  return { version: j.data.version, data: validateRecords(j.data.value?.data) };
}
async function writeRemote(token, data, baseVersion, fetcher = fetch) {
  const body = JSON.stringify({ app: APP, savedAt: (/* @__PURE__ */ new Date()).toISOString(), data });
  const res = await api(token, { method: "PUT", body, ifMatch: baseVersion ?? void 0, createOnly: baseVersion === null }, fetcher);
  if (res.status === 409) return null;
  if (!res.ok) throw new Error(res.status === 413 ? "\uAE30\uB85D\uC774 \uB108\uBB34 \uCEE4\uC11C \uC62C\uB9AC\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4." : "\uC11C\uBC84\uC5D0 \uAE30\uB85D\uC744 \uC62C\uB9AC\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.");
  return (await res.json()).data.version;
}
const OFF = { enabled: false, email: "", name: "", lastRev: null, lastFingerprint: null, lastSyncedAt: null, status: "off", error: "" };
function loadToken() {
  if (session.supported() && session.signal()) return session.peek(owner())?.accessToken ?? null;
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved?.token || !owner() || saved.owner !== owner()) return null;
    const t = saved.token;
    const { exp } = readClaims(t);
    if (!exp || exp * 1e3 < Date.now() + 3e4) {
      sessionStorage.removeItem(TOKEN_KEY);
      return null;
    }
    return t;
  } catch {
    return null;
  }
}
function saveToken(t) {
  try {
    if (t) sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: t, owner: owner() }));
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
  }
}
function loadState() {
  try {
    const p = JSON.parse(localStorage.getItem(recordPrefix() + CLOUD_KEY) ?? "null");
    if (!p?.enabled) return OFF;
    return {
      ...OFF,
      enabled: true,
      email: String(p.email ?? ""),
      name: String(p.name ?? ""),
      lastRev: typeof p.lastRev === "number" ? p.lastRev : null,
      lastFingerprint: typeof p.lastFingerprint === "string" ? p.lastFingerprint : null,
      lastSyncedAt: typeof p.lastSyncedAt === "number" ? p.lastSyncedAt : null,
      status: loadToken() ? "synced" : "reconnect"
    };
  } catch {
    return OFF;
  }
}
let state = typeof localStorage === "undefined" ? OFF : loadState();
let stateOwner = typeof localStorage === "undefined" ? null : owner();
const listeners = /* @__PURE__ */ new Set();
function set(patch) {
  if (stateOwner !== owner()) return;
  state = { ...state, ...patch };
  const { enabled, email, name, lastRev, lastFingerprint, lastSyncedAt } = state;
  try {
    if (enabled) localStorage.setItem(recordPrefix() + CLOUD_KEY, JSON.stringify({ enabled, email, name, lastRev, lastFingerprint, lastSyncedAt }));
    else localStorage.removeItem(recordPrefix() + CLOUD_KEY);
  } catch {
  }
  listeners.forEach((l) => l());
}
function subscribeCloud(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const getCloud = () => state;
function validToken() {
  if (stateOwner !== owner()) return null;
  const t = loadToken();
  if (!t && state.enabled && state.status !== "reconnect") {
    statusLog.add("auth", EXPIRED);
    set({ status: "reconnect" });
  }
  return t;
}
/** 지금 탭의 로그인 토큰이 끝나는 시각(초)입니다. 로그인하지 않았거나 끝났으면 null 입니다. */
function loginExpiry() {
  if (session.supported() && session.signal()) return session.peek(owner())?.expires ?? null;

  const t = validToken();
  return t ? readClaims(t).exp : null;
}
let running = null;
let pending = false;
let generation = 0;
let connecting = false;
const CONFLICT = "\uB450 \uAE30\uAE30\uC758 \uAE30\uB85D\uC774 \uB2E4\uB985\uB2C8\uB2E4. \uC5B4\uB290 \uCABD\uC744 \uC0AC\uC6A9\uD560\uC9C0 \uB85C\uADF8\uC778 \uD654\uBA74\uC5D0\uC11C \uC120\uD0DD\uD574 \uC8FC\uC138\uC694. \uAE30\uC874 \uAE30\uB85D\uC740 \uC790\uB3D9\uC73C\uB85C \uB36E\uC5B4\uC4F0\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4.";
function conflictFound() {
  statusLog.add("conflict", CONFLICT);
  set({ status: "conflict", error: CONFLICT });
}
const backupKey = () => recordPrefix() + "conflict-backup";
// 충돌이나 가져오기 때 지금 기록을 pauly-archive 공통 백업 형식(kind: conflict-backup)으로 남깁니다.
function preserve(data) {
  saveItem(backupKey(), backupText(makeBackup(APP, data, "conflict-backup")));
}
// 2026-12-25 전 형식: { app, exportedAt, data } (format 과 version 이 없음)
const legacyBackup = (raw) => raw.app === APP && !("format" in raw) && raw.data && typeof raw.data === "object" && !Array.isArray(raw.data) ? raw.data : null;
const validDate = (s) => typeof s === "string" && !Number.isNaN(Date.parse(s)) ? new Date(s) : null;
/** 남아 있는 충돌 사본을 공통 형식 파일로 돌려줍니다. 예전 형식으로 남은 사본도 바꿔서 돌려줍니다. 없으면 null. */
function conflictBackupFile() {
  let raw = null;
  try {
    raw = localStorage.getItem(backupKey());
  } catch {
  }
  if (!raw) return null;
  const parsed = parseBackup(raw, APP, legacyBackup);
  if (!parsed.ok) return null;
  const at = validDate(parsed.exportedAt) ?? /* @__PURE__ */ new Date();
  return { name: backupFileName(APP, "conflict-backup", at), text: backupText(makeBackup(APP, parsed.data, "conflict-backup", at)) };
}
/** 지금 보고 있는 저장 공간(로그인 전 공간이나 계정 공간)의 기록을 내보냅니다. */
function exportBackup(now = /* @__PURE__ */ new Date()) {
  return { name: backupFileName(APP, "export", now), text: backupText(makeBackup(APP, snapshot(), "export", now)) };
}
const MAX_PLACES = 5e3;
/**
 * 백업 파일을 읽고 장소 기록마다 모양을 검사합니다. 파일을 쓰지는 않습니다.
 * 돌려주는 값: { ok: true, personal, count, dropped, legacy, exportedAt } 또는 { ok: false, error }
 */
function readBackup(text) {
  const parsed = parseBackup(text, APP, legacyBackup);
  if (!parsed.ok) return parsed;
  let dropped = 0;
  const entries = [];
  for (const [key, value] of Object.entries(parsed.data)) {
    if (key !== "personal" || !value || typeof value !== "object" || Array.isArray(value)) {
      dropped++;
      continue;
    }
    for (const [id, place] of Object.entries(value)) {
      if (validPersonal({ [id]: place })) entries.push([id, place]);
      else dropped++;
    }
  }
  if (!entries.length) return { ok: false, error: dropped ? `가져올 수 있는 장소 기록이 없습니다. (버린 항목 ${dropped}개)` : "가져올 장소 기록이 없습니다." };
  if (entries.length > MAX_PLACES) return { ok: false, error: "장소 기록이 너무 많습니다." };
  return { ok: true, personal: Object.fromEntries(entries), count: entries.length, dropped, legacy: parsed.legacy, exportedAt: parsed.exportedAt };
}
/**
 * 읽은 기록을 지금 저장 공간에 합칩니다. 지금 기록은 먼저 충돌 사본으로 남깁니다(비어 있으면 이전 사본을 지우지 않게 건너뜁니다).
 * 같은 장소는 파일 내용이 이기고 나머지 장소는 그대로 둡니다. 로그인 중이면 평소 자동 동기화가 올립니다.
 */
function applyImport(personal) {
  const current = snapshot();
  const now = validPersonal(current.personal) ? current.personal : {};
  const merged = { ...now, ...personal };
  if (!validPersonal(merged)) throw new Error("합친 장소 기록이 너무 많거나 형식이 맞지 않습니다.");
  const preserved = Object.keys(now).length > 0;
  if (preserved) preserve(current);
  writePersonal(merged);
  window.dispatchEvent(new Event(REPLACE));
  return { total: Object.keys(merged).length, preserved };
}
async function syncOnce(fetcher, choice) {
  const token = validToken();
  if (!token || !owner() || connecting) return;
  const epoch = generation, currentOwner = owner();
  const active = () => generation === epoch && currentOwner === owner();
  set({ status: "syncing", error: "" });
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const remote = await readRemote(token, fetcher);
      if (!active()) return;
      const local = snapshot();
      const unchanged = state.lastFingerprint !== null && await fingerprint(local) === state.lastFingerprint;
      if (!active()) return;
      let plan = planSync(local, remote, state.lastRev, unchanged);
      if (choice === "server") {
        preserve(local);
        plan = { action: "download", data: remote?.data ?? {} };
      }
      if (choice === "local") {
        if (remote) preserve(remote.data);
        plan = { action: "upload", data: local };
      }
      if (plan.action === "conflict") {
        conflictFound();
        return;
      }
      const hash = await fingerprint(plan.data);
      if (!active()) return;
      if (!sameData(snapshot(), local)) {
        pending = true;
        return;
      }
      if (plan.action === "download") replaceLocal(plan.data, LOCAL_ONLY);
      let version = remote?.version ?? null;
      if (plan.action === "upload" && !remote && Object.keys(plan.data).length === 0) {
        set({ status: "synced", error: "", lastRev: null, lastFingerprint: hash, lastSyncedAt: Date.now() });
        return;
      }
      if (plan.action === "upload") {
        version = await writeRemote(token, plan.data, remote?.version ?? null, fetcher);
        if (!active()) return;
        if (version === null) {
          if (choice) {
            conflictFound();
            return;
          }
          continue;
        }
      }
      set({ lastRev: version, lastFingerprint: hash, lastSyncedAt: Date.now(), status: "synced" });
      return;
    }
    conflictFound();
  } catch (e) {
    if (!active()) return;
    if (e instanceof AuthExpired) {
      saveToken(null);
      statusLog.add("auth", e.message);
      set({ status: "reconnect", error: e.message });
    } else {
      const message = e instanceof Error ? e.message : "\uB3D9\uAE30\uD654\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.";
      if (message !== STORAGE_FULL) statusLog.add("sync", message);
      set({ status: "error", error: message });
    }
  }
}
function syncNow(fetcher = fetch, choice) {
  if (running) {
    pending = true;
    return running;
  }
  running = (async () => {
    do {
      pending = false;
      await syncOnce(fetcher, choice);
      choice = void 0;
    } while (pending && !connecting);
  })().finally(() => {
    running = null;
  });
  return running;
}
function resolveConflict(choice) {
  return syncNow(fetch, choice);
}
const guestRecords = () => records(null);
async function importGuest() {
  if (!owner()) return;
  if (!validToken() || state.status !== "synced") throw new Error("\uBA3C\uC800 \uC11C\uBC84\uC640 \uB3D9\uAE30\uD654\uD574 \uC8FC\uC138\uC694.");
  const local = snapshot(), guest = guestRecords();
  const a = local.personal, b = guest.personal;
  if (!validPersonal(b)) throw new Error("\uBCF5\uC0AC\uD560 \uBE44\uB85C\uADF8\uC778 \uAE30\uB85D\uC774 \uC5C6\uC2B5\uB2C8\uB2E4.");
  preserve(local);
  replaceLocal({ personal: { ...b, ...validPersonal(a) ? a : {} } }, LOCAL_ONLY);
  await syncNow();
}
async function connect(credential, fetcher = fetch, expectedOwner) {
  const epoch = ++generation;
  connecting = true;
  const { email, name } = readClaims(credential);
  try {
    const response = session.supported()
      ? await session.exchange(credential, () => generation === epoch)
      : await fetcher(`${API_BASE}/api/v1/me`, { headers: { Authorization: `Bearer ${credential}` } });
    if (response.status === 401) throw new AuthExpired("\uB85C\uADF8\uC778\uC744 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uB2E4\uC2DC \uC5F0\uACB0\uD574 \uC8FC\uC138\uC694.");
    if (!response.ok) throw new Error("\uC11C\uBC84\uC5D0\uC11C \uACC4\uC815\uC744 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uAE30\uB85D\uC740 \uC774 \uBE0C\uB77C\uC6B0\uC800\uC5D0 \uB0A8\uC544 \uC788\uC2B5\uB2C8\uB2E4.");
    const body = await response.json();
    const id = body.data?.userId;
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error("\uACC4\uC815 \uC815\uBCF4\uB97C \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.");
    if (generation !== epoch) return;
    if (expectedOwner && (id !== expectedOwner || owner() !== expectedOwner)) throw new Error("\uAE30\uC874 \uACC4\uC815\uACFC \uC77C\uCE58\uD558\uC9C0 \uC54A\uC2B5\uB2C8\uB2E4. \uB85C\uADF8\uC778 \uD654\uBA74\uC5D0\uC11C \uACC4\uC815\uC744 \uC120\uD0DD\uD574 \uC8FC\uC138\uC694.");
    selectOwner(id);
    stateOwner = id;
    const saved = loadState();
    saveToken(session.supported() ? null : credential);
    set({ ...saved, enabled: true, email, name, status: "syncing", error: "" });
    connecting = false;
    await syncNow(fetcher);
  } catch (e) {
    if (generation !== epoch) return;
    const message = e instanceof Error ? e.message : "\uACC4\uC815\uC744 \uD655\uC778\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4.";
    statusLog.add(e instanceof AuthExpired ? "auth" : "sync", message);
    set({ status: state.enabled ? "reconnect" : "off", error: message });
  } finally {
    if (generation === epoch) connecting = false;
  }
}
function disconnect() {
  session.logout();
  generation++;
  connecting = false;
  saveToken(null);
  selectOwner(null);
  stateOwner = null;
  state = { ...OFF };
  listeners.forEach((l) => l());
}
async function withdraw(opts = {}, fetcher = fetch) {
  const token = validToken();
  if (!token) throw new Error("\uB85C\uADF8\uC778\uC774 \uB9CC\uB8CC\uB418\uC5C8\uC2B5\uB2C8\uB2E4. \uC704\uC5D0\uC11C \uB2E4\uC2DC \uC5F0\uACB0\uD55C \uB4A4 \uD0C8\uD1F4\uD574 \uC8FC\uC138\uC694.");
  const currentOwner = owner();
  const epoch = ++generation;
  connecting = true;
  try {
    await running;
    if (generation !== epoch || currentOwner !== owner()) throw new Error("\uACC4\uC815\uC774 \uBCC0\uACBD\uB418\uC5C8\uC2B5\uB2C8\uB2E4.");
    const res = await session.request(token, RECORD_URL, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }, fetcher);
    if (res.status !== 204) throw new Error("\uD0C8\uD1F4\uD558\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uC7A0\uC2DC \uB4A4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694.");
    if (generation !== epoch || currentOwner !== owner()) return;
    if (opts.clearLocal) {
      preserve(snapshot());
      replaceLocal({}, LOCAL_ONLY);
    }
    localStorage.removeItem(recordPrefix() + CLOUD_KEY);
    disconnect();
  } finally {
    if (generation === epoch) connecting = false;
  }
}
function reloadAccount() {
  generation++;
  stateOwner = owner();
  if (!loadToken()) saveToken(null);
  state = loadState();
  listeners.forEach((l) => l());
}
function startAutoSync(delayMs = 1e3) {
  let timer;
  let stopped = false;
  const restore = async () => {
    if (stopped || connecting || !session.supported() || !session.signal()) return;
    const epoch = generation;
    try {
      const id = await session.restore();
      if (stopped || epoch !== generation || connecting) return;
      if (!id) {
        if (session.signal() === 'off' && owner()) {
          generation++;
          selectOwner(null);
          stateOwner = null;
          state = { ...OFF };
          listeners.forEach(l => l());
        }
        return;
      }
      if (!session.peek(id)) return;
      if (id !== stateOwner || id !== owner() || !state.enabled) {
        generation++;
        stateOwner = id;
        selectOwner(id);
        set({ ...loadState(), enabled:true, status:'syncing', error:'' });
      }
      if (state.status !== 'conflict') await syncNow();
    } catch {
      if (!stopped && generation === epoch && state.enabled && state.status !== 'conflict')
        set({ status:'error', error:'로그인 연결을 다시 시도합니다. 이 기기의 기록은 유지됩니다.' });
    }
  };
  const resume = () => { void restore(); };
  const trigger = () => {
    if (session.supported() && session.signal()) { resume(); return; }
    if (!state.enabled || connecting) return;
    if (!validToken()) return;
    void syncNow();
  };
  const off = onLocalChange(() => {
    if (state.enabled && state.status !== "conflict" && state.status !== "syncing" && validToken()) set({ status: "pending" });
    clearTimeout(timer);
    timer = setTimeout(trigger, delayMs);
  });
  const onStorage = (e) => {
    if (e.key === session.key && session.supported()) {
      generation++;
      connecting = false;
      if (!session.peek(owner()) && owner()) {
        if (session.signal() === "off") selectOwner(null);
        stateOwner = null;
        state = { ...OFF };
        listeners.forEach(l => l());
      }
      resume();
      return;
    }
    if (e.key === OWNER_KEY) { if (session.signal() && !session.peek(owner())) queueMicrotask(resume);
      reloadAccount();
      window.dispatchEvent(new Event(APP + ":replaced"));
      return;
    }
    if (e.key === progressKey()) {
      clearTimeout(timer);
      timer = setTimeout(trigger, delayMs);
    }
  };
  const onFocus = () => {
    if (document.visibilityState !== "visible") return;
    trigger();
  };
  const onStorageError = () => {
    if (state.enabled) set({ status: "error", error: STORAGE_FULL });
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(APP + ":storage-error", onStorageError);
  document.addEventListener("visibilitychange", onFocus);
  const refreshTimer = session.supported() ? setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const token = session.peek(owner());
    if (!token || token.accessUntil <= Date.now()/1000 + 45) resume();
  }, 30000) : undefined;
  window.addEventListener('online', resume);
  onFocus();
  return () => {
    stopped = true;
    clearInterval(refreshTimer);
    window.removeEventListener('online', resume);
    off();
    clearTimeout(timer);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(APP + ":storage-error", onStorageError);
    document.removeEventListener("visibilitychange", onFocus);
  };
}
let loading = null;
function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = GSI_SRC;
    s.async = true;
    s.onload = () => window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error("gsi"));
    s.onerror = () => {
      loading = null;
      reject(new Error("\uAD6C\uAE00 \uB85C\uADF8\uC778 \uB3C4\uAD6C\uB97C \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4. \uB124\uD2B8\uC6CC\uD06C\uB098 \uAD11\uACE0 \uCC28\uB2E8 \uC124\uC815\uC744 \uD655\uC778\uD558\uC138\uC694."));
    };
    document.head.appendChild(s);
  });
  return loading;
}
let initialized = false;
let credentialHandler;
async function renderGoogleButton(el, onCredential) {
  const id = await loadGsi();
  credentialHandler = onCredential;
  if (!initialized) {
    id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => {
      if (r.credential) credentialHandler?.(r.credential);
    } });
    initialized = true;
  }
  if (!el.isConnected) return;
  el.replaceChildren();
  id.renderButton(el, { type: "standard", theme: "outline", size: "large", text: "signin_with", locale: "ko" });
}
export {
  API_BASE,
  AuthExpired,
  GOOGLE_CLIENT_ID,
  LOCAL_ONLY,
  STATUS_LABELS,
  applyImport,
  conflictBackupFile,
  connect,
  disconnect,
  exportBackup,
  getCloud,
  guestRecords,
  importGuest,
  loadGsi,
  loginExpiry,
  mergeData,
  planSync,
  readBackup,
  readClaims,
  readRemote,
  reloadAccount,
  renderGoogleButton,
  resolveConflict,
  sameData,
  snapshot,
  startAutoSync,
  subscribeCloud,
  syncNow,
  withdraw,
  writeRemote
};
