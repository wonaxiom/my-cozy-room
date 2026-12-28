// =============================================================
// settings.js — 설정 메뉴 (내 정보 옆 톱니 버튼을 누르면 아래로 열림)
// 그림 스타일(ver.하찮 / ver.세밀), 배경 장식·선반 동물·날씨 따라 바뀜, 단축키 바꾸기(따로 뜨는 창)
// 방을 가리지 않는 작은 메뉴라서 ‹ ›로 바꾸면 방에서 바로 확인할 수 있습니다. 로그아웃은 내 정보(start.js)에 있습니다.
// 단축키는 화면의 버튼을 대신 눌러 줍니다. (구경 중·세로 보기처럼 버튼이 막혀 있으면 단축키도 막힘)
// 단축키는 이 기기에만 저장합니다. (KEYS_KEY, 키보드마다 편한 키가 다를 수 있어서)
// =============================================================

// 바꿀 수 있는 단축키: id, 이름, 기본 키(KeyboardEvent.code), 대신 누를 버튼
const KEY_ACTIONS = [
  { id: "shop", name: "상점", key: "KeyS", btn: "shop-btn" },
  { id: "focus", name: "집중", key: "KeyF", btn: "focus-btn" },
  { id: "minigame", name: "미니게임", key: "KeyC", btn: "minigame-btn" },
  { id: "edit", name: "꾸미기", key: "KeyE", btn: "edit-btn" },
  { id: "attend", name: "출석", key: "KeyA", btn: "att-pill", modal: "attend" },
  { id: "friends", name: "친구", key: "KeyP", btn: "friends-pill" },
  { id: "notice", name: "알림", key: "KeyN", btn: "bell-btn" },
  { id: "profile", name: "내 정보", key: "KeyI", btn: "profile-btn", modal: "profile" },
  { id: "settings", name: "설정", key: "KeyO", btn: "settings-btn" },
];
const KEYS_KEY = "cozyroom-keys";
const KEY_RESERVED = { KeyR: "R은 꾸미기에서 가구 돌리기에 써요." };

