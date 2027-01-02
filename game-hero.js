// =============================================================
// game-hero.js — 캐릭터: 움직임, 잠자리, 책상(집중), 가구 쓰기, 꾸미기, ver.세밀 캐릭터 그림
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
// =============================================================

// ---- 캐릭터 ------------------------------------------------------
const hero = {
  x: 32,
  y: 52,
  dir: 1,
  mode: "idle",   // idle(가만히) / walk(걷기) / toBed(자러 가기) / sleep(자기) / read(책 읽기) / snack(간식) / work(집중)
  timer: 2,
  target: null,
  walkT: 0,
  blinkT: 3,
  jumpT: 0,
  heartT: 0,
};

// 가구에 부딪히지 않는 곳인지 확인 (lv: 층. 1이면 복층 방의 2층 위)
function isFree(x, y, lv = 0) {
  if (lv) return onLoft(x, y, LOFT_MARGIN) && !loftBlockers.some((b) => x > b.x - 2.5 && x < b.x + b.w + 2.5 && y > b.y - 2.5 && y < b.y + b.d + 2.5);
  if (!insideFloor(x, y, 4)) return false;
  return !blockers.some((b) => x > b.x - 2.5 && x < b.x + b.w + 2.5 && y > b.y - 2.5 && y < b.y + b.d + 2.5);
}

function pathIsFree(x1, y1, x2, y2, lv = 0) {
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1));
  for (let i = 0; i <= steps; i++) {
    const t = steps ? i / steps : 0;
    if (!isFree(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, lv)) return false;
  }
  return true;
}

// ---- 돌아가는 길 (L자 방) ----
// 곧장 가면 바닥이 잘린 곳을 지나야 할 때는, 잘린 곳의 안쪽 모서리 옆을 거쳐서 감
// L자 바닥은 안쪽 모서리 옆에서 모든 곳이 곧장 보이므로, 거쳐 가는 점 하나면 충분함
const ROUTE_MARGIN = 4; // 잘린 곳에서 떨어져 걷는 거리 (isFree의 벽 여유와 같음)

function floorRoute(x1, y1, x2, y2) {
  const nc = notchCorner();
  if (!nc) return [];
  const cx = nc[0] - ROUTE_MARGIN, cy = nc[1] - ROUTE_MARGIN;
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1));
  for (let i = 0; i <= steps; i++) {
    const t = steps ? i / steps : 0;
    if (x1 + (x2 - x1) * t > cx && y1 + (y2 - y1) * t > cy) return [{ x: cx, y: cy }];
  }
  return [];
}

// c(위치·층)에서 t(목적지)까지 거쳐 가는 점들
// 복층 방에서 층이 다르면 계단 아래·위를 거침 (game-loft.js의 stairRoute). 계단을 오르내리는 중이면 그 끝까지 먼저
function routeBetween(c, t) {
  if (c.climb && loftOf() && stairsRect()) {
    const { bottom, top } = stairEnds();
    const end = Object.assign({ climb: true }, c.lv ? bottom : top);
    return [end, ...routeBetween({ x: end.x, y: end.y, lv: end.lv }, t)];
  }
  const st = stairRoute(c, t);
  // 같은 층 안에서 돌아가는 길 (1층: L자 방의 모서리, 2층: ㄱ자 2층의 안쪽 모서리)
  const level = (lv, x1, y1, x2, y2) => (lv ? loftRoute(x1, y1, x2, y2) : floorRoute(x1, y1, x2, y2));
  if (!st) return level(c.lv || 0, c.x, c.y, t.x, t.y);
  const [a, b] = st;
  return [...level(c.lv || 0, c.x, c.y, a.x, a.y), ...st, ...level(b.lv, b.x, b.y, t.x, t.y)];
}

// 지금 걸어갈 곳: 거쳐 갈 점이 남아 있으면 그곳, 아니면 목적지 (목적지나 방이 바뀌면 길을 다시 찾음)
// 거쳐 가는 점에 닿으면 그 점의 층(lv)이 되고, 계단 구간(climb)을 걷는 동안은 높이가 계단을 따라감
function goalOf(c) {
  if (c.routeFor !== c.target || c.routeRoom !== room) {
    c.routeFor = c.target;
    c.routeRoom = room;
    c.route = c.target ? routeBetween(c, c.target) : [];
  }
  while (c.route.length && Math.hypot(c.route[0].x - c.x, c.route[0].y - c.y) < 0.3) {
    const wp = c.route.shift();
    if (wp.lv != null) c.lv = wp.lv;
  }
  c.climb = !!(c.route[0] && c.route[0].climb);
  return c.route[0] || c.target;
}

// 목적지에 닿았을 때: 목적지의 층으로
function arrive(c) {
  c.x = c.target.x;
  c.y = c.target.y;
  c.lv = c.target.lv || 0;
  c.climb = false;
}

// 가구에 부딪히지 않고 갈 수 있는 곳인지 (곧장, L자 방의 모서리를 거쳐서, 복층 방의 계단을 거쳐서)
function canReach(x1, y1, x2, y2, lv1 = 0, lv2 = 0) {
  const from = { x: x1, y: y1, lv: lv1 }, to = { x: x2, y: y2, lv: lv2 };
  const pts = [from, ...routeBetween(from, to), to];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (b.climb) continue; // 계단 구간은 따로 막히지 않음
    if (!pathIsFree(a.x, a.y, b.x, b.y, b.lv || 0)) return false;
  }
  return true;
}

// 돌아다닐 곳. 복층 방에서는 가끔 2층으로
const LOFT_WANDER = 0.35; // 돌아다닐 곳을 2층에서 고를 확률

function pickTarget() {
  const up = loftOf() && stairsRect() && Math.random() < LOFT_WANDER;
  for (let i = 0; i < 30; i++) {
    let x, y, lv = 0;
    if (up) {
      const rs = loftRects(), r = rs[Math.floor(Math.random() * rs.length)]; // ㄱ자면 팔 하나를 골라서
      x = r.x + LOFT_MARGIN + Math.random() * (r.w - LOFT_MARGIN * 2);
      y = r.y + LOFT_MARGIN + Math.random() * (r.d - LOFT_MARGIN * 2);
      lv = 1;
    } else {
      x = 4 + Math.random() * (RW() - 8);
      y = 4 + Math.random() * (RD() - 8);
    }
    if (canReach(hero.x, hero.y, x, y, hero.lv || 0, lv)) return { x, y, lv };
  }
  return null;
}

// ---- 잠자리 ------------------------------------------------------
function bedItem() {
  return items.find((f) => f.sleep);
}

// 잠자리 자리 (베개·서는 곳). 뒤쪽 그림에 베개 자리를 따로 적어 두었으면(sleepBack) 그 그림 기준으로
function sleepPoint(b, key) {
  if (backView(b) && b.sleepBack && b.sleepBack[key]) return turned(b, b.sleepBack[key]);
  return turnedPoint(b, b.sleep[key]);
}

function pillowPos() {
  const b = bedItem();
  const [px, py, pz] = sleepPoint(b, "pillow");
  return [b.x + px, b.y + py, b.z + pz];
}

// 잠들기 전 서는 자리 (막혀 있으면 잠자리 주변의 빈 곳)
function bedSide() {
  const b = bedItem();
  return spotNear(b, sleepPoint(b, "side"));
}

// 가구 옆에 설 자리 (정해 둔 자리가 막혀 있으면 가구 주변의 빈 곳). 복층 방에서는 그 가구가 놓인 층에서
function spotNear(b, offset) {
  const x = b.x + offset[0], y = b.y + offset[1], lv = itemLv(b);
  if (isFree(x, y, lv)) return { x, y, lv };
  const f = footprint(b);
  for (let t = 0.5, n = 0; n < 9; n++, t = 0.5 + (n % 2 ? 1 : -1) * Math.ceil(n / 2) / 8) {
    for (const [cx, cy] of [
      [f.x - 3, f.y + f.d * t], [f.x + f.w + 3, f.y + f.d * t],
      [f.x + f.w * t, f.y + f.d + 3], [f.x + f.w * t, f.y - 3],
    ]) {
      if (isFree(cx, cy, lv)) return { x: cx, y: cy, lv };
    }
  }
  return { x, y, lv };
}

// ---- 책상 (집중 타이머) -------------------------------------------
// 집중하는 동안 캐릭터가 가서 일할 가구 (data.js에서 work가 있는 가구)
// 일할 수 있는 가구가 여러 개면 옆에 의자가 있는 쪽을 먼저 고름
function workItem() {
  const list = items.filter((f) => f.work && f.z === baseZ(f));
  return list.find((d) => workChair(d)) || list[0];
}

// 책상 가까이에 놓인 등받이 의자 (없으면 null)
function workChair(desk) {
  const df = footprint(desk);
  return items.find((o) => o.seat && o.seat.back && o.z === baseZ(o) && itemLv(o) === itemLv(desk) && (() => {
    const f = footprint(o);
    return Math.hypot(f.x + f.w / 2 - (df.x + df.w / 2), f.y + f.d / 2 - (df.y + df.d / 2)) < 16;
  })()) || null;
}

function isFocusing() {
  return typeof Focus !== "undefined" && Focus.isFocusing() && ownsRoom();
}

// 방을 바꾸면 빈 바닥에 캐릭터를 세웁니다.
function placeHeroInRoom() {
  for (let i = 0; i < 200; i++) {
    const x = 6 + Math.random() * (RW() - 12);
    const y = RD() * 0.45 + Math.random() * (RD() * 0.55 - 6);
    if (isFree(x, y)) { hero.x = x; hero.y = y; break; }
  }
  hero.lv = 0;
  hero.climb = false;
  if (hero.mode === "walk") { hero.mode = "idle"; hero.timer = 1; }
  fixSleep();
}

// 잠자리가 없어졌으면 깨우고, 있으면 그쪽으로 다시 가게 합니다.
function fixSleep() {
  if (hero.mode !== "sleep" && hero.mode !== "toBed") return;
  if (!bedItem()) {
    hero.mode = "idle";
    hero.timer = 1;
  } else if (hero.mode === "toBed") {
    hero.target = bedSide();
  }
}

// 캐릭터 상태 (다른 화면에 보낼 때)
function moveState(c) {
  return {
    x: Math.round(c.x * 10) / 10,
    y: Math.round(c.y * 10) / 10,
    mode: c.mode,
    tx: c.target ? c.target.x : null,
    ty: c.target ? c.target.y : null,
    lv: c.lv || 0,           // 복층 방: 지금 층, 계단 위인지, 목적지 층
    climb: !!c.climb,
    tlv: c.target ? c.target.lv || 0 : 0,
  };
}

let heroRemote = false; // 친구 방에서 방 주인이 접속해 있으면, 주인 화면이 보내는 움직임을 따라감
function setHeroRemote(on) {
  heroRemote = on;
}

// 다른 화면에서 온 움직임 적용
function applyMove(c, m) {
  c.x = m.x;
  c.y = m.y;
  c.mode = m.mode || "idle";
  c.lv = m.lv || 0;
  c.climb = !!m.climb;
  c.target = m.tx != null ? { x: m.tx, y: m.ty, lv: m.tlv || 0 } : null;
  if (!c.target && ["walk", "toBed", "toWork"].includes(c.mode)) c.mode = "idle";
}

// 목적지까지 걷기만 (스스로 정하지 않음)
function walkOnly(c, dt) {
  if (!c.target || !["walk", "toBed", "toWork"].includes(c.mode)) return;
  const g = goalOf(c), dx = g.x - c.x, dy = g.y - c.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.3) {
    arrive(c);
    c.mode = c.mode === "toBed" ? "sleep" : c.mode === "toWork" ? "work" : "idle";
    return;
  }
  const step = Math.min(dist, WALK_SPEED * dt);
  c.x += (dx / dist) * step;
  c.y += (dy / dist) * step;
  if (Math.abs(dx - dy) > 0.01) c.dir = Math.sign(dx - dy);
  c.walkT += dt;
}

function updateHero(dt, h) {
  if (visiting && heroRemote) {
    hero.heartT = Math.max(0, hero.heartT - dt);
    hero.jumpT = Math.max(0, hero.jumpT - dt);
    hero.blinkT -= dt;
    if (hero.blinkT < -0.15) hero.blinkT = 2 + Math.random() * 3;
    walkOnly(hero, dt);
    return;
  }
  const before = JSON.stringify([hero.mode, hero.target]);
  updateHeroLocal(dt, h);
  // 내 방에서 캐릭터가 새로 움직이기 시작하면 놀러 온 친구 화면에도 알림
  if (!visiting && Net.onHeroMove && JSON.stringify([hero.mode, hero.target]) !== before) Net.onHeroMove(moveState(hero));
}

