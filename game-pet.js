// =============================================================
// game-pet.js — 반려동물: 움직임, 반려동물 가구, 반려동물끼리 인사, ver.세밀 반려동물 그림
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
// =============================================================

// ---- 반려동물 ----------------------------------------------------
// 가진 반려동물 중 여러 마리가 함께 지낼 수 있음 (save.petsWith: 함께하는 반려동물 id 목록)
// 마리마다 상태(위치, 하는 일)를 따로 두고, 아래 함수들은 지금 다루는 한 마리(pet)를 기준으로 동작합니다.
// 업데이트·그리기·클릭은 eachPet()으로 한 마리씩 pet을 바꿔 가며 부릅니다.
const newPetState = (id) => ({ id, x: 20, y: 50, z: 0, dir: 1, mode: "idle", timer: 1, target: null, walkT: 0, heartT: 0, jumpT: 0, on: null, act: null, hop: null, lastWalkT: 0, movingNow: false });
let petStates = []; // 지금 방에 있는 반려동물들
let pet = newPetState(null); // 지금 다루는 한 마리
const PET_HOP = 0.45; // 가구 위로 뛰어오르거나 내려오는 시간 (초)
const PET_SPEED = 10;

// 함께하는 반려동물 id 목록 (예전 저장은 save.pet 한 마리)
function petsWith(s = save) {
  // 예전 저장: petsWith가 없거나(기본값 빈 목록) 비어 있는데 save.pet이 있으면 그 한 마리
  if (!Array.isArray(s.petsWith) || (!s.petsWith.length && s.pet)) s.petsWith = s.pet ? [s.pet] : [];
  return s.petsWith.filter((id) => PETS.some((p) => p.id === id));
}

// 함께하는 목록에 맞춰 상태를 맞춤 (새로 온 아이는 빈자리에, 빠진 아이는 지움)
function syncPets(replace = false) {
  const ids = petsWith();
  const keep = replace ? [] : petStates.filter((p) => ids.includes(p.id));
  petStates = ids.map((id) => keep.find((p) => p.id === id) || newPetState(id));
  eachPet(() => { if (replace || !keep.includes(pet)) placePet(); });
}

// 반려동물마다 fn을 부름 (그동안 pet이 그 아이를 가리킴). fn이 true를 돌려주면 멈춤
function eachPet(fn, list = petStates) {
  const prev = pet;
  let stop = false;
  for (const p of list) {
    pet = p;
    if (fn(p)) { stop = true; break; }
  }
  if (!stop) pet = prev;
  return stop;
}

function petDef() {
  return PETS.find((p) => p.id === pet.id) || null;
}

function petVisible() {
  return !!petDef() && ownsRoom();
}

// 다른 반려동물이 쓰고 있는 가구인지 (한 가구에 한 마리씩)
function petBusyWith(item) {
  return petStates.some((o) => o !== pet && (o.on === item || (o.act && o.act.item === item)));
}

function placePet() {
  for (let i = 0; i < 200; i++) {
    const x = 6 + Math.random() * (RW() - 12);
    const y = 6 + Math.random() * (RD() - 12);
    const near = petStates.some((o) => o !== pet && o.id && Math.hypot(x - o.x, y - o.y) < 5);
    if (isFree(x, y) && Math.hypot(x - hero.x, y - hero.y) > 6 && (!near || i > 150)) { pet.x = x; pet.y = y; break; }
  }
  pet.mode = "idle";
  pet.timer = 1;
  pet.z = 0; pet.on = null; pet.act = null; pet.hop = null; pet.meet = null;
}

// 반려동물이 갈 곳: 절반쯤은 캐릭터 근처, 나머지는 아무 데나
function petTarget() {
  for (let i = 0; i < 20; i++) {
    let x, y;
    if (Math.random() < 0.5) {
      const a = Math.random() * Math.PI * 2;
      x = hero.x + Math.cos(a) * 6;
      y = hero.y + Math.sin(a) * 6;
    } else {
      x = 4 + Math.random() * (RW() - 8);
      y = 4 + Math.random() * (RD() - 8);
    }
    if (pathIsFree(pet.x, pet.y, x, y)) return { x, y };
  }
  return null;
}

