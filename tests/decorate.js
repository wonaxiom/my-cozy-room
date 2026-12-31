// =============================================================
// tests/decorate.js — 상점·꾸미기 점검 (tests/check.js가 불러서 돌림)
// 사서 바로 놓기, 꾸미기 칸의 보관함(누르기·끌어 놓기), 되돌리기가 그대로인지 확인합니다.
// =============================================================

const path = require("path");

async function checkDecorate({ browser, base, openDevice, saveData, check, OUT }) {
  const errors = [];
  const local = Object.assign(saveData(5000, 1000, 1000), { inventory: { chair: 2, plant: 1 } });
  const page = await openDevice(browser, base, { name: "꾸미기", local, srv: { save: null, session: null }, pages: [], errors });
  await page.addStyleTag({ content: "#news { display: none !important; }" }); // 업데이트 알림이 화면을 가리지 않게

  // ---- 도우미 ----
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const wait = (ms) => page.waitForTimeout(ms);
  const click = async (sel) => {
    // 아래 메뉴 안의 버튼이면 메뉴부터 엶
    if (await ev((s) => { const el = document.querySelector(s); const list = el && el.closest("#menu-list"); return !!(list && list.hidden); }, sel)) await page.locator("#menu-btn").click();
    await page.locator(sel).first().click();
    await wait(200);
  };
  const state = () => ev(() => ({
    coins: save.coins,
    inv: Object.assign({}, save.inventory),
    layout: JSON.stringify(layoutData()),
    count: items.length,
    editing,
    sel: selected ? selected.id : null,
    undo: !document.getElementById("edit-undo").disabled,
  }));
  const pickInRoom = (id) => ev((id) => { const it = items.filter((i) => i.id === id).pop(); select(it || null); return !!it; }, id);
  const sameInv = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  // 보관함 칸의 가구를 방의 한 점(캔버스 비율 fx, fy)으로 끌어 놓기. back이면 마지막에 보관함 위로 돌아와서 놓음
  async function dragFromBag(i, fx, fy, back = false) {
    const from = await page.locator("#inventory .bag-item").nth(i).boundingBox();
    const room = await page.locator("#game").boundingBox();
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(room.x + room.width * fx, room.y + room.height * fy, { steps: 10 });
    if (back) await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2, { steps: 10 });
    await page.mouse.up();
    await wait(200);
  }

  // ---- 1. 사서 바로 놓기 ----
  const s0 = await state();
  await click("#shop-btn");
  // 카드 모양: 구매 버튼 대신 카드 전체를 누름, 이름 아래에 캐릭터가 하는 일
  const cards = await ev(() => {
    const list = [...document.querySelectorAll("#shop-list .card")];
    const buy = document.querySelector("#shop-list button[data-price]");
    const tags = Object.fromEntries([...document.querySelectorAll("#shop-list .card-tags")].map((t) => [t.closest(".card").querySelector(".card-name").textContent, t.textContent]));
    return { hidden: buy.getBoundingClientRect().width <= 1, tap: list.filter((c) => c.classList.contains("tap")).length, all: list.length, bed: tags["침대"], chair: tags["의자"] };
  });
  check("상점: 구매 버튼 대신 카드를 누르고, 이름 아래에 하는 일(잠자기·앉기)이 보임",
    cards.hidden && cards.tap === cards.all && cards.bed === "잠자기" && cards.chair === "앉기", JSON.stringify(cards));
  await page.locator("#shop-list .card:has(button[data-price]) canvas").first().click();
  const buttons = await ev(() => [...document.querySelectorAll(".confirm-actions button")].filter((b) => !b.hidden).map((b) => b.textContent));
  check("상점: 구매 확인 창에 [사서 보관] [사서 놓기]", buttons.join(",") === "취소,사서 보관,사서 놓기", buttons.join(","));
  const price = await ev(() => Number(document.querySelector("#shop-list button[data-price]").dataset.price));
  await click("#confirm-yes");
  const s1 = await state();
  check("상점: [사서 놓기]는 상점을 닫고 꾸미기를 켜서 방에 놓고 골라 둠",
    s1.coins === s0.coins - price && s1.editing && s1.count === s0.count + 1 && !!s1.sel && sameInv(s1.inv, s0.inv) && await ev(() => document.getElementById("shop").hidden),
    `코인 ${s0.coins} → ${s1.coins}, 가구 ${s0.count} → ${s1.count}, 고름 ${s1.sel}`);
  await page.screenshot({ path: path.join(OUT, "decorate-placed.png") });
  const bought = s1.sel;

  // ---- 2. 되돌리기: 놓은 가구는 보관함으로 (코인은 그대로) ----
  await click("#edit-undo");
  const s2 = await state();
  check("되돌리기: 방금 놓은 가구가 보관함으로 돌아감 (코인은 그대로)",
    s2.count === s0.count && s2.inv[bought] === (s0.inv[bought] || 0) + 1 && s2.coins === s1.coins && !s2.undo,
    `가구 ${s2.count}, 보관함 ${bought} ${s2.inv[bought]}`);

  // ---- 3. [사서 보관]은 보관함에만 ----
  await click("#edit-done");
  await click("#shop-btn");
  await page.locator("#shop-list .card:has(button[data-price]) .card-name").first().click();
  await click("#confirm-alt");
  const s3 = await state();
  check("상점: [사서 보관]은 보관함에 넣고 꾸미기는 켜지 않음", !s3.editing && s3.inv[bought] === s2.inv[bought] + 1 && s3.count === s2.count, `보관함 ${bought} ${s3.inv[bought]}`);
  // 코인이 모자란 카드를 누르면 얼마나 모자란지 알려 줌 (구매 창은 안 뜸)
  const coins = await ev(() => save.coins);
  await ev(() => { save.coins = 10; updateCoins(); renderShop(); });
  await page.locator("#shop-list .card.poor canvas").first().click();
  await page.waitForTimeout(200);
  const poor = await ev(() => ({ toast: document.getElementById("toast").textContent, confirm: !document.getElementById("confirm").hidden }));
  await ev((c) => { save.coins = c; updateCoins(); renderShop(); }, coins);
  check("상점: 코인이 모자란 카드를 누르면 모자란 만큼 알려 줌", /코인이 [\d,]+개 부족해요/.test(poor.toast) && !poor.confirm, JSON.stringify(poor));
  await click("#shop-close");

  // ---- 4. 보관함 칸: 누르면 빈자리에 ----
  await click("#edit-btn");
  const bagShown = await ev(() => { const t = document.getElementById("inventory"); return t.closest("#edit-bar") && !t.closest("[hidden]") && t.querySelectorAll(".bag-item").length; });
  check("꾸미기: 보관함 목록이 꾸미기 칸 안에 바로 보임", bagShown > 0, `${bagShown}칸`);
  const firstId = await ev(() => Object.keys(save.inventory).filter((id) => save.inventory[id] > 0 && FURNITURE[id])[0]);
  const s4a = await state();
  await page.locator("#inventory .bag-item").first().click();
  await wait(200);
  const s4 = await state();
  check("보관함: 누르면 빈자리에 놓고 골라 둠", s4.count === s4a.count + 1 && s4.sel === firstId && (s4.inv[firstId] || 0) === s4a.inv[firstId] - 1, `${firstId} 보관함 ${s4a.inv[firstId]} → ${s4.inv[firstId] || 0}`);

  // ---- 5. 보관함에서 방으로 끌어 놓기 ----
  const plantIdx = await ev(() => Object.keys(save.inventory).filter((id) => save.inventory[id] > 0 && FURNITURE[id]).indexOf("plant"));
  await dragFromBag(plantIdx, 0.3, 0.62);
  const s5 = await state();
  const plantAt = await ev(() => { const p = items.find((i) => i.id === "plant"); return p && { x: p.x, y: p.y }; });
  check("보관함: 방으로 끌면 그 자리에 놓임", s5.count === s4.count + 1 && !s5.inv.plant && s5.sel === "plant" && !!plantAt && plantAt.x < 30, JSON.stringify(plantAt));
  await page.screenshot({ path: path.join(OUT, "decorate-bag.png") });

  // ---- 6. 끌다가 보관함 위에서 놓으면 취소 ----
  await dragFromBag(0, 0.5, 0.5, true);
  const s6 = await state();
  check("보관함: 끌다가 보관함 칸으로 돌아와 놓으면 그대로", s6.layout === s5.layout && sameInv(s6.inv, s5.inv) && s6.sel === "plant", `가구 ${s6.count}, 고름 ${s6.sel}`);

  // ---- 7. 돌리기 → Ctrl+Z ----
  await pickInRoom("plant");
  const before7 = await state();
  await click("#sel-rotate");
  const rotated = (await state()).layout !== before7.layout;
  await page.keyboard.press("Control+z");
  await wait(200);
  const s7 = await state();
  check("되돌리기: Ctrl+Z로 방향 돌리기를 되돌림", rotated && s7.layout === before7.layout, rotated ? "" : "돌아가지 않음");

  // ---- 8. 보관함에 넣기 → 되돌리기 (그사이 받은 선물은 그대로) ----
  await pickInRoom("plant");
  const before8 = await state();
  await click("#sel-store");
  await ev(() => { save.inventory.lamp = (save.inventory.lamp || 0) + 1; renderBag(); }); // 친구 선물이 도착한 셈
  await click("#edit-undo");
  const s8 = await state();
  check("되돌리기: 보관함에 넣은 가구가 방으로 돌아오고, 그사이 받은 선물은 남음",
    s8.layout === before8.layout && !s8.inv.plant && s8.inv.lamp === (before8.inv.lamp || 0) + 1, `화분 ${s8.inv.plant || 0}, 스탠드 ${s8.inv.lamp}`);

  // ---- 동그란 버튼: 고른 가구 옆에 뜨고, 빈 곳·Esc로 닫힘 ----
  const fab = () => ev(() => {
    const f = document.getElementById("sel-float");
    if (f.hidden || !selected) return { shown: !f.hidden };
    // 고른 가구의 화면 영역(게임 좌표)을 방 칸 좌표로 바꿔 버튼과의 거리를 잼
    const r = document.getElementById("game").getBoundingClientRect(), st = f.parentElement.getBoundingClientRect();
    const k = r.width / (W * RES), s = typeof viewSrc === "function" ? viewSrc() : { sx: 0, sy: 0 };
    const b = screenBounds(selected);
    const box = { x1: r.left - st.left + (b.x * RES - s.sx) * k, x2: r.left - st.left + ((b.x + b.w) * RES - s.sx) * k, y: r.top - st.top + ((b.y + b.h / 2) * RES - s.sy) * k };
    const btns = [...f.querySelectorAll(".sel-fab")].map((e) => e.getBoundingClientRect()).map((q) => ({ x: q.left - st.left + q.width / 2, y: q.top - st.top + q.height / 2 }));
    const near = btns.every((q) => Math.min(Math.abs(q.x - box.x1), Math.abs(q.x - box.x2)) < 60 && Math.abs(q.y - box.y) < 60);
    return { shown: true, near, count: btns.length };
  });
  await pickInRoom("plant");
  await wait(150);
  const f1 = await fab();
  check("동그란 버튼: 가구를 고르면 그 옆에 2개가 뜸", f1.shown && f1.near && f1.count === 2, JSON.stringify(f1));
  await page.screenshot({ path: path.join(OUT, "decorate-fab.png") });
  const room = await page.locator("#game").boundingBox();
  await page.mouse.click(room.x + 6, room.y + room.height - 6); // 방 왼쪽 아래 구석 (가구 없는 곳)
  await wait(150);
  check("동그란 버튼: 빈 곳을 누르면 닫힘", !(await fab()).shown && !(await state()).sel);
  await pickInRoom("plant");
  await page.keyboard.press("Escape");
  await wait(150);
  const afterEsc = await state();
  check("동그란 버튼: Esc는 먼저 고른 가구만 놓아 주고 꾸미기는 그대로", !(await fab()).shown && !afterEsc.sel && afterEsc.editing);

  // ---- 9. 끝까지 되돌리기, 다시 켜면 기록 비움 ----
  for (let i = 0; i < 40 && (await state()).undo; i++) await click("#edit-undo");
  const s9 = await state();
  check("되돌리기: 끝까지 되돌리면 꾸미기를 시작할 때 배치로, 버튼은 꺼짐", s9.layout === s4a.layout && !s9.undo, `가구 ${s9.count}`);
  await click("#edit-done");
  await click("#edit-btn");
  check("되돌리기: 꾸미기를 다시 켜면 기록이 비어 있음", !(await state()).undo);
  await click("#edit-done");

  check("상점·꾸미기: 화면 오류 없음", errors.length === 0, errors.slice(0, 3).join(" | "));
  await page.context().close();
}

module.exports = { checkDecorate };
