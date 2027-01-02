// =============================================================
// game-people.js — 함께 있는 사람: 친구 방에 놀러 간 내 캐릭터, 같은 방에 있는 다른 사람들(실시간 접속)
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
// =============================================================

// ---- 놀러 간 내 캐릭터 (친구 방 구경 중) ---------------------------
const guest = { x: 30, y: 40, dir: 1, mode: "idle", timer: 1, target: null, walkT: 0, blinkT: 2, heartT: 0, jumpT: 0 };

function guestVisible() {
  return !!visiting && !!ownSave;
}

function placeGuest() {
  for (let i = 0; i < 200; i++) {
    const x = 6 + Math.random() * (RW() - 12);
    const y = 6 + Math.random() * (RD() - 12);
    if (isFree(x, y) && Math.hypot(x - hero.x, y - hero.y) > 8) { guest.x = x; guest.y = y; break; }
  }
  Object.assign(guest, { mode: "idle", timer: 1, heartT: 0, jumpT: 0 });
}

// 갈 곳: 절반쯤은 친구 캐릭터 옆, 나머지는 아무 데나
function guestTarget() {
  for (let i = 0; i < 20; i++) {
    let x, y;
    if (Math.random() < 0.5 && hero.mode !== "sleep") {
      const a = Math.random() * Math.PI * 2;
      x = hero.x + Math.cos(a) * 7;
      y = hero.y + Math.sin(a) * 7;
    } else {
      x = 4 + Math.random() * (RW() - 8);
      y = 4 + Math.random() * (RD() - 8);
    }
    if (canReach(guest.x, guest.y, x, y)) return { x, y };
  }
  return null;
}

function updateGuest(dt) {
  if (!guestVisible()) return;
  guest.heartT = Math.max(0, guest.heartT - dt);
  guest.jumpT = Math.max(0, guest.jumpT - dt);
  guest.blinkT -= dt;
  if (guest.blinkT < -0.15) guest.blinkT = 2 + Math.random() * 3;
  if (guest.mode === "idle") {
    guest.timer -= dt;
    if (guest.timer <= 0) {
      const t = Math.random() < 0.75 ? guestTarget() : null;
      if (t) {
        guest.target = t;
        guest.mode = "walk";
        if (Net.onGuestMove) Net.onGuestMove(moveState(guest));
      } else {
        guest.timer = 2 + Math.random() * 2;
      }
    }
  } else if (guest.mode === "walk") {
    const g = goalOf(guest), dx = g.x - guest.x, dy = g.y - guest.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.3) {
      guest.mode = "idle";
      guest.target = null;
      guest.timer = 2 + Math.random() * 4;
    } else {
      const step = Math.min(dist, WALK_SPEED * dt);
      guest.x += (dx / dist) * step;
      guest.y += (dy / dist) * step;
      if (Math.abs(dx - dy) > 0.01) guest.dir = Math.sign(dx - dy);
      guest.walkT += dt;
    }
  }
}

function guestScreen() {
  const p = project(guest.x, guest.y, 0);
  return { x: Math.round(p.x), y: Math.round(p.y) };
}

function drawGuest() {
  drawPerson(guest, ownSave.look);
}

// ---- 같은 방에 있는 다른 사람들 (실시간 접속) -----------------------
// 내 방에 놀러 온 친구, 또는 함께 같은 친구 방에 놀러 온 다른 친구
const walkers = new Map(); // id → 캐릭터

function myUserId() {
  return typeof Friends !== "undefined" ? Friends.myId() : null;
}

// 지금 보고 있는 방의 주인
function hereOwner() {
  return visiting ? visiting.id : myUserId();
}

function walkerVisible(w) {
  return w.place === hereOwner() && (!w.roomId || w.roomId === room.id); // 같은 방에 있는 사람만
}

function placeWalker(w) {
  for (let i = 0; i < 200; i++) {
    const x = 6 + Math.random() * (RW() - 12);
    const y = 6 + Math.random() * (RD() - 12);
    if (isFree(x, y)) { w.x = x; w.y = y; break; }
  }
  w.mode = "idle";
  w.target = null;
}

// place(방 주인)에 있는 사람 목록을 맞춤 (새로 온 사람은 추가, 나간 사람은 지움)
function setWalkers(place, list) {
  const ids = new Set(list.map((p) => p.id));
  for (const [id, w] of walkers) if (w.place === place && !ids.has(id)) walkers.delete(id);
  for (const p of list) {
    let w = walkers.get(p.id);
    if (!w) {
      w = { id: p.id, x: 30, y: 40, dir: 1, mode: "idle", target: null, walkT: 0, blinkT: 2, heartT: 0, jumpT: 0 };
      walkers.set(p.id, w);
      placeWalker(w);
    }
    Object.assign(w, { name: p.name, look: normLook(p.look || {}), place, roomId: p.roomId });
  }
}