// ---- 반려동물 가구 ----
// 쓸 수 있는 반려동물 가구 (캣타워는 고양이만)
function petFurniture(use) {
  const kind = petDef() && petDef().kind;
  return items.filter((i) => i.petUse === use && i.z === 0 && (!i.petKind || i.petKind === kind) && !petBusyWith(i));
}
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

// 가구 옆 빈자리 (반려동물이 서는 곳). 지금 위치에서 가까운 쪽
function petSpot(item, gap = 2.6) {
  const f = footprint(item);
  const spots = [
    { x: f.x + f.w / 2, y: f.y + f.d + gap }, { x: f.x + f.w + gap, y: f.y + f.d / 2 },
    { x: f.x + f.w / 2, y: f.y - gap }, { x: f.x - gap, y: f.y + f.d / 2 },
  ].filter((p) => isFree(p.x, p.y));
  spots.sort((a, b) => Math.hypot(a.x - pet.x, a.y - pet.y) - Math.hypot(b.x - pet.x, b.y - pet.y));
  return spots[0] || null;
}

// 할 일 고르기: 잠은 침대·캣타워 위에서, 가끔 공놀이·밥 먹기·캣타워에 올라가 앉기
function pickPetAct(h) {
  const sleepy = isSleepTime(h) || Math.random() < 0.2;
  const beds = [...petFurniture("bed"), ...petFurniture("tower")];
  if (sleepy) return beds.length ? { item: pickOne(beds), act: "sleep" } : { act: "sleep" };
  const r = Math.random();
  const ball = petFurniture("ball"), bowl = petFurniture("bowl"), tower = petFurniture("tower");
  if (r < 0.25 && ball.length && !editing) return { item: pickOne(ball), act: "play" }; // 꾸미는 중에는 공을 굴리지 않음
  if (r < 0.4 && bowl.length) return { item: pickOne(bowl), act: "eat" };
  if (r < 0.55 && tower.length) return { item: pickOne(tower), act: "perch" };
  return null;
}

function startPetAct(plan) {
  if (!plan.item) { pet.mode = "sleep"; pet.timer = 8 + Math.random() * 12; return; } // 침대가 없으면 바닥에서 낮잠
  const spot = petSpot(plan.item);
  if (!spot) { pet.timer = 2; return; }
  pet.act = plan;
  pet.target = spot;
  pet.mode = "toAct";
}

// 가구 위(가운데)로 뛰어오르기 / 옆 빈자리로 내려오기
function petHop(x, y, z, then) {
  pet.hop = { x0: pet.x, y0: pet.y, z0: pet.z, x1: x, y1: y, z1: z, t: 0, then };
  pet.mode = "hop";
  if (Math.abs(x - pet.x - (y - pet.y)) > 0.01) pet.dir = Math.sign(x - pet.x - (y - pet.y));
}
function petHopDown() {
  const item = pet.on;
  const spot = (item && petSpot(item)) || { x: pet.x, y: pet.y };
  pet.on = null;
  petHop(spot.x, spot.y, 0, () => { pet.mode = "idle"; pet.timer = 1 + Math.random() * 2; });
}

