// =============================================================
// rooms.js — 방 종류
// 방을 추가하고 싶으면 ROOMS 목록에 하나를 더 적으면 됩니다.
// =============================================================
//
// shape    : 방 모양. "box"(네모난 방) / "attic"(삼각 지붕 다락방) / "round"(원형 탑방) / "train"(기차 객실)
// width, depth : 바닥 크기 (기본 72 x 72, game.js의 ROOM)
// loft, stairs : (네모난 방만) 복층 방의 2층과 계단. 자세한 설명은 game-loft.js 맨 위
// ladder       : 방 앞 왼쪽 가장자리의 바닥 문과 아래로 내려가는 사다리 위치 (x). game-room.js의 drawOutsideFront
// outside      : 방 바깥 모습. "tree"면 방이 큰 나무 위에 얹힘 (줄기·가지·나뭇잎, 창밖에도 나뭇잎). game-room.js의 drawOutside
// notch    : (네모난 방만) 바닥 앞쪽 오른편 모서리를 [가로, 세로]만큼 잘라 L자 방으로. 캐릭터는 안쪽 모서리를 돌아서 걸음
// grow     : 방 넓히기 한 단계마다 늘어나는 [가로, 세로] 길이 (없으면 가로·세로 모두 ROOM_GROW_STEP)
// offset   : 화면에서 방 위치를 옮기는 값 [좌우, 위아래] (방이 가운데 오도록)
// price    : 방을 여는 가격 (0이면 처음부터 열려 있음)
// points   : 코인 대신 출석 상점에서 도장 포인트로 여는 방 (attendance.js의 ATT_SHOP과 서버 함수에 같은 값)
// colors   : 이 방의 틀 색 (벽 윗면, 모서리, 걸레받이, 창틀 등)
// wallpaper: 기본 벽지 (아래 WALLPAPERS의 id)
// floor    : 기본 바닥 (아래 FLOORS의 id)
// decor    : 처음부터 벽에 걸려 있는 창문·시계 (꾸미기에서 옮기거나 보관함에 넣을 수 있음)
//            flip: true면 왼쪽 벽, 아니면 오른쪽 벽
// windows  : 옮길 수 없는 창문 (원형 탑방처럼 둥근 벽에 붙은 것). style은 "curtain"(커튼) / "shoji"(미닫이 창) / "round"(둥근 창) / "train"(기차 창)
//            wall은 "left"(왼쪽 벽) / "right"(오른쪽 벽) / "round"(둥근 벽)
//            네모 창은 벽을 따라 y1~y2, 높이 z1~z2 범위 / 둥근 창은 중심(cy, cz)과 반지름(r)
// clock    : 옮길 수 없는 벽시계 위치 [x, y, z] (둥근 벽용, 없으면 null)
// layout   : 처음 시작할 때 놓여 있는 가구. id는 data.js의 FURNITURE 이름, x·y·z는 위치
//            (처음 한 번만 쓰이고, 이후에는 직접 꾸민 배치가 저장됩니다)