function clearWalkers(place) {
  for (const [id, w] of walkers) if (w.place === place) walkers.delete(id);
}

function moveWalker(id, m) {
  const w = walkers.get(id);
  if (w) applyMove(w, m);
}

function updateWalkers(dt) {
  for (const w of walkers.values()) {
    w.heartT = Math.max(0, w.heartT - dt);
    w.jumpT = Math.max(0, w.jumpT - dt);
    w.blinkT -= dt;
    if (w.blinkT < -0.15) w.blinkT = 2 + Math.random() * 3;
    walkOnly(w, dt);
  }
}

// 사람 캐릭터 그리기 (놀러 간 나, 다른 방문자)
function drawPerson(c, look) {
  let frame = "idle";
  if (c.mode === "walk") frame = walkFrame(c.walkT);
  else if (c.blinkT < 0) frame = "blink";
  const p = project(c.x, c.y, 0);
  const x = Math.round(p.x), y = Math.round(p.y);
  const jump = c.jumpT > 0 ? Math.round(Math.sin((1 - c.jumpT / 0.35) * Math.PI) * 4) : 0;
  ctx.fillStyle = "rgba(0, 0, 0, 0.15)";
  ctx.fillRect(x - 4, y - 1, 8, 2);
  drawHeroFrame(frame, x, y - jump, c.dir < 0, look);
}

function personBounds(c, look) {
  const p = project(c.x, c.y, 0);
  const h = heroRows("idle", look).length;
  return { x: Math.round(p.x) - 5, y: Math.round(p.y) - h - 1, w: 10, h: h + 1 };
}

function guestBounds() {
  const p = guestScreen();
  const h = heroRows("idle", ownSave.look).length;
  return { x: p.x - 5, y: p.y - h - 1, w: 10, h: h + 1 };
}

function petBounds() {
  const p = petScreen();
  return { x: p.x - 5, y: p.y - 8, w: 10, h: 9 };
}

// 가구와 캐릭터를 뒤에서 앞 순서로 그립니다.
let drawOrder = []; // 그려진 순서 (클릭한 가구를 찾을 때 사용)
function drawObjects() {
  drawOrder = [];
  // 옮기는 중인 가구(와 그 위의 물건)는 맨 마지막에 그려서 가려지지 않게 합니다.
  const lifted = drag && !drag.wall ? [drag.item, ...drag.carried.map((c) => c.o)] : [];
  const shown = objects.filter((item) => !lifted.includes(item));
  // 받침 가구(테이블·수납장 등) 위에 올린 물건: 바닥 자리가 받침과 겹쳐 앞뒤를 가릴 수 없으므로
  // 항상 받침을 그린 바로 다음에 그림 (그러지 않으면 가끔 상판에 가려짐)
  const baseOf = new Map();
  for (const it of shown) {
    if (!(it.z > 0)) continue;
    const base = shown.find((o) => o !== it && o.surface && Math.abs(it.z - (o.z + o.surface)) < 0.01 && centerOn(it, o));
    if (base) baseOf.set(it, base);
  }
  const drawOne = (item) => {
    drawItem(item);
    drawOrder.push(item);
    if (item.sleep) drawSleeper();
    if (hero.seat === item && ownsRoom()) drawHero(); // 방석 위에 앉은 캐릭터
    eachPet((p) => { if (p.on === item && petVisible()) drawPet(); }); // 침대·캣타워 위의 반려동물
    // 이 가구 위에 올린 물건 (뒤쪽부터)
    const tops = shown.filter((o) => baseOf.get(o) === item)
      .sort((a, b) => (footprint(a).x + footprint(a).y) - (footprint(b).x + footprint(b).y));
    for (const t of tops) drawOne(t);
  };
  const list = shown.filter((item) => !baseOf.has(item)).map((item) => ({ fp: footprint(item), draw: () => drawOne(item), z: item.z }));
  if (hero.mode !== "sleep" && !(hero.seat && items.includes(hero.seat)) && ownsRoom()) {
    list.push({ fp: { x: hero.x - 1.5, y: hero.y - 1.5, w: 3, d: 3 }, draw: drawHero, lv: hero.lv, climb: hero.climb });
  }
  if (guestVisible()) {
    list.push({ fp: { x: guest.x - 1.5, y: guest.y - 1.5, w: 3, d: 3 }, draw: drawGuest });
  }
  for (const w of walkers.values()) {
    if (walkerVisible(w)) list.push({ fp: { x: w.x - 1.5, y: w.y - 1.5, w: 3, d: 3 }, draw: () => drawPerson(w, w.look) });
  }
  // 반려동물: 가구 위에 올라가 있으면 그 가구를 그린 다음 바로 그림
  eachPet((p) => {
    if (petVisible() && !(p.on && objects.includes(p.on) && !lifted.includes(p.on))) {
      list.push({ fp: { x: p.x - 1, y: p.y - 1, w: 2, d: 2 }, draw: () => eachPet(drawPet, [p]) });
    }
  });

  const behind = (a, b) => a.x + a.w <= b.x || a.y + a.d <= b.y;
  const drawSorted = (arr) => {
    const rest = arr.slice();
    while (rest.length) {
      let idx = rest.findIndex((it) => !rest.some((o) => o !== it && behind(o.fp, it.fp) && !behind(it.fp, o.fp)));
      if (idx < 0) idx = 0;
      rest.splice(idx, 1)[0].draw();
    }
  };
  if (loftOf()) drawLoftScene(list, drawSorted); // 복층 방: 2층 아래 → 2층 → 앞쪽 (game-loft.js)
  else drawSorted(list);

  if (drag && !drag.wall) drawEditMarker("drag");
  for (const item of lifted) {
    drawItem(item);
    drawOrder.push(item);
    if (item.sleep) drawSleeper();
    if (!drag.valid) tintItem(item, "rgba(230, 70, 70, 0.45)");
  }
}

