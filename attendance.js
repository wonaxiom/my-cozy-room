// =============================================================
// attendance.js — 출석 달력
// 그날(한국 날짜) 처음 들어오면 도장을 찍고, 한 달에 모은 도장 수로 보상을 줍니다.
// 방 위쪽 알림 벨 옆의 '출석' 버튼으로 엽니다.
// 날짜와 도장은 서버(Supabase)가 정합니다. (기기 시계를 바꿔도 미리 찍을 수 없음)
// 서버 함수: attendance_stamp(오늘 도장), attendance_buy(결석 도장 사기), attendance_state(보기만)
// 보상 숫자와 결석 도장 값은 서버 함수에도 있어서, 바꿀 때는 둘 다 고칩니다.
// =============================================================

const ATT_TARGET = 20;      // 이달의 가구를 받는 도장 수 (산 도장 포함)
const ATT_PERFECT = 23;     // 개근: 직접 찍은 도장 수 (산 도장은 세지 않음)
const ATT_DAILY = 10;       // 매일 도장 코인 (직접 찍은 날만)
const ATT_BUY_MAX = 5;      // 한 달에 살 수 있는 결석 도장 수
const ATT_BUY_BASE = 500;   // 결석 도장 첫 값
const ATT_BUY_STEP = 100;   // 살 때마다 오르는 값

// 보상 줄. real: 직접 찍은 도장만 셈
const ATT_REWARDS = [
  { kind: "d5", need: 5, text: "30코인" },
  { kind: "d10", need: 10, text: "50코인" },
  { kind: "d15", need: 15, text: "80코인" },
  { kind: "d20", need: 20, text: "이달의 가구" },
  { kind: "perfect", need: ATT_PERFECT, real: true, text: "개근: 이달의 가구 다른 색 + 금색 도장" },
];

// 이달의 가구 ("YYYY-MM": { item: 20개 보상 가구 id, perfect: 개근 보상(다른 색) 가구 id })
// null이면 아직 공개 전("?"로 보임). 공개 전에 받은 보상은 공개되는 날 보관함에 들어옵니다.
// 보상 숫자와 개근 기준은 서버 함수 attendance_claim_of에도 있어서 바꿀 때는 둘 다 고칩니다.
const ATT_MONTHLY = {
  "2026-12": { item: "snowLamp", perfect: "snowLampGold" }, // 눈 결정 무드등 (개근은 금색)
};
const ATT_SOON = "이달의 가구는 첫째 주 중에 공개돼요. 미리 도장을 모아 두세요!";

// 출석 상점: 도장 포인트로 사는 특별 상품 (값은 서버 함수 attendance_shop_buy의 목록과 같게)
// kind "room": rooms.js의 방 id (그 방에 points도 같은 값)
const ATT_SHOP = [
  { id: "cabin", kind: "room", points: 80, desc: "통나무 벽과 나무 창틀로 된 원룸 모양 방" },
];

