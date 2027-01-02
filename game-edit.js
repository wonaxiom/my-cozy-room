// =============================================================
// game-edit.js — 클릭과 꾸미기: 클릭, 가구 옮기기, 선택한 가구, 보관함
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
// =============================================================

// ---- 클릭 --------------------------------------------------------
function toGamePos(e) {
  // 작은 창에서는 화면 비율을 유지한 채 가운데 놓이므로 그만큼 보정합니다.
  const r = view.getBoundingClientRect();
  const scale = Math.min(r.width / view.width, r.height / view.height);
  const w = view.width * scale, h = view.height * scale;
  const left = r.left + (r.width - w) / 2, top = r.top + (r.height - h) / 2;
  const fx = (e.clientX - left) / w, fy = (e.clientY - top) / h;
  // 크게 보는 중이면 화면에 보이는 부분(game-zoom.js의 viewSrc)만큼 되돌려 계산
  const s = typeof viewSrc === "function" ? viewSrc() : { sx: 0, sy: 0, sw: W * RES, sh: H * RES };
  return {
    x: (s.sx + fx * s.sw) / RES,
    y: (s.sy + fy * s.sh) / RES,
  };
}

function inside(p, b) {
  return p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
}

function heroBounds() {
  const p = heroScreen();
  const s = heroSize();
  return { x: p.x - s.w / 2, y: p.y - s.h - 1, w: s.w, h: s.h + 1 };
}

// 클릭한 곳의 커튼 창문
function curtainAt(p) {
  return wallItems.find((f) => f.decor === "window" && CLOSABLE_WINDOWS.includes(f.style) && hitItem(f, p)) || null;
}

// 누른 곳의 붙박이 창 번호 (커튼까지 포함한 범위, 없으면 -1)
function fixedWindowAt(p) {
  for (const w of windowsOf()) {
    if (!CLOSABLE_WINDOWS.includes(w.style)) continue;
    const pts = [];
    for (let a = w.y1 - 4; a <= w.y2 + 4; a += 2) for (const z of [w.z1 - 3, w.z2 + 4]) pts.push(project(...surfacePoint(w.wall, a, z)));
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    if (inside(p, box)) return w.index;
  }
  return -1;
}

function lampItem(p) {
  return items.find((f) => f.light && inside(p, screenBounds(f)));
}

function laundryItem(p) {
  return items.find((f) => (isWasher(f) || isRack(f)) && inside(p, screenBounds(f)));
}

view.addEventListener("click", (e) => {
  if (editing) return;
  const p = toGamePos(e);
  for (const w of walkers.values()) {
    if (walkerVisible(w) && inside(p, personBounds(w, w.look))) {
      w.heartT = 1.2;
      w.jumpT = 0.35;
      return;
    }
  }
  if (guestVisible() && inside(p, guestBounds())) {
    guest.heartT = 1.2;
    guest.jumpT = 0.35;
    return;
  }
  const petsFront = petStates.slice().sort((a, b) => (b.x + b.y) - (a.x + a.y)); // 앞에 있는 아이부터
  if (eachPet(() => {
    if (!petVisible() || !inside(p, petBounds())) return false;
    pet.heartT = 1.2;
    pet.jumpT = 0.3;
    if (pet.mode === "sleep") { pet.mode = "idle"; pet.timer = 2; } // 쓰다듬으면 깸
    return true;
  }, petsFront)) return;
  if (hero.mode !== "sleep" && inside(p, heroBounds())) {
    hero.heartT = 1.2;
    hero.jumpT = 0.35;
    hero.waveT = 1.4; // 손 흔들기
    if (USE_MODES.includes(hero.mode) || hero.mode === "toUse") endUse();
    return;
  }
  const curtain = curtainAt(p);
  if (curtain && !visiting) {
    curtain.closed = !curtain.closed;
    saveLayout();
    return;
  }
  const fixedWin = fixedWindowAt(p);
  if (fixedWin >= 0 && !visiting) {
    toggleFixedWindow(fixedWin);
    return;
  }
  const lit = lampItem(p);
  if (lit && !visiting) { toggleLight(lit); return; } // 누른 조명만 켜고 끔
  const laundry = laundryItem(p);
  if (laundry && !visiting) tapLaundry(laundry); // 세탁기 돌리기, 빨래 널기·걷기
});

view.addEventListener("pointermove", (e) => {
  const p = toGamePos(e);
  if (editing) {
    if (stairDrag) {
      moveStairDrag(p);
      view.style.cursor = "grabbing";
      return;
    }
    if (drag) {
      moveDrag(p);
      editBar.classList.toggle("drop", isOverBag(e));
    } else {
      hoverItem = itemAt(p);
    }
    view.style.cursor = drag ? "grabbing" : hoverItem || (loftOf() && !visiting && stairsHit(p)) ? "grab" : "default";
    return;
  }
  const hit = (hero.mode !== "sleep" && inside(p, heroBounds())) || petStates.some((o) => eachPet(() => petVisible() && inside(p, petBounds()), [o]))
    || (guestVisible() && inside(p, guestBounds())) || (!visiting && (lampItem(p) || laundryItem(p) || curtainAt(p) || fixedWindowAt(p) >= 0));
  view.style.cursor = hit ? "pointer" : "default";
});

view.addEventListener("pointerdown", (e) => {
  if (!editing) return;
  const p = toGamePos(e);
  const item = itemAt(p);
  if (!item && loftOf() && !visiting && stairsHit(p)) {
    // 복층 방의 계단: 2층 가장자리를 따라 옆으로만 옮김
    select(null);
    stairDrag = { startA: alongOf(unproject(p.x, p.y, loftOf().z / 2)), from: stairsAt(), valid: true };
    try { view.setPointerCapture(e.pointerId); } catch (err) { /* 끌기는 그대로 */ }
    e.preventDefault();
    return;
  }
  if (!item) { select(null); return; } // 빈 곳을 누르면 고른 가구를 놓아 줌
  select(item);
  startDrag(item, p);
  view.setPointerCapture(e.pointerId);
  e.preventDefault();
});

view.addEventListener("pointerup", (e) => { if (drag) endDrag(e); if (stairDrag) endStairDrag(true); });
view.addEventListener("pointercancel", () => { if (drag) endDrag(null); if (stairDrag) endStairDrag(false); });

// ---- 계단 옮기기 (복층 방) ----
let stairDrag = null; // 끌고 있는 계단 { startA: 잡은 곳(벽을 따라), from, valid }

function moveStairDrag(p) {
  const at = Math.round(stairDrag.from + alongOf(unproject(p.x, p.y, loftOf().z / 2)) - stairDrag.startA);
  const { min, max } = stairsRange(), clamped = Math.max(min, Math.min(max, at));
  save.stairsAt = Object.assign({}, save.stairsAt, { [room.id]: clamped });
  stairDrag.valid = stairsValidAt(clamped);
  refreshItems();
}

