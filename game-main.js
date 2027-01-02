// =============================================================
// game-main.js — 코인, 알림, 친구 방 구경, 세로 창, 앱 설치, 새 버전 알림, 게임 루프
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
// =============================================================

// ---- 코인 --------------------------------------------------------
const COINS_PER_MINUTE = 2;      // 1분에 받는 코인

// 산타 세트(산타 모자·수염·옷·크리스마스 목도리) 중 몇 개를 입었는지
function santaSetCount(look = save.look) {
  return SANTA_SET.filter((id) => [look.acc, look.face, look.neck, look.outer].includes(id)).length;
}
// 보너스는 크리스마스 상점 기간(11월~1월, isXmasSeason)에만
function santaSetOn(look = save.look) { return isXmasSeason() && santaSetCount(look) >= SANTA_SET_MIN; }
// 1분에 받는 코인 (산타 세트를 입으면 더 받음)
function coinsPerMinute() {
  return COINS_PER_MINUTE + (santaSetOn() ? SANTA_SET_BONUS : 0);
}
const OFFLINE_MAX_MINUTES = 180; // 꺼져 있을 때 최대 몇 분치까지 쌓이는지
const coinPop = byId("coin-pop");

function updateCoins(gained) {
  coinText.textContent = save.coins.toLocaleString();
  updateCoinRate();
  if (gained) {
    coinPop.textContent = "+" + gained;
    coinPop.classList.remove("show");
    void coinPop.offsetWidth; // 애니메이션 다시 시작
    coinPop.classList.add("show");
  }
  updateShopButtons();
}

// 지난번 계산 이후 흐른 시간만큼 코인을 줍니다.
// 2분 넘게 소식이 없었으면 꺼져 있던 것으로 보고 최대 180분까지만 쳐 줍니다.
function earn() {
  updatePetHeartPill(); // 로그인·날짜가 바뀐 것을 반영
  if (visiting) return; // 친구 방 구경 중에는 멈춤 (돌아오면 그동안의 코인이 한꺼번에 들어옴)
  if (typeof Focus !== "undefined") Focus.update();
  const nowMs = Date.now();
  const gap = Math.max(0, nowMs - save.lastSeen);
  const offline = gap > 2 * 60 * 1000;
  save.carryMs += offline ? Math.min(gap, OFFLINE_MAX_MINUTES * 60 * 1000) : gap;
  const minutes = Math.floor(save.carryMs / 60000);
  save.carryMs -= minutes * 60000;
  save.lastSeen = nowMs;
  if (minutes > 0) {
    const gained = minutes * coinsPerMinute();
    save.coins += gained;
    updateCoins(gained);
    if (offline) toast(`자리를 비운 동안 ${gained}코인이 모였어요.`);
  }
  Save.save(save, { auto: true }); // 코인이 쌓이는 것은 자동 저장
}

// 테스트용: 주소 뒤에 ?coins=1000 을 붙이면 코인이 그 값으로 바뀝니다.
// 만들면서 확인할 때(파일로 직접 열기, localhost)만 동작하고, 실제 사이트에서는 무시합니다.
const LOCAL_TEST = location.protocol === "file:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
if (LOCAL_TEST && params.has("coins")) {
  save.coins = Number(params.get("coins")) || 0;
  Save.save(save);
}

// ---- 알림 --------------------------------------------------------
const toastEl = byId("toast");
let toastTimer = null;
// 예전에 고른 배경 사진(기능을 뺌)은 이 기기 저장 공간에서 지움
try { localStorage.removeItem("cozyroom-bg-photo"); } catch (e) { /* 저장소를 못 쓰면 그대로 */ }

// ---- 알림 모아 보기 ----
// 친구가 놀러 옴, 선물·하트, 메시지, 친구 요청, 방명록 같은 소식을 기록해 두고 벨 버튼으로 다시 봄.
// 계정 저장에 같이 저장되어 다른 기기에서도 보임 (최근 50개)
const NOTICE_MAX = 50;
const bellBtn = byId("bell-btn"), bellBadge = byId("bell-badge"), noticePanel = byId("notice-panel");