// ---- 가구 쓰기 (상호작용) ------------------------------------------
// 가구 이름 → 하는 일. read: 책 읽기, snack: 간식, sit: 방석에 앉기, look: 구경(뒷모습),
// water: 화분에 물 주기, lamp: 조명 켜고 끄기
const INTERACT = {
  bookcase: "read", shelf: "read",
  lowTable: "snack", windowTable: "snack", chest: "snack",
  cushion: "sit",
  chair: "chair", stool: "chair", armchair: "chair", trainSeat: "chair",
  windowCurtain: "look", windowShoji: "look", windowRound: "look", windowTrain: "look", telescope: "look", globe: "look",
  plant: "water",
  lamp: "lamp", andon: "lamp",
  piano: "piano", gramophone: "music", vanity: "dress", wardrobe: "dress",
};
const USE_MODES = ["read", "snack", "look", "water", "lamp", "sitChair", "fridge", "piano", "music", "warm", "dress", "wash", "hang", "fold", "yawn", "stretch"];
const USE_TIME = {
  read: [10, 18], snack: [8, 12], look: [6, 10], water: [3, 4], lamp: [1.2, 1.2], sitChair: [8, 14], fridge: [3.5, 5],
  piano: [10, 16],  // 피아노 치기
  music: [1.5, 1.5], // 축음기 틀기 (손 뻗기). 음악은 그 뒤로도 한동안 나옴
  warm: [10, 16],   // 벽난로·난로 앞에서 불 쬐기
  dress: [4, 6],    // 화장대·옷장 앞에서 옷매무새 고치기
  wash: [4, 5],     // 세탁기에 빨래 넣기 (마치면 돌아가기 시작)
  hang: [5, 7],     // 건조대에 빨래 널기
  fold: [4, 5],     // 마른 빨래 걷기
  yawn: [2.2, 2.2], // 자러 가기 전 하품
  stretch: [2.6, 2.6], // 일어나서 기지개
};
const FRONT_ACTS = ["piano", "music", "warm", "dress", "wash", "hang", "fold"]; // 가구 앞면(건반·불·거울·문·건조대) 앞에 서는 일
const MUSIC_TIME = 90;  // 축음기를 틀면 음악이 나오는 시간 (초)
const PIANO_SEAT = 4.5; // 피아노 의자 높이
// 식사 시간 (시): 이 시간에는 냉장고에 한 번 가서 뭐 먹을지 고르고 먹음
const MEALS = [[12, 13, "lunch"], [18, 19, "dinner"]];

// 의자에 앉았을 때 바라보는 쪽 (등받이 반대쪽). 화면에서 오른쪽이면 1, 왼쪽이면 -1
function seatFacing(item) {
  const v = seatDir(item);
  if (!v) return 0;
  const sdx = v[0] - v[1];
  return Math.abs(sdx) > 0.01 ? Math.sign(sdx) : 0;
}

// 앉았을 때 바라보는 방향 (바닥 좌표). 등받이가 없으면 null
function seatDir(item) {
  const back = item.seat && item.seat.back;
  if (!back) return null;
  let [vx, vy] = { "+x": [-1, 0], "-x": [1, 0], "+y": [0, -1], "-y": [0, 1] }[back] || [1, 0]; // 등받이 반대 방향
  if (item.image && !item.parts) { // 그림 가구: 뒤쪽 그림이면 반대로 돌고, 좌우로 뒤집기만
    if (backView(item)) [vx, vy] = [-vx, -vy];
    if (swapped(item)) [vx, vy] = [vy, vx];
  }
  else for (let r = rotOf(item); r > 0; r--) [vx, vy] = [-vy, vx];
  return [vx, vy];
}

// 의자가 화면 안쪽(벽 쪽)을 보고 있으면 뒷모습으로 앉음
function seatAway(item) {
  const v = seatDir(item);
  return !!v && v[0] + v[1] < 0;
}

// 그림 가구의 앞면 앞자리 (그림은 앞면이 왼쪽 아래(+y)를 봄. 뒤집으면 오른쪽 아래(+x))
// doorFront 가구(벽난로)는 그림의 앞면이 처음부터 오른쪽 아래(+x)를 봄.
// 뒤쪽 그림(3·4번째 방향)이면 앞면이 반대(벽 쪽)를 보므로 그쪽에 섬
function frontSpot(item, gap, along = 0.5) {
  const f = footprint(item);
  const back = backView(item);
  if (swapped(item) !== !!item.doorFront) return { x: back ? f.x - gap : f.x + f.w + gap, y: f.y + f.d * along };
  return { x: f.x + f.w * along, y: back ? f.y - gap : f.y + f.d + gap };
}

// 가구 앞에 설 자리 (벽 장식은 벽에서 조금 떨어진 곳, 방석은 그 위)
function useSpot(item, act) {
  if (item.type === "wall") {
    const wall = wallOf(item);
    if (wall === "round") return null;
    const e = wallExtent(item), a = (wall === "right" ? item.x : item.y) + (e.a1 + e.a2) / 2;
    const spot = wall === "right" ? { x: a, y: 7 } : { x: 7, y: a };
    // 복층 방: 2층 바닥보다 높이 건 것은 2층에서 봄
    spot.lv = loftOf() && item.z >= loftOf().z && onLoft(spot.x, spot.y) ? 1 : 0;
    return isFree(spot.x, spot.y, spot.lv) ? spot : null;
  }
  const f = footprint(item), lv = itemLv(item);
  if (act === "sit" || act === "chair") return { x: f.x + f.w / 2, y: f.y + f.d / 2, lv };
  if (FRONT_ACTS.includes(act) || (act === "lamp" && item.warm)) {
    // 벽난로는 불이 보이게 안쪽 끝으로 비켜 앉고, 벽에 막혀 있으면 반대쪽 끝에 앉음
    const spots = (item.doorFront ? [0.05, 0.85] : [0.5]).map((along) => Object.assign(frontSpot(item, act === "piano" ? 2.6 : 3.5, along), { lv }));
    return spots.find((s) => isFree(s.x, s.y, lv)) || null;
  }
  if (item.imageOpen || item.doorFront) {
    // 문이 달린 가구(냉장고, 호빵 찜기): 문이 달린 앞쪽에 섬 (그림을 뒤집으면 앞쪽도 바뀜)
    // 문 반대쪽(손잡이 쪽)으로 조금 비켜 서서, 열린 문과 냉장고 안이 보이게 함
    const back = backView(item); // 뒤쪽 그림이면 문이 반대쪽
    const spot = swapped(item) ? { x: f.x + f.w * 0.8, y: back ? f.y - 4 : f.y + f.d + 4, lv } : { x: back ? f.x - 4 : f.x + f.w + 4, y: f.y + f.d * 0.8, lv };
    return isFree(spot.x, spot.y, lv) ? spot : null;
  }
  const sides = [
    { x: f.x + f.w / 2, y: f.y + f.d + 3.5, lv }, { x: f.x + f.w + 3.5, y: f.y + f.d / 2, lv },
    { x: f.x + f.w / 2, y: f.y - 3.5, lv }, { x: f.x - 3.5, y: f.y + f.d / 2, lv },
  ];
  return sides.find((p) => isFree(p.x, p.y, lv)) || null;
}

function pickInteraction(h) {
  const night = phaseOf(h) === "night" || phaseOf(h) === "evening";
  const plans = [];
  for (const item of items) {
    let act = INTERACT[item.id] || item.use;
    // 난방 기구(벽난로·난로): 저녁에 불을 켜러, 아침에 끄러 가고, 불이 켜진 밤에는 앞에 앉아 불을 쬠
    if (item.warm) act = night !== isLit(item) && item.lightAt !== lightPeriod() ? "lamp" : night && isLit(item) ? "warm" : null;
    if (isWasher(item) || isRack(item)) act = laundryAct(item);
    if (!act) continue;
    // 조명: 저녁에 한 번 켜러, 아침에 한 번 끄러 감. 이 시간대에 이미 켜고 끈 조명(직접 만진 것 포함)은 그대로 둠
    if (act === "lamp" && (night === isLit(item) || item.lightAt === lightPeriod())) continue;
    if (act === "snack" && item.z > baseZ(item)) continue;
    const spot = useSpot(item, act);
    if (spot) plans.push({ item, act, spot });
  }
  // 조명은 먼저 (어두워졌는데 꺼져 있으면 바로 켜러 감)
  const lamp = plans.find((p) => p.act === "lamp");
  if (lamp) return lamp;
  // 다 된 빨래는 바로 널고, 다 마른 빨래는 바로 걷음
  const laundry = plans.find((p) => p.act === "fold" || (p.act === "hang" && items.some(washDone)));
  if (laundry) return laundry;
  // 식사 시간이면 냉장고로 (끼니마다 한 번)
  const meal = MEALS.find(([a, b]) => h >= a && h < b);
  const fridge = meal && plans.find((p) => p.item.imageOpen && p.act === "snack");
  const mealKey = meal && `${new Date().toDateString()}-${meal[2]}`;
  if (fridge && hero.mealDone !== mealKey) {
    hero.mealDone = mealKey;
    return fridge;
  }
  // 비나 눈이 오면 창밖을 더 자주 봄
  if ((weather === "rain" || weather === "snow") && Math.random() < 0.5) {
    const wins = plans.filter((p) => p.act === "look" && p.item.id.startsWith("window"));
    if (wins.length) return wins[Math.floor(Math.random() * wins.length)];
  }
  return plans.length ? plans[Math.floor(Math.random() * plans.length)] : null;
}

function startUse() {
  const plan = hero.use;
  if (!plan || !items.includes(plan.item)) { endUse(); return; }
  let mode = plan.act;
  if (mode === "sit") {
    hero.seat = plan.item; // 방석 위에 앉음 (방석을 그린 다음 캐릭터를 그림)
    mode = Math.random() < 0.6 ? "read" : "snack";
  } else if (mode === "chair") {
    hero.seat = plan.item; // 의자에 앉아 쉬기
    mode = "sitChair";
  } else if (mode === "snack" && plan.item.imageOpen) {
    mode = "fridge"; // 냉장고: 먼저 문을 열고 뭐 먹을지 들여다봄 → 그다음 앉아서 먹음
  }
  hero.mode = mode;
  if (mode === "snack") hero.food = pickFood(plan.item);
  const [a, b] = USE_TIME[mode];
  hero.actT = a + Math.random() * (b - a);
  // 가구 쪽을 바라보기
  const c = plan.item.type === "wall" ? useSpot(plan.item, mode) : null;
  const f = footprint(plan.item);
  const sdx = c ? 0 : (f.x + f.w / 2 - hero.x) - (f.y + f.d / 2 - hero.y);
  if (Math.abs(sdx) > 0.5) hero.dir = Math.sign(sdx);
  if (mode === "sitChair" && seatFacing(plan.item)) hero.dir = seatFacing(plan.item);
  if (mode === "lamp") toggleLight(plan.item, true);
  if (mode === "music") plan.item.playUntil = time + MUSIC_TIME; // 축음기에서 한동안 음악이 나옴
  if (mode === "piano") Object.assign(hero, frontSpot(plan.item, 0.8)); // 건반 앞 의자에 바짝 붙어 앉음
}

// 간식: 어디서 먹느냐에 따라 음식이 다름 (말풍선에 그림)
const FOODS = {
  fridge: ["milk", "cake"], lowTable: ["tangerine"], kotatsu: ["tangerine"], cushion: ["onigiri"],
  teaTable: ["cake", "cookie"], windowTable: ["cookie", "tangerine"], woodTable: ["cookie", "onigiri"], chest: ["cookie"],
  hobbangSteamer: ["hobbang"],
};
function pickFood(item) {
  const list = FOODS[item && item.id] || ["cookie"];
  return list[Math.floor(Math.random() * list.length)];
}

function endUse() {
  // 불 쬐기·옷매무새 고치기·눈 구경을 마치면 하트
  const win = hero.use && hero.use.item.id.startsWith("window");
  if (hero.mode === "warm" || hero.mode === "dress" || hero.mode === "fold" || (hero.mode === "look" && win && weather === "snow")) hero.heartT = 1.2;
  stopUse();
  hero.mode = "idle";
  hero.timer = 2 + Math.random() * 3;
}

