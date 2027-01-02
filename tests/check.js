// =============================================================
// tests/check.js — 자동 점검
// 게임을 브라우저로 직접 열어 화면 오류가 없는지, 저장·접속이 제대로 되는지 확인합니다.
// 진짜 로그인 서버 대신 가짜 서버(tests/fake-supabase.js)를 끼워 넣어서, 실제 계정 데이터는 건드리지 않습니다.
//
// 상점·꾸미기(사서 바로 놓기, 보관함, 되돌리기)는 tests/decorate.js
// 설정 메뉴와 내 정보의 계정은 tests/settings.js
//
// 실행: 저장소 폴더에서  node tests/check.js
//   (처음 한 번: npm install --no-save playwright && npx playwright install chromium)
// 결과: 점검마다 통과/실패를 적고, 하나라도 실패하면 종료 코드 1
// 화면 캡처는 tests/out/ 에 남습니다. (저장소에는 올리지 않음)
// =============================================================

const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");
const { checkCafe } = require("./cafe");
const { checkBungeoppang } = require("./bungeoppang");
const { checkDecorate } = require("./decorate");
const { checkSettings } = require("./settings");

const ROOT = path.join(__dirname, "..");
const OUT = path.join(__dirname, "out");
const FAKE = fs.readFileSync(path.join(__dirname, "fake-supabase.js"), "utf8");
const UID = "11111111-2222-3333-4444-555555555555";
const SAVE_KEY = "cozyroom-save-v2";
const WAIT = 2500; // 페이지를 연 뒤 기다리는 시간 (ms)

// ---- 작은 파일 서버 ----
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
  ".webp": "image/webp", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };
function startServer() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split("?")[0]));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