function endStairDrag(keep) {
  if (!keep || !stairDrag.valid) save.stairsAt = Object.assign({}, save.stairsAt, { [room.id]: stairDrag.from });
  stairDrag = null;
  saveLayout();
  // 계단을 오르내리던 중이면 계단 앞으로
  if (hero.climb) { hero.climb = false; Object.assign(hero, stairEnds().bottom); }
  hero.routeFor = null;
  afterLayoutChange();
}
view.addEventListener("pointerleave", () => { if (!drag) hoverItem = null; });

// ---- 꾸미기 (가구 옮기기) ------------------------------------------
const GRID = 2;          // 가구가 움직이는 칸 크기
let editing = false;     // 꾸미기 중인지
let drag = null;         // 옮기는 중인 가구 정보
let hoverItem = null;    // 마우스가 올라가 있는 가구
const editBtn = byId("edit-btn");
const editBar = byId("edit-bar");
const bagEl = byId("inventory"); // 꾸미기 칸 안의 보관함 목록

function setEditing(on) {
  editing = on;
  drag = null;
  hoverItem = null;
  editBtn.textContent = on ? "완료" : "꾸미기";
  editBtn.classList.toggle("active", on);
  editBar.hidden = !on;
  if (typeof applyTouchMode === "function") applyTouchMode(); // 휴대폰: 꾸미는 중에는 가구를 끌 때 화면이 같이 밀리지 않게
  else view.style.touchAction = on ? "none" : "";
  if (typeof select === "function") select(null);
  editBar.classList.remove("drop");
  view.style.cursor = "default";
  loftView = "all"; // 꾸미기를 켜면 늘 2층 반투명부터 (game-loft.js)
  updateFloorBtn();
  if (typeof resetUndo === "function") resetUndo(); // 꾸미기를 새로 시작하거나 방을 바꾸면 되돌리기 기록을 비움
  if (on) {
    closeShop();
    if (typeof Focus !== "undefined") Focus.close();
    if (typeof Minigames !== "undefined") Minigames.closeAll();
    if (typeof Friends !== "undefined") Friends.close();
    renderBag();
  }
}

editBtn.addEventListener("click", () => setEditing(!editing));

// 복층 방 꾸미기: '1층만 보기' 버튼 (2층을 숨기고 1층 가구만 또렷하게, 끌어도 1층에만 놓임)
const floorBtn = byId("edit-floor");
function updateFloorBtn() {
  floorBtn.hidden = !(editing && loftOf() && !visiting);
  floorBtn.textContent = loftView === "lower" ? "2층도 보기" : "1층만 보기";
  floorBtn.classList.toggle("active", loftView === "lower");
}
floorBtn.addEventListener("click", () => {
  loftView = loftView === "lower" ? "all" : "lower";
  select(null); // 숨긴 2층 가구를 고른 채로 두지 않게
  updateFloorBtn();
});