// 다른 일(잠, 집중, 클릭)로 가구 쓰기를 멈출 때
function stopUse() {
  hero.use = null;
  hero.seat = null;
}

function updateHeroLocal(dt, h) {
  fixLevel(hero);
  hero.heartT = Math.max(0, hero.heartT - dt);
  hero.jumpT = Math.max(0, hero.jumpT - dt);
  hero.blinkT -= dt;
  if (hero.blinkT < -0.15) hero.blinkT = 2 + Math.random() * 3;

  // 집중 중이면 책상으로 (잠보다 먼저)
  const desk = isFocusing() ? workItem() : null;
  if (desk && hero.mode !== "work" && hero.mode !== "toWork") {
    if (hero.mode === "sleep") Object.assign(hero, bedSide());
    stopUse();
    hero.mode = "toWork";
    // 책상 가까이에 의자가 있으면 의자에 앉아서, 없으면 책상 옆 바닥에서
    const chair = workChair(desk);
    hero.workSeat = chair;
    if (chair) { const f = footprint(chair); hero.target = { x: f.x + f.w / 2, y: f.y + f.d / 2, lv: itemLv(chair) }; }
    else hero.target = spotNear(desk, turnedPoint(desk, desk.work));
  }
  if (!desk && (hero.mode === "work" || hero.mode === "toWork")) {
    hero.seat = null;
    hero.workSeat = null;
    hero.mode = "idle";
    hero.timer = 1;
  }

  // 밤에는 잠자리로, 아침에는 일어나기
  const sleepy = isSleepTime(h) && !desk;
  if (sleepy && bedItem() && hero.mode !== "sleep" && hero.mode !== "toBed" && hero.mode !== "yawn") {
    stopUse();
    if (hero.yawnAt !== lightPeriod()) {
      // 자러 가기 전에 한 번 하품 (밤마다 한 번)
      hero.yawnAt = lightPeriod();
      hero.mode = "yawn";
      hero.actT = USE_TIME.yawn[0];
    } else {
      hero.mode = "toBed";
      hero.target = bedSide();
    }
  }
  if (!sleepy && (hero.mode === "sleep" || hero.mode === "toBed")) {
    const woke = hero.mode === "sleep";
    if (woke) Object.assign(hero, bedSide());
    hero.mode = "idle";
    hero.timer = 2;
    if (woke) { hero.mode = "stretch"; hero.actT = USE_TIME.stretch[0]; } // 일어나서 기지개
  }

  hero.waveT = Math.max(0, (hero.waveT || 0) - dt);
  if (USE_MODES.includes(hero.mode)) {
    // 가구 쓰기: 정해 둔 시간이 지나면 다시 돌아다님
    hero.actT -= dt;
    if (hero.actT <= 0 && hero.mode === "fridge") {
      // 다 골랐으면 문을 닫고 그 자리에 앉아 먹기
      hero.mode = "snack";
      hero.food = pickFood(hero.use && hero.use.item);
      const [a, b] = USE_TIME.snack;
      hero.actT = a + Math.random() * (b - a);
    } else if (hero.actT <= 0) {
      if (["wash", "hang", "fold"].includes(hero.mode) && hero.use && items.includes(hero.use.item)) finishLaundry(hero.use.item, hero.mode, true);
      endUse();
    }
  } else if (hero.mode === "idle") {
    hero.timer -= dt;
    if (hero.timer <= 0 && Math.random() < 0.4) {
      // 가끔 방에 놓인 가구로 가서 씀 (책장에서 책 읽기, 창밖 보기 등)
      const plan = pickInteraction(h);
      if (plan) {
        hero.use = plan;
        hero.target = plan.spot;
        hero.mode = "toUse";
        return;
      }
    }
    if (hero.timer <= 0) {
      const t = Math.random() < 0.7 ? pickTarget() : null;
      if (t) {
        hero.target = t;
        hero.mode = "walk";
      } else {
        hero.timer = 2 + Math.random() * 3;
      }
    }
  } else if (hero.mode === "walk" || hero.mode === "toBed" || hero.mode === "toWork" || hero.mode === "toUse") {
    const g = goalOf(hero), dx = g.x - hero.x, dy = g.y - hero.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.3) {
      arrive(hero);
      if (hero.mode === "toUse") {
        startUse();
      } else if (hero.mode === "toBed") {
        hero.mode = "sleep";
      } else if (hero.mode === "toWork") {
        // 책상 쪽을 바라보고 일하기
        hero.mode = "work";
        if (hero.workSeat && items.includes(hero.workSeat)) hero.seat = hero.workSeat;
        const f = footprint(desk);
        const sdx = (f.x + f.w / 2 - hero.x) - (f.y + f.d / 2 - hero.y);
        if (Math.abs(sdx) > 0.01) hero.dir = Math.sign(sdx);
      } else {
        hero.mode = "idle";
        hero.timer = 2 + Math.random() * 4;
      }
    } else {
      const step = Math.min(dist, WALK_SPEED * dt);
      hero.x += (dx / dist) * step;
      hero.y += (dy / dist) * step;
      const screenDx = dx - dy;
      if (Math.abs(screenDx) > 0.01) hero.dir = Math.sign(screenDx);
      hero.walkT += dt;
    }
  }
}

