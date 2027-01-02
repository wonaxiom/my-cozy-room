// =============================================================
// friends.js — 친구 (요청, 목록, 방 구경, 하트, 방명록, 선물, 우편함, 채팅)
// 누가 무엇을 볼 수 있는지는 데이터베이스 규칙(RLS)이 지킵니다.
//   - 방명록: 쓴 사람과 방 주인만
//   - 채팅: 보낸 사람과 받은 사람만
//   - 친구 방: 친구만 (할 일, 코인, 보관함은 공개하지 않음)
// =============================================================

const HEART_COINS = 10;              // 하트 하나에 받는 코인
const GIFT_MAX_COINS = 1000;         // 한 번에 선물할 수 있는 최대 코인
const ONLINE_MS = 2 * 60 * 1000;     // 이 시간 안에 저장했으면 "접속 중"
const POLL_MS = 20000;               // 실시간 알림이 끊겼을 때를 대비해 확인하는 간격
const CHAT_POLL_MS = 4000;           // 대화창을 열어 둔 동안 확인하는 간격

// 일반 이모지: 고르면 입력창에 글자로 들어감
const CHAT_EMOJI = [
  "😀", "😄", "😆", "😂", "🤣", "😊", "🥰", "😍", "😘", "😋", "😜", "😎",
  "🤗", "🤔", "😮", "😴", "😢", "😭", "🥺", "😡", "😱", "🥳", "😅", "🙄",
  "👍", "👏", "🙏", "👋", "✌️", "💪", "❤️", "🧡", "💛", "💚", "💙", "💜",
  "💖", "✨", "🔥", "🎉", "🎂", "🎁", "☕", "🍰", "🌸", "🌈", "🐱", "🐶",
];
// 움직이는 이모티콘: Google Noto Animated Emoji (CC BY 4.0)
// 메시지에는 [e:코드]만 저장하고, 화면에 그릴 때 움직이는 그림으로 바꿈
const CHAT_ANIM = [
  "1f600", "1f604", "1f606", "1f602", "1f923", "1f60a", "1f970", "1f60d",
  "1f929", "1f618", "1f60b", "1f61c", "1f917", "1f914", "1f92d", "1f60e",
  "1f634", "1f971", "1f622", "1f62d", "1f97a", "1f621", "1f631", "1f973",
  "1f44d", "1f44f", "1f64f", "1f44b", "2764_fe0f", "1f496", "2728", "1f525",
  "1f389", "1f382", "1f381", "2615", "1f339", "1f308", "1f431", "1f415",
];
const CHAT_ANIM_URL = (code) => `https://fonts.gstatic.com/s/e/notoemoji/latest/${code}/512.webp`;
// 몽글 이모티콘: 직접 만든 움직이는 그림 (img/emoji/아이디.webp). 메시지에는 [c:아이디]만 저장
const CHAT_MONGGLE = [
  { id: "monggle-hi", name: "안녕" },
  { id: "monggle-love", name: "좋아" },
  { id: "monggle-laugh", name: "웃음" },
  { id: "monggle-thanks", name: "고마워" },
  { id: "monggle-best", name: "최고" },
  { id: "monggle-cheer", name: "응원" },
  { id: "monggle-sad", name: "슬픔" },
  { id: "monggle-sleepy", name: "졸림" },
  { id: "monggle-wow", name: "놀람" },
  { id: "monggle-party", name: "축하" },
];

