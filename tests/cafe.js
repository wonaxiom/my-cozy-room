// =============================================================
// tests/cafe.js — 카페 미니게임 점검 (tests/check.js가 불러서 돌림)
// 지금 카페의 규칙(시간, 손님, 제조, 값 계산, 실수, 코인 상한, 장비, 저장, 랭킹)이 그대로인지 확인합니다.
// 나중에 카페를 공통 타이쿤 엔진으로 옮긴 뒤에도 같은 결과가 나와야 합니다.
//
// 방법
// - 시간: 페이지 안의 Date.now에 더할 값(__dt)을 바꿔서 시간을 앞당김 (카페는 Date.now로만 시간을 셈)
// - 무작위: Math.random을 0.99로 고정 (특별 손님 없음, 연 메뉴 중 마지막, 빈 자리 중 마지막, 아이스)
// - 조작: 캔버스의 물건 자리(도트 좌표)를 마우스로 누름
// - 상태: Cafe.round()로 영업 상태를 읽음
//   카페 내부 구조(g.until 같은 이름)를 쓰는 곳은 아래 "카페 내부" 함수들에만 모아 둠.
//   카페를 엔진으로 옮겨 구조가 바뀌면 이 함수들만 고칩니다.
// =============================================================

const path = require("path");

// 캔버스 도트 좌표 (cafe.js의 O, B, SPOTS, PICKUP 기준. 제작 화면은 한 칸 = 2도트)
const SPOT_X = [104, 162, 220];
const AT = {
  toBrew: [270, 82], toOrder: [9, 82],
  hotCup: [68, 38], iceCup: [213, 36], machine: [44, 134], send: [124, 146],
  bottle: (i) => [(50 + i * 20) * 2, 106], // 재료 병 i번째 (물·우유·… 중 연 것만, 에스프레소·휘핑 빼고)
  guest: (x) => [x, 60],
};