function heroScreen() {
  // 의자에 앉아 있으면 앉는 자리 높이만큼 올려서 그림 (복층 방에서는 2층·계단 높이도)
  const z = hero.seat && hero.seat.seat ? hero.seat.z + hero.seat.seat.z : standZ(hero);
  const p = project(hero.x, hero.y, z);
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

// ---- 캐릭터 꾸미기 ----
// 예전 저장 데이터(옷 한 벌 방식)를 새 방식(상의·하의)으로 바꿔 줍니다.
const OLD_OUTFIT_BOTTOM = {
  basic: "pantsNavy", mint: "pantsGray", pinkHoodie: "pantsNavy",
  stripe: "pantsBlack", blackKnit: "pantsBeige", raincoat: "pantsDenim",
};

function normLook(look = {}) {
  const l = Object.assign({
    gender: "female", hair: "short", hairColor: "brown", skin: "light", eyes: "basic", mouth: "smile", head: "normal",
  }, look);
  if (!l.top) l.top = TOPS.some((t) => t.id === l.outfit) ? l.outfit : "teeCream";
  if (!l.bottom) l.bottom = OLD_OUTFIT_BOTTOM[l.outfit] || "pantsNavy";
  delete l.outfit;
  return l;
}
save.look = normLook(save.look);

const findBy = (list, id) => list.find((x) => x.id === id) || list[0];

// 기본 그림에 머리, 눈, 표정, 옷을 얹어서 캐릭터 그림을 만듭니다.
function heroRows(name, lookIn = save.look) {
  const look = normLook(lookIn);
  const base = CHARACTER[name] || CHARACTER.idle;
  const headOnly = name === "sleep";
  const closed = name === "blink" || name === "sleep";
  const back = name === "back" || name === "chairBack"; // 뒷모습: 얼굴 대신 뒤통수 (창밖·냉장고 안을 볼 때, 의자에 등지고 앉을 때)
  const sitting = ["chairSit", "chairBack", "chairType", "sitFloor", "sitChair", "type", "read", "snack"].includes(name); // 앉은 자세 (다리 줄이 다름)
  // 원래 그림의 머리카락·눈·볼은 지우고 맨얼굴에서 시작
  const rows = base.map((r) => r.replace(/[HEB]/g, "S").split(""));
  const put = (r, c, ch) => { if (rows[r] && c >= 0 && c < rows[r].length) rows[r][c] = ch; };

  // 볼터치
  if (look.gender === "female" && !back) { put(5, 2, "B"); put(5, 7, "B"); }

  // 눈 (안경·선글라스는 머리카락 위에 따로 그림)
  if (look.eyes === "calm" && !back) {
    for (const c of [2, 3, 6, 7]) put(4, c, "E");
  } else if (!closed && !back && look.eyes !== "sunglasses") {
    put(4, 3, "E"); put(4, 6, "E");
    if (look.eyes === "big") { put(3, 3, "E"); put(3, 6, "E"); }
  }

  // 표정 (잘 때는 입을 다뭄)
  if (!headOnly && !back) {
    if (look.mouth === "smile") { put(5, 4, "M"); put(5, 5, "M"); }
    else if (look.mouth === "grin") { for (let c = 3; c <= 6; c++) put(5, c, "M"); }
    else if (look.mouth === "wow") { put(5, 4, "O"); put(5, 5, "O"); put(6, 4, "O"); put(6, 5, "O"); }
  }

  // 머리카락
  const hair = findBy(HAIR_STYLES, look.hair);
  hair.rows.forEach((pat, r) => {
    for (let c = 0; c < pat.length; c++) if (pat[c] === "H") put(r, c, "H");
  });
  // 기지개 (GPT 그림 기준): 1 = 손을 턱 옆으로 올림, 2 = 두 팔을 양옆으로 쭉 (눈 감음)
  if (name === "stretch1" || name === "stretch2") {
    put(9, 1, "."); put(9, 8, ".");                       // 옆구리에 있던 손 지우기
    if (name === "stretch1") {
      put(6, 1, "S"); put(6, 8, "S");                     // 손
      put(7, 1, "C"); put(7, 8, "C"); put(7, 2, "."); put(7, 7, "."); // 팔꿈치(소매)와 몸 사이 틈
    } else {
      put(6, 0, "S"); put(6, 9, "S"); put(6, 1, "C"); put(6, 8, "C"); // 손과 소매
      for (let c = 1; c <= 8; c++) put(7, c, "C");          // 어깨
      for (const c of [2, 3, 6, 7]) if (rows[4][c] === "E") put(4, c, "S"); // 눈 감기
    }
  }
  // 뒷모습: 얼굴 자리를 머리카락으로 덮음 (목 줄은 그대로)
  if (back) for (let r = 3; r <= 5; r++) for (let c = 1; c <= 8; c++) if (rows[r][c] === "S") put(r, c, "H");

  // 장신구 (머리카락 위에)
  const recolorRow = (r, from, to) => { if (rows[r]) rows[r] = rows[r].map((ch) => (ch === from ? to : ch)); };
  if ((look.acc === "cap" || look.acc === "beanie" || look.acc === "strawHat") && !headOnly) { // 잘 때는 모자를 벗음
    recolorRow(0, "H", "X"); recolorRow(1, "H", "X");
    if (look.acc === "beanie") recolorRow(2, "H", "Y");
    else for (let c = look.acc === "strawHat" ? 0 : 1; c <= 9; c++) put(2, c, "Y"); // 챙
  } else if (look.acc === "headband") {
    recolorRow(2, "H", "X");
  } else if (look.acc === "ribbon") {
    put(0, 7, "X"); put(0, 9, "X"); put(0, 8, "Y");
  } else if (look.acc === "hairpin") {
    put(3, 1, "X");
  } else if (look.acc === "santaHat" && !headOnly) {
    recolorRow(0, "H", "X"); recolorRow(1, "H", "X");
    put(0, 7, "X"); put(1, 8, "X"); put(1, 9, "Y");           // 옆으로 처진 끝과 방울
    for (let c = 1; c <= 8; c++) put(2, c, "Y");              // 흰 털 테두리
  } else if (look.acc === "pomBeanie" && !headOnly) {
    recolorRow(0, "H", "X"); recolorRow(1, "H", "X"); recolorRow(2, "H", "Y");
    put(0, 4, "W"); put(0, 5, "W");                           // 방울
  } else if (look.acc === "earmuffs") {
    recolorRow(0, "H", "Y");
    for (const [r, c] of [[1, 2], [1, 7], [2, 1], [2, 8]]) put(r, c, "Y"); // 머리띠
    for (const r of [3, 4]) for (const c of [0, 1, 8, 9]) put(r, c, "X"); // 귀를 덮는 털
  } else if (look.acc === "catEars" || look.acc === "bearEars" || look.acc === "bunnyEars") {
    const ear = look.acc === "bunnyEars" ? [[0, 2], [0, 3], [0, 6], [0, 7]] : [[0, 1], [0, 2], [0, 7], [0, 8]];
    for (const [r, c] of ear) put(r, c, "X");
    if (look.acc !== "bearEars") { put(0, ear[1][1], "Y"); put(0, ear[2][1], "Y"); } // 귀 안쪽 분홍
    recolorRow(2, "H", look.acc === "bearEars" ? "Y" : "X");  // 머리띠
  }
  // 얼굴 장식 (동그란 안경은 drawEyewear에서 테만 그림)
  if (!back && !headOnly && look.face === "bandage") put(5, 2, "U");
  if (!back && look.face === "santaBeard") { // 볼 아래부터 가슴까지 흰 수염
    for (const r of [5, 6]) for (let c = 2; c <= 7; c++) put(r, c, "W");
    if (!headOnly) for (let c = 3; c <= 6; c++) put(7, c, "W");
  }
  if (!back && look.face === "mask") { for (let c = 2; c <= 7; c++) put(5, c, "U"); for (let c = 3; c <= 6; c++) put(6, c, "U"); }
  // 목도리: 목에 감고, 3/4 앞모습이면 한쪽 끝이 가슴 앞으로 내려옴
  if (look.neck && !headOnly) {
    for (let c = 2; c <= 7; c++) put(7, c, look.neck === "xmasScarf" && c % 2 ? "T" : "N"); // 크리스마스 목도리는 빨강·흰 줄무늬
    if (!back) { put(8, 6, look.neck === "xmasScarf" ? "N" : "T"); put(9, 6, "T"); } // 크리스마스 목도리는 끝에 흰 방울
  }

  // 아우터 (ver.하찮): 몸통 양옆, 긴소매면 어깨까지
  const outerDef = look.outer && OUTERS.find((o) => o.id === look.outer);
  // 옷
  if (!headOnly) {
    const top = findBy(TOPS, look.top);
    if (top.style === "stripe") for (const r of [8, 10]) rows[r] = rows[r].map((ch) => (ch === "C" ? "D" : ch));
    if (top.style === "hood") { put(7, 2, "C"); put(7, 7, "C"); }
    if (top.style === "collar") { put(7, 3, "W"); put(7, 6, "W"); }
    const bottom = findBy(BOTTOMS, look.bottom);
    if (sitting) { // 앉으면 정강이(Q)만: 긴 바지는 바지 색, 반바지·치마는 맨다리
      const shin = bottom.type === "shorts" || bottom.type === "skirt" ? "S" : "P";
      rows.forEach((r, i) => { rows[i] = r.map((ch) => (ch === "Q" ? shin : ch)); });
    } else {
      if (bottom.type === "shorts") rows[12] = rows[12].map((ch) => (ch === "P" ? "S" : ch));
      if (bottom.type === "skirt") rows[12] = ".PPPPPPPP.".split("");
    }
    if (outerDef && outerDef.suit) { // 산타 옷: 몸통을 빨갛게, 밑단은 흰 털, 허리에 검은 벨트와 금색 버클
      for (let r = 7; r <= 10; r++) for (let c = 0; c < rows[r].length; c++) if (rows[r][c] === "C" || rows[r][c] === "D") put(r, c, r === 10 ? "W" : r === 9 ? (c === 4 || c === 5 ? "Z" : "K") : "J");
    } else if (outerDef) {
      for (let r = 7; r <= 10; r++) for (const c of [2, 7]) if (rows[r][c] === "C" || rows[r][c] === "D") put(r, c, "J");
      if (outerDef.kind !== "vest") for (const c of [1, 8]) if (rows[8][c] === ".") put(8, c, "J"); // 어깨에서 내려오는 소매
    }
  }

  const out = rows.map((r) => r.join(""));
  return hair.extra ? [...hair.extra, ...out] : out;
}

function heroColors(lookIn = save.look) {
  const look = normLook(lookIn);
  const acc = ACCESSORIES.find((a) => a.id === look.acc);
  const face = ACCESSORIES.find((a) => a.id === look.face);
  const neck = ACCESSORIES.find((a) => a.id === look.neck);
  const top = findBy(TOPS, look.top);
  return {
    H: findBy(HAIR_COLORS, look.hairColor).color,
    S: findBy(SKIN_TONES, look.skin).color,
    E: "#2b2b2b",
    B: "#f0a3a3",
    C: top.color,
    D: top.stripe || top.color,
    W: "#fbf8f1",
    P: findBy(BOTTOMS, look.bottom).color,
    F: "#3b3b3b",
    G: "#8c7462",   // 안경테
    L: "#cfe5f2",   // 안경 렌즈
    K: "#1f1f24",
    J: (OUTERS.find((o) => o.id === look.outer) || { color: "#000" }).color, // 아우터
    X: acc ? acc.color : "#000",   // 장신구
    Y: acc ? acc.dark : "#000",
    U: face ? face.color : "#000", // 얼굴 장식
    N: neck ? neck.color : "#000", // 목도리
    T: neck ? neck.dark : "#000",
    M: "#c76b6b",
    O: "#8a3b3b",
    R: "#9a6b4b",   // 책
    Z: "#e3b878",   // 쿠키
    z: "#6b4430",   // 쿠키 초코칩
    Q: findBy(BOTTOMS, look.bottom).color, // (정강이: 위에서 바지·피부로 바뀜)
  };
}

// 가지고 있는 옷인지 (무료 옷은 항상)
function ownsCloth(item) {
  return item.price === 0 || save.outfits.includes(item.id);
}

// 캐릭터 크기 (그림 파일이 있으면 그 크기, 없으면 글자 그림 크기)
function heroSize() {
  if (useHeroArt()) return { w: 10, h: 16 }; // ver.세밀 캐릭터 그림 (약 30×49 픽셀 = 10×16칸)
  if (readyImage(CHARACTER_SHEET && CHARACTER_SHEET.image)) {
    return { w: CHARACTER_SHEET.frameWidth, h: CHARACTER_SHEET.frameHeight };
  }
  const rows = heroRows("idle");
  return { w: rows[0].length, h: rows.length };
}

// 안경·선글라스: 도트 한 칸의 1/3 굵기로 그립니다. (left, faceTop: 캐릭터 그림 왼쪽 위, 얼굴 첫 줄)
const EYEWEAR = {
  glasses: { frame: "#2b2b2b", lens: "#d6ecf7", glint: "#ffffff" },
  sunglasses: { frame: "#1a1a1e", lens: "#26262c", glint: "#ffffff" },
};

function drawEyewear(look, left, faceTop) {
  const kind = EYEWEAR[look && look.eyes];
  const u = 1 / 3;
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(left + x * u, faceTop + y * u, w * u, h * u);
  };
  // 동그란 안경 (얼굴 장식): 눈 둘레에 가는 금테만
  if (look && look.face === "roundGlasses") {
    const gold = ACCESSORIES.find((a) => a.id === "roundGlasses").color;
    for (const x0 of [5, 17]) {
      rect(x0 + 1, 10, 6, 1, gold); rect(x0 + 1, 16, 6, 1, gold);
      rect(x0, 11, 1, 5, gold); rect(x0 + 7, 11, 1, 5, gold);
    }
    rect(13, 12, 4, 1, gold);
  }
  if (!kind) return;
  const y = 11; // 테 윗줄 (눈이 있는 줄(12~14)을 렌즈가 가리도록)
  for (const x0 of [5, 17]) {
    rect(x0, y, 8, 5, kind.frame);          // 테
    rect(x0 + 1, y + 1, 6, 3, kind.lens);   // 렌즈
    rect(x0 + 3, y + 1, 1, 1, kind.glint);  // 사선 반사광
    rect(x0 + 2, y + 2, 1, 1, kind.glint);
    if (kind === EYEWEAR.sunglasses) rect(x0 + 4, y + 1, 1, 1, kind.glint);
  }
  rect(13, y + 1, 4, 1, kind.frame);        // 코다리
  rect(3, y + 1, 2, 1, kind.frame);         // 안경다리
  rect(25, y + 1, 2, 1, kind.frame);
}

// ---- ver.세밀 캐릭터 (hero-art.js의 그림) ----
// 그림의 머리·피부·상의·하의 색을 고른 색으로 바꿔 칠합니다. (밝고 어두운 차이는 그대로)
function useHeroArt() {
  return artStyle === "detail" && typeof HERO_ART !== "undefined";
}

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToHex(h, s, l) {
  const f = (n) => {
    const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, "0");
  };
  return "#" + f(0) + f(8) + f(4);
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
function recolor(orig, base, target) {
  const [, s0, l0] = hexToHsl(orig), [, sb, lb] = hexToHsl(base), [ht, st, lt] = hexToHsl(target);
  return hslToHex(ht, clamp01(st + (s0 - sb) * 0.5), clamp01(lt + (l0 - lb)));
}

// 눈 위치 (안경과 눈 모양을 그릴 자리): hero-art.js에 머리 모양·동작별로 적혀 있음
function heroArtEyes(gender, hair, frame) {
  const eyes = HERO_ART.genders[gender].eyes || {};
  const byStyle = eyes[hair] || eyes.short || {};
  return (byStyle[frame] || []).map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 }));
}

// ver.세밀 하의 모양: 기본 그림은 반바지. 긴 바지는 다리(leg)를 바지 색으로, 치마는 허리에서 퍼지게 그림
function drawBottomArt(look, rows, w, h, px, colors, base) {
  const type = findBy(BOTTOMS, look.bottom).type;
  if (type !== "pants" && type !== "skirt") return;
  const partAt = (x, y) => { const p = HERO_ART.palette[(rows[y] || "")[x]]; return p ? p[1] : null; };
  if (type === "pants") {
    // 발(맨 아래 3줄)을 뺀 다리를 바지 색으로. 밝고 어두운 차이는 그대로
    for (let y = 0; y < h - 3; y++) {
      for (let x = 0; x < w; x++) {
        const p = HERO_ART.palette[(rows[y] || "")[x]];
        if (p && p[1] === "leg") px(x, y, recolor(p[0], base.leg, colors.P));
      }
    }
    return;
  }
  // 치마: 반바지 윗줄부터 반바지보다 3줄 아래까지. 줄마다 그 줄의 하의·다리 폭을 덮고(걸을 때 벌어진 다리를 따라감)
  // 아래로 갈수록 조금씩 넓어짐
  let y1 = h, y2 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (partAt(x, y) === "bottom") { y1 = Math.min(y1, y); y2 = Math.max(y2, y); }
  if (y2 < 0) return;
  const cut = Math.min(h - 4, y2 + 3);
  const hem = mixColor(colors.P, "#000000", 0.2), light = mixColor(colors.P, "#ffffff", 0.18);
  const filled = new Set();
  let prev = null;
  for (let y = y1; y <= cut; y++) {
    let a = w, b = -1;
    for (let x = 0; x < w; x++) {
      const g = partAt(x, y);
      if (g === "bottom" || (y > y2 - 1 && g === "leg")) { a = Math.min(a, x); b = Math.max(b, x); }
    }
    if (b < 0) { if (!prev) continue; [a, b] = prev; }
    if (prev) { a = Math.min(a, prev[0]); b = Math.max(b, prev[1]); } // 위 줄보다 좁아지지 않게
    const grow = Math.floor((y - y1) / 3);
    const x1 = a - grow, x2 = b + grow;
    prev = [a, b];
    for (let x = x1; x <= x2; x++) {
      px(x, y, y === cut ? hem : x === x1 ? light : x === x2 ? hem : colors.P);
      filled.add(y * w + x);
    }
  }
  // 넓어진 치마 바깥에 외곽선
  for (const k of filled) {
    const x = k % w, y = Math.floor(k / w);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1]]) {
      const nx = x + dx, ny = y + dy;
      if (!filled.has(ny * w + nx) && (!partAt(nx, ny) || ny > cut)) px(nx, ny, OUTLINE);
    }
  }
}

// 대두: 머리(턱 위)만 1.25배로 키워 다시 그림. 턱 가운데를 기준으로 키우고, 위로 늘어난 만큼 그림이 높아짐
const BIG_HEAD = 1.25;
function bigHead(c, head) {
  if (!head) return c;
  const chin = Math.min(c.height, head[1] + 23), cx = head[0] + 13.5;
  const extra = Math.ceil(chin * (BIG_HEAD - 1));
  const o = document.createElement("canvas");
  o.width = c.width;
  o.height = c.height + extra;
  const g = o.getContext("2d");
  g.imageSmoothingEnabled = false;
  g.drawImage(c, 0, chin, c.width, c.height - chin, 0, chin + extra, c.width, c.height - chin); // 몸은 그대로
  g.drawImage(c, 0, 0, c.width, chin, Math.round(cx - cx * BIG_HEAD), 0, Math.round(c.width * BIG_HEAD), chin + extra);
  return o;
}