const Friends = (() => {
  let chatWin = null;   // 대화를 옮겨 놓은 새 창 (PC)
  let panelHome = null; // 새 창으로 옮기기 전 친구 창의 자리
  // 작은 창(항상 위)으로 옮겨진 화면에서도 찾을 수 있게: 원래 창에 없으면 방 화면(app) 안에서 찾음
  // 대화를 새 창으로 옮겼으면 그 창에서도 찾음
  const $ = (id) => document.getElementById(id) || app.querySelector("#" + id) || (chatWin && chatWin.document.getElementById(id));
  const panel = $("friends");
  const bodyEl = $("friends-body");
  const pill = $("friends-pill");
  const badge = $("friends-badge");
  const mailPill = $("mail-pill");
  const mailPanel = $("mail-panel");

  let db = null;        // Supabase 연결
  let me = null;        // 로그인한 사용자
  let channel = null;   // 실시간 알림
  let pollTimer = null;
  let chatTimer = null;
  let view = "list";    // list / requests / guestbook / chat / gift / visitbook
  let target = null;    // 대화·선물 상대 { id, name }
  let found = null;     // 고유번호로 찾은 사람
  let homeCh = null;    // 내 방 채널 (누가 놀러 왔는지)
  let awayCh = null;    // 놀러 간 친구 방 채널

  const st = {
    rows: [],       // 친구 관계 (요청 포함)
    names: {},      // 사용자 id → 이름
    snaps: {},      // 사용자 id → 공개 방 정보
    unread: {},     // 사용자 id → 안 읽은 메시지 수
    newGuest: 0,    // 아직 안 본 방명록 수
    messages: [],   // 열려 있는 대화
    book: [],       // 보고 있는 방명록
    mail: [],       // 우편함 (받은 선물)
  };

  // ---- 작은 도우미 ----
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function btn(label, onClick, cls) {
    const b = el("button", cls, label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  const other = (row) => (row.from_id === me.id ? row.to_id : row.from_id);
  const nameOf = (id) => st.names[id] || "알 수 없음";
  const kstDay = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

  function ago(ms) {
    const m = Math.floor(ms / 60000);
    if (m < 60) return `${Math.max(1, m)}분 전`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}시간 전`;
    return `${Math.floor(h / 24)}일 전`;
  }

  const charOf = (code) => String.fromCodePoint(...code.split("_").map((h) => parseInt(h, 16)));
  // 이모티콘 메시지면 { src: 그림 주소, text: 그림 대신 쓸 글자, label: 알림 글 }, 아니면 null
  function stickerOf(body) {
    const m = /^\[(e|c):([0-9a-z_-]+)\]$/.exec(body || "");
    if (!m) return null;
    if (m[1] === "e" && CHAT_ANIM.includes(m[2])) {
      const ch = charOf(m[2]);
      return { src: CHAT_ANIM_URL(m[2]), text: ch, label: `${ch} (움직이는 이모티콘)` };
    }
    const mg = m[1] === "c" && CHAT_MONGGLE.find((x) => x.id === m[2]);
    if (mg) return { src: `img/emoji/${mg.id}.webp`, text: `몽글 '${mg.name}'`, label: `몽글 '${mg.name}' 이모티콘` };
    return null;
  }
  // 알림에 보일 짧은 내용
  function previewOf(body) {
    const s = stickerOf(body);
    if (s) return s.label;
    return body.length > 30 ? body.slice(0, 30) + "…" : body;
  }

  function timeText(iso) {
    const d = new Date(iso);
    const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const today = new Date().toDateString() === d.toDateString();
    return today ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
  }

  function avatar(id) {
    const snap = st.snaps[id];
    const look = (snap && snap.data && snap.data.look) || {};
    const c = makeHeroPreview(look);
    c.className = "friend-avatar";
    return c;
  }

  function statusOf(id) {
    const snap = st.snaps[id];
    if (!snap) return "아직 방이 없어요";
    const age = Date.now() - new Date(snap.updated_at).getTime();
    const t = snap.data && snap.data.timer;
    if (age < ONLINE_MS) return t && t.endAt > Date.now() ? "집중 중" : "접속 중";
    return `${ago(age)} 접속`;
  }

  // ---- 실시간 접속 (누가 어느 방에 있는지) ----
  // 방마다 채널(room-방주인id)이 있고, 방 주인과 그 친구만 들어올 수 있습니다. (데이터베이스 규칙)
  const mySave = () => ownSave || save; // 구경 중이어도 내 정보
  const myName = () => (mySave().profile && mySave().profile.name) || "친구";

  function roomChannel(ownerId) {
    return db.channel(`room-${ownerId}`, {
      config: { private: true, broadcast: { self: false }, presence: { key: me.id } },
    });
  }

  function peopleOf(ch) {
    return Object.values(ch.presenceState()).map((list) => list[0]).filter(Boolean);
  }

  function send(ch, payload) {
    if (ch) ch.send({ type: "broadcast", event: "move", payload });
  }

  // 내 방: 놀러 온 친구를 내 화면에 보여주고, 내 캐릭터 움직임을 알려줌
  function joinHome() {
    if (!db.channel) return;
    const ch = roomChannel(me.id);
    homeCh = ch;
    ch.on("presence", { event: "sync" }, () => {
      setWalkers(me.id, peopleOf(ch).filter((p) => p.role === "visitor" && p.id !== me.id));
    });
    ch.on("presence", { event: "join" }, ({ newPresences }) => {
      for (const p of newPresences || []) {
        if (p.role !== "visitor" || p.id === me.id) continue;
        notify(`${p.name}님이 놀러 왔어요.`);
        if (!visiting) send(ch, Object.assign({ kind: "hero" }, moveState(hero))); // 지금 내 캐릭터 위치
      }
    });
    ch.on("presence", { event: "leave" }, ({ leftPresences }) => {
      for (const p of leftPresences || []) if (p.role === "visitor" && p.id !== me.id) toast(`${p.name}님이 돌아갔어요.`);
    });
    ch.on("broadcast", { event: "move" }, ({ payload }) => {
      if (payload && payload.kind === "guest" && payload.id !== me.id) moveWalker(payload.id, payload);
    });
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED") ch.track({ role: "owner", id: me.id, name: myName() });
    });
    Net.onHeroMove = (m) => send(homeCh, Object.assign({ kind: "hero" }, m));
  }

  // 친구 방: 방 주인이 접속해 있으면 주인 캐릭터의 실제 움직임을 따라가고, 다른 방문자도 보여줌
  let ownerOnline = false;
  function joinAway(friend, roomId) {
    leaveAway();
    if (!db.channel) return;
    const ch = roomChannel(friend.id);
    awayCh = ch;
    ch.on("presence", { event: "sync" }, () => {
      const people = peopleOf(ch);
      setOwnerOnline(people.some((p) => p.role === "owner" && p.id === friend.id));
      setWalkers(friend.id, people.filter((p) => p.role === "visitor" && p.id !== me.id));
    });
    ch.on("presence", { event: "join" }, ({ newPresences }) => {
      // 누가 새로 들어오면 내 캐릭터 위치를 알려서 화면을 맞춤
      if ((newPresences || []).some((p) => p.id !== me.id)) send(ch, Object.assign({ kind: "guest", id: me.id }, moveState(guest)));
    });
    ch.on("broadcast", { event: "move" }, ({ payload }) => {
      if (!payload) return;
      if (payload.kind === "hero") { if (heroLive()) applyMove(hero, payload); }
      else if (payload.kind === "guest" && payload.id !== me.id) moveWalker(payload.id, payload);
    });
    ch.subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      ch.track({ role: "visitor", id: me.id, name: myName(), look: mySave().look, roomId });
      send(ch, Object.assign({ kind: "guest", id: me.id }, moveState(guest)));
    });
    Net.onGuestMove = (m) => send(awayCh, Object.assign({ kind: "guest", id: me.id }, m));
    setOwnerOnline(false);
  }

  // 친구 캐릭터의 실제 움직임은 친구가 지금 있는 방(처음 들어온 방)을 볼 때만 따라감
  const heroLive = () => ownerOnline && visiting && room.id === visiting.home;

  // 구경 중 다른 방으로: 내 위치(방)를 다시 알리고, 다른 방문자는 같은 방에 있는 사람만 보임
  function changeAwayRoom(roomId) {
    setHeroRemote(heroLive());
    if (!awayCh) return;
    awayCh.track({ role: "visitor", id: me.id, name: myName(), look: mySave().look, roomId });
    send(awayCh, Object.assign({ kind: "guest", id: me.id }, moveState(guest)));
  }

  function setOwnerOnline(on) {
    ownerOnline = on;
    setHeroRemote(heroLive());
    if (!visiting) return;
    $("visit-status").textContent = on ? `${visiting.name}님이 방에 있어요` : `${visiting.name}님은 지금 자리에 없어요`;
  }

  function leaveAway() {
    if (awayCh && db) {
      awayCh.untrack();
      db.removeChannel(awayCh);
    }
    awayCh = null;
    Net.onGuestMove = null;
    setHeroRemote(false);
    if (visiting) clearWalkers(visiting.id);
  }

  // ---- 시작 / 종료 ----
  async function start(client, user) {
    db = client;
    me = user;
    pill.hidden = false;
    mailPill.hidden = false;
    await refresh();
    await claim();
    subscribe();
    joinHome();
    clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
      await refresh();
      await claim();
    }, POLL_MS);
    publish();
  }

  function stop() {
    leaveAway();
    if (homeCh && db) {
      homeCh.untrack();
      db.removeChannel(homeCh);
    }
    homeCh = null;
    Net.onHeroMove = null;
    clearWalkers(me && me.id);
    if (channel && db) db.removeChannel(channel);
    channel = null;
    clearInterval(pollTimer);
    clearInterval(chatTimer);
    if (chatWin) { // 로그아웃하면 새 창도 닫음
      const w = chatWin;
      returnPanel();
      w.close();
    }
    pill.hidden = true;
    mailPill.hidden = true;
    toggleMail(false);
    st.mail = [];
    close();
    db = null;
    me = null;
  }

  // ---- 친구에게 보이는 내 방 정보 ----
  async function publish() {
    if (!db || visiting) return;
    const owned = (r) => !r.price || save.ownedRooms.includes(r.id);
    const room = roomList(save.ownedRooms).find((r) => r.id === save.roomId && owned(r)) || ROOMS[0];
    const t = save.timer;
    const data = {
      name: (save.profile && save.profile.name) || "",
      city: (save.profile && save.profile.city) || null,
      look: save.look,
      pet: save.pet,
      pets: typeof petsWith === "function" ? petsWith() : save.pet ? [save.pet] : [], // 함께하는 반려동물 전부
      roomId: room.id,
      layout: save.layouts[room.id] || room.layout,
      styles: save.roomStyles[room.id] || {},
      // 가진 방 전부 (친구가 놀러 와서 다른 방도 구경할 수 있게)
      rooms: Object.fromEntries(roomList(save.ownedRooms).filter(owned).map((r) => [r.id, {
        layout: save.layouts[r.id] || r.layout,
        styles: save.roomStyles[r.id] || {},
        name: (save.roomNames && save.roomNames[r.id]) || undefined, // 바꾼 방 이름
        size: roomGrowLevel(r, save) || undefined,                    // 넓힌 단계
        stairs: (save.stairsAt && save.stairsAt[r.id]) ?? undefined,  // 복층 방: 옮긴 계단 위치
      }])),
      lampOn: save.lampOn,
      pianoV2: true, // 피아노 자리가 새 바닥 칸 기준임 (예전 정보는 구경할 때 맞춰 그림)
      antiqueV2: true, // 화장대·엔티크 옷장도 새 바닥 칸 기준
      timer: t.mode === "focus" && t.endAt ? { length: t.length, mode: "focus", endAt: t.endAt, remain: 0 } : null,
    };
    await db.from("room_snapshots").upsert({ user_id: me.id, data: cleanForServer(data) });
  }

  // ---- 데이터 불러오기 ----
  async function refresh() {
    if (!db) return;
    const { data: rows } = await db.from("friendships").select("id, from_id, to_id, status, created_at");
    st.rows = rows || [];
    const ids = [...new Set(st.rows.map(other))];
    if (ids.length) {
      const { data: profs } = await db.from("profiles").select("user_id, display_name").in("user_id", ids);
      (profs || []).forEach((p) => { st.names[p.user_id] = p.display_name || "이름 없음"; });
      const { data: snaps } = await db.from("room_snapshots").select("user_id, data, updated_at").in("user_id", ids);
      (snaps || []).forEach((s) => { st.snaps[s.user_id] = s; });
    }
    const { data: unread } = await db.from("messages").select("id, sender_id, body").eq("receiver_id", me.id).is("read_at", null);
    st.unread = {};
    (unread || []).forEach((m) => { st.unread[m.sender_id] = (st.unread[m.sender_id] || 0) + 1; });
    const { data: guest } = await db.from("guestbook").select("id, author_id").eq("owner_id", me.id).eq("seen", false);
    st.newGuest = (guest || []).length;
    // 밀린 소식은 알림 목록에 조용히 한 번씩만 남김 (작은 알림은 띄우지 않음)
    for (const r of incoming()) noticeOnce(`req:${r.id}`, `${nameOf(r.from_id)}님이 친구 요청을 보냈어요.`);
    for (const g of guest || []) noticeOnce(`gb:${g.id}`, `${nameOf(g.author_id)}님이 방명록에 글을 남겼어요.`);
    for (const m of unread || []) noticeOnce(`msg:${m.id}`, `${nameOf(m.sender_id)}님이 메시지를 보냈어요: ${(m.body || "").length > 30 ? m.body.slice(0, 30) + "…" : m.body || ""}`);
    updateBadge();
    if (!panel.hidden && ["list", "requests"].includes(view)) render();
  }

  // 같은 소식은 한 번만 기록 (기록한 소식 번호를 저장에 기억, 최근 300개)
  function noticeOnce(key, text, opts = {}) {
    save.noticeKeys = save.noticeKeys || [];
    if (save.noticeKeys.includes(key)) return;
    save.noticeKeys.push(key);
    if (save.noticeKeys.length > 300) save.noticeKeys.splice(0, save.noticeKeys.length - 300);
    notify(text, { toast: !!opts.toast });
  }

  const friends = () => st.rows.filter((r) => r.status === "accepted").map((r) => ({ id: other(r), row: r, name: nameOf(other(r)) }));
  const incoming = () => st.rows.filter((r) => r.status === "pending" && r.to_id === me.id);
  const outgoing = () => st.rows.filter((r) => r.status === "pending" && r.from_id === me.id);

  function updateBadge() {
    const unread = Object.values(st.unread).reduce((a, b) => a + b, 0);
    const total = incoming().length + unread + st.newGuest;
    badge.hidden = !total;
    badge.textContent = total > 99 ? "99+" : String(total);
    $("req-count").textContent = incoming().length || "";
    $("gb-count").textContent = st.newGuest || "";
  }

  // ---- 받은 하트 받기, 우편함 새로 고침 ----
  async function claim() {
    if (!db || visiting) return;
    const { data: hearts } = await db.from("hearts")
      .update({ claimed: true }).eq("owner_id", me.id).eq("claimed", false).select("giver_id");
    if (hearts && hearts.length) {
      const gained = hearts.length * HEART_COINS;
      save.coins += gained;
      Save.save(save);
      updateCoins(gained);
      const who = [...new Set(hearts.map((h) => nameOf(h.giver_id)))].join(", ");
      notify(`${who}님이 하트를 남겼어요. ${gained}코인을 받았어요.`);
    }
    await loadMail(); // 선물은 우편함으로 (받기를 눌러야 들어옴)
  }

  // ---- 우편함 ----
  // 친구가 보낸 선물이 쌓이고, "받기"를 눌러야 코인·보관함에 들어갑니다.
  // 받은 선물은 흐리게 남아 있다가 "받은 선물 지우기"로 목록에서 숨깁니다. (숨긴 목록은 내 저장 데이터에 기억)
  const MAIL_DONE_SHOW = 30; // 받은 선물은 최근 것만 보여 줌

  async function loadMail() {
    if (!db || visiting) return;
    const cols = "id, from_id, kind, item_id, amount, claimed, created_at";
    const [{ data: wait }, { data: done }] = await Promise.all([
      db.from("gifts").select(cols).eq("to_id", me.id).eq("claimed", false).order("created_at", { ascending: false }),
      db.from("gifts").select(cols).eq("to_id", me.id).eq("claimed", true).order("created_at", { ascending: false }).limit(MAIL_DONE_SHOW * 2),
    ]);
    const hidden = new Set(save.mailHidden || []);
    st.mail = [...(wait || []), ...(done || []).filter((g) => !hidden.has(g.id)).slice(0, MAIL_DONE_SHOW)];
    // 새로 온 선물은 한 번만 알려 줌
    for (const g of wait || []) {
      noticeOnce(`gift:${g.id}`, `${nameOf(g.from_id)}님이 선물을 보냈어요. 우편함을 확인해 보세요.`, { toast: true });
    }
    renderMail();
  }

  function giftLabel(g) {
    if (g.kind === "coins") return `${g.amount.toLocaleString()}코인`;
    return FURNITURE[g.item_id] ? FURNITURE[g.item_id].name : "알 수 없는 물건";
  }

  function renderMail() {
    const waiting = st.mail.filter((g) => !g.claimed);
    const mb = $("mail-badge");
    mb.hidden = !waiting.length;
    mb.textContent = waiting.length > 99 ? "99+" : String(waiting.length);
    $("mail-all").hidden = waiting.length < 2;
    $("mail-clear").hidden = !st.mail.some((g) => g.claimed);
    if (mailPanel.hidden) return;
    const ul = $("mail-list");
    ul.innerHTML = "";
    if (!st.mail.length) {
      ul.append(el("li", "notice-empty", "도착한 선물이 없어요."));
      return;
    }
    for (const g of st.mail) {
      const li = el("li", "mail-list-item" + (g.claimed ? " done" : ""));
      const pic = el("span", "mail-pic");
      if (g.kind === "coins") pic.append(el("i", "coin"));
      else if (FURNITURE[g.item_id]) pic.append(makePreview(g.item_id));
      const info = el("span", "mail-info");
      info.append(el("span", null, `${nameOf(g.from_id)}님 · ${giftLabel(g)}`), el("small", null, agoText(Date.parse(g.created_at))));
      li.append(pic, info);
      if (g.claimed) li.append(el("span", "mail-done", "받음"));
      else li.append(btn("받기", () => receive([g.id]), "primary"));
      ul.append(li);
    }
  }

  // 선물 받기 (아직 안 받은 것만 바꾸므로 두 번 눌러도 한 번만 들어옴)
  async function receive(ids) {
    if (!db || visiting || !ids.length) return;
    const { data: gifts, error } = await db.from("gifts")
      .update({ claimed: true }).eq("to_id", me.id).eq("claimed", false).in("id", ids)
      .select("id, from_id, kind, item_id, amount");
    if (error) return toast("선물을 받지 못했어요. 잠시 후 다시 시도해 주세요.");
    let coins = 0, items = 0, cakeFrom = null;
    for (const g of gifts || []) {
      if (g.kind === "coins") {
        save.coins += g.amount;
        coins += g.amount;
      } else if (FURNITURE[g.item_id]) {
        save.inventory[g.item_id] = (save.inventory[g.item_id] || 0) + 1;
        items += 1;
        if (g.item_id === "birthdayCake") cakeFrom = nameOf(g.from_id);
      }
    }
    if (gifts && gifts.length) {
      Save.save(save);
      updateCoins(coins);
      const parts = [];
      if (coins) parts.push(`${coins.toLocaleString()}코인`);
      if (items) parts.push(`물건 ${items}개`);
      if (cakeFrom) showBirthday(cakeFrom); // 생일 축하 창
      else if (parts.length) toast(`${withObject(parts.join(", "))} 받았어요.${items ? " 보관함을 확인해 보세요." : ""}`);
      // 열려 있는 보관함과 선물 화면을 바로 새로 그리기
      if (editing) renderBag();
      if (!panel.hidden && view === "gift") render();
    }
    await loadMail();
  }

  function toggleMail(open = mailPanel.hidden) {
    mailPanel.hidden = !open;
    mailPill.classList.toggle("active", open);
    if (open) {
      if (!noticePanel.hidden) toggleNotices(false); // 알림 창이 열려 있으면 닫기
      loadMail();
    }
    renderMail();
  }

  mailPill.addEventListener("click", (e) => { e.stopPropagation(); toggleMail(); });
  mailPanel.addEventListener("click", (e) => e.stopPropagation());
  $("bell-btn").addEventListener("click", () => toggleMail(false)); // 알림을 열면 우편함은 닫음
  app.addEventListener("click", () => { if (!mailPanel.hidden) toggleMail(false); });
  $("mail-all").addEventListener("click", () => receive(st.mail.filter((g) => !g.claimed).map((g) => g.id)));
  $("mail-clear").addEventListener("click", () => {
    const done = st.mail.filter((g) => g.claimed).map((g) => g.id);
    save.mailHidden = [...(save.mailHidden || []), ...done].slice(-300);
    Save.save(save);
    st.mail = st.mail.filter((g) => !g.claimed);
    renderMail();
  });

  // ---- 생일 축하 창 (생일 케이크를 선물받았을 때) ----
  function showBirthday(from) {
    const box = document.getElementById("bday");
    document.getElementById("bday-text").textContent = `${from}님이 생일 케이크를 보냈어요. 보관함에 넣어 두었어요. 오늘 하루 행복하길 바라요!`;
    const pic = document.getElementById("bday-cake");
    pic.innerHTML = "";
    const c = makePreview("birthdayCake");
    c.className = "bday-pic";
    pic.append(c);
    box.hidden = false;
    hero.heartT = 1.2; // 캐릭터 머리 위에도 하트
    notify(`${from}님이 생일 케이크를 선물했어요.`);
  }
  document.getElementById("bday-ok").addEventListener("click", () => { document.getElementById("bday").hidden = true; });

  // ---- 실시간 알림 ----
  function subscribe() {
    if (!db.channel) return;
    if (channel) db.removeChannel(channel);
    const on = (table, filter, fn, event = "*") => ({ table, filter, fn, event });
    const subs = [
      on("messages", `receiver_id=eq.${me.id}`, (p) => onMessage(p.new), "INSERT"),
      on("friendships", `to_id=eq.${me.id}`, () => refresh()),
      on("friendships", `from_id=eq.${me.id}`, () => refresh()),
      on("guestbook", `owner_id=eq.${me.id}`, () => refresh(), "INSERT"),
      on("hearts", `owner_id=eq.${me.id}`, () => claim(), "INSERT"),
      on("gifts", `to_id=eq.${me.id}`, () => loadMail(), "INSERT"),
    ];
    channel = db.channel(`cozy-${me.id}`);
    for (const s of subs) {
      channel.on("postgres_changes", { event: s.event, schema: "public", table: s.table, filter: s.filter }, s.fn);
    }
    channel.subscribe();
  }

  function onMessage(msg) {
    if (!msg) return;
    if (!panel.hidden && view === "chat" && target && msg.sender_id === target.id) {
      addMessages([msg]);
      markRead();
    } else {
      st.unread[msg.sender_id] = (st.unread[msg.sender_id] || 0) + 1;
      updateBadge();
      toast(`${nameOf(msg.sender_id)}: ${previewOf(msg.body)}`);
      noticeOnce(`msg:${msg.id}`, `${nameOf(msg.sender_id)}님이 메시지를 보냈어요: ${previewOf(msg.body)}`);
      if (!panel.hidden && view === "list") render();
    }
  }

  // ---- 패널 ----
  function open(v = "list") {
    if (!db) return;
    if (chatWin) { // 새 창에 옮겨져 있으면 그 창에서 보여 줌
      chatWin.focus();
      return show(v);
    }
    if (editing) setEditing(false);
    closeShop();
    if (typeof Focus !== "undefined") Focus.close();
    if (typeof Minigames !== "undefined") Minigames.closeAll();
    panel.hidden = false;
    pill.classList.add("active");
    show(v);
  }

  function close() {
    if (chatWin) return; // 새 창으로 옮긴 대화는 다른 화면을 열어도 그대로 둠
    panel.hidden = true;
    pill.classList.remove("active");
    clearInterval(chatTimer);
  }

  function show(v) {
    view = v;
    clearInterval(chatTimer);
    render();
    if (v === "guestbook") loadMyBook();
    if (v === "visitbook") loadVisitBook();
    if (v === "chat") {
      loadMessages().then(markRead);
      chatTimer = setInterval(loadMessages, CHAT_POLL_MS);
    }
  }

  function render() {
    panel.querySelectorAll("#friends-tabs .tab").forEach((t) => t.classList.toggle("active", t.dataset.view === view));
    $("friends-tabs").hidden = !["list", "requests", "guestbook"].includes(view);
    bodyEl.innerHTML = "";
    if (view === "list") renderList();
    else if (view === "requests") renderRequests();
    else if (view === "guestbook") renderBook(true);
    else if (view === "visitbook") renderBook(false);
    else if (view === "chat") renderChat();
    else if (view === "gift") renderGift();
    updateBadge();
  }

  // 위쪽 제목 줄 (대화, 선물 등 하위 화면)
  function subHead(title) {
    const row = el("div", "sub-head");
    row.append(btn("‹ 목록", () => show(visiting && view === "visitbook" ? "visitbook" : "list")), el("strong", null, title));
    if (view === "visitbook") row.firstChild.remove();
    // PC에서는 대화를 새 창으로 옮길 수 있음
    if (view === "chat" && !chatWin && matchMedia("(hover: hover) and (pointer: fine)").matches) {
      const pop = btn("새 창으로", popOut, "pop-btn");
      pop.title = "대화를 따로 떼어 새 창으로 옮겨요";
      row.append(pop);
    }
    bodyEl.append(row);
  }

  // ---- 대화를 새 창으로 (PC) ----
  function popOut() {
    if (chatWin || !target) return;
    const w = 380, h = 560, sc = window.screen;
    const left = (sc.availLeft || 0) + sc.availWidth - w - 40, top = (sc.availTop || 0) + 80;
    const win = window.open("", "cozy-chat", `popup,width=${w},height=${h},left=${left},top=${top}`);
    if (!win) return toast("새 창을 열지 못했어요. 브라우저의 팝업 차단을 풀어 주세요.");
    win.document.open();
    win.document.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body></html>');
    win.document.close();
    copyStylesTo(win);
    win.document.title = "My Cozy Room 대화";
    win.document.body.classList.add("chat-pop");
    const draft = bodyEl.querySelector(".chat-form input");
    const text = draft ? draft.value : "";
    panelHome = { parent: panel.parentNode, next: panel.nextSibling };
    chatWin = win;
    win.document.body.append(panel);
    panel.hidden = false;
    render(); // '새 창으로' 버튼을 빼고 다시 그림
    const input = bodyEl.querySelector(".chat-form input");
    if (input) input.value = text;
    // 새 창을 닫으면 원래 자리로 돌아오고 친구 창도 닫힘
    win.addEventListener("pagehide", () => {
      if (chatWin !== win) return;
      returnPanel();
      close();
    });
  }

  // 새 창에 옮겨 둔 친구 창을 원래 자리로
  function returnPanel() {
    if (!chatWin) return;
    chatWin = null;
    const { parent, next } = panelHome;
    parent.insertBefore(panel, next && next.parentNode === parent ? next : null);
    panelHome = null;
  }

  // ---- 친구 목록 ----
  function renderList() {
    // 고유번호로 친구 추가
    const add = el("form", "friend-add");
    const input = el("input");
    input.placeholder = "친구 고유번호 (예: K7QP-4M2X)";
    input.maxLength = 9;
    input.autocomplete = "off";
    const findBtn = el("button", null, "찾기");
    findBtn.type = "submit";
    add.append(input, findBtn);
    add.addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = input.value.trim();
      if (!code) return;
      const { data } = await db.rpc("find_profile", { p_code: code });
      found = data && data[0] ? data[0] : { none: true };
      render();
    });
    bodyEl.append(add);

    if (found) {
      const box = el("div", "found");
      if (found.none) {
        box.append(el("span", "muted", "그 고유번호를 가진 사람이 없어요."));
      } else if (found.user_id === me.id) {
        box.append(el("span", "muted", "내 고유번호예요."));
      } else {
        box.append(el("strong", null, found.display_name || "이름 없음"), btn("친구 요청", () => request(found), "primary small"));
      }
      bodyEl.append(box);
    }

    const list = friends();
    bodyEl.append(el("div", "shop-section", `친구 ${list.length}명`));
    if (!list.length) {
      bodyEl.append(el("p", "muted left", "친구의 고유번호를 넣어 친구 요청을 보내 보세요. 내 고유번호는 '내 정보'에서 볼 수 있어요."));
      return;
    }
    for (const f of list) {
      const row = el("div", "friend-row");
      const info = el("div", "friend-info");
      const city = CITIES.find((c) => c.id === (st.snaps[f.id] && st.snaps[f.id].data.city));
      info.append(el("strong", null, f.name), el("span", "muted", [city && city.name, statusOf(f.id)].filter(Boolean).join(" · ")));
      const actions = el("div", "friend-actions");
      const chat = btn("대화", () => { target = f; show("chat"); });
      if (st.unread[f.id]) chat.append(el("span", "badge", String(st.unread[f.id])));
      actions.append(
        btn("놀러 가기", () => visit(f), "primary small"),
        chat,
        btn("선물", () => { target = f; show("gift"); }),
        confirmBtn("삭제", "정말 삭제", () => removeRow(f.row, `${f.name}님을 친구에서 삭제했어요.`)),
      );
      row.append(avatar(f.id), info, actions);
      bodyEl.append(row);
    }
  }

  // 한 번 누르면 "정말 ○○"으로 바뀌고, 다시 누르면 실행
  function confirmBtn(label, sure, fn) {
    const b = btn(label, () => {
      if (b.dataset.armed) { fn(); return; }
      b.dataset.armed = "1";
      b.textContent = sure;
      b.classList.add("danger");
      setTimeout(() => { delete b.dataset.armed; b.textContent = label; b.classList.remove("danger"); }, 3000);
    });
    return b;
  }

  async function request(person) {
    const row = st.rows.find((r) => other(r) === person.user_id);
    if (row && row.status === "accepted") return toast("이미 친구예요.");
    if (row && row.from_id === me.id) return toast("이미 요청을 보냈어요. 친구가 수락하면 친구가 돼요.");
    if (row) return accept(row); // 상대가 먼저 보낸 요청이 있으면 바로 수락
    const { error } = await db.from("friendships").insert({ from_id: me.id, to_id: person.user_id });
    if (error) return toast("요청을 보내지 못했어요. 잠시 후 다시 시도해 주세요.");
    found = null;
    toast(`${person.display_name || "친구"}님에게 친구 요청을 보냈어요.`);
    await refresh();
    render();
  }

  // ---- 요청 ----
  function renderRequests() {
    const inc = incoming();
    const out = outgoing();
    bodyEl.append(el("div", "shop-section", `받은 요청 ${inc.length}`));
    if (!inc.length) bodyEl.append(el("p", "muted left", "받은 요청이 없어요."));
    for (const r of inc) {
      const row = el("div", "friend-row");
      const info = el("div", "friend-info");
      info.append(el("strong", null, nameOf(r.from_id)), el("span", "muted", timeText(r.created_at)));
      const actions = el("div", "friend-actions");
      actions.append(btn("수락", () => accept(r), "primary small"), btn("거절", () => removeRow(r, "요청을 거절했어요.")));
      row.append(info, actions);
      bodyEl.append(row);
    }
    bodyEl.append(el("div", "shop-section", `보낸 요청 ${out.length}`));
    if (!out.length) bodyEl.append(el("p", "muted left", "보낸 요청이 없어요."));
    for (const r of out) {
      const row = el("div", "friend-row");
      const info = el("div", "friend-info");
      info.append(el("strong", null, nameOf(r.to_id)), el("span", "muted", "수락을 기다리는 중"));
      row.append(info, btn("취소", () => removeRow(r, "요청을 취소했어요.")));
      bodyEl.append(row);
    }
  }

  async function accept(row) {
    const { error } = await db.from("friendships").update({ status: "accepted" }).eq("id", row.id);
    if (error) return toast("수락하지 못했어요. 잠시 후 다시 시도해 주세요.");
    toast(`${nameOf(row.from_id)}님과 친구가 됐어요.`);
    await refresh();
    render();
  }

  async function removeRow(row, message) {
    const { error } = await db.from("friendships").delete().eq("id", row.id);
    if (error) return toast("처리하지 못했어요. 잠시 후 다시 시도해 주세요.");
    toast(message);
    await refresh();
    render();
  }

  // ---- 방 구경 ----
  async function visit(f) {
    const { data } = await db.from("room_snapshots").select("data").eq("user_id", f.id).maybeSingle();
    if (!data) return toast("아직 친구 방 정보가 없어요. 친구가 한 번 접속하면 생겨요.");
    close();
    startVisit(f, data.data);
    joinAway(f, save.roomId);
    // 오늘 이미 하트를 남겼는지
    const { data: given } = await db.from("hearts").select("day").eq("giver_id", me.id).eq("owner_id", f.id).eq("day", kstDay());
    setHeartButton(given && given.length);
  }

  function setHeartButton(done) {
    const b = $("visit-heart");
    b.disabled = !!done;
    b.textContent = done ? "하트 남김" : "하트 남기기";
  }

  async function giveHeart() {
    if (!visiting) return;
    const { error } = await db.from("hearts").insert({ giver_id: me.id, owner_id: visiting.id });
    if (error) {
      setHeartButton(true);
      return toast("오늘은 이미 하트를 남겼어요.");
    }
    setHeartButton(true);
    hero.heartT = 1.2;
    hero.jumpT = 0.35;
    toast(`하트를 남겼어요. ${visiting.name}님이 ${HEART_COINS}코인을 받아요.`);
  }

  function leaveVisit() {
    close();
    leaveAway();
    endVisit();
  }

  // ---- 방명록 ----
  async function loadMyBook() {
    const { data } = await db.from("guestbook").select("id, owner_id, author_id, body, created_at")
      .eq("owner_id", me.id).order("created_at", { ascending: false }).limit(100);
    st.book = data || [];
    if (st.newGuest) {
      await db.from("guestbook").update({ seen: true }).eq("owner_id", me.id).eq("seen", false);
      st.newGuest = 0;
    }
    if (view === "guestbook") render();
  }

  async function loadVisitBook() {
    if (!visiting) return;
    // 규칙상 친구 방명록에서는 내가 쓴 글만 보입니다.
    const { data } = await db.from("guestbook").select("id, owner_id, author_id, body, created_at")
      .eq("owner_id", visiting.id).order("created_at", { ascending: false }).limit(100);
    st.book = data || [];
    if (view === "visitbook") render();
  }

  function renderBook(mine) {
    if (!mine) {
      subHead(`${visiting ? visiting.name : ""}님의 방명록`);
      bodyEl.append(el("p", "muted left", "여기 쓴 글은 나와 방 주인만 볼 수 있어요."));
      const form = el("form", "friend-add");
      const input = el("input");
      input.placeholder = "한마디 남기기 (200자까지)";
      input.maxLength = 200;
      input.autocomplete = "off";
      const send = el("button", "primary", "남기기");
      send.type = "submit";
      form.append(input, send);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text || !visiting) return;
        const { error } = await db.from("guestbook").insert({ owner_id: visiting.id, author_id: me.id, body: cleanText(text) });
        if (error) return toast("남기지 못했어요. 잠시 후 다시 시도해 주세요.");
        input.value = "";
        toast("방명록을 남겼어요.");
        loadVisitBook();
      });
      bodyEl.append(form);
    } else {
      bodyEl.append(el("p", "muted left", "친구들이 내 방에 남긴 글이에요. 각 글은 쓴 친구와 나만 볼 수 있어요."));
    }
    if (!st.book.length) {
      bodyEl.append(el("p", "muted left", mine ? "아직 방명록이 없어요." : "아직 남긴 글이 없어요."));
      return;
    }
    for (const g of st.book) {
      const row = el("div", "book-row");
      const head = el("div", "book-head");
      head.append(el("strong", null, mine ? nameOf(g.author_id) : "나"), el("span", "muted", timeText(g.created_at)));
      head.append(confirmBtn("삭제", "정말 삭제", async () => {
        await db.from("guestbook").delete().eq("id", g.id);
        mine ? loadMyBook() : loadVisitBook();
      }));
      row.append(head, el("p", "book-body", g.body));
      bodyEl.append(row);
    }
  }

  // ---- 선물 ----
  function renderGift() {
    subHead(`${target.name}님에게 선물`);
    bodyEl.append(el("div", "shop-section", `코인 (현재 ${save.coins.toLocaleString()}코인)`));
    // 보낼 코인을 직접 입력
    const custom = el("form", "friend-add");
    const amount = el("input");
    amount.type = "number";
    amount.inputMode = "numeric";
    amount.min = "1";
    amount.max = String(Math.min(save.coins, GIFT_MAX_COINS));
    amount.step = "1";
    amount.placeholder = `최대 ${GIFT_MAX_COINS.toLocaleString()}코인`;
    const sendBtn = el("button", "primary", "선물하기");
    sendBtn.type = "submit";
    sendBtn.disabled = save.coins < 1;
    custom.append(amount, sendBtn);
    custom.addEventListener("submit", (e) => {
      e.preventDefault();
      const n = Number(amount.value);
      if (!Number.isInteger(n) || n < 1) return toast("1 이상의 정수로 입력해 주세요.");
      if (n > GIFT_MAX_COINS) return toast(`한 번에 ${GIFT_MAX_COINS.toLocaleString()}코인까지 선물할 수 있어요.`);
      if (n > save.coins) return toast("가진 코인보다 많이 보낼 수 없어요.");
      openConfirm({
        text: `${target.name}님에게 ${n.toLocaleString()}코인을 선물할까요?`,
        sub: `보내고 나면 ${(save.coins - n).toLocaleString()}코인 남아요`,
        yes: "선물하기",
        onYes: () => sendGift("coins", n),
      });
    });
    bodyEl.append(custom);

    bodyEl.append(el("div", "shop-section", "보관함의 물건"));
    // 주인 전용 물건(생일 케이크)은 주인만 선물할 수 있음 (데이터베이스 규칙과 같게)
    const ids = Object.keys(save.inventory).filter((id) => save.inventory[id] > 0 && FURNITURE[id]
      && (!FURNITURE[id].ownerOnly || isOwnerAccount()));
    if (!ids.length) {
      bodyEl.append(el("p", "muted left", "보관함이 비어 있어요. 방에 놓인 물건은 보관함에 넣은 뒤 선물할 수 있어요."));
      return;
    }
    const bag = el("div", "inventory");
    for (const id of ids) {
      const b = btn("", () => openConfirm({
        text: `${target.name}님에게 ${withObject(FURNITURE[id].name)} 선물할까요?`,
        sub: save.inventory[id] > 1 ? `보관함에 ${save.inventory[id] - 1}개 남아요` : "보관함에서 빠져요",
        preview: makePreview(id),
        yes: "선물하기",
        onYes: () => sendGift("item", id),
      }), "bag-item");
      b.append(makePreview(id), el("span", null, FURNITURE[id].name));
      if (save.inventory[id] > 1) b.append(el("span", "count", String(save.inventory[id])));
      bag.append(b);
    }
    bodyEl.append(bag);
  }

  async function sendGift(kind, value) {
    if (visiting || !target) return;
    // 먼저 내 것에서 빼고, 실패하면 되돌립니다.
    if (kind === "coins") {
      if (value > GIFT_MAX_COINS || save.coins < value) return;
      save.coins -= value;
    } else {
      if (!save.inventory[value]) return;
      save.inventory[value] -= 1;
      if (save.inventory[value] <= 0) delete save.inventory[value];
    }
    Save.save(save);
    updateCoins();
    const { error } = await db.from("gifts").insert({
      from_id: me.id,
      to_id: target.id,
      kind,
      amount: kind === "coins" ? value : 0,
      item_id: kind === "item" ? value : null,
    });
    if (error) {
      if (kind === "coins") save.coins += value;
      else save.inventory[value] = (save.inventory[value] || 0) + 1;
      Save.save(save);
      updateCoins();
      toast(giftErrorText(error));
    } else {
      const what = kind === "coins" ? `${value.toLocaleString()}코인을` : `${withObject(FURNITURE[value].name)}`;
      toast(`${target.name}님에게 ${what} 선물했어요.`);
    }
    render();
  }

  // 선물을 못 보냈을 때 이유 (한도는 데이터베이스 규칙 check_gift_limits에서 정함)
  function giftErrorText(error) {
    const msg = (error && error.message) || "";
    if (msg.includes("gift_daily_coins")) return "오늘은 코인을 더 선물할 수 없어요. 하루에 2,000코인까지 보낼 수 있어요.";
    if (msg.includes("gift_daily_count")) return "오늘은 선물을 더 보낼 수 없어요. 하루에 30개까지 보낼 수 있어요.";
    if (msg.includes("gift_item_not_allowed")) return "이 물건은 선물할 수 없어요.";
    return "선물을 보내지 못했어요. 잠시 후 다시 시도해 주세요.";
  }

  // ---- 채팅 ----
  async function loadMessages() {
    if (!target) return;
    const pair = [me.id, target.id];
    const { data } = await db.from("messages").select("id, sender_id, receiver_id, body, created_at")
      .in("sender_id", pair).in("receiver_id", pair)
      .order("created_at", { ascending: false }).limit(100);
    st.messages = [];
    addMessages((data || []).reverse());
  }

  function addMessages(list) {
    const known = new Set(st.messages.map((m) => m.id));
    for (const m of list) if (!known.has(m.id)) st.messages.push(m);
    st.messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    if (view === "chat") drawMessages();
  }

  async function markRead() {
    if (!target || !st.unread[target.id]) return;
    await db.from("messages").update({ read_at: new Date().toISOString() })
      .eq("sender_id", target.id).eq("receiver_id", me.id).is("read_at", null);
    delete st.unread[target.id];
    updateBadge();
  }

  async function sendMessage(text, input) {
    const { data, error } = await db.from("messages")
      .insert({ sender_id: me.id, receiver_id: target.id, body: cleanText(text) }).select("id, sender_id, receiver_id, body, created_at");
    if (error) {
      if (input && !input.value) input.value = text;
      toast("보내지 못했어요. 친구 관계를 확인하거나 잠시 후 다시 시도해 주세요.");
      return false;
    }
    addMessages(data || []);
    return true;
  }

  function renderChat() {
    subHead(`${target.name}님과 대화`);
    const box = el("div", "chat-box");
    box.id = "chat-box";
    bodyEl.append(box);
    const form = el("form", "friend-add chat-form");
    const input = el("input");
    input.placeholder = "메시지 보내기";
    input.maxLength = 500;
    input.autocomplete = "off";
    const picker = emojiPicker(input);
    const emojiBtn = btn("😊", () => {
      picker.hidden = !picker.hidden;
      emojiBtn.classList.toggle("active", !picker.hidden);
      box.scrollTop = box.scrollHeight; // 대화칸 크기가 바뀌어도 마지막 메시지가 보이게
      if (picker.hidden) input.focus();
    }, "emoji-btn");
    emojiBtn.title = "이모지";
    const send = el("button", "primary", "보내기");
    send.type = "submit";
    form.append(emojiBtn, input, send);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      if (await sendMessage(text, input)) input.focus();
    });
    bodyEl.append(picker, form);
    drawMessages();
    setTimeout(() => input.focus(), 0);
  }

  // 이모지 고르는 판: [이모지]는 입력창에 넣고, [몽글]·[움직이는]은 바로 보냄
  function emojiPicker(input) {
    const box = el("div", "emoji-picker");
    box.hidden = true;
    const tabs = el("div", "emoji-tabs");
    const grid = el("div", "emoji-grid");
    const note = el("p", "emoji-note muted");
    let kind = "plain";
    // 그림 이모티콘 버튼: 누르면 판을 닫고 바로 보냄
    function stickerBtn(body, src, title) {
      const b = btn("", async () => {
        box.hidden = true;
        box.parentNode.querySelector(".emoji-btn")?.classList.remove("active");
        await sendMessage(body);
        input.focus();
      });
      b.title = title;
      const img = el("img");
      img.src = src;
      img.alt = title;
      img.loading = "lazy";
      b.append(img);
      return b;
    }
    function fill() {
      tabs.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.kind === kind));
      grid.innerHTML = "";
      grid.classList.toggle("anim", kind === "anim");
      grid.classList.toggle("monggle", kind === "monggle");
      note.hidden = kind === "plain";
      note.textContent = kind === "anim" ? "누르면 바로 보내져요 · Noto Animated Emoji (CC BY 4.0)" : "누르면 바로 보내져요";
      if (kind === "plain") {
        for (const ch of CHAT_EMOJI) {
          grid.append(btn(ch, () => {
            if (input.value.length + ch.length > input.maxLength) return;
            const at = input.selectionStart ?? input.value.length;
            input.setRangeText(ch, at, input.selectionEnd ?? at, "end");
            input.focus();
          }));
        }
      } else if (kind === "monggle") {
        for (const mg of CHAT_MONGGLE) grid.append(stickerBtn(`[c:${mg.id}]`, `img/emoji/${mg.id}.webp`, mg.name));
      } else {
        for (const code of CHAT_ANIM) grid.append(stickerBtn(`[e:${code}]`, CHAT_ANIM_URL(code), charOf(code)));
      }
    }
    for (const [k, label] of [["plain", "이모지"], ["monggle", "몽글"], ["anim", "움직이는"]]) {
      const t = btn(label, () => { kind = k; fill(); });
      t.dataset.kind = k;
      tabs.append(t);
    }
    box.append(tabs, grid, note);
    fill();
    return box;
  }

  function drawMessages() {
    const box = $("chat-box");
    if (!box) return;
    box.innerHTML = "";
    if (!st.messages.length) box.append(el("p", "muted", "첫 메시지를 보내 보세요."));
    for (const m of st.messages) {
      const mine = m.sender_id === me.id;
      const row = el("div", "msg" + (mine ? " mine" : ""));
      const sticker = stickerOf(m.body);
      if (sticker) {
        // 이모티콘: 그림을 못 불러오면 글자로 (움직이는 이모지는 일반 이모지, 몽글은 이름)
        const img = el("img", "sticker");
        img.src = sticker.src;
        img.alt = sticker.text;
        img.addEventListener("error", () => img.replaceWith(el("span", sticker.text.length > 2 ? "bubble" : "sticker sticker-text", sticker.text)));
        img.addEventListener("load", () => { box.scrollTop = box.scrollHeight; });
        row.append(img, el("span", "msg-time", timeText(m.created_at)));
      } else {
        row.append(el("span", "bubble", m.body), el("span", "msg-time", timeText(m.created_at)));
      }
      box.append(row);
    }
    box.scrollTop = box.scrollHeight;
  }

  // ---- 버튼 연결 ----
  // 위쪽 [친구]는 언제나 내 친구 목록 (친구 방 방명록은 아래 [방명록] 버튼으로)
  pill.addEventListener("click", () => {
    if (chatWin) return chatWin.focus(); // 대화가 새 창에 있으면 그 창을 앞으로
    if (panel.hidden || view === "visitbook") open("list");
    else close();
  });
  // 새 창에서 [닫기]를 누르면 새 창도 닫음 (원래 자리로 돌아온 뒤 친구 창이 닫힘)
  $("friends-close").addEventListener("click", () => (chatWin ? chatWin.close() : close()));
  // 원래 탭을 닫으면 대화 새 창도 닫음
  window.addEventListener("pagehide", () => { if (chatWin) chatWin.close(); });
  panel.querySelectorAll("#friends-tabs .tab").forEach((t) => t.addEventListener("click", () => show(t.dataset.view)));
  $("visit-heart").addEventListener("click", giveHeart);
  $("visit-guestbook").addEventListener("click", () => open("visitbook"));
  $("visit-back").addEventListener("click", leaveVisit);

  // 그림 버전(ver.세밀/ver.하찮)을 바꾸면 열려 있는 친구 창의 캐릭터 그림도 바로 다시 그림
  // (대화 화면은 캐릭터 그림이 없고, 쓰던 글이 지워지지 않게 그대로 둠)
  function redraw() {
    if (!panel.hidden && view !== "chat") render();
  }

  return { start, stop, publish, changeAwayRoom, refresh, claim, open, close, redraw, showBirthday, myId: () => (me ? me.id : null) };
})();
