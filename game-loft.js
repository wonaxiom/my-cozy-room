// =============================================================
// game-loft.js — 복층 방: 2층 바닥, 난간, 계단, 높이에 따라 걷기와 그리기
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
//
// rooms.js의 방에 loft(2층)와 stairs(계단)를 적으면 복층 방이 됩니다.
//   loft  : { side, depth: 2층 깊이, z: 2층 바닥 높이 }
//           side "right"(기본): 오른쪽 벽(y = 0)을 따라 방 가로 전체에 걸침
//           side "left"       : 왼쪽 벽(x = 0)을 따라 방 세로 전체에 걸침
//           side "corner"     : 두 벽을 따라 ㄱ자 (오른쪽 벽 쪽 + 왼쪽 벽 쪽). 계단은 오른쪽 벽 쪽에
//   stairs: { at: 2층 가장자리에서 계단이 시작하는 위치(벽을 따라), width: 폭, length: 길이 }
//           계단은 2층 앞 가장자리(벽에서 depth만큼 떨어진 곳)에서 방 앞쪽으로 내려옴
//           꾸미기에서 계단을 끌면 2층 가장자리를 따라 옮길 수 있음 (save.stairsAt { 방: 위치 })
// 2층의 벽 쪽 한 줄기를 "팔(arm)"이라 부름. ㄱ자 2층은 팔이 둘
// 아래 함수들은 "벽을 따라가는 방향(a)"과 "벽에서 멀어지는 방향(o)"으로 계산한 뒤 방 좌표(x, y)로 바꿉니다.
// (오른쪽 팔은 a = x, o = y / 왼쪽 팔은 a = y, o = x — 왼쪽은 오른쪽을 좌우로 뒤집은 모양)
// 계단과 관련된 계산(loftPt, loftBox, alongOf, outOf, loftLen)은 계단이 있는 팔 기준
// 2층 위에도 가구를 놓을 수 있음 (가구 z = 2층 높이). 2층 가장자리의 계단 입구(landing)는 비워 둠
// 캐릭터는 lv(층: 0 = 1층, 1 = 2층)를 가지고, 계단을 오르내리는 동안에는 climb가 켜져 높이가 계단을 따라감
// =============================================================

const LOFT_THICK = 3;      // 2층 바닥 두께
const LOFT_MARGIN = 3;     // 2층에서 가장자리(난간)와 띄워 걷는 거리
const RAIL_HEIGHT = 7;     // 난간 높이
const STAIR_STEPS = 8;     // 계단 칸 수
const RAIL_COLOR = "#8a5f3c";
const LANDING = 6;         // 2층 계단 입구 깊이 (가구를 놓지 않고 비워 둠)

const loftOf = () => (room.shape === "box" && room.loft ? room.loft : null);
// 2층의 팔들, 계단이 있는 팔
const loftArms = () => (loftOf().side === "corner" ? ["right", "left"] : [loftOf().side || "right"]);
const loftLeft = () => loftArms()[0] === "left";
const isCorner = () => loftOf().side === "corner";

// (a, o) → 방 좌표 [x, y], 사각형 (a, o, 길이, 깊이) → { x, y, w, d }  (arm을 주지 않으면 계단이 있는 팔)
const armLeft = (arm) => (arm ? arm === "left" : loftLeft());
const loftPt = (a, o, arm) => (armLeft(arm) ? [o, a] : [a, o]);
const loftBox = (a, o, wa, wo, arm) => (armLeft(arm) ? { x: o, y: a, w: wo, d: wa } : { x: a, y: o, w: wa, d: wo });
// 방 좌표에서 벽을 따라가는 위치(a)와 벽에서 떨어진 거리(o)
const alongOf = (p) => (loftLeft() ? p.y : p.x);
const outOf = (p) => (loftLeft() ? p.x : p.y);
// 팔이 걸친 벽의 길이
const loftLen = (arm) => (armLeft(arm) ? RD() : RW());
// 팔의 앞 가장자리가 시작하는 곳 (ㄱ자에서는 다른 팔과 만나는 안쪽 모서리부터)
const armStart = () => (isCorner() ? loftOf().depth : 0);

// 사각형 { x, y, w, d }를 z에서 h 높이로
const boxRect = (r, z, h, color) => box(r.x, r.y, z, r.w, r.d, h, color);

// 팔 하나의 바닥 범위 (방 좌표)
const armRect = (arm) => loftBox(0, 0, loftLen(arm), loftOf().depth, arm);

