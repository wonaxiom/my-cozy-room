// =============================================================
// game-room.js — 방과 가구: 가구 방향·정보, 방 바꾸기·이름·잠금, 방 모양, 벽·바닥과 무늬, 창문
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
// =============================================================

// ---- 가구 방향 ----------------------------------------------------
// 벽 가구: flip이 켜져 있으면 왼쪽 벽 (가로·세로를 바꿔서 그림)
// 바닥 가구: rot 0~3 (90도씩 돌린 횟수). 예전 저장의 flip은 rot 1로 읽습니다.
function rotOf(item) {
  return item.type === "wall" ? 0 : (item.rot || 0) & 3;
}

// 가로·세로가 바뀌었는지
function swapped(item) {
  return item.type === "wall" ? !!item.flip : rotOf(item) % 2 === 1;
}

// 원래 방향일 때 가구가 차지하는 범위 (돌리는 기준, 그림 스타일과 상관없이 parts 기준)
function baseSpan(item) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  const simple = item.parts || [[0, 0, 0, item.size[0], item.size[1], item.size[2] || 10]];
  for (const [dx, dy, , w, d] of simple) {
    x1 = Math.min(x1, dx); y1 = Math.min(y1, dy);
    x2 = Math.max(x2, dx + w); y2 = Math.max(y2, dy + d);
  }
  return { W: x1 + x2, D: y1 + y2 };
}

// 가구 안의 한 점(x, y)을 돌린 방향에 맞게 옮깁니다.
function rotPoint(item, x, y) {
  const r = rotOf(item);
  if (!r) return [x, y];
  const { W, D } = baseSpan(item);
  if (r === 1) return [D - y, x];
  if (r === 2) return [W - x, D - y];
  return [y, W - x];
}

function partsOf(item) {
  const wall = item.type === "wall";
  const r = rotOf(item);
  const key = `${item.id}|${wall ? (item.flip ? "L" : "R") : r}|${artStyle}`;
  if (!turnedParts.has(key)) {
    let parts = rawParts(item);
    if (wall && item.flip) {
      parts = parts.map(([dx, dy, dz, w, d, h, c]) => [dy, dx, dz, d, w, h, c]);
    } else if (r) {
      parts = parts.map(([dx, dy, dz, w, d, h, c]) => {
        const [ax, ay] = rotPoint(item, dx, dy);
        const [bx, by] = rotPoint(item, dx + w, dy + d);
        return [Math.min(ax, bx), Math.min(ay, by), dz, Math.abs(bx - ax), Math.abs(by - ay), h, c];
      });
    }
    turnedParts.set(key, depthSort(parts));
  }
  return turnedParts.get(key);
}

// 방향·스타일별 상자 목록 (그릴 때마다 다시 계산하지 않게 기억)
const turnedParts = new Map();

// 상자 그리는 순서 정하기: 뒤(또는 아래)에 있는 상자를 먼저.
// 가구를 돌리면 원래 순서로는 앞뒤가 바뀌어 보여서 다시 정합니다.
// 화면에서 겹치는데 앞뒤가 분명하지 않은 상자끼리는 data.js에 적힌 순서를 따릅니다.
function depthSort(parts) {
  const n = parts.length;
  const behind = (a, b) => // a가 b보다 확실히 뒤(또는 아래)에 있는지
    a[0] + a[3] <= b[0] || a[1] + a[4] <= b[1] || a[2] + a[5] <= b[2];
  // 화면에서 차지하는 범위 (겹치지 않는 상자끼리는 순서를 따지지 않음)
  const scr = parts.map(([x, y, z, w, d, h]) => ({
    x1: x - y - d, x2: x + w - y, y1: (x + y) / 2 - z - h, y2: (x + w + y + d) / 2 - z,
  }));
  const meet = (a, b) => a.x1 < b.x2 - 0.01 && b.x1 < a.x2 - 0.01 && a.y1 < b.y2 - 0.01 && b.y1 < a.y2 - 0.01;
  const before = parts.map(() => []); // before[j]: j보다 먼저 그려야 할 상자들
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j || !meet(scr[i], scr[j])) continue;
      const ij = behind(parts[i], parts[j]), ji = behind(parts[j], parts[i]);
      if (ij && !ji) before[j].push(i);
      else if (!ij && !ji && i < j) before[j].push(i); // 앞뒤가 분명하지 않으면 적힌 순서대로
    }
  }
  const done = new Array(n).fill(false);
  const out = [];
  while (out.length < n) {
    let pick = -1;
    for (let j = 0; j < n && pick < 0; j++) {
      if (!done[j] && before[j].every((i) => done[i])) pick = j;
    }
    if (pick < 0) {
      // 순서가 꼬이면 남은 것 중 가장 뒤(가운데 x+y가 작은 것)부터
      let best = Infinity;
      for (let j = 0; j < n; j++) {
        if (done[j]) continue;
        const [x, y, , w, d] = parts[j], key = x + w / 2 + y + d / 2;
        if (key < best) { best = key; pick = j; }
      }
    }
    done[pick] = true;
    out.push(parts[pick]);
  }
  return out;
}

// ---- 가구 정보 계산 ----------------------------------------------
// 크기 값 (가로·세로가 바뀌었으면 서로 바꿈)
function turned(item, v) {
  return swapped(item) ? [v[1], v[0], ...v.slice(2)] : v;
}

// 가구 안의 자리 (베개, 서는 곳 등)를 돌린 방향에 맞게
function turnedPoint(item, v) {
  // 그림 가구는 돌리면 좌우로 뒤집기만 함. 뒤쪽 그림(imageBack)을 쓰면 먼저 180도 돌린 자리로
  if (backView(item)) v = [item.size[0] - v[0], item.size[1] - v[1], ...v.slice(2)];
  if (item.type === "wall" || (item.image && !item.parts)) return turned(item, v);
  return [...rotPoint(item, v[0], v[1]), ...v.slice(2)];
}

// 바닥에서 차지하는 영역
function footprint(item) {
  if (item.size && !item.parts) {
    const [w, d] = turned(item, item.size);
    return { x: item.x, y: item.y, w, d };
  }
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const [dx, dy, , w, d] of partsOf(item)) {
    x1 = Math.min(x1, dx); y1 = Math.min(y1, dy);
    x2 = Math.max(x2, dx + w); y2 = Math.max(y2, dy + d);
  }
  return { x: item.x + x1, y: item.y + y1, w: x2 - x1, d: y2 - y1 };
}

// 화면에서 차지하는 영역 (클릭 판정용)
function screenBounds(item) {
  const img = itemImage(item);
  if (img) return imageRect(item, img);
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const [dx, dy, dz, w, d, h] of partsOf(item)) {
    for (const cx of [0, w]) for (const cy of [0, d]) for (const cz of [0, h]) {
      const p = project(item.x + dx + cx, item.y + dy + cy, item.z + dz + cz);
      x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y);
      x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y);
    }
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

// 그림 가구: 방향을 돌렸으면 좌우를 뒤집어 그립니다.
function drawMirrored(item, img, r, pivotW = r.w) {
  // GPT 벽 장식 그림(세밀, 하찮)은 반대쪽 벽 기준으로 그려져 있어서, 뒤집는 방향을 반대로
  // 예전 GPT 벽 장식은 왼쪽 벽 기준으로 그려져 있어 반대로 뒤집음. rightWallArt(오른쪽 벽 기준 그림)는 그대로
  const mirror = item.type === "wall" && item.image && !item.parts && !item.rightWallArt ? !swapped(item) : swapped(item);
  if (!mirror) {
    ctx.drawImage(img, r.x, r.y, r.w, r.h);
    return;
  }
  ctx.save();
  ctx.translate(r.x * 2 + pivotW, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(img, r.x, r.y, r.w, r.h);
  ctx.restore();
}

// 창문·시계 장식: 걸린 벽과 위치에 맞춰 그립니다.
let currentPhase = "day";
function drawDecor(item) {
  const wall = wallOf(item);
  const a0 = wall === "right" ? item.x : item.y, z0 = item.z;
  if (item.decor === "clock") {
    drawClockOnWall(wall, a0 + 6, z0 + 6);
    return;
  }
  if (item.decor === "digital") {
    drawDigitalClockOnWall(wall, a0 + 8, z0 + 4.5);
    return;
  }
  const win = { wall, style: item.style, closed: item.closed };
  if (item.style === "curtain") Object.assign(win, { y1: a0 + 5, y2: a0 + 29, z1: z0 + 3, z2: z0 + 23 });
  else if (item.style === "shoji") Object.assign(win, { y1: a0 + 1, y2: a0 + 33, z1: z0 + 2, z2: z0 + 26 });
  else if (item.style === "round") Object.assign(win, { cy: a0 + 11, cz: z0 + 11, r: 9 });
  else if (item.style === "cabin") Object.assign(win, { y1: a0 + 3, y2: a0 + 27, z1: z0 + 4, z2: z0 + 22 });
  else Object.assign(win, { y1: a0 + 1, y2: a0 + 13, z1: z0 + 2, z2: z0 + 16 });
  if (item.style === "round") drawRoundWindow(win, currentPhase);
  else if (item.style === "cabin") drawCabinWindow(win, currentPhase);
  else if (item.style === "shoji") drawShojiWindow(win, currentPhase);
  else if (item.style === "train") drawTrainWindow(win, currentPhase);
  else drawCurtainWindow(win, currentPhase);
}

// 눌러서 여닫는 창: 커튼 창문, 기차 창(블라인드), 미닫이 창(창호지 문)
const CLOSABLE_WINDOWS = ["curtain", "train", "shoji"];

// 붙박이 창(원형 탑방처럼 옮길 수 없는 창)의 닫힘 상태: save.fixedCurtains { 방id: [창 번호마다 true/false] }
function fixedClosed(r, i) {
  return !!(save.fixedCurtains && save.fixedCurtains[r.id] && save.fixedCurtains[r.id][i]);
}
function toggleFixedWindow(i) {
  save.fixedCurtains = save.fixedCurtains || {};
  const list = (save.fixedCurtains[room.id] = save.fixedCurtains[room.id] || []);
  list[i] = !list[i];
  Save.save(save);
}

// 여닫는 창이 하나 이상 있고 모두 닫혀 있는지 (낮에 모두 닫으면 방이 조금 어두워짐)
function curtainsAllClosed() {
  const movable = items.filter((f) => f.decor === "window" && CLOSABLE_WINDOWS.includes(f.style));
  const fixed = windowsOf().filter((w) => CLOSABLE_WINDOWS.includes(w.style));
  return movable.length + fixed.length > 0 && movable.every((f) => f.closed) && fixed.every((w) => w.closed);
}

function drawItem(item) {
  if (item.decor) {
    drawDecor(item);
    return;
  }
  const img = itemImage(item);
  if (img) {
    // 문 열린 그림은 오른쪽으로 더 넓음: 닫힌 그림(몸통) 너비를 기준으로 뒤집음
    const shut = isOpenNow(item) ? (simpleArtOf(item) || readyImage(item.image)) : null;
    const rock = rockAngle(item);
    if (rock) { ctx.save(); rockAround(item, rock); }
    drawMirrored(item, img, imageRect(item, img), shut && shut !== img ? imageRect(item, shut).w : undefined);
    if (rock) ctx.restore();
    return;
  }
  if (artStyle === "detail") drawItemOutline(item);
  for (const [dx, dy, dz, w, d, h, color] of partsOf(item)) {
    let key = color;
    if (item.light && !isLit(item) && PALETTE[key + "Off"]) key += "Off";
    if (item.twinkle && key.startsWith("bulb")) key = twinkleColor(key);
    box(item.x + dx, item.y + dy, item.z + dz, w, d, h, key);
  }
  if (item.canopy) drawCanopy(item);
}

// 둥근 나뭇잎 (나무 가구의 canopy: [x, y, z, 반지름] 가구 기준). 상자 대신 바깥 나무와 같은 둥근 잎으로
// 벽에 거는 가구를 왼쪽 벽에 걸거나 가구를 돌리면 위치도 같이 돌림 (partsOf와 같은 방식)
function drawCanopy(item) {
  const r = rotOf(item);
  const list = item.canopy.map(([dx, dy, dz, rad]) => {
    if (item.type === "wall" && item.flip) [dx, dy] = [dy, dx];
    else if (r) [dx, dy] = rotPoint(item, dx, dy);
    const p = project(item.x + dx, item.y + dy, item.z + dz);
    return [p.x, p.y, rad * WS];
  });
  if (artStyle === "detail") for (const [x, y, rad] of list) leafBlob(x, y, rad + 1 / 3, OUTLINE);
  leafClusters(list);
}

// 반짝이는 전구: bulb1~bulb4가 시간에 따라 빨강·노랑·파랑·초록을 돌아가며 바뀜
const BULBS = ["bulbR", "bulbY", "bulbB", "bulbG"];
function twinkleColor(key) {
  const n = Number(key.slice(4)) || 0;
  return BULBS[(n + Math.floor(time * 1.5)) % BULBS.length];
}

// ver.세밀 외곽선: 가구 모양 전체를 1/3칸씩 상하좌우로 밀어 진한 색으로 먼저 칠하고,
// 그 위에 가구를 그리면 테두리만 남습니다.
const OUTLINE = "#3a2a24";
function drawItemOutline(item) {
  const u = 1 / RES;
  const shapes = [];
  for (const [dx, dy, dz, w, d, h] of partsOf(item)) {
    if (w < 0.05 || d < 0.05) continue; // 면에 붙인 얇은 무늬는 빼기
    const x = item.x + dx, y = item.y + dy, z = item.z + dz;
    shapes.push([
      [x, y, z + h], [x + w, y, z + h], [x + w, y, z],
      [x + w, y + d, z], [x, y + d, z], [x, y + d, z + h],
    ].map((q) => project(...q)));
  }
  for (const [ox, oy] of [[u, 0], [-u, 0], [0, u], [0, -u]]) {
    for (const pts of shapes) fillPoly(ctx, pts.map((p) => ({ x: p.x + ox, y: p.y + oy })), OUTLINE);
  }
}

// ---- 방 바꾸기 ---------------------------------------------------
function setRoom(id) {
  room = roomById(id) || ROOMS[0];
  if (typeof updateFloorBtn === "function") updateFloorBtn(); // 복층 방 꾸미기의 '1층만 보기' 버튼 (game-edit.js)
  setOrigin(room);
  applyStyle();
  // 직접 꾸민 배치가 있으면 그것을, 없으면 처음 배치를 씁니다.
  let placed = (save.layouts && save.layouts[room.id]) || room.layout;
  // 처음 한 번: 방에 원래 있던 창문·시계를 벽 장식으로 걸어 둠 (예전 저장 데이터도)
  save.decorDone = save.decorDone || {};
  const addDecor = !save.decorDone[room.id] && room.decor && room.decor.length;
  if (addDecor) placed = placed.concat(room.decor);
  items = placed.filter((p) => FURNITURE[p.id]).map(makeItem);
  const settled = settleItems();
  refreshItems();
  if ((addDecor || settled) && !visiting && ownsRoom()) {
    save.decorDone[room.id] = true;
    saveLayout({ auto: true }); // 앱을 열 때 하는 정리
  }
  if (typeof setEditing === "function") setEditing(editing);
  showRoomName();
  const moved = save.roomId !== room.id;
  save.roomId = room.id;
  Save.save(save, { auto: !moved });
  placeHeroInRoom();
  syncPets(true);
  for (const w of walkers.values()) placeWalker(w);
  updateLock();
}

// ---- 방 이름 ------------------------------------------------------
// 가진 방은 이름을 바꿀 수 있음 (아래 방 이름을 누름). save.roomNames { 방id: 이름 }, 비우면 원래 이름
const ROOM_NAME_MAX = 12;
function roomLabel(r = room) {
  const n = save.roomNames && save.roomNames[r.id];
  return n && ownsRoom(r) ? n : r.name;
}

function showRoomName() {
  const can = !visiting && ownsRoom();
  roomName.textContent = roomLabel();
  roomName.classList.toggle("editable", can);
  roomName.title = can ? "눌러서 방 이름 바꾸기" : "";
  if (can) { roomName.tabIndex = 0; roomName.setAttribute("role", "button"); }
  else { roomName.removeAttribute("tabindex"); roomName.removeAttribute("role"); }
}

function editRoomName() {
  if (visiting || !ownsRoom() || roomName.querySelector("input")) return;
  const r = room;
  const input = document.createElement("input");
  input.className = "room-name-input";
  input.maxLength = ROOM_NAME_MAX;
  input.value = roomLabel(r);
  input.placeholder = r.name;
  input.setAttribute("aria-label", "방 이름");
  let done = false;
  const finish = (ok) => {
    if (done) return;
    done = true;
    if (ok) {
      const name = cleanText(input.value).trim().slice(0, ROOM_NAME_MAX);
      save.roomNames = save.roomNames || {};
      const before = save.roomNames[r.id] || "";
      if (!name || name === r.name) delete save.roomNames[r.id];
      else save.roomNames[r.id] = name;
      if ((save.roomNames[r.id] || "") !== before) Save.save(save);
      if (!shopEl.hidden) renderShop();
    }
    showRoomName();
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    else if (e.key === "Escape") { e.preventDefault(); finish(false); }
    e.stopPropagation(); // 방 단축키 등이 먹지 않게
  });
  input.addEventListener("blur", () => finish(true));
  roomName.textContent = "";
  roomName.append(input);
  input.focus();
  input.select();
}
roomName.addEventListener("click", editRoomName);
roomName.addEventListener("keydown", (e) => {
  if ((e.key === "Enter" || e.key === " ") && e.target === roomName) { e.preventDefault(); editRoomName(); }
});