const snap = (v) => Math.round(v / GRID) * GRID;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 화면 좌표 → 바닥 좌표 (높이 z 기준)
function unproject(sx, sy, z) {
  const a = (sx - viewOX) / WS, b = 2 * ((sy - viewOY) / WS + z);
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

// 화면 좌표 → 벽 위 좌표 (오른쪽 벽: x·z, 왼쪽 벽: y·z)
function unprojectWall(sx, sy, wall) {
  if (wall === "right") {
    const x = (sx - viewOX) / WS;
    return { a: x, z: x / 2 - (sy - viewOY) / WS };
  }
  const y = (viewOX - sx) / WS;
  return { a: y, z: y / 2 - (sy - viewOY) / WS };
}

// 벽 가구가 걸린 벽 (flip이면 왼쪽 벽)
function wallOf(item) {
  return item.flip ? "left" : "right";
}

// 벽 가구가 벽에서 차지하는 범위 (가로 a1~a2, 높이 z1~z2, 가구 기준)
function wallExtent(item) {
  const wall = wallOf(item);
  let a1 = Infinity, a2 = -Infinity, z1 = Infinity, z2 = -Infinity;
  for (const [dx, dy, dz, w, d, h] of partsOf(item)) {
    const a = wall === "right" ? dx : dy, len = wall === "right" ? w : d;
    a1 = Math.min(a1, a); a2 = Math.max(a2, a + len);
    z1 = Math.min(z1, dz); z2 = Math.max(z2, dz + h);
  }
  return { a1, a2, z1, z2 };
}

function itemHeight(item) {
  if (item.size && itemImage(item)) return item.size[2] || 10;
  return Math.max(...partsOf(item).map((p) => p[2] + p[5]));
}

function overlaps(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.d && b.y < a.y + a.d;
}

// o의 가운데가 base 위에 있는지
function centerOn(o, base) {
  const f = footprint(o), b = footprint(base);
  const cx = f.x + f.w / 2, cy = f.y + f.d / 2;
  return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.d;
}

function pointInPoly(p, pts) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

// 화면의 한 점이 가구 위에 있는지 (상자 모양 그대로 판정)
function hitItem(item, p) {
  if (itemImage(item)) return inside(p, screenBounds(item));
  return partsOf(item).some(([dx, dy, dz, w, d, h]) => {
    const x = item.x + dx, y = item.y + dy, z = item.z + dz;
    const outline = [
      [x, y, z + h], [x + w, y, z + h], [x + w, y, z],
      [x + w, y + d, z], [x, y + d, z], [x, y + d, z + h],
    ];
    return pointInPoly(p, outline.map((q) => project(...q)));
  });
}

// 앞에 있는 가구부터 찾습니다.
function itemAt(p) {
  const order = [...drawOrder].reverse().concat([...wallItems].reverse(), [...floorItems].reverse());
  // drawOrder는 다음 그림을 그릴 때 새로 채워지므로, 되돌리기 직후처럼 방에서 빠진 가구는 건너뜀
  return order.find((it) => items.includes(it) && hitItem(it, p)) || null;
}

// 벽 위에서 가구가 차지하는 사각형 (가로 a, 높이 z)
function wallRect(item) {
  const e = wallExtent(item), a = wallOf(item) === "right" ? item.x : item.y;
  return { a1: a + e.a1, a2: a + e.a2, z1: item.z + e.z1, z2: item.z + e.z2 };
}

// 벽에서 비워 둬야 하는 곳 (창문, 시계, 기차 문)
function wallObstacles(wall) {
  const list = [];
  for (const win of windowsOf()) {
    if (win.wall !== wall) continue;
    if (win.style === "round") list.push({ a1: win.cy - win.r - 3, a2: win.cy + win.r + 3, z1: win.cz - win.r - 3, z2: win.cz + win.r + 3 });
    else if (win.style === "curtain") list.push({ a1: win.y1 - 6, a2: win.y2 + 6, z1: win.z1 - 3, z2: win.z2 + 5 });
    else list.push({ a1: win.y1 - 1, a2: win.y2 + 1, z1: win.z1 - 2, z2: win.z2 + 3 });
  }
  if (room.clock) {
    const [cx, cy, cz] = room.clock;
    const onRight = cy === 0;
    if ((wall === "right") === onRight) {
      const a = onRight ? cx : cy;
      list.push({ a1: a - 7, a2: a + 7, z1: cz - 7, z2: cz + 7 });
    }
  }
  if (room.shape === "train" && wall === "left") list.push({ a1: 7, a2: 21, z1: 0, z2: 29 });
  // 복층 방: 2층 바닥보다 낮은 벽(2층에 가려지는 곳)에는 걸 수 없음
  for (const lr of loftRects()) {
    const z2 = loftOf().z + 1;
    if (wall === "right") list.push({ a1: -1, a2: lr.x + lr.w + 1, z1: -1, z2 });
    if (wall === "left") list.push({ a1: -1, a2: lr.y + lr.d + 1, z1: -1, z2 });
  }
  return list;
}

function rectsOverlap(p, q) {
  return p.a1 < q.a2 && q.a1 < p.a2 && p.z1 < q.z2 && q.z1 < p.z2;
}

// 벽 가구를 지금 위치에 걸 수 있는지
function wallValid(item) {
  const wall = wallOf(item), r = wallRect(item);
  if (wall === "round") return false; // 둥근 벽에는 걸 수 없음
  if (r.a1 < 1 || r.a2 > wallLength(wall) - 1 || r.z1 < (item.floorWall ? 0 : 3)) return false; // 문(floorWall)은 바닥에 붙음
  const top = wall === "right" ? rightWallTop() : Math.min(leftWallTop(r.a1), leftWallTop(r.a2));
  if (r.z2 > top - 1) return false;
  if (wallObstacles(wall).some((o) => rectsOverlap(r, o))) return false;
  return !wallItems.some((o) => o !== item && wallOf(o) === wall && rectsOverlap(r, wallRect(o)));
}

// 바닥 가구를 지금 위치에 놓을 수 있는지 (ignore: 함께 옮기는 물건)
// pad: 다른 가구와 띄울 간격 (자동으로 놓을 때 너무 붙지 않게)
function floorValid(item, ignore = [], pad = 0) {
  if (loftOf() && item.type !== "floor" && Math.abs(item.z - loftOf().z) < 0.01) return loftPlaceValid(item, ignore); // 복층 방의 2층 위
  const fp = footprint(item);
  const corners = [[fp.x, fp.y], [fp.x + fp.w, fp.y], [fp.x, fp.y + fp.d], [fp.x + fp.w, fp.y + fp.d]];
  if (!corners.every(([x, y]) => insideFloor(x, y))) return false;
  if (item.type === "floor") return true;
  const others = objects.filter((o) => o !== item && o.z === 0 && !ignore.includes(o));
  const area = { x: fp.x - pad, y: fp.y - pad, w: fp.w + pad * 2, d: fp.d + pad * 2 };
  if (others.some((o) => overlaps(area, footprint(o)))) return false;
  // 다락방: 낮은 지붕에 닿으면 안 됨
  if (room.shape === "attic" && itemHeight(item) > Math.min(roofZ(fp.y), roofZ(fp.y + fp.d))) return false;
  // 복층 방: 계단 자리에는 못 놓고, 2층 아래에는 2층 바닥에 닿지 않는 낮은 가구만
  const sr = stairsRect();
  if (sr && overlaps(fp, stairsFoot())) return false;
  // 나무 위 아지트: 바닥 문 위에는 가구를 놓지 않음 (러그 등 바닥에 까는 것은 위에서 이미 통과)
  const hr = hatchRect();
  if (hr && overlaps(fp, hr)) return false;
  if (loftOf() && overLoft(fp) && item.z + itemHeight(item) > loftOf().z - LOFT_THICK - 1) return false;
  return true;
}

function startDrag(item, p) {
  const wall = item.type === "wall" ? wallOf(item) : null;
  const fp = footprint(item);
  // 위에 올려진 물건은 함께 옮깁니다.
  const carried = item.surface
    ? objects.filter((o) => o !== item && Math.abs(o.z - (item.z + item.surface)) < 0.01 && centerOn(o, item))
    : [];
  drag = {
    item,
    wall,
    start: wall ? unprojectWall(p.x, p.y, wall) : unproject(p.x, p.y, item.z),
    orig: { x: item.x, y: item.y, z: item.z },
    home: { x: item.x, y: item.y, z: item.z, flip: item.flip }, // 끌기 전 자리 (놓을 수 없으면 여기로)
    rel: { x: fp.x - item.x, y: fp.y - item.y, w: fp.w, d: fp.d },
    carried: carried.map((o) => ({ o, dx: o.x - item.x, dy: o.y - item.y, dz: o.z - item.z, orig: { x: o.x, y: o.y, z: o.z } })),
    valid: true,
  };
}

function moveDrag(p) {
  const { item } = drag;
  let { orig } = drag;

  // 벽에 거는 가구
  if (drag.wall) {
    // 손가락(마우스)이 방 모서리를 넘어 반대쪽 벽으로 가면 그 벽으로 옮겨 걸기
    const target = p.x >= viewOX ? "right" : "left";
    if (target !== drag.wall && room.shape !== "attic" && room.shape !== "round") {
      const was = { flip: item.flip, x: item.x, y: item.y };
      item.flip = target === "left";
      const cur = unprojectWall(p.x, p.y, target), e = wallExtent(item);
      const a = snap(cur.a - (e.a1 + e.a2) / 2);
      if (target === "right") { item.x = a; item.y = 0; } else { item.x = 0; item.y = a; }
      drag.wall = target;
      drag.start = cur;
      drag.orig = { x: item.x, y: item.y, z: item.z };
      if (!Number.isFinite(a)) Object.assign(item, was);
    }
    const cur = unprojectWall(p.x, p.y, drag.wall);
    const e = wallExtent(item);
    orig = drag.orig;
    const da = cur.a - drag.start.a;
    const top = drag.wall === "right" ? rightWallTop() : (room.wallHeight || room.peakHeight);
    item.z = item.floorWall ? 0 : clamp(snap(orig.z + cur.z - drag.start.z), 3 - e.z1, top - e.z2 - 1);
    const len = wallLength(drag.wall);
    if (drag.wall === "right") item.x = clamp(snap(orig.x + da), 1 - e.a1, len - e.a2 - 1);
    else item.y = clamp(snap(orig.y + da), 1 - e.a1, len - e.a2 - 1);
    drag.valid = wallValid(item);
    return;
  }

  // 바닥에 놓는 가구
  const cur = unproject(p.x, p.y, orig.z);
  const r = drag.rel;
  const carriedSet = drag.carried.map((c) => c.o);
  // 복층 방: 화면에서 같은 자리에 보이는 2층 위치가 2층 안이면 2층에 놓음 (2층 높이만큼 안쪽으로 옮긴 자리)
  if (loftOf() && item.type !== "floor" && loftView !== "lower") { // 1층만 보기 중에는 1층에만
    const h = loftOf().z, px = orig.x + cur.x - drag.start.x, py = orig.y + cur.y - drag.start.y;
    item.x = snap(px + h - orig.z);
    item.y = snap(py + h - orig.z);
    if (inLoft(footprint(item))) {
      const support = item.small && objects.find((o) => o !== item && o.surface && itemLv(o) && !carriedSet.includes(o) && centerOn(item, o));
      item.z = support ? support.z + support.surface : h;
      drag.valid = support ? true : loftPlaceValid(item, carriedSet);
      for (const c of drag.carried) { c.o.x = item.x + c.dx; c.o.y = item.y + c.dy; c.o.z = item.z + c.dz; }
      return;
    }
    item.x = clamp(snap(px - orig.z), -r.x, RW() - r.x - r.w);
    item.y = clamp(snap(py - orig.z), -r.y, RD() - r.y - r.d);
  } else {
    item.x = clamp(snap(orig.x + cur.x - drag.start.x), -r.x, RW() - r.x - r.w);
    item.y = clamp(snap(orig.y + cur.y - drag.start.y), -r.y, RD() - r.y - r.d);
  }

  if (item.type === "floor") {
    drag.valid = true;
  } else {
    const support = item.small && objects.find((o) => o !== item && o.surface && !carriedSet.includes(o) && centerOn(item, o));
    if (support) {
      item.z = support.z + support.surface;
      drag.valid = true;
    } else {
      item.z = 0;
      drag.valid = floorValid(item, carriedSet);
    }
  }
  for (const c of drag.carried) {
    c.o.x = item.x + c.dx;
    c.o.y = item.y + c.dy;
    c.o.z = item.z + c.dz;
  }
}

function endDrag(e) {
  editBar.classList.remove("drop");

  // 보관함 위에 놓으면 다시 보관함으로
  if (e && isOverBag(e)) {
    Object.assign(drag.item, drag.home);
    for (const c of drag.carried) Object.assign(c.o, c.orig);
    const item = drag.item;
    drag = null;
    storeItem(item);
    return;
  }

  if (!drag.valid) {
    Object.assign(drag.item, drag.home);
    for (const c of drag.carried) Object.assign(c.o, c.orig);
  } else {
    saveLayout();
  }
  drag = null;
  afterLayoutChange();
}

// 가구 위에 올려 둔 물건들
function itemsOn(item) {
  if (!item.surface) return [];
  return objects.filter((o) => o !== item && Math.abs(o.z - (item.z + item.surface)) < 0.01 && centerOn(o, item));
}

// 보관함에 넣기 (위에 올린 물건도 함께)
function storeItem(item) {
  const back = [item, ...itemsOn(item)];
  items = items.filter((it) => !back.includes(it));
  back.forEach((it) => addToBag(it.id));
  if (selected && back.includes(selected)) select(null);
  saveLayout();
  afterLayoutChange();
  renderBag();
  toast(back.length > 1 ? "올려 둔 물건과 함께 보관함에 넣었어요." : "보관함에 넣었어요.");
}

// 방향 돌리기 (누를 때마다 시계 방향으로 90도씩, 네 번이면 처음으로)
// 위에 올린 물건도 함께 돌아갑니다.
function rotateItem(item) {
  if (item.type === "wall") {
    moveToOtherWall(item);
    return;
  }
  const carried = itemsOn(item);
  const before = [item, ...carried].map((o) => ({ o, x: o.x, y: o.y, rot: o.rot }));
  const f = footprint(item);
  const centers = carried.map((o) => {
    const g = footprint(o);
    return [g.x + g.w / 2, g.y + g.d / 2];
  });
  const restore = () => before.forEach((b) => Object.assign(b.o, { x: b.x, y: b.y, rot: b.rot }));

  item.rot = nextRot(item);
  const g = footprint(item);
  // 가운데를 유지하는 자리부터, 안 되면 모서리를 맞춘 자리로
  const cx = f.x + f.w / 2, cy = f.y + f.d / 2;
  const ox = item.x - g.x, oy = item.y - g.y; // 가구 기준점과 영역 모서리의 차이
  const tries = [
    [Math.round((cx - g.w / 2) / GRID) * GRID + ox, Math.round((cy - g.d / 2) / GRID) * GRID + oy],
    [f.x + ox, f.y + oy],
    [f.x + f.w - g.w + ox, f.y + oy],
    [f.x + ox, f.y + f.d - g.d + oy],
    [f.x + f.w - g.w + ox, f.y + f.d - g.d + oy],
  ];
  const place = ([x, y]) => {
    item.x = x;
    item.y = y;
    const n = footprint(item);
    carried.forEach((o, i) => {
      // 옛 영역 안의 위치를 90도 돌려서 새 영역에 옮김
      const [px, py] = centers[i];
      const nx = n.x + (f.y + f.d - py), ny = n.y + (px - f.x);
      o.rot = (rotOf(o) + 1) % 4;
      const h = footprint(o);
      o.x += nx - (h.x + h.w / 2);
      o.y += ny - (h.y + h.d / 2);
    });
    return item.z > 0 || floorValid(item, carried);
  };
  for (const t of tries) {
    if (place(t)) {
      saveLayout();
      afterLayoutChange();
      return;
    }
    restore();
    item.rot = nextRot(item);
  }
  restore();
  toast("돌릴 공간이 없어요. 주변을 조금 비워 주세요.");
}

// 벽 장식을 반대쪽 벽으로 옮김: 같은 높이·같은 위치부터, 안 되면 그 벽의 빈자리
function moveToOtherWall(item) {
  if (room.shape === "attic" || room.shape === "round") {
    toast("이 방은 한쪽 벽에만 걸 수 있어요.");
    return;
  }
  const before = { flip: item.flip, x: item.x, y: item.y, z: item.z };
  const a = item.flip ? item.y : item.x;
  item.flip = !item.flip;
  if (item.flip) { item.x = 0; item.y = a; } else { item.x = a; item.y = 0; }
  if (!wallValid(item)) {
    const wall = wallOf(item);
    let ok = false;
    for (let dz = 0; dz <= 30 && !ok; dz += GRID) {
      for (const z of [before.z - dz, before.z + dz]) {
        for (let aa = 2; aa < wallLength(wall) && !ok; aa += GRID) {
          if (item.flip) { item.x = 0; item.y = aa; } else { item.x = aa; item.y = 0; }
          item.z = z;
          ok = wallValid(item);
        }
        if (ok) break;
      }
    }
    if (!ok) {
      Object.assign(item, before);
      toast("반대쪽 벽에 빈자리가 없어요.");
      return;
    }
  }
  saveLayout();
  afterLayoutChange();
}

// ---- 선택한 가구 (꾸미기 중) ----
let selected = null;
const selFloat = byId("sel-float"); // 고른 가구 옆의 동그란 버튼

function select(item) {
  selected = item;
  if (item) {
    // 벽 장식은 돌리는 대신 반대쪽 벽으로 옮김
    const wall = item.type === "wall";
    const rot = byId("sel-rotate");
    rot.setAttribute("aria-label", wall ? "반대쪽 벽으로" : "방향 돌리기");
    rot.title = wall ? "반대쪽 벽으로 (R 키)" : "방향 돌리기 (R 키)";
    rot.querySelector(".sel-tip").textContent = wall ? "반대쪽 벽" : "돌리기";
    const name = FURNITURE[item.id] ? furnName(item.id) : item.name;
    byId("sel-store").setAttribute("aria-label", `${name} 보관함에 넣기`);
  }
  placeSelFloat();
}

// 동그란 버튼을 고른 가구의 오른쪽 옆에 세로로 살짝 비스듬히 놓음 (오른쪽 끝이면 왼쪽에 거울처럼)
// 매 화면마다 부름 (game-main.js의 tick): 확대·화면 옮기기를 해도 가구를 따라감
const FAB = 34, FAB_GAP = 6; // 버튼 지름, 가구와의 간격 (화면 픽셀)
function placeSelFloat() {
  const show = editing && selected && items.includes(selected) && !drag && !bagDrag && !stairDrag && confirmEl.hidden;
  if (!show) { if (!selFloat.hidden) selFloat.hidden = true; return; }
  // 게임 좌표 → 방 칸(.stage) 안의 화면 좌표 (toGamePos의 반대)
  const r = view.getBoundingClientRect(), st = selFloat.parentElement.getBoundingClientRect();
  const scale = Math.min(r.width / view.width, r.height / view.height);
  const w = view.width * scale, h = view.height * scale;
  const left = r.left + (r.width - w) / 2 - st.left, top = r.top + (r.height - h) / 2 - st.top;
  const s = typeof viewSrc === "function" ? viewSrc() : { sx: 0, sy: 0, sw: W * RES, sh: H * RES };
  const toX = (x) => left + ((x * RES - s.sx) / s.sw) * w;
  const toY = (y) => top + ((y * RES - s.sy) / s.sh) * h;
  const b = screenBounds(selected);
  const x1 = toX(b.x), x2 = toX(b.x + b.w), cy = toY(b.y + b.h / 2);
  const small = document.body.classList.contains("pip") || (selFloat.ownerDocument.body.classList.contains("pip"));
  const size = small ? 28 : FAB;
  const flip = x2 + FAB_GAP + size + 8 > st.width && x1 - FAB_GAP - size - 8 > 0; // 오른쪽에 자리가 없으면 왼쪽
  const btns = selFloat.querySelectorAll(".sel-fab");
  btns.forEach((btn, i) => {
    // 위 버튼은 가구 쪽으로, 아래 버튼은 바깥으로 조금 비켜서 호 모양
    const dx = FAB_GAP + (i === 0 ? 0 : size * 0.35);
    const y = cy + (i === 0 ? -size - 3 : 3);
    const x = flip ? x1 - dx - size : x2 + dx;
    btn.style.left = Math.round(Math.max(2, Math.min(st.width - size - 2, x))) + "px";
    btn.style.top = Math.round(Math.max(2, Math.min(st.height - size - 2, y))) + "px";
  });
  selFloat.classList.toggle("flip", flip);
  if (selFloat.hidden) selFloat.hidden = false;
}

byId("sel-rotate").addEventListener("click", () => selected && rotateItem(selected));
byId("sel-store").addEventListener("click", () => selected && storeItem(selected));

// ---- 되돌리기 (꾸미기 중) ----
// 배치를 저장할 때마다(saveLayout) 바로 전 모습을 쌓아 두고, 되돌리면 그 모습으로 돌아갑니다.
// 옮기기, 돌리기, 보관함에 넣기·꺼내기, 계단 옮기기가 모두 들어갑니다. (코인으로 산 것은 되돌리지 않음)
// 꾸미기를 끝내거나 방을 바꾸면 기록을 비웁니다.
const UNDO_MAX = 30;
const undoBtn = byId("edit-undo");
let undoStack = [];
let lastLayout = null; // 마지막으로 저장된 모습 { layout, stairs }
let undoing = false;

function layoutState() {
  return { layout: layoutData(), stairs: (save.stairsAt || {})[room.id] };
}
// 바뀌었는지는 놓인 자리만 비교 (조명이 저절로 켜지고 꺼진 것은 빼고)
const placeKey = (st) => JSON.stringify([st.stairs, st.layout.map((p) => [p.id, p.x, p.y, p.z, p.flip, p.rot])]);

function resetUndo() {
  undoStack = [];
  lastLayout = editing && !visiting ? layoutState() : null;
  undoBtn.disabled = true;
}

// saveLayout(game-room.js)이 부름
function noteLayoutChange(opts) {
  if (!editing || visiting || undoing || !lastLayout) return;
  const now = layoutState();
  if (placeKey(now) === placeKey(lastLayout)) return;
  if (!(opts && opts.auto)) { // 반려동물이 공을 굴린 것 같은 자동 저장은 기록하지 않음
    undoStack.push(lastLayout);
    if (undoStack.length > UNDO_MAX) undoStack.shift();
  }
  lastLayout = now;
  undoBtn.disabled = !undoStack.length;
}

// 가구 id별 개수
function countIds(layout) {
  const n = {};
  for (const p of layout) n[p.id] = (n[p.id] || 0) + 1;
  return n;
}

function undo() {
  if (!editing || drag || bagDrag || stairDrag) return;
  const prev = undoStack.pop();
  if (!prev) return;
  // 보관함: 지금 방에 놓인 것과 되돌릴 모습의 차이만큼 넣고 뺌 (그사이 받은 선물은 그대로)
  const now = countIds(layoutData()), then = countIds(prev.layout);
  const inv = Object.assign({}, save.inventory);
  for (const id of new Set([...Object.keys(now), ...Object.keys(then)])) {
    const left = (inv[id] || 0) + (now[id] || 0) - (then[id] || 0);
    if (left < 0) { // 보관함에 있던 것이 그사이 다른 데 쓰였으면 되돌릴 수 없음
      undoStack = [];
      undoBtn.disabled = true;
      toast("더 되돌릴 수 없어요.");
      return;
    }
    if (left) inv[id] = left; else delete inv[id];
  }
  save.inventory = inv;
  save.stairsAt = Object.assign({}, save.stairsAt, { [room.id]: prev.stairs });
  if (prev.stairs === undefined) delete save.stairsAt[room.id];
  items = prev.layout.filter((p) => FURNITURE[p.id]).map(makeItem);
  select(null);
  undoing = true;
  saveLayout();
  undoing = false;
  lastLayout = prev;
  undoBtn.disabled = !undoStack.length;
  afterLayoutChange();
  renderBag();
}
undoBtn.addEventListener("click", undo);

// 키보드: 구매 확인 창 Esc, 단축키(settings.js), 꾸미기 중 R 키로 방향 돌리기
function onKey(e) {
  if (e.key === "Escape" && !confirmEl.hidden) { closeConfirm(); return; }
  if (typeof Settings !== "undefined" && Settings.onKey(e)) return;
  if (!editing || e.target.tagName === "INPUT") return;
  // Ctrl+Z (맥은 Cmd+Z): 되돌리기. 한글 입력 중에도 되게 글자 대신 키 위치(KeyZ)로 봄
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === "KeyZ") { e.preventDefault(); undo(); return; }
  if ((e.key === "r" || e.key === "R") && selected) rotateItem(selected);
}
document.addEventListener("keydown", onKey);