// 2층 바닥 범위들 (팔마다 하나)
function loftRects() {
  return loftOf() ? loftArms().map(armRect) : [];
}

// 사각형이 2층 범위 하나 안에 들어가는지, 2층과 겹치는지
const inLoft = (fp, rects = loftRects()) =>
  rects.some((r) => fp.x >= r.x && fp.y >= r.y && fp.x + fp.w <= r.x + r.w && fp.y + fp.d <= r.y + r.d);
const overLoft = (fp) => loftRects().some((r) => overlaps(fp, r));

// 계단을 놓을 수 있는 범위 (벽을 따라. ㄱ자에서는 다른 팔 앞으로 내려오지 않게)
function stairsRange() {
  return { min: armStart() + 1, max: loftLen() - room.stairs.width - 1 };
}

// 계단 위치 (옮겼으면 그 위치). 2층 길이 안에 들어가게
function stairsAt() {
  const s = room.stairs, moved = save.stairsAt && save.stairsAt[room.id];
  const at = Number.isFinite(moved) ? moved : s.at, { min, max } = stairsRange();
  return Math.max(min, Math.min(max, at));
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
  return loftRects().some((r) => x >= r.x + m && x <= r.x + r.w - m && y >= r.y + m && y <= r.y + r.d - m);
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

// ㄱ자 2층에서 곧장 가면 2층 밖(안쪽 모서리 앞의 빈 곳)을 지나야 할 때는, 안쪽 모서리 옆을 거쳐서 감
// (L자 방의 floorRoute와 같은 방식. 모서리 옆에서는 두 팔 어디든 곧장 보임)
function loftRoute(x1, y1, x2, y2) {
  if (!loftOf() || !isCorner()) return [];
  const c = loftOf().depth - LOFT_MARGIN;
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1));
  for (let i = 0; i <= steps; i++) {
    const t = steps ? i / steps : 0;
    if (x1 + (x2 - x1) * t > c && y1 + (y2 - y1) * t > c) return [{ x: c, y: c, lv: 1 }];
  }
  return [];
}

// 2층에 가구를 놓을 수 있는지 (ignore: 함께 옮기는 물건)
function loftPlaceValid(item, ignore = []) {
  if (item.type === "floor") return false; // 러그 등 바닥에 까는 것은 1층에만
  const d = loftOf().depth, inner = loftArms().map((arm) => loftBox(0, 0, loftLen(arm) - 1, d - 1, arm)); // 난간 안쪽
  const fp = footprint(item);
  if (!inLoft(fp, inner)) return false;
  if (overlaps(fp, landingRect())) return false;
  if (loftOf().z + itemHeight(item) > room.wallHeight - 1) return false;
  const others = objects.filter((o) => o !== item && !ignore.includes(o) && Math.abs(o.z - loftOf().z) < 0.01);
  return !others.some((o) => overlaps(fp, footprint(o)));
}