const ROOMS = [
  {
    id: "studio",
    name: "원룸",
    shape: "box",
    price: 0,
    wallHeight: 44,
    colors: {},
    wallpaper: "creamDots",
    floor: "oak",
    windows: [],
    clock: null,
    decor: [
      { id: "windowCurtain", x: 0, y: 9, z: 13, flip: true },
      { id: "wallClock", x: 3, y: 0, z: 28 },
    ],
    layout: [
      { id: "mattress", x: 38, y: 1, z: 0 },
      { id: "lamp", x: 32, y: 2, z: 0 },
    ],
  },
  {
    id: "tatami",
    name: "다다미방",
    shape: "box",
    wallHeight: 44,
    price: 1000,
    colors: {
      wallTop: "#7a5236",
      wallEdge: "#5a3b26",
      baseboard: "#6e4a30",
      floorEdge: "#6e4a30",
      windowFrame: "#6e4a30",
    },
    wallpaper: "plasterBeams",
    floor: "tatami",
    windows: [],
    clock: null,
    decor: [{ id: "windowShoji", x: 0, y: 11, z: 4, flip: true }],
    layout: [],
  },
  {
    id: "attic",
    name: "다락방",
    shape: "attic",
    kneeHeight: 12,
    peakHeight: 56,
    price: 1000,
    colors: {
      wallTop: "#8a6244",
      wallEdge: "#6b4a33",
      baseboard: "#8a6244",
      floorEdge: "#6b4a33",
      windowFrame: "#7a5034",
    },
    wallpaper: "woodPlanks",
    floor: "darkWood",
    windows: [],
    clock: null,
    decor: [
      { id: "windowRound", x: 0, y: 21, z: 17, flip: true },
      { id: "wallClock", x: 0, y: 47, z: 9, flip: true },
    ],
    layout: [],
  },
  {
    id: "tower",
    name: "원형 탑방",
    shape: "round",
    price: 1500,
    wallHeight: 46,
    colors: {
      wallTop: "#a39a90",
      wallEdge: "#857b72",
      baseboard: "#857b72",
      floorEdge: "#6b4a33",
      windowFrame: "#7a5034",
    },
    wallpaper: "stoneBricks",
    floor: "darkWood",
    windows: [{ style: "curtain", wall: "round", y1: 25, y2: 45, z1: 18, z2: 36 }],
    clock: [32.2, 0.9, 35],
    layout: [],
  },
  {
    id: "train",
    name: "기차 객실",
    shape: "train",
    price: 1500,
    width: 72,
    depth: 28,
    grow: [12, 4], // 넓히면 객실이 길이 12칸, 폭 4칸씩 커짐
    wallHeight: 38,
    offset: [-18, 4],
    colors: {
      wallTop: "#2f5d50",
      wallEdge: "#24493f",
      baseboard: "#5a3b26",
      floorEdge: "#24493f",
      windowFrame: "#ece5d6",
    },
    wallpaper: "trainPanel",
    floor: "redCarpet",
    windows: [],
    clock: null,
    decor: [
      { id: "windowTrain", x: 6, y: 0, z: 10 },
      { id: "windowTrain", x: 28, y: 0, z: 10 },
      { id: "windowTrain", x: 50, y: 0, z: 10 },
    ],
    layout: [],
  },
  {
    // L자 거실: 바닥 앞쪽 오른편이 잘린 L자 모양 (notch). 뒤쪽은 넓고, 왼쪽이 앞으로 길게 나옴
    // 다른 방보다 조금 커서(80) 화면 가운데에 오도록 조금 올리고, 넓히기는 한 단계에 4씩
    id: "lroom",
    name: "L자 거실",
    shape: "box",
    width: 80,
    depth: 80,
    notch: [32, 32],
    grow: [4, 4],
    offset: [0, -4],
    price: 2000,
    wallHeight: 44,
    colors: {},
    wallpaper: "sagePanel",
    floor: "lightOak",
    windows: [],
    clock: null,
    decor: [
      { id: "windowCurtain", x: 0, y: 20, z: 13, flip: true },
      { id: "windowCurtain", x: 42, y: 0, z: 13 },
      { id: "wallClock", x: 30, y: 0, z: 28 },
    ],
    layout: [
      { id: "rug", x: 12, y: 54, z: 0 },
      { id: "cushion", x: 20, y: 60, z: 0 },
      { id: "lamp", x: 2, y: 2, z: 0 },
    ],
  },
  {
    // 복층 A: 오른쪽 벽을 따라 2층(다락 바닥)이 있고, 앞쪽 계단으로 오르내림
    // 벽이 높아서(64) 화면 가운데에 오도록 조금 내림
    id: "loftA",
    name: "복층 A",
    shape: "box",
    loft: { depth: 26, z: 24 },
    stairs: { at: 44, width: 10, length: 24 },
    offset: [0, 11],
    price: 3000,
    wallHeight: 64,
    colors: {},
    wallpaper: "loftPlaster",
    floor: "lightOak",
    windows: [],
    clock: null,
    decor: [
      { id: "windowCurtain", x: 0, y: 34, z: 14, flip: true },
      { id: "windowCurtain", x: 14, y: 0, z: 32 },
      { id: "wallClock", x: 58, y: 0, z: 44 },
    ],
    layout: [
      { id: "rug", x: 14, y: 40, z: 0 },
      { id: "cushion", x: 22, y: 46, z: 0 },
      { id: "lamp", x: 2, y: 30, z: 0 },
    ],
  },
  {
    // 복층 B: 왼쪽 벽을 따라 2층. 짙은 나무 벽과 붉은 카펫의 아늑한 다락 느낌
    id: "loftB",
    name: "복층 B",
    shape: "box",
    loft: { side: "left", depth: 26, z: 24 },
    stairs: { at: 44, width: 10, length: 24 },
    offset: [0, 11],
    price: 3000,
    wallHeight: 64,
    colors: {},
    wallpaper: "walnutPlanks",
    floor: "wineCarpet",
    windows: [],
    clock: null,
    decor: [
      { id: "windowCurtain", x: 0, y: 14, z: 32, flip: true },
      { id: "windowCurtain", x: 36, y: 0, z: 14 },
      { id: "wallClock", x: 0, y: 58, z: 44, flip: true },
    ],
    layout: [
      { id: "rug", x: 40, y: 14, z: 0 },
      { id: "cushion", x: 46, y: 22, z: 0 },
      { id: "lamp", x: 30, y: 2, z: 0 },
    ],
  },
  {
    // 복층 C: 두 벽을 따라 ㄱ자 2층 (2층이 넓은 대신 1층이 작음). 벽돌 벽과 짙은 마루의 작업실 느낌
    id: "loftC",
    name: "복층 C",
    shape: "box",
    loft: { side: "corner", depth: 22, z: 24 },
    stairs: { at: 44, width: 10, length: 24 },
    offset: [0, 11],
    price: 3500,
    wallHeight: 64,
    colors: {},
    wallpaper: "loftBricks",
    floor: "smokyOak",
    windows: [],
    clock: null,
    decor: [
      { id: "windowCurtain", x: 30, y: 0, z: 32 },
      { id: "windowCurtain", x: 0, y: 30, z: 32, flip: true },
      { id: "wallClock", x: 0, y: 58, z: 44, flip: true },
    ],
    layout: [
      { id: "rug", x: 26, y: 52, z: 0 },
      { id: "cushion", x: 32, y: 58, z: 0 },
      { id: "lamp", x: 64, y: 62, z: 0 },
    ],
  },
  {
    // 나무 위 아지트: 큰 나무 위에 얹힌 판자 방. 방 아래로 줄기와 가지, 뒤로 나뭇잎 (outside: "tree")
    // 방 안 뒤쪽 모서리로 나무 줄기(가구 treeTrunk)가 올라옴. 나무를 그릴 자리가 있게 조금 작게(64) 시작
    id: "treehouse",
    name: "나무 위 아지트",
    shape: "box",
    width: 64,
    depth: 64,
    grow: [4, 4],
    offset: [0, -6],
    outside: "tree",
    ladder: 8,
    price: 2500,
    wallHeight: 44,
    colors: { floorEdge: "#7a5232" },
    wallpaper: "treePlanks",
    floor: "treeDeck",
    windows: [],
    clock: null,
    decor: [
      { id: "windowRound", x: 0, y: 34, z: 16, flip: true },
      { id: "windowCurtain", x: 30, y: 0, z: 14 },
    ],
    layout: [
      { id: "treeTrunk", x: 0, y: 0, z: 0 },
      { id: "rug", x: 22, y: 30, z: 0 },
      { id: "cushion", x: 28, y: 36, z: 0 },
      { id: "paperLantern", x: 52, y: 4, z: 0 },
    ],
  },
  {
    // 출석 상점 특별 방: 원룸 모양에 통나무 벽, 넓은 판자 바닥, 나무 창문
    id: "cabin",
    name: "통나무 집",
    shape: "box",
    points: 80,
    wallHeight: 44,
    colors: {
      wallTop: "#b77442",
      wallEdge: "#7f4a27",
      baseboard: "#8c5227",
      floorEdge: "#8a5530",
      windowFrame: "#a56a3a",
    },
    wallpaper: "cabinLogs",
    floor: "honeyPlank",
    windows: [],
    clock: null,
    decor: [{ id: "windowCabin", x: 0, y: 22, z: 14, flip: true }],
    layout: [],
  },
];

