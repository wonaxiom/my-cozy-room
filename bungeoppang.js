// =============================================================
// bungeoppang.js — 붕어빵 포장마차 미니게임 (타이쿤)
// 공통 엔진(tycoon-engine.js) 위에 붕어빵 굽기만 얹은 게임입니다.
// 붕어빵 틀 한 칸을 차례로 눌러 반죽 → 속 넣기 → 뒤집기 → 꺼내기를 하고,
// 꺼낸 붕어빵은 진열대에 쌓였다가 손님을 누르면 주문대로 봉투에 담아 건넵니다.
// 뒤집거나 꺼낼 때를 놓치면 붕어빵이 탑니다. (탄 붕어빵은 버리기만 하고 실수로 세지 않음)
// 실수는 손님이 기다리다 화나서 나가는 것뿐이고, 3번이면 영업이 일찍 끝납니다.
//
// 그림: img/bungeoppang/ (원본 art-src/bungeoppang/, 정리 도구 art-src/tools/bungeoppang_proc.py)
//       BUNG_ART에 적은 그림만 쓰고, 없는 그림은 도형으로 그립니다. (요청문: art-src/guide/gpt-request-bungeoppang.md)
// =============================================================

const BUNG_ROUND_SECONDS = 90;   // 한 판 영업 시간
// 난이도: 손님이 기다리는 시간(초), 빨리 건넸을 때 받는 팁, 하루에 받을 수 있는 코인(난이도마다 따로), 실수할 수 있는 횟수
const BUNG_MODES = [
  { id: "normal", name: "보통", patience: 70, tip: 2, dailyMax: 80, lives: 3 },
  { id: "hard", name: "어려움", patience: 55, tip: 3, dailyMax: 100, lives: 3 },
];
// 속: 한 개 값, 여는 가격(unlock이 없으면 처음부터), 색 (임시 그림용)
const BUNG_FILLINGS = [
  { id: "red", name: "팥", price: 2, color: "#8a2a48" },
  { id: "cream", name: "슈크림", price: 2, color: "#f2d47c" },
  { id: "choco", name: "초코", price: 3, color: "#4f2c1e", unlock: 100 },
  { id: "potato", name: "고구마", price: 3, color: "#f0a83c", unlock: 150 },
];
const BUNG_FILLING_KEYS = ["Q", "W", "E", "R"]; // 속 고르기 단축키 (위 속 순서대로, 굽기 화면에서)
// 붕어빵 틀: 1~9번 칸을 숫자 키패드와 같게 3 × 3으로 놓음 (7 8 9 / 4 5 6 / 1 2 3). 단계별로 쓸 수 있는 칸 번호
// 숫자 키 1~9로도 그 번호 칸을 누름 (굽기 화면에서). 처음에는 위 두 줄의 왼쪽 2칸씩, 다음은 위 두 줄, 마지막은 전부
const BUNG_MOLD_OPEN = [[7, 8, 4, 5], [7, 8, 9, 4, 5, 6], [7, 8, 9, 4, 5, 6, 1, 2, 3]];
const BUNG_COOK_SECONDS = [4, 3, 2.2];     // 화력 단계별 한 면이 익는 시간
const BUNG_GOOD_SECONDS = 4;               // 익은 뒤 뒤집거나 꺼낼 수 있는 시간 (지나면 탐)
const BUNG_FILL_SHOW_MS = 400;             // 속을 넣고 뚜껑이 닫히기 전 잠깐 보여 주는 시간
const BUNG_RACK_SIZES = [6, 9, 12];        // 진열대 단계별로 속마다 둘 수 있는 개수
const BUNG_ORDER_COUNTS = [[1, 0.4], [2, 0.4], [3, 0.2]]; // 한 손님이 사는 개수와 확률
const BUNG_SPAWN_GAP = [6, 9];             // 손님 간격(초)
const BUNG_SPAWN_GAP_LAMP = [4.5, 7];      // 등불을 달면
const BUNG_STOVE_MUL = [1, 1.2, 1.4];      // 난로 단계별 손님 기다림 배율

// 특별 손님. count: 사는 개수 [최소, 최대]
const BUNG_GUESTS = [
  { id: "rich", name: "큰손 손님", chance: 0.12, tipMul: 3, midTip: true, patienceMul: 1, hello: "팁은 두둑이 줄게요", color: "#9a7420", art: "img/cafe/guest-rich.png" },
  { id: "rush", name: "급한 손님", chance: 0.15, tipMul: 1, midTip: false, patienceMul: 0.6, hello: "빨리 좀 주세요!", color: "#c0463a", art: "img/cafe/guest-rush.png" },
  { id: "group", name: "단체 손님", chance: 0.10, tipMul: 1, midTip: false, patienceMul: 1.5, hello: "친구들 것까지 주세요!", color: "#3f6aa0", count: [4, 5], art: "img/bungeoppang/guest-group.png" },
];