// 방마다 화면 가운데에 오도록 위치를 옮깁니다. (rooms.js의 offset)
function setOrigin(r) {
  viewOX = OX + ((r.offset && r.offset[0]) || 0);
  viewOY = OY + ((r.offset && r.offset[1]) || 0);
  WS = WORLD_SCALE;
  if (WS !== 1) {
    // 방 가운데가 같은 자리에 오도록 (가운데를 기준으로 줄임)
    const cx = (r.width || ROOM) / 2, cy = (r.depth || ROOM) / 2, cz = (r.wallHeight || 44) / 3;
    viewOX += (cx - cy) * (1 - WS);
    viewOY += ((cx + cy) / 2 - cz) * (1 - WS);
  }
  // 넓힌 방은 늘어난 만큼 위로 올려서 방 가운데가 그대로 화면 가운데에 오게
  const [gw, gd] = roomGrowAdd(r, growLevel(r));
  viewOX -= ((gw - gd) / 2) * WS;
  viewOY -= ((gw + gd) / 4) * WS;
}

// ---- 벽지 · 바닥 -------------------------------------------------
let previewStyle = null; // 상점 미리보기용으로 잠시 바꾸는 벽지·바닥
let previewGrow = null;  // 상점 미리보기용으로 잠시 바꾸는 방 넓이 단계

// 방을 넓힌 단계 (미리보기 중이면 미리보기 단계)
const growLevel = (r = room) => (previewGrow != null ? previewGrow : roomGrowLevel(r, save));

// 방에 적용된 벽지와 바닥
function currentStyle(r = room) {
  const chosen = (save.roomStyles && save.roomStyles[r.id]) || {};
  const pick = Object.assign({}, chosen, previewStyle || {});
  // 다른 방의 기본 벽지·바닥을 골라 두었던 예전 저장은 이 방 기본으로
  const ids = new Set(ROOMS.flatMap((o) => [o.wallpaper, o.floor]));
  if (ids.has(pick.wall) && pick.wall !== r.wallpaper) delete pick.wall;
  if (ids.has(pick.floor) && pick.floor !== r.floor) delete pick.floor;
  return {
    wall: WALLPAPERS.find((w) => w.id === pick.wall) || WALLPAPERS.find((w) => w.id === r.wallpaper),
    floor: FLOORS.find((f) => f.id === pick.floor) || FLOORS.find((f) => f.id === r.floor),
    stairs: STAIR_STYLES.find((s) => s.id === pick.stairs) || STAIR_STYLES[0], // 복층 방 계단 디자인
  };
}

function applyStyle() {
  const st = currentStyle();
  activeColors = Object.assign({}, room.colors, st.wall.colors, st.floor.colors);
  shadeCache = {};
}

function ownsStyle(style) {
  return style.price === 0 || save.ownedStyles.includes(style.id);
}

// ---- 방 잠금 -----------------------------------------------------
function ownsRoom(r = room) {
  return (!r.price && !r.points) || save.ownedRooms.includes(r.id);
}

const lockEl = byId("locked");
function updateLock() {
  const locked = !ownsRoom();
  lockEl.hidden = !locked;
  editBtn.disabled = locked;
  if (locked) {
    if (editing) setEditing(false);
    byId("lock-name").textContent = room.name;
    const btn = byId("lock-buy");
    if (room.points) {
      // 출석 상점에서 도장 포인트로 여는 방
      byId("lock-price").textContent = `출석 상점에서 도장 포인트 ${room.points}점으로 열 수 있어요`;
      btn.disabled = false;
      btn.textContent = "출석 상점";
      return;
    }
    byId("lock-price").textContent = `${room.price.toLocaleString()}코인으로 열 수 있어요`;
    btn.disabled = save.coins < room.price;
    btn.textContent = save.coins < room.price ? "코인 부족" : "열기";
  }
}

function buyRoom(r) {
  if (ownsRoom(r) || r.points || save.coins < r.price) return;
  save.coins -= r.price;
  save.ownedRooms.push(r.id);
  Save.save(save);
  updateCoins();
  setRoom(r.id);
  toast(`${r.name}이 열렸어요. 상점에서 가구를 사서 꾸며 보세요.`);
}

// 같은 방 개수 (원래 방 포함)와 다음에 살 추가 방 id (더 못 사면 null)
const roomCopyCount = (base) => (ownsRoom(base) ? 1 : 0) + save.ownedRooms.filter((id) => id.startsWith(base.id + "~")).length;
function nextCopyId(base) {
  if (!ownsRoom(base) || base.points) return null; // 출석 상점 방은 하나만
  for (let n = 2; n <= ROOM_COPY_MAX; n++) if (!save.ownedRooms.includes(`${base.id}~${n}`)) return `${base.id}~${n}`;
  return null;
}

// 가진 방을 하나 더 사기 (따로 꾸미는 방)
function buyRoomCopy(base) {
  const id = nextCopyId(base);
  const price = roomCopyPrice(base);
  if (!id || save.coins < price) return;
  save.coins -= price;
  save.ownedRooms.push(id);
  Save.save(save);
  updateCoins();
  setRoom(id);
  toast(`새 방(${room.name})이 생겼어요. 상점에서 가구를 사서 꾸며 보세요.`);
}

// 방 넓히기 (한 단계씩). 넓힌 방으로 가서 바로 보여 줌
function growRoom(r) {
  const lv = roomGrowLevel(r, save);
  const price = ROOM_GROW_PRICES[lv];
  if (visiting || !ownsRoom(r) || !canGrowRoom(r) || price == null || save.coins < price) return;
  save.coins -= price;
  // 원형 방은 가운데가 옮겨지므로 놓인 가구도 같이 옮겨서 벽과의 거리를 그대로 둠
  if (r.shape === "round" && save.layouts && save.layouts[r.id]) {
    const [gw, gd] = roomGrowAdd(r, 1);
    save.layouts[r.id] = save.layouts[r.id].map((p) => Object.assign({}, p, { x: p.x + gw / 2, y: p.y + gd / 2 }));
  }
  save.roomSizes = Object.assign({}, save.roomSizes, { [r.id]: lv + 1 });
  Save.save(save);
  updateCoins();
  setRoom(r.id);
  const name = roomLabel(r), c = name.charCodeAt(name.length - 1);
  const josa = c < 0xac00 || c > 0xd7a3 ? "이(가)" : (c - 0xac00) % 28 ? "이" : "가";
  toast(`${name}${josa} 넓어졌어요. 놓은 가구는 그대로예요.`);
}

// 위에 올린 작은 물건을 받침 가구의 윗면 높이에 맞춥니다.
// (가구 높이를 바꾼 뒤 예전 저장 데이터의 물건이 뜨거나 묻히지 않게) 바뀐 게 있으면 true
function settleItems() {
  let changed = false;
  for (const it of items) {
    if (it.type || !it.small || it.z <= 0) continue;
    const base = items.find((o) => o !== it && !o.type && !o.small && o.surface && o.z === 0 && centerOn(it, o));
    if (!base || it.z === base.surface) continue;
    it.z = base.surface;
    changed = true;
  }
  return changed;
}

// 조명은 하나씩 따로 켜고 끕니다. (off가 정해지지 않은 예전 조명은 예전 전체 스위치를 따름)
function isLit(item) {
  if (!item.light) return false;
  return typeof item.off === "boolean" ? !item.off : save.lampOn !== false;
}

