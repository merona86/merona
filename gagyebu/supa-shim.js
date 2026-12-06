/* 가계부 앱 버전: claude.ai 저장소 대신 Supabase를 쓰도록 window.claude.use()를 흉내 내요.
   화면·계산 코드는 그대로 두고, 저장소 연결만 바꾸는 얇은 층이에요. */
(function(){
  const CFG = window.GAGYEBU_CONFIG || {};
  const ready = !!(CFG.url && CFG.anonKey && window.supabase);
  const CLIENT = Math.random().toString(36).slice(2) + Date.now().toString(36);   // 이 기기 표시 (내가 쓴 저장은 다시 안 받기)
  const CACHE = "gagyebu-cache:";
  const sb = ready ? window.supabase.createClient(CFG.url, CFG.anonKey, {auth:{persistSession:true, autoRefreshToken:true}}) : null;

  const cacheGet = n => { try { const s = localStorage.getItem(CACHE+n); return s ? JSON.parse(s) : undefined; } catch(e){ return undefined; } };
  const cachePut = (n, v) => { try { localStorage.setItem(CACHE+n, JSON.stringify(v)); } catch(e){} };
  const snap = (id, data, fromCache) => ({ id, exists: data !== undefined && data !== null, data: () => data, metadata: {fromCache: !!fromCache, hasPendingWrites: false} });
  const nameOf = path => String(path).split("/").pop();

  /* ---------- 로그인 화면 ---------- */
  let session = null, resolveUser;
  const userReady = new Promise(r => resolveUser = r);
  function loginUI(msg){
    let ov = document.getElementById("gbLogin");
    if (!ov){
      ov = document.createElement("div"); ov.id = "gbLogin";
      ov.innerHTML = '<form><h2>가계부</h2><p class="lg-sub">처음 한 번만 로그인하면 폰·PC가 연동돼요</p>'
        + '<input id="gbEmail" type="email" autocomplete="username" placeholder="이메일" required>'
        + '<input id="gbPw" type="password" autocomplete="current-password" placeholder="비밀번호 (6자 이상)" minlength="6" required>'
        + '<button type="submit" id="gbGo">로그인</button>'
        + '<button type="button" id="gbSignup" class="lg-link">처음이에요 · 계정 만들기</button>'
        + '<p id="gbMsg" class="lg-msg" role="status"></p></form>';
      const st = document.createElement("style");
      st.textContent = '#gbLogin{position:fixed;inset:0;z-index:999;background:var(--bg,#F2F4F6);display:grid;place-items:center;padding:24px}#gbLogin[hidden]{display:none}'
        + '#gbLogin form{width:100%;max-width:360px;background:var(--surface,#fff);border-radius:24px;padding:28px 22px;display:flex;flex-direction:column;gap:10px}'
        + '#gbLogin h2{margin:0;font-size:24px;font-weight:800;color:var(--ink,#191F28)}'
        + '#gbLogin .lg-sub{margin:0 0 8px;color:var(--muted,#6B7684);font-size:14px}'
        + '#gbLogin input{font:inherit;font-size:16px;padding:14px;border-radius:14px;border:1px solid var(--line,#E5E8EB);background:var(--fill,#F9FAFB);color:var(--ink,#191F28)}'
        + '#gbLogin #gbGo{font:inherit;font-size:16px;font-weight:700;padding:14px;border:none;border-radius:14px;background:#3182F6;color:#fff;margin-top:4px}'
        + '#gbLogin .lg-link{font:inherit;font-size:14px;border:none;background:none;color:var(--muted,#6B7684);padding:8px;text-decoration:underline}'
        + '#gbLogin .lg-msg{margin:0;min-height:1.4em;font-size:14px;color:#F04452}';
      document.head.append(st); document.body.append(ov);
      let signup = false;
      ov.querySelector("#gbSignup").onclick = () => {
        signup = !signup;
        ov.querySelector("#gbGo").textContent = signup ? "계정 만들기" : "로그인";
        ov.querySelector("#gbSignup").textContent = signup ? "이미 계정이 있어요 · 로그인" : "처음이에요 · 계정 만들기";
        ov.querySelector("#gbPw").autocomplete = signup ? "new-password" : "current-password";
      };
      ov.querySelector("form").onsubmit = async e => {
        e.preventDefault();
        const email = ov.querySelector("#gbEmail").value.trim(), password = ov.querySelector("#gbPw").value;
        const m = ov.querySelector("#gbMsg"); m.textContent = "잠시만요…";
        const r = signup ? await sb.auth.signUp({email, password}) : await sb.auth.signInWithPassword({email, password});
        if (r.error){ m.textContent = signup ? "계정을 만들지 못했어요: " + r.error.message : "이메일이나 비밀번호가 맞지 않아요."; return; }
        if (!r.data.session){ m.textContent = "메일함에서 확인 링크를 누른 뒤 로그인해 주세요."; return; }
        m.textContent = "";
      };
    }
    if (msg) ov.querySelector("#gbMsg").textContent = msg;
    ov.hidden = false;
  }
  function hideLogin(){ const ov = document.getElementById("gbLogin"); if (ov) ov.hidden = true; }

  if (sb){
    sb.auth.onAuthStateChange((ev, s) => {
      if (s && !session){ session = s; hideLogin(); resolveUser(s.user.id); }
      if (ev === "SIGNED_OUT"){ try { Object.keys(localStorage).filter(k=>k.startsWith(CACHE)).forEach(k=>localStorage.removeItem(k)); } catch(e){} location.reload(); }
    });
    const start = () => sb.auth.getSession().then(({data}) => { if (!data.session) loginUI(); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  }

  /* ---------- 저장소 (db.doc / collection, onSnapshot) ---------- */
  const listeners = {};   // name -> Set(cb)
  let channel = null;
  function emit(name, data, fromCache){ (listeners[name]||[]).forEach(cb => { try { cb(snap(name, data, fromCache)); } catch(e){} }); }
  async function fetchOne(name){
    const {data, error} = await sb.from("docs").select("data").eq("name", name).maybeSingle();
    if (error) throw error;
    const v = data ? data.data : undefined;
    if (v !== undefined) cachePut(name, v);
    return v;
  }
  function ensureChannel(uid){
    if (channel) return;
    channel = sb.channel("docs-" + uid)
      .on("postgres_changes", {event:"*", schema:"public", table:"docs", filter:"user_id=eq."+uid}, p => {
        const row = p.new && p.new.name ? p.new : null;
        if (!row || row.writer === CLIENT) return;      // 이 기기가 쓴 건 무시
        cachePut(row.name, row.data); emit(row.name, row.data, false);
      }).subscribe();
  }
  // 앱을 다시 열었을 때(백그라운드 → 화면) 최신 내용 다시 받기
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !session) return;
    Object.keys(listeners).forEach(n => { if (listeners[n].size) fetchOne(n).then(v => emit(n, v, false)).catch(()=>{}); });
  });

  function makeDb(uid){
    return {
      doc(path){
        const name = nameOf(path);
        return {
          async set(obj){
            const {error} = await sb.from("docs").upsert({user_id: uid, name, data: obj, writer: CLIENT, updated_at: new Date().toISOString()});
            if (error){ const e = new Error(error.message); e.code = /quota|limit|too large/i.test(error.message) ? "quota_exceeded" : "write_failed"; throw e; }
            cachePut(name, obj);
          },
          async get(){ return snap(name, await fetchOne(name), false); },
          onSnapshot(cb, onErr){
            (listeners[name] = listeners[name] || new Set()).add(cb);
            const c = cacheGet(name); if (c !== undefined) setTimeout(() => cb(snap(name, c, true)), 0);
            ensureChannel(uid);
            fetchOne(name).then(v => cb(snap(name, v, false))).catch(e => { if (onErr) onErr(e); });
            return () => listeners[name] && listeners[name].delete(cb);
          }
        };
      },
      collection(){
        return { async get(){
          const {data, error} = await sb.from("docs").select("name,data");
          if (error) throw error;
          return { docs: (data||[]).map(r => ({ id: r.name, exists: true, data: () => r.data })) };
        } };
      }
    };
  }

  /* ---------- 파일 저장 (백업) ---------- */
  const downloads = {
    async save({filename, data}){
      const file = new File([data], filename, {type: "application/json"});
      if (navigator.canShare && navigator.canShare({files:[file]})){
        try { await navigator.share({files:[file]}); return; }
        catch(e){ if (e && e.name === "AbortError"){ const x = new Error("declined"); x.code = "declined"; throw x; } }
      }
      const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = filename;
      document.body.append(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
  };

  window.gagyebuSignOut = () => sb && sb.auth.signOut();
  window.claude = {
    async use(name){
      if (name === "downloads") return downloads;
      if (!sb) throw new Error("not configured");
      const uid = await userReady;
      if (name === "db") return makeDb(uid);
      if (name === "user") return { id: async () => uid };
      throw new Error("unknown capability " + name);
    }
  };
})();