// ver.세밀: 방 전체(벽·바닥과 밖으로 튀어나온 것) 바깥에 굵은 외곽선
const silhouette = document.createElement("canvas");
function drawSceneOutline() {
  silhouette.width = buf.width;
  silhouette.height = buf.height;
  const g = silhouette.getContext("2d");
  g.drawImage(buf, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = OUTLINE;
  g.fillRect(0, 0, silhouette.width, silhouette.height);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "destination-over"; // 이미 그린 것 뒤에만
  for (const [x, y] of [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [-1, 1], [1, -1], [-1, -1]]) ctx.drawImage(silhouette, x, y);
  ctx.restore();
}

// 배치가 바뀐 뒤: 정보 다시 계산하고 캐릭터가 갇히지 않게
function afterLayoutChange() {
  refreshItems();
  if (hero.use || hero.seat) endUse(); // 쓰던 가구가 옮겨졌을 수 있음
  if (hero.mode === "work" || hero.mode === "toWork") hero.mode = "idle"; // 책상이 옮겨졌을 수 있음
  if (hero.mode !== "sleep" && !hero.climb && !isFree(hero.x, hero.y, hero.lv || 0)) placeHeroInRoom();
  if (hero.mode === "walk") { hero.mode = "idle"; hero.timer = 1; }
  fixSleep();
}

// 옮기는 가구의 자리 표시 (초록: 놓을 수 있음, 빨강: 놓을 수 없음)
// layer: "under"(가구 밑) / "over"(가구 위) / "drag"(옮기는 중)
// 꾸미기 중 바닥 칸: 옅은 격자로 지금 꾸미는 중인 걸 알리고, 놓을 자리를 가늠하기 쉽게
// 가구는 GRID(2칸)씩 움직이지만, 바닥 무늬와 섞여 어지럽지 않게 8칸마다 가는 선으로
const EDIT_GRID = 8;
function drawEditGrid() {
  if (!editing) return;
  const w = RW(), d = RD();
  ctx.save();
  ctx.beginPath(); // 바닥 모양(둥근 방, 꺾인 방) 밖으로 넘치지 않게
  floorOutline().forEach((q, i) => {
    const p = project(...q);
    if (i) ctx.lineTo(p.x, p.y);
    else ctx.moveTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.clip();
  ctx.beginPath();
  const seg = (a, b) => { const p = project(...a), q = project(...b); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); };
  for (let x = EDIT_GRID; x < w; x += EDIT_GRID) seg([x, 0, 0], [x, d, 0]);
  for (let y = EDIT_GRID; y < d; y += EDIT_GRID) seg([0, y, 0], [w, y, 0]);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.restore();
}

function drawEditMarker(layer) {
  if (!editing) return;
  if (drag) {
    if (layer === "drag") markItem(drag.item, drag.valid ? "rgba(110, 200, 120, 0.5)" : "rgba(230, 80, 80, 0.55)");
    return;
  }
  if (layer === "drag") return;
  // 고른 가구는 늘 진하게, 마우스를 올린 다른 가구는 옅게 (동그란 버튼이 어느 가구 것인지 헷갈리지 않게)
  if (hoverItem && hoverItem !== selected) markItem(hoverItem, "rgba(255, 255, 255, 0.3)", layer);
  if (selected && items.includes(selected)) markItem(selected, "rgba(255, 255, 255, 0.55)", layer);
}

// 가구 자리에 색칠 (layer가 있으면 그 층에 맞는 가구만: "under" 바닥·벽, "over" 다른 가구 위에 올린 것)
function markItem(target, color, layer) {
  if (layer) {
    const isUpper = target.type !== "wall" && target.z > 0;
    if ((layer === "over") !== isUpper) return;
  }
  let pts;
  if (target.type === "wall") {
    const e = wallExtent(target), z1 = target.z + e.z1 - 1, z2 = target.z + e.z2 + 1;
    if (wallOf(target) === "right") {
      const a1 = target.x + e.a1 - 1, a2 = target.x + e.a2 + 1;
      pts = [[a1, 0, z1], [a2, 0, z1], [a2, 0, z2], [a1, 0, z2]];
    } else {
      const a1 = target.y + e.a1 - 1, a2 = target.y + e.a2 + 1;
      pts = [[0, a1, z1], [0, a2, z1], [0, a2, z2], [0, a1, z2]];
    }
  } else {
    // 가구보다 한 칸 넓게 표시해서 가장자리가 보이게 합니다.
    const f = footprint(target), z = target.z;
    const x1 = f.x - 1, y1 = f.y - 1, x2 = f.x + f.w + 1, y2 = f.y + f.d + 1;
    pts = [[x1, y1, z], [x2, y1, z], [x2, y2, z], [x1, y2, z]];
  }
  fillPoly(ctx, pts.map((q) => project(...q)), color);
}

// 예전 책상에는 노트북·머그잔·공책이 붙어 있었음: 책상과 소품을 나누면서, 이미 놓인 책상 위에는
// 같은 소품을 따로 올려 두고, 보관함의 책상에는 소품도 함께 넣어 줌 (한 번만)
function splitOldDesks() {
  if (save.deskSplit) return;
  const def = FURNITURE.desk;
  for (const list of Object.values(save.layouts || {})) {
    for (const entry of list.slice()) {
      if (entry.id !== "desk") continue;
      const desk = makeItem(entry);
      for (const [pid, lx, ly] of def.oldProps) {
        const p0 = makeItem({ id: pid, x: 0, y: 0, z: 0, rot: 0 });
        const f0 = footprint(p0);
        const pr = makeItem({ id: pid, x: 0, y: 0, z: 0, rot: desk.rot });
        const f = footprint(pr);
        const [cx, cy] = rotPoint(desk, lx + f0.w / 2, ly + f0.d / 2);
        list.push({ id: pid, x: desk.x + cx - f.w / 2, y: desk.y + cy - f.d / 2, z: desk.z + def.surface, rot: desk.rot });
      }
    }
  }
  const n = (save.inventory || {}).desk || 0;
  if (n) for (const [pid] of def.oldProps) save.inventory[pid] = (save.inventory[pid] || 0) + n;
  save.deskSplit = true;
  Save.save(save, { auto: true });
}
splitOldDesks();

// 판매를 그만둔 가구(data.js RETIRED_ITEMS)를 보관함·모든 방에서 빼고 산 값을 돌려줌
function retireItems() {
  const back = [];
  for (const [id, r] of Object.entries(RETIRED_ITEMS)) {
    let n = (save.inventory || {})[id] || 0;
    if (save.inventory) delete save.inventory[id];
    for (const key of Object.keys(save.layouts || {})) {
      const list = save.layouts[key] || [];
      const keep = list.filter((p) => p.id !== id);
      n += list.length - keep.length;
      save.layouts[key] = keep;
    }
    if (n) { save.coins += r.price * n; back.push(`${r.name} ${n}개`); }
  }
  if (!back.length) return;
  Save.save(save);
  const total = back.join(", ");
  // 알림 함수(notify)는 뒤 파일(game-main.js)에서 만들어지므로, 모든 파일을 불러온 뒤에 남김
  const tell = () => notify(`${total}의 판매가 끝나서 산 값만큼 코인을 돌려드렸어요.`);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tell);
  else setTimeout(tell, 0);
}
retireItems();

// 피아노 그림을 바닥 각도에 맞게 새로 그리면서 바닥 칸이 9x18 → 18x9로 바뀜.
// 예전에 놓은 피아노는 가운데 자리를 그대로 두고 옮김 (처음 한 번만)
// 방 배치들(layouts)에서 예전 피아노 자리를 새 바닥 칸에 맞게 옮김. 옮긴 게 있으면 true
function migratePianoLayouts(layouts) {
  let moved = false;
  for (const [key, list] of Object.entries(layouts || {})) {
    const r = roomById(key) || {};
    for (const p of list || []) {
      if (p.id !== "piano") continue;
      const odd = ((p.rot != null ? p.rot : p.flip ? 1 : 0) & 1) === 1;
      const [nw, nd] = odd ? [9, 18] : [18, 9];
      // 벽(x=0, y=0)에 붙어 있던 피아노는 그대로 벽에 붙여 둠
      p.x = p.x <= 0 ? 0 : Math.max(0, Math.min((r.width || ROOM) - nw, p.x + (odd ? 4.5 : -4.5)));
      p.y = p.y <= 0 ? 0 : Math.max(0, Math.min((r.depth || ROOM) - nd, p.y + (odd ? -4.5 : 4.5)));
      moved = true;
    }
  }
  return moved;
}
function migratePiano() {
  if (save.pianoV2) return;
  save.pianoV2 = true;
  const moved = migratePianoLayouts(save.layouts);
  Save.save(save, { auto: !moved });
}
migratePiano();

// 화장대·엔티크 옷장: 바닥 칸의 가로세로가 그림과 뒤바뀌어 있어서 9x16 → 16x9, 8x16 → 16x8로 바로잡음.
// 예전에 놓은 것은 가운데 자리(보이는 자리)를 그대로 두고 옮김. sv: 저장 데이터 (친구 방 구경도 같이 씀)
function migrateAntiqueLayouts(sv) {
  let moved = false;
  for (const [key, list] of Object.entries(sv.layouts || {})) {
    const r = roomById(key) || {};
    const [gw, gd] = roomGrowAdd(r, roomGrowLevel(r, sv)); // 넓힌 만큼
    const fit = (v, max) => (v <= 0 ? 0 : Math.max(0, Math.min(max, v)));
    sv.layouts[key] = (list || []).map((p) => {
      if (p.id !== "vanity" && p.id !== "wardrobe") return p;
      const [w, d] = FURNITURE[p.id].size, half = (w - d) / 2;
      const odd = ((p.rot != null ? p.rot : p.flip ? 1 : 0) & 1) === 1;
      const [nw, nd] = odd ? [d, w] : [w, d];
      moved = true;
      // 벽(x=0, y=0)에 붙어 있던 것은 그대로 벽에 붙여 둠
      return Object.assign({}, p, {
        x: p.x <= 0 ? 0 : fit(p.x + (odd ? half : -half), (r.width || ROOM) + gw - nw),
        y: p.y <= 0 ? 0 : fit(p.y + (odd ? -half : half), (r.depth || ROOM) + gd - nd),
      });
    });
  }
  return moved;
}
function migrateAntique() {
  if (save.antiqueV2) return;
  save.antiqueV2 = true;
  const moved = migrateAntiqueLayouts(save);
  Save.save(save, { auto: !moved });
}
migrateAntique();

// 처음 시작할 방 (주소에 ?room=이 있으면 그 방)
setRoom(params.get("room") || save.roomId);

// ---- 보관함 --------------------------------------------------------
function addToBag(id) {
  save.inventory[id] = (save.inventory[id] || 0) + 1;
  Save.save(save);
}

function isOverBag(e) {
  if (editBar.hidden) return false;
  const r = editBar.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
}

// 보관함에서 꺼내 빈자리에 놓기
function takeFromBag(id) {
  const item = makeItem({ id, x: 0, y: 0, z: 0 });
  if (!findSpot(item)) {
    toast(item.type === "wall" && room.shape === "round"
      ? "둥근 벽에는 걸 수 없어요. 다른 방에서 써 주세요."
      : "놓을 자리가 없어요. 가구를 옮겨서 자리를 만들어 주세요.");
    return;
  }
  items.push(item);
  save.inventory[id] -= 1;
  if (save.inventory[id] <= 0) delete save.inventory[id];
  saveLayout();
  afterLayoutChange();
  renderBag();
  hoverItem = item; // 새로 놓은 가구를 잠깐 표시
  select(item);     // 바로 옮기거나 돌릴 수 있게 골라 둠
}

// 빈자리 찾기 (바닥은 방 가운데부터, 벽은 높은 곳부터)
function findSpot(item) {
  if (item.type === "wall") {
    if (room.shape === "round") return false;
    const walls = room.shape === "attic" ? ["left"] : ["right", "left"];
    for (const wall of walls) {
      item.flip = wall === "left";
      // 눈높이(24)부터 아래로, 그다음 위로 찾아봅니다.
      const heights = [];
      if (item.floorWall) heights.push(0); // 문은 바닥에서만
      else {
        for (let z = 24; z >= 6; z -= GRID) heights.push(z);
        for (let z = 26; z <= 40; z += GRID) heights.push(z);
      }
      for (const z of heights) {
        for (let a = 2; a < wallLength(wall); a += GRID) {
          item.x = wall === "right" ? a : 0;
          item.y = wall === "right" ? 0 : a;
          item.z = z;
          if (wallValid(item)) return true;
        }
      }
    }
    return false;
  }
  item.z = 0;
  const spots = [];
  for (let x = 0; x <= RW(); x += GRID) for (let y = 0; y <= RD(); y += GRID) spots.push([x, y]);
  const cx = RW() * 0.45, cy = RD() * 0.55;
  spots.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy));
  for (const pad of [3, 0]) {
    for (const [x, y] of spots) {
      item.x = x;
      item.y = y;
      if (floorValid(item, [], pad)) return true;
    }
  }
  return false;
}

