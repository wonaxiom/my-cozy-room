// =============================================================
// game.js — 기본 설정, 화면 준비, 시간·날씨, 색과 입체 그리기 도우미, 그림 파일, 그림 스타일
// 게임 동작은 game*.js 여러 파일로 나뉘어 있고, index.html에서 이 순서로 불러옵니다:
//   game.js → game-room.js → game-loft.js → game-hero.js → game-pet.js → game-people.js
//   → game-edit.js → game-shop.js → game-zoom.js → game-main.js (마지막에 게임을 시작)
// 앞 파일이 불러와지는 동안에는 뒤 파일의 함수·변수를 아직 쓸 수 없습니다. (클릭 등 나중에 부르는 것은 괜찮음)
// =============================================================

// ---- 기본 설정 ---------------------------------------------------
const W = 160;          // 게임 화면 가로 (도트)
const H = 128;          // 게임 화면 세로 (도트)
const OX = 80;          // 방 안쪽 모서리의 화면 위치
const OY = 49;          // (방을 72로 넓히면서 화면 가운데에 오도록 조금 올림)
const ROOM = 72;        // 바닥 크기 (예전 64에서 넓힘. 위치가 0인 벽 쪽은 그대로라 예전 배치도 그대로 맞음)
const FPS = 30;         // 초당 화면 갱신 수 (낮을수록 컴퓨터가 편함)
const WALK_SPEED = 9;   // 걷는 속도

// 시간대별 하늘 색 [위, 아래]과 방 어둡기
const SKY = {
  dawn: ["#f2b8a2", "#fbe2c6"],
  day: ["#8ec5e8", "#d4ecf7"],
  evening: ["#e5866a", "#f5c07a"],
  night: ["#18223f", "#2f3b66"],
};
const DARKNESS = { dawn: 0.15, day: 0, evening: 0.2, night: 0.5 };

// 날씨: 이름과 방이 더 어두워지는 정도
const WEATHER_NAMES = { clear: "맑음", cloudy: "흐림", rain: "비", snow: "눈", storm: "뇌우" };
const WEATHER_DARK = { clear: 0, cloudy: 0.05, rain: 0.12, snow: 0.04 };

// 테스트용: 주소 뒤에 ?hour=21 을 붙이면 밤 9시처럼 보입니다.
// ?weather=rain 처럼 붙이면 날씨를 고정합니다. (clear, cloudy, rain, snow, storm)
// ?room=attic 처럼 붙이면 해당 방으로 시작합니다.
const params = new URLSearchParams(location.search);
const TEST_HOUR = params.has("hour") ? Number(params.get("hour")) : null;
// ?month=7 처럼 붙이면 그 달처럼 보입니다. (기간 한정 상점 탭 확인용, 1~12)
const TEST_MONTH = params.has("month") ? Number(params.get("month")) : null;

// ---- 화면 준비 ---------------------------------------------------
const app = document.getElementById("app");
const appHome = document.getElementById("app-home");
// 요소 찾기: 방 화면(app)이 작은 창(항상 위)으로 옮겨져 있어도 찾을 수 있게
function byId(id) {
  return document.getElementById(id) || app.querySelector("#" + id);
}
const placeholder = byId("pip-placeholder");
const view = byId("game");
const clockText = byId("clock");
const coinText = byId("coins");
const pipBtn = byId("pip-btn");
const pipNote = byId("pip-note");
const roomName = byId("room-name");
const vctx = view.getContext("2d");

// 작은 해상도로 그린 뒤 크게 확대해서 도트 느낌을 냅니다.
// 화면은 3배 촘촘하게 그립니다. (도트 한 칸 = 3×3, 안경테처럼 가는 선은 그 1/3 굵기로)
const RES = 3;
const buf = document.createElement("canvas");
buf.width = W * RES;
buf.height = H * RES;
let ctx = buf.getContext("2d"); // 미리보기를 그릴 때 잠시 바뀝니다.

const shade = document.createElement("canvas");
shade.width = W * RES;
shade.height = H * RES;
const sctx = shade.getContext("2d");

let save = Save.load(); // 친구 방을 구경하는 동안에는 잠시 친구의 공개 정보로 바뀝니다.
let visiting = null;    // 친구 방 구경 중이면 { id, name }
let ownSave = null;     // 구경하는 동안 맡겨 둔 내 저장 데이터
// 실시간 접속: 캐릭터가 새로 움직이기 시작하면 friends.js가 다른 화면에 알립니다.
const Net = { onHeroMove: null, onGuestMove: null };
let time = 0; // 게임 시작 후 흐른 시간(초)