// =============================================================
// 벽지와 바닥
// price가 0이면 처음부터 가지고 있는 기본 상품입니다.
// pattern(무늬) — 벽지: "dots" 점 / "stripes" 줄무늬 / "planks" 판자 / "beams" 나무 기둥
//                      "panel" 아래쪽 나무 판넬 / "bricks" 벽돌 / "plain" 무늬 없음 / "logs" 통나무
//                      "hearts" 하트 + 아래 판넬(wallPanel, wallTrim) / "candy" 두 색 줄무늬(wallDot2) + 위쪽 크림(wallCream)
//                바닥: "wood" 나무 / "tatami" 다다미 / "tile" 체크 타일 / "carpet" 카펫 / "planks" 넓은 판자
//                      "waffle" 와플 격자(floorLight: 도드라진 줄)
// colors: 벽지는 wallLeft(왼쪽 벽), wallRight(오른쪽 벽), wallDot(무늬)
//         바닥은 floor(바닥), floorLine(무늬)
// =============================================================

// ---- 같은 방 여러 개 ----
// 가진 방은 같은 모양의 방을 더 살 수 있음 (따로 꾸미는 방). id는 "원래방id~번호" (예: "studio~2"), 이름은 "원룸 2"
// 추가 방은 save.ownedRooms에 그 id로 들어가고, 배치·벽지·바닥도 그 id로 따로 저장됨
const ROOM_COPY_MAX = 3;          // 같은 방을 가질 수 있는 개수 (원래 방 포함)
const ROOM_COPY_FREE_PRICE = 500; // 원래 무료인 방(원룸)을 하나 더 살 때 가격. 나머지는 원래 가격