// ---- 보관함 목록 (꾸미기 칸 안) ----
// 누르면 빈자리에 놓고, 방으로 끌면 손가락(마우스)이 있는 자리에 놓습니다.
let bagDrag = null;        // 보관함에서 끌고 있는 가구 { id, x0, y0, item }
let skipBagClick = false;  // 끌어서 놓은 뒤 따라오는 클릭은 무시

function overView(e) {
  const r = view.getBoundingClientRect();
  return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
}

// 새 가구를 화면의 한 점 p 밑에 놓음 (끌기를 시작할 자리). 놓을 수 없는 방이면 false
function placeUnder(item, p) {
  if (item.type === "wall") {
    if (room.shape === "round") return false;
    const wall = room.shape === "attic" || p.x < viewOX ? "left" : "right";
    item.flip = wall === "left";
    const cur = unprojectWall(p.x, p.y, wall), e = wallExtent(item);
    const a = snap(cur.a - (e.a1 + e.a2) / 2);
    if (!Number.isFinite(a)) return false;
    if (wall === "right") { item.x = a; item.y = 0; } else { item.x = 0; item.y = a; }
    item.z = item.floorWall ? 0 : snap(cur.z - (e.z1 + e.z2) / 2);
    return true;
  }
  const fp = footprint(item), cur = unproject(p.x, p.y, 0);
  item.x = snap(cur.x - (fp.x - item.x) - fp.w / 2);
  item.y = snap(cur.y - (fp.y - item.y) - fp.d / 2);
  item.z = 0;
  return true;
}