// ---- 시간 --------------------------------------------------------
function now() {
  const d = new Date();
  if (TEST_HOUR !== null) d.setHours(TEST_HOUR);
  if (TEST_MONTH !== null) d.setMonth(TEST_MONTH - 1, 15);
  return d;
}

function hourNow() {
  const d = now();
  return d.getHours() + d.getMinutes() / 60;
}

function phaseOf(h) {
  if (h >= 5 && h < 7) return "dawn";
  if (h >= 7 && h < 17) return "day";
  if (h >= 17 && h < 19) return "evening";
  return "night";
}

// ---- 날씨 --------------------------------------------------------
// 사는 곳을 골랐으면 그 도시의 실제 날씨를, 아니면 3시간마다 바뀌는 무작위 날씨를 씁니다.
let weather = "clear";
let storm = false; // 천둥번개 (비가 오면서 가끔 번쩍임)
const WEATHER_KEY = "cozyroom-weather";
const WEATHER_REFRESH = 30 * 60 * 1000; // 30분마다 새로 받아오기
let realWeather = null; // { city, kind, at }
try { realWeather = JSON.parse(localStorage.getItem(WEATHER_KEY)); } catch (e) { realWeather = null; }

function myCity() {
  return CITIES.find((c) => c.id === (save.profile && save.profile.city)) || null;
}

// 날씨 코드(WMO)를 게임 날씨로 바꿉니다.
function weatherFromCode(code) {
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if (code >= 95) return "storm"; // 뇌우
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) return "rain";
  if (code >= 2) return "cloudy"; // 구름 많음, 흐림, 안개
  return "clear";
}