async function checkCafe({ browser, base, openDevice, saveData, check, OUT }) {
  const errors = [];
  // 서버: 랭킹 점수 올리기와 지난 1위 보상
  const srv = { save: null, session: null, cafeRewards: [{ day: "2026-12-14", mode: "hard", amount: 50 }], submitted: [] };
  const local = saveData(1000, 1000, 1000);
  const page = await openDevice(browser, base, { name: "카페", local, srv, pages: [], errors });

  // ---- 도우미 ----
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms) => page.waitForTimeout(ms);
  // 시간 앞당기기: 메인 게임 코인 계산 시각(lastSeen)도 같이 옮겨서, 앞당긴 시간만큼 코인이 쌓이지 않게
  const advance = (ms) => ev((ms) => { window.__dt += ms; save.lastSeen += ms; }, ms);
  // 코인 기준 잡기: 방에 켜 둔 코인이 측정 중에 끼어들지 않게 계산 시각을 지금으로
  const coinsNow = () => ev(() => { save.lastSeen = Date.now(); save.carryMs = 0; return save.coins; });
  async function tap(x, y) {
    const canvas = page.locator("#cafe-body canvas");
    await canvas.scrollIntoViewIfNeeded();
    const b = await canvas.boundingBox();
    await page.mouse.click(b.x + (x / 280) * b.width, b.y + (y / 200) * b.height);
  }
  const click = async (sel) => {
    // 아래 메뉴 안의 버튼이면 메뉴부터 엶
    if (await page.evaluate((s) => { let el = null; try { el = document.querySelector(s); } catch (e) { return false; } const list = el && el.closest("#menu-list"); return !!(list && list.hidden); }, sel)) await page.locator("#menu-btn").click();
    await page.locator(sel).first().click(); await wait(250);
  };
  const cafeOpen = () => ev(() => !document.getElementById("cafe").hidden);
  async function openCafe() {
    // 미니게임 목록이 생기면 목록을 거쳐서 엶
    if (await ev(() => !!document.getElementById("minigame-btn"))) await click("#minigame-btn");
    await click("#cafe-btn");
  }
  const body = () => ev(() => document.getElementById("cafe-body").innerText);

  // ---- 카페 내부 (구조가 바뀌면 여기만 고침) ----
  const round = () => ev(() => {
    const r = Cafe.round();
    if (!r) return null;
    return {
      len: r.endAt - r.startAt, firstGuest: r.nextAt - r.startAt, nextIn: r.nextAt - Date.now(),
      sales: r.sales, served: r.served, missed: r.missed, strikes: r.strikes, over: !!r.overAt,
      zone: r.zone, pickup: r.pickup.map((d) => ({ temp: d.temp, adds: [...d.adds].sort() })),
      cup: r.cup && { temp: r.cup.temp, adds: [...r.cup.adds].sort(), at: r.cup.at },
      brewTotal: r.brew && r.brew.total,
      guests: r.guests.map((g) => ({ spot: g.spot, state: g.state, mood: g.mood, menu: g.menu.id, temp: g.temp,
        whip: g.whip, kind: g.kind && g.kind.id, total: g.total, left: (g.until - Date.now()) / g.total, x: g.x })),
    };
  });
  // 손님 한 명을 바로 오게 하고 자리에 세움 (다음 손님은 오지 않게 막음)
  async function guestNow() {
    await ev(() => { const r = Cafe.round(); r.guests = []; r.nextAt = 0; });
    await wait(150);
    await ev(() => {
      const r = Cafe.round();
      const g = r.guests[r.guests.length - 1];
      g.x = [104, 162, 220][g.spot];
      r.nextAt = 1e15;
    });
    await wait(150);
    return (await round()).guests.slice(-1)[0];
  }
  // 손님 주문과 남은 기다림 비율을 정함
  const setGuest = (o) => ev((o) => {
    const g = Cafe.round().guests.find((x) => x.state === "wait");
    if (o.menu) g.menu = CAFE_MENU.find((m) => m.id === o.menu);
    if (o.temp) g.temp = o.temp;
    if (o.whip != null) g.whip = o.whip;
    if (o.kind !== undefined) g.kind = o.kind ? CAFE_GUESTS.find((k) => k.id === o.kind) : null;
    if (o.left != null) g.until = Date.now() + g.total * o.left;
  }, o);
  // 픽업대에 음료를 올려 둠
  // pick: 그 음료를 골라 둠 (맞지 않는 음료는 골라 둬야 건네짐)
  const putPickup = (d, pick = false) => ev(([d, pick]) => { const r = Cafe.round(); r.pickup = [d]; r.sel = pick ? 0 : null; }, [d, pick]);
  const setDaily = (coins) => ev((coins) => {
    const d = new Date();
    save.cafe.daily = { date: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, coins };
  }, coins);

  let before = 0, after = 0;

  // ---- 준비: 이벤트 안내 창(켠 지 5초 뒤에 뜸)은 본 것으로, 떠 있는 소식 창은 닫기, 시간과 무작위 고정 ----
  await ev(() => {
    save.eventsSeen = EVENT_NOTICES.map((e) => e.id);
    document.getElementById("news").hidden = true;
  });
  await ev(() => {
    const real = Date.now.bind(Date);
    window.__dt = 0;
    Date.now = () => real() + window.__dt;
    Math.random = () => 0.99;
  });

  // ---- 1. 지난 1위 보상 (로그인할 때 받음) ----
  const notes = await ev(() => (save.notices || []).map((n) => n.text).join(" "));
  check("카페: 지난 1위 보상 받음 (어려움 50)", /카페 어려움 랭킹 1위! 50코인/.test(notes), notes.slice(0, 40));

  // ---- 2. 열 수 없는 때 ----
  await ev(() => document.body.classList.add("side-mode"));
  await ev(() => Cafe.open());
  const sideBlocked = !(await cafeOpen());
  await ev(() => document.body.classList.remove("side-mode"));
  await ev(() => { visiting = { id: "x", name: "친구" }; Cafe.open(); });
  const visitBlocked = !(await cafeOpen());
  await ev(() => { visiting = null; });
  check("카페: 세로 보기·친구 방 구경 중에는 열리지 않음", sideBlocked && visitBlocked);

  // ---- 3. 미니게임 목록 ----
  const shown = (id) => ev((id) => { const e = document.getElementById(id); return !!e && !e.hidden && e.getClientRects().length > 0; }, id);
  const btnOn = () => ev(() => document.getElementById("minigame-btn").classList.contains("active"));
  await click("#minigame-btn");
  const hubText = await ev(() => document.getElementById("minigames").innerText);
  check("미니게임: 버튼을 누르면 목록이 열림", (await shown("minigames")) && (await btnOn()) && /카페/.test(hubText));
  await page.screenshot({ path: path.join(OUT, "minigames.png") });
  await page.keyboard.press("Escape"); await wait(200);
  check("미니게임: Esc로 목록 닫기", !(await shown("minigames")) && !(await btnOn()));
  await page.keyboard.press("KeyC"); await wait(200);
  const byKey = await shown("minigames");
  await page.keyboard.press("KeyC"); await wait(200);
  check("미니게임: 단축키 C로 목록 열고 닫기", byKey && !(await shown("minigames")));
  await click("#minigame-btn");
  await click("#cafe-btn");
  check("미니게임: 목록에서 카페를 고르면 목록은 닫히고 카페가 열림", !(await shown("minigames")) && (await cafeOpen()) && (await btnOn()));
  await click(".cafe-start");
  await ev(() => { Cafe.round().sales = 4; });
  before = await coinsNow();
  await click("#shop-btn");
  after = await ev(() => save.coins);
  check("미니게임: 상점을 열면 영업 중인 카페가 마감되고 닫힘", !(await cafeOpen()) && !(await round()) && after - before === 4 && !(await btnOn()), `${before} → ${after}`);
  await click("#shop-close");
  await click("#minigame-btn");
  await click("#focus-btn");
  check("미니게임: 집중을 열면 목록이 닫힘", !(await shown("minigames")) && !(await btnOn()));
  await click("#focus-close");
  await ev(() => { delete save.cafe; }); // 위에서 한 영업 기록은 지우고, 처음 여는 것처럼 아래 점검을 시작

  // ---- 3-1. 영업 전 화면과 기본값 ----
  await openCafe();
  const lobby = await body();
  const cafeSave = await ev(() => save.cafe);
  check("카페: 영업 전 화면이 열림", (await cafeOpen()) && /영업 시작/.test(lobby) && /메뉴판/.test(lobby));
  check("카페: 처음 기록 기본값", cafeSave.machine === 0 && cafeSave.chair === 0 && cafeSave.sign === 0
    && cafeSave.best === 0 && cafeSave.served === 0 && cafeSave.mode === "normal" && cafeSave.menu.length === 0, JSON.stringify(cafeSave));
  await page.screenshot({ path: path.join(OUT, "cafe-lobby.png") });

  // ---- 4. 영업 시간과 첫 손님 ----
  await click(".cafe-start");
  let r = await round();
  check("카페: 영업 90초, 첫 손님 0.8초 뒤", r && r.len === 90000 && r.firstGuest === 800, r && `${r.len} / ${r.firstGuest}`);

  // ---- 5. 중간에 닫으면 그때까지 매출로 마감 (결과 화면 없음) ----
  await ev(() => { Cafe.round().sales = 9; });
  before = await coinsNow();
  await click("#cafe-close");
  after = await ev(() => save.coins);
  check("카페: 영업 중 닫으면 그때까지 매출 지급", after - before === 9 && !(await round()), `${before} → ${after}`);
  await openCafe();
  check("카페: 다시 열면 영업 전 화면", /영업 시작/.test(await body()) && /오늘 보통 코인 9\/80/.test(await body()));

  // ---- 6. 손님 등장 간격과 기다림 ----
  await click(".cafe-start");
  let g = await guestNow();
  r = await round();
  check("카페: 손님 기다림 45초 (보통)", g.total === 45000 && g.state === "wait", `${g.total} ${g.state}`);
  check("카페: 주문 (무작위 고정: 카페라떼, 아이스, 오른쪽 자리)", g.menu === "latte" && g.temp === "ice" && g.spot === 2 && !g.kind && !g.whip, JSON.stringify(g));
  await ev(() => { Cafe.round().guests = []; Cafe.round().nextAt = 0; });
  await wait(150);
  r = await round();
  check("카페: 다음 손님 간격 5~8초 (고정 무작위 7.97초)", r.nextIn <= 7970 && r.nextIn > 7500, `${r.nextIn}`);

  // ---- 7. 직접 만들어 건네기 (아이스 카페라떼) ----
  g = await guestNow();
  await tap(...AT.toBrew); await wait(400);
  await tap(...AT.iceCup); await wait(500);
  r = await round();
  const gotCup = r.zone === "brew" && r.cup && r.cup.temp === "ice" && r.cup.at === "tray";
  await tap(...AT.machine); await wait(450);
  r = await round();
  const shotTime = r.brewTotal;
  await advance(2100); await wait(450);
  await tap(...AT.bottle(1)); await wait(600); // 우유 (물 다음)
  r = await round();
  const made = r.cup && r.cup.adds.join() === "milk,shot";
  await tap(...AT.send); await wait(500);
  r = await round();
  const sent = r.pickup.length === 1 && r.pickup[0].temp === "ice" && r.pickup[0].adds.join() === "milk,shot";
  await page.screenshot({ path: path.join(OUT, "cafe-brew.png") });
  await tap(...AT.toOrder); await wait(400);
  await tap(...AT.guest(SPOT_X[2])); await wait(600);
  r = await round();
  check("카페: 제작 화면에서 컵 꺼내기", gotCup);
  check("카페: 에스프레소 2.0초 (머신 1단계)", shotTime === 2000, `${shotTime}`);
  check("카페: 에스프레소 + 우유 넣기", made);
  check("카페: 픽업대로 보내기", sent);
  check("카페: 건네면 값 받음 (5 + 팁 2)", r.sales === 7 && r.served === 1 && r.guests[0].mood === "happy", `매출 ${r.sales}`);
  await page.screenshot({ path: path.join(OUT, "cafe-order.png") });

  // ---- 8. 값 계산 (기다림 남은 비율, 특별 손님, 휘핑, 난이도) ----
  const cases = [
    { name: "빨리 줌 → 팁 2", g: { menu: "latte", temp: "ice", left: 0.9 }, pay: 7 },
    { name: "30~60% → 제값", g: { menu: "latte", temp: "ice", left: 0.45 }, pay: 5 },
    { name: "30% 아래 → 2 덜 냄", g: { menu: "latte", temp: "ice", left: 0.2 }, pay: 3 },
    { name: "아메리카노 늦음 → 4 - 2", g: { menu: "americano", temp: "hot", left: 0.1 }, pay: 2 },
    { name: "큰손 빨리 → 팁 3배", g: { menu: "latte", temp: "ice", kind: "rich", left: 0.9 }, pay: 11 },
    { name: "큰손 30~60% → 기본 팁", g: { menu: "latte", temp: "ice", kind: "rich", left: 0.45 }, pay: 7 },
    { name: "급한 손님 늦음 → 2 덜 냄", g: { menu: "latte", temp: "ice", kind: "rush", left: 0.2 }, pay: 3 },
    { name: "휘핑 주문 +1", g: { menu: "choco", temp: "hot", whip: true, left: 0.45 }, pay: 7 },
    { name: "어려움 빨리 → 팁 3", g: { menu: "latte", temp: "ice", left: 0.9 }, pay: 8, hard: true },
  ];
  for (const c of cases) {
    await guestNow();
    if (c.hard) await ev(() => { save.cafe.mode = "hard"; });
    await setGuest(Object.assign({ kind: null, whip: false }, c.g));
    const recipe = await ev((o) => [...CAFE_MENU.find((m) => m.id === o.menu).recipe, ...(o.whip ? ["whip"] : [])], c.g);
    await putPickup({ temp: c.g.temp, adds: recipe });
    const s0 = (await round()).sales;
    await tap(...AT.guest(SPOT_X[2])); await wait(600);
    const s1 = (await round()).sales;
    if (c.hard) await ev(() => { save.cafe.mode = "normal"; });
    check(`카페 값: ${c.name} (${c.pay})`, s1 - s0 === c.pay, `받은 값 ${s1 - s0}`);
  }

  // ---- 9. 실수와 게임 오버 ----
  await guestNow();
  await setGuest({ menu: "latte", temp: "ice", kind: null, whip: false, left: 0.9 });
  await putPickup({ temp: "hot", adds: ["shot", "milk"] }, true); // 따뜻한 컵: 틀림
  let s0 = (await round()).sales;
  await tap(...AT.guest(SPOT_X[2])); await wait(600);
  r = await round();
  g = r.guests.find((x) => x.state === "wait");
  check("카페 실수: 틀린 음료 → 실수 1, 기다림 20% 줄고 음료 버려짐",
    r.strikes === 1 && r.sales === s0 && r.pickup.length === 0 && g && Math.abs(g.left - 0.7) < 0.03, `실수 ${r.strikes}, 남은 ${g && g.left.toFixed(2)}`);

  await setGuest({ left: -0.01 });
  await wait(200);
  r = await round();
  check("카페 실수: 시간이 다 되면 화나서 나감 → 실수 2, 놓친 손님 1",
    r.strikes === 2 && r.missed === 1 && r.guests.some((x) => x.mood === "angry"), `실수 ${r.strikes}, 놓침 ${r.missed}`);

  // 정산 확인용: 오늘 보통 코인을 70까지 받은 것으로 (남은 한도 10)
  await setDaily({ normal: 70 });
  const sales = (await round()).sales;
  before = await coinsNow();
  await guestNow();
  await setGuest({ menu: "latte", temp: "ice", kind: null, whip: false, left: 0.9 });
  await putPickup({ temp: "ice", adds: ["shot", "water"] }, true); // 아메리카노: 틀림
  await tap(...AT.guest(SPOT_X[2])); await wait(300);
  r = await round();
  check("카페 실수: 3번째 실수 → 게임 오버 표시", r && r.strikes === 3 && r.over);
  await page.screenshot({ path: path.join(OUT, "cafe-gameover.png") });
  await wait(2300);
  after = await ev(() => save.coins);
  const result = await body();
  const title = await ev(() => (document.querySelector("#cafe-body .cafe-hero-title") || {}).textContent);
  check("카페: 게임 오버 2.2초 뒤 결과 화면", !(await round()) && title === "Game Over" && /실수\s*3\/3/.test(result), title);
  check("카페 코인: 하루 상한까지만 받음 (보통 80 중 남은 10)", after - before === 10 && /받은 코인\s*10/.test(result), `매출 ${sales}, 받은 ${after - before}`);
  const saved = await ev(() => save.cafe);
  check("카페 기록: 최고 매출·누적 손님·오늘 코인", saved.best === sales && saved.served === 1 + cases.length && saved.daily.coins.normal === 80,
    `최고 ${saved.best}, 누적 ${saved.served}, 오늘 ${saved.daily.coins.normal}`);
  await page.screenshot({ path: path.join(OUT, "cafe-result.png") });

  // ---- 10. 랭킹에 이름 올리기 ----
  const canEnter = await ev(() => !!document.querySelector("#cafe-body .cafe-entry button.primary"));
  if (canEnter) await click("#cafe-body .cafe-entry button.primary");
  await wait(300);
  const sub = srv.submitted[0];
  check("카페 랭킹: 오늘 기록이면 이름(AAA)과 매출을 올림",
    canEnter && sub && sub.p_mode === "normal" && sub.p_name === "AAA" && sub.p_score === sales && /1위/.test(await body()), JSON.stringify(sub));

  // ---- 11. 90초가 지나면 마감 ----
  await click("#cafe-body .cafe-actions button.primary"); // 다시 영업
  await advance(91000); await wait(300);
  const endTitle = await ev(() => (document.querySelector("#cafe-body .cafe-hero-title") || {}).textContent);
  check("카페: 90초가 지나면 결과 화면", !(await round()) && endTitle === "오늘 영업 끝", endTitle);
  await click("#cafe-body .cafe-actions button:not(.primary)"); // 가게로

  // ---- 12. 메뉴 열기와 장비 사기 ----
  await ev(() => { save.coins = 5000; updateCoins(); });
  await wait(100);
  before = await coinsNow();
  for (const name of ["바닐라 라떼 메뉴", "커피 머신", "푹신한 의자", "예쁜 간판"]) {
    await click(`#cafe-body .cafe-item:has-text("${name}") button`);
  }
  after = await ev(() => save.coins);
  const up = await ev(() => save.cafe);
  check("카페 가게 늘리기: 가격 (80 + 150 + 200 + 250)", before - after === 680, `${before} → ${after}`);
  check("카페 가게 늘리기: 단계 저장", up.machine === 1 && up.chair === 1 && up.sign === 1 && up.menu.join() === "vanilla", JSON.stringify(up));
  await page.screenshot({ path: path.join(OUT, "cafe-shop.png") });

  // ---- 13. 장비 효과 ----
  await click(".cafe-start");
  g = await guestNow();
  await ev(() => { Cafe.round().guests = []; Cafe.round().nextAt = 0; });
  await wait(150);
  r = await round();
  check("카페 효과: 의자 → 기다림 1.3배 (58.5초)", g.total === 58500, `${g.total}`);
  check("카페 효과: 간판 → 손님 간격 3.5~6초 (고정 무작위 5.975초)", r.nextIn <= 5975 && r.nextIn > 5500, `${r.nextIn}`);
  check("카페 효과: 바닐라 라떼를 열면 주문에 나옴 (연 메뉴 중 마지막)", r.guests[0] && r.guests[0].menu === "vanilla", r.guests[0] && r.guests[0].menu);
  await ev(() => { Cafe.round().nextAt = 1e15; });
  await tap(...AT.toBrew); await wait(400);
  await tap(...AT.hotCup); await wait(500);
  await tap(...AT.machine); await wait(450);
  r = await round();
  check("카페 효과: 커피 머신 2단계 → 에스프레소 1.3초", r.brewTotal === 1300, `${r.brewTotal}`);
  await click("#cafe-close");

  // ---- 14. 난이도 ----
  await openCafe();
  await click('#cafe-body .cafe-modes:not(.cafe-rank-tabs) button:has-text("어려움")');
  const modeSaved = await ev(() => save.cafe.mode);
  await click(".cafe-start");
  g = await guestNow();
  check("카페 난이도: 어려움 → 기다림 35초 × 의자 1.3 (45.5초)", modeSaved === "hard" && g.total === 45500, `${modeSaved} ${g.total}`);
  await click("#cafe-close");

  // ---- 15. 새로고침해도 기록이 남음 ----
  const keep = await ev(() => JSON.stringify(save.cafe));
  await ev(() => localStorage.setItem("cozyroom-keys", JSON.stringify({ cafe: "KeyK" }))); // 예전에 카페 키를 K로 바꿔 둔 사람
  await page.reload({ waitUntil: "load" });
  await wait(2500);
  await ev(() => { document.getElementById("news").hidden = true; });
  await page.keyboard.press("KeyK"); await wait(200);
  check("미니게임: 예전에 바꿔 둔 카페 단축키(K)로 목록이 열림", await shown("minigames"));
  await click("#minigames-close");
  const reloaded = await ev(() => JSON.stringify(save.cafe));
  check("카페 저장: 새로고침 뒤에도 기록 그대로", reloaded === keep, reloaded.slice(0, 60));

  // ---- 16. 예전 저장 형식 (오늘 코인이 숫자) ----
  await ev(() => { const d = new Date(); save.cafe.mode = "normal"; save.cafe.daily = { date: `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`, coins: 30 }; });
  await openCafe();
  check("카페 저장: 예전 형식(오늘 코인이 숫자)은 보통으로 읽음", /오늘 보통 코인 30\/80/.test(await body()));
  await click("#cafe-close");

  check("카페: 화면 오류 없음", errors.length === 0, errors.join(" / "));
  await page.context().close();
}

module.exports = { checkCafe };