// 가구 모양 그대로 색을 덧입힙니다. (놓을 수 없을 때 빨갛게)
const tintCanvas = document.createElement("canvas");
function tintItem(item, color) {
  const img = itemImage(item);
  if (img) {
    const r = imageRect(item, img);
    tintCanvas.width = img.width;
    tintCanvas.height = img.height;
    const t = tintCanvas.getContext("2d");
    t.drawImage(img, 0, 0);
    t.globalCompositeOperation = "source-atop";
    t.fillStyle = color;
    t.fillRect(0, 0, img.width, img.height);
    drawMirrored(item, tintCanvas, r);
    return;
  }
  for (const [dx, dy, dz, w, d, h] of partsOf(item)) {
    const x = item.x + dx, y = item.y + dy, z = item.z + dz;
    const outline = [
      [x, y, z + h], [x + w, y, z + h], [x + w, y, z],
      [x + w, y + d, z], [x, y + d, z], [x, y + d, z + h],
    ];
    fillPoly(ctx, outline.map((q) => project(...q)), color);
  }
}

// 말풍선 속 음식 그림 (5×5칸). 글자마다 색
const FOOD_ART = {
  cookie: [".ccc.", "cdccc", "cccdc", "cdccc", ".ccc."],
  milk: ["g...g", "gwwwg", "gwwwg", "gwwwg", ".ggg."], // 우유 한 잔
  cake: ["..r..", ".www.", "yyyyy", "wwwww", "yyyyy"],
  tangerine: ["..l..", ".ooo.", "ooooo", "ooooo", ".ooo."],
  onigiri: ["..g..", ".gwg.", "gwwwg", "gnnng", "nnnnn"],
  hobbang: [".yyy.", "ywyyy", "yyhyy", "yhhhy", ".yyy."], // 팥이 보이는 호빵
  shirt: ["pp.pp", "ppppp", ".ppp.", ".ppp.", ".ppp."], // 빨래 (넣기, 널기, 걷기)
};
const FOOD_COLORS = {
  c: "#c98a4b", d: "#6e4a2d", g: "#9fb3c8", w: "#ffffff", b: "#7ea6d8", r: "#e0505a",
  y: "#f2c48a", l: "#6aa84f", o: "#f0962e", n: "#33403a", h: "#8a3b34", p: "#f0a0ac",
};
function drawFoodBubble(p, food, frame = "snack") {
  const art = FOOD_ART[food] || FOOD_ART.cookie;
  // 지금 그린 그림(앉은 그림은 서 있을 때보다 낮음)의 머리 바로 위에 띄움
  const h = useHeroArt() ? heroArtCanvas(frame, save.look, false).height / 3 : heroSize().h;
  const x = Math.round(p.x - 4), y = Math.round(p.y - h - 10);
  // 말풍선: 테두리 → 속 → 아래 꼬리
  ctx.fillStyle = "#3a2a24";
  ctx.fillRect(x + 1, y, 7, 9); ctx.fillRect(x, y + 1, 9, 7); ctx.fillRect(x + 2, y + 9, 2, 1); ctx.fillRect(x + 2, y + 10, 1, 1);
  ctx.fillStyle = "#fff8ec";
  ctx.fillRect(x + 1, y + 1, 7, 7); ctx.fillRect(x + 2, y + 8, 1, 1);
  art.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === ".") return;
    ctx.fillStyle = FOOD_COLORS[ch];
    ctx.fillRect(x + 2 + c, y + 2 + r, 1, 1);
  }));
}