const Settings = (() => {
  const $ = (id) => document.getElementById(id);
  const box = $("settings");
  const keysBox = $("keys");
  const find = (id) => (typeof byId === "function" ? byId(id) : $(id)); // 방 화면 버튼은 세로 창으로 옮겨져 있을 수 있음

  // ---- 단축키 저장 ----
  let keys = {};
  function loadKeys() {
    keys = Object.fromEntries(KEY_ACTIONS.map((a) => [a.id, a.key]));
    try {
      const saved = JSON.parse(localStorage.getItem(KEYS_KEY) || "{}");
      if ("cafe" in saved && !("minigame" in saved)) saved.minigame = saved.cafe; // 예전 "카페" 단축키를 미니게임 목록 키로
      for (const a of KEY_ACTIONS) if (a.id in saved) keys[a.id] = saved[a.id] || null;
    } catch (e) { /* 기본값 */ }
  }
  function saveKeys() {
    try { localStorage.setItem(KEYS_KEY, JSON.stringify(keys)); } catch (e) { /* 이번에만 */ }
  }
  loadKeys();

  // KeyS → "S", Digit1 → "1"
  const keyLabel = (code) => (code ? code.replace(/^Key/, "").replace(/^Digit/, "") : "없음");
  const allowed = (code) => /^(Key[A-Z]|Digit[0-9])$/.test(code);

  // ---- 설정 메뉴: ‹ 값 › 로 고르는 줄 ----
  // list: [{ id, name }], get(): 지금 값 id, set(id): 바꾸기
  function stepper(el, list, get, set) {
    el.innerHTML = "";
    const prev = document.createElement("button"), next = document.createElement("button"), val = document.createElement("span");
    prev.type = next.type = "button";
    prev.textContent = "‹";
    next.textContent = "›";
    prev.setAttribute("aria-label", "이전");
    next.setAttribute("aria-label", "다음");
    val.className = "step-val";
    const show = () => { const cur = list().find((x) => x.id === get()) || list()[0]; val.textContent = cur.name; };
    const go = (d) => {
      const l = list(), i = Math.max(0, l.findIndex((x) => x.id === get()));
      set(l[(i + d + l.length) % l.length].id); // 끝에서 넘기면 처음으로
      show();
    };
    prev.addEventListener("click", () => go(-1));
    next.addEventListener("click", () => go(1));
    el.append(prev, val, next);
    return { show };
  }

  const ART_LIST = [{ id: "simple", name: "ver.하찮" }, { id: "detail", name: "ver.세밀" }];
  const artStep = stepper($("set-art"), () => ART_LIST,
    () => (typeof artStyle !== "undefined" && artStyle === "detail" ? "detail" : "simple"),
    (id) => { if (typeof artStyle !== "undefined" && artStyle !== id) find("art-btn").click(); }); // 그림 스타일 바꾸기 (게임에 있는 그대로)
  // 배경은 내 저장에만 (친구 방 구경 중에는 막아 둠)
  const setBg = (key, value) => { save[key] = value; Save.save(save); SideDeco.reset(); };
  const decoStep = stepper($("set-deco"), () => DECO_THEMES,
    () => (DECO_THEMES.some((t) => t.id === save.decoTheme) ? save.decoTheme : DEFAULT_DECO), (id) => setBg("decoTheme", id));
  const petStep = stepper($("set-pet"), () => DECO_PETS,
    () => (DECO_PETS.some((p) => p.id === save.decoPet) ? save.decoPet : DEFAULT_PET), (id) => setBg("decoPet", id));
  const weatherBtn = $("set-weather");
  const showWeather = () => weatherBtn.setAttribute("aria-checked", String(save.decoWeather !== false));
  weatherBtn.addEventListener("click", () => { setBg("decoWeather", save.decoWeather === false); showWeather(); });

  let capture = null; // 새 키를 기다리는 단축키 id
  function renderKeys() {
    const list = $("set-keys");
    list.innerHTML = "";
    for (const a of KEY_ACTIONS) {
      const row = document.createElement("div");
      row.className = "set-key-row";
      const name = document.createElement("span");
      name.textContent = a.name;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "set-key" + (capture === a.id ? " waiting" : "") + (keys[a.id] ? "" : " empty");
      btn.textContent = capture === a.id ? "키를 누르세요" : keyLabel(keys[a.id]);
      btn.addEventListener("click", () => {
        capture = capture === a.id ? null : a.id;
        $("set-key-msg").textContent = "";
        renderKeys();
      });
      row.append(name, btn);
      list.append(row);
    }
  }

  // 새 키 정하기. 다른 단축키가 쓰던 키면 서로 바꿈
  function assign(code) {
    const id = capture;
    capture = null;
    if (code === null) {
      keys[id] = null;
      $("set-key-msg").textContent = "단축키를 지웠어요.";
    } else {
      const other = KEY_ACTIONS.find((a) => a.id !== id && keys[a.id] === code);
      if (other) keys[other.id] = keys[id];
      keys[id] = code;
      const name = KEY_ACTIONS.find((a) => a.id === id).name;
      $("set-key-msg").textContent = other
        ? `${name}: ${keyLabel(code)} (서로 바꿈: ${other.name} → ${keyLabel(keys[other.id])})`
        : `${name}: ${keyLabel(code)}`;
    }
    saveKeys();
    renderKeys();
  }

  const btn = $("settings-btn");
  function onOutside(e) {
    if (!btn.parentElement.contains(e.target)) close();
  }
  function open() {
    // 배경: 친구 방 구경 중에는 내 방으로 돌아가서 바꿈
    const away = typeof visiting !== "undefined" && !!visiting;
    $("set-bg").hidden = away;
    $("set-bg-note").hidden = !away;
    artStep.show(); decoStep.show(); petStep.show(); showWeather();
    $("profile").hidden = true;
    box.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    btn.classList.add("active");
    document.addEventListener("pointerdown", onOutside, true);
  }
  function close() {
    box.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    btn.classList.remove("active");
    document.removeEventListener("pointerdown", onOutside, true);
  }

  // 단축키 창: 설정 메뉴 대신 뜨고, 닫으면 설정 메뉴로 돌아감
  function openKeys() {
    capture = null;
    $("set-key-msg").textContent = "";
    renderKeys();
    close();
    keysBox.hidden = false;
  }
  function closeKeys() {
    capture = null;
    keysBox.hidden = true;
    open();
  }

  btn.addEventListener("click", () => (box.hidden ? open() : close()));
  $("set-keys-open").addEventListener("click", openKeys);
  $("keys-close").addEventListener("click", closeKeys);
  keysBox.addEventListener("click", (e) => { if (e.target === keysBox) closeKeys(); });
  $("set-keys-reset").addEventListener("click", () => {
    keys = Object.fromEntries(KEY_ACTIONS.map((a) => [a.id, a.key]));
    capture = null;
    saveKeys();
    $("set-key-msg").textContent = "기본 단축키로 돌렸어요.";
    renderKeys();
  });

  // ---- 키 누름 (game-edit.js의 onKey에서 부름). 처리했으면 true ----
  const shown = (el) => el && !el.hidden && !el.disabled && el.getClientRects().length > 0;
  // 단축키로 누를 수 있는 버튼인지: 아래 메뉴 안의 버튼은 메뉴가 닫혀 있어도, 메뉴 버튼이 보이고 버튼 자체가 숨겨지지 않았으면 됨
  const usable = (btn) => {
    const list = btn && btn.closest(".menu-list");
    if (!list) return shown(btn);
    const style = btn.ownerDocument.defaultView.getComputedStyle(btn);
    return !btn.hidden && !btn.disabled && style.display !== "none" && shown(list.closest(".menu"));
  };
  const typing = (t) => t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);

  // Esc: 위에 떠 있는 창부터 하나씩 닫기
  const ESC_CLOSE = [
    ["keys", () => closeKeys()],
    ["settings", () => close()],
    ["attend", () => find("att-close").click()],
    ["profile", () => find("pf-close").click()],
    ["news", () => find("news-ok").click()],
    ["req", () => find("req-close").click()],
    ["shop", () => find("shop-close").click()],
    ["cafe", () => find("cafe-close").click()],
    ["bungeoppang", () => find("bungeoppang-close").click()],
    ["minigames", () => find("minigames-close").click()],
    ["focus", () => find("focus-close").click()],
    ["friends", () => find("friends-close").click()],
    ["notice-panel", () => find("bell-btn").click()],
  ];

  function onKey(e) {
    // 새 키 기다리는 중
    if (capture && !keysBox.hidden) {
      e.preventDefault();
      if (e.code === "Escape") { capture = null; $("set-key-msg").textContent = ""; renderKeys(); return true; }
      if (e.code === "Backspace" || e.code === "Delete") { assign(null); return true; }
      if (KEY_RESERVED[e.code]) { $("set-key-msg").textContent = KEY_RESERVED[e.code]; return true; }
      if (!allowed(e.code)) { $("set-key-msg").textContent = "영문 글자나 숫자 키를 눌러 주세요."; return true; }
      assign(e.code);
      return true;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.repeat) return false;
    if (typing(e.target)) return false;
    if (document.body.dataset.state && document.body.dataset.state !== "game") return false; // 로그인·시작 설정 화면

    if (e.code === "Escape") {
      for (const [id, run] of ESC_CLOSE) {
        if (shown(find(id))) { run(); e.preventDefault(); return true; }
      }
      // 꾸미기 중: 고른 가구가 있으면 먼저 놓아 주고, 없으면 꾸미기를 끝냄
      if (typeof editing !== "undefined" && editing && typeof selected !== "undefined" && selected) { select(null); return true; }
      if (typeof editing !== "undefined" && editing && typeof setEditing === "function") { setEditing(false); return true; }
      return false;
    }

    const a = KEY_ACTIONS.find((x) => keys[x.id] && keys[x.id] === e.code);
    if (!a) return false;
    // 큰 창(설정·출석·내 정보 등)이 떠 있으면 그 창을 여닫는 키만 받음
    const modal = [...document.querySelectorAll(".modal")].find((m) => !m.hidden);
    if (modal) {
      if (a.modal !== modal.id) return false;
      const run = ESC_CLOSE.find(([id]) => id === modal.id);
      if (run) run[1]();
      e.preventDefault();
      return true;
    }
    const btn = find(a.btn);
    if (!usable(btn)) return false;
    e.preventDefault();
    if (a.id !== "settings") close(); // 다른 창을 단축키로 열면 설정 메뉴는 닫음
    btn.click();
    return true;
  }

  return { open, close, openKeys, closeKeys, onKey, keys: () => Object.assign({}, keys) };
})();