async function refreshWeather(force) {
  const city = myCity();
  if (!city) return;
  if (!force && realWeather && realWeather.city === city.id && Date.now() - realWeather.at < WEATHER_REFRESH) return;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=weather_code`;
    const res = await fetch(url);
    const json = await res.json();
    realWeather = { city: city.id, kind: weatherFromCode(json.current.weather_code), at: Date.now() };
    localStorage.setItem(WEATHER_KEY, JSON.stringify(realWeather));
  } catch (e) {
    // 받아오지 못하면 무작위 날씨로 대신합니다.
  }
}

// 실제 날씨 (3시간 넘게 못 받아왔으면 쓰지 않음)
function cityWeather() {
  const city = myCity();
  if (!city || !realWeather || realWeather.city !== city.id) return null;
  if (Date.now() - realWeather.at > 3 * 60 * 60 * 1000) return null;
  return realWeather.kind;
}

setInterval(() => refreshWeather(), 5 * 60 * 1000);

function weatherNow() {
  if (params.has("weather")) return params.get("weather");
  const real = cityWeather();
  if (real) return real;
  const d = now();
  const localHours = (d.getTime() - d.getTimezoneOffset() * 60000) / 3600000;
  const block = Math.floor(localHours / 3);
  const x = Math.sin(block * 12.9898) * 43758.5453;
  const r = x - Math.floor(x);
  if ([11, 0, 1].includes(d.getMonth())) {
    return r < 0.2 ? "snow" : r < 0.28 ? "rain" : r < 0.5 ? "cloudy" : "clear"; // 12~2월
  }
  if ([5, 6, 7].includes(d.getMonth()) && r < 0.05) return "storm"; // 6~8월에는 가끔 천둥번개
  return r < 0.2 ? "rain" : r < 0.45 ? "cloudy" : "clear";
}

function darknessOf(phase) {
  return Math.min(0.6, DARKNESS[phase] + WEATHER_DARK[weather]);
}

function isSleepTime(h) {
  return h >= 23 || h < 7;
}

// ---- 현재 방 -----------------------------------------------------
let room = null;     // 지금 보고 있는 방 (rooms.js의 ROOMS 중 하나, 또는 같은 방을 더 산 추가 방)
let items = [];      // 이 방에 놓인 가구들
let floorItems = [], wallItems = [], objects = [], blockers = [];

// ---- 색 도우미 ---------------------------------------------------
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// 두 색을 섞어서 "#rrggbb"로 (다시 섞을 수 있게)
function mixHex(a, b, t) {
  const pa = hexToRgb(a), pb = hexToRgb(b);
  return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

function mixColor(a, b, t) {
  const pa = hexToRgb(a), pb = hexToRgb(b);
  const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// 색 이름 → 실제 색 (방마다 바꾼 색이 있으면 그 색을 씁니다)
let activeColors = {}; // 지금 방의 틀 색 + 벽지 + 바닥 색
function colorOf(key) {
  return activeColors[key] || PALETTE[key] || key;
}

let shadeCache = {};
function shadeOf(key, amount) {
  const id = key + amount;
  if (!shadeCache[id]) {
    const base = colorOf(key);
    shadeCache[id] = base.startsWith("#")
      ? mixColor(base, amount > 0 ? "#ffffff" : "#000000", Math.abs(amount))
      : base;
  }
  return shadeCache[id];
}

// ---- 입체 그리기 도우미 ------------------------------------------
// 방 좌표(x, y, z)를 화면 좌표로 바꿉니다.
let viewOX = OX, viewOY = OY; // 미리보기를 그릴 때 잠시 바뀝니다.
// 방과 가구를 조금 작게 그려서 캐릭터가 상대적으로 커 보이게 합니다. (ver.하찮·세밀 모두 같은 크기)
// (캐릭터 도트는 크기를 바꾸면 고르지 않게 깨지므로, 대신 방 쪽을 줄임)
const WORLD_SCALE = 0.8;
let WS = 1;
function project(x, y, z) {
  return { x: viewOX + (x - y) * WS, y: viewOY + ((x + y) / 2 - z) * WS };
}

// 다각형을 도트 경계가 또렷하게 칠합니다.
// ver.세밀에서는 1/3칸 단위로 칠해서 경계가 더 매끄럽습니다.
function fillPoly(c, pts, color) {
  const u = typeof artStyle !== "undefined" && artStyle === "detail" ? 1 / RES : 1;
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  c.fillStyle = color;
  for (let row = Math.floor(minY / u); row < Math.ceil(maxY / u); row++) {
    const yc = (row + 0.5) * u;
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a.y <= yc && b.y > yc) || (b.y <= yc && a.y > yc)) {
        xs.push(a.x + ((yc - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x1 = Math.ceil(xs[i] / u - 0.5), x2 = Math.ceil(xs[i + 1] / u - 0.5);
      if (x2 > x1) c.fillRect(x1 * u, row * u, (x2 - x1) * u, u);
    }
  }
}

// 방 좌표로 된 점 목록을 다각형으로 칠하기
function poly(points, color) {
  fillPoly(ctx, points.map((p) => project(...p)), colorOf(color));
}

function quad(a, b, c2, d, color) {
  poly([a, b, c2, d], color);
}

// 상자 하나 그리기. 윗면은 밝게, 오른쪽 면은 어둡게.
// color 대신 { top, left, right }로 면마다 색을 정할 수도 있습니다.
function box(x, y, z, w, d, h, color) {
  const faces = typeof color === "object"
    ? { top: colorOf(color.top), left: colorOf(color.left), right: colorOf(color.right) }
    : { top: shadeOf(color, 0.15), left: colorOf(color), right: shadeOf(color, -0.18) };
  quad([x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h], faces.left);
  quad([x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h], faces.right);
  quad([x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h], faces.top);
}

// 왼쪽 벽(x = 0) 위의 사각형
function wallLeftRect(y1, y2, z1, z2, color) {
  quad([0, y1, z1], [0, y2, z1], [0, y2, z2], [0, y1, z2], color);
}

// 오른쪽 벽(y = 0) 위의 사각형
function wallRightRect(x1, x2, z1, z2, color) {
  quad([x1, 0, z1], [x2, 0, z1], [x2, 0, z2], [x1, 0, z2], color);
}

function dot(x, y, z, color) {
  const p = project(x, y, z);
  ctx.fillStyle = colorOf(color);
  ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
}

// 바닥이나 벽 위의 직선 (점을 촘촘히 찍어서)
function line(a, b, color) {
  const len = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]));
  const steps = Math.max(1, Math.ceil(len * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    dot(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, color);
  }
}

// plain: 하트·Zzz 같은 효과는 ver.세밀에서도 원래 도트 그대로
function drawSprite(rows, x, y, colors, flip, plain = false) {
  if (artStyle === "detail" && !plain) {
    drawSpriteDetail(rows, x, y, colors, flip);
    return;
  }
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const key = colors[row[c]];
      if (!key) continue;
      ctx.fillStyle = colorOf(key);
      ctx.fillRect(x + (flip ? row.length - 1 - c : c), y + r, 1, 1);
    }
  }
}

// ---- ver.세밀 글자 그림 (캐릭터, 반려동물, 효과) --------------------
// 글자 그림을 3배로 키우면서(Scale3x) 비스듬한 모서리를 둥글게 다듬고,
// 테두리 음영·윗부분 윤기·눈 반짝임·얇은 입을 더합니다.
// 한 번 만든 그림은 기억해 두고 다시 씁니다.
const spriteCache = new Map();

function drawSpriteDetail(rows, x, y, colors, flip) {
  const key = rows.join("/") + "|" + Object.entries(colors).map(([k, v]) => k + colorOf(v)).join(",") + (flip ? "|f" : "");
  let canvas = spriteCache.get(key);
  if (!canvas) {
    if (spriteCache.size > 300) spriteCache.clear();
    canvas = renderSpriteDetail(rows, colors, flip);
    spriteCache.set(key, canvas);
  }
  ctx.drawImage(canvas, x - 1 / 3, y - 1 / 3, canvas.width / 3, canvas.height / 3);
}

// Scale3x: 글자 그림 한 칸을 3×3칸으로 (모서리를 대각선으로 이어 줌)
// 둥글게 다듬는 건 머리카락(H)·피부(S)·털(K)·코(N)만. 옷과 신발은 각진 모양 그대로.
const SMOOTH = "HSKN";
function scale3x(grid) {
  const h = grid.length, w = grid[0].length;
  const at = (r, c) => (r < 0 || c < 0 || r >= h || c >= w ? "." : grid[r][c]);
  const out = Array.from({ length: h * 3 }, () => new Array(w * 3).fill("."));
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const A = at(r - 1, c - 1), B = at(r - 1, c), C = at(r - 1, c + 1);
      const D = at(r, c - 1), E = at(r, c), F = at(r, c + 1);
      const G = at(r + 1, c - 1), H = at(r + 1, c), I = at(r + 1, c + 1);
      let e = [E, E, E, E, E, E, E, E, E];
      if (B !== H && D !== F && (E === "." || SMOOTH.includes(E))) {
        e = [
          D === B ? D : E,
          (D === B && E !== C) || (B === F && E !== A) ? B : E,
          B === F ? F : E,
          (D === B && E !== G) || (D === H && E !== A) ? D : E,
          E,
          (B === F && E !== I) || (H === F && E !== C) ? F : E,
          D === H ? D : E,
          (D === H && E !== I) || (H === F && E !== G) ? H : E,
          H === F ? F : E,
        ];
      }
      for (let i = 0; i < 9; i++) {
        const v = e[i] === "." || SMOOTH.includes(e[i]) ? e[i] : E; // 옷 색이 번져 나오지 않게
        out[r * 3 + Math.floor(i / 3)][c * 3 + (i % 3)] = v;
      }
    }
  }
  return out;
}

// 얼굴 부분(눈·입·볼)은 키우기 전 칸 단위로 따로 그림
const FACE_KEYS = "EBMO";

// ver.세밀 캐릭터 몸 (목 아래 7줄): 글자 그림 대신 1/3칸 단위로 직접 그립니다.
// 글자 그림에서 옷 모양(줄무늬·후드·카라), 하의(바지·반바지·치마), 동작(가만히·걷기1·걷기2)을 읽어 옵니다.
function heroBodyDetail(body) {
  const W = 30, H = 21;
  const g = Array.from({ length: H }, () => new Array(W).fill("."));
  const fill = (x1, y1, x2, y2, ch) => {
    for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) g[y][x] = ch;
  };
  const hood = body[0][2] === "C";
  const collar = body[0].includes("W");
  const stripe = body[1].includes("D") || body[3].includes("D");
  const skirt = body[5] === ".PPPPPPPP.";
  const shorts = body[5].includes("S");
  const pose = body[6] === ".FF....FF." ? "apart" : body[6] === "...FFFF..." ? "together" : "stand";

  // 하의
  if (skirt) {
    fill(9, 12, 21, 13, "P");
    fill(8, 13, 22, 15, "P");
    fill(7, 15, 23, 17, "P");
  } else {
    fill(9, 12, 21, 14, "P");
  }
  const legs = pose === "apart" ? [[7, 13], [17, 23]] : pose === "together" ? [[10, 14], [16, 20]] : [[9, 14], [16, 21]];
  for (const [x1, x2] of legs) {
    if (skirt) fill(x1 + 1, 17, x2 - 1, 18, "S");
    else if (shorts) { fill(x1, 14, x2, 16, "P"); fill(x1 + 1, 16, x2 - 1, 18, "S"); }
    else fill(x1, 14, x2, 18, "P");
    fill(x1 - 1, 18, x2, 21, "F"); // 신발 (앞코가 조금 더 넓게)
  }

  // 상의
  fill(12, 0, 18, 2, "S");                 // 목
  fill(9, 1, 21, 2, "C");
  fill(8, 2, 22, 12, "C");                 // 몸통
  fill(5, 3, 8, 6, "C"); fill(22, 3, 25, 6, "C");   // 소매
  fill(6, 2, 8, 3, "C"); fill(22, 2, 24, 3, "C");
  fill(5, 6, 7, 11, "S"); fill(23, 6, 25, 11, "S"); // 팔과 손
  if (stripe) {
    for (const y of [4, 7, 10]) fill(8, y, 22, y + 1, "D");
    fill(5, 4, 8, 5, "D"); fill(22, 4, 25, 5, "D");
  }
  if (hood) { fill(9, 0, 12, 2, "C"); fill(18, 0, 21, 2, "C"); }
  if (collar) { fill(11, 1, 13, 3, "W"); fill(17, 1, 19, 3, "W"); }
  return g;
}

function renderSpriteDetail(rows, colors, flip) {
  const h = rows.length, w = rows[0].length;
  // 얼굴 칸은 주변 피부(S)로 바꿔서 키운 뒤 따로 그림
  const skin = colors.S ? "S" : colors.K ? "K" : null; // 얼굴 바탕 (사람은 피부, 반려동물은 털)
  const grid = rows.map((r) => r.split("").map((ch) => (FACE_KEYS.includes(ch) && colors[ch] && skin ? skin : ch)));
  // 캐릭터(사람)는 머리만 키우고 몸은 따로 그림
  const person = colors.S && colors.C && w === 10 && h >= 14;
  const big = person
    ? scale3x(grid.slice(0, h - 7)).concat(heroBodyDetail(rows.slice(h - 7)))
    : scale3x(grid);
  const H = h * 3, W = w * 3;
  const c = document.createElement("canvas");
  c.width = W + 2; // 외곽선 자리 (위아래 좌우 1칸씩)
  c.height = H + 2;
  const g = c.getContext("2d");
  const empty = (r, cc) => r < 0 || cc < 0 || r >= H || cc >= W || !colors[big[r][cc]];
  const px = (r, cc, color) => {
    g.fillStyle = color;
    g.fillRect((flip ? W - 1 - cc : cc) + 1, r + 1, 1, 1);
  };
  // 외곽선: 그림 바로 바깥 칸을 진하게
  for (let r = -1; r <= H; r++) {
    for (let cc = -1; cc <= W; cc++) {
      if (!empty(r, cc)) continue;
      if (!empty(r - 1, cc) || !empty(r + 1, cc) || !empty(r, cc - 1) || !empty(r, cc + 1)) px(r, cc, OUTLINE);
    }
  }
  const SHINY = "HK"; // 윗부분에 윤기가 도는 부분 (머리카락, 반려동물 털)
  for (let r = 0; r < H; r++) {
    for (let cc = 0; cc < W; cc++) {
      const k = big[r][cc];
      if (!colors[k]) continue;
      let color = colorOf(colors[k]);
      if (!color.startsWith("#")) { px(r, cc, color); continue; }
      const below = empty(r + 1, cc) || big[r + 1][cc] !== k;
      const above = empty(r - 1, cc) || big[r - 1][cc] !== k;
      const limb = person && k === "S" && r >= (h - 7) * 3; // 가는 팔다리는 옆 음영을 빼서 칙칙하지 않게
      const side = !limb && (empty(r, cc - 1) || empty(r, cc + 1));
      if (empty(r + 1, cc) || (side && !empty(r + 1, cc))) color = mixColor(color, "#000000", side ? 0.22 : 0.18);
      else if (below) color = mixColor(color, "#000000", 0.12);
      else if (above && SHINY.includes(k)) color = mixColor(color, "#ffffff", 0.22);
      px(r, cc, color);
    }
  }
  // 머리카락 결: 윤기 아래쪽에 짧은 밝은 줄
  for (let r = 1; r < H - 1; r++) {
    for (let cc = 1; cc < W - 1; cc++) {
      if (big[r][cc] === "H" && big[r - 1][cc] === "H" && big[r - 2] && big[r - 2][cc] !== "H" && cc % 4 === 1 && colors.H) {
        px(r, cc, mixColor(colorOf(colors.H), "#ffffff", 0.3));
      }
    }
  }
  // 얼굴 (눈, 볼, 입)
  const cell = (r, cc) => (r >= 0 && r < h && cc >= 0 && cc < w ? rows[r][cc] : ".");
  for (let r = 0; r < h; r++) {
    for (let cc = 0; cc < w; cc++) {
      const k = rows[r][cc];
      if (!FACE_KEYS.includes(k) || !colors[k]) continue;
      const color = colorOf(colors[k]);
      const x0 = cc * 3, y0 = r * 3;
      if (k === "E") {
        const wide = cell(r, cc - 1) === "E" || cell(r, cc + 1) === "E";
        if (wide) {
          for (let i = 0; i < 3; i++) px(y0 + 1, x0 + i, color); // 가늘게 뜬 눈
        } else {
          const tall = cell(r + 1, cc) === "E", top = cell(r - 1, cc) !== "E";
          for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) px(y0 + j, x0 + (cc < w / 2 ? 1 : 0) + i, color);
          if (top) px(y0, x0 + (cc < w / 2 ? 1 : 0), "#ffffff"); // 반짝임
          if (tall) continue;
        }
      } else if (k === "B") {
        px(y0 + 1, x0, color); px(y0 + 1, x0 + 1, color); px(y0 + 1, x0 + 2, color);
      } else if (k === "M") {
        const left = cell(r, cc - 1) !== "M", right = cell(r, cc + 1) !== "M";
        for (let i = 0; i < 3; i++) px(y0 + 1, x0 + i, color);
        if (left) px(y0, x0, color);
        if (right) px(y0, x0 + 2, color);
      } else if (k === "O") {
        const L = cell(r, cc - 1) !== "O", R = cell(r, cc + 1) !== "O", T = cell(r - 1, cc) !== "O", Bt = cell(r + 1, cc) !== "O";
        for (let j = 0; j < 3; j++) {
          for (let i = 0; i < 3; i++) {
            const corner = ((T && j === 0) || (Bt && j === 2)) && ((L && i === 0) || (R && i === 2));
            if (!corner) px(y0 + j, x0 + i, color);
          }
        }
      }
    }
  }
  return c;
}

// ---- 그림 파일 불러오기 -------------------------------------------
const images = {};

function loadImage(src) {
  if (!src || images[src]) return;
  const img = new Image();
  img.onload = () => { img.ready = true; };
  img.onerror = () => { console.warn("그림 파일을 찾을 수 없어요: " + src); };
  img.src = src;
  images[src] = img;
}

function readyImage(src) {
  const img = src && images[src];
  return img && img.ready ? img : null;
}

Object.values(FURNITURE).forEach((f) => { loadImage(f.image); loadImage(f.imageOff); loadImage(f.imageSimple); loadImage(f.imageSimpleOff); loadImage(f.imageOpen); loadImage(f.imageSimpleOpen); loadImage(f.imageBack); loadImage(f.imageSimpleBack); (f.imageOn || []).concat(f.imageSimpleOn || []).forEach(loadImage); });
if (CHARACTER_SHEET) loadImage(CHARACTER_SHEET.image);

// 가구에 쓸 그림 (없거나 아직 못 불러왔으면 null → 상자로 그림)
// 냉장고처럼 문이 열리는 가구: 캐릭터가 문을 열고 안을 들여다보는 동안만 열림
function isOpenNow(item) {
  return !!item.imageOpen && hero.mode === "fridge" && !!hero.use && hero.use.item === item;
}

// 그림 가구의 뒤쪽(180도 돌린) 그림을 쓰는 방향인지: rot 2·3이고 imageBack이 있을 때
function backSrc(item) {
  return artStyle === "simple" && item.imageSimple ? item.imageSimpleBack : item.imageBack;
}
function backView(item) {
  return !item.parts && item.type !== "wall" && rotOf(item) >= 2 && !!readyImage(backSrc(item));
}

// 다음 방향: 뒤쪽 그림이 없는 그림 가구는 두 방향(원래·뒤집기)만 오감
function nextRot(item) {
  const four = item.parts || !item.image || !!backSrc(item);
  return (rotOf(item) + 1) % (four ? 4 : 2);
}

function itemImage(item) {
  if (backView(item)) return readyImage(backSrc(item));
  if (laundryOn(item)) {
    // 돌아가는 세탁기는 그림 두 장을 번갈아, 빨래가 널린 건조대는 한 장
    const list = simpleArtOf(item) ? item.imageSimpleOn : item.imageOn;
    const on = readyImage(list[Math.floor(time * 2) % list.length]);
    if (on) return on;
  }
  if (isOpenNow(item)) {
    const open = readyImage(simpleArtOf(item) ? item.imageSimpleOpen : item.imageOpen);
    if (open) return open;
  }
  if (simpleArtOf(item)) {
    if (item.light && !isLit(item) && item.imageSimpleOff) return readyImage(item.imageSimpleOff) || simpleArtOf(item);
    return simpleArtOf(item);
  }
  if (item.light && !isLit(item) && item.imageOff) {
    return readyImage(item.imageOff) || readyImage(item.image);
  }
  return readyImage(item.image);
}

// ver.하찮용 그림 (있고 불러왔으면)
function simpleArtOf(item) {
  return artStyle === "simple" && item.imageSimple ? readyImage(item.imageSimple) : null;
}

// 그림을 놓을 위치: 그림 맨 아래 = 가구 바닥의 가장 앞 모서리
function imageRect(item, img) {
  const [w, d] = turned(item, item.size);
  const left = project(item.x, item.y + d, item.z).x;
  const bottom = project(item.x + w, item.y + d, item.z).y;
  const [ox, oy] = item.offset || [0, 0];
  // hires 그림은 그림 1픽셀이 화면 1픽셀(1/3칸), 예전 그림은 1픽셀이 1칸
  const hi = item.hires && !simpleArtOf(item); // ver.하찮 그림은 1픽셀이 1칸
  const iw = hi ? img.width / RES : img.width, ih = hi ? img.height / RES : img.height;
  const x = hi ? left + ox : Math.round(left + ox), y = hi ? bottom - ih + oy : Math.round(bottom - ih + oy);
  return { x, y, w: iw, h: ih };
}

// ---- 그림 스타일 ---------------------------------------------------
// "simple" = ver.하찮 (기본), "detail" = ver.세밀 (data.js의 detail 상자를 씀)
// 보는 사람 기기에만 저장합니다. (친구 방에 놀러 가도 내가 고른 스타일로 보임)
const ART_KEY = "cozyroom-art";
let artStyle = "simple";
try { artStyle = localStorage.getItem(ART_KEY) === "detail" ? "detail" : "simple"; } catch (e) { /* 저장소를 못 쓰면 기본 */ }

const artBtn = byId("art-btn");
function showArtStyle() {
  artBtn.textContent = artStyle === "detail" ? "ver.세밀" : "ver.하찮";
}
showArtStyle();
artBtn.addEventListener("click", () => {
  artStyle = artStyle === "detail" ? "simple" : "detail";
  try { localStorage.setItem(ART_KEY, artStyle); } catch (e) { /* 이번에만 적용 */ }
  showArtStyle();
  setOrigin(room);
  afterLayoutChange();
  renderBag();
  if (!shopEl.hidden) renderShop();
  if (typeof Friends !== "undefined") Friends.redraw(); // 친구 창 캐릭터 그림도 바로 바꿈
  toast(artStyle === "detail" ? "ver.세밀로 볼게요." : "ver.하찮으로 볼게요.");
});

// 상자 목록 (parts가 없으면 size 크기의 상자 하나)
function rawParts(item) {
  if (artStyle === "detail" && item.detail) return item.detail;
  if (item.parts) return item.parts;
  if (item.size) return [[0, 0, 0, item.size[0], item.size[1], item.size[2] || 10, "wood"]];
  return [];
}