// 가구에 도착했을 때
function arrivePetAct() {
  const { item, act } = pet.act;
  if (!items.includes(item)) { pet.act = null; pet.mode = "idle"; pet.timer = 1; return; }
  const f = footprint(item);
  const face = () => { const sdx = (f.x + f.w / 2 - pet.x) - (f.y + f.d / 2 - pet.y); if (Math.abs(sdx) > 0.3) pet.dir = Math.sign(sdx); };
  if (act === "sleep" || act === "perch") {
    petHop(f.x + f.w / 2, f.y + f.d / 2, item.z + item.petZ, () => {
      pet.on = item;
      pet.mode = act === "sleep" ? "sleep" : "perch";
      pet.timer = act === "sleep" ? 10 + Math.random() * 15 : 6 + Math.random() * 6;
    });
  } else if (act === "eat") {
    face();
    pet.mode = "eat";
    pet.timer = 4 + Math.random() * 2;
  } else if (act === "play") {
    face();
    pet.mode = "play";
    pet.kicks = 2 + Math.floor(Math.random() * 2); // 공을 몇 번 굴릴지
    kickBall(item);
  }
}

// 공 굴리기: 공이 6~10칸 굴러가고, 반려동물이 쫓아감
function kickBall(ball) {
  for (let i = 0; i < 20; i++) {
    const a = Math.random() * Math.PI * 2, d = 6 + Math.random() * 4;
    const x = ball.x + Math.cos(a) * d, y = ball.y + Math.sin(a) * d;
    if (!insideFloor(x + 1, y + 1, 4)) continue;
    // 공이 굴러갈 자리에 다른 가구가 없어야 함
    if (blockers.some((b) => b !== footprint(ball) && x + 2 > b.x && x < b.x + b.w && y + 2 > b.y && y < b.y + b.d)) continue;
    ball.roll = { x0: ball.x, y0: ball.y, x1: x, y1: y, t: 0 };
    pet.jumpT = 0.3;
    return true;
  }
  return false;
}

// ---- 반려동물끼리 인사 ----
// 함께 지내는 아이가 둘 이상이면 가끔 한 마리가 쉬고 있는 다른 아이에게 다가가 코를 맞대고 인사함
// 다가가는 쪽(toMeet) → 기다리는 쪽(waitMeet)이 바라봐 줌 → 둘이 번갈아 폴짝(greet) → 둘 다 하트
const PET_MEET_CHANCE = 0.2; // 쉬다가 할 일을 고를 때 인사하러 갈 확률
const PET_MEET_GAP = 6;      // 인사할 때 두 아이 사이 거리 (화면에서 옆으로 나란히)
const PET_GREET_TIME = 2.4;  // 인사하는 시간 (초)

function startPetMeet() {
  const others = petStates.filter((o) => o !== pet && o.mode === "idle" && !o.on && o.z === 0 && !o.meet);
  if (!others.length) return false;
  const o = pickOne(others);
  // 상대의 화면 왼쪽이나 오른쪽 빈자리 (지금 있는 쪽 먼저)
  const side = Math.sign((pet.x - o.x) - (pet.y - o.y)) || 1;
  for (const s of [side, -side]) {
    const x = o.x + (s * PET_MEET_GAP) / 2, y = o.y - (s * PET_MEET_GAP) / 2;
    if (!insideFloor(x, y, 2) || !isFree(x, y) || !pathIsFree(pet.x, pet.y, x, y)) continue;
    Object.assign(pet, { mode: "toMeet", meet: o, lead: true, target: { x, y } });
    Object.assign(o, { mode: "waitMeet", meet: pet, lead: false, timer: 10 }); // 너무 오래 안 오면 그만 기다림
    return true;
  }
  return false;
}

function endPetMeet(p, happy = false) {
  Object.assign(p, { meet: null, mode: "idle", timer: 2 + Math.random() * 3 });
  if (happy) { p.heartT = 1.2; countPetHeart(); }
}

