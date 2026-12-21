// =============================================================
// tests/bungeoppang.js — 붕어빵 미니게임과 공통 타이쿤 엔진 점검 (tests/check.js가 불러서 돌림)
//
// 방법
// - 시간: 엔진의 게임 시계를 Bungeoppang.tick(ms)로만 흘림 (freeze로 실제 시간은 멈춤)
// - 무작위: Math.random을 0.99로 고정 (특별 손님 없음, 3개 주문, 연 속 중 마지막, 빈 자리 중 마지막)
// - 조작: 엔진이 알려 주는 누를 수 있는 곳(Bungeoppang.hotspots())의 가운데를 마우스로 누름
// =============================================================

const path = require("path");

async function checkBungeoppang({ browser, base, openDevice, saveData, check, OUT }) {
  const errors = [];
  let before = 0, after = 0;
  const srv = { save: null, session: null, cafeRewards: [], submitted: [] };
  const page = await openDevice(browser, base, { name: "붕어빵", local: saveData(3000, 3000, 3000), srv, pages: [], errors });

  // ---- 도우미 ----
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms) => page.waitForTimeout(ms);
  const click = async (sel) => {
    // 아래 메뉴 안의 버튼이면 메뉴부터 엶
    if (await page.evaluate((s) => { let el = null; try { el = document.querySelector(s); } catch (e) { return false; } const list = el && el.closest("#menu-list"); return !!(list && list.hidden); }, sel)) await page.locator("#menu-btn").click();
    await page.locator(sel).first().click(); await wait(200);
  };
  const shown = (id) => ev((id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; }, id);
  const body = () => ev(() => document.getElementById("bungeoppang-body").innerText);
  const tick = (ms) => ev((ms) => Bungeoppang.tick(ms), ms);
  const coinsNow = () => ev(() => { save.lastSeen = Date.now(); save.carryMs = 0; return save.coins; });
  async function openGame() {
    await click("#minigame-btn");
    await click("#bungeoppang-btn");
  }
  async function start() {
    await click("#bungeoppang-body .cafe-start");
    await ev(() => Bungeoppang.freeze(true));
  }
  // 누를 수 있는 곳 중 이름이 맞는 n번째를 누름 (캔버스 도트 좌표 → 화면 좌표). "손님"은 건넬 손님
  async function tapSpot(name, n = 0) {
    const h = await ev(([name, n]) => Bungeoppang.hotspots().filter((x) => (name === "손님" ? x.id === "guest" : x.name === name))[n], [name, n]);
    if (!h) throw new Error(`누를 곳 없음: ${name}`);
    const canvas = page.locator("#bungeoppang-body canvas");
    const b = await canvas.boundingBox();
    await page.mouse.click(b.x + ((h.x + h.w / 2) / 280) * b.width, b.y + ((h.y + h.h / 2) / 200) * b.height);
    await wait(60);
  }
  const state = () => ev(() => {
    const r = Bungeoppang.round();
    if (!r) return null;
    return {
      t: r.t, endAt: r.endAt, nextAt: r.nextAt, nextIn: r.nextAt - r.t, zone: r.zone, sales: r.sales, served: r.served, missed: r.missed,
      strikes: r.strikes, over: !!r.overAt, paused: !!r.paused, tip: r.tipUntil > r.t ? r.tip : "",
      cells: r.station.cells.map((c) => c.state), rack: { ...r.station.rack }, sel: r.station.sel,
      guests: r.guests.map((g) => ({ state: g.state, mood: g.mood, kind: g.kind && g.kind.id, total: g.total })),
      orders: r.orders.map((o) => ({ items: o.items.map((x) => `${x.id}${x.qty}`).join("+"), price: o.price, status: o.status })),
    };
  });
  // 손님 한 명을 바로 자리에 세움 (다음 손님은 오지 않게)
  async function guestNow() {
    await ev(() => { const r = Bungeoppang.round(); r.guests = []; r.orders = []; r.nextAt = r.t; });
    await tick(20);
    await ev(() => { const r = Bungeoppang.round(); const g = r.guests[0]; g.x = [104, 162, 220][g.spot]; r.nextAt = 1e15; });
    await tick(20);
    return (await state()).guests[0];
  }
  // 손님 주문과 남은 기다림 비율, 특별 손님
  const setGuest = (o) => ev((o) => {
    const r = Bungeoppang.round();
    const g = r.guests.find((x) => x.state === "wait");
    const order = r.orders.find((x) => x.id === g.orderId);
    if (o.items) { order.items = o.items; order.price = o.items.reduce((s, x) => s + BUNG_FILLINGS.find((f) => f.id === x.id).price * x.qty, 0); }
    if (o.kind !== undefined) g.kind = o.kind ? BUNG_GUESTS.find((k) => k.id === o.kind) : null;
    if (o.left != null) g.until = r.t + g.total * o.left;
  }, o);
  const setRack = (rack) => ev((rack) => { Bungeoppang.round().station.rack = rack; }, rack);
  // 손님 한 명을 세우고 주문을 정해 건넴 → 받은 값
  async function payCase(o) {
    await guestNow();
    await setGuest(o);
    await setRack(o.rack || { red: 9, cream: 9 });
    const s0 = (await state()).sales;
    await tapSpot("손님");
    return (await state()).sales - s0;
  }

  // ---- 준비: 소식 창 닫기, 무작위 고정 ----
  await ev(() => {
    save.eventsSeen = EVENT_NOTICES.map((e) => e.id);
    document.getElementById("news").hidden = true;
    Math.random = () => 0.99;
  });

  // ---- 1. 목록과 열기 ----
  await click("#minigame-btn");
  check("붕어빵: 미니게임 목록에 나옴", /붕어빵/.test(await ev(() => document.getElementById("minigames").innerText)));
  await click("#bungeoppang-btn");
  check("붕어빵: 목록에서 고르면 목록은 닫히고 붕어빵 창이 열림", (await shown("bungeoppang")) && !(await shown("minigames")));
  await click("#bungeoppang-close");
  await click("#minigame-btn");
  await click("#cafe-btn");
  await ev(() => Bungeoppang.open());
  await wait(200);
  check("붕어빵: 열면 다른 미니게임(카페)은 닫힘", (await shown("bungeoppang")) && !(await shown("cafe")));
  const cafeBefore = await ev(() => JSON.stringify(save.cafe || null)); // 이 뒤로 붕어빵만 해도 카페 기록은 그대로여야 함
  check("붕어빵: 아래 미니게임 버튼이 켜진 모양", await ev(() => document.getElementById("minigame-btn").classList.contains("active")));
  const d0 = await ev(() => save.tycoons && save.tycoons.bungeoppang);
  check("붕어빵 저장: save.tycoons.bungeoppang 기본값", !!d0 && d0.mold === 0 && d0.fire === 0 && d0.lamp === 0 && d0.mode === "normal" && d0.served === 0, JSON.stringify(d0));
  const lobby = await body();
  check("붕어빵: 하루 코인 상한 (보통 80, 어려움 100)", /오늘 보통 코인 0\/80/.test(lobby) && /오늘 어려움 코인 0\/100/.test(lobby));
  await page.screenshot({ path: path.join(OUT, "bungeoppang-lobby.png") });

  // ---- 2. 영업 시작 ----
  await start();
  let s = await state();
  check("붕어빵: 영업 90초, 첫 손님 0.8초", s.endAt === 90000 && s.nextAt === 800, `${s.endAt} ${s.nextAt}`);
  let g = await guestNow();
  s = await state();
  check("붕어빵 손님: 기다림 70초 (보통)", g.total === 70000, `${g.total}`);
  check("붕어빵 주문: 3개 (고정 무작위), 슈크림 × 3 = 6코인", s.orders[0].items === "cream3" && s.orders[0].price === 6, JSON.stringify(s.orders[0]));
  await ev(() => { const r = Bungeoppang.round(); r.nextAt = r.t; });
  await tick(20);
  s = await state();
  check("붕어빵 손님: 간격 6~9초 (고정 무작위 8.97초)", s.nextIn > 8900 && s.nextIn <= 8970, `${s.nextIn}`);
  await ev(() => { Bungeoppang.round().nextAt = 1e15; });
  await page.screenshot({ path: path.join(OUT, "bungeoppang-order.png") });

  // ---- 3. 굽기 (화면을 눌러서) ----
  await tapSpot("굽기 화면으로");
  await tick(300);
  check("붕어빵: 굽기 화면으로 옮김", (await state()).zone === "station");
  check("붕어빵 굽기: 처음 틀은 4칸", (await ev(() => Bungeoppang.hotspots().filter((h) => h.name === "반죽 붓기").length)) === 4);
  const pad = await ev(() => Bungeoppang.hotspots().filter((h) => h.name === "반죽 붓기").map((h) => [h.x, h.y]));
  check("붕어빵 굽기: 처음 4칸은 왼쪽 위 2 × 2 (7·8번 같은 줄, 4번은 7번 바로 아래)", pad[0][1] === pad[1][1] && pad[1][0] > pad[0][0] && pad[2][0] === pad[0][0] && pad[2][1] > pad[0][1], JSON.stringify(pad));
  await page.keyboard.press("Digit5");
  check("붕어빵 굽기: 숫자 키 5 → 5번 칸에 반죽", (await state()).cells[4] === "batter");
  await page.keyboard.press("Numpad7");
  check("붕어빵 굽기: 숫자 키 7 → 왼쪽 위 칸 (키패드와 같은 자리)", (await state()).cells[0] === "batter");
  await page.keyboard.press("Numpad3");
  s = await state();
  check("붕어빵 굽기: 아직 못 쓰는 칸(3번, 오른쪽 아래)은 안내만", s.cells[8] === "empty" && /3번 칸/.test(s.tip), s.tip);
  await ev(() => { const c = Bungeoppang.round().station.cells; c[0].state = "empty"; c[4].state = "empty"; });
  await page.keyboard.press("KeyW");
  check("붕어빵 굽기: W 키 → 슈크림 고르기", (await state()).sel === "cream");
  await page.keyboard.press("KeyE");
  s = await state();
  check("붕어빵 굽기: 아직 안 연 속(E, 초코)은 안내만", s.sel === "cream" && /초코 붕어빵은/.test(s.tip), s.tip);
  await page.keyboard.press("KeyQ");
  check("붕어빵 굽기: Q 키 → 팥 고르기", (await state()).sel === "red");
  await tapSpot("반죽 붓기");
  check("붕어빵 굽기: 빈 칸 → 반죽", (await state()).cells[0] === "batter");
  await tapSpot("팥 넣고 굽기");
  check("붕어빵 굽기: 반죽 → 팥을 넣고 앞면 굽기", (await state()).cells[0] === "front");
  await tick(2000);
  await tapSpot("뒤집기");
  s = await state();
  check("붕어빵 굽기: 덜 익었을 때 누르면 그대로", s.cells[0] === "front" && /덜 익었/.test(s.tip), s.tip);
  await tick(2100);
  await page.screenshot({ path: path.join(OUT, "bungeoppang-station.png") });
  await tapSpot("뒤집기");
  check("붕어빵 굽기: 4초 지나면 뒤집기", (await state()).cells[0] === "back");
  await tick(4100);
  await tapSpot("꺼내기");
  s = await state();
  check("붕어빵 굽기: 다 익으면 꺼내서 진열대로", s.cells[0] === "empty" && s.rack.red === 1, JSON.stringify(s.rack));
  // 속 고르기
  await tapSpot("슈크림 고르기");
  await tapSpot("반죽 붓기");
  await tapSpot("슈크림 넣고 굽기");
  check("붕어빵 굽기: 속 통을 눌러 고른 속이 들어감", (await ev(() => Bungeoppang.round().station.cells[0].filling)) === "cream");
  // 타기
  await tick(8100);
  s = await state();
  check("붕어빵 굽기: 뒤집을 때를 4초 넘기면 탐 (실수 아님)", s.cells[0] === "burnt" && s.strikes === 0, `${s.cells[0]} ${s.strikes}`);
  await tapSpot("탄 붕어빵 모두 버리기");
  check("붕어빵 굽기: 버리는 통으로 탄 붕어빵 버리기", (await state()).cells[0] === "empty");
  // 진열대가 가득 차면 꺼낼 수 없음
  await setRack({ red: 6 });
  await tapSpot("팥 고르기");
  await tapSpot("반죽 붓기");
  await tapSpot("팥 넣고 굽기");
  await tick(4100);
  await tapSpot("뒤집기");
  await tick(4100);
  await tapSpot("꺼내기");
  s = await state();
  check("붕어빵 굽기: 진열대(속마다 6개)가 가득 차면 꺼내지 않음", s.cells[0] === "back" && s.rack.red === 6 && /자리가 없어요/.test(s.tip), s.tip);
  await ev(() => { const c = Bungeoppang.round().station.cells[0]; c.state = "empty"; });
  await tapSpot("주문 화면으로");
  await tick(300);

  // ---- 4. 건네기와 값 ----
  await guestNow();
  await setGuest({ items: [{ id: "red", qty: 2 }], left: 0.9 });
  await setRack({ red: 1 });
  await tapSpot("손님");
  s = await state();
  check("붕어빵 건네기: 진열대에 모자라면 건네지 않음 (실수 아님)", s.sales === 0 && s.strikes === 0 && s.guests[0].state === "wait" && /모자라요/.test(s.tip), s.tip);
  await setRack({ red: 2, cream: 1 });
  await tapSpot("손님");
  s = await state();
  check("붕어빵 건네기: 팥 2개, 빨리 → 4 + 팁 2", s.sales === 6 && s.rack.red === 0 && s.rack.cream === 1, `${s.sales} ${JSON.stringify(s.rack)}`);
  check("붕어빵 주문: 건네면 손님은 웃으며 나가고 주문은 완료", s.guests[0].mood === "happy" && s.orders[0].status === "completed", JSON.stringify(s.orders[0]));
  const mix = [{ id: "red", qty: 1 }, { id: "cream", qty: 2 }];
  const cases = [
    ["섞인 주문 팥1 + 슈크림2, 보통 → 6", { items: mix, left: 0.45 }, 6],
    ["팥 2개, 늦음 → 4 - 2", { items: [{ id: "red", qty: 2 }], left: 0.2 }, 2],
    ["팥 1개, 늦음 → 최소 1", { items: [{ id: "red", qty: 1 }], left: 0.2 }, 1],
    ["큰손 손님, 빨리 → 4 + 팁 6", { items: [{ id: "red", qty: 2 }], left: 0.9, kind: "rich" }, 10],
    ["큰손 손님, 보통 → 4 + 기본 팁 2", { items: [{ id: "red", qty: 2 }], left: 0.45, kind: "rich" }, 6],
  ];
  for (const [name, o, want] of cases) {
    const got = await payCase(o);
    check(`붕어빵 값: ${name}`, got === want, `${got}`);
  }

  // ---- 5. 실수와 게임 오버 ----
  await guestNow();
  await setGuest({ left: 0.001 });
  await tick(200);
  s = await state();
  check("붕어빵 실수: 기다리다 화나서 나가면 실수 1, 놓친 손님 1, 주문 실패", s.strikes === 1 && s.missed === 1 && s.guests[0].mood === "angry" && s.orders[0].status === "failed", JSON.stringify(s.orders));

  // ---- 6. 일시정지 ----
  await click("#bungeoppang-status .tycoon-pause-btn");
  let t0 = (await state()).t;
  await tick(5000);
  s = await state();
  check("일시정지: 버튼으로 멈추면 게임 시간이 흐르지 않음", s.paused && s.t === t0, `${t0} → ${s.t}`);
  check("일시정지: 멈춘 동안 화면을 가림", await ev(() => !document.querySelector("#bungeoppang-body .tycoon-pause").hidden));
  await page.screenshot({ path: path.join(OUT, "bungeoppang-pause.png") });
  await click("#bungeoppang-body .tycoon-pause button");
  await tick(500);
  s = await state();
  check("일시정지: 계속하기로 다시 흐름", !s.paused && s.t === t0 + 500, `${s.t}`);
  await ev(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  s = await state();
  const autoWhy = await ev(() => document.querySelector("#bungeoppang-body .tycoon-pause-why").textContent);
  await ev(() => { delete document.hidden; });
  check("일시정지: 탭을 옮기면 자동으로 멈춤", s.paused && /다른 창/.test(autoWhy), autoWhy);
  await ev(() => Bungeoppang.resume());
  await page.keyboard.press("Space"); // 캔버스를 누른 뒤라 스페이스가 캔버스로 감
  check("일시정지: 스페이스로 멈춤", (await state()).paused);
  await page.keyboard.press("Space");
  check("일시정지: 스페이스로 다시 흐름", !(await state()).paused);

  // 게임 오버: 실수 3번
  for (let i = 0; i < 2; i++) {
    await guestNow();
    await setGuest({ left: 0.001 });
    await tick(200);
  }
  s = await state();
  check("붕어빵 실수: 3번이면 게임 오버 표시", s.over && s.strikes === 3);
  before = await coinsNow();
  const sales = s.sales;
  await tick(2300);
  await wait(200);
  const res = await body();
  after = await ev(() => save.coins);
  check("붕어빵: 게임 오버 뒤 결과 화면", (await state()) === null && /Game Over/.test(res), res.slice(0, 40));
  check("붕어빵 코인: 매출만큼 받음", after - before === sales, `${after - before} / ${sales}`);
  let dd = await ev(() => save.tycoons.bungeoppang);
  check("붕어빵 코인: 오늘 받은 코인은 한국 날짜로 저장", dd.daily.coins.normal === sales && dd.daily.date === new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10), JSON.stringify(dd.daily));
  await page.screenshot({ path: path.join(OUT, "bungeoppang-result.png") });

  // ---- 7. 하루 상한 ----
  await ev(() => { save.tycoons.bungeoppang.daily.coins.normal = 75; });
  await click("#bungeoppang-body .cafe-actions .primary"); // 다시 영업
  await ev(() => Bungeoppang.freeze(true));
  await ev(() => { Bungeoppang.round().sales = 30; });
  before = await coinsNow();
  await click("#bungeoppang-close");
  after = await ev(() => save.coins);
  check("붕어빵 코인: 하루 상한 80까지만 (75 + 5)", after - before === 5, `${after - before}`);
  check("붕어빵: 닫으면 영업 중이던 판은 그때까지로 마감", (await ev(() => Bungeoppang.round())) === null && !(await shown("bungeoppang")));
  check("붕어빵: 카페 기록(save.cafe)은 그대로", (await ev(() => JSON.stringify(save.cafe || null))) === cafeBefore);

  // ---- 8. 가게 늘리기 ----
  await openGame();
  before = await coinsNow();
  for (const name of ["초코 붕어빵", "붕어빵 틀", "화력", "포장마차 등불", "손님 난로", "진열대 넓히기"]) {
    await click(`#bungeoppang-body .cafe-item:has-text("${name}") button`);
  }
  after = await ev(() => save.coins);
  dd = await ev(() => save.tycoons.bungeoppang);
  check("붕어빵 가게 늘리기: 가격 (100 + 200 + 150 + 250 + 150 + 150)", before - after === 1000, `${before} → ${after}`);
  check("붕어빵 가게 늘리기: 단계 저장", dd.mold === 1 && dd.fire === 1 && dd.lamp === 1 && dd.stove === 1 && dd.shelf === 1 && dd.menu.join() === "choco", JSON.stringify(dd));
  await page.screenshot({ path: path.join(OUT, "bungeoppang-shop.png") });
  await start();
  g = await guestNow();
  s = await state();
  check("붕어빵 효과: 초코를 열면 주문에 나옴 (연 속 중 마지막)", s.orders[0].items === "choco3", s.orders[0].items);
  check("붕어빵 효과: 난로 1단계 → 기다림 1.2배 (70 × 1.2 = 84초)", g.total === 84000, `${g.total}`);
  await ev(() => { const r = Bungeoppang.round(); r.nextAt = r.t; });
  await tick(20);
  check("붕어빵 효과: 등불 → 손님 간격 4.5~7초 (고정 무작위 6.975초)", (await state()).nextIn > 6900 && (await state()).nextIn <= 6975, `${(await state()).nextIn}`);
  await ev(() => { Bungeoppang.round().nextAt = 1e15; });
  await tapSpot("굽기 화면으로");
  await tick(300);
  check("붕어빵 효과: 틀 2단계 → 6칸", (await ev(() => Bungeoppang.hotspots().filter((h) => h.name === "반죽 붓기").length)) === 6);
  await tapSpot("반죽 붓기");
  await tapSpot("팥 넣고 굽기");
  await tick(3050);
  await tapSpot("뒤집기");
  check("붕어빵 효과: 화력 2단계 → 3초에 익음", (await state()).cells[0] === "back");
  await setRack({ red: 6 });
  await tick(3050);
  await tapSpot("꺼내기");
  check("붕어빵 효과: 진열대 넓히기 1단계 → 속마다 9개 (6개일 때도 꺼냄)", (await state()).rack.red === 7, JSON.stringify((await state()).rack));
  await click("#bungeoppang-close");

  // ---- 9. 난이도, 단체 손님 ----
  await openGame();
  await click('#bungeoppang-body .cafe-modes button:has-text("어려움")');
  await start();
  g = await guestNow();
  check("붕어빵 난이도: 어려움 → 기다림 55초 (난로 1.2배 = 66초)", g.total === 66000 && (await ev(() => save.tycoons.bungeoppang.mode)) === "hard", `${g.total}`);
  await ev(() => { Math.random = () => 0.3; }); // 0.12 ~ 0.27은 급한 손님, 0.27 ~ 0.37은 단체 손님
  await ev(() => { const r = Bungeoppang.round(); r.guests = []; r.orders = []; r.nextAt = r.t; });
  await tick(20);
  s = await state();
  await ev(() => { Math.random = () => 0.99; Bungeoppang.round().nextAt = 1e15; });
  const groupCount = s.orders[0].items.split("+").reduce((n, x) => n + Number(x.replace(/\D/g, "")), 0);
  check("붕어빵 단체 손님: 4~5개 주문, 기다림 1.5배", s.guests[0].kind === "group" && groupCount >= 4 && groupCount <= 5 && s.guests[0].total === 99000, `${s.guests[0].kind} ${s.orders[0].items} ${s.guests[0].total}`);
  await page.keyboard.press("Escape"); await wait(200);
  check("붕어빵: Esc로 창 닫기", !(await shown("bungeoppang")));

  // ---- 10. 새로고침해도 기록이 남음 ----
  const keep = await ev(() => JSON.stringify(save.tycoons.bungeoppang));
  await page.reload({ waitUntil: "load" });
  await wait(2500);
  check("붕어빵 저장: 새로고침 뒤에도 기록 그대로", (await ev(() => JSON.stringify(save.tycoons.bungeoppang))) === keep);

  check("붕어빵: 화면 오류 없음", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

module.exports = { checkBungeoppang };
