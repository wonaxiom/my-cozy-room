// =============================================================
// tests/fake-supabase.js — 점검용 가짜 로그인 서버 (tests/check.js가 진짜 Supabase 대신 끼워 넣음)
// 게임 저장(game_saves)과 접속 기기(play_sessions)는 점검 스크립트(window.__srv)가 기억하고,
// 나머지 표와 함수는 빈 결과를 돌려줍니다. 게임에서는 쓰지 않습니다.
// =============================================================
(() => {
  const UID = "11111111-2222-3333-4444-555555555555";
  const user = { id: UID, email: "t@example.com", user_metadata: { full_name: "테스트" } };
  const listeners = [];
  window.__fire = (table, row) => { for (const l of listeners) if (l.table === table) l.cb({ new: row }); };
  function builder(table) {
    const q = { table, action: "select", filters: {}, single: false, payload: null };
    const b = {
      select() { return b; }, eq(k, v) { q.filters[k] = v; return b; }, in() { return b; }, is() { return b; },
      order() { return b; }, limit() { return b; }, neq() { return b; }, gte() { return b; }, or() { return b; },
      maybeSingle() { q.single = true; return b; }, single() { q.single = true; return b; },
      upsert(p) { q.action = "upsert"; q.payload = p; return b; }, insert(p) { q.action = "insert"; q.payload = p; return b; },
      update(p) { q.action = "update"; q.payload = p; return b; }, delete() { q.action = "delete"; return b; },
      then(res, rej) {
        const real = table === "game_saves" || table === "play_sessions";
        const p = real ? window.__srv(q) : Promise.resolve({ data: q.single ? null : [], error: null });
        return p.then(res, rej);
      },
    };
    return b;
  }
  function channel() {
    const ch = {
      on(type, filter, cb) { if (type === "postgres_changes") listeners.push({ table: filter.table, cb }); return ch; },
      subscribe(cb) { if (cb) setTimeout(() => cb("SUBSCRIBED"), 0); return ch; },
      track() { return Promise.resolve(); }, untrack() { return Promise.resolve(); },
      presenceState() { return {}; }, send() { return Promise.resolve(); },
    };
    return ch;
  }
  window.supabase = {
    createClient() {
      return {
        auth: {
          getSession: async () => ({ data: { session: { user } } }),
          onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; },
          signOut: async () => ({}), signInWithOAuth: async () => ({}),
        },
        from: builder,
        rpc: (name, args) => name === "claim_play_session" || name === "ensure_profile"
          ? window.__srv({ rpc: name, args }) : Promise.resolve({ data: null, error: null }),
        channel, removeChannel() {},
      };
    },
  };
})();