const roomCopyPrice = (base) => base.price || ROOM_COPY_FREE_PRICE;

// 추가 방 정보 (원래 방을 그대로 쓰고 id·이름·가격만 다름, 처음 배치는 비어 있음). 같은 id는 같은 객체를 돌려줌
const roomCopies = {};
function roomCopy(id) {
  if (roomCopies[id]) return roomCopies[id];
  const m = /^([a-zA-Z]+)~(\d+)$/.exec(String(id));
  const base = m && ROOMS.find((r) => r.id === m[1]);
  const no = m ? Number(m[2]) : 0;
  if (!base || no < 2 || no > ROOM_COPY_MAX) return null;
  return (roomCopies[id] = Object.assign({}, base, { id, name: `${base.name} ${no}`, base: base.id, copyNo: no, price: roomCopyPrice(base), layout: [] }));
}

// ---- 방 넓히기 ----
// 코인을 내고 방 바닥을 넓힐 수 있음 (방마다 따로, 추가 방도 따로). save.roomSizes { 방id: 단계 }
// 벽이 있는 안쪽(위치 0)은 그대로 두고 앞쪽으로만 늘어나서, 이미 놓은 가구 자리는 그대로 맞음
// 원형 탑방은 원이 커지고(가운데가 옮겨져서 놓인 가구도 같이 옮김), 기차 객실은 길이만 길어짐
const ROOM_GROW_STEP = 8;              // 한 단계마다 늘어나는 바닥 길이 (가로·세로 모두)
const ROOM_GROW_PRICES = [2000, 4000]; // 단계별 가격 (개수가 넓힐 수 있는 단계 수. 화면에 들어가는 만큼만)

const canGrowRoom = (r) => !!r;

// 넓힌 단계에서 늘어나는 [가로, 세로] 길이 (방에 grow: [가로, 세로]가 있으면 한 단계마다 그만큼)
function roomGrowAdd(r, level) {
  const [gw, gd] = (r && r.grow) || [ROOM_GROW_STEP, ROOM_GROW_STEP];
  return [gw * level, gd * level];
}

// 지금 넓힌 단계 (0 = 처음 크기)
function roomGrowLevel(r, sv) {
  if (!canGrowRoom(r) || !sv || !sv.roomSizes) return 0;
  const n = Math.floor(Number(sv.roomSizes[r.id]) || 0);
  return Math.max(0, Math.min(ROOM_GROW_PRICES.length, n));
}

// id로 방 찾기 (추가 방 포함)
const roomById = (id) => ROOMS.find((r) => r.id === id) || roomCopy(id);

// 원래 방 목록 사이사이에 가진 추가 방을 끼운 목록 (원룸, 원룸 2, 다다미방, …)
function roomList(owned) {
  const list = [];
  for (const r of ROOMS) {
    if (r.points && !owned.includes(r.id)) continue; // 출석 상점 방은 산 뒤에만 (상점 › 방, ‹ › 넘기기에 안 보임)
    list.push(r);
    for (let n = 2; n <= ROOM_COPY_MAX; n++) {
      if (owned.includes(`${r.id}~${n}`)) list.push(roomCopy(`${r.id}~${n}`));
    }
  }
  return list;
}