// ---- 점검 결과 ----
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "통과" : "실패"}  ${name}${detail ? "  (" + detail + ")" : ""}`);
}

// ---- 기기 하나 열기 (브라우저 저장 공간이 따로인 창) ----
// srv: 가짜 서버가 기억하는 계정 저장·접속 기기, pages: 같은 계정으로 열린 다른 기기들
function saveData(coins, savedAt, cloudSavedAt) {
  return { coins, owner: UID, profileDone: true, editedAt: 1000, savedAt, cloudSavedAt, lastSeen: Date.now(),
    profile: { name: "점검", city: null } };
}

async function openDevice(browser, base, { name, local, art = "simple", srv, pages, errors }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  // 바깥 주소는 막고(글꼴·날씨 등), 로그인 라이브러리만 가짜로 바꿔 끼움
  await ctx.route((url) => !url.href.startsWith(base), (r) => r.abort());
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/@supabase/, (r) => r.fulfill({ contentType: "text/javascript", body: FAKE }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) errors.push(`${name}: ${m.text()}`);
  });
  await page.exposeBinding("__srv", async (src, q) => {
    if (q.rpc === "ensure_profile") return { data: "ABCDEFGH", error: null };
    if (q.rpc === "claim_play_session") {
      srv.session = { user_id: UID, session_id: q.args.p_session, device: q.args.p_device };
      for (const p of pages) {
        if (p !== src.page) p.evaluate((row) => window.__fire && window.__fire("play_sessions", row), srv.session).catch(() => {});
      }
      return { data: null, error: null };
    }
    // 카페 랭킹 (tests/cafe.js): 지난 1위 보상은 한 번만, 올린 점수는 기억
    if (q.rpc === "claim_cafe_rewards") { const rows = srv.cafeRewards || []; srv.cafeRewards = []; return { data: rows, error: null }; }
    if (q.rpc === "submit_cafe_score") {
      (srv.submitted = srv.submitted || []).push(q.args);
      return { data: [{ updated: true, best: q.args.p_score, rank: 1 }], error: null };
    }
    if (q.table === "play_sessions") return { data: srv.session, error: null };
    if (q.table === "game_saves") {
      if (q.action === "upsert") { srv.save = q.payload.data; return { data: null, error: null }; }
      return { data: srv.save ? { data: srv.save } : null, error: null };
    }
    return { data: null, error: null };
  });
  // 처음 한 번만 이 기기의 저장 데이터와 그림 스타일을 넣어 둠 (다시 열 때는 그대로)
  await page.addInitScript(([key, val, art]) => {
    if (sessionStorage.getItem("check-seeded")) return;
    localStorage.setItem(key, val);
    localStorage.setItem("cozyroom-art", art);
    sessionStorage.setItem("check-seeded", "1");
  }, [SAVE_KEY, JSON.stringify(local), art]);
  pages.push(page);
  await page.goto(`${base}/index.html`, { waitUntil: "load" });
  await page.waitForTimeout(WAIT);
  return page;
}

const stateOf = (p) => p.evaluate(() => ({
  state: document.body.dataset.state, coins: save.coins, stopped: !!Save.stopped,
}));

// ---- 점검 1: 그림 스타일마다 모든 방과 주요 창 ----
// 복층 방 점검: 계단으로 오르내리기, 계단·2층 아래 큰 가구 막기, 2층에 끌어 놓기, 2층에서 자기, 계단 옮기기
async function checkLoft(page, art, label, id, shot) {
  const name = id.replace("loft", "복층 ");
  // 가진 방이어야 캐릭터가 보이므로 시험용으로 가진 것으로
  await page.evaluate((id) => { save.ownedRooms = [...new Set([...(save.ownedRooms || []), id])]; setRoom(id); }, id);
  await page.waitForTimeout(250);
  await shot(`${art}-${id}.png`);
  const loft = await page.evaluate(() => {
    const L = loftOf(), sr = stairsRect(), P = (a, o) => { const [x, y] = loftPt(a, o); return { x, y }; };
    const OUT = loftLeft() ? RW() : RD(); // 벽에서 방 앞 끝까지
    const walk = (target) => {
      Object.assign(hero, { mode: "walk", target, seat: null });
      let bad = 0, t = 0;
      for (; t < 900 && hero.mode === "walk"; t++) {
        updateHero(0.05, 12);
        const z = standZ(hero);
        // 2층 높이인데 2층·계단 밖이거나, 1층 높이인데 계단 위에 있으면 잘못
        if (z >= L.z - 0.01 && !onLoft(hero.x, hero.y) && !hero.climb) bad++;
        if (!hero.lv && !hero.climb && overlaps({ x: hero.x, y: hero.y, w: 0.01, d: 0.01 }, sr)) bad++;
      }
      return { arrived: hero.mode !== "walk", lv: hero.lv || 0, z: standZ(hero), bad };
    };
    Object.assign(hero, P(10, OUT - 8), { lv: 0, climb: false });
    const up = walk(Object.assign(P(loftLen() - 10, 8), { lv: 1 }));
    const down = walk(Object.assign(P(12, OUT - 10), { lv: 0 }));
    const onStairs = floorValid({ id: "cushion", x: sr.x + 1, y: sr.y + 1, z: 0, type: undefined, size: [8, 8, 2] });
    const tallUnder = floorValid(Object.assign({}, FURNITURE.tallBookcase, { id: "tallBookcase" }, P(20, 2), { z: 0, rot: 0 }));
    // ㄱ자 2층: 계단이 없는 팔(왼쪽 벽 쪽) 끝까지 2층으로 걸어가고, 그 팔에도 가구를 놓을 수 있음
    let otherArm = null;
    if (loftOf().side === "corner") {
      Object.assign(hero, P(10, OUT - 8), { lv: 0, climb: false });
      const walked = walk({ x: 8, y: RD() - 8, lv: 1 });
      const futon = makeItem({ id: "futon", x: 4, y: 40, z: L.z, rot: 1 });
      const bigUnder = floorValid(Object.assign({}, FURNITURE.tallBookcase, { id: "tallBookcase", x: 4, y: 50, z: 0, rot: 0 }));
      otherArm = { walked, futonOk: loftPlaceValid(futon), bigUnder };
    }
    return { up, down, onStairs, tallUnder, otherArm };
  });
  const loft2 = await page.evaluate((id) => {
    const h = loftOf().z, d = loftOf().depth, res = {};
    const P = (a, o) => { const [x, y] = loftPt(a, o); return { x, y }; };
    const OUT = loftLeft() ? RW() : RD();
    // 1층의 방석을 끌어 2층 (36, 6) 자리로: 화면에서 그 자리가 보이는 곳까지 끔
    const cushion = makeItem(Object.assign({ id: "cushion", z: 0, rot: 0 }, P(6, OUT - 24)));
    items.push(cushion); refreshItems();
    const goal = P(36, 6);
    const a = project(cushion.x + 1, cushion.y + 1, 0), b = project(goal.x + 1, goal.y + 1, h);
    startDrag(cushion, a); moveDrag(b);
    res.drag = { dx: cushion.x - goal.x, dy: cushion.y - goal.y, z: cushion.z, valid: drag.valid };
    endDrag(null);
    // 2층 잠자리
    // 이불은 벽과 나란히 (왼쪽 2층에서는 돌려 놓음)
    const futon = makeItem({ id: "futon", x: 4, y: 4, z: h, rot: loftLeft() ? 1 : 0 });
    res.futonOk = floorValid(futon);
    items.push(futon); refreshItems();
    res.landingBlocked = !loftPlaceValid(makeItem(Object.assign({ id: "cushion", z: h, rot: 0 }, P(stairsAt(), d - 5))));
    Object.assign(hero, P(10, OUT - 8), { lv: 0, climb: false, seat: null, mode: "toBed", target: bedSide() });
    let t = 0;
    for (; t < 900 && hero.mode === "toBed"; t++) updateHero(0.05, 23);
    res.sleep = { mode: hero.mode, lv: hero.lv, z: standZ(hero), targetLv: bedSide().lv };
    // 계단 옮기기: 1층 가구와 겹치는 자리는 안 되고, 빈 자리로는 옮겨짐
    const blocker = makeItem(Object.assign({ id: "cushion", z: 0, rot: 0 }, P(60, d + 4)));
    items.push(blocker); refreshItems();
    res.stairsBlocked = !stairsValidAt(58);
    items.splice(items.indexOf(blocker), 1); refreshItems();
    res.stairsFree = stairsValidAt(58);
    save.stairsAt = { [id]: 58 }; refreshItems();
    res.stairsMoved = alongOf(stairsRect()) === 58;
    Object.assign(hero, P(20, OUT - 6), { lv: 0, climb: false, mode: "walk", seat: null, target: Object.assign(P(40, 8), { lv: 1 }) });
    for (t = 0; t < 900 && hero.mode === "walk"; t++) updateHero(0.05, 12);
    res.upAfterMove = hero.lv === 1 && Math.abs(alongOf(hero) - 40) < 0.5 && hero.route.length === 0;
    // 꾸미기에서 계단을 직접 끌기 (화면 좌표로 누르고 벽을 따라 10칸만큼 끔)
    save.stairsAt = {}; refreshItems();
    setEditing(true);
    const r = view.getBoundingClientRect(), sv = viewSrc();
    const toClient = (q) => ({ x: r.left + ((q.x * RES - sv.sx) / sv.sw) * r.width, y: r.top + ((q.y * RES - sv.sy) / sv.sh) * r.height });
    const s1 = stairsRect(), cx = s1.x + s1.w / 2, cy = s1.y + s1.d / 2, step = P(10, 0);
    const c0 = toClient(project(cx, cy, h / 2)), c1 = toClient(project(cx + step.x, cy + step.y, h / 2));
    const fire = (type, c) => view.dispatchEvent(new PointerEvent(type, { clientX: c.x, clientY: c.y, pointerId: 9, bubbles: true }));
    fire("pointerdown", c0); fire("pointermove", c1); fire("pointerup", c1);
    res.pointerMove = alongOf(stairsRect()) - alongOf(s1);
    setEditing(false);
    // 원래대로
    save.stairsAt = {};
    for (const it of [cushion, futon]) items.splice(items.indexOf(it), 1);
    refreshItems();
    return res;
  }, id);
  // 상점의 방 그림에도 2층과 계단이 보임 (2층이 없는 같은 방 그림과 달라야 함)
  const preview = await page.evaluate((id) => {
    const r = roomById(id);
    const a = makeRoomPreview(r), b = makeRoomPreview(Object.assign({}, r, { loft: null }));
    return { same: a.toDataURL() === b.toDataURL(), url: a.toDataURL("image/png") };
  }, id);
  fs.writeFileSync(path.join(OUT, `${art}-${id}-preview.png`), Buffer.from(preview.url.split(",")[1], "base64"));
  check(`${label}: 상점 방 그림에 ${name}가 보임`, !preview.same);
  check(`${label}: ${name} 2층 가구 (2층에 끌어 놓기, 2층에서 자기, 계단 옮기기)`,
    loft2.drag.z === 24 && Math.abs(loft2.drag.dx) < 1.5 && Math.abs(loft2.drag.dy) < 1.5 && loft2.drag.valid
    && loft2.futonOk && loft2.landingBlocked && loft2.sleep.mode === "sleep" && loft2.sleep.lv === 1 && loft2.sleep.targetLv === 1
    && loft2.stairsBlocked && loft2.stairsFree && loft2.stairsMoved && loft2.upAfterMove && loft2.pointerMove === 10, JSON.stringify(loft2));
  check(`${label}: ${name} (계단으로 오르내림, 계단·2층 아래 큰 가구는 못 놓음)`,
    loft.up.arrived && loft.up.lv === 1 && loft.up.z === 24 && loft.up.bad === 0
    && loft.down.arrived && loft.down.lv === 0 && loft.down.z === 0 && loft.down.bad === 0
    && !loft.onStairs && !loft.tallUnder
    && (!loft.otherArm || (loft.otherArm.walked.arrived && loft.otherArm.walked.lv === 1 && loft.otherArm.walked.bad === 0
      && loft.otherArm.futonOk && !loft.otherArm.bigUnder)), JSON.stringify(loft));
  // 2층에 이불과 화분을 두고 캐릭터가 2층에 있는 모습, 가장 넓힌 크기
  await page.evaluate(() => {
    const h = loftOf().z, P = (a, o) => { const [x, y] = loftPt(a, o); return { x, y }; };
    items.push(makeItem({ id: "futon", x: 4, y: 4, z: h, rot: loftLeft() ? 1 : 0 }), makeItem(Object.assign({ id: "plant", z: h, rot: 0 }, P(62, 3))));
    refreshItems();
    Object.assign(hero, P(36, 12), { lv: 1, climb: false, mode: "idle", timer: 999 });
  });
  await page.waitForTimeout(250);
  await shot(`${art}-${id}-up.png`);
  await page.evaluate((id) => { save.roomSizes = Object.assign({}, save.roomSizes, { [id]: ROOM_GROW_PRICES.length }); setRoom(id); }, id);
  await page.waitForTimeout(250);
  await shot(`${art}-${id}-big.png`);
  await page.evaluate((id) => { delete save.roomSizes[id]; setRoom(id); }, id);
}

async function checkScreens(browser, base, art) {
  const label = art === "detail" ? "ver.세밀" : "ver.하찮";
  const errors = [];
  const srv = { save: null, session: null };
  // 판매가 끝난 물건(캐노피 침대)을 보관함에 넣어 두면, 불러오는 동안 환불 알림이 나와야 함
  const local = Object.assign(saveData(5000, 1000, 1000), { inventory: { canopyBed: 1 } });
  const page = await openDevice(browser, base, { name: label, local, art, srv, pages: [], errors });
  const refund = await page.evaluate(() => ({
    text: (save.notices || []).map((n) => n.text).join(" "), left: !!(save.inventory || {}).canopyBed,
  }));
  check(`${label}: 판매 끝난 물건 환불 알림`, /캐노피 침대/.test(refund.text) && !refund.left, refund.text.slice(0, 40));

  check(`${label}: 방 화면이 열림`, (await stateOf(page)).state === "game");
  await page.screenshot({ path: path.join(OUT, `${art}-room.png`) });

  // 모든 방을 차례로 띄움
  const rooms = await page.evaluate(() => ROOMS.map((r) => r.id));
  for (const id of rooms) {
    await page.evaluate((id) => setRoom(id), id);
    await page.waitForTimeout(250);
  }
  await page.evaluate((id) => setRoom(id), rooms[0]);
  check(`${label}: 방 ${rooms.length}개를 모두 그림`, errors.length === 0, errors[0] || "");

  // L자 거실: 잘린 바닥에는 가구를 못 놓고, 캐릭터는 모서리를 돌아서 반대편 끝까지 감
  await page.evaluate(() => setRoom("lroom"));
  await page.waitForTimeout(250);
  // 방 그림만 저장 (위에 뜬 안내 창과 상관없이), 처음 크기와 가장 넓힌 크기
  const shot = async (name) => {
    const url = await page.evaluate(() => document.getElementById("game").toDataURL("image/png"));
    fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(",")[1], "base64"));
  };
  await shot(`${art}-lroom.png`);
  await page.evaluate(() => { save.roomSizes = Object.assign({}, save.roomSizes, { lroom: ROOM_GROW_PRICES.length }); setRoom("lroom"); });
  await page.waitForTimeout(250);
  await shot(`${art}-lroom-big.png`);
  await page.evaluate(() => { delete save.roomSizes.lroom; setRoom("lroom"); });
  const lroom = await page.evaluate(() => {
    const W = RW(), D = RD();
    const cut = { id: "cushion", x: W - 12, y: D - 12, z: 0, type: "prop" };
    // 뒤쪽 오른편 끝에서 앞으로 나온 왼쪽 끝으로 (곧장 가면 잘린 곳을 지나는 길)
    const [nx, ny] = notchCorner();
    const stand = { x: W - 6, y: ny - 6 }, goal = { x: nx - 8, y: D - 6 };
    const turns = floorRoute(stand.x, stand.y, goal.x, goal.y).length;
    Object.assign(hero, stand, { mode: "walk", target: goal, seat: null });
    let out = 0, t = 0;
    for (; t < 600 && hero.mode === "walk"; t++) {
      updateHero(0.05, 12);
      if (!insideFloor(hero.x, hero.y)) out++;
    }
    return { cutOk: floorValid(cut), turns, out, arrived: Math.hypot(hero.x - goal.x, hero.y - goal.y) < 0.5 };
  });
  check(`${label}: L자 거실 (잘린 곳에 못 놓음, 돌아서 걸음)`, !lroom.cutOk && lroom.turns === 1 && lroom.out === 0 && lroom.arrived, JSON.stringify(lroom));

  // 나무 위 아지트: 방 바깥 나무, 상점 그림에도 나무, 나무 줄기 자리에는 가구를 못 놓음
  await page.evaluate(() => { save.ownedRooms = [...new Set([...(save.ownedRooms || []), "treehouse"])]; setRoom("treehouse"); });
  await page.waitForTimeout(250);
  await shot(`${art}-treehouse.png`);
  const tree = await page.evaluate(() => {
    const trunk = items.find((f) => f.id === "treeTrunk");
    const r = roomById("treehouse");
    const a = makeRoomPreview(r), b = makeRoomPreview(Object.assign({}, r, { outside: null }));
    // 방 아래 줄기 자리(방 바닥 가운데 아래)에 색이 있는지
    const p = project(RW() / 2, RD() / 2, -5), px = ctx.getImageData(Math.round(p.x * RES), Math.round((p.y + 30) * RES), 1, 1).data;
    return {
      trunk: !!trunk, trunkBlocks: !floorValid(makeItem({ id: "cushion", x: 4, y: 4, z: 0, rot: 0 })),
      hatchBlocks: !floorValid(makeItem({ id: "cushion", x: r.ladder, y: RD() - 7, z: 0, rot: 0 })),
      // 러그는 바닥 문 위에도 깔 수 있음 (방 앞 끝에 붙여서)
      rugOnHatch: (() => { const rug = makeItem({ id: "rug", x: r.ladder, y: 0, z: 0, rot: 0 }); rug.y = RD() - footprint(rug).d; return floorValid(rug); })(),
      preview: a.toDataURL() !== b.toDataURL(), below: px[3] > 0,
    };
  });
  // 나무 가구들을 모두 아지트에 놓아 봄 (벽 가지는 오른쪽·왼쪽 벽에, 그루터기 위에는 작은 물건)
  const treeItems = await page.evaluate(() => {
    const add = [
      makeItem({ id: "treeFork", x: 44, y: 34, z: 0, rot: 0 }),
      makeItem({ id: "treeStump", x: 12, y: 46, z: 0, rot: 0 }),
      makeItem({ id: "branchStraight", x: 8, y: 0, z: 26 }),
      makeItem({ id: "branchHang", x: 0, y: 8, z: 22, flip: true }),
    ];
    // 갈래 가지는 왼쪽 벽에서 비어 있는 곳을 찾아서 (창문을 피해)
    for (let y = 0; y < RD() && add.length < 5; y += 2) for (let z = 2; z < 30 && add.length < 5; z += 2) {
      const it = makeItem({ id: "branchFork", x: 0, y, z, flip: true });
      if (wallValid(it) && !add.some((o) => o.type === "wall" && wallOf(o) === "left" && rectsOverlap(wallRect(o), wallRect(it)))) add.push(it);
    }
    const ok = add.map((it) => [it.id, it.type === "wall" ? wallValid(it) : floorValid(it)]);
    items.push(...add);
    const mug = makeItem({ id: "mug", x: 14, y: 48, z: 6, rot: 0 });
    items.push(mug);
    refreshItems();
    return { ok, kinds: PROP_KINDS.some((k) => k.id === "tree"), tree: Object.values(FURNITURE).filter((f) => f.kind === "tree").length };
  });
  await page.waitForTimeout(250);
  await shot(`${art}-treehouse-items.png`);
  await page.evaluate(() => setRoom("treehouse"));
  check(`${label}: 나무 가구 (줄기·갈래 줄기·그루터기·벽 가지 3종)`,
    treeItems.ok.length === 5 && treeItems.ok.every(([, v]) => v) && treeItems.kinds && treeItems.tree === 6, JSON.stringify(treeItems));
  check(`${label}: 나무 위 아지트 (바깥 나무, 상점 그림, 줄기·바닥 문 자리)`, tree.trunk && tree.trunkBlocks && tree.hatchBlocks && tree.rugOnHatch && tree.preview && tree.below, JSON.stringify(tree));
  await page.evaluate(() => { save.roomSizes = Object.assign({}, save.roomSizes, { treehouse: ROOM_GROW_PRICES.length }); setRoom("treehouse"); });
  await page.waitForTimeout(250);
  await shot(`${art}-treehouse-big.png`);
  await page.evaluate(() => { delete save.roomSizes.treehouse; setRoom("treehouse"); });

  // 난방 기구(벽난로·등유 난로): 밤에 꺼져 있으면 켜러 가고, 켜져 있으면 앞에서 불을 쬠. 낮에 켜져 있으면 끄러 감
  const warmers = await page.evaluate(() => {
    setRoom(ROOMS[0].id);
    const keep = items.splice(0);
    const out = ["fireplace", "oilStove"].map((id) => [0, 1].map((rot) => {
      const it = makeItem({ id, x: 30, y: 30, z: 0, rot, off: true });
      items.splice(0, items.length, it);
      const act = (h, off) => { it.off = off; it.lightAt = null; const p = pickInteraction(h); return p && p.item === it ? p.act : null; };
      return [act(23, true), act(23, false), act(12, false), act(12, true)].join(",");
    }).join("|"));
    items.splice(0, items.length, ...keep);
    return out;
  });
  check(`${label}: 벽난로·등유 난로 켜고 끄기, 불 쬐기`, warmers.every((w) => w === "lamp,warm,lamp,|lamp,warm,lamp,"), JSON.stringify(warmers));

  // 앞면에 서는 가구: 네 방향 모두 불·거울·문·건반이 있는 쪽에 섬
  const fronts = await page.evaluate(() => {
    const keep = items.splice(0);
    const out = Object.entries({ fireplace: "warm", vanity: "dress", wardrobe: "dress", piano: "piano" }).map(([id, act]) => [0, 1, 2, 3].map((rot) => {
      const it = makeItem({ id, x: 30, y: 30, z: 0, rot }), f = footprint(it), s = frontSpot(it, 3);
      const long = rot % 2 === (id === "fireplace" ? 0 : 1) ? f.d > f.w : f.w > f.d; // 앞면이 긴 쪽인지
      if (!long || !useSpot(it, act)) return "x";
      return s.x > f.x + f.w ? "+x" : s.y > f.y + f.d ? "+y" : s.x < f.x ? "-x" : "-y";
    }).join(","));
    // 예전에 놓은 화장대·옷장: 가운데는 그대로, 벽에 붙은 것은 벽에, 방 밖으로 나가지 않게
    const sv = { roomSizes: {}, layouts: { [ROOMS[0].id]: [
      { id: "wardrobe", x: 30, y: 30, z: 0 }, { id: "wardrobe", x: 30, y: 30, z: 0, rot: 1 },
      { id: "vanity", x: 0, y: 20, z: 0 }, { id: "wardrobe", x: 64, y: 10, z: 0 }, { id: "chair", x: 5, y: 6, z: 0 } ] } };
    migrateAntiqueLayouts(sv);
    items.splice(0, items.length, ...keep);
    return { out, moved: sv.layouts[ROOMS[0].id].map((p) => `${p.x}/${p.y}`).join(" ") };
  });
  check(`${label}: 벽난로·화장대·옷장·피아노 앞면에 서기, 예전 자리 옮기기`,
    fronts.out.join("|") === "+x,+y,-x,-y|+y,+x,-y,-x|+y,+x,-y,-x|+y,+x,-y,-x" && fronts.moved === "26/34 34/26 0/23.5 56/14 5/6", JSON.stringify(fronts));

  // 호빵 찜기: 네 방향 모두 유리문 쪽에 서서 호빵을 먹음. 붕어빵 접시는 테이블 위에 올림
  const winter = await page.evaluate(() => {
    const keep = items.splice(0);
    const doors = [0, 1, 2, 3].map((rot) => {
      const it = makeItem({ id: "hobbangSteamer", x: 30, y: 30, z: 0, rot });
      items.splice(0, items.length, it);
      const p = pickInteraction(15), f = footprint(it);
      if (!p || p.act !== "snack" || pickFood(it) !== "hobbang") return "x";
      return p.spot.x > f.x + f.w ? "+x" : p.spot.y > f.y + f.d ? "+y" : p.spot.x < f.x ? "-x" : "-y";
    });
    const table = makeItem({ id: "woodTable", x: 30, y: 30, z: 0, rot: 0 });
    const plate = makeItem({ id: "bungeoPlate", x: 34, y: 35, z: table.surface, rot: 0 });
    items.splice(0, items.length, table, plate);
    const onTable = floorValid(plate);
    items.splice(0, items.length, ...keep);
    return { doors: doors.join(","), onTable, tags: ["fireplace", "oilStove", "hobbangSteamer"].map((id) => furnTags(id).join("·")).join(" ") };
  });
  check(`${label}: 호빵 찜기에서 호빵 먹기, 붕어빵 접시는 테이블 위에`, winter.doors === "+x,+y,-x,-y" && winter.onTable && winter.tags === "불 쬐기·조명 불 쬐기·조명 간식", JSON.stringify(winter));

  // 빨래: 세탁기에 넣기 → 돌아감 → 건조대에 널기 → 마르면 걷기. 네 방향 모두 세탁기 문 쪽에 섬. 저장하고 다시 불러와도 그대로
  const laundry = await page.evaluate(() => {
    const keep = items.splice(0), savedLayouts = JSON.stringify(save.layouts || {});
    const sides = [0, 1, 2, 3].map((rot) => {
      const it = makeItem({ id: "washer", x: 30, y: 30, z: 0, rot }), f = footprint(it);
      items.splice(0, items.length, it);
      const p = pickInteraction(15);
      if (!p || p.act !== "wash") return "x";
      return p.spot.x > f.x + f.w ? "+x" : p.spot.y > f.y + f.d ? "+y" : p.spot.x < f.x ? "-x" : "-y";
    }).join(",");
    const w = makeItem({ id: "washer", x: 10, y: 10, z: 0, rot: 0 }), r = makeItem({ id: "laundryRack", x: 30, y: 30, z: 0, rot: 0 });
    items.splice(0, items.length, w, r);
    const act = () => { const p = pickInteraction(15); return p ? p.act : "-"; };
    const src = (it) => itemImage(it).src.split("/").pop();
    const steps = [];
    // 캐릭터가 실제로 쓰는 길(startUse → 시간이 지나면 마침)로 한 번씩
    const run = () => { hero.use = pickInteraction(15); startUse(); hero.actT = 0; updateHeroLocal(0.01, 15); };
    steps.push(act()); run();
    steps.push(act(), src(w).startsWith("washer-on") ? "on" : src(w));
    w.busyAt -= WASH_MS;
    steps.push(src(w), act()); run();
    steps.push(src(r), w.busyAt ? "x" : "empty", act());
    const back = layoutData().map(makeItem);
    const kept = back[1].busyAt === r.busyAt && laundryOn(back[1]);
    r.busyAt -= DRY_MS;
    steps.push(act()); run();
    steps.push(src(r), act());
    tapLaundry(r); const tapOn = !!r.busyAt; tapLaundry(r);
    const tap = tapOn && !r.busyAt;
    items.splice(0, items.length, r);
    const alone = act();
    items.splice(0, items.length, ...keep);
    save.layouts = JSON.parse(savedLayouts); Save.save(save, { auto: true });
    stopUse(); hero.mode = "idle"; hero.timer = 1;
    return { sides, steps: steps.join(" "), kept, tap, alone, tags: furnTags("washer") + "/" + furnTags("laundryRack") };
  });
  check(`${label}: 세탁기 돌리기, 빨래 널기·걷기`, laundry.sides === "+x,+y,-x,-y" && laundry.kept && laundry.tap && laundry.alone === "hang"
    && laundry.steps === "wash - on washer.png hang laundryRack-on.png empty - fold laundryRack.png wash" && laundry.tags === "빨래하기/빨래 널기", JSON.stringify(laundry));

  // 카페 꾸미기 세트: 그림이 모두 있고, 카운터·테이블 위에 컵과 머신이 올라가고, 의자·바 스툴에 앉고, 테이블에서 간식
  const cafeSet = await page.evaluate(async () => {
    const ids = Object.keys(FURNITURE).filter((id) => FURNITURE[id].kind === "cafe" || FURNITURE[id].style === "cafe");
    const load = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(null); im.onerror = () => ok(src); im.src = src; });
    const missing = (await Promise.all(ids.flatMap((id) => [load(FURNITURE[id].image), load(FURNITURE[id].imageSimple)]))).filter(Boolean);
    const keep = items.splice(0);
    const on = (base, top) => {
      const t = makeItem({ id: base, x: 30, y: 30, z: 0, rot: 0 });
      const c = makeItem({ id: top, x: 31, y: 32, z: 1, rot: 0 });
      items.splice(0, items.length, t, c);
      settleItems(); // 위에 놓인 물건은 윗면 높이로 맞춰짐
      return c.z === t.surface;
    };
    const stack = [on("cafeCounter", "cafeCoffeeMachine"), on("cafeCounter", "cafeEspresso"), on("cafeRoundTable", "cafeChocoMug")].every(Boolean);
    const acts = ["cafeChair", "cafeBarStool", "cafeArmchair", "cafeRoundTable"].map((id) => {
      items.splice(0, items.length, makeItem({ id, x: 30, y: 30, z: 0, rot: 0 }));
      const p = pickInteraction(15);
      return p ? p.act : "-";
    }).join(" ");
    items.splice(0, items.length, ...keep);
    return { count: ids.length, missing, stack, acts,
      room: WALLPAPERS.some((w) => w.id === "cafePanel") && FLOORS.some((f) => f.id === "cafeTile") };
  });
  check(`${label}: 카페 꾸미기 세트 그림, 위에 올리기, 앉기·간식`, cafeSet.count === 37 && !cafeSet.missing.length && cafeSet.stack
    && cafeSet.acts === "chair chair chair snack" && cafeSet.room, JSON.stringify(cafeSet));

  // 복층 방 (A: 오른쪽 벽을 따라 2층, B: 왼쪽 벽을 따라 2층, C: 두 벽을 따라 ㄱ자 2층)
  // 좌표는 "벽을 따라가는 위치(a), 벽에서 떨어진 거리(o)"로 적고 loftPt로 방 좌표로 바꿈 → 두 방에 같은 점검
  for (const id of ["loftA", "loftB", "loftC"]) await checkLoft(page, art, label, id, shot);

  // 복층 꾸미기: 꾸미기 중에는 2층이 반투명해서 2층 아래 가구가 비쳐 보이고, '1층만 보기'는 2층을 숨기고 1층에만 놓음
  await page.evaluate(() => { setRoom("loftA"); items.push(makeItem({ id: "cushion", x: 30, y: 8, z: 0, rot: 0 }), makeItem({ id: "plant", x: 40, y: 6, z: loftOf().z, rot: 0 })); refreshItems(); });
  const pixelAt = () => page.evaluate(() => {
    // 2층 바닥 윗면 가운데: 평소에는 2층 바닥색, 꾸미기 중에는 흐려지고, 1층만 보기에서는 뒤쪽 벽·1층이 보임
    const r = loftRects()[0], p = project(r.x + r.w / 2, r.y + r.d / 2, loftOf().z), d = ctx.getImageData(Math.round(p.x * RES), Math.round(p.y * RES), 1, 1).data;
    return [d[0], d[1], d[2]].join(",");
  });
  await page.waitForTimeout(200);
  const normalPx = await pixelAt();
  await page.evaluate(() => setEditing(true));
  await page.waitForTimeout(200);
  const fadedPx = await pixelAt();
  const loftEdit = await page.evaluate(() => {
    const res = { btnShown: !byId("edit-floor").hidden };
    const plant = items.find((f) => f.id === "plant" && f.z > 0);
    const at = project(plant.x + 3, plant.y + 3, plant.z + 6);
    res.pickUpperAll = itemAt(at) === plant;
    byId("edit-floor").click();
    res.mode = loftView;
    return res;
  });
  await page.waitForTimeout(200);
  const lowerPx = await pixelAt();
  await page.evaluate(() => { byId("edit-floor").click(); });
  await page.waitForTimeout(150);
  fs.writeFileSync(path.join(OUT, `${art}-loft-edit-faded.png`), Buffer.from((await page.evaluate(() => ctx.canvas.toDataURL())).split(",")[1], "base64"));
  await page.evaluate(() => { byId("edit-floor").click(); });
  await page.waitForTimeout(150);
  fs.writeFileSync(path.join(OUT, `${art}-loft-edit-lower.png`), Buffer.from((await page.evaluate(() => ctx.canvas.toDataURL())).split(",")[1], "base64"));
  const loftEdit2 = await page.evaluate(() => {
    const res = {};
    const plant = items.find((f) => f.id === "plant" && f.z > 0);
    res.pickUpperLower = itemAt(project(plant.x + 3, plant.y + 3, plant.z + 6)) === plant;
    // 1층만 보기 중에 가구를 2층 자리로 끌어도 1층에 놓임
    const stool = makeItem({ id: "cushion", x: 20, y: 50, z: 0, rot: 0 });
    items.push(stool); refreshItems();
    startDrag(stool, project(stool.x + 1, stool.y + 1, 0)); moveDrag(project(36 + 1, 6 + 1, loftOf().z));
    res.dragZ = stool.z;
    endDrag(null);
    setRoom("studio");
    res.btnElsewhere = !byId("edit-floor").hidden;
    setEditing(false);
    setRoom("loftA");
    res.resetAfter = loftView === "all";
    items.splice(items.indexOf(stool), 1); refreshItems();
    return res;
  });
  check(`${label}: 복층 꾸미기 (2층 반투명, 1층만 보기, 1층에만 놓기)`,
    normalPx !== fadedPx && fadedPx !== lowerPx && loftEdit.btnShown && loftEdit.pickUpperAll && loftEdit.mode === "lower"
    && !loftEdit2.pickUpperLower && loftEdit2.dragZ === 0 && !loftEdit2.btnElsewhere && loftEdit2.resetAfter,
    JSON.stringify({ normalPx, fadedPx, lowerPx, ...loftEdit, ...loftEdit2 }));
  await page.evaluate(() => { save.layouts && delete save.layouts.loftA; setRoom(ROOMS[0].id); });

  // 계단 디자인: 디자인마다 상점 미리보기가 다르고, 사서 적용하면 방에 저장됨, 복층 방에서만 상점에 '계단' 칸
  const stairs = await page.evaluate(() => {
    setRoom("loftA");
    const urls = STAIR_STYLES.map((st) => makeRoomPreview(room, { stairs: st.id }).toDataURL());
    const shots = STAIR_STYLES.map((st, i) => ({ id: st.id, url: urls[i] }));
    save.coins = 5000;
    const st = STAIR_STYLES.find((x) => x.id === "stairIron");
    buyStyle("stairs", st);
    const applied = currentStyle().stairs.id === "stairIron" && save.roomStyles.loftA.stairs === "stairIron" && save.ownedStyles.includes("stairIron");
    openShop(); shopCategory = "room"; shopSub.room = "stairs"; renderShop();
    const tab = [...document.querySelectorAll("#shop .subtab")].some((b) => b.textContent === "계단");
    const cards = shopList.querySelectorAll(".card").length;
    setRoom("studio"); renderShop();
    const tabElsewhere = [...document.querySelectorAll("#shop .subtab")].some((b) => b.textContent === "계단");
    closeShop();
    setRoom("loftA");
    return { distinct: new Set(urls).size === urls.length, applied, tab, cards, tabElsewhere, shots };
  });
  for (const { id, url } of stairs.shots) fs.writeFileSync(path.join(OUT, `${art}-${id}.png`), Buffer.from(url.split(",")[1], "base64"));
  delete stairs.shots;
  check(`${label}: 계단 디자인 (모양마다 다름, 사서 적용, 복층 방에서만 상점 칸)`,
    stairs.distinct && stairs.applied && stairs.tab && stairs.cards === 4 && !stairs.tabElsewhere, JSON.stringify(stairs));
  await page.evaluate(() => { delete save.roomStyles.loftA.stairs; setRoom(ROOMS[0].id); });
  await page.evaluate((id) => setRoom(id), rooms[0]);

  // 확대·축소: 버튼, 크게 본 화면에서 캐릭터 누르기, 끌어서 옮기기, 휠
  const zoom = await page.evaluate(() => {
    const r = view.getBoundingClientRect();
    const fire = (type, x, y, extra = {}) => view.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: 7, bubbles: true, ...extra }));
    // 게임 좌표 → 화면 좌표 (toGamePos를 거꾸로)
    const toClient = (gx, gy) => {
      const s = viewSrc();
      return { x: r.left + ((gx * RES - s.sx) / s.sw) * r.width, y: r.top + ((gy * RES - s.sy) / s.sh) * r.height };
    };
    const res = {};
    byId("zoom-in").click(); byId("zoom-in").click();
    res.level = cam.level;
    res.inOff = byId("zoom-in").disabled;
    res.followShown = !byId("zoom-follow").hidden;
    // 캐릭터를 세워 두고, 크게 본 화면에서 캐릭터를 누르면 손을 흔듦
    Object.assign(hero, { mode: "idle", timer: 999, heartT: 0, seat: null });
    Object.assign(cam, followPoint());
    clampCam();
    const hb = heroBounds();
    const c = toClient(hb.x + hb.w / 2, hb.y + hb.h / 2);
    view.dispatchEvent(new MouseEvent("click", { clientX: c.x, clientY: c.y, bubbles: true }));
    res.heroHit = hero.heartT > 0;
    // 끌어서 옮기면 화면이 움직이고 따라가기가 꺼지며, 끝난 뒤 클릭은 무시
    cam.follow = true;
    // 캐릭터가 방 왼쪽 끝에 있으면 화면이 이미 왼쪽 끝이라 더 옮길 수 없으므로, 조금 오른쪽에서 시작
    cam.x += 20;
    clampCam();
    const before = cam.x;
    fire("pointerdown", c.x, c.y);
    fire("pointermove", c.x + 40, c.y);
    fire("pointerup", c.x + 40, c.y);
    hero.heartT = 0;
    view.dispatchEvent(new MouseEvent("click", { clientX: c.x + 40, clientY: c.y, bubbles: true }));
    res.panned = cam.x < before - 1;
    res.followOff = !cam.follow;
    res.clickSkipped = hero.heartT === 0;
    // 휠을 내리면 한 단계 작게
    view.dispatchEvent(new WheelEvent("wheel", { deltaY: 120, clientX: c.x, clientY: c.y, bubbles: true, cancelable: true }));
    res.wheel = cam.level;
    res.saved = JSON.parse(localStorage.getItem(ZOOM_KEY)).level;
    setZoom(0);
    cam.follow = true;
    return res;
  });
  // 가장 크게 본 화면 저장 (캐릭터 따라가기)
  await page.evaluate(() => { setZoom(ZOOMS.length - 1); Object.assign(cam, followPoint()); });
  await page.waitForTimeout(400);
  await shot(`${art}-zoom.png`);
  await page.evaluate(() => setZoom(0));
  check(`${label}: 확대·축소 (버튼, 캐릭터 누르기, 끌어서 옮기기, 휠)`,
    zoom.level === 2 && zoom.inOff && zoom.followShown && zoom.heroHit && zoom.panned && zoom.followOff && zoom.clickSkipped && zoom.wheel === 1 && zoom.saved === 1,
    JSON.stringify(zoom));

  // 주요 창을 열었다 닫음 (단축키 목록의 버튼을 그대로 누름)
  const before = errors.length;
  const opened = await page.evaluate(() => KEY_ACTIONS.map((a) => a.btn));
  for (const btn of opened) {
    await page.evaluate((id) => { const b = document.getElementById(id); if (b && !b.hidden) b.click(); }, btn);
    await page.waitForTimeout(300);
    if (btn === "shop-btn") await page.screenshot({ path: path.join(OUT, `${art}-shop.png`) });
    await page.keyboard.press("Escape");
    await page.evaluate((id) => { // Esc로 안 닫히는 창(상점·집중·꾸미기 등)은 같은 버튼으로 닫음
      const b = document.getElementById(id);
      const open = [...document.querySelectorAll(".modal, .panel, #shop, #focus, #cafe")].some((m) => !m.hidden && m.offsetParent);
      if (open && b && !b.hidden) b.click();
    }, btn);
    await page.waitForTimeout(200);
  }
  check(`${label}: 창 ${opened.length}개를 열고 닫음`, errors.length === before, errors[before] || "");

  check(`${label}: 화면 오류 없음`, errors.length === 0, errors.join(" / "));
  await page.context().close();
}

// ---- 점검 2: 한 계정은 한 기기에서만 (cloud.js) ----
async function checkTwoDevices(browser, base) {
  const errors = [];
  const pages = [];
  const srv = { save: saveData(900, 5000, 5000), session: null }; // 기기 A가 마지막으로 올린 내용 (900코인)

  const A = await openDevice(browser, base, { name: "기기 A", local: saveData(900, 5000, 5000), srv, pages, errors });
  check("두 기기: A가 접속함", (await stateOf(A)).state === "game");

  const B = await openDevice(browser, base, { name: "기기 B", local: saveData(500, 3000, 3000), srv, pages, errors });
  const a1 = await stateOf(A), b1 = await stateOf(B);
  check("두 기기: B가 접속하면 A가 멈춤", a1.state === "kicked" && a1.stopped);
  check("두 기기: B는 A가 올린 코인을 받아 옴 (500 → 900)", b1.state === "game" && b1.coins >= 900, `B 코인 ${b1.coins}`);
  await A.screenshot({ path: path.join(OUT, "kicked.png") });

  await A.click("#kicked-resume");
  await A.waitForTimeout(WAIT);
  const a2 = await stateOf(A), b2 = await stateOf(B);
  check("두 기기: A에서 계속하기를 누르면 B가 멈춤", a2.state === "game" && b2.state === "kicked");

  const kept = JSON.stringify(srv.save);
  await B.evaluate(() => { save.coins = 99999; Save.save(save); return Cloud.upload(); });
  check("두 기기: 멈춘 B는 계정에 저장하지 않음", JSON.stringify(srv.save) === kept);

  // 실시간 알림을 놓친 경우: 계정에 올리기 직전 확인에서 멈춰야 함
  srv.session = { user_id: UID, session_id: "other-device-0001", device: "휴대폰" };
  const kept2 = JSON.stringify(srv.save);
  await A.evaluate(() => { save.coins = 12345; Save.save(save); return Cloud.upload(); });
  const a3 = await stateOf(A);
  check("두 기기: 알림을 놓쳐도 올리기 직전에 멈춤", a3.state === "kicked" && JSON.stringify(srv.save) === kept2);

  check("두 기기: 화면 오류 없음", errors.length === 0, errors.join(" / "));
  for (const p of pages) await p.context().close();
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    await checkScreens(browser, base, "simple");
    await checkScreens(browser, base, "detail");
    await checkTwoDevices(browser, base);
    await checkCafe({ browser, base, openDevice, saveData, check, OUT });
    await checkBungeoppang({ browser, base, openDevice, saveData, check, OUT });
    await checkDecorate({ browser, base, openDevice, saveData, check, OUT });
    await checkSettings({ browser, base, openDevice, saveData, check, OUT });
  } catch (e) {
    check("점검 스크립트가 끝까지 돎", false, e.message.split("\n")[0]);
  }
  await browser.close();
  server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}개 통과, ${failed}개 실패 · 화면 캡처: tests/out/`);
  process.exit(failed ? 1 : 0);
})();