// 가게 늘리기: 저장값(data[id])이 지금 단계, prices는 다음 단계로 올리는 가격
const BUNG_UPGRADES = [
  { id: "mold", name: "붕어빵 틀", desc: "한 번에 굽는 칸이 늘어요 (4 → 6 → 9칸)", prices: [200, 400] },
  { id: "fire", name: "화력", desc: "붕어빵이 더 빨리 익어요 (4 → 3 → 2.2초)", prices: [150, 300] },
  { id: "lamp", name: "포장마차 등불", desc: "손님이 더 자주 와요", prices: [250] },
  { id: "shelf", name: "진열대 넓히기", desc: "속마다 진열대에 더 많이 올려 둘 수 있어요 (6 → 9 → 12개)", prices: [150, 300] },
  { id: "stove", name: "손님 난로", desc: "손님이 몸을 녹이며 더 오래 기다려 줘요 (1 → 1.2 → 1.4배)", prices: [150, 300] },
];

// 받은 그림 이름 (img/bungeoppang/이름.png). 여기 적은 그림만 불러오고, 없으면 임시 도형으로 그림
const BUNG_ART = [
  "fish", "filling-red", "filling-cream", "filling-choco", "filling-potato",
  "cell-empty", "cell-batter", "cell-red", "cell-cream", "cell-choco", "cell-potato",
  "cell-cook", "cell-flip", "cell-cook2", "cell-done", "cell-burnt", "cell-locked",
  "brew-bg", "tub-red", "tub-cream", "tub-choco", "tub-potato", "trash",
  "bg", "counter", "rack", "guest-group", "mold1", "mold2", "mold3", "fire", "lamp",
];

