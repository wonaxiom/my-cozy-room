// =============================================================
// game-loft.js — 복층 방: 2층 바닥, 난간, 계단, 높이에 따라 걷기와 그리기
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
//
// rooms.js의 방에 loft(2층)와 stairs(계단)를 적으면 복층 방이 됩니다.
//   loft  : { depth: 2층 깊이, z: 2층 바닥 높이 } — 오른쪽 벽(y = 0)을 따라 방 가로 전체에 걸침
//   stairs: { at: 2층 가장자리에서 계단이 시작하는 x 위치, width: 폭, length: 길이 }
//           계단은 2층 앞 가장자리(y = depth)에서 방 앞쪽(+y)으로 내려옴
//           꾸미기에서 계단을 끌면 2층 가장자리를 따라 옮길 수 있음 (save.stairsAt { 방: x 위치 })
// 2층 위에도 가구를 놓을 수 있음 (가구 z = 2층 높이). 2층 가장자리의 계단 입구(landing)는 비워 둠
// 캐릭터는 lv(층: 0 = 1층, 1 = 2층)를 가지고, 계단을 오르내리는 동안에는 climb가 켜져 높이가 계단을 따라감
// =============================================================

const LOFT_THICK = 3;      // 2층 바닥 두께
const LOFT_MARGIN = 3;     // 2층에서 가장자리(난간)와 띄워 걷는 거리
const RAIL_HEIGHT = 7;     // 난간 높이
const STAIR_STEPS = 8;     // 계단 칸 수
const STAIR_COLORS = { top: "#c99c6c", left: "#8e623e", right: "#a9784d" }; // 기본 나무 계단
const RAIL_COLOR = "#8a5f3c";

const loftOf = () => (room.shape === "box" && room.loft ? room.loft : null);

// 2층 바닥 범위 (방 좌표)
function loftRect() {
  const l = loftOf();
  return l ? { x: 0, y: 0, w: RW(), d: l.depth } : null;
}

// 계단 위치 (옮겼으면 그 위치). 2층 가로 안에 들어가게
function stairsAt() {
  const s = room.stairs, moved = save.stairsAt && save.stairsAt[room.id];
  const at = Number.isFinite(moved) ? moved : s.at;
  return Math.max(1, Math.min(RW() - s.width - 1, at));
}

// 계단 범위 (바닥 자리)
function stairsRect() {
  const l = loftOf(), s = room.stairs;
  return l && s ? { x: stairsAt(), y: l.depth, w: s.width, d: s.length } : null;
}

// 2층 계단 입구 (가구를 놓지 않고 비워 두는 곳)
const LANDING = 6;
function landingRect() {
  const s = stairsRect();
  return s ? { x: s.x - 1, y: s.y - LANDING, w: s.w + 2, d: LANDING } : null;
}

// 2층 위에 놓인 가구인지
function itemLv(item) {
  const l = loftOf();
  return l && item.type !== "wall" && item.z >= l.z - 0.5 ? 1 : 0;
}

// 그 가구가 놓인 층의 바닥 높이
const baseZ = (item) => (itemLv(item) ? loftOf().z : 0);

// 2층 위 가구 자리 (2층에서 걸을 때 피함)
let loftBlockers = [];

// 2층 위인지 (m: 가장자리에서 띄울 거리)
function onLoft(x, y, m = 0) {
  const r = loftRect();
  return !!r && x >= r.x + m && x <= r.x + r.w - m && y >= r.y + m && y <= r.y + r.d - m;
}

// 계단 아래·위에서 서는 자리 (1층 쪽은 계단 앞, 2층 쪽은 2층 가장자리 안쪽)
function stairEnds() {
  const s = stairsRect();
  const cx = s.x + s.w / 2;
  return {
    bottom: { x: cx, y: s.y + s.d + 3, lv: 0 },
    top: { x: cx, y: s.y - LOFT_MARGIN, lv: 1 },
  };
}

// 계단 위 높이 (y 위치에 따라. 2층 쪽 끝이 2층 높이)
function stairZ(y) {
  const s = stairsRect(), z = loftOf().z;
  return z * Math.max(0, Math.min(1, (s.y + s.d - y) / s.d));
}

// 캐릭터가 서 있는 높이
function standZ(c) {
  if (!loftOf()) return 0;
  if (c.climb) return stairZ(c.y);
  return c.lv ? loftOf().z : 0;
}

// 2층에서 내려와 있는데 층이 남아 있으면 바로잡음 (순간 이동한 뒤 등)
function fixLevel(c) {
  if (!loftOf()) { c.lv = 0; c.climb = false; return; }
  if (c.lv && !c.climb && !onLoft(c.x, c.y)) c.lv = 0;
}

// 층이 다른 곳으로 갈 때 거쳐 가는 점들 (계단 아래 → 위, 또는 위 → 아래)
function stairRoute(c, t) {
  const from = c.lv || 0, to = (t && t.lv) || 0;
  if (!loftOf() || !stairsRect() || from === to) return null;
  const { bottom, top } = stairEnds();
  return from === 0
    ? [bottom, Object.assign({ climb: true }, top)]
    : [top, Object.assign({ climb: true }, bottom)];
}

// 2층에 가구를 놓을 수 있는지 (ignore: 함께 옮기는 물건)
function loftPlaceValid(item, ignore = []) {
  const r = loftRect(), fp = footprint(item);
  if (item.type === "floor") return false; // 러그 등 바닥에 까는 것은 1층에만
  if (fp.x < r.x || fp.y < r.y || fp.x + fp.w > r.x + r.w - 1 || fp.y + fp.d > r.y + r.d - 1) return false; // 난간 안쪽
  if (overlaps(fp, landingRect())) return false;
  if (loftOf().z + itemHeight(item) > room.wallHeight - 1) return false;
  const others = objects.filter((o) => o !== item && !ignore.includes(o) && Math.abs(o.z - loftOf().z) < 0.01);
  return !others.some((o) => overlaps(fp, footprint(o)));
}

