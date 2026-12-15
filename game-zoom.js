// =============================================================
// game-zoom.js — 확대·축소: 방을 크게 보기, 화면 옮기기, 캐릭터 따라가기
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
//
// 방은 늘 같은 크기로 그리고(buf), 화면(view)에 옮겨 그릴 때 보이는 부분만 잘라 크게 그립니다.
// 그래서 캐릭터·가구·방이 함께 같은 배율로 커지고, 클릭 위치는 toGamePos에서 되돌려 계산합니다.
// =============================================================

const ZOOMS = [1, 1.5, 2];        // 배율 단계 (1 = 방 전체)
const ZOOM_KEY = "cozyroom-zoom"; // 이 기기에만 저장 (배율 단계, 캐릭터 따라가기)
const VIEW_SCALE = 2;             // 화면 캔버스를 buf의 2배로 (어느 배율에서도 도트가 고르게 커지도록)
const ZOOM_DRAG_MIN = 5;          // 이만큼(화면 px) 움직여야 화면 옮기기로 봄 (그보다 짧으면 클릭)
const FOLLOW_SPEED = 3;           // 캐릭터 따라가기 속도 (클수록 빨리 따라감)

view.width = W * RES * VIEW_SCALE;
view.height = H * RES * VIEW_SCALE;

const cam = { level: 0, x: W / 2, y: H / 2, follow: true };
try {
  const saved = JSON.parse(localStorage.getItem(ZOOM_KEY) || "{}");
  if (Number.isInteger(saved.level)) cam.level = Math.max(0, Math.min(ZOOMS.length - 1, saved.level));
  if (typeof saved.follow === "boolean") cam.follow = saved.follow;
} catch (e) { /* 기본값 */ }

const zoomOf = () => ZOOMS[cam.level];
const zoomed = () => cam.level > 0;

function saveZoom() {
  try { localStorage.setItem(ZOOM_KEY, JSON.stringify({ level: cam.level, follow: cam.follow })); } catch (e) { /* 이번에만 */ }
}

// 화면에 보이는 buf 범위 (buf 픽셀, 정수로 맞춰야 도트가 고르게 보임)
function viewSrc() {
  const z = zoomOf();
  const sw = Math.round((W * RES) / z), sh = Math.round((H * RES) / z);
  const cx = Math.max(W / z / 2, Math.min(W - W / z / 2, cam.x));
  const cy = Math.max(H / z / 2, Math.min(H - H / z / 2, cam.y));
  const sx = Math.max(0, Math.min(W * RES - sw, Math.round((cx - W / z / 2) * RES)));
  const sy = Math.max(0, Math.min(H * RES - sh, Math.round((cy - H / z / 2) * RES)));
  return { sx, sy, sw, sh };
}

// 화면 가장자리 밖으로 나가지 않게 가운데 위치를 맞춤
function clampCam() {
  const z = zoomOf();
  cam.x = Math.max(W / z / 2, Math.min(W - W / z / 2, cam.x));
  cam.y = Math.max(H / z / 2, Math.min(H - H / z / 2, cam.y));
}

// 지금 따라갈 캐릭터의 화면 위치 (친구 방 구경 중이면 놀러 간 내 캐릭터)
function followPoint() {
  const p = typeof guestVisible === "function" && guestVisible() ? guestScreen() : heroScreen();
  return { x: p.x, y: p.y - 8 }; // 발끝보다 조금 위(몸 가운데)를 화면 가운데로
}

// 배율 바꾸기. at(게임 좌표)을 주면 그 점이 화면에서 같은 자리에 남도록 (휠·손가락 위치 기준)
function setZoom(level, at = null) {
  level = Math.max(0, Math.min(ZOOMS.length - 1, level));
  if (level === cam.level) return false;
  const before = zoomOf();
  cam.level = level;
  if (!zoomed()) {
    cam.x = W / 2;
    cam.y = H / 2;
  } else if (at) {
    const k = before / zoomOf();
    cam.x = at.x - (at.x - cam.x) * k;
    cam.y = at.y - (at.y - cam.y) * k;
  } else if (cam.follow) {
    Object.assign(cam, followPoint());
  }
  clampCam();
  saveZoom();
  renderZoomCtl();
  applyTouchMode();
  return true;
}

// 휴대폰: 꾸미는 중이거나 크게 볼 때는 화면을 끌어도 페이지가 밀리지 않게.
// 그 밖에는 위아래 스크롤만 브라우저에 맡기고, 두 손가락 벌리기는 방 확대로 씀
function applyTouchMode() {
  view.style.touchAction = editing || zoomed() ? "none" : "pan-y";
}

// ---- 화면 그리기 (game-main.js의 tick에서 부름) ----
function drawView(dt) {
  if (zoomed() && cam.follow && !pan) {
    const p = followPoint(), k = Math.min(1, dt * FOLLOW_SPEED);
    cam.x += (p.x - cam.x) * k;
    cam.y += (p.y - cam.y) * k;
    clampCam();
  }
  const s = viewSrc();
  vctx.drawImage(buf, s.sx, s.sy, s.sw, s.sh, 0, 0, view.width, view.height);
}

