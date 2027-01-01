// =============================================================
// tests/settings.js — 설정 메뉴, 내 정보의 계정, 휴대폰에서 출석 창·상점 탭 점검 (tests/check.js가 불러서 돌림)
// 톱니를 누르면 방을 가리지 않는 메뉴가 열리고, ‹ ›와 스위치로 바꾼 것이 바로 반영되는지 확인합니다.
// =============================================================

const path = require("path");

async function checkSettings({ browser, base, openDevice, saveData, check, OUT }) {
  const errors = [];
  const page = await openDevice(browser, base, { name: "설정", local: saveData(1000, 1000, 1000), srv: { save: null, session: null }, pages: [], errors });
  await page.addStyleTag({ content: "#news { display: none !important; }" }); // 업데이트 알림이 화면을 가리지 않게

  // ---- 도우미 ----
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms) => page.waitForTimeout(ms);
  const menuOpen = () => ev(() => !document.getElementById("settings").hidden);
  const rowVal = (id) => ev((id) => document.querySelector(`#${id} .step-val`).textContent, id);
  const next = async (id) => { await page.click(`#${id} button:last-child`); await wait(150); };
  // 배경 하늘에 비·눈이 내리는지 (side-deco.js가 다시 그릴 때까지 기다림)
  const falling = async () => { await ev(() => SideDeco.update()); await wait(100); return ev(() => !!document.querySelector('#room-sky img[src*="drop"], #room-sky img[src*="snow"]')); };

  // ---- 1. 톱니를 누르면 메뉴가 열림 (방을 어둡게 가리는 창이 아님) ----
  await page.click("#settings-btn");
  await wait(150);
  const look = await ev(() => {
    const m = document.getElementById("settings");
    const r = m.getBoundingClientRect(), g = document.getElementById("game").getBoundingClientRect();
    return { modal: m.classList.contains("modal") || !!m.closest(".modal"), rows: m.querySelectorAll(".set-row").length, small: r.width < g.width };
  });
  check("설정: 톱니를 누르면 방을 가리지 않는 작은 메뉴가 열림", (await menuOpen()) && !look.modal && look.small && look.rows === 4, JSON.stringify(look));
  await page.screenshot({ path: path.join(OUT, "settings-menu.png") });

  // ---- 2. ‹ ›로 바꾸면 바로 반영 ----
  const art0 = await ev(() => artStyle);
  await next("set-art");
  const art1 = await ev(() => artStyle);
  check("설정: 그림 스타일을 ›로 바꾸면 바로 바뀜", art1 !== art0 && (await rowVal("set-art")) === (art1 === "detail" ? "ver.세밀" : "ver.하찮"), `${art0} → ${art1}`);
  await next("set-art"); // 원래대로
  const deco0 = await ev(() => save.decoTheme);
  await next("set-deco");
  const deco1 = await ev(() => ({ id: save.decoTheme, name: DECO_THEMES.find((t) => t.id === save.decoTheme).name }));
  check("설정: 배경 장식을 ›로 바꾸면 저장되고 이름이 바뀜", deco1.id !== deco0 && (await rowVal("set-deco")) === deco1.name, `${deco0} → ${deco1.id}`);
  const pet0 = await ev(() => save.decoPet);
  await next("set-pet");
  await next("set-pet"); // 두 마리뿐이라 두 번 넘기면 처음으로
  check("설정: 선반 동물은 끝에서 넘기면 처음으로 돌아옴", (await ev(() => save.decoPet)) === pet0);

  // ---- 3. 날씨 따라 바뀜 ----
  await ev(() => { window.weatherNow = () => "rain"; }); // 비 오는 날로
  const rainOn = await falling();
  await page.click("#set-weather");
  const off = await ev(() => ({ saved: save.decoWeather, aria: document.getElementById("set-weather").getAttribute("aria-checked") }));
  const rainOff = await falling();
  await page.click("#set-weather");
  const rainBack = await falling();
  check("설정: '날씨 따라 바뀜'을 끄면 비 오는 날에도 배경에 비가 내리지 않음",
    rainOn && off.saved === false && off.aria === "false" && !rainOff && rainBack && (await ev(() => save.decoWeather)) === true,
    JSON.stringify({ rainOn, off, rainOff, rainBack }));

  // ---- 4. 닫기: 바깥 누르기, Esc ----
  await page.mouse.click(5, 5);
  await wait(150);
  const closedByOutside = !(await menuOpen());
  await page.click("#settings-btn");
  await page.keyboard.press("Escape");
  await wait(150);
  check("설정: 바깥을 누르거나 Esc를 누르면 닫힘", closedByOutside && !(await menuOpen()));

  // ---- 5. 단축키 창: 닫으면 메뉴로 돌아감 ----
  await page.click("#settings-btn");
  await page.click("#set-keys-open");
  await wait(150);
  const keysShown = await ev(() => !document.getElementById("keys").hidden);
  await page.click("#keys-close");
  await wait(150);
  check("설정: 단축키 창을 닫으면 설정 메뉴로 돌아옴", keysShown && (await menuOpen()));
  await page.keyboard.press("Escape");

  // ---- 6. 계정은 내 정보에 ----
  await page.click("#profile-btn");
  await wait(300);
  const acc = await ev(() => {
    const row = document.getElementById("pf-account"), btn = document.getElementById("login-btn");
    return { inProfile: !!row.closest("#profile"), shown: !row.hidden, btn: !btn.hidden && row.contains(btn), name: document.getElementById("pf-account-name").textContent };
  });
  check("내 정보: 구글 계정과 로그아웃이 내 정보에 있음", acc.inProfile && acc.shown && acc.btn, JSON.stringify(acc));
  await page.screenshot({ path: path.join(OUT, "settings-profile.png") });
  await page.click("#pf-close");

  // ---- 7. 휴대폰 화면: 출석 창이 화면 안에 들어가고, 가운데만 스크롤되고, 닫을 수 있음 ----
  await page.setViewportSize({ width: 412, height: 640 });
  await ev(() => Attendance.open());
  await wait(400);
  const att = await ev(() => {
    const vh = innerHeight, card = document.querySelector(".att-card").getBoundingClientRect(), body = document.querySelector(".att-body");
    const inView = (id) => { const r = document.getElementById(id).getBoundingClientRect(); return r.top >= 0 && r.bottom <= vh; };
    return { fits: card.top >= 0 && card.bottom <= vh, scrolls: body.scrollHeight > body.clientHeight, close: inView("att-close"), x: inView("att-x") };
  });
  await page.click("#att-x");
  await wait(150);
  check("출석: 휴대폰에서도 창이 화면 안에 들어가고 가운데만 스크롤되며 닫을 수 있음",
    att.fits && att.scrolls && att.close && att.x && (await ev(() => document.getElementById("attend").hidden)), JSON.stringify(att));

  // ---- 8. 휴대폰 화면: 상점 탭이 닫기 버튼에 가리거나 옆으로 숨지 않음 ----
  await page.setViewportSize({ width: 360, height: 640 });
  await ev(() => { window.isXmasSeason = () => true; }); // 탭이 가장 많은 때 (크리스마스 탭까지)
  await ev(() => openShop());
  await wait(300);
  const tabs = await ev(() => {
    const close = document.getElementById("shop-close").getBoundingClientRect(), card = document.querySelector(".shop-card").getBoundingClientRect();
    return [...document.querySelectorAll("#shop .tab")].filter((t) => !t.hidden).map((t) => {
      const r = t.getBoundingClientRect();
      const hitsClose = r.right > close.left && r.left < close.right && r.bottom > close.top && r.top < close.bottom;
      return { name: t.textContent, ok: r.left >= card.left && r.right <= card.right && !hitsClose };
    });
  });
  // 탭마다 카드 높이가 모두 같음 (이름 길이, 하는 일·색 고르기 줄, 가진 것·안 가진 것과 상관없이)
  const even = await ev(() => ["furniture", "prop", "room", "look", "pet"].map((cat) => {
    document.querySelector(`#shop .tab[data-cat="${cat}"]`).click();
    const cards = [...document.querySelectorAll("#shop-list .card")];
    const hs = cards.map((c) => c.getBoundingClientRect().height);
    const cut = cards.map((c) => c.querySelector(".card-name")).filter((n) => n.scrollHeight > n.clientHeight + 1).length;
    return { cat, spread: Math.round(Math.max(...hs) - Math.min(...hs)), cut };
  }));
  check("상점: 휴대폰에서 탭마다 카드 높이가 같고 이름이 잘리지 않음", even.every((e) => e.spread <= 1 && e.cut === 0), JSON.stringify(even));
  await ev(() => closeShop());
  check("상점: 휴대폰에서도 모든 탭이 보임 (좁으면 다음 줄로)", tabs.length === 6 && tabs.every((t) => t.ok), tabs.filter((t) => !t.ok).map((t) => t.name).join(", "));

  check("설정: 화면 오류 없음", errors.length === 0, errors.slice(0, 3).join(" | "));
  await page.context().close();
}

module.exports = { checkSettings };