function notify(text, opts = {}) {
  save.notices = save.notices || [];
  const n = { at: Date.now(), text, read: false };
  if (opts.news) n.news = opts.news; // 업데이트 공지: 누르면 공지 창을 다시 엶
  save.notices.unshift(n);
  save.notices.length = Math.min(save.notices.length, NOTICE_MAX);
  Save.save(save);
  if (opts.toast !== false) toast(text);
  renderNotices();
}

// "방금", "5분 전", "3시간 전", "11/16"
function agoText(at) {
  const m = Math.floor((Date.now() - at) / 60000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}시간 전`;
  const d = new Date(at);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function renderNotices() {
  const list = save.notices || [];
  const unread = list.filter((n) => !n.read).length;
  bellBadge.hidden = !unread;
  bellBadge.textContent = unread > 99 ? "99+" : String(unread);
  if (noticePanel.hidden) return;
  const ul = byId("notice-list");
  ul.innerHTML = "";
  if (!list.length) {
    const li = document.createElement("li");
    li.className = "notice-empty";
    li.textContent = "새 알림이 없어요.";
    ul.append(li);
  }
  for (const n of list) {
    const li = document.createElement("li");
    li.className = (n.read ? "" : "new") + (n.news ? " link" : "");
    if (n.news && typeof News !== "undefined") li.addEventListener("click", () => News.open(n.news));
    const text = document.createElement("span");
    text.textContent = n.text;
    const at = document.createElement("small");
    at.textContent = agoText(n.at);
    li.append(text, at);
    ul.append(li);
  }
  byId("notice-clear").hidden = !list.length;
}

function toggleNotices(open = noticePanel.hidden) {
  noticePanel.hidden = !open;
  bellBtn.classList.toggle("active", open);
  if (!open) {
    // 닫을 때 읽음 처리 (열어 둔 동안은 새 알림 표시가 남아 있게)
    if ((save.notices || []).some((n) => !n.read)) { save.notices.forEach((n) => { n.read = true; }); Save.save(save); }
  }
  renderNotices();
}

bellBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleNotices(); });
byId("notice-clear").addEventListener("click", () => { save.notices = []; Save.save(save); renderNotices(); });
noticePanel.addEventListener("click", (e) => e.stopPropagation());
// 바깥을 누르면 닫힘 (작은 창으로 옮겨져도 동작하게 방 화면 기준)
app.addEventListener("click", () => { if (!noticePanel.hidden) toggleNotices(false); });
renderNotices();

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 3000);
}

updateCoins();
earn();
setInterval(earn, 5000);
document.addEventListener("visibilitychange", earn);
window.addEventListener("pagehide", earn);

// ---- 친구 방 구경 ------------------------------------------------
// 친구의 공개 정보(방 배치, 캐릭터, 반려동물, 사는 곳)로 잠시 방을 바꿔 그립니다.
// 구경하는 동안에는 저장·코인·타이머가 멈추고, 돌아오면 내 데이터로 되돌아갑니다.
function visitSave(snap) {
  const roomId = roomById(snap.roomId) ? snap.roomId : "studio";
  // 친구가 가진 방 전부 (예전 정보에는 지금 방만 있음)
  const here = (snap.rooms || {})[roomId] || {};
  const rooms = Object.assign({}, snap.rooms || {}, { [roomId]: { layout: snap.layout, styles: snap.styles, name: here.name, size: here.size, stairs: here.stairs } });
  const ids = roomList(Object.keys(rooms)).map((r) => r.id).filter((id) => rooms[id]);
  return Object.assign(Save.defaults(), {
    roomId,
    ownedRooms: ids,
    layouts: Object.fromEntries(ids.map((id) => [id, Array.isArray(rooms[id].layout) ? rooms[id].layout : []])),
    roomStyles: Object.fromEntries(ids.map((id) => [id, rooms[id].styles || {}])),
    roomSizes: Object.fromEntries(ids.filter((id) => rooms[id].size > 0).map((id) => [id, Number(rooms[id].size) || 0])), // 넓힌 단계
    stairsAt: Object.fromEntries(ids.filter((id) => Number.isFinite(rooms[id].stairs)).map((id) => [id, rooms[id].stairs])), // 옮긴 계단
    // 친구가 바꾼 방 이름 (글자만, 길이 제한)
    roomNames: Object.fromEntries(ids.filter((id) => typeof rooms[id].name === "string" && rooms[id].name.trim())
      .map((id) => [id, rooms[id].name.trim().slice(0, ROOM_NAME_MAX)])),
    lampOn: snap.lampOn !== false,
    look: snap.look || {},
    pet: snap.pet || null,
    pets: Array.isArray(snap.pets) ? snap.pets : snap.pet ? [snap.pet] : [],
    petsWith: Array.isArray(snap.pets) ? snap.pets : snap.pet ? [snap.pet] : [],
    profile: { name: snap.name || "", city: snap.city || null },
    timer: snap.timer || { length: 25, mode: null, endAt: 0, remain: 0 },
    profileDone: true,
    decorDone: Object.fromEntries(ids.map((id) => [id, true])), // 친구 방은 친구가 꾸민 그대로
    pianoV2: true,
    antiqueV2: true,
  });
}

function startVisit(friend, snap) {
  if (!visiting) ownSave = save;
  setEditing(false);
  closeShop();
  if (typeof Focus !== "undefined") Focus.close();
  if (typeof Minigames !== "undefined") Minigames.closeAll();
  Save.locked = true; // 구경하는 동안 내 저장 데이터를 건드리지 않게
  save = visitSave(snap || {});
  if (!(snap && snap.pianoV2)) migratePianoLayouts(save.layouts); // 친구가 아직 새 버전을 안 열었으면 예전 피아노 자리를 맞춰 그림
  if (!(snap && snap.antiqueV2)) migrateAntiqueLayouts(save); // 화장대·엔티크 옷장도 같게
  visiting = { id: friend.id, name: friend.name, home: save.roomId }; // home: 친구가 지금 있는 방
  save.look = normLook(save.look);
  setVisitingClass(true);
  byId("visit-name").textContent = `${friend.name || "친구"}의 방`;
  byId("title").textContent = `${friend.name || "친구"}의 방 · 구경 중`;
  setRoom(save.roomId);
  placeGuest();
  renderVisitRooms();
  refreshWeather(true);
  toast(`${friend.name || "친구"}님 방에 놀러 왔어요. 노란 표시가 있는 캐릭터가 나예요.`);
}

// 친구가 방을 여러 개 가졌으면 방 이름 버튼으로 옮겨 다니며 구경
function renderVisitRooms() {
  const box = byId("visit-rooms");
  box.innerHTML = "";
  const list = roomList(save.ownedRooms).filter((r) => save.ownedRooms.includes(r.id));
  box.hidden = list.length < 2;
  for (const r of list) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "visit-room" + (r.id === room.id ? " active" : "");
    b.textContent = roomLabel(r);
    b.addEventListener("click", () => visitRoom(r.id));
    box.append(b);
  }
}

function visitRoom(id) {
  if (!visiting || id === room.id) return;
  save.roomId = id;
  setRoom(id);
  placeGuest();
  renderVisitRooms();
  if (typeof Friends !== "undefined" && Friends.changeAwayRoom) Friends.changeAwayRoom(id);
}

// "친구 방 구경 중" 표시: 원래 창과 작은 창(위에 띄우기) 둘 다에 붙여야 '내 방으로' 줄이 보임
function setVisitingClass(on) {
  document.body.classList.toggle("visiting", on);
  if (typeof pipWin !== "undefined" && pipWin) pipWin.document.body.classList.toggle("visiting", on);
}

function endVisit() {
  if (!visiting) return;
  save = ownSave;
  ownSave = null;
  visiting = null;
  Save.locked = false;
  setVisitingClass(false);
  const myName = save.profile && save.profile.name;
  byId("title").textContent = myName ? `${myName}의 방` : "My Cozy Room";
  setRoom(save.roomId);
  refreshWeather(true);
  updateCoins();
  earn();
  if (typeof Attendance !== "undefined") Attendance.check(); // 구경하는 동안 날이 바뀌었으면 도장
}

// ---- 항상 위에 띄우기 (Document Picture-in-Picture) ---------------
let pipWin = null;

function updatePipButton() {
  // '위에 띄우기'는 없앰: 이 버튼은 세로 창 안에서만 '돌아가기'로 보임
  pipBtn.textContent = "돌아가기";
  pipBtn.hidden = !pipWin;
}

// 세로 창 닫기 ('돌아가기' 버튼)
function togglePip() {
  if (pipWin) pipWin.close();
}

// 세로 창: '항상 위'가 아닌 보통 창으로 세로 보기를 엶 (다른 창 뒤로 갈 수 있음)
function openSideWindow() {
  if (pipWin) pipWin.close();
  const w = 390, sc = window.screen;
  const left = (sc.availLeft || 0) + sc.availWidth - w, top = sc.availTop || 0;
  const win = window.open("", "cozy-side", `popup,width=${w},height=${sc.availHeight},left=${left},top=${top}`);
  if (!win) { pipNote.textContent = "세로 창을 열지 못했어요. 브라우저의 팝업 차단을 풀어 주세요."; return; }
  win.document.open();
  win.document.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body></body></html>');
  win.document.close();
  moveAppTo(win);
  if (typeof Side !== "undefined") Side.open(win); // 바로 세로 보기로
}

// 페이지 스타일을 새 창으로 복사 (세로 창, 대화 새 창에서 함께 씀)
function copyStylesTo(win) {
  for (const sheet of document.styleSheets) {
    try {
      const style = win.document.createElement("style");
      style.textContent = [...sheet.cssRules].map((r) => r.cssText).join("\n");
      win.document.head.appendChild(style);
    } catch (e) {
      const link = win.document.createElement("link");
      link.rel = "stylesheet";
      link.href = sheet.href;
      win.document.head.appendChild(link);
    }
  }
}

// 방 화면(app)을 작은 창·세로 창으로 옮김 (닫히면 원래 자리로)
function moveAppTo(win) {
  pipWin = win;
  copyStylesTo(win);
  win.document.title = "My Cozy Room";
  win.document.addEventListener("keydown", onKey);
  win.document.body.classList.add("pip");
  if (visiting) win.document.body.classList.add("visiting"); // 구경 중에 창을 열었을 때
  win.document.body.append(app);
  win.addEventListener("resize", () => { if (typeof SideDeco !== "undefined") SideDeco.update(); }); // 창 크기가 바뀌면 방 장식 크기도
  placeholder.hidden = false;
  pipNote.textContent = "";
  updatePipButton();
  if (typeof Side !== "undefined") Side.pip(true); // 세로 보기 버튼 보이기
  startLoop();
  // 창이 닫히면 원래 자리로 돌아오기
  win.addEventListener("pagehide", () => {
    if (pipWin !== win) return;
    if (typeof Side !== "undefined") Side.pip(false);
    appHome.prepend(app);
    placeholder.hidden = true;
    pipWin = null;
    updatePipButton();
    startLoop();
    if (typeof SideDeco !== "undefined") SideDeco.reset(); // 방 장식을 본화면 크기에 맞춰 바로 다시 그림
  });
}
// 원래 탭을 닫으면 세로 창도 닫음
window.addEventListener("pagehide", () => { if (pipWin) pipWin.close(); });

pipBtn.addEventListener("click", togglePip);
byId("side-win-btn").addEventListener("click", openSideWindow);

// ---- 앱으로 설치 ('내 정보' 안에서) ----
// PC·안드로이드 크롬: 브라우저가 "설치할 수 있음"을 알려 주면 [설치] 버튼.
// 아이폰: 버튼으로 설치할 수 없어서 사파리 '홈 화면에 추가' 방법을 안내. 이미 앱으로 열었으면 줄을 숨김
const installBtn = byId("install-btn"), appRow = byId("pf-app"), appStatus = byId("pf-app-status");
let installEvent = null;
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalledApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// 줄은 늘 보이게 하고, 설치할 수 없을 때는 이유를 글로 안내 (버튼이 사라져 헷갈리지 않게)
function updateInstallRow() {
  appRow.hidden = false;
  if (isInstalledApp()) {
    installBtn.hidden = true;
    appStatus.textContent = "지금 앱으로 열려 있어요";
  } else if (installEvent) {
    appRow.hidden = false; installBtn.hidden = false;
    appStatus.textContent = "아이콘으로 바로 열 수 있어요";
  } else if (isIOS()) {
    appRow.hidden = false; installBtn.hidden = true;
    appStatus.textContent = "사파리 아래 공유 버튼 → '홈 화면에 추가'";
  } else {
    // [설치] 버튼은 크롬·엣지만 지원. 크롬·엣지에서 신호가 없으면 이 기기에 이미 설치한 것
    installBtn.hidden = true;
    const ua = navigator.userAgent;
    const mobile = /Android|Mobi/i.test(ua);
    const chromeOrEdge = /Chrome\/|Edg\//.test(ua) && !/Whale|SamsungBrowser|NAVER|KAKAOTALK|OPR\/|YaBrowser/i.test(ua);
    if (chromeOrEdge) appStatus.textContent = "이 기기에는 이미 설치했어요";
    else if (mobile) appStatus.textContent = "브라우저 메뉴의 '홈 화면에 추가'로 설치하거나, 크롬에서 열어 주세요";
    else appStatus.textContent = "크롬이나 엣지에서 열면 설치할 수 있어요";
  }
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); // 브라우저 기본 안내 대신 내 정보의 [설치]로
  installEvent = e;
  updateInstallRow();
});
installBtn.addEventListener("click", async () => {
  if (!installEvent) return;
  installEvent.prompt();
  const { outcome } = await installEvent.userChoice;
  if (outcome === "accepted") installEvent = null;
  updateInstallRow();
});
window.addEventListener("appinstalled", () => { installEvent = null; updateInstallRow(); toast("앱으로 설치했어요. 홈 화면이나 시작 메뉴의 아이콘으로 열 수 있어요."); });
byId("profile-btn").addEventListener("click", updateInstallRow);
updateInstallRow();
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => { /* 설치만 안 될 뿐 게임은 그대로 */ });
updatePipButton();

// ---- 새 버전 알림 ----------------------------------------------------
// 창을 오래 열어 두면 예전 코드로 계속 돌아서 새 기능이 늦게 들어옴.
// 10분마다(그리고 다시 창을 볼 때) 사이트의 index.html을 받아 게임 버전(game.js?v=)이 바뀌었는지 보고 새로고침을 권함
const updateBar = byId("update-bar");
const myVersion = ((document.querySelector('script[src*="game.js?v="]') || {}).src || "").split("v=")[1] || "";
let skipVersion = "", lastVersionCheck = 0;
async function checkVersion() {
  if (!/^https?:$/.test(location.protocol) || !myVersion || Date.now() - lastVersionCheck < 60 * 1000) return;
  lastVersionCheck = Date.now();
  try {
    const text = await (await fetch(`index.html?check=${Date.now()}`, { cache: "no-store" })).text();
    const m = text.match(/game\.js\?v=([\w-]+)/);
    if (m && m[1] !== myVersion && m[1] !== skipVersion) { updateBar.dataset.v = m[1]; updateBar.hidden = false; }
  } catch (e) { /* 다음에 다시 */ }
}
byId("update-reload").addEventListener("click", () => {
  if (!visiting) Save.save(save); // 내 방이면 지금 상태를 저장하고
  location.reload();
});
byId("update-later").addEventListener("click", () => { skipVersion = updateBar.dataset.v || ""; updateBar.hidden = true; }); // 이 버전은 다시 묻지 않음
setInterval(checkVersion, 10 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) checkVersion(); });
setTimeout(checkVersion, 30 * 1000);

// ---- 게임 루프 ---------------------------------------------------
let lastTick = performance.now();
let loopToken = 0;

function tick(dt) {
  time += dt;
  const w = weatherNow();
  storm = w === "storm";
  weather = storm ? "rain" : w; // 뇌우는 비로 그리고, 번개만 더함
  if (typeof Focus !== "undefined") Focus.update();
  const h = hourNow();
  const phase = phaseOf(h);

  updateHero(dt, h);
  eachPet(() => updatePet(dt, h));
  updateGuest(dt);
  updateWalkers(dt);

  currentPhase = phase;
  ctx.setTransform(RES, 0, 0, RES, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, W, H);
  drawOutside();
  drawShell();
  drawWallPattern();
  drawFloorPattern();
  drawEditGrid(); // 꾸미기 중에만 바닥 칸 (game-edit.js)
  drawOutsideFront();
  drawWindow(phase);
  drawClock();
  floorItems.forEach(drawItem);
  drawEditMarker("under");
  wallItems.forEach(drawItem);
  if (drag && drag.wall) {
    drawEditMarker("drag");
    if (!drag.valid) tintItem(drag.item, "rgba(230, 70, 70, 0.45)");
  }
  drawObjects();
  drawEditMarker("over");
  drawFront();
  drawLighting(phase);
  if (artStyle === "detail") drawSceneOutline();
  drawEffects();
  drawLightning(dt);

  // 배경색도 시간에 따라 조금씩 바뀝니다.
  const bg = mixColor(PALETTE.bgDay, PALETTE.bgNight, DARKNESS[phase] * 2);
  vctx.fillStyle = bg;
  vctx.fillRect(0, 0, view.width, view.height);
  // 작은 창에서 남는 공간도 방 배경색으로 (빈 띠가 보이지 않게)
  if (pipWin && pipWin.document.body.dataset.bg !== bg) { pipWin.document.body.dataset.bg = bg; pipWin.document.body.style.background = bg; }
  vctx.imageSmoothingEnabled = false;
  drawView(dt); // 크게 보는 중이면 보이는 부분만 잘라서 (game-zoom.js)
  if (editing) placeSelFloat(); // 꾸미기 중 고른 가구 옆 버튼이 가구를 따라가게 (game-edit.js)

  const d = now();
  const city = cityWeather() && myCity();
  const label = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
    + (city ? ` · ${city.name} ${weatherName()}` : weather !== "clear" ? ` · ${weatherName()}` : "");
  if (clockText.textContent !== label) clockText.textContent = label;
}

function weatherName() {
  return storm ? WEATHER_NAMES.storm : WEATHER_NAMES[weather];
}

// 천둥번개: 가끔 방 전체가 두 번 번쩍임
let flashT = 0, nextFlash = 6;
function drawLightning(dt) {
  if (!storm) return;
  if (time > nextFlash) { flashT = 0.45; nextFlash = time + 8 + Math.random() * 16; }
  if (flashT <= 0) return;
  flashT -= dt;
  const a = flashT > 0.33 ? 0.35 : flashT > 0.24 ? 0.05 : flashT > 0 ? 0.22 : 0;
  ctx.fillStyle = `rgba(255, 255, 240, ${a})`;
  ctx.fillRect(0, 0, W, H);
}

// 작은 창이 열려 있으면 그 창 기준으로 화면을 갱신합니다.
// (원래 탭이 최소화되어도 멈추지 않도록)
function startLoop() {
  const token = ++loopToken;
  const step = () => {
    if (token !== loopToken) return;
    const t = performance.now();
    if (t - lastTick >= 1000 / FPS - 1) {
      tick(Math.min(0.1, (t - lastTick) / 1000));
      lastTick = t;
    }
    (pipWin || window).requestAnimationFrame(step);
  };
  (pipWin || window).requestAnimationFrame(step);
}

startLoop();
// 창이 다른 창 뒤에 가려지면 브라우저가 화면 갱신을 멈출 수 있음: 1초 넘게 멈추면 대신 한 번씩 계산
setInterval(() => {
  const t = performance.now();
  if (t - lastTick > 1500) { tick(Math.min(0.1, (t - lastTick) / 1000)); lastTick = t; }
}, 1000);
