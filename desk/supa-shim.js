/* 데일리 업무 데스크 웹 버전: claude.ai 저장소 대신 Supabase를 쓰도록 window.claude.use()를 흉내 내요.
   화면·계산 코드는 그대로 두고, 저장소 연결만 바꾸는 얇은 층이에요.

   같은 Supabase 프로젝트의 public.docs 를 가계부(gagyebu)와 함께 쓰기 때문에,
   이 앱의 모든 문서 키는 "desk:" 로 시작해요. 가계부 키(settings, cycle-..., archive)와 절대 겹치지 않아요. */
(function () {
  const CFG = window.DESK_CONFIG || {};
  const ready = !!(CFG.url && CFG.anonKey && window.supabase);
  const CLIENT = Math.random().toString(36).slice(2) + Date.now().toString(36); // 이 기기 표시 (내가 쓴 저장은 다시 안 받기)
  const NS = "desk:";                    // 문서 키 접두사 (가계부와 분리)
  const CACHE = "desk-cache:";
  const sb = ready ? window.supabase.createClient(CFG.url, CFG.anonKey, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

  const cacheGet = (n) => { try { const s = localStorage.getItem(CACHE + n); return s ? JSON.parse(s) : undefined; } catch (e) { return undefined; } };
  const cachePut = (n, v) => { try { localStorage.setItem(CACHE + n, JSON.stringify(v)); } catch (e) {} };
  const clearCache = () => { try { Object.keys(localStorage).filter((k) => k.startsWith(CACHE)).forEach((k) => localStorage.removeItem(k)); } catch (e) {} };
  const docName = (path) => NS + String(path).replace(/^\/+/, "").replace(/\/{2,}/g, "/");
  const collPrefix = (name) => NS + String(name).replace(/^\/+/, "") + "/";

  function snapDoc(name, data, fromCache) {
    return { id: name, exists: data !== undefined && data !== null, data: () => data, metadata: { fromCache: !!fromCache, hasPendingWrites: false } };
  }
  function snapQuery(rows) {
    return { docs: rows.map((r) => ({ id: r.id, exists: true, data: () => r.data })), size: rows.length, empty: rows.length === 0 };
  }

  /* ---------- 로그인 화면 ---------- */
  let session = null, resolveUser;
  const userReady = new Promise((r) => (resolveUser = r));
  function loginUI(msg) {
    let ov = document.getElementById("deskLogin");
    if (!ov) {
      ov = document.createElement("div"); ov.id = "deskLogin";
      ov.innerHTML = '<form><h2>데일리 업무 데스크</h2><p class="lg-sub">처음 한 번만 로그인하면 폰·PC가 연동돼요</p>'
        + '<input id="deskEmail" type="email" autocomplete="username" placeholder="이메일" required>'
        + '<input id="deskPw" type="password" autocomplete="current-password" placeholder="비밀번호 (6자 이상)" minlength="6" required>'
        + '<button type="submit" id="deskGo">로그인</button>'
        + '<button type="button" id="deskSignup" class="lg-link">처음이에요 · 계정 만들기</button>'
        + '<p id="deskMsg" class="lg-msg" role="status"></p></form>';
      const st = document.createElement("style");
      st.textContent = '#deskLogin{position:fixed;inset:0;z-index:999;background:var(--side,#FFF6F0);display:grid;place-items:center;padding:24px}'
        + '#deskLogin[hidden]{display:none}'
        + '#deskLogin form{width:100%;max-width:360px;background:#FFFFFF;border:1px solid var(--line,#EDE3DC);border-radius:24px;padding:28px 22px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}'
        + '#deskLogin h2{margin:0;font-size:22px;font-weight:800;color:var(--ink,#292524);letter-spacing:-0.02em}'
        + '#deskLogin .lg-sub{margin:0 0 8px;color:var(--muted,#78716C);font-size:14px}'
        + '#deskLogin input{font:inherit;font-size:16px;padding:14px;border-radius:14px;border:1px solid var(--line,#EDE3DC);background:var(--soft,#FFF9F5);color:var(--ink,#292524)}'
        + '#deskLogin #deskGo{font:inherit;font-size:16px;font-weight:700;padding:14px;border:none;border-radius:14px;background:var(--coral,#D94F48);color:#fff;margin-top:4px;cursor:pointer}'
        + '#deskLogin .lg-link{font:inherit;font-size:14px;border:none;background:none;color:var(--muted,#78716C);padding:8px;text-decoration:underline;cursor:pointer}'
        + '#deskLogin .lg-msg{margin:0;min-height:1.4em;font-size:14px;color:#B3312B}';
      document.head.append(st); document.body.append(ov);
      let signup = false;
      ov.querySelector("#deskSignup").onclick = () => {
        signup = !signup;
        ov.querySelector("#deskGo").textContent = signup ? "계정 만들기" : "로그인";
        ov.querySelector("#deskSignup").textContent = signup ? "이미 계정이 있어요 · 로그인" : "처음이에요 · 계정 만들기";
        ov.querySelector("#deskPw").autocomplete = signup ? "new-password" : "current-password";
      };
      ov.querySelector("form").onsubmit = async (e) => {
        e.preventDefault();
        const email = ov.querySelector("#deskEmail").value.trim(), password = ov.querySelector("#deskPw").value;
        const m = ov.querySelector("#deskMsg"); m.textContent = "잠시만요…";
        const r = signup ? await sb.auth.signUp({ email, password }) : await sb.auth.signInWithPassword({ email, password });
        if (r.error) { m.textContent = signup ? "계정을 만들지 못했어요: " + r.error.message : "이메일이나 비밀번호가 맞지 않아요."; return; }
        if (!r.data.session) { m.textContent = "메일함에서 확인 링크를 누른 뒤 로그인해 주세요."; return; }
        m.textContent = "";
      };
    }
    if (msg) ov.querySelector("#deskMsg").textContent = msg;
    ov.hidden = false;
  }
  function hideLogin() { const ov = document.getElementById("deskLogin"); if (ov) ov.hidden = true; }

  if (sb) {
    sb.auth.onAuthStateChange((ev, s) => {
      if (s && !session) { session = s; hideLogin(); resolveUser(s.user.id); warmExport(); }
      if (ev === "SIGNED_OUT") { clearCache(); location.reload(); }
    });
    const start = () => sb.auth.getSession().then(({ data }) => { if (!data.session) loginUI(); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  } else {
    const n = document.getElementById("notice");
    if (n) { n.hidden = false; n.textContent = "저장소 설정(config.js)을 불러오지 못했습니다."; }
  }

  /* ---------- 저장소 ---------- */
  function readErr(error) {
    const e = new Error(error.message || "write failed");
    e.code = /quota|limit|too large|payload/i.test(error.message || "") ? "quota_exceeded" : "write_failed";
    return e;
  }
  async function upsert(name, obj) {
    const { error } = await sb.from("docs").upsert({ user_id: session ? session.user.id : undefined, name, data: obj, writer: CLIENT, updated_at: new Date().toISOString() });
    if (error) throw readErr(error);
    cachePut(name, obj);
  }
  async function readDoc(name) {
    const { data, error } = await sb.from("docs").select("data").eq("name", name).maybeSingle();
    if (error) throw error;
    const v = data ? data.data : undefined;
    if (v !== undefined) cachePut(name, v);
    return v;
  }
  async function deleteRow(name) {
    const { error } = await sb.from("docs").delete().eq("name", name);
    if (error) throw readErr(error);
    try { localStorage.removeItem(CACHE + name); } catch (e) {}
  }
  async function readCollection(prefix) {
    const { data, error } = await sb.from("docs").select("name,data").like("name", prefix + "%");
    if (error) throw error;
    return (data || []).map((r) => {
      cachePut(r.name, r.data);
      return { id: r.name.slice(prefix.length), data: r.data };
    });
  }

  const cmp = (a, b, op) => {
    const na = typeof a === "number", nb = typeof b === "number";
    const x = na || nb ? Number(a) : String(a ?? ""), y = na || nb ? Number(b) : String(b ?? "");
    switch (op) {
      case "==": return x === y;
      case "!=": return x !== y;
      case ">": return x > y;
      case ">=": return x >= y;
      case "<": return x < y;
      case "<=": return x <= y;
      case "in": return Array.isArray(b) && b.includes(a);
      case "array-contains": return Array.isArray(a) && a.includes(b);
      default: return false;
    }
  };
  function applyQuery(rows, q) {
    let out = rows;
    for (const f of q.filters || []) out = out.filter((r) => {
      const v = r.data ? r.data[f.field] : undefined;
      return cmp(v, f.val, f.op);
    });
    for (const o of (q.order || []).slice().reverse()) {
      out = out.slice().sort((A, B) => {
        const a = A.data ? A.data[o.field] : undefined, b = B.data ? B.data[o.field] : undefined;
        if (a == null && b == null) return 0;
        if (a == null) return 1;
        if (b == null) return -1;
        if (a < b) return o.dir === "desc" ? 1 : -1;
        if (a > b) return o.dir === "desc" ? -1 : 1;
        return 0;
      });
    }
    if (typeof q.limit === "number") out = out.slice(0, q.limit);
    return out;
  }

  /* ---------- 구독 ---------- */
  const collSubs = [];  // {prefix, q, cb, err, sig}
  const docSubs = [];   // {name, cb, err, sig}
  let refreshTimer = null;
  const later = () => { if (!refreshTimer) refreshTimer = setTimeout(() => { refreshTimer = null; refreshAll(); }, 60); };

  async function emitCollection(sub) {
    try {
      const rows = applyQuery(await readCollection(sub.prefix), sub.q);
      const sig = JSON.stringify(rows.map((r) => [r.id, r.data]));
      if (sig === sub.sig) return;
      sub.sig = sig;
      sub.cb(snapQuery(rows));
    } catch (e) { if (sub.err) sub.err(e); }
  }
  async function emitDoc(sub) {
    try {
      const v = await readDoc(sub.name);
      const sig = JSON.stringify(v === undefined ? null : v);
      if (sig === sub.sig) return;
      sub.sig = sig;
      sub.cb(snapDoc(sub.name, v, false));
    } catch (e) { if (sub.err) sub.err(e); }
  }
  function refreshAll() {
    collSubs.forEach(emitCollection);
    docSubs.forEach(emitDoc);
    warmExport();
  }
  function matches(name) {
    return collSubs.filter((s) => name.startsWith(s.prefix)).concat([]).concat(docSubs.filter((s) => s.name === name));
  }

  /* 백업 내보내기는 클릭 즉시 파일을 저장해야 해서(브라우저 보안), 미리 받아 둔 사본을 써요. */
  let exportCache = null;
  async function warmExport() {
    if (!session) return;
    try {
      const { data, error } = await sb.from("docs").select("name,data").like("name", NS + "%");
      if (error) return;
      const docs = {};
      (data || []).forEach((r) => { docs[r.name.slice(NS.length)] = r.data; });
      exportCache = { app: "desk", version: 1, exportedAt: new Date().toISOString(), docs };
    } catch (e) {}
  }

  let channel = null;
  function ensureChannel(uid) {    if (channel) return;
    channel = sb.channel("desk-docs-" + uid)
      .on("postgres_changes", { event: "*", schema: "public", table: "docs", filter: "user_id=eq." + uid }, (p) => {
        const row = (p.new && p.new.name) ? p.new : (p.old && p.old.name ? p.old : null);
        if (!row || !row.name || !row.name.startsWith(NS)) return;
        if (p.new && p.new.writer === CLIENT) return;   // 이 기기가 쓴 건 따로 반영
        later();
      }).subscribe();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && session && (collSubs.length || docSubs.length)) later();
  });

  /* ---------- db 객체 ---------- */
  function collectionRef(name, q) {
    const prefix = collPrefix(name);
    q = q || {};
    const sub = (cb, onErr) => {
      const s = { prefix, q, cb, err: onErr, sig: null };
      collSubs.push(s);
      readCollection(prefix).then((rows) => {
        const picked = applyQuery(rows, q);
        s.sig = JSON.stringify(picked.map((r) => [r.id, r.data]));
        cb(snapQuery(picked));
      }).catch((e) => { if (onErr) onErr(e); });
      if (session) ensureChannel(session.user.id);
      return () => { const i = collSubs.indexOf(s); if (i >= 0) collSubs.splice(i, 1); };
    };
    const api = {
      where(field, op, val) { return collectionRef(name, { ...q, filters: [...(q.filters || []), { field, op, val }] }); },
      orderBy(field, dir) { return collectionRef(name, { ...q, order: [...(q.order || []), { field, dir: dir || "asc" }] }); },
      limit(n) { return collectionRef(name, { ...q, limit: n }); },
      onSnapshot: sub,
      async get() { return snapQuery(applyQuery(await readCollection(prefix), q)); },
      doc(id) { return docRef(prefix + (id || newId())); },
      async add(obj) { const id = newId(); await upsert(prefix + id, obj); later(); return { id }; }
    };
    return api;
  }
  function docRef(name) {
    return {
      id: name.slice(name.lastIndexOf("/") + 1),
      async set(obj) { await upsert(name, obj); later(); },
      async update(patch) { const cur = await readDoc(name); await upsert(name, { ...(cur || {}), ...patch }); later(); },
      async delete() { await deleteRow(name); later(); },
      async get() { return snapDoc(name, await readDoc(name), false); },
      onSnapshot(cb, onErr) {
        const s = { name, cb, err: onErr, sig: null };
        docSubs.push(s);
        const c = cacheGet(name);
        if (c !== undefined) setTimeout(() => { s.sig = JSON.stringify(c); cb(snapDoc(name, c, true)); }, 0);
        readDoc(name).then((v) => {
          const sig = JSON.stringify(v === undefined ? null : v);
          if (sig === s.sig) return;
          s.sig = sig;
          cb(snapDoc(name, v, false));
        }).catch((e) => { if (onErr) onErr(e); });
        if (session) ensureChannel(session.user.id);
        return () => { const i = docSubs.indexOf(s); if (i >= 0) docSubs.splice(i, 1); };
      }
    };
  }
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  /* ---------- 파일 저장 (백업) ---------- */
  const downloads = {
    async save({ filename, data }) {
      const file = new File([data], filename, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file] }); return; }
        catch (e) { if (e && e.name === "AbortError") { const x = new Error("declined"); x.code = "declined"; throw x; } }
      }
      const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = filename;
      document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
  };

  /* ---------- 전체 백업 (JSON 내보내기·불러오기) ---------- */
  async function exportAll() {
    await warmExport();
    if (!exportCache) throw new Error("내보낼 자료를 불러오지 못했어요");
    return exportCache;
  }
  async function importAll(obj) {
    if (!obj || obj.app !== "desk" || !obj.docs || typeof obj.docs !== "object") { const e = new Error("백업 파일 형식이 아니에요"); e.code = "bad_format"; throw e; }
    const entries = Object.entries(obj.docs).filter(([k]) => k && !k.startsWith(NS));
    let n = 0;
    for (let i = 0; i < entries.length; i += 100) {
      const chunk = entries.slice(i, i + 100).map(([k, v]) => ({ user_id: session.user.id, name: NS + k, data: v, writer: CLIENT, updated_at: new Date().toISOString() }));
      const { error } = await sb.from("docs").upsert(chunk);
      if (error) throw readErr(error);
      n += chunk.length;
    }
    later();
    await warmExport();
    return n;
  }

  window.deskSignOut = () => sb && sb.auth.signOut();
  window.deskBackup = { exportAll, importAll, cached: () => exportCache };
  window.claude = {
    async use(name) {
      if (name === "downloads") return downloads;
      if (!sb) throw new Error("not configured");
      const uid = await userReady;
  if (name === "db") return { doc: (p) => docRef(docName(p)), collection: (n) => collectionRef(n) };
      if (name === "user") return {
        id: async () => uid,
        isOwner: async () => true,
        me: async () => { const u = (session && session.user) || {}; const m = u.user_metadata || {}; return { name: m.name || m.full_name || "" }; }
      };
      throw new Error("unknown capability " + name);
    }
  };
})();