// ---- 오늘 모은 인사 하트 (PET_HEART_IDS 계정만) ----
// 반려동물끼리 저절로 인사해서 뜬 하트만 셈 (한 번 인사하면 두 아이가 하나씩, 하트 2개). 눌러서 뜬 하트는 세지 않음
// 저장: save.petHearts = { day: "2026-12-06", count: 0 }, 날짜가 바뀌면 0부터
const petHeartPill = byId("pet-heart-pill");
const petHeartText = byId("pet-hearts");
function petHeartOn() {
  return typeof Cloud !== "undefined" && !!Cloud.userId && PET_HEART_IDS.includes(Cloud.userId());
}
function petHeartDay() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function todayPetHearts() {
  const h = save.petHearts;
  return h && h.day === petHeartDay() ? h.count : 0;
}
function countPetHeart() {
  if (visiting || !petHeartOn()) return; // 친구 방에서는 세지 않음
  save.petHearts = { day: petHeartDay(), count: todayPetHearts() + 1 };
  Save.save(save, { auto: true });
  updatePetHeartPill();
}
function updatePetHeartPill() {
  petHeartPill.hidden = !petHeartOn();
  petHeartText.textContent = todayPetHearts().toLocaleString();
}

// 상대를 바라봄
function petFace(o) {
  const sdx = (o.x - pet.x) - (o.y - pet.y);
  if (Math.abs(sdx) > 0.3) pet.dir = Math.sign(sdx);
}