// ver.세밀 얼굴: 눈 모양(큰 눈·실눈)과 표정별 입. 볼터치는 그림에 원래 있음
// 그림마다 눈 위치를 찾아 그 자리를 기준으로 그립니다. (뒷모습·잠자기는 건너뜀)
const FACE = { eye: "#2a2530", mouth: "#b85a5a", open: "#7a2e35", teeth: "#ffffff", blush: "#f4a3a3" };
function drawFaceArt(look, rows, frame, gender, px, colors) {
  if (frame === "back" || frame === "sleep" || frame === "lie") return;
  const closed = frame === "blink" || frame === "stretch2"; // 기지개 쭉 펼 때는 눈을 감음
  const boxes = heroArtEyes(gender, look.hair, frame === "blink" ? "idle" : frame);
  if (!boxes.length) return;
  const side = SIDE_FRAMES.includes(frame);
  const skin = colors.S;
  // 눈 모양 (안경·선글라스는 따로 그림)
  if (!closed) {
    for (const b of boxes) {
      if (look.eyes === "big") {
        for (let x = b.x1; x <= b.x2; x++) px(x, b.y1 - 1, FACE.eye);
        px(b.x2, b.y1 + 1, "#ffffff");
      } else if (look.eyes === "calm") {
        const mid = Math.floor((b.y1 + b.y2) / 2);
        for (let y = b.y1; y <= b.y2; y++) for (let x = b.x1; x <= b.x2; x++) px(x, y, skin);
        for (let x = b.x1; x <= b.x2; x++) px(x, mid + (x === b.x1 || x === b.x2 ? 0 : 1), FACE.eye);
      }
    }
  }
  // 작은 입 (2픽셀). 두 눈 사이 아래. 옆모습은 앞쪽 눈 아래
  const bottom = Math.max(...boxes.map((b) => b.y2));
  const mx = boxes.length > 1 ? Math.round((boxes[0].x2 + boxes[boxes.length - 1].x1) / 2) : boxes[0].x1 + (side ? -1 : 0);
  const my = bottom + 3;
  const mouth = frame === "stretch2" ? "wow" : look.mouth || "smile"; // 하품하듯 입을 벌림
  if (mouth === "wow") { px(mx, my, FACE.open); px(mx, my + 1, FACE.open); }
  else if (mouth === "grin") { px(mx - 1, my, FACE.mouth); px(mx, my + 1, FACE.open); px(mx + 1, my, FACE.mouth); }
  else { px(mx, my, FACE.mouth); px(mx + 1, my, FACE.mouth); }
}

// ver.세밀 장신구: 그림마다 머리카락 범위를 찾아 그 위에 그립니다. (옆모습은 오른쪽을 봄)
const SIDE_FRAMES = ["walk1", "walk2", "walk3", "walk4", "walk5", "walk6", "walk7", "walk8", "sitChair", "type", "water", "switch"];
// 장식 그림(acc-art.js)을 얹을 자리: 민머리 머리의 왼쪽 위
function heroArtHead(gender, hair, frame) {
  const heads = HERO_ART.genders[gender].heads;
  if (!heads) return null;
  const byStyle = heads[hair] || heads.short;
  return byStyle[frame] || byStyle.idle;
}

const HAT_IDS = ACCESSORIES.filter((a) => a.hat).map((a) => a.id); // 머리를 덮는 모자 (모자 밖으로 삐져나온 머리카락을 지움)
// 장신구를 자리마다 그림: 얼굴 장식 → 목도리 → 머리 장식 (나중에 그린 것이 위. 마스크 끈보다 목도리가 위, 산타 수염은 목도리 위)
function drawAccessoryArt(look, rows, frame, w, h, px, clear, gender) {
  const one = (key) => {
    const acc = ACCESSORIES.find((a) => a.id === look[key]);
    if (acc) drawOneAccessoryArt(acc, look, rows, frame, w, h, px, clear, gender);
  };
  if (look.face === "santaBeard") { drawNeckArt(look, frame, px, gender); one("face"); } // 산타 수염은 목도리 위로 늘어짐
  else { one("face"); drawNeckArt(look, frame, px, gender); }
  one("acc");
}

// 목도리 (ver.세밀): 동작마다 머리 왼쪽 위 기준으로 붙이고, 회색 그림을 고른 색으로 바꿔 칠함. 잘 때는 풂
function drawNeckArt(look, frame, px, gender) {
  const item = ACCESSORIES.find((a) => a.id === look.neck);
  const art = item && item.art && typeof ACC_ART !== "undefined" && ACC_ART.neck && ACC_ART.neck[item.art];
  const lay = art && art.frames[frame];
  const head = lay && heroArtHead(gender, look.hair, frame);
  if (!head) return;
  lay.rows.forEach((r, j) => [...unRle(r)].forEach((ch, i) => {
    if (ch === ".") return;
    const orig = ACC_ART.palette[ch];
    px(head[0] + lay.x + i, head[1] + lay.y + j, art.fixed || ch === art.outline ? orig : recolor(orig, art.base, item.color));
  }));
}

// 머리·얼굴 장식이 그림 맨 위보다 몇 칸 더 올라가는지 (그만큼 캔버스 위에 여백을 둠)
function accessoryTopPad(look, gender, frame) {
  if (typeof ACC_ART === "undefined") return 0;
  const head = heroArtHead(gender, look.hair, frame);
  if (!head) return 0;
  let top = 0;
  for (const key of ["face", "acc"]) {
    const acc = ACCESSORIES.find((a) => a.id === look[key]);
    const art = acc && ACC_ART.items[acc.id];
    if (!art || (frame === "sleep" && HAT_IDS.includes(acc.id))) continue;
    const part = art[frame === "back" || frame === "chairBack" ? "back" : "front"];
    if (part) top = Math.min(top, head[1] + part.y);
  }
  return -top;
}

// 몸 위에 덮어 그리는 GPT 옷 (산타 옷): 동작마다 머리 왼쪽 위 기준, 색은 그림 그대로. 누운 그림은 없음
const SUIT_UNDER = "#a5302c"; // 산타 옷 그림 밖으로 삐져나온 상의 칸을 칠할 색
function suitArt(look, gender, frame) {
  const outer = look.outer && OUTERS.find((o) => o.id === look.outer);
  const art = outer && outer.suit && typeof ACC_ART !== "undefined" && ACC_ART.suits && ACC_ART.suits[outer.suit];
  return (art && art[gender] && art[gender][frame]) || null;
}
function drawLayerArt(lay, head, px) {
  if (!head) return;
  lay.rows.forEach((r, j) => [...unRle(r)].forEach((ch, i) => {
    if (ch !== ".") px(head[0] + lay.x + i, head[1] + lay.y + j, ACC_ART.palette[ch]);
  }));
}

function drawOneAccessoryArt(acc, look, rows, frame, w, h, px, clear, gender) {
  if ((frame === "sleep" || frame === "lie") && HAT_IDS.includes(acc.id)) return; // 잘 때는 모자를 벗음 (머리띠·리본·머리핀은 그대로)
  const art = typeof ACC_ART !== "undefined" && ACC_ART.items[acc.id];
  const head = art && heroArtHead(gender, look.hair, frame);
  if (art && head) {
    const part = art[frame === "back" || frame === "chairBack" ? "back" : frame === "lie" ? "lie" : "front"];
    if (!part) return;
    const ox = head[0] + part.x, oy = head[1] + part.y;
    const grid = part.rows.map(unRle);
    const filled = (x, y) => { const ch = (grid[y - oy] || "")[x - ox]; return ch && ch !== "."; };
    if (HAT_IDS.includes(acc.id)) {
      // 모자 세로줄마다 모자 아래 끝보다 위에 있는 머리카락은 모자 속으로 들어간 것으로 보고 지움
      for (let gx = 0; gx < Math.max(...grid.map((r) => r.length)); gx++) {
        let bottom = -1;
        grid.forEach((r, gy) => { if (r[gx] && r[gx] !== ".") bottom = gy; });
        if (bottom < 0) continue;
        const x = ox + gx;
        for (let y = 0; y <= oy + bottom; y++) {
          if (filled(x, y)) continue;
          const p = HERO_ART.palette[(rows[y] || "")[x]];
          if (p && (p[1] === "hair" || (p[1] === "keep" && y < head[1] + 4))) clear(x, y);
        }
      }
    }
    grid.forEach((r, gy) => [...r].forEach((ch, gx) => {
      if (ch !== ".") px(ox + gx, oy + gy, ACC_ART.palette[ch]);
    }));
    return;
  }
  // 머리카락 범위 (윗부분)
  let x1 = w, x2 = -1, y1 = h;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const p = HERO_ART.palette[ch];
    if (p && p[1] === "hair" && y < h * 0.45) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); }
  }));
  if (x2 < 0) return;
  if (frame === "sleep") y1 = Math.max(y1, 0);
  const side = SIDE_FRAMES.includes(frame);
  const k = (x2 - x1 + 1) / 24; // 예전 그림(머리 폭 약 24칸) 기준 길이를 지금 그림 크기에 맞춤
  const K = (v) => Math.round(v * k);
  const cx = (x1 + x2 + 1) / 2, half = (x2 - x1 + 1) / 2;
  const isHair = (x, y) => { const p = HERO_ART.palette[(rows[y] || "")[x]]; return p && (p[1] === "hair" || p[1] === "keep"); };
  const over = new Map(); // 새로 칠할 칸 (외곽선을 두르기 위해 모아 둠)
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) over.set(y * w + x, c); };
  const dome = (top, bottom, extra, color, lightRows) => {
    for (let y = top; y <= bottom; y++) {
      for (let x = Math.floor(x1 - extra); x <= Math.ceil(x2 + extra); x++) {
        const dx = (x + 0.5 - cx) / (half + extra), dy = (y + 0.5 - bottom - 0.5) / (bottom - top + 1.5);
        if (dx * dx + dy * dy <= 1) set(x, y, y < top + lightRows && Math.abs(x + 0.5 - cx) < half * 0.6 ? acc.light : color);
      }
    }
  };
  if (acc.id === "cap") {
    dome(y1 - 1, y1 + K(5), 0.5, acc.color, 2);
    for (let x = x1; x <= x2; x++) set(x, y1 + K(5), acc.dark);
    if (side) for (let x = Math.round(cx); x <= x2 + K(4); x++) { set(x, y1 + K(5) + 1, acc.dark); }
    else for (let x = x1 + K(3); x <= x2 - K(3); x++) set(x, y1 + K(5) + 1, acc.dark);
    set(Math.round(cx), y1 - 1, acc.dark);
  } else if (acc.id === "beanie") {
    dome(y1 - 1, y1 + K(7), 0.8, acc.color, 2);
    for (let x = Math.floor(x1 - 1); x <= x2 + 1; x++) {
      for (const y of [y1 + K(7) - 1, y1 + K(7)]) if (over.has(y * w + x)) set(x, y, x % 2 ? acc.dark : acc.light);
    }
    for (let y = y1 - K(4); y <= y1 - 1; y++) for (let x = Math.round(cx) - K(2); x <= Math.round(cx) + K(2); x++) {
      if (Math.hypot(x + 0.5 - cx, y + 0.5 - (y1 - K(2))) <= 2.1 * k) set(x, y, acc.light);
    }
  } else if (acc.id === "strawHat") {
    dome(y1 - K(2), y1 + K(4), -1, acc.color, 2);
    for (let x = Math.round(cx - half + 1); x <= Math.round(cx + half - 2); x++) set(x, y1 + K(3), acc.dark); // 띠
    for (let y = y1 + K(4); y <= y1 + K(6); y++) {
      for (let x = Math.floor(x1 - K(4)); x <= Math.ceil(x2 + K(4)); x++) {
        const dx = (x + 0.5 - cx) / (half + 4.5 * k), dy = (y + 0.5 - (y1 + K(5))) / (1.6 * k);
        if (dx * dx + dy * dy <= 1) set(x, y, y === y1 + K(4) ? acc.light : acc.color);
      }
    }
  } else if (acc.id === "headband") {
    for (let x = x1; x <= x2; x++) {
      const y = Math.round(y1 + K(4) + Math.abs(x + 0.5 - cx) * 0.3);
      for (const yy of [y, y + 1]) if (isHair(x, yy)) set(x, yy, yy === y ? acc.light : acc.color);
    }
  } else if (acc.id === "ribbon") {
    const bx = side ? Math.round(x1 + K(4)) : Math.round(x2 - K(4)), by = y1 + 1;
    for (const [dx, dy, c] of [[-3, -1, "c"], [-2, -1, "c"], [-3, 0, "c"], [-2, 0, "l"], [-1, 0, "d"], [-3, 1, "c"], [-2, 1, "c"],
      [1, -1, "c"], [2, -1, "c"], [1, 0, "l"], [2, 0, "c"], [1, 1, "c"], [2, 1, "c"], [0, 0, "d"], [0, 1, "d"], [-1, 2, "d"], [1, 2, "d"]]) {
      set(bx + dx, by + dy, c === "c" ? acc.color : c === "l" ? acc.light : acc.dark);
    }
  } else if (acc.id === "hairpin") {
    const y = y1 + K(10), xs = side ? [x2 - K(7), x2 - K(7) + 1, x2 - K(7) + 2, x2 - K(7) + 3] : [x1 + K(3), x1 + K(3) + 1, x1 + K(3) + 2, x1 + K(3) + 3];
    xs.forEach((x, i) => set(x, y - (i > 1 ? 1 : 0), i === 0 ? acc.light : acc.color));
  }
  // 외곽선: 새로 칠한 칸 바로 바깥의 빈칸
  const empty = (x, y) => x < 0 || y < 0 || x >= w || y >= h || !HERO_ART.palette[(rows[y] || "")[x]];
  for (const k of over.keys()) {
    const x = k % w, y = Math.floor(k / w);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (ny >= 0 && ny < h && nx >= 0 && nx < w && !over.has(ny * w + nx) && empty(nx, ny)) px(nx, ny, OUTLINE);
    }
  }
  for (const [k, c] of over) px(k % w, Math.floor(k / w), c);
}

