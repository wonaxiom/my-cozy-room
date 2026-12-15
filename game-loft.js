// =============================================================
// game-loft.js — 복층 방: 2층 바닥, 난간, 계단, 높이에 따라 걷기와 그리기
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
//
// rooms.js의 방에 loft(2층)와 stairs(계단)를 적으면 복층 방이 됩니다.
//   loft  : { side, depth: 2층 깊이, z: 2층 바닥 높이 }
//           side "right"(기본): 오른쪽 벽(y = 0)을 따라 방 가로 전체에 걸침
//           side "left"       : 왼쪽 벽(x = 0)을 따라 방 세로 전체에 걸침
//   stairs: { at: 2층 가장자리에서 계단이 시작하는 위치(벽을 따라), width: 폭, length: 길이 }
//           계단은 2층 앞 가장자리(벽에서 depth만큼 떨어진 곳)에서 방 앞쪽으로 내려옴
//           꾸미기에서 계단을 끌면 2층 가장자리를 따라 옮길 수 있음 (save.stairsAt { 방: 위치 })
// 아래 함수들은 "벽을 따라가는 방향(a)"과 "벽에서 멀어지는 방향(o)"으로 계산한 뒤 방 좌표(x, y)로 바꿉니다.
// (오른쪽 2층은 a = x, o = y / 왼쪽 2층은 a = y, o = x — 왼쪽은 오른쪽을 좌우로 뒤집은 모양)
// 2층 위에도 가구를 놓을 수 있음 (가구 z = 2층 높이). 2층 가장자리의 계단 입구(landing)는 비워 둠
// 캐릭터는 lv(층: 0 = 1층, 1 = 2층)를 가지고, 계단을 오르내리는 동안에는 climb가 켜져 높이가 계단을 따라감
// =============================================================

const LOFT_THICK = 3;      // 2층 바닥 두께
const LOFT_MARGIN = 3;     // 2층에서 가장자리(난간)와 띄워 걷는 거리
const RAIL_HEIGHT = 7;     // 난간 높이
const STAIR_STEPS = 8;     // 계단 칸 수
const STAIR_COLORS = { top: "#c99c6c", left: "#8e623e", right: "#a9784d" }; // 기본 나무 계단
const RAIL_COLOR = "#8a5f3c";
const LANDING = 6;         // 2층 계단 입구 깊이 (가구를 놓지 않고 비워 둠)

const loftOf = () => (room.shape === "box" && room.loft ? room.loft : null);
const loftLeft = () => loftOf().side === "left";

// (a, o) → 방 좌표 [x, y], 사각형 (a, o, 길이, 깊이) → { x, y, w, d }
const loftPt = (a, o) => (loftLeft() ? [o, a] : [a, o]);
const loftBox = (a, o, wa, wo) => (loftLeft() ? { x: o, y: a, w: wo, d: wa } : { x: a, y: o, w: wa, d: wo });
// 방 좌표에서 벽을 따라가는 위치(a)와 벽에서 떨어진 거리(o)
const alongOf = (p) => (loftLeft() ? p.y : p.x);
const outOf = (p) => (loftLeft() ? p.x : p.y);
// 2층이 걸친 벽의 길이
const loftLen = () => (loftLeft() ? RD() : RW());

// 사각형 { x, y, w, d }를 z에서 h 높이로
const boxRect = (r, z, h, color) => box(r.x, r.y, z, r.w, r.d, h, color);

// 2층 바닥 범위 (방 좌표)
function loftRect() {
  const l = loftOf();
  return l ? loftBox(0, 0, loftLen(), l.depth) : null;
}

// 계단 위치 (옮겼으면 그 위치). 2층 길이 안에 들어가게
function stairsAt() {
  const s = room.stairs, moved = save.stairsAt && save.stairsAt[room.id];
  const at = Number.isFinite(moved) ? moved : s.at;
  return Math.max(1, Math.min(loftLen() - s.width - 1, at));
}

// 계단 범위 (바닥 자리)
function stairsRect() {
  const l = loftOf(), s = room.stairs;
  return l && s ? loftBox(stairsAt(), l.depth, s.width, s.length) : null;
}

// 계단 둘레 (1층 가구를 놓지 않는 곳: 계단 양옆 1칸, 앞 2칸)
function stairsFoot(at = stairsAt()) {
  const s = room.stairs;
  return loftBox(at - 1, loftOf().depth, s.width + 2, s.length + 2);
}

// 2층 계단 입구 (가구를 놓지 않고 비워 두는 곳)
function landingRect(at = stairsAt()) {
  const s = room.stairs;
  return s ? loftBox(at - 1, loftOf().depth - LANDING, s.width + 2, LANDING) : null;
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
  const s = room.stairs, d = loftOf().depth, a = stairsAt() + s.width / 2;
  const [bx, by] = loftPt(a, d + s.length + 3), [tx, ty] = loftPt(a, d - LOFT_MARGIN);
  return { bottom: { x: bx, y: by, lv: 0 }, top: { x: tx, y: ty, lv: 1 } };
}

// 계단 위 높이 (벽에서 떨어진 거리에 따라. 2층 쪽 끝이 2층 높이)
function stairZ(x, y) {
  const s = room.stairs, l = loftOf();
  return l.z * Math.max(0, Math.min(1, (l.depth + s.length - outOf({ x, y })) / s.length));
}