const Bungeoppang = (() => {
  const fillingOf = (id) => BUNG_FILLINGS.find((f) => f.id === id);
  const fillingsOpen = (game) => BUNG_FILLINGS.filter((f) => !f.unlock || game.unlocked(f.id));
  const cookMs = (game) => (BUNG_COOK_SECONDS[game.level("fire")] || BUNG_COOK_SECONDS[0]) * 1000;
  const goodMs = BUNG_GOOD_SECONDS * 1000;
  const rackMax = (game) => BUNG_RACK_SIZES[game.level("shelf")] || BUNG_RACK_SIZES[0];
  // 칸 자리(0부터, 왼쪽 위에서 줄마다 오른쪽으로) ↔ 칸 번호(키패드 숫자)
  const keyOf = (i) => (2 - Math.floor(i / 3)) * 3 + (i % 3) + 1;
  const cellOf = (n) => (2 - Math.floor((n - 1) / 3)) * 3 + ((n - 1) % 3);
  const openCells = (game) => (BUNG_MOLD_OPEN[game.level("mold")] || BUNG_MOLD_OPEN[0]).map(cellOf); // 쓸 수 있는 칸 자리
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  // ---- 자리 (만드는 화면 칸, 한 칸 = 2도트) ----
  const CELL = { w: 24, h: 16, x0: 11, y0: 41, dx: 26, dy: 16 }; // 틀 칸: 3줄 × 3칸 (왼쪽 철판 안)
  const TUB = { spots: [[100, 63], [116, 63], [132, 63], [100, 91]], w: 16, h: 20 }; // 속 통 (오른쪽 작업대, 바닥 가운데)
  const TRASH = { x: 132, y: 91, w: 16, h: 20 };                  // 버리는 통 (오른쪽 아래)
  const TICKETS = [96, 142, 188];                                 // 주문서 가운데 x (도트, 손님 자리 순서)
  const TICKET_TOP = 22;
  const TICKET_SCALE = 1.4;                                       // 주문서 크기 (카페 주문서 그림을 키워 씀)
  const RACK = { x: 85, y: 120, w: 110, h: 32 };                  // 주문 화면 진열대 (도트, 카운터 위)
  const cellPos = (i) => ({ x: CELL.x0 + (i % 3) * CELL.dx, y: CELL.y0 + Math.floor(i / 3) * CELL.dy });

  // ---- 임시 그림 도구 ----
  // 붕어빵 모양 (머리 왼쪽, 꼬리 오른쪽). cx, cy는 가운데
  function fish(ctx, cx, cy, w, h, fill, line, eye = true) {
    const bw = w * 0.78;
    const bx = cx - w * 0.11;
    ctx.beginPath();
    ctx.ellipse(bx, cy, bw / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.moveTo(bx + bw / 2 - 1.5, cy);
    ctx.lineTo(cx + w / 2, cy - h / 2);
    ctx.lineTo(cx + w / 2, cy + h / 2);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (line) {
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = line;
      ctx.stroke();
    }
    if (eye) {
      ctx.fillStyle = line || "#3a2a24";
      ctx.fillRect(Math.round(bx - bw / 2 + w * 0.14), Math.round(cy - h * 0.2), 1, 1);
    }
  }

  // 받은 그림이 있으면 그 그림 (바닥 가운데 기준)
  const pic = (D, name, cx, by) => BUNG_ART.includes(name) && D.img(`img/bungeoppang/${name}.png`, cx, by);

  // 속 표시 (말풍선, 주문서, 진열대). scale: 그림 크기 배율 (주문서는 작게)
  function miniFish(D, cx, cy, filling, faded, scale = 1) {
    const ctx = D.ctx;
    ctx.globalAlpha = faded ? 0.35 : 1;
    const i = BUNG_ART.includes(`filling-${filling}`) && Tycoon.load(`img/bungeoppang/filling-${filling}.png`);
    if (i) {
      const w = Math.round(i.width * scale), h = Math.round(i.height * scale);
      ctx.drawImage(i, Math.round(cx - w / 2), Math.round(cy - h / 2), w, h);
    } else {
      fish(ctx, cx, cy, 14, 8, "#e0a050", "#7a4a24");
      ctx.beginPath();
      ctx.arc(cx + 1, cy, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = fillingOf(filling).color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---- 굽기 ----
  // 틀 한 칸: state empty(빈 칸) / batter(반죽) / front(앞면 굽는 중) / back(뒷면 굽는 중) / burnt(탐)
  function initStation(game) {
    return {
      cells: Array.from({ length: 9 }, () => ({ state: "empty", filling: null, t0: 0 })),
      sel: "red",       // 지금 넣을 속
      rack: {},         // 진열대 { 속id: 개수 }
      burnt: 0,         // 이번 판에 탄 붕어빵
      lift: {},         // 속 통을 고른 시각 (살짝 들어 올림)
    };
  }

  // 지금 칸이 어느 때인지: cook(굽는 중) / ready(뒤집거나 꺼낼 때) 와 진행 정도
  function phase(game, c, now) {
    const e = now - c.t0, cook = cookMs(game);
    if (e < cook) return { kind: "cook", r: e / cook };
    return { kind: "ready", r: (e - cook) / goodMs };
  }

  function step(game, now) {
    const st = game.rt.station;
    for (const c of st.cells) {
      if ((c.state === "front" || c.state === "back") && now - c.t0 >= cookMs(game) + goodMs) {
        c.state = "burnt";
        st.burnt += 1;
        game.say("붕어빵이 탔어요. 눌러서 버려요.");
      }
    }
  }

  function tapCell(game, i) {
    const st = game.rt.station, c = st.cells[i], now = game.now;
    if (c.state === "empty") { c.state = "batter"; return; }
    if (c.state === "batter") {
      c.state = "front";
      c.filling = st.sel;
      c.t0 = now;
      return;
    }
    if (c.state === "burnt") {
      c.state = "empty";
      c.filling = null;
      return game.say("탄 붕어빵을 버렸어요.");
    }
    const p = phase(game, c, now);
    if (p.kind === "cook") return game.say("아직 덜 익었어요.");
    if (c.state === "front") { c.state = "back"; c.t0 = now; return; }
    // 다 익은 붕어빵 꺼내기 → 진열대
    const n = st.rack[c.filling] || 0;
    if (n >= rackMax(game)) return game.say(`진열대에 ${fillingOf(c.filling).name} 붕어빵 자리가 없어요.`);
    st.rack[c.filling] = n + 1;
    c.state = "empty";
    c.filling = null;
  }

  function pickFilling(game, id) {
    const st = game.rt.station;
    st.sel = id;
    st.lift[id] = game.now + 200;
  }

  // 탄 붕어빵 모두 버리기
  function trashBurnt(game) {
    const st = game.rt.station;
    const burnt = st.cells.filter((c) => c.state === "burnt");
    if (!burnt.length) return game.say("버릴 탄 붕어빵이 없어요.");
    burnt.forEach((c) => { c.state = "empty"; c.filling = null; });
    game.say(`탄 붕어빵 ${burnt.length}개를 버렸어요.`);
  }

  // ---- 주문과 건네기 ----
  function orderCount(kind) {
    if (kind && kind.count) {
      const [a, b] = kind.count;
      return a + Math.floor(Math.random() * (b - a + 1));
    }
    let r = Math.random();
    for (const [n, p] of BUNG_ORDER_COUNTS) {
      if (r < p) return n;
      r -= p;
    }
    return BUNG_ORDER_COUNTS[BUNG_ORDER_COUNTS.length - 1][0];
  }

  // 주문: 개수만큼 연 속에서 하나씩 고름 → 속별로 묶음 (예: 팥 2 + 슈크림 1)
  function createOrder(game, kind) {
    const open = fillingsOpen(game);
    const counts = {};
    for (let i = orderCount(kind); i > 0; i--) {
      const f = pick(open).id;
      counts[f] = (counts[f] || 0) + 1;
    }
    const items = BUNG_FILLINGS.filter((f) => counts[f.id]).map((f) => ({ id: f.id, qty: counts[f.id] }));
    return { items, price: priceOf(items) };
  }
  const priceOf = (items) => items.reduce((s, x) => s + fillingOf(x.id).price * x.qty, 0);

  // 진열대에 주문한 붕어빵이 모두 있을 때만 봉투에 담아 건넴 (모자라면 아무 일 없음)
  function serve(game, order) {
    const rack = game.rt.station.rack;
    const short = order.items.filter((x) => (rack[x.id] || 0) < x.qty);
    if (short.length) return { msg: `진열대에 ${short.map((x) => fillingOf(x.id).name).join(", ")} 붕어빵이 모자라요.` };
    for (const x of order.items) rack[x.id] -= x.qty;
    return { ok: true };
  }

  // ---- 주문 화면 그리기 (도트) ----
  // 겨울밤 포장마차 앞 (임시 그림)
  function drawBg(D) {
    if (pic(D, "bg", Tycoon.W / 2, 120)) return;
    const ctx = D.ctx;
    const sky = ctx.createLinearGradient(0, 0, 0, 120);
    sky.addColorStop(0, "#1f2847");
    sky.addColorStop(1, "#3d4a72");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 280, 120);
    // 멀리 가게들
    for (const [x, w, h] of [[40, 46, 40], [96, 38, 30], [150, 52, 44], [214, 44, 34]]) {
      D.rect(x, 92 - h, w, h, "#2c3458");
      for (let wx = x + 5; wx < x + w - 6; wx += 12) D.rect(wx, 98 - h, 6, 6, "#f3c873");
    }
    // 가로등
    D.rect(252, 40, 2, 52, "#4a4f66");
    D.rect(248, 38, 10, 4, "#f7dc8f");
    // 눈 쌓인 길
    D.rect(0, 88, 280, 32, "#dfe5ef");
    D.rect(0, 88, 280, 2, "#f6f8fb");
    // 눈송이 (늘 같은 자리)
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 30; i++) ctx.fillRect((i * 97) % 276 + 2, (i * 53) % 80 + 16, 1, 1);
    // 천막 처마와 전구
    for (let x = 0; x < 280; x += 20) D.rect(x, 0, 20, 12, (x / 20) % 2 ? "#f3e2c4" : "#d9733e");
    D.rect(0, 12, 280, 2, "#a8502a");
    for (let x = 14; x < 280; x += 36) { D.rect(x, 14, 1, 3, "#5a3a24"); D.rect(x - 1, 17, 3, 3, "#ffd977"); }
    // 왼쪽 천막 기둥과 걷어 올린 비닐
    D.rect(4, 12, 4, 108, "#8a5a34");
    D.rect(8, 14, 22, 10, "rgba(220, 230, 240, 0.55)");
  }

  function drawCounterTop(D) {
    if (pic(D, "counter", Tycoon.W / 2, 200)) return;
    D.rect(0, 118, 280, 24, "#c48a52");
    D.rect(0, 118, 280, 2, "#e0ad74");
    D.rect(0, 142, 280, 58, "#a8703e");
    for (let x = 0; x < 280; x += 40) D.rect(x, 142, 1, 58, "#8f5d32");
  }

  // 진열대: 연 속마다 칸 하나 (붕어빵 그림과 개수)
  function drawCounter(D, now) {
    const st = gameRef.rt.station;
    const open = fillingsOpen(gameRef);
    if (!pic(D, "rack", RACK.x + RACK.w / 2, RACK.y + RACK.h)) {
      D.rect(RACK.x, RACK.y, RACK.w, RACK.h, "#5d6470");
      D.rect(RACK.x + 1, RACK.y + 1, RACK.w - 2, RACK.h - 2, "#c9ced6");
      for (let x = RACK.x + 4; x < RACK.x + RACK.w - 2; x += 4) D.rect(x, RACK.y + 1, 1, RACK.h - 2, "#aeb4be");
    }
    const sw = (RACK.w - 8) / open.length;
    open.forEach((f, i) => {
      const cx = RACK.x + 4 + sw * i + sw / 2;
      const n = st.rack[f.id] || 0;
      miniFish(D, cx - 5, RACK.y + 12, f.id, !n);
      D.text(`${n}`, cx + 8, RACK.y + 12, n ? "#3a2a24" : "#8a8f98", 8);
      D.text(f.name, cx, RACK.y + 22, "#5a4636", 6);
    });
  }

  // 말풍선 안: 속마다 한 줄 (붕어빵 그림, 속 이름, 개수)
  const orderSize = (order) => [36, order.items.length * 11 + 1]; // 속 4가지도 화면 위로 넘치지 않게 한 줄 11도트
  function drawOrder(D, order, x, y) {
    order.items.forEach((it, i) => {
      const cy = y + 6 + i * 11;
      miniFish(D, x + 11, cy, it.id);
      D.text(`×${it.qty}`, x + 26, cy, "#3a2a24", 7);
    });
  }

  // ---- 굽기 화면 그리기 (140 × 100 칸) ----
  function drawStation(D, now) {
    const game = gameRef, st = game.rt.station, ctx = D.ctx;
    if (!pic(D, "brew-bg", 70, 100)) {
      D.rect(0, 0, 140, 24, "#d9824a");                 // 천막 벽
      D.rect(0, 9, 140, 1, "#8f969f");                  // 주문서 줄
      D.rect(0, 24, 140, 76, "#c4c9cf");                // 스테인리스 작업대
      D.rect(0, 24, 140, 1, "#e6e9ec");
      D.rect(6, 24, 96, 66, "#2a2626");                 // 무쇠 철판 (틀 3 × 3)
      D.rect(8, 26, 92, 62, "#373131");
      D.rect(10, 87, 88, 1, "#e07a3a");                 // 새어 나오는 불빛
    }
    const open = openCells(game);
    st.cells.forEach((c, i) => drawCell(D, game, c, i, !open.includes(i), now));
    // 속 통 (연 속만), 고른 통은 살짝 들고 테두리
    fillingsOpen(game).forEach((f, i) => {
      const [x, by] = TUB.spots[i], up = (st.lift[f.id] || 0) > now ? 2 : 0;
      D.shadow(x, by, 16);
      if (!pic(D, `tub-${f.id}`, x, by - up)) {
        D.rect(x - 8, by - 14 - up, 16, 14, "#9aa1ab");
        D.rect(x - 7, by - 13 - up, 14, 4, f.color);
        D.rect(x - 7, by - 9 - up, 14, 9, "#b8bec6");
      }
      D.text(BUNG_FILLING_KEYS[BUNG_FILLINGS.indexOf(f)], x - 6, by - 17 - up, "#5a4636", 4);
      if (st.sel === f.id) {
        D.roundRect(x - 9, by - 19 - up, 18, 21, 3);
        ctx.lineWidth = 1;
        ctx.strokeStyle = "#fff1b8";
        ctx.stroke();
      }
    });
    D.shadow(TRASH.x, TRASH.y, 16);
    if (!pic(D, "trash", TRASH.x, TRASH.y)) {
      D.rect(TRASH.x - 7, TRASH.y - 14, 14, 14, "#7d8590");
      D.rect(TRASH.x - 8, TRASH.y - 15, 16, 2, "#5d646e");
    }
  }

  function drawCell(D, game, c, i, locked, now) {
    const { x, y } = cellPos(i), ctx = D.ctx;
    const cx = x + CELL.w / 2, cy = y + CELL.h / 2;
    const name = locked ? "cell-locked" : cellArt(game, c, now);
    if (pic(D, name, cx, y + CELL.h + 1)) return drawCellTop(D, game, c, i, x, y, locked, now);
    D.rect(x, y, CELL.w, CELL.h, "#1c1919");
    if (name === "cell-locked") {
      D.rect(x + 1, y + 1, CELL.w - 2, CELL.h - 2, "#4d4747");
      for (let k = 0; k < CELL.w; k += 5) D.rect(x + k, y + 8, 3, 1, "#5f5858");
      return drawCellTop(D, game, c, i, x, y, locked, now);
    }
    const open = { "cell-empty": ["#141111", "#3d3636"], "cell-batter": ["#efdfb8", "#b89a6a"],
      "cell-done": ["#e0a050", "#7a4a24"], "cell-burnt": ["#2e201b", "#120d0b"] }[name];
    if (open) fish(ctx, cx, cy, 22, 13, open[0], open[1], name === "cell-done");
    else if (name === `cell-${c.filling}` && c.state === "front") {
      fish(ctx, cx, cy, 22, 13, "#efdfb8", "#b89a6a", false);
      ctx.beginPath();
      ctx.ellipse(cx - 1, cy, 4, 2.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = fillingOf(c.filling).color;
      ctx.fill();
    } else {
      // 뚜껑 닫힘 (cook, flip, cook2): 붕어빵 모양이 도드라진 무쇠 뚜껑과 손잡이
      D.rect(x + 1, y + 1, CELL.w - 2, CELL.h - 2, "#403a3a");
      fish(ctx, cx, cy, 20, 11, "#4a4343", "#5e5656", false);
      const hx = x + CELL.w - 1;
      D.rect(hx, cy - 1, 3, 3, "#8a5a34");
      if (name === "cell-flip") steam(D, cx, y, now);
    }
    if (name === "cell-burnt") smoke(D, cx, y, now);
    if (name === "cell-done" && Math.floor(now / 300) % 2) D.rect(cx - 5, cy - 3, 2, 1, "#fff1c8");
    drawCellTop(D, game, c, i, x, y, locked, now);
  }

  // 칸 위에 얹는 것: 칸 번호 (왼쪽 위, 숫자 키와 같음)와 굽기 막대
  function drawCellTop(D, game, c, i, x, y, locked, now) {
    D.text(String(keyOf(i)), x + 2, y + 2, locked ? "#8a8282" : "#5a4636", 4);
    if (!locked) drawBar(D, game, c, x, y, now);
  }

  // 칸 그림 이름 (요청문 2의 12칸과 같음)
  function cellArt(game, c, now) {
    if (c.state === "empty" || c.state === "batter") return `cell-${c.state}`;
    if (c.state === "burnt") return "cell-burnt";
    const p = phase(game, c, now);
    if (c.state === "front") {
      if (now - c.t0 < BUNG_FILL_SHOW_MS) return `cell-${c.filling}`;
      return p.kind === "cook" ? "cell-cook" : "cell-flip";
    }
    return p.kind === "cook" ? "cell-cook2" : "cell-done";
  }

  // 칸 아래쪽 막대: 굽는 동안 노랗게 차고, 뒤집거나 꺼낼 때는 초록, 타기 직전에는 빨갛게 깜빡임
  function drawBar(D, game, c, x, y, now) {
    if (c.state !== "front" && c.state !== "back") return;
    const p = phase(game, c, now), by = y + CELL.h - 1, bx = x + 5, bw = CELL.w - 10;
    D.rect(bx - 1, by - 1, bw + 2, 3, "#141111");
    if (p.kind === "cook") return D.rect(bx, by, Math.round(bw * p.r), 1, "#e0b24f");
    const danger = p.r > 0.6;
    if (danger && Math.floor(now / 150) % 2) return;
    D.rect(bx, by, Math.round(bw * (1 - p.r)), 1, danger ? "#e05a4a" : "#7fd06a");
  }

  function steam(D, cx, y, now) {
    const ctx = D.ctx;
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    for (let i = 0; i < 3; i++) {
      const t = ((now / 700) + i / 3) % 1;
      ctx.globalAlpha = 1 - t;
      ctx.fillRect(Math.round(cx - 5 + i * 4 + Math.sin(t * 6 + i)), Math.round(y - t * 7), 1, 2);
    }
    ctx.globalAlpha = 1;
  }

  function smoke(D, cx, y, now) {
    const ctx = D.ctx;
    ctx.fillStyle = "rgba(110, 110, 110, 0.8)";
    const t = (now / 900) % 1;
    ctx.globalAlpha = 1 - t;
    ctx.fillRect(Math.round(cx + Math.sin(t * 5) * 2), Math.round(y - t * 8), 2, 2);
    ctx.globalAlpha = 1;
  }

  // 위쪽 주문서 (카페 주문서 그림을 1.4배로 키워 씀). 속마다 한 줄 (속 그림, 개수)
  function drawTickets(D, list) {
    const w = Math.round(28 * TICKET_SCALE), h = Math.round(39 * TICKET_SCALE);
    for (const t of list) {
      const cx = TICKETS[t.spot] + t.shake, top = TICKET_TOP, x = Math.round(cx - w / 2);
      const paper = Tycoon.load("img/cafe/ticket.png");
      if (paper) D.ctx.drawImage(paper, x, top, w, h);
      else D.rect(x, top, w, h, "#fbf5e6");
      t.order.items.forEach((it, i) => {
        const cy = top + 16 + i * 9;
        miniFish(D, cx - 5, cy, it.id);
        D.text(`${it.qty}`, cx + 9, cy, "#3a2a24", 8);
      });
      D.rect(cx - 14, top + h - 7, 28, 2, "#e4ded6");
      D.rect(cx - 14, top + h - 7, Math.round(28 * t.ratio), 2, t.barColor);
    }
  }

  // ---- 누를 수 있는 곳 (칸 좌표) ----
  function stationHotspots(game) {
    const st = game.rt.station;
    const list = [];
    for (const i of openCells(game)) {
      const c = st.cells[i], { x, y } = cellPos(i);
      const name = {
        empty: "반죽 붓기",
        batter: `${fillingOf(st.sel).name} 넣고 굽기`,
        burnt: "탄 붕어빵 버리기",
        front: "뒤집기",
        back: "꺼내기",
      }[c.state];
      list.push({ name, x, y, w: CELL.w, h: CELL.h, act: () => tapCell(game, i) });
    }
    fillingsOpen(game).forEach((f, i) => list.push({ name: `${f.name} 고르기`, x: TUB.spots[i][0] - 8, y: TUB.spots[i][1] - TUB.h, w: TUB.w, h: TUB.h, act: () => pickFilling(game, f.id) }));
    list.push({ name: "탄 붕어빵 모두 버리기", x: TRASH.x - 8, y: TRASH.y - TRASH.h, w: TRASH.w, h: TRASH.h, act: () => trashBurnt(game) });
    return list;
  }

  // 숫자 키 1~9 (위 줄 숫자, 키패드 숫자 모두): 굽기 화면에서 그 번호 칸을 누름
  // Q·W·E·R: 굽기 화면에서 속 고르기 (팥, 슈크림, 초코, 고구마)
  function onKey(game, e) {
    if (game.rt.zone !== "station") return false;
    const k = BUNG_FILLING_KEYS.indexOf(e.code.replace(/^Key/, ""));
    if (k >= 0 && BUNG_FILLINGS[k]) {
      const f = BUNG_FILLINGS[k];
      if (fillingsOpen(game).includes(f)) pickFilling(game, f.id);
      else game.say(`${f.name} 붕어빵은 가게 늘리기에서 열 수 있어요.`);
      return true;
    }
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (!m) return false;
    const n = Number(m[1]), i = cellOf(n);
    if (openCells(game).includes(i)) tapCell(game, i);
    else game.say(`${n}번 칸은 붕어빵 틀을 늘리면 쓸 수 있어요.`);
    return true;
  }

  // ---- HTML (영업 전, 영업 중 도움말, 가게 늘리기 그림) ----
  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  // 목록·버튼용 작은 그림 (임시 도형)
  function iconCanvas(drawFn, size = 40) {
    const c = el("canvas", "cafe-art");
    c.width = size * 2;
    c.height = size * 2;
    c.style.width = `${size}px`;
    c.style.height = `${size}px`;
    const ctx = c.getContext("2d");
    ctx.scale(2, 2);
    drawFn(ctx, size);
    return c;
  }

  // 받은 그림 (가게 늘리기, 메뉴판)
  function artIcon(name, size) {
    const i = el("img", "cafe-art");
    i.src = `img/bungeoppang/${name}.png`;
    i.alt = "";
    if (size) i.style.width = `${size}px`;
    return i;
  }

  function shopIcon(kind, id, lv) {
    if (kind === "unlock" && BUNG_ART.includes(`filling-${id}`)) return artIcon(`filling-${id}`, 26);
    if (id === "mold" && BUNG_ART.includes("mold1")) return artIcon(`mold${Math.min(lv + 1, 3)}`);
    if ((id === "fire" || id === "lamp") && BUNG_ART.includes(id)) return artIcon(id);
    if (id === "shelf" && BUNG_ART.includes("rack")) return artIcon("rack", 40);
    if (kind === "unlock") return iconCanvas((ctx) => {
      fish(ctx, 20, 20, 30, 17, "#e0a050", "#7a4a24");
      ctx.beginPath();
      ctx.arc(22, 20, 4, 0, Math.PI * 2);
      ctx.fillStyle = fillingOf(id).color;
      ctx.fill();
    });
    if (id === "mold") return iconCanvas((ctx) => {
      const open = BUNG_MOLD_OPEN[lv] || BUNG_MOLD_OPEN[0];
      ctx.fillStyle = "#2a2626";
      ctx.fillRect(3, 3, 34, 34);
      for (let i = 0; i < 9; i++) {
        const x = 5 + (i % 3) * 10.5, y = 5 + Math.floor(i / 3) * 10.5;
        ctx.fillStyle = open.includes(keyOf(i)) ? "#141111" : "#5a5454";
        ctx.fillRect(x, y, 9, 9);
        if (open.includes(keyOf(i))) fish(ctx, x + 4.5, y + 4.5, 8, 5, "#3d3636", null, false);
      }
    });
    if (id === "fire") return iconCanvas((ctx) => {
      ctx.fillStyle = "#6b7078";
      ctx.fillRect(8, 30, 24, 5);
      for (const [x, h, c] of [[14, 14, "#4d8fe0"], [20, 20, "#7fb4f0"], [26, 14, "#4d8fe0"]]) {
        ctx.beginPath();
        ctx.moveTo(x - 4, 30); ctx.lineTo(x, 30 - h); ctx.lineTo(x + 4, 30);
        ctx.fillStyle = c;
        ctx.fill();
      }
    });
    if (id === "stove") return iconCanvas((ctx) => {
      ctx.fillStyle = "#5d646e";
      ctx.fillRect(12, 6, 3, 8);                  // 연통
      ctx.fillStyle = "#7d8590";
      ctx.fillRect(9, 12, 22, 22);                // 몸통
      ctx.fillStyle = "#4a4f58";
      ctx.fillRect(9, 12, 22, 2);
      ctx.fillRect(10, 34, 3, 3);
      ctx.fillRect(27, 34, 3, 3);
      ctx.fillStyle = "#f0954a";                  // 불 창
      ctx.fillRect(14, 20, 12, 9);
      ctx.fillStyle = "#ffd977";
      ctx.fillRect(17, 23, 6, 5);
    });
    return iconCanvas((ctx) => {
      ctx.fillStyle = "#8a5a34";
      ctx.fillRect(19, 2, 2, 8);
      ctx.beginPath();
      ctx.ellipse(20, 21, 10, 12, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#f0954a";
      ctx.fill();
      ctx.fillStyle = "#ffd977";
      ctx.fillRect(16, 16, 8, 10);
    });
  }

  function intro() {
    return "빈 칸을 눌러 반죽을 붓고, 한 번 더 눌러 고른 속을 넣어요. 김이 나면 뒤집고, 노릇하게 익으면 꺼내 진열대에 올려요. "
      + "손님을 누르면 주문한 붕어빵을 봉투에 담아 건네요. 때를 놓치면 붕어빵이 타요. "
      + `기다리다 화나서 나간 손님은 실수예요. 실수가 ${BUNG_MODES[0].lives}번 쌓이면 영업이 끝나요.`;
  }

  function menuBoard(game) {
    const box = el("div", "cafe-board");
    box.append(el("h3", "cafe-sub", "메뉴판"));
    for (const f of fillingsOpen(game)) {
      const row = el("div", "cafe-recipe");
      const name = el("span", "cafe-recipe-name");
      name.append(shopIcon("unlock", f.id, 0), document.createTextNode(`${f.name} 붕어빵`));
      row.append(name, el("span", "", `한 개 ${f.price}코인`));
      box.append(row);
    }
    const cook = BUNG_COOK_SECONDS[game.level("fire")] || BUNG_COOK_SECONDS[0];
    box.append(
      el("p", "cafe-note", `한 면이 ${cook}초에 익고, 익은 뒤 ${BUNG_GOOD_SECONDS}초 안에 뒤집거나 꺼내지 않으면 타요.`),
      el("p", "cafe-note", `진열대에는 속마다 ${rackMax(game)}개까지 올릴 수 있어요. 미리 구워 두면 다음 손님에게 바로 건넬 수 있어요.`),
      el("p", "cafe-note", "큰손 손님은 팁을 많이 주고, 급한 손님은 금방 화를 내고, 단체 손님은 4~5개를 한꺼번에 사요."),
    );
    return box;
  }

  function playHelp() {
    return el("p", "cafe-note", "빈 칸 → 반죽 → 속 넣기 → 김이 나면 뒤집기 → 노릇하면 꺼내기. 속 통을 누르거나 Q·W·E·R 키로 넣을 속을 골라요. 굽기 화면에서는 숫자 키 1~9로 같은 번호 칸을 누를 수 있어요. (칸 번호는 숫자 키패드와 같은 자리) ← → 키로 화면을 옮기고, 스페이스로 잠깐 멈춰요.");
  }

  // ---- 엔진에 게임 등록 ----
  let gameRef = null;
  const api = Tycoon.create({
    id: "bungeoppang",
    name: "붕어빵",
    modes: BUNG_MODES,
    guests: BUNG_GUESTS,
    roundSeconds: BUNG_ROUND_SECONDS,
    firstGuestMs: 800,
    lastGuestMs: 8000,
    saveDefaults: { mold: 0, fire: 0, lamp: 0, shelf: 0, stove: 0, mode: BUNG_MODES[0].id },
    upgrades: BUNG_UPGRADES,
    unlocks: BUNG_FILLINGS.filter((f) => f.unlock).map((f) => ({ id: f.id, name: `${f.name} 붕어빵`, desc: `한 개 ${f.price}코인짜리 새 메뉴`, price: f.unlock })),
    zones: { order: "주문", station: "굽기" },
    spawnGap: (d) => (d.lamp ? BUNG_SPAWN_GAP_LAMP : BUNG_SPAWN_GAP),
    patience: (d, m) => Math.round(m.patience * (BUNG_STOVE_MUL[d.stove || 0] || 1)), // 초 단위로 반올림
    createOrder, initStation, step, serve,
    drawBg, drawCounterTop, drawCounter, orderSize, drawOrder, drawStation, drawTickets,
    stationHotspots, onKey,
    intro, menuBoard, playHelp, shopIcon,
  });
  gameRef = api.game;

  // 받은 그림을 미리 불러 둠 (미니게임 목록을 누를 때 한 번)
  let loaded = false;
  const preload = () => {
    if (loaded) return;
    loaded = true;
    BUNG_ART.forEach((n) => Tycoon.load(`img/bungeoppang/${n}.png`));
  };
  for (const id of ["minigame-btn", "bungeoppang-btn"]) {
    const b = document.getElementById(id);
    if (b) b.addEventListener("pointerdown", preload);
  }
  const openNow = api.open;
  api.open = (...a) => { preload(); return openNow(...a); };

  // 미니게임 목록 그림 (그림이 없을 때만 임시 도형)
  const listPic = document.querySelector("#bungeoppang-btn .minigame-pic") || app.querySelector("#bungeoppang-btn .minigame-pic");
  if (listPic && !BUNG_ART.includes("fish")) {
    const c = iconCanvas((ctx) => fish(ctx, 25, 25, 42, 24, "#e0a050", "#7a4a24"), 50);
    c.classList.add("minigame-pic");
    listPic.replaceWith(c);
  }

  return api;
})();