function bagMove(e) {
  if (!bagDrag) return;
  if (!bagDrag.item) {
    if (Math.hypot(e.clientX - bagDrag.x0, e.clientY - bagDrag.y0) < 6 || !overView(e)) return;
    // 방 위로 들어오면 가구를 만들어 끌기 시작
    const item = makeItem({ id: bagDrag.id, x: 0, y: 0, z: 0 });
    const p = toGamePos(e);
    if (!placeUnder(item, p)) {
      toast("둥근 벽에는 걸 수 없어요. 다른 방에서 써 주세요.");
      bagDrag = null;
      return;
    }
    bagDrag.prevSel = selected; // 취소하면 원래 고른 가구로 돌아감
    items.push(item);
    refreshItems();
    select(item);
    startDrag(item, p);
    bagDrag.item = item;
  }
  moveDrag(toGamePos(e));
  const back = isOverBag(e);
  if (!overView(e) || back) drag.valid = false; // 방 밖에서 놓으면 보관함으로 돌아감
  editBar.classList.toggle("drop", back);
  view.style.cursor = "grabbing";
}

function bagUp(e, cancel) {
  if (!bagDrag) return;
  const { item, prevSel } = bagDrag;
  bagDrag = null;
  if (!item) return; // 끌지 않고 뗐으면 클릭으로 처리
  skipBagClick = true;
  setTimeout(() => (skipBagClick = false), 0);
  editBar.classList.remove("drop");
  const keep = !cancel && drag && drag.valid && overView(e) && !isOverBag(e);
  drag = null;
  view.style.cursor = "default";
  if (!keep) {
    items = items.filter((it) => it !== item);
    select(prevSel && items.includes(prevSel) ? prevSel : null);
    afterLayoutChange();
    return;
  }
  save.inventory[item.id] -= 1;
  if (save.inventory[item.id] <= 0) delete save.inventory[item.id];
  saveLayout();
  afterLayoutChange();
  renderBag();
  select(item);
}