const Attendance = (() => {
  const $ = (id) => document.getElementById(id);
  const box = $("attend");
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
  const PAW = '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="15.6" rx="5.3" ry="4.4"/>'
    + '<ellipse cx="5.4" cy="9.8" rx="2.1" ry="2.6"/><ellipse cx="9.5" cy="5.9" rx="2.1" ry="2.7"/>'
    + '<ellipse cx="14.5" cy="5.9" rx="2.1" ry="2.7"/><ellipse cx="18.6" cy="9.8" rx="2.1" ry="2.6"/></svg>';

  let state = null;      // 서버에서 받은 지금 상태
  let lastDay = null;    // 마지막으로 도장을 확인한 날 (날이 바뀌면 다시 찍음)
  let busy = false;
  let popDay = 0;        // 방금 찍은 날 (달력에서 "쿵" 효과)

  const db = () => (typeof Cloud !== "undefined" && Cloud.client ? Cloud.client() : null);
  const kstDay = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const away = () => typeof visiting !== "undefined" && !!visiting;

  // ---- 상태 계산 ----
  function info(s = state) {
    const today = (s && s.today) || kstDay();
    const [y, m, d] = today.split("-").map(Number);
    const days = (s && s.days) || [];
    const claims = (s && s.claims) || [];
    const stamped = new Map(days.map((x) => [x.d, x.b]));
    const bought = days.filter((x) => x.b).length;
    return {
      y, m, d, ym: today.slice(0, 7),
      last: new Date(y, m, 0).getDate(), // 이번 달 마지막 날
      stamped, claims,
      total: days.length,
      real: days.length - bought,
      bought,
      points: (s && s.points) || 0,
      gold: claims.includes("perfect"),
    };
  }

  const priceOf = (bought) => ATT_BUY_BASE + ATT_BUY_STEP * bought;

  // 이달의 가구까지 남은 이야기 (받았으면 빈 글자)
  function hint(i) {
    if (i.claims.includes("d20")) return "";
    const need = ATT_TARGET - i.total;
    const left = i.last - i.d + (i.stamped.has(i.d) ? 0 : 1); // 앞으로 직접 찍을 수 있는 날 (오늘 포함)
    if (left >= need) {
      return i.last - i.d < 5
        ? `이달의 가구까지 도장 ${need}개 남았어요. 남은 날 꼬박 오면 받을 수 있어요.`
        : `이달의 가구까지 도장 ${need}개 남았어요.`;
    }
    const short = need - left;
    const missed = i.d - 1 - [...i.stamped.keys()].filter((d) => d < i.d).length; // 지난 빈칸
    const canBuy = Math.min(ATT_BUY_MAX - i.bought, missed);
    return short <= canBuy
      ? `남은 날을 다 와도 ${short}개가 모자라요. 지난 빈칸을 눌러 결석 도장을 사면 받을 수 있어요.`
      : "이번 달은 이달의 가구를 받기 어려워요. 다음 달에 다시 모아 봐요.";
  }

  // ---- 서버 결과 반영 (코인, 가구, 알림) ----
  function rewardText(kind) {
    const i = info();
    if (kind === "d20") {
      return ATT_MONTHLY[i.ym]
        ? `출석 도장 ${ATT_TARGET}개! 이달의 가구를 받았어요.`
        : `출석 도장 ${ATT_TARGET}개! 이달의 가구는 공개되면 보관함에 들어와요.`;
    }
    if (kind === "perfect") return `개근 달성! 이번 달 도장이 금색이 됐어요.`;
    const r = ATT_REWARDS.find((x) => x.kind === kind);
    return `출석 도장 ${r.need}개! ${r.text}을 받았어요.`;
  }

  // 서버가 돌려준 새 보상 [{kind, amount}] → 코인 더하기와 알림. 돌려줌: 받은 코인
  function applyRewards(list) {
    let coins = 0;
    for (const r of list || []) {
      coins += r.amount || 0;
      notify(rewardText(r.kind), { toast: false });
    }
    return coins;
  }

  // 가구 보상: 서버 기록(items)에 있고, 가구가 공개됐고, 아직 안 넣은 것만 보관함에
  function grantItems() {
    if (!state || away()) return false;
    save.attendance = save.attendance || {};
    const got = (save.attendance.got = save.attendance.got || []);
    let changed = false;
    for (const key of state.items || []) {
      if (got.includes(key)) continue;
      const [ym, kind] = key.split(":");
      const cfg = ATT_MONTHLY[ym];
      const id = cfg && (kind === "d20" ? cfg.item : cfg.perfect);
      if (!id || !FURNITURE[id]) continue;
      addToBag(id);
      got.push(key);
      changed = true;
      notify(`${withObject(furnName(id))} 보관함에 넣었어요. (${Number(ym.slice(5))}월 출석 보상)`, { toast: false });
    }
    return changed;
  }

  // ---- 오늘 도장 찍기 (로그인 직후, 날이 바뀔 때, 친구 방에서 돌아올 때) ----
  async function check() {
    const client = db();
    if (!client || busy || away()) return;
    busy = true;
    const { data, error } = await client.rpc("attendance_stamp");
    busy = false;
    if (error || !data || away()) return;
    state = data;
    lastDay = data.today;
    grantOwned();
    const i = info();
    const gained = (data.daily || 0) + applyRewards(data.rewards);
    const gave = grantItems();
    if (gained) {
      save.coins += gained;
      updateCoins(gained);
    }
    if (gained || gave) Save.save(save);
    renderRow();

    if (!data.stamped) { if (!box.hidden) render(); return; }
    popDay = i.d;
    if ((data.rewards || []).length) {
      open(); // 보상 있는 날은 달력 창으로
    } else {
      const near = i.last - i.d < 5 ? hint(i) : "";
      toast(`출석 도장을 찍었어요. +${ATT_DAILY}코인 (이번 달 ${i.total}개)` + (near ? ` ${near}` : ""));
      if (!box.hidden) render();
    }
  }

  // 달력 창이 열려 있으면 창 안에, 아니면 방 아래 알림으로
  function say(text) {
    if (box.hidden) return toast(text);
    $("att-msg").textContent = text;
  }

  // ---- 결석 도장 사기 ----
  function askBuy(day) {
    const i = info();
    if (away()) return say("내 방으로 돌아가면 살 수 있어요.");
    if (i.bought >= ATT_BUY_MAX) return say(`결석 도장은 한 달에 ${ATT_BUY_MAX}번까지 살 수 있어요.`);
    const price = priceOf(i.bought);
    if (save.coins < price) return say(`코인이 모자라요. (${price.toLocaleString()}코인 필요)`);
    // 달력 창 안에서 한 번 더 묻기 (방 화면의 구매 확인 창은 세로 창으로 옮겨져 있을 수 있음)
    $("att-msg").textContent = "";
    $("att-buy-text").textContent =
      `${i.m}월 ${day}일 출석 도장을 ${price.toLocaleString()}코인에 살까요? (사고 나면 ${(save.coins - price).toLocaleString()}코인)`;
    ask(() => buy(day));
  }

  // 창 안의 "살까요?" 줄 (결석 도장, 출석 상점 공통)
  let pending = null;
  function ask(run) {
    pending = run;
    $("att-buy").hidden = false;
    $("att-buy").scrollIntoView({ block: "nearest" });
    $("att-buy-yes").focus();
  }
  function closeBuy() { $("att-buy").hidden = true; pending = null; }
  $("att-buy-no").addEventListener("click", closeBuy);
  $("att-buy-yes").addEventListener("click", () => { const run = pending; closeBuy(); if (run) run(); });

  async function buy(day) {
    const client = db();
    if (!client || busy || away()) return;
    const i = info();
    const pDay = `${i.ym}-${String(day).padStart(2, "0")}`;
    busy = true;
    const { data, error } = await client.rpc("attendance_buy", { p_day: pDay });
    busy = false;
    if (error || !data) {
      const msg = String((error && error.message) || "");
      say(msg.includes("limit") ? `결석 도장은 한 달에 ${ATT_BUY_MAX}번까지 살 수 있어요.`
        : msg.includes("already") ? "이미 도장이 있는 날이에요."
        : msg.includes("bad day") ? "이번 달의 지난 날만 살 수 있어요."
        : "도장을 사지 못했어요. 잠시 뒤에 다시 해 주세요.");
      refresh();
      return;
    }
    state = data;
    const gained = applyRewards(data.rewards);
    grantItems();
    save.coins = Math.max(0, save.coins - (data.cost || 0) + gained);
    Save.save(save);
    updateCoins(gained || undefined);
    popDay = day;
    say(`${i.m}월 ${day}일 출석 도장을 샀어요.`);
    render();
    renderRow();
  }

  // ---- 출석 상점 ----
  // 서버에 산 기록(owned)이 있는데 게임에 없으면 넣음 (다른 기기에서 샀거나 저장이 덮였을 때)
  function grantOwned() {
    if (!state || away()) return;
    let changed = false;
    for (const id of state.owned || []) {
      const it = ATT_SHOP.find((x) => x.id === id);
      if (it && it.kind === "room" && !save.ownedRooms.includes(id)) { save.ownedRooms.push(id); changed = true; }
    }
    if (!changed) return;
    Save.save(save);
    if (typeof updateLock === "function") updateLock();
  }

  const itemName = (it) => (it.kind === "room" ? (roomById(it.id) || {}).name : it.id);

  function askShop(it) {
    const i = info();
    if (away()) return say("내 방으로 돌아가면 살 수 있어요.");
    if (i.points < it.points) return say(`도장 포인트가 ${it.points - i.points}점 모자라요.`);
    $("att-msg").textContent = "";
    $("att-buy-text").textContent =
      `${withObject(itemName(it))} 도장 포인트 ${it.points}점에 살까요? (사고 나면 ${i.points - it.points}점)`;
    ask(() => buyShop(it));
  }

  async function buyShop(it) {
    const client = db();
    if (!client || busy || away()) return;
    busy = true;
    const { data, error } = await client.rpc("attendance_shop_buy", { p_item: it.id });
    busy = false;
    if (error || !data) {
      const msg = String((error && error.message) || "");
      say(msg.includes("points") ? "도장 포인트가 모자라요."
        : msg.includes("already") ? "이미 가지고 있어요."
        : "사지 못했어요. 잠시 뒤에 다시 해 주세요.");
      refresh();
      return;
    }
    state = data;
    grantOwned();
    renderRow();
    if (it.kind === "room") {
      close();
      setRoom(it.id);
      notify(`${itemName(it)}이 열렸어요. 상점에서 가구를 사서 꾸며 보세요.`);
    } else {
      say(`${withObject(itemName(it))} 샀어요.`);
      render();
    }
  }

  function renderShop() {
    const i = info();
    const signed = !!db();
    const list = $("att-shop-list");
    list.innerHTML = "";
    for (const it of ATT_SHOP) {
      const r = it.kind === "room" ? roomById(it.id) : null;
      const owned = ((state && state.owned) || []).includes(it.id) || (r && save.ownedRooms.includes(it.id));
      const card = el("div", "att-shop-card");
      const pic = el("div", "att-shop-pic");
      if (r) pic.append(makeRoomPreview(r));
      const body = el("div", "att-shop-body");
      body.append(el("strong", "", itemName(it)), el("span", "att-shop-desc", it.desc), el("span", "att-shop-price", `${it.points}점`));
      let btn;
      if (owned) {
        btn = el("button", "", "가 보기");
        btn.addEventListener("click", () => { close(); setRoom(it.id); });
      } else {
        btn = el("button", "primary", "열기");
        btn.disabled = !signed || away() || i.points < it.points;
        if (!signed) btn.textContent = "로그인 필요";
        else if (i.points < it.points) btn.textContent = `${it.points - i.points}점 더`;
        btn.addEventListener("click", () => askShop(it));
      }
      btn.type = "button";
      body.append(btn);
      card.append(pic, body);
      list.append(card);
    }
  }

  // 탭 (달력 / 출석 상점)
  let tab = "cal";
  function showTab(name) {
    tab = name;
    closeBuy();
    $("att-msg").textContent = "";
    $("att-cal").hidden = name !== "cal";
    $("att-shop").hidden = name !== "shop";
    $("att-tab-cal").classList.toggle("active", name === "cal");
    $("att-tab-shop").classList.toggle("active", name === "shop");
    render();
  }
  $("att-tab-cal").addEventListener("click", () => showTab("cal"));
  $("att-tab-shop").addEventListener("click", () => showTab("shop"));

  // 보기만 (친구 방 구경 중이거나 창을 열 때 최신으로)
  async function refresh() {
    const client = db();
    if (!client) return;
    const { data, error } = await client.rpc("attendance_state");
    if (error || !data) return;
    state = data;
    grantOwned();
    if (!box.hidden) render();
    renderRow();
  }

  // ---- 달력 창 ----
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function render() {
    const i = info();
    const signed = !!db();
    $("att-title").textContent = `${i.m}월 출석`;

    // 달력 칸
    const grid = $("att-grid");
    grid.innerHTML = "";
    WEEK.forEach((w, k) => grid.append(el("span", "att-week" + (k === 0 ? " sun" : ""), w)));
    const first = new Date(i.y, i.m - 1, 1).getDay();
    for (let k = 0; k < first; k++) grid.append(el("span", "att-blank"));
    const nextPrice = i.bought < ATT_BUY_MAX ? priceOf(i.bought) : 0;
    for (let d = 1; d <= i.last; d++) {
      const has = i.stamped.has(d);
      const isBought = has && i.stamped.get(d);
      const missed = signed && !has && d < i.d;
      const cell = el(missed ? "button" : "span", "att-day");
      if (missed) cell.type = "button";
      if (d === i.d) cell.classList.add("today");
      if (d > i.d) cell.classList.add("future");
      if (has) cell.classList.add(...(isBought ? ["bought"] : i.gold ? ["stamp", "gold"] : ["stamp"]));
      if (missed) {
        cell.classList.add("missed");
        cell.title = nextPrice ? `결석 도장 사기 (${nextPrice.toLocaleString()}코인)` : `이번 달은 ${ATT_BUY_MAX}번 모두 샀어요`;
        cell.addEventListener("click", () => askBuy(d));
      }
      cell.append(el("span", "att-num", String(d)));
      if (has) {
        const paw = el("span", "att-paw" + (d === popDay ? " pop" : ""));
        paw.innerHTML = PAW;
        cell.append(paw);
      }
      grid.append(cell);
    }
    popDay = 0;

    // 안내
    const note = $("att-hint");
    if (!signed) note.textContent = "로그인하면 출석 도장을 모을 수 있어요.";
    else {
      const parts = [hint(i)];
      const missed = i.d - 1 - [...i.stamped.keys()].filter((d) => d < i.d).length;
      if (i.bought < ATT_BUY_MAX && missed > 0) parts.push(`지난 빈칸을 누르면 결석 도장을 살 수 있어요. (다음 값 ${nextPrice.toLocaleString()}코인, 이번 달 ${ATT_BUY_MAX - i.bought}번 남음)`);
      note.textContent = parts.filter(Boolean).join(" ");
    }

    // 보상 줄
    const list = $("att-rewards");
    list.innerHTML = "";
    for (const r of ATT_REWARDS) {
      const done = i.claims.includes(r.kind);
      const li = el("li", done ? "done" : "");
      const have = r.real ? i.real : i.total;
      li.append(
        el("span", "att-need", r.real ? `직접 ${r.need}일` : `${r.need}개`),
        el("span", "att-prize", r.text),
        el("span", "att-mark", done ? "받음" : signed ? `${Math.min(have, r.need)}/${r.need}` : ""),
      );
      list.append(li);
    }

    // 이달의 가구
    const cfg = ATT_MONTHLY[i.ym];
    const pic = $("att-item-pic");
    pic.innerHTML = "";
    if (cfg && FURNITURE[cfg.item]) {
      // 그림 파일을 2배로 (기본 색 + 개근 색)
      for (const id of [cfg.item, cfg.perfect]) {
        const f = FURNITURE[id];
        if (!f || !f.image) continue;
        const img = el("img");
        img.src = f.image;
        img.alt = furnName(id);
        img.title = furnName(id);
        img.addEventListener("load", () => { img.style.width = img.naturalWidth * 2 + "px"; }, { once: true });
        pic.append(img);
      }
      $("att-item-name").textContent = furnName(cfg.item);
      $("att-item-text").textContent = `도장 ${ATT_TARGET}개를 모으면 받아요. 직접 ${ATT_PERFECT}일을 오면 다른 색도 받아요.`;
    } else {
      pic.textContent = "?";
      $("att-item-name").textContent = "이달의 가구";
      $("att-item-text").textContent = ATT_SOON;
    }

    // 도장 포인트, 출석 상점
    $("att-points").textContent = signed ? `${i.points}점` : "-";
    if (tab === "shop") renderShop();
  }

  function open(which = "cal") {
    showTab(which);
    box.hidden = false;
    if (db() && !state) refresh();
  }

  function close() {
    closeBuy();
    box.hidden = true;
  }

  // 방 위쪽(알림 벨 옆)의 출석 버튼: 로그인해서 출석 정보를 받은 뒤에 보임
  const pill = $("att-pill");
  function renderRow() {
    pill.hidden = !db() || !state;
    if (pill.hidden) return;
    const i = info();
    pill.title = `${i.m}월 도장 ${i.total}개 · 도장 포인트 ${i.points}점`;
  }

  $("att-close").addEventListener("click", close);
  $("att-x").addEventListener("click", close);
  pill.addEventListener("click", (e) => { e.stopPropagation(); box.hidden ? open() : close(); });
  box.addEventListener("click", (e) => { if (e.target === box) close(); });

  // 켜 둔 채 날이 바뀌면 다시 찍기 (서버가 날짜를 정하고, 여기서는 바뀔 때쯤 물어보기만 함)
  // 아직 출석 정보를 못 받았으면(연결이 잠깐 끊겼을 때 등) 1분마다 다시 시도
  setInterval(() => {
    if (lastDay ? kstDay() !== lastDay : db() && !state) check();
  }, 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && lastDay && kstDay() !== lastDay) check();
  });

  // 이 파일이 늦게 받아져서 로그인이 먼저 끝났으면 (로그인 쪽에서 도장을 못 부름) 여기서 바로 찍기
  if (db()) check();

  return { check, open, openShop: () => open("shop"), close, refresh, state: () => state };
})();