const WALLPAPERS = [
  { id: "creamDots", name: "크림 점무늬", price: 0, pattern: "dots",
    colors: { wallLeft: "#eadcc6", wallRight: "#e0cfb5", wallDot: "#d6c3a6" } },
  { id: "plasterBeams", name: "회벽과 기둥", price: 0, pattern: "beams",
    colors: { wallLeft: "#efe4cc", wallRight: "#e5d8bc", wallDot: "#6e4a30" } },
  { id: "woodPlanks", name: "나무 판자", price: 0, pattern: "planks",
    colors: { wallLeft: "#dcc7a5", wallRight: "#cfb894", wallDot: "#c7ae88" } },
  { id: "stoneBricks", name: "돌 벽", price: 0, pattern: "bricks",
    colors: { wallLeft: "#d8d0c4", wallRight: "#cbc2b5", wallDot: "#b6ab9c" } },
  { id: "trainPanel", name: "객실 판넬", price: 0, pattern: "panel",
    colors: { wallLeft: "#efe6d2", wallRight: "#e5dbc5", wallDot: "#8a5a3c" } },
  { id: "whitePlain", name: "하얀 벽", price: 120, pattern: "plain",
    colors: { wallLeft: "#f4f1ec", wallRight: "#e9e4dc", wallDot: "#e0dad1" } },
  { id: "mintStripes", name: "민트 줄무늬", price: 150, pattern: "stripes",
    colors: { wallLeft: "#d9eadf", wallRight: "#cadfd1", wallDot: "#bcd6c5" } },
  { id: "pinkDots", name: "분홍 점무늬", price: 150, pattern: "dots",
    colors: { wallLeft: "#f3dcd8", wallRight: "#ebcfca", wallDot: "#e0b7b0" } },
  { id: "creamPanel", name: "크림 판넬", price: 150, pattern: "panel",
    colors: { wallLeft: "#f1e8d6", wallRight: "#e8dcc6", wallDot: "#b08a66" } },
  { id: "navyPlain", name: "남색 벽", price: 180, pattern: "plain",
    colors: { wallLeft: "#4a5a7a", wallRight: "#3f4e6c", wallDot: "#56678a" } },
  { id: "redBricks", name: "붉은 벽돌", price: 180, pattern: "bricks",
    colors: { wallLeft: "#c98c74", wallRight: "#bd806a", wallDot: "#a86a56" } },
  { id: "cabinLogs", name: "통나무 벽", price: 0, pattern: "logs",
    colors: { wallLeft: "#c98448", wallRight: "#b8743d", wallDot: "#6e3f20" } },
  { id: "sagePanel", name: "세이지 판넬", price: 0, pattern: "panel",
    colors: { wallLeft: "#dfe5d3", wallRight: "#d3dac6", wallDot: "#8f9c7a" } },
  { id: "loftPlaster", name: "하얀 회벽", price: 0, pattern: "plain",
    colors: { wallLeft: "#efe9df", wallRight: "#e4ddd1", wallDot: "#d9d1c3" } },
  { id: "treePlanks", name: "아지트 판자", price: 0, pattern: "planks",
    colors: { wallLeft: "#c29a6c", wallRight: "#b28a5e", wallDot: "#916b45" } },
  { id: "loftBricks", name: "작업실 벽돌", price: 0, pattern: "bricks",
    colors: { wallLeft: "#b98a74", wallRight: "#ab7d68", wallDot: "#8f6553" } },
  { id: "walnutPlanks", name: "짙은 나무 벽", price: 0, pattern: "planks",
    colors: { wallLeft: "#a77b56", wallRight: "#966b48", wallDot: "#7a5236" } },
  // 인형의 집 세트와 어울리는 벽지 (하트 무늬 + 아래 흰 판넬)
  { id: "dollHearts", name: "인형의 집 하트 벽지", price: 180, pattern: "hearts",
    colors: { wallLeft: "#f6dfe0", wallRight: "#efd3d5", wallDot: "#eaa9b2", wallPanel: "#f8f1ea", wallTrim: "#dcc7bb" } },
  // 과자 세트와 어울리는 벽지 (딸기·민트 캔디 줄무늬 + 위쪽 크림)
  { id: "candyStripes", name: "캔디 줄무늬 벽지", price: 180, pattern: "candy",
    colors: { wallLeft: "#f7ecdc", wallRight: "#efe1cd", wallDot: "#f1b3b9", wallDot2: "#b9dfc8", wallCream: "#fffaf2" } },
  // 카페 가구와 어울리는 벽지
  { id: "cafePanel", name: "카페 판넬", price: 150, pattern: "panel",
    colors: { wallLeft: "#f6dcc2", wallRight: "#eed0b3", wallDot: "#a8714a" } },
];