// ---- 버튼 ----
const zoomInBtn = byId("zoom-in");
const zoomOutBtn = byId("zoom-out");
const followBtn = byId("zoom-follow");

function renderZoomCtl() {
  zoomInBtn.disabled = cam.level >= ZOOMS.length - 1;
  zoomOutBtn.disabled = cam.level <= 0;
  followBtn.hidden = !zoomed();
  followBtn.classList.toggle("active", cam.follow);
  followBtn.setAttribute("aria-pressed", String(cam.follow));
  followBtn.title = cam.follow ? "캐릭터 따라가기 끄기" : "캐릭터 따라가기";
}

zoomInBtn.addEventListener("click", (e) => { e.stopPropagation(); setZoom(cam.level + 1); });
zoomOutBtn.addEventListener("click", (e) => { e.stopPropagation(); setZoom(cam.level - 1); });
followBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  cam.follow = !cam.follow;
  saveZoom();
  renderZoomCtl();
});
renderZoomCtl();
applyTouchMode();

// 키보드: + 크게, - 작게 (글자를 쓰는 중에는 안 함)
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
  if (e.key === "+" || e.key === "=") setZoom(cam.level + 1);
  else if (e.key === "-" || e.key === "_") setZoom(cam.level - 1);
});

// ---- 마우스 휠 (PC) ----
// 트랙패드는 조금씩 여러 번 오므로 모아서 한 단계씩
let wheelSum = 0, wheelAt = 0;
view.addEventListener("wheel", (e) => {
  const dir = e.deltaY < 0 ? 1 : -1;
  // 더 줄일 수 없는데 휠을 내리면 페이지가 그대로 스크롤되게
  if (dir < 0 && !zoomed()) { wheelSum = 0; return; }
  e.preventDefault();
  const t = performance.now();
  if (t - wheelAt > 300) wheelSum = 0;
  wheelAt = t;
  wheelSum += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
  if (Math.abs(wheelSum) < 60) return;
  wheelSum = 0;
  setZoom(cam.level + dir, toGamePos(e));
}, { passive: false });

// ---- 화면 옮기기 (끌기)와 두 손가락 확대 ----
const touches = new Map(); // 누르고 있는 손가락(포인터) 위치
let pan = null;            // 끌고 있는 중 { x, y, camX, camY, moved }
let pinch = null;          // 두 손가락 { dist, at }
let skipClick = false;     // 끌기가 끝난 뒤 따라오는 클릭은 무시

const pointDist = () => {
  const [a, b] = [...touches.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};

view.addEventListener("pointerdown", (e) => {
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (drag) return; // 꾸미기에서 가구를 잡았으면 그쪽이 먼저
  if (touches.size === 2) {
    pan = null;
    const [a, b] = [...touches.values()];
    pinch = { dist: pointDist(), at: toGamePos({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }) };
    return;
  }
  if (!zoomed() || touches.size > 1) return;
  pan = { x: e.clientX, y: e.clientY, camX: cam.x, camY: cam.y, moved: false };
  try { view.setPointerCapture(e.pointerId); } catch (err) { /* 그대로 */ }
});

view.addEventListener("pointermove", (e) => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && touches.size === 2) {
    const d = pointDist();
    if (d > pinch.dist * 1.25 || d < pinch.dist * 0.8) {
      setZoom(cam.level + (d > pinch.dist ? 1 : -1), pinch.at);
      pinch.dist = d;
    }
    skipClick = true;
    return;
  }
  if (pan && !drag) {
    const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
    if (!pan.moved && Math.hypot(dx, dy) < ZOOM_DRAG_MIN) return;
    if (!pan.moved) {
      pan.moved = true;
      if (cam.follow) { cam.follow = false; saveZoom(); renderZoomCtl(); } // 직접 옮기면 따라가기는 끔
    }
    // 화면에서 움직인 거리 → 게임 좌표 거리
    const r = view.getBoundingClientRect();
    const scale = Math.min(r.width / view.width, r.height / view.height) * view.width / W * zoomOf();
    cam.x = pan.camX - dx / scale;
    cam.y = pan.camY - dy / scale;
    clampCam();
    view.style.cursor = "grabbing";
  } else if (zoomed() && !editing && view.style.cursor === "default") {
    view.style.cursor = "grab";
  }
});

function endPointer(e) {
  touches.delete(e.pointerId);
  if (touches.size < 2) pinch = null;
  if (pan && pan.moved) skipClick = true;
  if (touches.size === 0) pan = null;
}
view.addEventListener("pointerup", endPointer);
view.addEventListener("pointercancel", endPointer);

// 끌기·두 손가락 동작이 끝난 뒤의 클릭은 캐릭터 쓰다듬기 등으로 이어지지 않게 (다른 클릭 처리보다 먼저)
view.addEventListener("click", (e) => {
  if (!skipClick) return;
  skipClick = false;
  e.stopImmediatePropagation();
}, true);
