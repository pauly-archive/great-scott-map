const now = () => Math.floor(Date.now() / 1e3);
const hex = (a) => Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
const fresh = () => "pr_" + hex(crypto.getRandomValues(new Uint8Array(32)));
const unavailable = () => new Error("로그인 서버나 브라우저 저장소에 연결할 수 없습니다.");
const changed = () => new Error("로그인 계정이 바뀌었습니다.");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export function createSession(base) {
  const key = "pauly:session:v1:" + base;
  let access;
  let previous;
  let opening;
  const supported = () => typeof indexedDB !== "undefined";
  function open() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const r = indexedDB.open(key, 1);
        r.onupgradeneeded = () => r.result.createObjectStore("state");
        r.onerror = () => {
          opening = void 0;
          reject(unavailable());
        };
        r.onsuccess = () => {
          r.result.onversionchange = () => {
            r.result.close();
            opening = void 0;
          };
          resolve(r.result);
        };
      });
    }
    return opening;
  }
  async function transaction(name, update) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("state", "readwrite");
      const store = tx.objectStore("state");
      const r = store.get(name);
      let result;
      r.onsuccess = () => {
        try {
          result = update(r.result);
          if (result) store.put(result, name);
          else store.delete(name);
        } catch {
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(unavailable());
    });
  }
  const edit = (fn) => transaction("auth", (value) => {
    const state = value ?? { revoked: [] };
    fn(state);
    return state;
  });
  async function locked(fn) {
    if (navigator.locks) return navigator.locks.request(key, fn);
    const id = crypto.randomUUID();
    for (let i = 0; i < 200; i++) {
      const lease = await transaction("lease", (old) => old && old.until > now() ? old : { id, until: now() + 60 });
      if (lease?.id === id) {
        try {
          return await fn();
        } finally {
          await transaction("lease", (old) => old?.id === id ? void 0 : old);
        }
      }
      await sleep(100);
    }
    throw unavailable();
  }
  function post(path, token, nextToken) {
    return fetch(base + "/api/v1/auth/" + path, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12e3),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: nextToken ? JSON.stringify({ nextToken }) : void 0
    });
  }
  async function grant(r) {
    if (!r.ok) throw unavailable();
    const data = (await r.json()).data;
    if (!data || !/^[a-zA-Z0-9_-]{1,100}$/.test(data.userId) || !/^pa_[a-f0-9]{64}$/.test(data.accessToken) || !Number.isSafeInteger(data.accessUntil) || !Number.isSafeInteger(data.expires) || data.accessUntil > data.expires) throw unavailable();
    return data;
  }
  const signal = () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  function retire(state) {
    if (state.current) state.revoked.push(state.current);
    delete state.current;
  }
  async function drain() {
    const entries = (await edit((s) => {
      if (signal() === "off") retire(s);
      s.revoked = s.revoked.filter((x) => x.expires > now());
    }))?.revoked ?? [];
    for (const entry of entries) {
      const res = await post("logout", entry.refreshToken).catch(() => null);
      if (!res?.ok && res?.status !== 401) break;
      await edit((s) => {
        s.revoked = s.revoked.filter((x) => x.id !== entry.id);
      });
    }
  }
  async function exchange(credential, valid, subject) {
    return locked(async () => {
      const old = signal();
      const res = await post("exchange", credential);
      if (!res.ok) return res;
      const g = await grant(res);
      if (!g.refreshToken || !/^pr_[a-f0-9]{64}$/.test(g.refreshToken)) throw unavailable();
      const entry = { id: crypto.randomUUID(), userId: g.userId, refreshToken: g.refreshToken, expires: g.expires, subject };
      if (!valid() || signal() !== old) {
        await edit((s) => s.revoked.push(entry));
        void drain().catch(() => {
        });
        throw changed();
      }
      await edit((s) => {
        retire(s);
        s.current = entry;
      });
      if (!valid() || signal() !== old) {
        await edit((s) => {
          if (s.current?.id === entry.id) retire(s);
        });
        void drain().catch(() => {
        });
        throw changed();
      }
      localStorage.setItem(key, entry.id);
      previous = void 0;
      access = { id: entry.id, accessToken: g.accessToken, userId: g.userId, accessUntil: g.accessUntil, expires: g.expires, subject };
      void drain().catch(() => {
      });
      return Response.json({ data: { userId: g.userId } });
    });
  }
  async function renew(force = false) {
    const entry = (await edit(() => {
    }))?.current;
    if (!entry || signal() !== entry.id) {
      access = void 0;
      return null;
    }
    if (!force && access?.id === entry.id && access.accessUntil > now() + 45) return access;
    if (entry.expires > now()) {
      const next = entry.pending || fresh();
      if (!entry.pending) await edit((s) => {
        if (s.current?.id !== entry.id || s.current.refreshToken !== entry.refreshToken) throw changed();
        s.current.pending = next;
      });
      const attempts = entry.pending ? [[next, fresh()], [entry.refreshToken, next]] : [[entry.refreshToken, next]];
      for (const [token, replacement] of attempts) {
        if (signal() !== entry.id) throw changed();
        const r = await post("refresh", token, replacement);
        if (r.status === 401) continue;
        if (r.status === 409) throw unavailable();
        const g = await grant(r);
        if (g.userId !== entry.userId || g.expires !== entry.expires || signal() !== entry.id) throw changed();
        await edit((s) => {
          if (s.current?.id !== entry.id || s.current.refreshToken !== entry.refreshToken) throw changed();
          s.current.refreshToken = replacement;
          delete s.current.pending;
        });
        if (signal() !== entry.id) throw changed();
        previous = access?.id === entry.id ? access.accessToken : void 0;
        access = { ...g, id: entry.id, subject: entry.subject };
        return access;
      }
    }
    access = void 0;
    if (signal() === entry.id) localStorage.setItem(key, "off");
    await edit((s) => {
      if (s.current?.id === entry.id) delete s.current;
    });
    return null;
  }
  function peek(user) {
    return access && access.userId === user && access.expires > now() && signal() === access.id ? access : void 0;
  }
  async function request(token, url, init, fetcher) {
    if (!token.startsWith("pa_")) return fetcher(url, init);
    const id = access?.id;
    if (!id || token !== access?.accessToken && token !== previous) throw changed();
    return locked(async () => {
      for (const retry of [false, true]) {
        if (signal() !== id) throw changed();
        const current = await renew(retry);
        if (!current) return new Response(null, { status: 401 });
        if (current.id !== id) throw changed();
        const headers = new Headers(init.headers);
        headers.set("Authorization", "Bearer " + current.accessToken);
        const res = await fetcher(url, { ...init, headers, redirect: "error", signal: AbortSignal.timeout(2e4) });
        if (signal() !== id) throw changed();
        if (res.status !== 401 || retry) return res;
      }
      throw unavailable();
    });
  }
  function logout() {
    access = void 0;
    if (!supported()) return;
    previous = void 0;
    try {
      localStorage.setItem(key, "off");
    } catch {
      void edit(retire).catch(() => {
      });
    }
    void locked(drain).catch(() => {
    });
  }
  return {
    supported,
    exchange,
    peek,
    logout,
    request,
    key,
    signal,
    restore: () => locked(async () => {
      await drain();
      return (await renew())?.userId ?? null;
    })
  };
}