const heroArtCache = new Map();

// 줄인 표기 풀기: "12." = "." 12개
function unRle(row) {
  let out = "";
  for (let i = 0; i < row.length;) {
    let n = "";
    while (row[i] >= "0" && row[i] <= "9") n += row[i++];
    out += row[i++].repeat(n ? Number(n) : 1);
  }
  return out;
}

// 성별·머리 모양별 그림 묶음 (처음 쓸 때 한 번만 풀어 둠). "=이름"은 같은 그림을 가리킴
const heroArtSets = new Map();
function heroArtSet(gender, hair) {
  const key = gender + "|" + hair;
  if (heroArtSets.has(key)) return heroArtSets.get(key);
  const styles = HERO_ART.genders[gender].styles;
  const raw = styles[hair] || styles.short;
  const set = {};
  for (const [f, v] of Object.entries(raw)) if (typeof v !== "string") set[f] = v.map(unRle);
  for (const [f, v] of Object.entries(raw)) if (typeof v === "string") set[f] = set[v.slice(1)];
  heroArtSets.set(key, set);
  return set;
}
const SWITCH_BOX_X = 46; // ver.세밀 "switch" 그림에서 스위치 상자가 시작하는 칸

// 아우터가 덮는 칸 찾기 (ver.세밀): 몸통 옷은 가운데 열린 줄(안의 상의)만 빼고, 긴소매면 어깨에서 손목까지 팔도
function outerMap(look, rows, frame, gender, hair) {
  const outer = look.outer && OUTERS.find((o) => o.id === look.outer);
  if (!outer || frame === "sleep" || frame === "lie") return null;
  const partAt = (x, y) => { const p = HERO_ART.palette[(rows[y] || "")[x]]; return p ? p[1] : null; };
  const set = new Set();
  set.color = outer.color;
  const back = frame === "back" || frame === "chairBack";
  const open = outer.kind === "jacket" ? 0.12 : outer.kind === "cardigan" ? 0.18 : 0.22; // 열린 앞섶 너비 (비율)
  // 몸통: 줄마다 상의 칸의 가운데를 열어 둠 (뒷모습은 모두 덮음)
  const tops = [];
  rows.forEach((row, y) => {
    let x0 = -1, x1 = -1;
    for (let x = 0; x < row.length; x++) if (partAt(x, y) === "top") { if (x0 < 0) x0 = x; x1 = x; tops.push([x, y]); }
    if (x0 < 0) return;
    const mid = (x0 + x1) / 2 + (x1 - x0) * 0.12, half = Math.max(1, (x1 - x0) * open / 2); // 3/4 앞모습이라 가운데를 조금 오른쪽으로
    for (let x = x0; x <= x1; x++) if (partAt(x, y) === "top" && (back || Math.abs(x - mid) > half)) set.add(x + "," + y);
  });
  if (outer.kind === "vest") return set;
  // 긴소매: 상의에 닿아 있는 피부(팔) 덩어리를 상의에서부터 따라가며 칠함. 끝 3칸(손)은 남김
  const head = heroArtHead(gender, hair, frame);
  const chin = head ? head[1] + 25 : 0;
  const isArm = (x, y) => y > chin && partAt(x, y) === "skin";
  const dist = new Map(), q = [];
  for (const [x, y] of tops) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const k = (x + dx) + "," + (y + dy);
    if (isArm(x + dx, y + dy) && !dist.has(k)) { dist.set(k, 1); q.push([x + dx, y + dy]); }
  }
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i], d = dist.get(x + "," + y);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = (x + dx) + "," + (y + dy);
      if (isArm(x + dx, y + dy) && !dist.has(k)) { dist.set(k, d + 1); q.push([x + dx, y + dy]); }
    }
  }
  const far = Math.max(0, ...dist.values());
  for (const [k, d] of dist) if (d <= far - 3) set.add(k);
  return set;
}

// GPT 옷 그림(outfit-art.js): 글자를 캐릭터 그림 palette에 합쳐 둠
if (typeof OUTFIT_ART !== "undefined") Object.assign(HERO_ART.palette, OUTFIT_ART.palette);

// 입은 아우터에 GPT 옷 그림이 있으면, 그 동작 그림의 턱 아래 몸통을 옷 층으로 바꾼 줄들을 돌려줌
function outfitRows(rows, look, gender, hair, frame) {
  const outer = look.outer && OUTERS.find((o) => o.id === look.outer);
  const art = outer && outer.art && typeof OUTFIT_ART !== "undefined" && OUTFIT_ART.outfits[outer.art];
  const lay = art && art[gender] && art[gender][frame];
  const head = lay && heroArtHead(gender, hair, frame);
  if (!head) return null;
  const W = Math.max(...rows.map((r) => r.length));
  const out = rows.map((r) => [...r]);
  lay.rows.forEach((line, j) => [...line].forEach((ch, i) => {
    if (ch === ".") return;
    const x = head[0] + lay.x + i, y = head[1] + lay.y + j;
    if (y < 0 || x < 0 || x >= W) return;
    while (out.length <= y) out.push([]);
    const row = out[y];
    while (row.length < W) row.push(".");
    if (ch === "_") { const p = HERO_ART.palette[row[x]]; if (!p || p[1] !== "hair") row[x] = "."; } // 옷이 덮지 않는 몸통 칸은 지움 (뒤 머리카락은 남김)
    else row[x] = ch;
  }));
  out.base = OUTFIT_ART.base[outer.art];
  out.outer = outer;
  return out.map((r) => r.join(""));
}

function heroArtCanvas(name, lookIn, flip) {
  const look = normLook(lookIn);
  const gender = look.gender === "female" ? "female" : "male";
  const hair = look.hair;
  const set = heroArtSet(gender, hair);
  const frame = set[name] ? name : "idle";
  const colors = heroColors(look);
  const key = [gender, hair, frame, colors.H, colors.S, colors.C, colors.P, look.eyes, look.mouth, look.bottom, look.acc, look.face, look.neck, look.outer, look.head, flip].join("|");
  if (heroArtCache.has(key)) return heroArtCache.get(key);
  if (heroArtCache.size > 200) heroArtCache.clear();
  const dressed = outfitRows(set[frame], look, gender, hair, frame); // GPT 옷 그림을 입었으면 몸통을 바꾼 줄
  const outfit = dressed && look.outer && OUTERS.find((o) => o.id === look.outer);
  const rows = dressed || set[frame];
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length;
  const pad = frame === "lie" ? 0 : accessoryTopPad(look, gender, frame); // 높은 모자·토끼 귀가 그림 위로 잘리지 않게 위쪽 여백 (발 기준으로 그려서 위치는 그대로)
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h + pad;
  const g = c.getContext("2d");
  const target = { hair: colors.H, skin: colors.S, leg: colors.S, top: colors.C, bottom: colors.P };
  const px = (x, y, color) => {
    g.fillStyle = color;
    g.fillRect(flip ? w - 1 - x : x, y + pad, 1, 1);
  };
  const suit = suitArt(look, gender, frame);
  const outerAt = outfit || suit ? null : outerMap(look, rows, frame, gender, hair); // (GPT 옷 그림이 없을 때) 아우터로 덮이는 칸
  const base = outfit ? Object.assign({}, HERO_ART.genders[gender].base, OUTFIT_ART.base[outfit.art]) : HERO_ART.genders[gender].base;
  if (outfit) target.outer = outfit.color;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const p = HERO_ART.palette[ch];
    if (!p) return;
    const [orig, part] = p;
    // 손 뻗는 그림(불 켜고 끄기·축음기)은 손에 든 스위치 상자를 빼고 그림 (손끝보다 바깥 칸)
    if (frame === "switch" && x >= SWITCH_BOX_X && part !== "skin") return;
    if (outerAt && outerAt.has(x + "," + y)) { px(x, y, recolor(orig, base[part] || orig, outerAt.color)); return; }
    if (suit && part === "top") { px(x, y, recolor(orig, base.top || orig, SUIT_UNDER)); return; } // 산타 옷 밖으로 보이는 상의는 옷 색으로
    px(x, y, target[part] ? recolor(orig, base[part] || orig, target[part]) : orig);
  }));
  if (!(frame === "lie" && findBy(BOTTOMS, look.bottom).type === "skirt")) drawBottomArt(look, rows, w, h, px, colors, HERO_ART.genders[gender].base); // 누우면 치마는 이불 속
  if (suit) drawLayerArt(suit, heroArtHead(gender, hair, frame), px); // 산타 옷 (하의 위로 밑단이 덮임)
  drawFaceArt(look, rows, frame, gender, px, colors);
  drawAccessoryArt(look, rows, frame, w, h, px, (x, y) => g.clearRect(flip ? w - 1 - x : x, y + pad, 1, 1), gender);
  // 안경·선글라스: 눈 자리에 테와 렌즈 (눈 감은 그림은 뜬 그림의 눈 자리를 씀)
  const kind = EYEWEAR[look.eyes];
  if (kind) {
    const boxes = heroArtEyes(gender, hair, frame);
    for (const b of boxes) {
      for (let y = b.y1 - 1; y <= b.y2 + 1; y++) {
        for (let x = b.x1 - 1; x <= b.x2 + 1; x++) {
          const edge = y === b.y1 - 1 || y === b.y2 + 1 || x === b.x1 - 1 || x === b.x2 + 1;
          px(x, y, edge ? kind.frame : kind.lens);
        }
      }
      px(b.x1, b.y1, kind.glint);
    }
    for (let i = 0; i + 1 < boxes.length; i++) {
      for (let x = boxes[i].x2 + 2; x < boxes[i + 1].x1 - 1; x++) px(x, boxes[i].y1, kind.frame); // 코다리
    }
  }
  const hd = heroArtHead(gender, hair, frame);
  const out = look.head === "big" && frame !== "lie" ? bigHead(c, hd && [hd[0], hd[1] + pad]) : c;
  heroArtCache.set(key, out);
  return out;
}