function updatePet(dt, h) {
  if (!petVisible()) return;
  pet.heartT = Math.max(0, pet.heartT - dt);
  pet.jumpT = Math.max(0, pet.jumpT - dt);
  // 올라가 있던 가구가 치워지면 바닥으로
  if (pet.on && !items.includes(pet.on)) { pet.on = null; pet.z = 0; pet.mode = "idle"; pet.timer = 1; }
  // 굴러가는 공
  for (const it of items) {
    if (!it.roll) continue;
    it.roll.t = Math.min(1, it.roll.t + dt / 0.7);
    const e = 1 - (1 - it.roll.t) ** 2; // 점점 느려짐
    it.x = it.roll.x0 + (it.roll.x1 - it.roll.x0) * e;
    it.y = it.roll.y0 + (it.roll.y1 - it.roll.y0) * e;
    if (it.roll.t >= 1) { it.x = Math.round(it.roll.x1 * 2) / 2; it.y = Math.round(it.roll.y1 * 2) / 2; it.roll = null; refreshItems(); saveLayout({ auto: true }); }
  }
  if (pet.mode === "hop") {
    const hp = pet.hop;
    hp.t = Math.min(1, hp.t + dt / PET_HOP);
    pet.x = hp.x0 + (hp.x1 - hp.x0) * hp.t;
    pet.y = hp.y0 + (hp.y1 - hp.y0) * hp.t;
    pet.z = hp.z0 + (hp.z1 - hp.z0) * hp.t + Math.sin(hp.t * Math.PI) * 3; // 포물선
    if (hp.t >= 1) { pet.z = hp.z1; pet.hop = null; hp.then(); }
    return;
  }
  if (pet.mode === "toAct") {
    const dx = pet.target.x - pet.x, dy = pet.target.y - pet.y, dist = Math.hypot(dx, dy);
    if (dist < 0.3) { arrivePetAct(); return; }
    const step = Math.min(dist, PET_SPEED * dt);
    pet.x += (dx / dist) * step; pet.y += (dy / dist) * step;
    if (Math.abs(dx - dy) > 0.01) pet.dir = Math.sign(dx - dy);
    pet.walkT += dt;
    return;
  }
  if (pet.mode === "toMeet") {
    const o = pet.meet;
    if (!o || o.meet !== pet || o.mode !== "waitMeet" || !petStates.includes(o)) { endPetMeet(pet); return; }
    const dx = pet.target.x - pet.x, dy = pet.target.y - pet.y, dist = Math.hypot(dx, dy);
    if (dist < 0.3) {
      // 도착: 둘이 마주 보고 인사 시작
      for (const p of [pet, o]) Object.assign(p, { mode: "greet", timer: PET_GREET_TIME, greetPh: 0 });
      petFace(o);
      eachPet(() => petFace(o.meet), [o]);
      return;
    }
    const step = Math.min(dist, PET_SPEED * dt);
    pet.x += (dx / dist) * step; pet.y += (dy / dist) * step;
    if (Math.abs(dx - dy) > 0.01) pet.dir = Math.sign(dx - dy);
    pet.walkT += dt;
    return;
  }
  if (pet.mode === "waitMeet") {
    const o = pet.meet;
    pet.timer -= dt;
    if (!o || o.meet !== pet || o.mode !== "toMeet" || pet.timer <= 0) { endPetMeet(pet); return; }
    petFace(o); // 다가오는 아이를 바라봄
    return;
  }
  if (pet.mode === "greet") {
    pet.timer -= dt;
    // 번갈아 앞발 들고 폴짝 (다가간 아이와 기다린 아이가 엇갈리게)
    const ph = (Math.floor(pet.timer * 2.5) + (pet.lead ? 1 : 0)) % 2;
    if (ph && !pet.greetPh) pet.jumpT = 0.3;
    pet.greetPh = ph;
    if (pet.timer <= 0) endPetMeet(pet, true);
    return;
  }
  if (pet.mode === "perch" || pet.mode === "eat") {
    pet.timer -= dt;
    if (pet.mode === "eat" && Math.floor(pet.timer * 3) % 2 === 0 && pet.jumpT <= 0) pet.jumpT = 0.15; // 오물오물
    if (pet.timer <= 0) {
      if (pet.mode === "eat") { pet.heartT = 1.2; pet.mode = "idle"; pet.timer = 2; pet.act = null; }
      else petHopDown();
    }
    return;
  }
  if (pet.mode === "play") {
    const ball = pet.act && pet.act.item;
    if (!ball || !items.includes(ball)) { pet.mode = "idle"; pet.timer = 1; return; }
    // 공 쪽을 바라봄
    const sdx = (ball.x + 1 - pet.x) - (ball.y + 1 - pet.y);
    if (Math.abs(sdx) > 0.3) pet.dir = Math.sign(sdx);
    if (ball.roll) return; // 공이 굴러가는 동안 지켜봄
    // 멈춘 공 쪽으로 쫓아가서 다시 굴림
    const spot = { x: ball.x + 1 - 2.5 * Math.sign(ball.x - pet.x || 1), y: ball.y + 1 };
    const dx = spot.x - pet.x, dy = spot.y - pet.y, dist = Math.hypot(dx, dy);
    if (dist > 0.4) {
      const step = Math.min(dist, PET_SPEED * 1.4 * dt);
      pet.x += (dx / dist) * step; pet.y += (dy / dist) * step;
      if (Math.abs(dx - dy) > 0.01) pet.dir = Math.sign(dx - dy);
      pet.walkT += dt;
      return;
    }
    pet.kicks -= 1;
    if (pet.kicks > 0 && kickBall(ball)) return;
    pet.heartT = 1.2; pet.mode = "idle"; pet.timer = 2; pet.act = null;
    return;
  }
  if (pet.mode === "idle") {
    pet.timer -= dt;
    if (pet.timer <= 0) {
      const plan = pickPetAct(h);
      // 깨어 있는 시간에 가끔 다른 아이에게 인사하러 감 (침대·밥그릇 같은 할 일이 없을 때)
      if (!plan && petStates.length > 1 && !isSleepTime(h) && Math.random() < PET_MEET_CHANCE && startPetMeet()) return;
      if (plan) {
        startPetAct(plan);
      } else {
        const t = petTarget();
        if (t) { pet.target = t; pet.mode = "walk"; } else pet.timer = 2;
      }
    }
  } else if (pet.mode === "sleep") {
    pet.timer -= dt;
    if (pet.timer <= 0) {
      if (isSleepTime(h)) pet.timer = 10;
      else if (pet.on) { pet.act = null; petHopDown(); }
      else { pet.mode = "idle"; pet.timer = 1; }
    }
  } else if (pet.mode === "walk") {
    const dx = pet.target.x - pet.x, dy = pet.target.y - pet.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.3) {
      pet.mode = "idle";
      pet.timer = 1.5 + Math.random() * 3;
    } else {
      const step = Math.min(dist, PET_SPEED * dt);
      pet.x += (dx / dist) * step;
      pet.y += (dy / dist) * step;
      if (Math.abs(dx - dy) > 0.01) pet.dir = Math.sign(dx - dy);
      pet.walkT += dt;
    }
  }
}