function renderBag() {
  bagEl.innerHTML = "";
  const ids = Object.keys(save.inventory).filter((id) => save.inventory[id] > 0 && FURNITURE[id]);
  const total = ids.reduce((n, id) => n + save.inventory[id], 0);
  byId("bag-count").textContent = total ? `${total}개` : "";
  if (!ids.length) {
    const p = document.createElement("p");
    p.className = "empty";
    p.textContent = "보관함이 비어 있어요. 상점에서 가구를 사 보세요.";
    bagEl.append(p);
    return;
  }
  for (const id of ids) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bag-item";
    btn.title = furnName(id) + " (누르면 빈자리에, 끌면 원하는 자리에)";
    btn.append(makePreview(id));
    const name = document.createElement("span");
    name.className = "bag-name";
    name.textContent = furnName(id);
    btn.append(name);
    if (save.inventory[id] > 1) {
      const n = document.createElement("span");
      n.className = "count";
      n.textContent = save.inventory[id];
      btn.append(n);
    }
    btn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || drag || stairDrag) return;
      bagDrag = { id, x0: e.clientX, y0: e.clientY, item: null };
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 끌기는 그대로 */ }
    });
    btn.addEventListener("pointermove", bagMove);
    btn.addEventListener("pointerup", (e) => bagUp(e, false));
    btn.addEventListener("pointercancel", (e) => bagUp(e, true)); // 휴대폰에서 목록을 옆으로 밀면 끌기 취소
    btn.addEventListener("click", () => { if (!skipBagClick) takeFromBag(id); });
    bagEl.append(btn);
  }
}

// 가구 미리보기 그림 (상점, 보관함에서 사용)
// 가구 크기에 맞춘 작은 캔버스에 그리고, 화면에서는 같은 칸 크기로 확대해 보여줍니다.
function makePreview(id) {
  const item = makeItem({ id, x: 0, y: 0, z: 0 });
  const prev = { ctx, viewOX, viewOY, WS };
  viewOX = OX;
  viewOY = OY;
  WS = 1; // 미리보기는 원래 크기로
  const b = screenBounds(item);
  const size = Math.ceil(Math.max(b.w + 4, b.h + 4, 18)); // 작은 물건이 너무 커지지 않게 최소 크기
  const c = document.createElement("canvas");
  c.width = size * RES;
  c.height = size * RES;
  c.className = "preview";
  ctx = c.getContext("2d");
  ctx.setTransform(RES, 0, 0, RES, 0, 0); // 게임 화면과 같은 정교함
  ctx.imageSmoothingEnabled = false;
  viewOX += Math.round(size / 2 - (b.x + b.w / 2));
  viewOY += Math.round(size / 2 - (b.y + b.h / 2));
  drawItem(item);
  ({ ctx, viewOX, viewOY, WS } = prev);
  return c;
}