// 계단을 그 위치로 옮길 수 있는지 (1층 가구, 2층 계단 입구의 가구와 겹치지 않게)
function stairsValidAt(at) {
  const { min, max } = stairsRange();
  if (at < min || at > max) return false;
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
// ㄱ자는 오른쪽 팔을 먼저, 왼쪽 팔은 겹치는 모서리를 빼고 (앞쪽에 있는 것을 나중에)
function drawLoftFloor() {
  const l = loftOf(), z = l.z, d = l.depth, a0 = armStart();
  loftArms().forEach((arm, i) => {
    const len = loftLen(arm), from = i ? d : 0; // 두 번째 팔은 모서리 다음부터
    for (const pa of [a0 + 2, (a0 + len) / 2, len - 3]) boxRect(loftBox(pa - 1, d - 2, 2, 2, arm), 0, z - LOFT_THICK, RAIL_COLOR);
    boxRect(loftBox(from, 0, len - from, d, arm), z - LOFT_THICK, LOFT_THICK, { top: "floor", left: "floorEdge", right: "floorEdge" });
    // 마루 줄무늬 (벽과 나란히)
    for (let o = 4; o < d; o += 4) line([...loftPt(from, o, arm), z], [...loftPt(len, o, arm), z], "floorLine");
  });
}

// 2층 가장자리 난간 (계단 자리는 비움)
function drawLoftRail() {
  const l = loftOf(), z = l.z, d = l.depth, s = room.stairs, at = stairsAt();
  loftArms().forEach((arm, i) => {
    const len = loftLen(arm);
    const post = (a, o) => boxRect(loftBox(a, o, 1, 1, arm), z, RAIL_HEIGHT, RAIL_COLOR);
    // 팔 끝 (벽을 따라간 끝)
    for (let o = 1; o < d; o += 6) post(len - 1, o);
    boxRect(loftBox(len - 1, 0, 1, d, arm), z + RAIL_HEIGHT - 1, 1, RAIL_COLOR);
    // 앞 가장자리 (계단 입구는 비움). ㄱ자는 안쪽 모서리부터
    const from = isCorner() ? d - 1 : 0;
    const segs = s && i === 0 ? [[from, at], [at + s.width, len]] : [[from, len]];
    for (const [a, b] of segs) {
      if (b - a < 1) continue;
      for (let x = a; x <= b - 1; x += 6) post(x, d - 1);
      post(b - 1, d - 1);
      boxRect(loftBox(a, d - 1, b - a, 1, arm), z + RAIL_HEIGHT - 1, 1, RAIL_COLOR);
    }
  });
}

// 계단 (뒤쪽 높은 칸부터). 디자인은 상점에서 고른 것 (rooms.js의 STAIR_STYLES)
// 꾸미기에서 옮길 수 없는 자리로 끌고 있으면 빨갛게
const STAIR_BAD = { top: "#d98a80", left: "#a8544b", right: "#c06a60" };
function drawStairs() {
  const st = currentStyle().stairs;
  const bad = typeof stairDrag !== "undefined" && stairDrag && !stairDrag.valid;
  const colors = bad ? STAIR_BAD : st.colors, frame = bad ? STAIR_BAD.left : st.frame;
  const s = room.stairs, step = s.length / STAIR_STEPS;
  for (const { r, h } of stairSteps()) {
    if (st.look === "open") {
      // 철제: 얇은 디딤판과 양옆 옆판만 (아래가 비어 보임)
      const side = (a) => boxRect(loftBox(a, outOf(r), 0.8, step), Math.max(0, h - 4), Math.min(h, 4), frame);
      side(alongOf(r));
      boxRect(r, h - 1, 1, colors);
      side(alongOf(r) + s.width - 0.8);
    } else if (st.look === "log") {
      // 통나무: 어두운 받침 위에 둥근 통나무 디딤판 (윗면 가운데 밝은 줄)
      if (h > 2.5) boxRect(r, 0, h - 2.5, frame);
      boxRect(r, Math.max(0, h - 2.5), Math.min(h, 2.5), colors);
      const mid = loftBox(alongOf(r), outOf(r) + step / 2 - 0.3, s.width, 0.6);
      boxRect(mid, h, 0.01, { top: "#e6c79c", left: "#e6c79c", right: "#e6c79c" });
    } else {
      boxRect(r, 0, h, colors);
    }
  }
}

// 꾸미기 중 2층 보기: "all" 2층을 반투명하게 (아래 1층 가구가 비쳐 보임) / "lower" 2층을 숨기고 1층만
// 꾸미기 칸의 '1층만 보기' 버튼으로 바꿈 (game-edit.js). 꾸미기를 끝내면 "all"로 돌아가고, 평소에는 2층을 그대로 그림
let loftView = "all";
const LOFT_FADE = 0.35; // 꾸미기 중 2층의 불투명도

// 복층 방에서 물건·사람을 그리는 순서:
// 2층 아래(1층 뒤쪽) → 2층 바닥 → 2층 위 → 난간 → 1층 앞쪽(계단 포함, 계단 위 사람은 계단 다음)
// list: drawObjects가 만든 { fp, draw, lv, climb, z } 목록
function drawLoftScene(list, drawSorted) {
  const z = loftOf().z;
  const upper = [], under = [], front = [], climbing = [];
  for (const it of list) {
    const mid = { x: it.fp.x + it.fp.w / 2, y: it.fp.y + it.fp.d / 2, w: 0, d: 0 };
    if (it.climb) climbing.push(it);
    else if (it.lv || (it.z != null && it.z >= z - 0.5)) upper.push(it);
    else if (inLoft(mid)) under.push(it);
    else front.push(it);
  }
  const s = stairsRect();
  if (s) front.push({ fp: s, draw: () => { drawStairs(); climbing.forEach((c) => c.draw()); } });
  else climbing.forEach((c) => front.push(c));
  const mode = typeof editing !== "undefined" && editing ? loftView : null;
  drawSorted(under);
  if (mode !== "lower") {
    if (mode === "all") ctx.globalAlpha = LOFT_FADE;
    drawLoftFloor();
    drawSorted(upper);
    drawLoftRail();
    ctx.globalAlpha = 1;
  }
  drawSorted(front);
}