// ver.하찮 캐릭터 그림을 캔버스로 (화면 픽셀 단위). 대두면 머리 줄만 4/3배로 키워서
// 도트 한 칸이 화면 픽셀 3개 → 4개가 되게 함 (칸 크기가 고르게 유지됨)
function simpleHeroCanvas(name, lookIn) {
  const look = normLook(lookIn || save.look);
  const rows = heroRows(name, look);
  const w = rows[0].length, h = rows.length;
  const extra = rows.length - (CHARACTER[name] || CHARACTER.idle).length; // 머리 위로 더 올라간 줄
  const base = document.createElement("canvas");
  base.width = w * RES;
  base.height = h * RES;
  const prev = ctx;
  ctx = base.getContext("2d");
  ctx.setTransform(RES, 0, 0, RES, 0, 0);
  drawSprite(rows, 0, 0, heroColors(look), false, true);
  if (name !== "back" && name !== "chairBack") drawEyewear(look, 0, extra);
  ctx = prev;
  if (look.head !== "big") return { c: base, headRows: 0 };
  const headN = Math.min(h, extra + 7); // 머리: 기본 그림의 위 7줄 (+머리 위로 올라간 줄)
  const out = document.createElement("canvas");
  out.width = w * (RES + 1);
  out.height = h * RES + headN;
  const g = out.getContext("2d");
  g.imageSmoothingEnabled = false;
  const side = Math.round(w / 2); // 몸은 가운데 그대로
  g.drawImage(base, 0, headN * RES, w * RES, (h - headN) * RES, side, headN * (RES + 1), w * RES, (h - headN) * RES);
  g.drawImage(base, 0, 0, w * RES, headN * RES, 0, 0, w * (RES + 1), headN * (RES + 1));
  return { c: out, headRows: headN };
}

// 동작 이름(idle, blink, walk1, walk2, sleep)에 맞는 그림을 그립니다.
// centerX: 가운데 위치, bottomY: 발(맨 아래) 위치
function drawHeroFrame(name, centerX, bottomY, flip, look) {
  if (useHeroArt()) {
    const c = heroArtCanvas(name, look || save.look, flip);
    ctx.drawImage(c, centerX - c.width / 6, bottomY - c.height / 3, c.width / 3, c.height / 3);
    return;
  }
  const img = readyImage(CHARACTER_SHEET && CHARACTER_SHEET.image);
  if (img) {
    const fw = CHARACTER_SHEET.frameWidth, fh = CHARACTER_SHEET.frameHeight;
    const index = CHARACTER_SHEET.frames[name] ?? 0;
    const x = centerX - Math.floor(fw / 2), y = bottomY - fh;
    ctx.save();
    if (flip) {
      ctx.translate(x * 2 + fw, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(img, index * fw, 0, fw, fh, x, y, fw, fh);
    ctx.restore();
    return;
  }
  if (normLook(look || save.look).head === "big") {
    const { c } = simpleHeroCanvas(name, look);
    const cw = c.width / RES, ch = c.height / RES;
    ctx.save();
    ctx.translate(centerX, bottomY - ch);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(c, -cw / 2, 0, cw, ch);
    ctx.restore();
    return;
  }
  const rows = heroRows(name, look);
  const left = centerX - Math.floor(rows[0].length / 2), top = bottomY - rows.length;
  drawSprite(rows, left, top, heroColors(look), flip);
  const extra = rows.length - (CHARACTER[name] || CHARACTER.idle).length; // 머리 위로 더 올라간 줄
  if (name !== "back" && name !== "chairBack") drawEyewear(normLook(look || save.look), left, top + extra);
}

// 걷는 그림 순서: ver.세밀은 4장을 이어서, ver.하찮은 두 발 그림 사이에 가만히 그림
function walkFrame(t) {
  if (useHeroArt()) return "walk" + (1 + (Math.floor(t * 12) % 8)); // ver.세밀: 8장을 이어서
  const cycle = ["walk1", "idle", "walk2", "idle"];
  return cycle[Math.floor(t * 8) % cycle.length];
}

function drawHero() {
  if (hero.mode === "sleep") return; // 잘 때는 잠자리 위에 따로 그림

  let frame = "idle";
  // ver.세밀: 의자(높이가 있는 자리)에 앉으면 다리를 내리고 앉은 그림. 발이 바닥에 닿게 그림
  const onChair = hero.seat && hero.seat.seat && hero.seat.seat.z >= 3 && (hero.mode === "sitChair" || hero.mode === "work");
  if (onChair) {
    frame = seatAway(hero.seat) ? "chairBack" : hero.mode === "work" ? "chairType" : "chairSit";
  } else if (hero.mode === "walk" || hero.mode === "toBed" || hero.mode === "toWork" || hero.mode === "toUse") {
    frame = walkFrame(hero.walkT);
  } else if (hero.waveT > 0) {
    frame = Math.floor(hero.waveT * 6) % 2 ? "wave1" : "wave2";
  } else if (hero.mode === "work") {
    // 의자가 있으면 의자에 앉아 타자, 없으면 바닥에서 노트북
    // (ver.세밀의 타자 그림은 무릎에 노트북을 들고 있어서, 책상 앞 의자에서는 앉은 그림을 씀)
    frame = hero.seat ? (useHeroArt() ? "sitChair" : "type") : "work";
  } else if (hero.mode === "read" && !hero.seat) {
    frame = "readStand"; // 책장 앞에서는 서서 책 읽기 (방석 위에서는 앉아서)
  } else if (hero.mode === "read" || hero.mode === "snack") {
    frame = hero.mode; // ver.세밀: 앉아서 책·간식 (ver.하찮은 가만히 그림)
  } else if (hero.mode === "sitChair") {
    frame = "sitChair";
  } else if (hero.mode === "look" || hero.mode === "fridge" || hero.mode === "dress") {
    frame = "back"; // 창밖·망원경·지구본·냉장고 안·거울을 바라보는 뒷모습
  } else if (hero.mode === "wash" || hero.mode === "hang" || hero.mode === "fold") {
    frame = Math.floor(time * 1.5) % 2 ? "switch" : "back"; // 손을 뻗었다 돌아보며 빨래 넣기·널기·걷기
  } else if (hero.mode === "piano") {
    frame = useHeroArt() ? "chairBack" : "back"; // 피아노 의자에 앉아 건반 치기 (뒷모습)
  } else if (hero.mode === "music") {
    frame = "switch"; // 축음기 바늘 올리기
  } else if (hero.mode === "warm") {
    frame = useHeroArt() ? "sitFloor" : "back"; // 벽난로·난로 앞에 무릎 안고 앉기 (ver.하찮은 불 바라보기)
  } else if (hero.mode === "yawn") {
    frame = "blink"; // 눈 감고 하품
  } else if (hero.mode === "stretch") {
    // 기지개: 팔 반쯤 → 쭉 뻗고 하품 → 다시 반쯤
    const t = 1 - hero.actT / USE_TIME.stretch[0];
    frame = t > 0.2 && t < 0.8 ? "stretch2" : "stretch1";
  } else if (hero.mode === "lamp") {
    frame = "switch"; // 손을 뻗어 스위치 누르기
  } else if (hero.mode === "water") {
    frame = "waterStand"; // 서서 물뿌리개로 물 주기
  } else if (hero.blinkT < 0) {
    frame = "blink";
  } else if (Math.floor(time / 0.9) % 2) {
    frame = "breathe"; // 가만히 있을 때 숨쉬기 (ver.하찮은 가만히 그림)
  }

  const piano = hero.mode === "piano" && useHeroArt();
  // ver.하찮은 다리가 짧아서 엉덩이를 앉는 면에 맞추고 발은 살짝 떠 있게 (그림 맨 아래 3줄이 다리)
  const p = onChair && !useHeroArt() ? (() => { const q = heroScreen(); return { x: q.x, y: q.y + 3 }; })()
    : onChair ? (() => { const q = project(hero.x, hero.y, hero.seat.z); return { x: Math.round(q.x), y: Math.round(q.y) }; })()
    : piano ? (() => { const q = project(hero.x, hero.y, PIANO_SEAT); return { x: Math.round(q.x), y: Math.round(q.y) }; })()
    : heroScreen();
  const flip = hero.dir < 0;
  const rock = hero.seat && rockAngle(hero.seat);
  if (rock) { ctx.save(); rockAround(hero.seat, rock); }
  const jump = hero.jumpT > 0 ? Math.round(Math.sin((1 - hero.jumpT / 0.35) * Math.PI) * 4) : 0;
  ctx.fillStyle = "rgba(0, 0, 0, 0.15)";
  ctx.fillRect(p.x - 4, p.y - 1, 8, 2); // 그림자
  if (onChair && seatAway(hero.seat)) {
    // 뒷모습: 다리는 의자 너머로 가려져 안 보이므로, 앉는 면보다 아래는 그리지 않음
    const seatY = project(hero.x, hero.y, hero.seat.z + hero.seat.seat.z).y;
    ctx.save();
    ctx.beginPath();
    ctx.rect(p.x - 40, seatY - 80, 80, 80);
    ctx.clip();
    drawHeroFrame(frame, p.x, p.y - jump, flip);
    ctx.restore();
    drawSeatBack(hero.seat); // 등받이가 등을 가림
  } else if (piano) {
    // 피아노 의자에 앉은 뒷모습: 의자 아래로 내려간 다리는 그리지 않음
    ctx.save();
    ctx.beginPath();
    ctx.rect(p.x - 40, p.y - 80, 80, 80 + 1);
    ctx.clip();
    drawHeroFrame(frame, p.x, p.y + 1, flip);
    ctx.restore();
    // 뒤쪽 그림(3·4번째 방향)이면 건반이 벽 쪽이라 캐릭터는 피아노 너머: 피아노를 다시 그려 몸을 가림
    const pianoItem = hero.use && hero.use.item;
    if (pianoItem && backView(pianoItem)) redrawImageParts(pianoItem, [[0, 0, 1, 1]]);
  } else {
    drawHeroFrame(frame, p.x, p.y - jump, flip);
    if (onChair) drawSeatFront(hero.seat); // 팔걸이·방석 앞쪽이 몸을 살짝 가림
    // ver.하찮 피아노: 뒤쪽 그림이면 캐릭터가 피아노 너머라 피아노가 몸을 가림
    if (hero.mode === "piano" && hero.use && hero.use.item && backView(hero.use.item)) redrawImageParts(hero.use.item, [[0, 0, 1, 1]]);
  }
  if (rock) ctx.restore();
  if (!useHeroArt() && hero.mode === "read" && !CHARACTER[frame]) drawActivityIcon(p); // 앉아서 읽을 때는 손에 든 책으로
}

// 흔들의자: 앉아 있는 동안 앞뒤로 살짝 흔들림 (각도, 라디안)
function rockAngle(item) {
  return item.rock && hero.seat === item && hero.mode === "sitChair" ? Math.sin(time * 2.2) * 0.06 : 0;
}
// 의자 그림 아래 가운데를 축으로 돌림 (의자와 앉은 캐릭터에 같이 씀)
function rockAround(item, angle) {
  const img = itemImage(item);
  const r = img ? imageRect(item, img) : { x: project(item.x, item.y, 0).x, y: project(item.x, item.y, 0).y, w: 0, h: 0 };
  const px = r.x + r.w / 2, py = r.y + r.h;
  ctx.translate(px, py);
  ctx.rotate(angle);
  ctx.translate(-px, -py);
}

// 의자 등받이(앉는 면보다 높고, 앉는 사람보다 화면 앞쪽에 있는 상자)만 다시 그림
// 그림 가구의 일부(그림 안 칸들, 0~1 비율 [x0, y0, x1, y1])만 잘라 다시 그림. 돌려서 뒤집히면 칸도 뒤집음
function redrawImageParts(item, rects) {
  const img = itemImage(item);
  if (!rects || !img) return;
  const r = imageRect(item, img);
  const mirror = swapped(item);
  ctx.save();
  ctx.beginPath();
  for (const [fx0, fy0, fx1, fy1] of rects) {
    const x0 = r.x + r.w * (mirror ? 1 - fx1 : fx0), x1 = r.x + r.w * (mirror ? 1 - fx0 : fx1);
    ctx.rect(x0, r.y + r.h * fy0, x1 - x0, r.h * (fy1 - fy0));
  }
  ctx.clip();
  drawMirrored(item, img, r);
  ctx.restore();
}

// 앞을 보고 앉은 캐릭터 위로 가까운 팔걸이·방석 앞쪽을 다시 그려, 의자 "안에" 앉은 것처럼 (data.js frontClip)
function drawSeatFront(item) {
  if (!item.parts) redrawImageParts(item, backView(item) ? item.frontClipBack : item.frontClip); // 뒤쪽 그림은 그 그림 기준 칸
}

function drawSeatBack(item) {
  if (!item.parts) {
    // 그림 의자: data.js의 backClip(등받이 칸)만 캐릭터 위에 다시 그림
    const clip = backView(item) ? item.backClipBack : item.backClip;
    if (clip) redrawImageParts(item, [clip]);
    return;
  }
  const v = seatDir(item);
  const f = footprint(item);
  const cx = f.w / 2 + (f.x - item.x), cy = f.d / 2 + (f.y - item.y);
  const seatTop = item.seat.z;
  const back = partsOf(item).filter(([x, y, z, w, d, h]) =>
    z + h > seatTop + 0.5 && (x + w / 2 - cx) * v[0] + (y + d / 2 - cy) * v[1] < -1);
  if (artStyle === "detail") for (const [x, y, z, w, d, h] of back) if (w >= 0.05 && d >= 0.05) outlineBox(item.x + x, item.y + y, item.z + z, w, d, h);
  for (const [x, y, z, w, d, h, color] of back) box(item.x + x, item.y + y, item.z + z, w, d, h, color);
}

// ver.하찮: 책 읽기·간식 먹기 중이면 머리 위에 작은 그림
function drawActivityIcon(p) {
  const y = p.y - heroSize().h - 6;
  if (hero.mode === "read") {
    ctx.fillStyle = colorOf("book2"); ctx.fillRect(p.x - 3, y, 3, 4);
    ctx.fillStyle = colorOf("book1"); ctx.fillRect(p.x, y, 3, 4);
    ctx.fillStyle = "#fbf8f1"; ctx.fillRect(p.x - 2, y + 1, 1, 2); ctx.fillRect(p.x + 1, y + 1, 1, 2);
  } else {
    ctx.fillStyle = "#c98a4b"; ctx.fillRect(p.x - 2, y, 4, 4);
    ctx.fillStyle = "#6e4a2d"; ctx.fillRect(p.x - 1, y + 1, 1, 1); ctx.fillRect(p.x + 1, y + 2, 1, 1);
  }
}

function drawSleeper() {
  if (hero.mode !== "sleep") return;
  const p = project(...pillowPos());
  const b = bedItem();
  if (useHeroArt() ? drawLying(b, p) : drawLyingSimple(b, p)) { coverSleeper(b); return; }
  if (!b.parts) { drawHeadTowardViewer(b, p); coverSleeper(b); return; }
  // 머리만 그린 뒤, 베개보다 앞(화면 아래)에 있는 잠자리 부분을 다시 그려 머리가 베개에 묻히게 함
  drawHeroFrame("sleep", Math.round(p.x), Math.round(p.y), false);
  drawBedFront(b);
}

// 캐노피 지붕·앞 기둥처럼 누운 몸보다 앞에 있는 부분을 다시 그림 (data.js sleepCover, 뒤쪽 그림은 sleepCoverBack)
function coverSleeper(b) {
  if (b.parts) return;
  redrawImageParts(b, backView(b) ? b.sleepCoverBack : b.sleepCover);
}

// 누울 방향: 베개에서 가구 가운데 쪽. x로 누우면 오른쪽 아래, y로 누우면 왼쪽 아래(그림을 뒤집음)
// 베개가 앞쪽(화면 아래)이면 누운 그림이 없어서 null
function lyingFlip(b) {
  const [px, py] = sleepPoint(b, "pillow");
  const { W, D } = baseSpan(b);
  const [w, d] = swapped(b) ? [D, W] : [W, D];
  const alongX = Math.abs(px - w / 2) > Math.abs(py - d / 2);
  const toward = alongX ? w / 2 - px : d / 2 - py;
  return toward > 0 ? !alongX : null;
}

// ver.하찮: 눈 감고 선 그림을 침대 기울기에 맞게 돌려서 이불 위에 눕힘
function drawLyingSimple(b, p) {
  const flip = lyingFlip(b);
  if (flip === null || readyImage(CHARACTER_SHEET && CHARACTER_SHEET.image)) return false;
  const look = Object.assign({}, normLook(save.look));
  if (HAT_IDS.includes(look.acc)) look.acc = null; // 잘 때는 모자를 벗음
  look.neck = null; // 목도리도 풂
  const { c, headRows } = simpleHeroCanvas("blink", look);
  const w = c.width / RES, h = c.height / RES;
  const extra = heroRows("blink", look).length - CHARACTER.blink.length;
  // 머리 가운데 (머리 위로 더 올라간 줄 포함, 대두면 머리 줄이 4/3배)
  const headY = headRows ? (extra + 3.5) * (RES + 1) / RES : extra + 3.5;
  ctx.save();
  ctx.translate(p.x, p.y - 2);
  if (flip) ctx.scale(-1, 1);
  ctx.rotate(-Math.atan2(1, 0.5)); // 아래를 향한 몸을 바닥 기울기(가로 2 : 세로 1) 쪽으로
  ctx.drawImage(c, -w / 2, -headY, w, h);
  ctx.restore();
  return true;
}

// ver.세밀: 베개가 뒤쪽(화면 위)이면 누운 그림을 이불 위에 눕힘
function drawLying(b, p) {
  const flip = lyingFlip(b);
  if (flip === null) return false;
  const look = normLook(save.look);
  const gender = look.gender === "female" ? "female" : "male";
  const at = (HERO_ART.genders[gender].lieAt || {})[look.hair] || (HERO_ART.genders[gender].lieAt || {}).short;
  if (!at) return false;
  const c = heroArtCanvas("lie", look, flip);
  const cx = flip ? c.width - 1 - at[0] : at[0];
  const lift = 3; // 머리 가운데가 베개 윗면보다 얼마나 위에 있는지 (칸)
  ctx.drawImage(c, Math.round(p.x - cx / 3), Math.round(p.y - lift - at[1] / 3), c.width / 3, c.height / 3);
  return true; // 이불은 덮지 않고 이불 위에 누움
}

// 베개가 앞쪽(보는 쪽)인 그림 침대: 머리 꼭대기가 보는 쪽을 향하게, 잠든 머리를 거꾸로 돌려 몸이 뻗은 방향에 맞춤
// (누워서 머리를 이쪽으로 두면 정수리가 앞, 얼굴은 거꾸로 보임. 몸은 이불 그림 속)
// ver.세밀은 GPT 전신 그림(lie-front-art.js: 머리 오른쪽 아래, 발 왼쪽 위)을 쓰고, 머리가 왼쪽이면 좌우로 뒤집음
const lieFrontCache = new Map();
function lieFrontCanvas(look, flip) {
  const art = typeof LIE_FRONT_ART !== "undefined" && LIE_FRONT_ART.heads[look.hair];
  if (!art) return null;
  const colors = heroColors(look);
  const pants = findBy(BOTTOMS, look.bottom).type === "pants";
  const key = [look.hair, colors.H, colors.S, colors.C, colors.P, pants, flip].join("|");
  if (lieFrontCache.has(key)) return lieFrontCache.get(key);
  const w = Math.max(...art.rows.map((r) => r.length)), h = art.rows.length;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const target = { hair: colors.H, skin: colors.S, leg: pants ? colors.P : colors.S, top: colors.C, bottom: colors.P }; // 긴 바지면 다리도 바지 색
  art.rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const pc = LIE_FRONT_ART.palette[ch];
    if (!pc) return;
    const [orig, part] = pc;
    g.fillStyle = target[part] ? recolor(orig, LIE_FRONT_ART.base[part], target[part]) : orig;
    g.fillRect(flip ? w - 1 - x : x, y, 1, 1);
  }));
  const out = { c, at: [flip ? w - art.at[0] : art.at[0], art.at[1]] };
  lieFrontCache.set(key, out);
  return out;
}