// 음표 하나 (♪ 모양, 화면 픽셀 단위)
function drawNote(x, y, color) {
  x = Math.round(x); y = Math.round(y);
  ctx.fillStyle = color;
  ctx.fillRect(x, y + 3, 2, 2);     // 머리
  ctx.fillRect(x + 1, y, 1, 3);     // 기둥
  ctx.fillRect(x + 2, y, 1, 1);     // 꼬리
  ctx.fillRect(x + 3, y + 1, 1, 1);
}

// 하트, Zzz 같은 효과 (조명 위에 그려서 잘 보이게)
function drawEffects() {
  // 김이 나는 물건(머그잔, 켜 둔 난로의 주전자): 컵 위로 하얀 김 두 줄기가 살랑이며 올라가다 사라짐
  const px = artStyle === "detail" ? 2 / 3 : 1; // 김 점 크기
  for (const it of items) {
    if (!FURNITURE[it.id] || !FURNITURE[it.id].steam) continue;
    if (it.steam === "lit" && !isLit(it)) continue; // 불이 켜져 있을 때만
    const f = footprint(it);
    const top = project(f.x + f.w / 2, f.y + f.d / 2, it.z + itemHeight(it));
    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < 7; i++) {
        const t = (time * 0.35 + k * 0.43 + i / 7) % 1; // 0: 컵 입구 → 1: 위로 사라짐
        const sx = top.x + (k ? 1 : -1) * 0.8 + Math.sin(t * 7 + k * 2.5) * 1.3;
        const sy = top.y - 1.5 - t * 10;
        const x = Math.round(sx / px) * px, y = Math.round(sy / px) * px;
        const a = Math.sin(t * Math.PI);
        // 밝은 벽지에서도 보이게 아래쪽에 옅은 그림자 점을 깔고 하얀 점을 그림
        ctx.globalAlpha = 0.25 * a;
        ctx.fillStyle = "#8a7f74";
        ctx.fillRect(x, y + px, px, px);
        ctx.globalAlpha = 0.9 * a;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x, y, px, px);
      }
    }
  }
  ctx.globalAlpha = 1;
  // 화분에 물 주기: 잎 위로 물방울이 떨어짐
  if (hero.mode === "water" && hero.use && items.includes(hero.use.item)) {
    const f = footprint(hero.use.item);
    const top = project(f.x + f.w / 2, f.y + f.d / 2, hero.use.item.z + itemHeight(hero.use.item));
    ctx.fillStyle = "#8fc8f0";
    for (let i = 0; i < 3; i++) {
      const t = (time * 1.6 + i / 3) % 1;
      ctx.fillRect(Math.round(top.x - 2 + i * 2), Math.round(top.y - 6 + t * 7), 1 / 3 * 2, 1);
    }
  }
  if (hero.mode === "sleep") {
    const base = project(...pillowPos());
    for (let i = 0; i < 2; i++) {
      const p = (time * 0.4 + i * 0.5) % 1;
      ctx.globalAlpha = 1 - p;
      drawSprite(EFFECTS.zzz, Math.round(base.x + 5 + p * 6), Math.round(base.y - 12 - p * 12), { Z: "zzz" }, false, true);
    }
    ctx.globalAlpha = 1;
  }
  // 음표: 피아노를 치는 동안, 축음기를 튼 뒤 한동안
  for (const it of items) {
    const playing = (it.id === "piano" && hero.mode === "piano" && hero.use && hero.use.item === it)
      || (it.playUntil && time < it.playUntil && time > it.playUntil - MUSIC_TIME + 1.2);
    if (!playing) continue;
    const f = footprint(it);
    const top = project(f.x + f.w / 2, f.y + f.d / 2, it.z + itemHeight(it));
    for (let i = 0; i < 3; i++) {
      const t = (time * 0.45 + i / 3) % 1;
      ctx.globalAlpha = Math.sin(t * Math.PI);
      drawNote(top.x - 4 + i * 4 + Math.sin(t * 6 + i) * 1.5, top.y - 2 - t * 12, ["#e07a8a", "#7a9be0", "#e0b04a"][i]);
    }
    ctx.globalAlpha = 1;
  }
  if (hero.mode === "snack") drawFoodBubble(heroScreen(), hero.food || "cookie");
  if (hero.mode === "wash" || hero.mode === "hang" || hero.mode === "fold") drawFoodBubble(heroScreen(), "shirt", "back");
  // 세탁기가 돌아가는 동안 위로 비눗방울이 떠오름
  for (const it of items) {
    if (!washing(it)) continue;
    const f = footprint(it);
    const top = project(f.x + f.w / 2, f.y + f.d / 2, it.z + itemHeight(it));
    for (let i = 0; i < 4; i++) {
      const t = (time * 0.3 + i / 4) % 1, s = i % 2 ? px : px * 2;
      ctx.globalAlpha = 0.85 * Math.sin(t * Math.PI);
      ctx.fillStyle = i % 2 ? "#ffffff" : "#a9d3f2";
      ctx.fillRect(Math.round((top.x - 5 + i * 3 + Math.sin(t * 6 + i * 2)) / px) * px, Math.round((top.y - t * 11) / px) * px, s, s);
    }
    ctx.globalAlpha = 1;
  }
  if (hero.mode === "yawn") {
    // 하품: 입김 같은 동그라미가 위로 올라감
    const p = heroScreen();
    const t = 1 - hero.actT / USE_TIME.yawn[0];
    ctx.globalAlpha = Math.max(0, 1 - t);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(p.x + 3, p.y - heroSize().h - 1 - t * 6, 2, 2);
    ctx.fillRect(p.x + 5, p.y - heroSize().h - 5 - t * 6, 1, 1);
    ctx.globalAlpha = 1;
  }
  if (hero.mode === "work" || hero.mode === "fridge") {
    // 일하는 중·뭐 먹을지 고르는 중: 머리 위에 점 세 개가 차례로 깜빡임
    const p = heroScreen();
    const n = Math.floor(time * 2) % 4;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = colorOf("eye");
      ctx.fillRect(p.x - 3 + i * 3, p.y - heroSize().h - 4, 1, 1);
    }
  }
  for (const w of walkers.values()) {
    if (!walkerVisible(w) || w.heartT <= 0) continue;
    const b = personBounds(w, w.look);
    ctx.globalAlpha = Math.min(1, w.heartT * 2);
    drawSprite(EFFECTS.heart, b.x + 3, Math.round(b.y - 6 - (1.2 - w.heartT) * 6), { H: "heart" }, false, true);
    ctx.globalAlpha = 1;
  }
  if (guestVisible()) {
    // 내 캐릭터 머리 위에 작은 표시 (친구 방에서 나를 찾기 쉽게)
    const p = guestScreen();
    const top = p.y - heroRows("idle", ownSave.look).length - 4;
    ctx.fillStyle = "#e8b84a";
    ctx.fillRect(p.x - 1, top, 3, 1);
    ctx.fillRect(p.x, top + 1, 1, 1);
    if (guest.heartT > 0) {
      ctx.globalAlpha = Math.min(1, guest.heartT * 2);
      drawSprite(EFFECTS.heart, p.x - 2, Math.round(top - 7 - (1.2 - guest.heartT) * 6), { H: "heart" }, false, true);
      ctx.globalAlpha = 1;
    }
  }
  eachPet(() => {
    if (!petVisible() || pet.heartT <= 0) return;
    const p = petScreen();
    ctx.globalAlpha = Math.min(1, pet.heartT * 2);
    drawSprite(EFFECTS.heart, p.x - 2, Math.round(p.y - 14 - (1.2 - pet.heartT) * 6), { H: "heart" }, false, true);
    ctx.globalAlpha = 1;
  });
  if (hero.heartT > 0) {
    const p = heroScreen();
    const rise = (1.2 - hero.heartT) * 6;
    ctx.globalAlpha = Math.min(1, hero.heartT * 2);
    drawSprite(EFFECTS.heart, p.x - 2, Math.round(p.y - heroSize().h - 8 - rise), { H: "heart" }, false, true);
    ctx.globalAlpha = 1;
  }
}