// 계단을 그 위치로 옮길 수 있는지 (1층 가구, 2층 계단 입구의 가구와 겹치지 않게)
function stairsValidAt(at) {
  const s = room.stairs, l = loftOf();
  if (at < 1 || at > RW() - s.width - 1) return false;
  const foot = { x: at - 1, y: l.depth, w: s.width + 2, d: s.length + 2 };
  const land = { x: at - 1, y: l.depth - LANDING, w: s.width + 2, d: LANDING };
  return !objects.some((o) => (o.z === 0 && overlaps(foot, footprint(o))) || (itemLv(o) && overlaps(land, footprint(o))));
}

// 화면의 그 점이 계단 위인지 (꾸미기에서 계단을 잡을 때)
function stairsHit(p) {
  const s = stairsRect();
  if (!s) return false;
  const z = loftOf().z;
  for (let i = 0; i < STAIR_STEPS; i++) {
    const step = s.d / STAIR_STEPS, h = (z * (STAIR_STEPS - i)) / STAIR_STEPS, y = s.y + i * step;
    const pts = [[s.x, y, h], [s.x + s.w, y, h], [s.x + s.w, y + step, h], [s.x + s.w, y + step, 0], [s.x, y + step, 0], [s.x, y + step, h]]
      .map((q) => project(...q));
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    if (p.x >= Math.min(...xs) && p.x <= Math.max(...xs) && p.y >= Math.min(...ys) && p.y <= Math.max(...ys)) return true;
  }
  return false;
}

// ---- 그리기 ----
// 2층 바닥과 받치는 기둥
function drawLoftFloor() {
  const r = loftRect(), z = loftOf().z;
  for (const px of [2, r.w / 2, r.w - 3]) box(px - 1, r.d - 2, 0, 2, 2, z - LOFT_THICK, RAIL_COLOR);
  box(r.x, r.y, z - LOFT_THICK, r.w, r.d, LOFT_THICK, { top: "floor", left: "floorEdge", right: "floorEdge" });
  // 마루 줄무늬
  for (let y = 4; y < r.d; y += 4) line([r.x, y, z], [r.x + r.w, y, z], "floorLine");
}

// 2층 가장자리 난간 (계단 자리는 비움)
function drawLoftRail() {
  const r = loftRect(), s = stairsRect(), z = loftOf().z;
  const open = (x) => s && x > s.x - 0.5 && x < s.x + s.w + 0.5;
  // 오른쪽 끝 (x = 방 가로 끝)
  for (let y = 1; y < r.d; y += 6) box(r.w - 1, y, z, 1, 1, RAIL_HEIGHT, RAIL_COLOR);
  box(r.w - 1, 0, z + RAIL_HEIGHT - 1, 1, r.d, 1, RAIL_COLOR);
  // 앞 가장자리 (y = 2층 깊이)
  const segs = s ? [[0, s.x], [s.x + s.w, r.w]] : [[0, r.w]];
  for (const [a, b] of segs) {
    if (b - a < 1) continue;
    for (let x = a; x <= b - 1; x += 6) if (!open(x + 0.5)) box(x, r.d - 1, z, 1, 1, RAIL_HEIGHT, RAIL_COLOR);
    box(b - 1, r.d - 1, z, 1, 1, RAIL_HEIGHT, RAIL_COLOR);
    box(a, r.d - 1, z + RAIL_HEIGHT - 1, b - a, 1, 1, RAIL_COLOR);
  }
}

// 계단 (뒤쪽 높은 칸부터). 꾸미기에서 옮길 수 없는 자리로 끌고 있으면 빨갛게
const STAIR_BAD = { top: "#d98a80", left: "#a8544b", right: "#c06a60" };
function drawStairs() {
  const s = stairsRect(), z = loftOf().z, step = s.d / STAIR_STEPS;
  const colors = typeof stairDrag !== "undefined" && stairDrag && !stairDrag.valid ? STAIR_BAD : STAIR_COLORS;
  for (let i = 0; i < STAIR_STEPS; i++) {
    box(s.x, s.y + i * step, 0, s.w, step, (z * (STAIR_STEPS - i)) / STAIR_STEPS, colors);
  }
}

// 복층 방에서 물건·사람을 그리는 순서:
// 2층 아래(1층 뒤쪽) → 2층 바닥 → 2층 위 → 난간 → 1층 앞쪽(계단 포함, 계단 위 사람은 계단 다음)
// list: drawObjects가 만든 { fp, draw, lv, climb } 목록
function drawLoftScene(list, drawSorted) {
  const r = loftRect(), z = loftOf().z;
  const upper = [], under = [], front = [], climbing = [];
  for (const it of list) {
    if (it.climb) climbing.push(it);
    else if (it.lv || (it.z != null && it.z >= z - 0.5)) upper.push(it);
    else if (it.fp.y + it.fp.d / 2 < r.d) under.push(it);
    else front.push(it);
  }
  const s = stairsRect();
  if (s) front.push({ fp: s, draw: () => { drawStairs(); climbing.forEach((c) => c.draw()); } });
  else climbing.forEach((c) => front.push(c));
  drawSorted(under);
  drawLoftFloor();
  drawSorted(upper);
  drawLoftRail();
  drawSorted(front);
}