// 조명을 켜고 끈 시간대 표시 (예: "2026-11-16 밤"). 같은 시간대에는 캐릭터가 다시 건드리지 않음
function lightPeriod() {
  const d = now(), h = hourNow();
  const night = phaseOf(h) === "night" || phaseOf(h) === "evening";
  if (night && h < 12) d.setDate(d.getDate() - 1); // 새벽은 전날 밤으로
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${night ? "밤" : "낮"}`;
}

function toggleLight(item, auto = false) {
  item.off = isLit(item);
  item.lightAt = lightPeriod(); // 사람이든 캐릭터든 이 시간대에 이미 만졌음
  saveLayout({ auto }); // 캐릭터가 켜고 끈 것은 자동 저장
}

// ---- 빨래 ---------------------------------------------------------
// busyAt: 세탁기는 돌리기 시작한 시각, 건조대는 빨래를 넌 시각 (없으면 빈 세탁기·빈 건조대)
const WASH_MS = 90 * 1000;      // 세탁기가 돌아가는 시간
const DRY_MS = 20 * 60 * 1000;  // 빨래가 마르는 시간
const isWasher = (item) => item.use === "wash";
const isRack = (item) => item.use === "hang";
const washing = (item) => isWasher(item) && !!item.busyAt && Date.now() - item.busyAt < WASH_MS;
const washDone = (item) => isWasher(item) && !!item.busyAt && !washing(item); // 다 됐고 아직 널지 않은 빨래

// 그림을 바꿔 그릴 때인지 (세탁기가 돌아가는 중, 건조대에 빨래가 널려 있음)
function laundryOn(item) {
  return washing(item) || (isRack(item) && !!item.busyAt);
}

// 캐릭터가 지금 할 빨래 일. 할 일이 없으면 null
// 빨래 넣기(wash) → 다 되면 널기(hang) → 마르면 걷기(fold). 세탁기나 건조대만 있어도 저마다 움직임
function laundryAct(item) {
  const racks = items.filter(isRack), washers = items.filter(isWasher);
  if (isWasher(item)) {
    if (washing(item)) return null;
    if (!racks.length) return "wash";
    return !item.busyAt && racks.some((r) => !r.busyAt) ? "wash" : null; // 널 자리가 있을 때만 돌림
  }
  if (item.busyAt) return Date.now() - item.busyAt >= DRY_MS ? "fold" : null;
  return !washers.length || washers.some(washDone) ? "hang" : null;
}

// 빨래 일을 마침 (auto: 캐릭터가 한 일이면 자동 저장)
function finishLaundry(item, act, auto = false) {
  if (act === "hang") {
    const w = items.find(washDone);
    if (w) w.busyAt = undefined; // 세탁기에서 꺼낸 빨래
  }
  item.busyAt = act === "fold" ? undefined : Date.now();
  saveLayout({ auto });
}

// 사람이 눌렀을 때: 세탁기는 돌리기(돌아가는 중에는 그대로), 건조대는 널기·걷기
function tapLaundry(item) {
  if (isWasher(item)) { if (!washing(item)) finishLaundry(item, "wash"); }
  else finishLaundry(item, item.busyAt ? "fold" : "hang");
}

function makeItem(p) {
  const f = FURNITURE[p.id];
  const wall = f.type === "wall";
  const rot = wall ? 0 : p.rot != null ? p.rot : p.flip ? 1 : 0; // 예전 저장은 flip
  // 문(floorWall)은 예전 저장도 바닥으로
  return Object.assign({}, f, { id: p.id, x: p.x, y: p.y, z: f.floorWall ? 0 : p.z, flip: wall && !!p.flip, rot, closed: !!p.closed, off: p.off, lightAt: p.lightAt, busyAt: p.busyAt });
}

function refreshItems() {
  floorItems = items.filter((f) => f.type === "floor");
  wallItems = items.filter((f) => f.type === "wall");
  objects = items.filter((f) => !f.type);
  blockers = objects.filter((f) => f.z === 0).map(footprint);
  loftBlockers = loftOf() ? objects.filter((f) => Math.abs(f.z - loftOf().z) < 0.01).map(footprint) : [];
  const sr = stairsRect(); // 복층 방의 계단도 1층에서는 지나갈 수 없는 곳
  if (sr) blockers.push(sr);
}

// 지금 방의 배치를 저장할 모양으로 (저장, 되돌리기에서 씀)
function layoutData() {
  return items.map((f) => ({
    id: f.id, x: f.x, y: f.y, z: f.z,
    flip: (f.type === "wall" && f.flip) || undefined,
    rot: rotOf(f) || undefined,
    closed: f.closed || undefined,
    off: typeof f.off === "boolean" ? f.off : undefined, // 조명 켜짐·꺼짐
    lightAt: f.lightAt || undefined,                      // 조명을 마지막으로 만진 시간대
    busyAt: f.busyAt || undefined,                        // 세탁기를 돌린 시각, 빨래를 넌 시각
  }));
}

function saveLayout(opts) {
  save.layouts = save.layouts || {};
  save.layouts[room.id] = layoutData();
  if (typeof noteLayoutChange === "function") noteLayoutChange(opts); // 꾸미기 중이면 되돌리기 기록 (game-edit.js)
  Save.save(save, opts);
}

function changeRoom(step) {
  const list = roomList(save.ownedRooms);
  const i = list.indexOf(room);
  setRoom(list[(i + step + list.length) % list.length].id);
}

byId("room-prev").addEventListener("click", () => changeRoom(-1));
byId("room-next").addEventListener("click", () => changeRoom(1));

// ---- 방 모양 -----------------------------------------------------
// 넓힌 방은 단계마다 길어짐 (rooms.js의 roomGrowAdd)
const RW = () => (room.width || ROOM) + roomGrowAdd(room, growLevel())[0]; // 바닥 가로 길이 (x 방향)
const RD = () => (room.depth || ROOM) + roomGrowAdd(room, growLevel())[1]; // 바닥 세로 길이 (y 방향)
const RC = () => RW() / 2;             // 원형 방의 중심 위치이자 반지름 (넓히면 커짐)

// L자 방: 바닥 앞쪽 오른편 모서리를 notch [가로, 세로]만큼 잘라 낸 방 (rooms.js의 notch)
// 잘린 곳의 안쪽 모서리 [x, y]. 잘린 곳이 없으면 null
function notchCorner() {
  if (room.shape !== "box" || !room.notch) return null;
  return [RW() - room.notch[0], RD() - room.notch[1]];
}

// 바닥 안쪽인지 (m: 가장자리에서 띄울 거리)
function insideFloor(x, y, m = 0) {
  if (room.shape === "round") return Math.hypot(x - RC(), y - RC()) <= RC() - m;
  const nc = notchCorner();
  if (nc && x > nc[0] - m && y > nc[1] - m) return false;
  return x >= m && y >= m && x <= RW() - m && y <= RD() - m;
}

// 바닥 테두리 점들
function floorOutline() {
  if (room.shape === "round") {
    const pts = [];
    for (let i = 0; i < 48; i++) {
      const t = (i / 48) * Math.PI * 2;
      pts.push([RC() + Math.cos(t) * RC(), RC() + Math.sin(t) * RC(), 0]);
    }
    return pts;
  }
  const nc = notchCorner();
  if (nc) return [[0, 0, 0], [RW(), 0, 0], [RW(), nc[1], 0], [nc[0], nc[1], 0], [nc[0], RD(), 0], [0, RD(), 0]];
  return [[0, 0, 0], [RW(), 0, 0], [RW(), RD(), 0], [0, RD(), 0]];
}

// 다락방 지붕 높이 (y 위치에 따라)
function roofZ(y) {
  const k = room.kneeHeight, p = room.peakHeight, half = RD() / 2;
  const t = y <= half ? y / half : (RD() - y) / half;
  return k + (p - k) * t;
}

function leftWallTop(y) {
  return room.shape === "attic" ? roofZ(y) : room.wallHeight;
}

function rightWallTop() {
  return room.shape === "attic" ? room.kneeHeight : room.wallHeight;
}

// ---- 벽면 --------------------------------------------------------
// 벽 위의 위치를 (a: 벽을 따라간 거리, z: 높이)로 나타냅니다.
//   "left"  : 왼쪽 벽 (x = 0), a = y
//   "right" : 오른쪽 벽 (y = 0), a = x
//   "round" : 원형 방의 둥근 벽, a = 왼쪽 끝부터 잰 둘레 길이
const ROUND_START = Math.PI * 0.75;  // 둥근 벽이 시작하는 각도 (왼쪽 끝)
const ROUND_LEN = () => Math.PI * RC(); // 둥근 벽 길이 (반원)

function roundPoint(a, z, r = RC()) {
  const t = ROUND_START + a / RC();
  return [RC() + Math.cos(t) * r, RC() + Math.sin(t) * r, z];
}

function surfacePoint(wall, a, z) {
  if (wall === "right") return [a, 0, z];
  if (wall === "round") return roundPoint(a, z, RC() - 0.05);
  return [0, a, z];
}

function wallLength(wall) {
  if (wall === "right") return RW();
  if (wall === "round") return ROUND_LEN();
  return RD();
}

function wallTopAt(wall, a) {
  if (wall === "left") return leftWallTop(a);
  if (wall === "right") return rightWallTop();
  return room.wallHeight;
}

function wallsOfRoom() {
  return room.shape === "round" ? ["round"] : ["left", "right"];
}

// 벽 위의 사각형 (벽 높이를 넘는 부분은 잘라냄, 둥근 벽은 잘게 나눠 그림)
function surfaceRect(wall, a1, a2, z1, z2, color) {
  if (a2 <= a1) return;
  let step = a2 - a1;
  if (wall === "round") step = 2;
  else if (wall === "left" && room.shape === "attic") step = 4;
  for (let a = a1; a < a2 - 1e-6; a += step) {
    const b = Math.min(a2, a + step);
    const t1 = Math.min(z2, wallTopAt(wall, a)), t2 = Math.min(z2, wallTopAt(wall, b));
    if (t1 <= z1 && t2 <= z1) continue;
    poly([
      surfacePoint(wall, a, z1), surfacePoint(wall, b, z1),
      surfacePoint(wall, b, Math.max(z1, t2)), surfacePoint(wall, a, Math.max(z1, t1)),
    ], color);
  }
}

// 예전 이름 (왼쪽·오른쪽 벽 전용)
function wallLeftRect(y1, y2, z1, z2, color) { surfaceRect("left", y1, y2, z1, z2, color); }
function wallRightRect(x1, x2, z1, z2, color) { surfaceRect("right", x1, x2, z1, z2, color); }

// ---- 방 바깥 (rooms.js의 outside) ----------------------------------
// 방보다 먼저 그려서, 방에 가려지지 않는 곳(방 아래, 벽 뒤와 옆)만 보임
function drawOutside() {
  if (room.outside === "tree") drawTreeOutside();
}

// 화면 도트 단위로 채운 동그라미 (ver.세밀은 1/3 도트 단위로 더 둥글게)
function leafBlob(cx, cy, r, color) {
  const step = artStyle === "detail" ? 1 / 3 : 1;
  ctx.fillStyle = colorOf(color);
  for (let dy = -r; dy <= r; dy += step) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)) / step) * step;
    ctx.fillRect(Math.round((cx - half) / step) * step, Math.round((cy + dy) / step) * step, half * 2 + step, step);
  }
}

// 나뭇잎 덩어리들: 모두의 어두운 바탕 → 가운데 잎 → 밝은 잎 순서로 그려서 하나로 이어진 잎처럼
// list: [화면 x, 화면 y, 반지름]
function leafClusters(list) {
  for (const [x, y, r] of list) leafBlob(x, y, r, "leafDark");
  for (const [x, y, r] of list) leafBlob(x - r * 0.15, y - r * 0.2, r * 0.78, "leaf");
  for (const [x, y, r] of list) leafBlob(x - r * 0.3, y - r * 0.45, r * 0.4, "leafLight");
}

// 굵은 가지 (화면 도트 단위 선)
function branchLine(x1, y1, x2, y2, width) {
  const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
    ctx.fillStyle = colorOf("bark");
    ctx.fillRect(Math.round(x - width / 2), Math.round(y), width, 1);
    ctx.fillStyle = colorOf("barkDark");
    ctx.fillRect(Math.round(x - width / 2), Math.round(y) + 1, width, 1);
  }
}

// 나무 위 아지트: 방 아래 굵은 줄기, 두 갈래 가지, 벽 뒤와 옆의 나뭇잎
function drawTreeOutside() {
  const w = RW(), d = RD(), wh = room.wallHeight;
  const mid = project(w / 2, d / 2, -5), left = project(0, d, -5), right = project(w, 0, -5), front = project(w, d, -5);
  const back = project(0, 0, wh), topL = project(0, d, wh), topR = project(w, 0, wh);
  // 줄기 (방 아래에서 화면 끝까지, 아래로 갈수록 조금 넓게)
  const tw = 14;
  for (let y = Math.floor(mid.y); y < H; y++) {
    const spread = Math.max(0, y - front.y - 6) * 0.25;
    const x1 = Math.round(mid.x - tw / 2 - spread), x2 = Math.round(mid.x + tw / 2 + spread);
    ctx.fillStyle = colorOf("bark");
    ctx.fillRect(x1, y, Math.round(mid.x) - x1, 1);
    ctx.fillStyle = colorOf("barkDark");
    ctx.fillRect(Math.round(mid.x), y, x2 - Math.round(mid.x), 1);
  }
  // 나무껍질 무늬
  ctx.fillStyle = colorOf("barkDark");
  for (const [dx, y0, len] of [[-4, 6, 7], [-1, 16, 6], [-5, 24, 5]]) ctx.fillRect(Math.round(mid.x + dx), Math.round(front.y + y0), 1, len);
  // 방을 받치는 두 갈래 가지와 끝의 작은 잎
  branchLine(mid.x - 3, front.y + 12, left.x + 14, left.y - 2, 4);
  branchLine(mid.x + 3, front.y + 12, right.x - 14, right.y - 2, 4);
  leafClusters([[left.x + 6, left.y + 4, 6], [left.x + 1, left.y - 2, 5]]);
  leafClusters([[right.x - 6, right.y + 4, 6], [right.x - 1, right.y - 2, 5]]);
  // 벽 위를 따라 이어진 나뭇잎 (벽에 가려지고 위와 옆만 보임)
  const canopy = [];
  const along = (p, q, n, lift) => {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      canopy.push([p.x + (q.x - p.x) * t, p.y + (q.y - p.y) * t - lift * Math.sin(t * Math.PI) - 2, 8 + ((i * 5) % 3) * 2]);
    }
  };
  along(topL, back, 6, 6);
  along(back, topR, 6, 6);
  canopy.push([back.x, back.y - 6, 13]);
  // 양옆으로 늘어진 잎
  for (const [p, sx] of [[topL, -1], [topR, 1]]) {
    canopy.push([p.x + sx * 3, p.y + 6, 9], [p.x + sx * 2, p.y + 16, 7], [p.x + sx * 1, (p.y + (sx < 0 ? left : right).y) / 2 + 12, 6]);
  }
  leafClusters(canopy);
}

// 방 바깥 중 방 앞에 그리는 것 (바닥 다음, 가구 전에): 나무 위 아지트의 바닥 문과 아래로 내려가는 사다리
// room.ladder: 사다리 위치 (방 앞 왼쪽 가장자리를 따라 x). 사다리 폭은 LADDER_W
const LADDER_W = 8;
function drawOutsideFront() {
  if (room.ladder == null) return;
  const d = RD(), x1 = room.ladder, x2 = x1 + LADDER_W;
  // 바닥 문 (닫힌 뚜껑과 손잡이)
  box(x1 - 1, d - 8, 0, LADDER_W + 2, 8, 0.01, "floorEdge");
  box(x1, d - 7, 0, LADDER_W, 6, 0.01, "floorLine");
  for (let y = d - 6; y < d - 1; y += 2) line([x1, y, 0], [x2, y, 0], "floorEdge");
  box(x1 + LADDER_W / 2 - 1, d - 4.5, 0, 2, 1, 0.5, "metal");
  // 사다리: 바닥 가장자리에 걸려 방 아래로 늘어짐 (화면 아래 방향)
  const top1 = project(x1 + 1, d, -1), top2 = project(x2 - 1, d, -1), len = 40;
  const rail = (p) => {
    ctx.fillStyle = colorOf("wood");
    ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, len);
    ctx.fillStyle = colorOf("woodDark");
    ctx.fillRect(Math.round(p.x), Math.round(p.y) - 1, 1, len);
  };
  // 가로대 (기울어진 바닥 가장자리를 따라 비스듬히)
  for (let k = 4; k < len - 1; k += 5) {
    const n = Math.ceil(top2.x - top1.x);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      ctx.fillStyle = colorOf("wood");
      ctx.fillRect(Math.round(top1.x + (top2.x - top1.x) * t), Math.round(top1.y + (top2.y - top1.y) * t + k), 1, 1);
      ctx.fillStyle = colorOf("woodDark");
      ctx.fillRect(Math.round(top1.x + (top2.x - top1.x) * t), Math.round(top1.y + (top2.y - top1.y) * t + k) + 1, 1, 1);
    }
  }
  rail(top1);
  rail(top2);
  // 바닥 가장자리에 거는 고리
  box(x1 + 0.5, d - 1, 0, 1, 1.5, 0.8, "woodDark");
  box(x2 - 1.5, d - 1, 0, 1, 1.5, 0.8, "woodDark");
}

// 바닥 문 자리 (가구를 놓지 않음)
function hatchRect() {
  return room.ladder == null ? null : { x: room.ladder - 1, y: RD() - 8, w: LADDER_W + 2, d: 8 };
}

// 창밖 나뭇잎 (나무 위 아지트): 위에서 늘어진 잎과 아래 구석의 잎, 바람에 조금 흔들림
function drawWindowLeaves(win, phase, aMin, aMax, zMin, zMax) {
  const [dark, light] = phase === "night" ? ["#1f2c33", "#2a3b40"]
    : phase === "evening" ? ["#5f6a45", "#7a8452"] : ["#5d8f4a", "#7fb062"];
  const h = zMax - zMin, span = aMax - aMin;
  for (let a = Math.floor(aMin); a < aMax; a++) {
    const sway = 0.02 * Math.sin(time * 1.2 + a * 0.3);
    const hang = h * (0.14 + 0.08 * Math.sin(a * 0.9) + 0.05 * Math.sin(a * 2.3 + 1) + sway);
    skyRect(win, a, a + 1, zMax - hang, zMax, dark);
    skyRect(win, a, a + 1, zMax - hang * 0.55, zMax, light);
    const corner = h * 0.32 * (1 - (a - aMin) / (span * 0.45));
    if (corner > 0) skyRect(win, a, a + 1, zMin, zMin + corner * (0.85 + 0.15 * Math.sin(a * 1.7)), dark);
  }
}

// ---- 방 껍데기 (벽, 바닥) ----------------------------------------
function drawShell() {
  if (room.shape === "attic") drawAtticShell();
  else if (room.shape === "round") drawRoundShell();
  else {
    if (room.shape === "train") drawTrainUnder();
    drawBoxShell();
  }
}

// 방 앞쪽에 그리는 것 (가구보다 나중에)
function drawFront() {
  if (room.shape === "attic") drawAtticFront();
  if (room.shape === "train") drawTrainCeiling();
}

function drawBoxShell() {
  const wh = room.wallHeight, w = RW(), d = RD();
  box(-4, -4, -5, 4, d + 4, wh + 5, { top: "wallTop", left: "wallEdge", right: "wallLeft" });
  box(0, -4, -5, w, 4, wh + 5, { top: "wallTop", left: "wallRight", right: "wallEdge" });
  const nc = notchCorner();
  if (nc) {
    // L자 방: 뒤쪽 넓은 바닥을 먼저, 앞으로 튀어나온 왼쪽 바닥을 나중에 그림
    box(0, 0, -5, w, nc[1], 5, { top: "floor", left: "floorEdge", right: "floorEdge" });
    box(0, nc[1], -5, nc[0], d - nc[1], 5, { top: "floor", left: "floorEdge", right: "floorEdge" });
  } else {
    box(0, 0, -5, w, d, 5, { top: "floor", left: "floorEdge", right: "floorEdge" });
  }
}

function drawRoundShell() {
  const h = room.wallHeight, n = 48;
  // 둥근 벽 (왼쪽에서 오른쪽으로 갈수록 조금씩 어두워짐)
  for (let i = 0; i < n; i++) {
    const a = (ROUND_LEN() * i) / n, b = (ROUND_LEN() * (i + 1)) / n;
    poly([roundPoint(a, -5), roundPoint(b, -5), roundPoint(b, h), roundPoint(a, h)],
      mixColor(colorOf("wallLeft"), colorOf("wallRight"), i / (n - 1)));
    poly([roundPoint(a, h), roundPoint(b, h), roundPoint(b, h, RC() + 4), roundPoint(a, h, RC() + 4)], "wallTop");
  }
  for (const a of [0, ROUND_LEN()]) {
    poly([roundPoint(a, -5), roundPoint(a, -5, RC() + 4), roundPoint(a, h, RC() + 4), roundPoint(a, h)], "wallEdge");
  }
  // 바닥 앞쪽 두께와 윗면
  for (let i = 0; i < n; i++) {
    const t1 = ROUND_START + Math.PI + (Math.PI * i) / n, t2 = ROUND_START + Math.PI + (Math.PI * (i + 1)) / n;
    const p = (t, z) => [RC() + Math.cos(t) * RC(), RC() + Math.sin(t) * RC(), z];
    poly([p(t1, 0), p(t2, 0), p(t2, -5), p(t1, -5)], "floorEdge");
  }
  poly(floorOutline(), "floor");
}

function drawAtticShell() {
  const k = room.kneeHeight, p = room.peakHeight, w = RW(), d = RD(), half = d / 2, end = w + 2;

  // 박공벽(왼쪽 삼각 벽): 윗면 테두리, 앞쪽 단면, 안쪽 면
  quad([-4, 0, k], [0, 0, k], [0, half, p], [-4, half, p], "wallTop");
  quad([-4, half, p], [0, half, p], [0, d, k], [-4, d, k], "wallTop");
  quad([-4, d, -5], [0, d, -5], [0, d, k], [-4, d, k], "wallEdge");
  poly([[0, 0, -5], [0, 0, k], [0, half, p], [0, d, k], [0, d, -5]], "wallLeft");

  // 낮은 벽(오른쪽)과 지붕 안쪽
  box(0, -4, -5, w, 4, k + 5, { top: "roofEdge", left: "wallRight", right: "wallEdge" });
  quad([0, 0, k], [end, 0, k], [end, half, p], [0, half, p], "roofInner");
  for (let i = 1; i < 6; i++) {
    const y = (half * i) / 6;
    line([0, y, roofZ(y)], [end, y, roofZ(y)], "roofLine");
  }

  // 바닥
  box(0, 0, -5, w, d, 5, { top: "floor", left: "floorEdge", right: "floorEdge" });
}

// 지붕 끝 단면 (방 앞쪽을 가리지 않도록 뒤쪽 지붕만 그립니다)
function drawAtticFront() {
  const k = room.kneeHeight, p = room.peakHeight, half = RD() / 2, end = RW() + 2, t = 4;
  const len = Math.hypot(half, p - k);
  const ny = ((p - k) / len) * t, nz = (half / len) * t;
  quad([0, half, p], [end, half, p], [end, half - ny, p + nz], [0, half - ny, p + nz], "roofTop");
  quad([end, 0, k], [end, -ny, k + nz], [end, half - ny, p + nz], [end, half, p], "roofEdge");
}

// 기차: 레일, 차체 아래, 바퀴
function drawTrainUnder() {
  const w = RW(), d = RD();
  for (let x = -10; x < w + 12; x += 6) box(x, -3, -16, 2.5, d + 6, 1, "tie");
  box(-12, 3, -15, w + 26, 1.5, 1.5, "rail");
  box(-12, d - 4.5, -15, w + 26, 1.5, 1.5, "rail");
  box(6, 4, -12, w - 12, d - 8, 7, "underbody");
  for (const cx of [12, 20, w - 20, w - 12]) {
    const pts = [];
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2;
      pts.push([cx + Math.cos(t) * 3.5, d - 3.9, -11 + Math.sin(t) * 3.5]);
    }
    poly(pts, "wheel");
  }
}

// 기차: 둥근 천장 (뒤쪽 벽 위로 휘어지는 부분만)
function drawTrainCeiling() {
  const w = RW() + 2, h = room.wallHeight, n = 6;
  const arc = (i, grow = 0) => {
    const t = (i / n) * (Math.PI / 2);
    return [10 - (10 + grow) * Math.cos(t), h + (7 + grow) * Math.sin(t)];
  };
  for (let i = 0; i < n; i++) {
    const [y1, z1] = arc(i), [y2, z2] = arc(i + 1);
    quad([0, y1, z1], [w, y1, z1], [w, y2, z2], [0, y2, z2], shadeOf("ceiling", -0.03 * (n - i)));
  }
  const cap = [];
  for (let i = 0; i <= n; i++) cap.push([w, ...arc(i)]);
  for (let i = n; i >= 0; i--) cap.push([w, ...arc(i, 3)]);
  poly(cap, "wallTop");
}

// 기차: 끝 벽의 문
function drawTrainDoor() {
  surfaceRect("left", 8, 20, 0, 28, "woodDark");
  surfaceRect("left", 9, 19, 1, 27, "door");
  surfaceRect("left", 11, 17, 16, 24, "doorGlass");
  surfaceRect("left", 16, 17.5, 12, 13, "metal");
}

// ---- 벽과 바닥 무늬 ----------------------------------------------
function drawWallPattern() {
  const pattern = currentStyle().wall.pattern;
  const zMax = room.peakHeight || room.wallHeight;
  for (const wall of wallsOfRoom()) {
    const len = wallLength(wall);
    const top = (a) => wallTopAt(wall, a);
    const pt = (a, z) => surfacePoint(wall, a, z);
    if (pattern === "dots") {
      for (let a = 4; a < len; a += 6) {
        for (let z = 6; z < top(a) - 2; z += 6) dot(...pt(a, z), "wallDot");
      }
    } else if (pattern === "stripes") {
      for (let a = 2; a < len; a += 6) surfaceRect(wall, a, a + 2, 0, 99, "wallDot");
    } else if (pattern === "planks") {
      for (let a = 6; a < len; a += 6) line(pt(a, 0), pt(a, top(a)), "wallDot");
    } else if (pattern === "beams") {
      // 나무 기둥과 가로 들보 (들보는 벽이 충분히 높은 곳에만)
      const posts = [0, len - 2];
      if (len > 50) posts.push(len / 2 - 1);
      for (const a of posts) surfaceRect(wall, a, a + 2, 0, 99, "wallDot");
      for (let a = 0; a < len; a += 2) {
        const b = Math.min(len, a + 2);
        if (top(a) >= 34 && top(b) >= 34) surfaceRect(wall, a, b, 32, 34, "wallDot");
      }
    } else if (pattern === "panel") {
      // 아래쪽 나무 판넬
      surfaceRect(wall, 0, len, 0, 12, "wallDot");
      for (let a = 8; a < len; a += 8) surfaceRect(wall, a - 0.5, a, 2, 11, "woodDark");
      surfaceRect(wall, 0, len, 12, 13, "woodDark");
    } else if (pattern === "bricks") {
      for (let z = 4, row = 0; z < zMax; z += 4, row++) {
        for (let a = 0; a < len; a += 0.5) if (z < top(a)) dot(...pt(a, z), "wallDot");
        for (let a = row % 2 ? 4 : 0; a < len; a += 8) if (z < top(a)) line(pt(a, z - 4), pt(a, z), "wallDot");
      }
    } else if (pattern === "logs") {
      drawLogWall(wall, len, top(len / 2));
    } else if (pattern === "hearts") {
      // 인형의 집: 위는 작은 하트(엇갈려 줄지음), 아래는 흰 판넬과 몰딩
      for (let z = 17, row = 0; z < zMax - 5; z += 9, row++) {
        for (let a = row % 2 ? 7 : 2; a < len - 5; a += 10) {
          if (z + 5 <= top(a) && z + 5 <= top(a + 5)) drawWallHeart(wall, a, z);
        }
      }
      surfaceRect(wall, 0, len, 0, 12, "wallPanel");
      for (let a = 8; a < len; a += 8) surfaceRect(wall, a - 0.5, a, 2, 11, "wallTrim");
      surfaceRect(wall, 0, len, 12, 13, "wallTrim");
    } else if (pattern === "candy") {
      // 과자의 집: 두 가지 색 캔디 줄무늬, 위쪽은 하얀 크림이 흘러내린 테두리
      for (let a = 1, i = 0; a < len; a += 4, i++) surfaceRect(wall, a, a + 2, 0, 99, i % 2 ? "wallDot2" : "wallDot");
      for (let a = 0; a < len; a += 1) {
        const drip = [3, 4, 3, 2, 2, 3, 5, 4, 2, 2][Math.floor(a) % 10];
        surfaceRect(wall, a, a + 1, top(a) - drip, 99, "wallCream");
      }
    }
    if (pattern !== "panel" && pattern !== "logs" && pattern !== "hearts") surfaceRect(wall, 0, len, 0, 3, "baseboard");
  }
  if (room.shape === "train") drawTrainDoor();
}

// 벽의 작은 하트 (가로 5칸 × 세로 5칸, a·z는 왼쪽 아래)
const WALL_HEART = [".X.X.", "XXXXX", "XXXXX", ".XXX.", "..X.."];
function drawWallHeart(wall, a, z) {
  WALL_HEART.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === "X") surfaceRect(wall, a + c, a + c + 1, z + 4 - r, z + 5 - r, "wallDot");
    }
  });
}

// 통나무 벽 (네모난 방용): 가로로 쌓은 둥근 통나무, 통나무 사이 틈, 안쪽 모서리에 통나무 끝(나이테)
const LOG_H = 6; // 통나무 하나의 굵기
function drawLogWall(wall, len, zTop) {
  const base = colorOf(wall === "left" ? "wallLeft" : "wallRight");
  const gap = colorOf("wallDot");
  const light = mixHex(base, "#ffe2b8", 0.28), shade = mixHex(base, gap, 0.35), grain = mixHex(base, gap, 0.2);
  if (artStyle !== "detail") {
    // ver.하찮: 1칸 단위라 굵은 띠로만 (가는 줄과 나뭇결은 점선처럼 보임)
    for (let z0 = 0; z0 < zTop; z0 += LOG_H) {
      surfaceRect(wall, 0, len, z0, z0 + 2, shade);
      surfaceRect(wall, 0, len, z0, z0 + 1, gap);
      if (z0 + 4 < zTop) surfaceRect(wall, 0, len, z0 + 3, Math.min(zTop, z0 + 5), light);
    }
    return;
  }
  for (let z0 = 0, row = 0; z0 < zTop; z0 += LOG_H, row++) {
    const z1 = Math.min(zTop, z0 + LOG_H);
    surfaceRect(wall, 0, len, z0, Math.min(z1, z0 + 1.67), shade);              // 아래쪽 그늘 (둥근 통나무 밑면)
    if (z0 + 3.67 < z1) surfaceRect(wall, 0, len, z0 + 3.67, Math.min(z1, z0 + 5), light); // 위쪽 빛
    for (let a = 3 + ((row * 7) % 11); a < len - 2; a += 13) {
      if (z0 + 3 < z1) surfaceRect(wall, a, a + 3, z0 + 2.67, z0 + 3, grain);   // 나뭇결
    }
    surfaceRect(wall, 0, len, z0, z0 + 0.67, gap);                               // 통나무 사이 틈
  }
  // 오른쪽 벽 통나무의 끝이 왼쪽 벽 안쪽 모서리에 보임
  if (wall === "left") for (let z0 = 0; z0 + LOG_H <= zTop + 0.5; z0 += LOG_H) drawLogEnd(wall, 3, z0 + LOG_H / 2 + 0.33, 2.9);
}

// 통나무 끝 단면: 테두리, 나이테, 가운데
function drawLogEnd(wall, ca, cz, r) {
  const step = artStyle === "detail" ? 1 / RES : 1;
  const rings = [[r, colorOf("wallDot")], [r - 0.67, "#e2ab6a"], [r * 0.62, "#c98a4e"], [r * 0.62 - 0.67, "#e9b97c"], [0.67, "#b8783f"]];
  for (const [rr, color] of rings) {
    for (let z = cz - rr; z < cz + rr; z += step) {
      const dz = z + step / 2 - cz;
      if (Math.abs(dz) >= rr) continue;
      const w = Math.sqrt(rr * rr - dz * dz);
      surfaceRect(wall, ca - w, ca + w, z, z + step, color);
    }
  }
}

function drawFloorPattern() {
  const pattern = currentStyle().floor.pattern;
  const w = RW(), d = RD();
  // 바닥 모양 밖으로 무늬가 넘치지 않게
  ctx.save();
  ctx.beginPath();
  floorOutline().forEach((q, i) => {
    const p = project(...q);
    if (i) ctx.lineTo(p.x, p.y);
    else ctx.moveTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.clip();

  if (pattern === "tatami") {
    // 다다미 4장 + 2장씩 엇갈린 배치 (64칸 기준 배치를 바닥 크기에 맞게 늘림)
    const sx = w / 64, sy = d / 64;
    const mats = [
      [0, 0, 32, 16], [0, 16, 32, 16],
      [32, 0, 16, 32], [48, 0, 16, 32],
      [0, 32, 16, 32], [16, 32, 16, 32],
      [32, 32, 32, 16], [32, 48, 32, 16],
    ].map(([x, y, mw, md]) => [x * sx, y * sy, mw * sx, md * sy]);
    for (const [x, y, mw, md] of mats) {
      quad([x, y, 0], [x + mw, y, 0], [x + mw, y + md, 0], [x, y + md, 0], "tatami");
      // 짚 무늬
      if (mw > md) for (let yy = y + 2; yy < y + md - 1; yy += 2) line([x + 1, yy, 0], [x + mw - 1, yy, 0], "tatamiLine");
      else for (let xx = x + 2; xx < x + mw - 1; xx += 2) line([xx, y + 1, 0], [xx, y + md - 1, 0], "tatamiLine");
      // 긴 쪽 테두리
      if (mw > md) {
        line([x, y, 0], [x + mw, y, 0], "tatamiEdge");
        line([x, y + md - 0.5, 0], [x + mw, y + md - 0.5, 0], "tatamiEdge");
      } else {
        line([x, y, 0], [x, y + md, 0], "tatamiEdge");
        line([x + mw - 0.5, y, 0], [x + mw - 0.5, y + md, 0], "tatamiEdge");
      }
    }
  } else if (pattern === "tile") {
    // 체크 타일
    for (let x = 0; x < w; x += 8) {
      for (let y = 0; y < d; y += 8) {
        if ((x + y) / 8 % 2) quad([x, y, 0], [x + 8, y, 0], [x + 8, y + 8, 0], [x, y + 8, 0], "floorLine");
      }
    }
  } else if (pattern === "planks") {
    // 넓은 판자: 이음매 없이 길게, 판자마다 옅은 나뭇결
    const light = mixHex(colorOf("floor"), "#ffffff", 0.12);
    for (let y = 9, row = 0; y < d; y += 9, row++) {
      line([0, y, 0], [w, y, 0], "floorLine");
      for (let x = 4 + ((row * 11) % 17); x < w - 4; x += 19) line([x, y - 5, 0], [x + 6, y - 5, 0], light);
    }
  } else if (pattern === "waffle") {
    // 과자의 집: 와플 격자 (도드라진 줄 + 칸마다 오목한 홈)
    for (let x = 0; x < w; x += 6) {
      for (let y = 0; y < d; y += 6) quad([x + 2, y + 2, 0], [x + 5, y + 2, 0], [x + 5, y + 5, 0], [x + 2, y + 5, 0], "floorLine");
    }
    for (let x = 0; x < w; x += 6) line([x + 1, 0, 0], [x + 1, d, 0], "floorLight");
    for (let y = 0; y < d; y += 6) line([0, y + 1, 0], [w, y + 1, 0], "floorLight");
  } else if (pattern === "carpet") {
    // 카펫 결
    for (let x = 2; x < w; x += 4) {
      for (let y = (x / 4) % 2 ? 2 : 4; y < d; y += 4) dot(x, y, 0, "floorLine");
    }
  } else {
    // 나무 바닥
    for (let y = 6, row = 0; y < d; y += 6, row++) {
      line([0, y, 0], [w, y, 0], "floorLine");
      for (let x = row % 2 ? 12 : 0; x < w; x += 24) line([x, y - 6, 0], [x, y, 0], "floorLine");
    }
  }
  ctx.restore();
}

// ---- 창문 --------------------------------------------------------
// 창문 위치는 벽 위의 (a, z) 좌표로 정합니다. y1~y2가 가로(a), z1~z2가 높이입니다.
// wall: "left"(왼쪽 벽, 기본) / "right"(오른쪽 벽) / "round"(둥근 벽)

// 창문 모양에 따라 높이 z에서 하늘이 보이는 범위 [a1, a2]
function windowSpan(win, z) {
  if (win.style === "round") {
    const dz = z - win.cz;
    if (Math.abs(dz) >= win.r) return null;
    const w = Math.sqrt(win.r * win.r - dz * dz);
    return [win.cy - w, win.cy + w];
  }
  if (z < win.sz1 || z >= win.sz2) return null;
  return [win.sy1, win.sy2];
}

// 하늘 영역 안에서만 칠하는 사각형
function skyRect(win, y1, y2, z1, z2, color) {
  for (let z = Math.floor(z1); z < z2; z++) {
    const span = windowSpan(win, z + 0.5);
    if (!span) continue;
    const a = Math.max(y1, span[0]), b = Math.min(y2, span[1]);
    if (b > a) surfaceRect(win.wall, a, b, z, z + 1, color);
  }
}

function drawSky(win, phase, yMin, yMax, zMin, zMax) {
  let [top, bottom] = SKY[phase];
  // 흐리거나 비·눈이 오면 하늘이 회색빛으로
  const grey = { cloudy: 0.45, rain: 0.65, snow: 0.5 }[weather];
  if (grey) {
    const g = phase === "night" ? "#2a2f3a" : "#a7b0ba";
    top = mixHex(top, g, grey);
    bottom = mixHex(bottom, g, grey);
  }
  for (let z = Math.floor(zMin); z < zMax; z++) {
    skyRect(win, yMin, yMax, z, z + 1, mixColor(bottom, top, (z - zMin) / Math.max(1, zMax - zMin - 1)));
  }
  const fy = (f) => yMin + (yMax - yMin) * f;
  const fz = (f) => zMin + (zMax - zMin) * f;

  if (phase === "night" && weather === "clear") {
    const stars = [[0.15, 0.7], [0.35, 0.5], [0.5, 0.75], [0.7, 0.4], [0.25, 0.2], [0.65, 0.15], [0.45, 0.3], [0.85, 0.65]];
    stars.forEach(([sy, sz], i) => {
      const span = windowSpan(win, fz(sz));
      if (!span || fy(sy) < span[0] || fy(sy) > span[1]) return;
      ctx.globalAlpha = 0.5 + 0.5 * Math.sin(time * 1.5 + i * 1.7);
      dot(...surfacePoint(win.wall, fy(sy), fz(sz)), "#fff6d5");
    });
    ctx.globalAlpha = 1;
    skyRect(win, fy(0.15), fy(0.15) + 3, fz(0.72), fz(0.72) + 3, "#f4efd2");
  } else if (phase !== "night") {
    // 흘러가는 구름 (기차 창문에서는 빠르게, 흐린 날은 회색 구름이 더 많이)
    ctx.globalAlpha = 0.85;
    const speed = win.scenery ? 5 : 1.2;
    const range = yMax - yMin + 12;
    const cloud = weather === "clear" ? "#ffffff" : weather === "rain" ? "#c3c8cf" : "#e2e5e9";
    const clouds = weather === "clear" ? [[0, 0.55], [range / 2, 0.2]] : [[0, 0.6], [range / 3, 0.25], [(range * 2) / 3, 0.75]];
    clouds.forEach(([offset, cz], i) => {
      const cy = yMax + 6 - ((time * speed + offset) % range);
      if (artStyle === "detail") {
        drawCloudDetail(win, cy - 3, fz(cz), cloud, i);
        return;
      }
      skyRect(win, cy - 6, cy, fz(cz), fz(cz) + 2, cloud);
      skyRect(win, cy - 4, cy - 1, fz(cz) + 2, fz(cz) + 3, cloud);
    });
    ctx.globalAlpha = 1;
  }
  if (win.scenery) drawScenery(win, phase, yMin, yMax, zMin, zMax);
  if (room.outside === "tree") drawWindowLeaves(win, phase, yMin, yMax, zMin, zMax);
  drawPrecipitation(win, phase, yMin, yMax, zMin, zMax);
}

// ver.세밀 구름: 동그란 덩어리 여러 개를 1/3칸 단위로 칠하고,
// 윗부분은 밝게, 아랫부분은 그늘지게 그립니다. (가운데 a, 바닥 높이 z)
const CLOUD_SHAPES = [
  [[-3.6, 0.9, 1.5], [-1.4, 1.5, 2.1], [1.2, 1.3, 1.9], [3.3, 0.8, 1.4]],
  [[-2.8, 0.8, 1.4], [-0.5, 1.6, 2.2], [2.2, 1, 1.6]],
  [[-3.2, 0.7, 1.3], [-1.2, 1.2, 1.8], [1, 1.7, 2], [3.2, 0.9, 1.4]],
];

function drawCloudDetail(win, ca, cz, color, index) {
  const blobs = CLOUD_SHAPES[index % CLOUD_SHAPES.length].map(([a, z, r]) => [a * 1.2, z * 1.2, r * 1.2]);
  const light = mixColor(color, "#ffffff", 0.7);          // 햇빛 받는 윗부분
  const body = mixColor(color, "#c9d6e3", 0.35);          // 몸통
  const shade = mixColor(color, "#8f9db0", 0.42);         // 아래 그늘
  const u = 1 / 3;
  const colorAt = (a, z) => {
    if (z < 0) return null; // 구름 바닥은 평평하게
    let inside = null;
    for (const [ba, bz, r] of blobs) {
      const d = Math.hypot(a - ba, z - bz);
      if (d <= r) {
        const edge = r - d < 0.6 && z > bz; // 덩어리 위쪽 가장자리
        if (!inside || edge) inside = edge ? "light" : inside || "main";
        if (edge) break;
      }
    }
    if (!inside) return null;
    if (z < 0.6) return shade;
    return inside === "light" ? light : body;
  };
  for (let z = 0; z < 5; z += u) {
    const span = windowSpan(win, cz + z + u / 2);
    if (!span) continue;
    let runStart = null, runColor = null;
    for (let a = -6.5; a <= 6.5 + u; a += u) {
      const c = a <= 6.5 ? colorAt(a + u / 2, z + u / 2) : null;
      if (c !== runColor) {
        if (runColor) {
          const a1 = Math.max(ca + runStart, span[0]), a2 = Math.min(ca + a, span[1]);
          if (a2 > a1) surfaceRect(win.wall, a1, a2, cz + z, cz + z + u, runColor);
        }
        runStart = a;
        runColor = c;
      }
    }
  }
}

// 비나 눈 (창문 안쪽에만)
function drawPrecipitation(win, phase, yMin, yMax, zMin, zMax) {
  if (weather !== "rain" && weather !== "snow") return;
  const w = yMax - yMin, h = zMax - zMin;
  const count = Math.max(3, Math.round((w / 2.5) * (storm ? 1.6 : 1)));
  ctx.globalAlpha = weather === "rain" ? 0.85 : 0.9;
  for (let i = 0; i < count; i++) {
    if (weather === "rain") {
      const a = yMin + ((i * 7.3) % w);
      const z = zMax - ((time * (storm ? 42 : 30) + i * 5.1) % h);
      skyRect(win, a, a + 0.5, z - 3, z, phase === "night" ? "#8a97b0" : "#f4f7fb");
    } else {
      const a = yMin + (((i * 5.7 + Math.sin(time + i) * 1.5) % w) + w) % w;
      const z = zMax - ((time * 4 + i * 3.3) % h);
      skyRect(win, a, a + 1, z - 1, z, "#ffffff");
    }
  }
  if (weather === "rain") {
    // 유리에 맺혀 천천히 흘러내리는 물방울
    ctx.globalAlpha = 0.55;
    const drops = Math.max(2, Math.round(w / 5));
    for (let i = 0; i < drops; i++) {
      const a = yMin + 0.5 + ((i * 11.7) % Math.max(1, w - 1));
      const z = zMax - 0.5 - ((time * (0.8 + (i % 3) * 0.4) + i * 7.9) % (h - 1));
      skyRect(win, a, a + 0.6, z - 0.8, z, phase === "night" ? "#a9b6cc" : "#ffffff");
    }
  } else {
    // 창틀 아래에 쌓인 눈
    ctx.globalAlpha = 0.95;
    skyRect(win, yMin, yMax, zMin, zMin + 0.8, "#ffffff");
  }
  ctx.globalAlpha = 1;
}

// 기차 창밖 풍경: 먼 산은 천천히, 언덕과 전봇대는 빠르게 지나갑니다.
function drawScenery(win, phase, aMin, aMax, zMin, zMax) {
  const night = phase === "night";
  const farColor = night ? "#2a3548" : phase === "evening" ? "#a08c78" : "#a9cbb0";
  const nearColor = night ? "#1c2533" : phase === "evening" ? "#6f7458" : "#7aa86a";
  const h = zMax - zMin;
  for (let a = Math.floor(aMin); a < aMax; a++) {
    const u = a + time * 2;
    skyRect(win, a, a + 1, zMin, zMin + h * (0.38 + 0.1 * Math.sin(u * 0.15) + 0.05 * Math.sin(u * 0.41)), farColor);
    const v = a + time * 9;
    skyRect(win, a, a + 1, zMin, zMin + h * (0.18 + 0.07 * Math.sin(v * 0.23)), nearColor);
  }
  // 전봇대 (창문끼리 이어지도록 벽 전체 기준 위치로 계산)
  const gap = 40, shift = time * 18;
  for (let k = Math.floor((aMin + shift) / gap); k <= Math.ceil((aMax + shift) / gap); k++) {
    const pa = k * gap - shift;
    if (pa < aMin - 1 || pa > aMax) continue;
    skyRect(win, pa, pa + 1, zMin, zMax - 1, night ? "#151b26" : "#5b4a3e");
    skyRect(win, pa - 1.5, pa + 2.5, zMax - 3, zMax - 2.5, night ? "#151b26" : "#5b4a3e");
  }
}

function windowsOf(r = room) {
  return (r.windows || []).map((w, i) => {
    const win = Object.assign({ wall: "left" }, w, { index: i, closed: fixedClosed(r, i) });
    if (win.wall === "round" && r === room) {
      // 넓힌 원형 방: 창문이 둥근 벽의 같은 방향에 오도록 (창 너비는 그대로)
      const k = RC() / (ROOM / 2), mid = ((win.y1 + win.y2) / 2) * k, half = (win.y2 - win.y1) / 2;
      Object.assign(win, { y1: mid - half, y2: mid + half });
    }
    return win;
  });
}

// 창틀 밑의 창턱 (평평한 벽에만)
function windowSill(win, depth) {
  const { y1, y2, z1 } = win;
  if (win.wall === "left") box(0, y1 - 1, z1 - 2, depth, y2 - y1 + 2, 2, "windowFrame");
  else if (win.wall === "right") box(y1 - 1, 0, z1 - 2, y2 - y1 + 2, depth, 2, "windowFrame");
}

function drawWindow(phase) {
  for (const win of windowsOf()) {
    if (win.style === "round") drawRoundWindow(win, phase);
    else if (win.style === "shoji") drawShojiWindow(win, phase);
    else if (win.style === "train") drawTrainWindow(win, phase);
    else if (win.style === "cabin") drawCabinWindow(win, phase);
    else drawCurtainWindow(win, phase);
  }
}

// 통나무 집 창문 (GPT 창문 그림 기준): 양옆 굵은 기둥, 기둥보다 길게 나온 위 들보, 가는 십자 창살, 아래 창턱.
// 겨울(12~2월)이나 눈 오는 날은 유리 너머 바깥에 눈이 쌓여 보임 (실내 창턱에는 눈이 없음)
// 가는 줄은 비스듬한 벽에서 점선이 되므로 테두리와 빛은 2/3칸 이상으로 그림
function drawCabinWindow(win, phase) {
  const { y1, y2, z1, z2, wall } = win;
  const mid = (y1 + y2) / 2, midZ = (z1 + z2) / 2;
  const frame = colorOf("windowFrame");
  const dark = mixHex(frame, "#000000", 0.38), light = mixHex(frame, "#ffffff", 0.24);
  const night = phase === "night";
  const e = artStyle === "detail" ? 0.67 : 1, h = artStyle === "detail" ? 0.33 : 0.5; // ver.하찮은 1칸 단위라 굵게

  // 유리 너머 하늘과 바깥 눈
  const sky = { wall, sy1: y1, sy2: y2, sz1: z1, sz2: z2 };
  drawSky(sky, phase, y1, y2, z1, z2);
  const m = new Date().getMonth();
  if (m === 11 || m <= 1 || weather === "snow") {
    const snow = night ? "#8e98ad" : "#f2f6fa", snowShade = night ? "#6f7a90" : "#d3dde8";
    surfaceRect(wall, y1, y2, z1, z1 + 2, snow);
    for (let a = y1 + 1; a < y2 - 1; a += 5) surfaceRect(wall, a, a + 3, z1 + 2, z1 + 2.67, snow); // 쌓인 눈 둔덕
    surfaceRect(wall, y1, y2, z1, z1 + 0.67, snowShade);
  }
  surfaceRect(wall, y1, y2, z2 - 0.67, z2, "rgba(40, 25, 15, 0.3)"); // 들보 아래 그늘

  // 가는 십자 창살
  surfaceRect(wall, mid - h, mid + h, z1, z2, frame);
  surfaceRect(wall, y1, y2, midZ - (artStyle === "detail" ? h : 1), midZ + (artStyle === "detail" ? h : 1), frame);

  // 양옆 기둥 (바깥 테두리 + 세로 빛 한 줄)
  for (const [p1, p2] of [[y1 - 2.67, y1], [y2, y2 + 2.67]]) {
    surfaceRect(wall, p1, p2, z1 - 2, z2, dark);
    surfaceRect(wall, p1 + e, p2 - e, z1 - 2, z2, frame);
    if (artStyle === "detail") surfaceRect(wall, p1 + e, p1 + 2 * e, z1 - 2, z2, light);
  }

  // 위 들보: 기둥보다 양쪽으로 길게
  if (artStyle !== "detail") {
    surfaceRect(wall, y1 - 4, y2 + 4, z2, z2 + 3, frame); // ver.하찮은 테두리 없이 (가는 테두리는 점선이 됨)
  } else {
    surfaceRect(wall, y1 - 4, y2 + 4, z2, z2 + 3, dark);
    surfaceRect(wall, y1 - 4 + e, y2 + 4 - e, z2 + e, z2 + 3 - e, frame);
    surfaceRect(wall, y1 - 4 + e, y2 + 4 - e, z2 + 3 - 2 * e, z2 + 3 - e, light);
  }

  windowSill(win, 3);
}

function drawCurtainWindow(win, phase) {
  const { y1, y2, z1, z2, wall } = win;
  const mid = (y1 + y2) / 2, midZ = (z1 + z2) / 2;

  // 커튼을 닫았으면 창 전체를 커튼이 가림
  if (win.closed) {
    surfaceRect(wall, y1 - 1, y2 + 1, z1 - 2, z1, "windowFrame"); // 창턱 자리
    surfaceRect(wall, y1 - 4, y2 + 4, z1 - 3, z2 + 3, "curtain");
    for (let a = y1 - 2; a < y2 + 3; a += 3) surfaceRect(wall, a, a + 1, z1 - 3, z2 + 3, "curtainShade");
    surfaceRect(wall, mid - 0.5, mid + 0.5, z1 - 3, z2 + 3, "curtainShade");
    surfaceRect(wall, y1 - 5, y2 + 5, z2 + 3, z2 + 4, "woodDark");
    return;
  }

  // 커튼과 커튼봉
  surfaceRect(wall, y1 - 5, y2 + 5, z2 + 3, z2 + 4, "woodDark");
  surfaceRect(wall, y1 - 4, y1, z1 - 3, z2 + 3, "curtain");
  surfaceRect(wall, y2, y2 + 4, z1 - 3, z2 + 3, "curtain");
  surfaceRect(wall, y1 - 2, y1 - 1, z1 - 3, z2 + 3, "curtainShade");
  surfaceRect(wall, y2 + 2, y2 + 3, z1 - 3, z2 + 3, "curtainShade");

  // 창틀과 하늘
  surfaceRect(wall, y1, y2, z1, z2, "windowFrame");
  const sky = { wall, sy1: y1 + 2, sy2: y2 - 2, sz1: z1 + 2, sz2: z2 - 2 };
  drawSky(sky, phase, sky.sy1, sky.sy2, sky.sz1, sky.sz2);

  // 창살과 창턱
  surfaceRect(wall, mid - 0.5, mid + 0.5, z1, z2, "windowFrame");
  surfaceRect(wall, y1, y2, midZ - 0.5, midZ + 0.5, "windowFrame");
  windowSill(win, 3);
}

// 미닫이 창: 왼쪽 절반은 열려 있고, 오른쪽 절반은 창호지
function drawShojiWindow(win, phase) {
  if (artStyle === "detail") { drawShojiWindowDetail(win, phase); return; }
  const { y1, y2, z1, z2, wall } = win;
  const mid = (y1 + y2) / 2;
  surfaceRect(wall, y1, y2, z1, z2, "windowFrame");

  // 열린 쪽 (하늘)
  const sky = { wall, sy1: mid + 1, sy2: y2 - 1.5, sz1: z1 + 1.5, sz2: z2 - 1.5 };
  if (!win.closed) drawSky(sky, phase, sky.sy1, sky.sy2, sky.sz1, sky.sz2);

  // 창호지 쪽 (시간에 따라 비치는 빛이 달라짐). 닫으면 열린 쪽도 창호지 문이 덮음
  const glow = { dawn: "#f6e3cf", day: "#f7f1e1", evening: "#f3d9b0", night: "#b9b7c2" }[phase];
  const paper = (p1, p2) => {
    surfaceRect(wall, p1, p2, z1 + 1.5, z2 - 1.5, glow);
    for (let y = p1 + 4; y < p2 - 0.5; y += 4) surfaceRect(wall, y - 0.5, y, z1 + 1.5, z2 - 1.5, "windowFrame");
    for (let z = z1 + 1.5 + 5; z < z2 - 2; z += 5) surfaceRect(wall, p1, p2, z - 0.5, z, "windowFrame");
  };
  paper(y1 + 1.5, mid);
  if (win.closed) paper(mid + 1, y2 - 1.5);
  surfaceRect(wall, mid - 0.5, mid + 1, z1, z2, "windowFrame");
  windowSill(win, 2);
}

// ver.세밀 미닫이 창: 위 상인방, 나무 틀, 창호지 문(가는 살·아래 나무판·손잡이), 열린 쪽 그늘
function drawShojiWindowDetail(win, phase) {
  const { y1, y2, z1, z2, wall } = win;
  const t = 1 / RES; // 가장 가는 선 (화면 1픽셀)
  const mid = (y1 + y2) / 2;
  const frame = colorOf("windowFrame");
  const dark = mixHex(frame, "#000000", 0.3), light = mixHex(frame, "#ffffff", 0.22);
  const night = phase === "night";

  // 바깥 틀 (어두운 테두리 + 틀 + 안쪽 밝은 선)
  surfaceRect(wall, y1 - t, y2 + t, z1 - t, z2 + t, dark);
  surfaceRect(wall, y1, y2, z1, z2, frame);

  // 열린 쪽: 하늘 + 위·문 쪽 그늘 (닫았으면 문이 덮으므로 그리지 않음)
  const s = { wall, sy1: mid + 1, sy2: y2 - 1.33, sz1: z1 + 1.33, sz2: z2 - 1.33 };
  if (!win.closed) {
    drawSky(s, phase, s.sy1, s.sy2, s.sz1, s.sz2);
    surfaceRect(wall, s.sy1, s.sy2, s.sz2 - 2 * t, s.sz2, "rgba(40, 25, 15, 0.28)");
    surfaceRect(wall, s.sy1, s.sy1 + 2 * t, s.sz1, s.sz2, "rgba(40, 25, 15, 0.28)");
    surfaceRect(wall, s.sy1 - t, s.sy2 + t, s.sz1 - t, s.sz1, dark); // 문턱 홈
    surfaceRect(wall, s.sy2, s.sy2 + t, s.sz1, s.sz2, light);
  }

  // 창호지 문 하나 (p1~p2). 왼쪽 문은 가운데로 조금 겹쳐 닫혀 있고, 창을 닫으면 오른쪽 문도 미끄러져 와서 덮음
  const door = (p1, p2) => {
    const pz1 = z1 + 1, pz2 = z2 - 1;
    surfaceRect(wall, p1 - t, p2 + t, pz1 - t, pz2 + t, dark);
    surfaceRect(wall, p1, p2, pz1, pz2, frame);
    surfaceRect(wall, p1, p2, pz2 - t, pz2, light); // 윗면 빛
    surfaceRect(wall, p2 - t, p2, pz1, pz2, light); // 문 끝 모서리 빛

    // 아래 나무판 (腰板)
    const k1 = pz1 + 0.67, k2 = pz1 + 3.67;
    const q1 = p1 + 0.67, q2 = p2 - 0.67;
    surfaceRect(wall, q1, q2, k1, k2, mixHex(frame, "#000000", 0.12));
    surfaceRect(wall, q1, q2, k2 - t, k2, light);
    for (let a = q1 + 2.33; a < q2 - 1; a += 2.33) surfaceRect(wall, a, a + t, k1, k2 - t, dark); // 판 이음새

    // 창호지 (시간에 따라 비치는 빛)
    const glow = { dawn: "#f6e3cf", day: "#f8f2e2", evening: "#f3d9b0", night: "#b9b7c2" }[phase];
    const paperTop = mixHex(glow, "#ffffff", night ? 0.05 : 0.35), paperShade = mixHex(glow, frame, 0.16);
    const r1 = k2 + 0.67, r2 = pz2 - 0.67;
    surfaceRect(wall, q1, q2, r1, r2, glow);
    surfaceRect(wall, q1, q2, r2 - (r2 - r1) * 0.35, r2, mixHex(glow, paperTop, 0.5)); // 위쪽이 조금 더 밝음
    surfaceRect(wall, q1, q2, r2 - (r2 - r1) * 0.15, r2, paperTop);

    // 가는 살 (세로 3칸, 가로 5칸): 살 아래에 옅은 그림자
    const [fr, fg, fb] = hexToRgb(frame);
    const paleFrame = fr * 0.3 + fg * 0.59 + fb * 0.11 > 170; // 흰 틀이면 살은 옅은 나무색 (창호지에 묻히지 않게)
    const kumiko = paleFrame ? mixHex("#b8946c", glow, night ? 0.2 : 0) : mixHex(frame, "#ffffff", night ? 0.05 : 0.12);
    const cols = 3, rows = 5;
    for (let i = 1; i < rows; i++) {
      const z = r1 + ((r2 - r1) * i) / rows;
      surfaceRect(wall, q1, q2, z - t, z, paperShade);
      surfaceRect(wall, q1, q2, z, z + t, kumiko);
    }
    for (let i = 1; i < cols; i++) {
      const a = q1 + ((q2 - q1) * i) / cols;
      surfaceRect(wall, a + t, a + 2 * t, r1, r2, paperShade);
      surfaceRect(wall, a, a + t, r1, r2, kumiko);
    }
    surfaceRect(wall, q1, q2, r1 - t, r1, kumiko);
    surfaceRect(wall, q1, q2, r1 - 2 * t, r1 - t, dark);

    // 손잡이 (문 끝 가까이 작은 홈)
    const hz = (r1 + r2) / 2 - 0.5;
    surfaceRect(wall, p2 - 0.67 - 2 * t, p2 - 0.67, hz, hz + 1.33, dark);
    surfaceRect(wall, p2 - 0.67 - t, p2 - 0.67, hz + t, hz + 1, mixHex(dark, "#000000", 0.35));
  };
  if (win.closed) door(mid - 1, y2 - 1);
  door(y1 + 1, mid + 1);

  // 위 상인방 (가로 나무)
  surfaceRect(wall, y1 - 1.5, y2 + 1.5, z2 + t, z2 + 1.67, frame);
  surfaceRect(wall, y1 - 1.5, y2 + 1.5, z2 + 1.33, z2 + 1.67, light);
  surfaceRect(wall, y1 - 1.5, y2 + 1.5, z2 + t, z2 + 2 * t, dark);

  windowSill(win, 2);
}

// 기차 창문: 위에 짧은 커튼, 창밖으로 풍경이 지나감
function drawTrainWindow(win, phase) {
  const { y1, y2, z1, z2, wall } = win;
  surfaceRect(wall, y1, y2, z1, z2, "windowFrame");
  if (win.closed) {
    // 닫으면 위의 커튼이 창 아래까지 내려옴
    surfaceRect(wall, y1 - 1, y2 + 1, z1 + 0.5, z2 + 2.5, "curtain");
    for (let a = y1; a < y2; a += 3) surfaceRect(wall, a + 1, a + 1.5, z1 + 0.5, z2 + 2.5, "curtainShade");
    surfaceRect(wall, y1 - 1, y2 + 1, z1 + 0.5, z1 + 1.5, "curtainShade"); // 아래 끝단
    windowSill(win, 2);
    return;
  }
  const sky = { wall, scenery: true, sy1: y1 + 1.5, sy2: y2 - 1.5, sz1: z1 + 1.5, sz2: z2 - 1.5 };
  drawSky(sky, phase, sky.sy1, sky.sy2, sky.sz1, sky.sz2);
  surfaceRect(wall, y1 - 1, y2 + 1, z2 - 0.5, z2 + 2.5, "curtain");
  for (let a = y1; a < y2; a += 3) surfaceRect(wall, a + 1, a + 1.5, z2 - 0.5, z2 + 2.5, "curtainShade");
  windowSill(win, 2);
}

function drawRoundWindow(win, phase) {
  const { cy, cz, r, wall } = win;
  const circle = (rad) => {
    const pts = [];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      pts.push(surfacePoint(wall, cy + Math.cos(a) * rad, cz + Math.sin(a) * rad));
    }
    return pts;
  };
  poly(circle(r + 2), "windowFrame");
  drawSky(win, phase, cy - r, cy + r, cz - r, cz + r);
  // 창살 (십자)
  skyRect(win, cy - 0.5, cy + 0.5, cz - r, cz + r, "windowFrame");
  skyRect(win, cy - r, cy + r, cz - 0.5, cz + 0.5, "windowFrame");
}

// 실제 시간을 가리키는 벽시계
function drawClock() {
  if (!room.clock) return;
  // 둥근 벽의 고정 시계: 그 자리의 벽 위치(a)를 구해서 벽면에 그림
  const [x, y, z] = room.clock;
  const c0 = ROOM / 2; // 시계 위치는 처음 크기 기준 (넓힌 방에서도 같은 방향)
  let t = Math.atan2(y - c0, x - c0) - ROUND_START;
  while (t < 0) t += Math.PI * 2;
  drawClockOnWall("round", t * RC(), z);
}

// 벽시계: 도트 한 칸의 1/3 크기 점으로 정교하게 그립니다.
const CLOCK = {
  rim: "#6b4630",      // 바깥 테
  rimLight: "#a8774f", // 안쪽 밝은 테
  face: "#fbf8f1",     // 시계판
  tick: "#b8aea2",     // 작은 눈금
  mark: "#3a3632",     // 큰 눈금 (12·3·6·9)
  hand: "#2f2b28",     // 시침·분침
  second: "#d0573f",   // 초침
};

// 벽면 위에 시계를 그립니다. (벽 방향에 맞춰 비스듬하게 보임)
// 화면의 작은 점(1/3칸)마다 "벽 위의 어느 위치인지"를 거꾸로 계산해서,
// 그 위치가 시계판·눈금·바늘 중 어디인지에 따라 색을 칠합니다.
function drawClockOnWall(wall, ca, cz) {
  const R = 6; // 반지름 (벽 위 칸 수)
  const c = project(...surfacePoint(wall, ca, cz));
  const n = project(...surfacePoint(wall, ca + 0.5, cz));
  // 벽을 따라 1칸 갈 때 화면에서 움직이는 양 (높이 1칸은 화면 위로 1칸)
  const ex = (n.x - c.x) * 2, ey = (n.y - c.y) * 2;
  const faceRight = ex > 0 ? 1 : -1; // 보는 사람 기준 오른쪽이 벽의 +방향인지

  const d = now();
  const sec = d.getSeconds();
  const min = d.getMinutes() + sec / 60;
  const hour = (d.getHours() % 12) + min / 60;
  const hands = [
    { angle: (hour / 12) * Math.PI * 2, len: 2.7, half: 0.36, color: CLOCK.hand },
    { angle: (min / 60) * Math.PI * 2, len: 4.2, half: 0.2, color: CLOCK.hand },
    { angle: (sec / 60) * Math.PI * 2, len: 4.5, half: 0.17, color: CLOCK.second },
  ];
  // (h, v): 시계판 위 위치 (h는 오른쪽, v는 위쪽이 +)
  const onHand = (h, v, k) => {
    const dx = Math.sin(k.angle), dy = Math.cos(k.angle);
    const along = h * dx + v * dy;
    if (along < -0.3 || along > k.len) return false;
    return Math.abs(h * dy - v * dx) <= k.half;
  };

  const u = 1 / 3;
  const spanX = Math.abs(ex) * R + 1, spanY = Math.abs(ey) * R + R * WS + 1;
  const x0 = Math.floor((c.x - spanX) * 3), x1 = Math.ceil((c.x + spanX) * 3);
  const y0 = Math.floor((c.y - spanY) * 3), y1 = Math.ceil((c.y + spanY) * 3);
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const sx = (px + 0.5) / 3 - c.x, sy = (py + 0.5) / 3 - c.y;
      const da = sx / ex;          // 벽을 따라 떨어진 거리
      const v = (da * ey - sy) / WS; // 위로 떨어진 거리 (방을 줄여 그릴 때도 같은 모양)
      const h = da * faceRight;
      const r = Math.hypot(h, v);
      if (r > R) continue;
      let color;
      if (r > R - 0.55) color = CLOCK.rim;
      else if (r > R - 0.9) color = CLOCK.rimLight;
      else if (r < 0.4) color = CLOCK.second;               // 가운데 축
      else if (onHand(h, v, hands[2])) color = CLOCK.second;
      else if (onHand(h, v, hands[1]) || onHand(h, v, hands[0])) color = CLOCK.hand;
      else {
        color = CLOCK.face;
        // 눈금: 바깥쪽 고리에서 30도마다
        const ang = Math.atan2(h, v);
        const step = Math.PI / 6;
        const k = Math.round(ang / step);
        const off = Math.abs(ang - k * step) * r;
        const major = ((k % 3) + 3) % 3 === 0;
        if (r > R - (major ? 2.1 : 1.6) && r < R - 1.0 && off < (major ? 0.32 : 0.2)) color = major ? CLOCK.mark : CLOCK.tick;
      }
      ctx.fillStyle = color;
      ctx.fillRect(px * u, py * u, u, u);
    }
  }
}

// 벽면 위의 작은 점(1/3칸)마다 color(h, v)를 물어서 칠합니다.
// h: 보는 사람 기준 오른쪽(+), v: 위쪽(+) — 벽 위 칸 단위. 빈칸이면 null.
function paintOnWall(wall, ca, cz, halfA, halfZ, color) {
  const c = project(...surfacePoint(wall, ca, cz));
  const n = project(...surfacePoint(wall, ca + 0.5, cz));
  const ex = (n.x - c.x) * 2, ey = (n.y - c.y) * 2;
  const faceRight = ex > 0 ? 1 : -1;
  const u = 1 / 3;
  const spanX = Math.abs(ex) * halfA + 1, spanY = Math.abs(ey) * halfA + halfZ * WS + 1;
  const x0 = Math.floor((c.x - spanX) * 3), x1 = Math.ceil((c.x + spanX) * 3);
  const y0 = Math.floor((c.y - spanY) * 3), y1 = Math.ceil((c.y + spanY) * 3);
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      const sx = (px + 0.5) / 3 - c.x, sy = (py + 0.5) / 3 - c.y;
      const da = sx / ex;
      const col = color(da * faceRight, (da * ey - sy) / WS);
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(px * u, py * u, u, u);
    }
  }
}

// 전자 시계: 7칸짜리 숫자 조각으로 24시간 HH:MM, 콜론은 1초마다 깜빡임
const DIGITAL = {
  case: "#2f3136",
  caseLight: "#4a4d54",
  screen: "#141619",
  on: "#ff7a45",
  off: "#1f1716",
};
// 숫자별로 켜지는 조각 (a 위, b 오른쪽 위, c 오른쪽 아래, d 아래, e 왼쪽 아래, f 왼쪽 위, g 가운데)
const SEGMENTS = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];

function segmentAt(h, v) {
  const w = 1.9, top = 2, t = 0.45;
  const inH = (a, b) => h >= a && h <= b, inV = (a, b) => v >= a && v <= b;
  if (inV(top - t, top) && inH(-w / 2 + t / 2, w / 2 - t / 2)) return "a";
  if (inV(-top, -top + t) && inH(-w / 2 + t / 2, w / 2 - t / 2)) return "d";
  if (inV(-t / 2, t / 2) && inH(-w / 2 + t / 2, w / 2 - t / 2)) return "g";
  if (inH(w / 2 - t, w / 2)) return inV(0.15, top - 0.2) ? "b" : inV(-top + 0.2, -0.15) ? "c" : null;
  if (inH(-w / 2, -w / 2 + t)) return inV(0.15, top - 0.2) ? "f" : inV(-top + 0.2, -0.15) ? "e" : null;
  return null;
}

function drawDigitalClockOnWall(wall, ca, cz) {
  const d = now();
  const text = String(d.getHours()).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0");
  const colon = d.getSeconds() % 2 === 0;
  const digitX = [-4.6, -2.1, 2.1, 4.6];
  paintOnWall(wall, ca, cz, 8, 4.5, (h, v) => {
    if (Math.abs(h) > 8 || Math.abs(v) > 4.5) return null;
    if (Math.abs(h) > 7.3 || Math.abs(v) > 3.8) return v > 3.8 ? DIGITAL.caseLight : DIGITAL.case;
    // 숫자
    for (let i = 0; i < 4; i++) {
      const seg = segmentAt(h - digitX[i], v);
      if (seg) return SEGMENTS[+text[i]].includes(seg) ? DIGITAL.on : DIGITAL.off;
    }
    // 콜론
    if (Math.abs(h) < 0.3 && (Math.abs(v - 0.9) < 0.3 || Math.abs(v + 0.9) < 0.3)) return colon ? DIGITAL.on : DIGITAL.off;
    return DIGITAL.screen;
  });
}

function drawClockAt(c) {
  const u = 1 / 3;
  const R = 18; // 반지름 (1/3칸 단위, 도트 6칸)
  const cx = Math.round(c.x * 3) / 3, cy = Math.round(c.y * 3) / 3;
  const dot = (x, y, color, w = 1, h = 1) => {
    ctx.fillStyle = color;
    ctx.fillRect(cx + x * u, cy + y * u, w * u, h * u);
  };

  // 테두리와 시계판
  for (let y = -R; y <= R; y++) {
    for (let x = -R; x <= R; x++) {
      const d = Math.hypot(x + 0.5, y + 0.5);
      if (d > R) continue;
      dot(x, y, d > R - 1.6 ? CLOCK.rim : d > R - 2.6 ? CLOCK.rimLight : CLOCK.face);
    }
  }

  // 눈금 12개 (12·3·6·9는 굵게)
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    const major = h % 3 === 0;
    const len = major ? 3 : 1.5;
    for (let t = 0; t < len; t += 0.5) {
      const r = R - 3.5 - t;
      const x = Math.round(Math.sin(a) * r - 0.5), y = Math.round(-Math.cos(a) * r - 0.5);
      dot(x, y, major ? CLOCK.mark : CLOCK.tick);
    }
  }

  // 바늘
  const d = now();
  const sec = d.getSeconds();
  const min = d.getMinutes() + sec / 60;
  const hour = (d.getHours() % 12) + min / 60;
  const hand = (angle, len, color, thick) => {
    for (let t = 0; t <= len; t += 0.5) {
      const x = Math.round(Math.sin(angle) * t - 0.5), y = Math.round(-Math.cos(angle) * t - 0.5);
      dot(x, y, color, thick, thick);
    }
  };
  hand((hour / 12) * Math.PI * 2, 8, CLOCK.hand, 2);     // 시침: 짧고 굵게
  hand((min / 60) * Math.PI * 2, 12.5, CLOCK.hand, 1);   // 분침: 길고 가늘게
  hand((sec / 60) * Math.PI * 2, 13.5, CLOCK.second, 1); // 초침: 빨간색
  dot(-1, -1, CLOCK.second, 2, 2);                        // 가운데 축
}

// 시간대에 따라 방을 어둡게 하고, 조명 빛을 비춥니다.
function drawLighting(phase) {
  // 낮에 커튼을 모두 닫으면 조금 어두워짐
  const dark = Math.min(0.6, darknessOf(phase) + (phase !== "night" && curtainsAllClosed() ? 0.15 : 0));
  const lights = items.filter((f) => f.light && isLit(f));
  const lightPos = (f) => {
    const [lx, ly, lz] = turnedPoint(f, [f.light.x, f.light.y, f.light.z]);
    return project(f.x + lx, f.y + ly, f.z + lz);
  };

  // source-atop: 방이 그려진 부분에만 적용
  ctx.globalCompositeOperation = "source-atop";
  if (dark > 0) {
    sctx.setTransform(RES, 0, 0, RES, 0, 0);
    sctx.clearRect(0, 0, W, H);
    sctx.globalCompositeOperation = "source-over";
    sctx.fillStyle = `rgba(20, 26, 51, ${dark})`;
    sctx.fillRect(0, 0, W, H);
    sctx.globalCompositeOperation = "destination-out";
    for (const f of lights) {
      const p = lightPos(f), r = f.light.radius * WS;
      const g = sctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, "rgba(0,0,0,0.9)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, W, H);
    }
    sctx.globalCompositeOperation = "source-over";
    ctx.drawImage(shade, 0, 0, W, H);
  }
  for (const f of lights) {
    const p = lightPos(f), r = f.light.radius * WS;
    const c = f.light.color || "255, 190, 110"; // 빛 색 (기본은 따뜻한 주황, 가구마다 light.color로 바꿈)
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, `rgba(${c}, ${dark > 0 ? 0.25 : 0.1})`);
    g.addColorStop(1, `rgba(${c}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.globalCompositeOperation = "source-over";
}