// 캐릭터가 서 있는 높이
function standZ(c) {
  if (!loftOf()) return 0;
  if (c.climb) return stairZ(c.x, c.y);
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
  if (item.type === "floor") return false; // 러그 등 바닥에 까는 것은 1층에만
  const fp = footprint(item), inner = loftBox(0, 0, loftLen() - 1, loftOf().depth - 1); // 난간 안쪽
  if (fp.x < inner.x || fp.y < inner.y || fp.x + fp.w > inner.x + inner.w || fp.y + fp.d > inner.y + inner.d) return false;
  if (overlaps(fp, landingRect())) return false;
  if (loftOf().z + itemHeight(item) > room.wallHeight - 1) return false;
  const others = objects.filter((o) => o !== item && !ignore.includes(o) && Math.abs(o.z - loftOf().z) < 0.01);
  return !others.some((o) => overlaps(fp, footprint(o)));
}

// 계단을 그 위치로 옮길 수 있는지 (1층 가구, 2층 계단 입구의 가구와 겹치지 않게)
function stairsValidAt(at) {
  if (at < 1 || at > loftLen() - room.stairs.width - 1) return false;
  const foot = stairsFoot(at), land = landingRect(at);
  return !objects.some((o) => (o.z === 0 && overlaps(foot, footprint(o))) || (itemLv(o) && overlaps(land, footprint(o))));
}

// 계단 칸 (뒤쪽 높은 칸부터): { r: 바닥 자리, h: 높이 }
function stairSteps() {
  const s = room.stairs, d = loftOf().depth, at = stairsAt(), step = s.length / STAIR_STEPS;
  const list = [];
  for (let i = 0; i < STAIR_STEPS; i++) {
    list.push({ r: loftBox(at, d + i * step, s.width, step), h: (loftOf().z * (STAIR_STEPS - i)) / STAIR_STEPS });
  }
  return list;
}

// 화면의 그 점이 계단 위인지 (꾸미기에서 계단을 잡을 때)
function stairsHit(p) {
  if (!stairsRect()) return false;
  return stairSteps().some(({ r, h }) => {
    const pts = [];
    for (const [x, y] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.d], [r.x + r.w, r.y + r.d]]) {
      pts.push(project(x, y, 0), project(x, y, h));
    }
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    return p.x >= Math.min(...xs) && p.x <= Math.max(...xs) && p.y >= Math.min(...ys) && p.y <= Math.max(...ys);
  });
}

// ---- 그리기 ----
// 2층 바닥과 받치는 기둥
function drawLoftFloor() {
  const l = loftOf(), len = loftLen(), z = l.z;
  for (const pa of [2, len / 2, len - 3]) boxRect(loftBox(pa - 1, l.depth - 2, 2, 2), 0, z - LOFT_THICK, RAIL_COLOR);
  boxRect(loftRect(), z - LOFT_THICK, LOFT_THICK, { top: "floor", left: "floorEdge", right: "floorEdge" });
  // 마루 줄무늬 (벽과 나란히)
  for (let o = 4; o < l.depth; o += 4) line([...loftPt(0, o), z], [...loftPt(len, o), z], "floorLine");
}

// 2층 가장자리 난간 (계단 자리는 비움)
function drawLoftRail() {
  const l = loftOf(), len = loftLen(), z = l.z, s = room.stairs, at = stairsAt();
  const post = (a, o) => boxRect(loftBox(a, o, 1, 1), z, RAIL_HEIGHT, RAIL_COLOR);
  // 2층 끝 (벽을 따라간 끝)
  for (let o = 1; o < l.depth; o += 6) post(len - 1, o);
  boxRect(loftBox(len - 1, 0, 1, l.depth), z + RAIL_HEIGHT - 1, 1, RAIL_COLOR);
  // 앞 가장자리 (계단 입구는 비움)
  const segs = s ? [[0, at], [at + s.width, len]] : [[0, len]];
  for (const [a, b] of segs) {
    if (b - a < 1) continue;
    for (let x = a; x <= b - 1; x += 6) post(x, l.depth - 1);
    post(b - 1, l.depth - 1);
    boxRect(loftBox(a, l.depth - 1, b - a, 1), z + RAIL_HEIGHT - 1, 1, RAIL_COLOR);
  }
}

// 계단 (뒤쪽 높은 칸부터). 꾸미기에서 옮길 수 없는 자리로 끌고 있으면 빨갛게
const STAIR_BAD = { top: "#d98a80", left: "#a8544b", right: "#c06a60" };
function drawStairs() {
  const colors = typeof stairDrag !== "undefined" && stairDrag && !stairDrag.valid ? STAIR_BAD : STAIR_COLORS;
  for (const { r, h } of stairSteps()) boxRect(r, 0, h, colors);
}

// 복층 방에서 물건·사람을 그리는 순서:
// 2층 아래(1층 뒤쪽) → 2층 바닥 → 2층 위 → 난간 → 1층 앞쪽(계단 포함, 계단 위 사람은 계단 다음)
// list: drawObjects가 만든 { fp, draw, lv, climb, z } 목록
function drawLoftScene(list, drawSorted) {
  const l = loftOf(), z = l.z;
  const upper = [], under = [], front = [], climbing = [];
  for (const it of list) {
    const mid = { x: it.fp.x + it.fp.w / 2, y: it.fp.y + it.fp.d / 2 };
    if (it.climb) climbing.push(it);
    else if (it.lv || (it.z != null && it.z >= z - 0.5)) upper.push(it);
    else if (outOf(mid) < l.depth) under.push(it);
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