// 계단 디자인 (복층 방): 상점 › 방 › 계단에서 사고 방마다 고름. 고른 것은 방 꾸밈(roomStyles)의 stairs에 저장
// look: "block" 꽉 찬 나무 계단 / "open" 디딤판만 있는 철제 계단 / "log" 통나무 디딤판
// colors: 디딤판(top, left, right), frame: 받침·옆판 색
const STAIR_STYLES = [
  { id: "stairWood", name: "나무 계단", price: 0, look: "block",
    colors: { top: "#c99c6c", left: "#8e623e", right: "#a9784d" } },
  { id: "stairWhite", name: "하얀 계단", price: 150, look: "block",
    colors: { top: "#f4f0e8", left: "#cbc3b6", right: "#dfd8cc" } },
  { id: "stairIron", name: "철제 계단", price: 220, look: "open",
    colors: { top: "#7d828a", left: "#4f535a", right: "#62676e" }, frame: "#3c3f45" },
  { id: "stairLog", name: "통나무 계단", price: 180, look: "log",
    colors: { top: "#d2ad7f", left: "#7b5235", right: "#8f6240" }, frame: "#5e3d26" },
];

const FLOORS = [
  { id: "oak", name: "원목 마루", price: 0, pattern: "wood",
    colors: { floor: "#b5845a", floorLine: "#9c6d47" } },
  { id: "tatami", name: "다다미", price: 0, pattern: "tatami",
    colors: {} },
  { id: "darkWood", name: "짙은 마루", price: 0, pattern: "wood",
    colors: { floor: "#a97a52", floorLine: "#916443" } },
  { id: "redCarpet", name: "붉은 카펫", price: 0, pattern: "carpet",
    colors: { floor: "#9a4a43", floorLine: "#87403a" } },
  { id: "checkTile", name: "체크 타일", price: 150, pattern: "tile",
    colors: { floor: "#efe9df", floorLine: "#c9bfb0" } },
  { id: "beigeCarpet", name: "베이지 카펫", price: 150, pattern: "carpet",
    colors: { floor: "#d8c7ad", floorLine: "#cbb89c" } },
  { id: "walnut", name: "월넛 마루", price: 180, pattern: "wood",
    colors: { floor: "#7d5638", floorLine: "#68462d" } },
  { id: "honeyPlank", name: "꿀색 판자", price: 0, pattern: "planks",
    colors: { floor: "#d69a5c", floorLine: "#b57a43" } },
  { id: "lightOak", name: "밝은 마루", price: 0, pattern: "wood",
    colors: { floor: "#c99a6b", floorLine: "#b08155" } },
  { id: "treeDeck", name: "아지트 마루", price: 0, pattern: "planks",
    colors: { floor: "#b9875a", floorLine: "#946840" } },
  { id: "smokyOak", name: "그을린 마루", price: 0, pattern: "wood",
    colors: { floor: "#7a5c45", floorLine: "#654a37" } },
  { id: "wineCarpet", name: "와인 카펫", price: 0, pattern: "carpet",
    colors: { floor: "#8c4a46", floorLine: "#7a3f3c" } },
  // 인형의 집 세트와 어울리는 바닥 (연핑크·크림 체크 타일)
  { id: "dollTile", name: "핑크 체크 타일", price: 150, pattern: "tile",
    colors: { floor: "#f7ece6", floorLine: "#efcdd0" } },
  // 과자 세트와 어울리는 바닥 (쿠키색 와플)
  { id: "waffleFloor", name: "와플 바닥", price: 180, pattern: "waffle",
    colors: { floor: "#dca86a", floorLine: "#c58d4f", floorLight: "#ebc08a" } },
  // 카페 가구와 어울리는 바닥
  { id: "cafeTile", name: "카페 체크 타일", price: 150, pattern: "tile",
    colors: { floor: "#efe4d2", floorLine: "#b48e6c" } },
];