// 뒤쪽 그림의 앞 머리판(data.js backFront)만 잘라 다시 그림. 돌려서 뒤집혔으면 다각형도 뒤집음
function redrawBackFront(b) {
  const img = itemImage(b);
  if (!b.backFront || !backView(b) || !img) return;
  const r = imageRect(b, img);
  const mirror = swapped(b);
  ctx.save();
  ctx.beginPath();
  b.backFront.forEach(([fx, fy], i) => {
    const x = r.x + r.w * (mirror ? 1 - fx : fx), y = r.y + r.h * fy;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  });
  ctx.closePath();
  ctx.clip();
  drawMirrored(b, img, r);
  ctx.restore();
}

function drawHeadTowardViewer(b, p) {
  const f = footprint(b);
  const [px, py, pz] = pillowPos();
  const c0 = project(f.x + f.w / 2, f.y + f.d / 2, pz), c1 = project(px, py, pz);
  if (useHeroArt()) {
    const art = lieFrontCanvas(normLook(save.look), c1.x < c0.x);
    if (art) {
      // 베개 자리에서 침대 안쪽(몸 쪽)으로 조금 들여 머리판 위로 머리가 보이게
      const len = Math.hypot(c0.x - c1.x, c0.y - c1.y) || 1, IN = 1;
      const hx = p.x + (c0.x - c1.x) / len * IN, hy = p.y - 4.5 + (c0.y - c1.y) / len * IN;
      ctx.drawImage(art.c, Math.round(hx - art.at[0] / 3), Math.round(hy - art.at[1] / 3), art.c.width / 3, art.c.height / 3);
      redrawBackFront(b);
      return;
    }
  }
  // ver.하찮: 눈 감고 선 그림을 통째로 돌려, 머리는 베개(앞쪽)에 두고 몸은 침대 안쪽으로 눕힘 (뒤쪽 베개일 때와 같은 방식)
  if (!useHeroArt() && !readyImage(CHARACTER_SHEET && CHARACTER_SHEET.image)) {
    const look = Object.assign({}, normLook(save.look));
    if (HAT_IDS.includes(look.acc)) look.acc = null; // 잘 때는 모자를 벗음
    look.neck = null; // 목도리도 풂
    const { c, headRows } = simpleHeroCanvas("blink", look);
    const w = c.width / RES, h = c.height / RES;
    const extra = heroRows("blink", look).length - CHARACTER.blink.length;
    const headY = headRows ? (extra + 3.5) * (RES + 1) / RES : extra + 3.5;
    ctx.save();
    ctx.translate(p.x, p.y - 2);
    ctx.rotate(Math.atan2(c0.y - c1.y, c0.x - c1.x) - Math.PI / 2); // 그림의 아래(발)를 침대 안쪽으로
    ctx.drawImage(c, -w / 2, -headY, w, h);
    ctx.restore();
    return;
  }
  const crown = Math.atan2(c1.y - c0.y, c1.x - c0.x); // 화면에서 정수리가 향할 방향
  const angle = crown + Math.PI / 2; // 똑바로 선 머리(정수리 위쪽)를 그 방향으로
  let h;
  if (useHeroArt()) h = heroArtCanvas("sleep", save.look, false).height / 3;
  else if (normLook(save.look).head === "big") h = simpleHeroCanvas("sleep", save.look).c.height / RES;
  else h = heroRows("sleep", save.look).length;
  ctx.save();
  ctx.translate(p.x, p.y - 2);
  ctx.rotate(angle);
  drawHeroFrame("sleep", 0, h / 2, false);
  ctx.restore();
}

// 베개보다 확실히 앞에 있는 잠자리 상자들
function drawBedFront(b) {
  if (!b.parts) return; // 그림 가구는 상자로 다시 그릴 수 없음
  const [px, py] = turnedPoint(b, b.sleep.pillow);
  const [, , pz] = b.sleep.pillow;
  // 얼굴을 다 가리지 않게, 베개 높이 근처까지 오는 낮은 부분만 (머리판처럼 높은 판, 판에 붙인 얇은 무늬는 빼기)
  const front = partsOf(b).filter(([x, y, z, w, d, h]) => (x >= px + 1.5 || y >= py + 1.5) && z + h <= pz + 2 && w >= 0.05 && d >= 0.05);
  if (artStyle === "detail") for (const [x, y, z, w, d, h] of front) outlineBox(b.x + x, b.y + y, b.z + z, w, d, h);
  for (const [x, y, z, w, d, h, color] of front) box(b.x + x, b.y + y, b.z + z, w, d, h, color);
}

// 상자 하나의 외곽선 (ver.세밀)
function outlineBox(x, y, z, w, d, h) {
  const u = 1 / RES;
  const pts = [[x, y, z + h], [x + w, y, z + h], [x + w, y, z], [x + w, y + d, z], [x, y + d, z], [x, y + d, z + h]].map((q) => project(...q));
  for (const [ox, oy] of [[u, 0], [-u, 0], [0, u], [0, -u]]) fillPoly(ctx, pts.map((q) => ({ x: q.x + ox, y: q.y + oy })), OUTLINE);
}