function petScreen() {
  const p = project(pet.x, pet.y, pet.z || 0);
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

function petRows() {
  const frames = PET_FRAMES[petDef().kind];
  if (pet.mode === "sleep") return frames.sleep;
  if (pet.mode === "walk" || pet.mode === "toAct" || pet.mode === "toMeet" || (pet.mode === "play" && petMoving())) return [frames.walk1, frames.idle, frames.walk2, frames.idle][Math.floor(pet.walkT * 10) % 4];
  return frames.idle;
}

// ---- ver.세밀 반려동물 (pet-art.js의 그림, 털 색은 반려동물마다 바꿔 칠함) ----
const petArtCache = new Map();
function petArtCanvas(pd, frame, flip) {
  const key = pd.id + "|" + frame + "|" + flip;
  if (petArtCache.has(key)) return petArtCache.get(key);
  const rows = PET_ART.frames[pd.kind][frame].map(unRle);
  const w = rows[0].length, h = rows.length;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    const p = PET_ART.palette[ch];
    if (!p) return;
    g.fillStyle = p[1] === "fur" ? recolor(p[0], PET_ART.base[pd.kind], pd.colors.K) : p[0];
    g.fillRect(flip ? w - 1 - x : x, y, 1, 1);
  }));
  petArtCache.set(key, c);
  return c;
}

function petArtFrame() {
  if (pet.mode === "sleep") return "sleep";
  if (pet.mode === "hop") return "jump";  // 가구 위로 뛰어오르기·내려오기
  if (pet.mode === "eat") return "eat";   // 고개 숙여 밥 먹기
  const moving = petMoving(); // 한 번만 확인 (부를 때마다 값이 바뀜)
  if (pet.mode === "play" && !moving) return "play"; // 공 앞에서 앞발 들기
  if (pet.mode === "greet" && pet.greetPh) return "play"; // 인사: 번갈아 앞발 들기
  if (pet.mode === "walk" || pet.mode === "toAct" || pet.mode === "toMeet" || (pet.mode === "play" && moving)) return Math.floor(pet.walkT * 6) % 2 ? "walk1" : "walk2";
  return "sit";
}

// 공놀이 중 쫓아가는 중인지 (걷는 그림). 마리마다 따로 기억
function petMoving() {
  if (pet.walkT !== pet.lastWalkT) { pet.lastWalkT = pet.walkT; pet.movingNow = true; } else pet.movingNow = false;
  return pet.movingNow;
}

const usePetArt = () => artStyle === "detail" && typeof PET_ART !== "undefined";

function drawPet() {
  const p = petScreen();
  if (usePetArt()) {
    const c = petArtCanvas(petDef(), petArtFrame(), pet.dir < 0);
    const jump = pet.jumpT > 0 ? Math.round(Math.sin((1 - pet.jumpT / 0.3) * Math.PI) * 3) : 0;
    ctx.fillStyle = "rgba(0, 0, 0, 0.15)";
    ctx.fillRect(p.x - 4, p.y - 1, 8, 1);
    ctx.drawImage(c, p.x - c.width / 6, p.y - c.height / 3 - jump, c.width / 3, c.height / 3);
    return;
  }
  const rows = petRows();
  const jump = pet.jumpT > 0 ? Math.round(Math.sin((1 - pet.jumpT / 0.3) * Math.PI) * 3) : 0;
  ctx.fillStyle = "rgba(0, 0, 0, 0.15)";
  ctx.fillRect(p.x - 4, p.y - 1, 8, 1);
  drawSprite(rows, p.x - 4, p.y - rows.length - jump, petDef().colors, pet.dir < 0);
}
