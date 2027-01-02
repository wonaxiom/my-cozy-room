// =============================================================
// game-shop.js — 상점과 확인 창 (구매, 선물)
// (game.js에서 나눈 파일. 불러오는 순서는 game.js 맨 위 설명 참고)
// =============================================================

// ---- 상점 --------------------------------------------------------
const shopEl = byId("shop");
const shopList = byId("shop-list");
const shopBtn = byId("shop-btn");
let shopCategory = "furniture";
const shopSub = { furniture: "all", prop: "all", room: "room", look: "top" };
const shopColor = {}; // 상점 카드에서 고른 색 (가구 id → 색상 변형 id) // 탭마다 고른 세부 분류 (스타일·종류)

// 받침 있는 글자면 "을", 없으면 "를"
function withObject(word) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return word + "을(를)";
  return word + ((c - 0xac00) % 28 ? "을" : "를");
}

// 가구 이름 (색상 변형이면 색 이름을 앞에: "네이비 3인 소파")
function furnName(id) {
  const f = FURNITURE[id];
  return f.colorName ? `${f.colorName} ${f.name}` : f.name;
}

// 가지고 있는 개수 (보관함 + 모든 방에 놓인 것)
function ownedCount(id) {
  let n = save.inventory[id] || 0;
  for (const r of roomList(save.ownedRooms)) {
    const list = r.id === room.id ? items : (save.layouts[r.id] || r.layout);
    n += list.filter((p) => p.id === id).length;
  }
  return n;
}

function openShop() {
  if (editing) setEditing(false);
  if (typeof Friends !== "undefined") Friends.close();
  if (typeof Focus !== "undefined") Focus.close();
  if (typeof Minigames !== "undefined") Minigames.closeAll();
  shopEl.hidden = false;
  shopBtn.classList.add("active");
  renderShop();
}

function closeShop() {
  shopEl.hidden = true;
  shopBtn.classList.remove("active");
}

// 방 전체 미리보기 (벽지·바닥·방 상품용)
// grow: 넓힌 단계를 정해서 보기 (넓히기 상품용, 없으면 지금 단계)
function makeRoomPreview(r, style, grow = null) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  c.className = "room-preview";
  const prev = { ctx, viewOX, viewOY, WS, room, activeColors, shadeCache, previewStyle, previewGrow };
  ctx = c.getContext("2d");
  room = r;
  previewGrow = grow;
  setOrigin(r);
  previewStyle = style || null;
  applyStyle();
  drawOutside();
  drawShell();
  drawWallPattern();
  drawFloorPattern();
  drawOutsideFront();
  drawWindow("day");
  if (loftOf()) { drawLoftFloor(); drawLoftRail(); drawStairs(); } // 복층 방: 2층과 계단도 (game-loft.js)
  drawFront();
  ({ ctx, viewOX, viewOY, WS, room, activeColors, shadeCache, previewStyle, previewGrow } = prev);
  return c;
}

function makeCard(preview, title, metaHtml, button) {
  const card = document.createElement("div");
  card.className = "card";
  const name = document.createElement("div");
  name.className = "card-name";
  name.textContent = title;
  name.title = title; // 이름이 길어 잘리면 마우스를 올려서 봄
  const meta = document.createElement("div");
  meta.className = "card-meta";
  meta.innerHTML = metaHtml;
  // 할 일 줄: 버튼 대신 글자로 (적용, 가 보기, 입기, 사용 중 등). 사는 카드는 비워 둠 (updateShopButtons가 채움)
  const hint = document.createElement("div");
  hint.className = "card-hint";
  card.append(preview, nameBox(name), hint, meta, button);
  return card;
}

// 이름 칸: 두 줄 자리를 늘 잡아 두어서 이름 길이와 상관없이 카드 줄이 가지런함
function nameBox(name) {
  const box = document.createElement("div");
  box.className = "card-name-box";
  box.append(name);
  return box;
}

// 가구로 캐릭터가 하는 일 (카드 이름 아래 작게: "잠자기 · 조명")
// 캐릭터가 실제로 쓰는 값(game-hero.js의 INTERACT, 가구의 use·sleep·seat·light 등)에서 만들어서 따로 적어 둘 필요 없음
const USE_TAGS = { chair: "앉기", sit: "앉기", read: "책 읽기", snack: "간식", look: "창밖 보기", water: "물주기",
  lamp: "조명", piano: "연주", music: "음악", dress: "옷매무새", warm: "불 쬐기", wash: "빨래하기", hang: "빨래 널기" };
function furnTags(id) {
  const f = FURNITURE[id];
  const tags = [];
  if (f.sleep) tags.push("잠자기");
  if (f.seat) tags.push("앉기");
  const act = f.warm ? "warm" : INTERACT[id] || INTERACT[f.variantOf] || f.use;
  if (USE_TAGS[act]) tags.push(USE_TAGS[act]);
  if (f.light) tags.push("조명");
  if (f.work) tags.push("일하기");
  if (f.surface) tags.push("올려놓기");
  if (f.petUse) tags.push("반려동물");
  return [...new Set(tags)].slice(0, 2); // 한 줄에 들어가게 두 개까지 (중요한 것부터)
}

function makeButton(label, onClick, disabled) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = label;
  btn.disabled = !!disabled;
  if (onClick) btn.addEventListener("click", onClick);
  return btn;
}

const priceHtml = (n) => (n ? `<span class="price"><i class="coin"></i>${n.toLocaleString()}</span>` : "<span>기본</span>");

// 벽지·바닥 상품
// 방마다 정해진 기본 벽지·바닥(다다미 등)은 그 방의 개성이라 다른 방에서는 고를 수 없음
const ROOM_STYLE_IDS = new Set(ROOMS.flatMap((r) => [r.wallpaper, r.floor]));
// kind: "wall" 벽지 / "floor" 바닥 / "stairs" 계단 디자인 (복층 방)
function renderStyles(kind) {
  if (kind === "stairs") sectionTitle("복층 방의 계단 모양을 바꿔요. 방마다 따로 고를 수 있어요.");
  const own = kind === "wall" ? room.wallpaper : kind === "floor" ? room.floor : STAIR_STYLES[0].id;
  const list = kind === "stairs" ? STAIR_STYLES
    : (kind === "wall" ? WALLPAPERS : FLOORS).filter((st) => !ROOM_STYLE_IDS.has(st.id) || st.id === own);
  const now = currentStyle()[kind];
  for (const st of list) {
    let btn;
    if (!ownsStyle(st)) {
      btn = makeButton("구매", () => confirmBuy(st.name, st.price, makeRoomPreview(room, { [kind]: st.id }), () => buyStyle(kind, st)));
      btn.dataset.price = st.price;
    } else if (now.id === st.id) {
      btn = makeButton("사용 중", null, true);
    } else {
      btn = makeButton("적용", () => useStyle(kind, st));
    }
    const owned = ownsStyle(st) && st.price ? "<span>보유</span>" : "";
    const name = st.id === own ? `${st.name} (기본)` : st.name;
    shopList.append(makeCard(makeRoomPreview(room, { [kind]: st.id }), name, priceHtml(st.price) + owned, btn));
  }
}

function useStyle(kind, st) {
  save.roomStyles[room.id] = Object.assign({}, save.roomStyles[room.id], { [kind]: st.id });
  Save.save(save);
  applyStyle();
  renderShop();
}

function buyStyle(kind, st) {
  if (save.coins < st.price) return;
  save.coins -= st.price;
  save.ownedStyles.push(st.id);
  updateCoins();
  useStyle(kind, st);
  toast(`${withObject(st.name)} 샀어요. ${roomLabel()}에 적용했어요.`);
}

// 방 상품: 방마다 원래 방, 더 산 방, (더 살 수 있으면) "하나 더" 카드
function renderRooms() {
  const list = roomList(save.ownedRooms);
  list.forEach((r, i) => {
    let btn;
    if (!ownsRoom(r) && r.points) {
      btn = makeButton("출석 상점", () => { closeShop(); if (typeof Attendance !== "undefined") Attendance.openShop(); });
    } else if (!ownsRoom(r)) {
      btn = makeButton("구매", () => confirmBuy(r.name, r.price, makeRoomPreview(r), () => { buyRoom(r); renderShop(); }, "열까요?"));
      btn.dataset.price = r.price;
    } else if (r.id === room.id) {
      btn = makeButton("지금 방", null, true);
    } else {
      btn = makeButton("가 보기", () => { setRoom(r.id); renderShop(); });
    }
    const meta = !ownsRoom(r) ? (r.points ? `<span>도장 포인트 ${r.points}점</span>` : priceHtml(r.price)) : r.base ? "<span>추가 방</span>" : r.price ? "<span>보유</span>" : "<span>기본</span>";
    const renamed = roomLabel(r) !== r.name ? `<span>${r.name}</span>` : ""; // 이름을 바꿨으면 원래 이름도
    shopList.append(makeCard(makeRoomPreview(r), roomLabel(r), renamed + meta, btn));

    // 같은 방의 마지막 카드 뒤에 "하나 더" 카드 (가진 방이고 ROOM_COPY_MAX개보다 적을 때)
    const base = roomById(r.base || r.id);
    const after = list[i + 1];
    if (after && after.base === base.id) return;
    if (!nextCopyId(base)) return;
    const price = roomCopyPrice(base);
    const buy = makeButton("구매", () => confirmBuy(base.name, price, makeRoomPreview(base), () => { buyRoomCopy(base); renderShop(); }, "하나 더 살까요?"));
    buy.dataset.price = price;
    shopList.append(makeCard(makeRoomPreview(base), `${base.name} 하나 더`,
      priceHtml(price) + `<span>${roomCopyCount(base)}/${ROOM_COPY_MAX}개 보유</span>`, buy));
  });
}

// 방 넓히기 상품: 가진 방마다 다음 크기 미리보기와 가격 (지금 방이 맨 앞)
function renderGrow() {
  sectionTitle("방 바닥을 넓혀요. 놓은 가구는 그대로 두고 앞쪽으로 넓어져요. (기차 객실은 길이와 폭이 조금씩 커져요)");
  const max = ROOM_GROW_PRICES.length;
  const list = roomList(save.ownedRooms).filter((r) => ownsRoom(r) && canGrowRoom(r));
  list.sort((a, b) => (b.id === room.id) - (a.id === room.id));
  for (const r of list) {
    const lv = roomGrowLevel(r, save);
    const price = ROOM_GROW_PRICES[lv];
    const step = `<span>지금 ${lv + 1}/${max + 1}단계</span>`;
    if (price == null) {
      shopList.append(makeCard(makeRoomPreview(r), roomLabel(r), `${step}<span>가장 넓어요</span>`, makeButton("최대", null, true)));
      continue;
    }
    const btn = makeButton("구매", () => confirmBuy(roomLabel(r), price, makeRoomPreview(r, null, lv + 1), () => { growRoom(r); renderShop(); }, "넓힐까요?"));
    btn.dataset.price = price;
    shopList.append(makeCard(makeRoomPreview(r, null, lv + 1), roomLabel(r), priceHtml(price) + step, btn));
  }
}

// 글자 그림 미리보기 (캐릭터, 반려동물)
function makeSpritePreview(rows, colors, flip = false, look = null) {
  const size = Math.max(rows[0].length, rows.length) + 3; // 작은 그림은 더 크게 보이도록
  const c = document.createElement("canvas");
  c.width = size * RES;
  c.height = size * RES;
  c.className = "preview";
  const prev = ctx;
  ctx = c.getContext("2d");
  ctx.setTransform(RES, 0, 0, RES, 0, 0);
  const left = Math.floor((size - rows[0].length) / 2), top = size - rows.length - 1;
  drawSprite(rows, left, top, colors, flip);
  if (look) drawEyewear(normLook(look), left, top + rows.length - CHARACTER.idle.length);
  ctx = prev;
  return c;
}

// 캐릭터 미리보기 (안경까지)
// 반려동물 미리보기 (상점, 구매 확인)
function makePetPreview(pd) {
  if (usePetArt()) {
    const art = petArtCanvas(pd, "sit", false);
    const size = 12;
    const c = document.createElement("canvas");
    c.width = size * RES;
    c.height = size * RES;
    c.className = "preview";
    c.getContext("2d").drawImage(art, Math.floor((c.width - art.width) / 2), c.height - art.height - RES);
    return c;
  }
  return makeSpritePreview(PET_FRAMES[pd.kind].idle, pd.colors);
}

function makeHeroPreview(look = save.look) {
  if (useHeroArt()) {
    const art = heroArtCanvas("idle", look, false);
    // 머리·모자까지 다 들어가도록 그림 높이에 맞춘 정사각형 (최소 17칸)
    const side = Math.max(17 * RES, art.height + RES * 2);
    const c = document.createElement("canvas");
    c.width = side;
    c.height = side;
    c.className = "preview";
    c.getContext("2d").drawImage(art, Math.floor((c.width - art.width) / 2), c.height - art.height - RES);
    return c;
  }
  if (normLook(look).head === "big") {
    const { c: art } = simpleHeroCanvas("idle", look);
    const side = Math.max(art.width, art.height) + RES * 3;
    const c = document.createElement("canvas");
    c.width = side;
    c.height = side;
    c.className = "preview";
    c.getContext("2d").drawImage(art, Math.floor((side - art.width) / 2), side - art.height - RES);
    return c;
  }
  return makeSpritePreview(heroRows("idle", look), heroColors(look), false, look);
}

// 상점 세부 분류 버튼 줄 (방·옷 탭에서 씀). 고른 값은 shopSub[cat]에 기억
function subTabs(cat, list) {
  const row = document.createElement("div");
  row.className = "shop-subs";
  for (const t of list) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "subtab" + (shopSub[cat] === t.id ? " active" : "");
    b.textContent = t.name;
    b.addEventListener("click", () => { shopSub[cat] = t.id; renderShop(); });
    row.append(b);
  }
  shopList.append(row);
}

function sectionTitle(text) {
  const h = document.createElement("div");
  h.className = "shop-section";
  h.textContent = text;
  shopList.append(h);
}

// 화면 아래 안내의 "1분에 ○코인" (산타 세트를 입으면 늘어남)
function updateCoinRate() {
  const el = byId("coin-rate");
  if (el) el.textContent = santaSetOn() ? `${coinsPerMinute()}코인(산타 세트 효과)` : `${coinsPerMinute()}코인`;
}

function setLook(change) {
  const wasSet = santaSetOn();
  save.look = Object.assign({}, save.look, change);
  updateCoinRate();
  if (!wasSet && santaSetOn()) setTimeout(() => toast(`산타 세트를 입었어요! 1분에 코인 ${COINS_PER_MINUTE + SANTA_SET_BONUS}개씩 모여요.`), 1800); // 산 물건 알림 다음에
  Save.save(save);
  renderShop();
}

// 입고 벗는 옷·장신구 카드 (key: look에 저장하는 이름, wear: 입는 말, on: 입은 중 표시)
function wearCard(item, key, wear, on) {
  const look = Object.assign({}, save.look, { [key]: item.id });
  const owned = save.outfits.includes(item.id);
  const worn = save.look[key] === item.id;
  let btn;
  if (!owned) {
    btn = makeButton("구매", () => confirmBuy(item.name, item.price, makeHeroPreview(look), () => {
      if (save.coins < item.price) return;
      save.coins -= item.price;
      save.outfits.push(item.id);
      updateCoins();
      setLook({ [key]: item.id });
      toast(`${withObject(item.name)} 샀어요.`);
    }));
    btn.dataset.price = item.price;
  } else {
    btn = makeButton(worn ? "벗기" : wear, () => setLook({ [key]: worn ? null : item.id }));
  }
  shopList.append(makeCard(makeHeroPreview(look), item.name,
    priceHtml(item.price) + (owned ? (worn ? `<span>${on}</span>` : "<span>보유</span>") : ""), btn));
}

// 장신구가 쓰이는 look 이름과 입는 말
function accWear(item) {
  const slot = item.slot || "head";
  return { key: ACC_SLOTS.find((s) => s.id === slot).key, wear: slot === "neck" ? "두르기" : "쓰기", on: slot === "neck" ? "두른 중" : "쓰는 중" };
}

// 옷 탭: 상점에서 파는 상의·하의 (머리·얼굴·기본 옷은 "내 정보"에서)
function renderLook() {
  const note = document.createElement("div");
  note.className = "shop-section";
  note.textContent = "머리, 얼굴, 기본 옷은 오른쪽 위 '내 정보'에서 바꿀 수 있어요.";
  shopList.append(note);
  // 상의 · 하의 · 액세서리 · 아우터 (+ 크리스마스: 기간 중이거나 산 것이 있을 때)
  const seasonal = [...OUTERS, ...ACCESSORIES].filter((x) => x.season === "xmas");
  const showXmas = isXmasSeason() || seasonal.some((x) => save.outfits.includes(x.id));
  if (!showXmas && shopSub.look === "xmas") shopSub.look = "top";
  subTabs("look", [{ id: "top", name: "상의" }, { id: "bottom", name: "하의" }, { id: "acc", name: "액세서리" }, { id: "outer", name: "아우터" }]
    .concat(showXmas ? [{ id: "xmas", name: "크리스마스" }] : []));
  const sub = shopSub.look;
  // 크리스마스: 산타 세트 (기간 중에는 모두, 기간이 끝나면 산 것만)
  if (sub === "xmas") {
    const set = document.createElement("div");
    set.className = "shop-section";
    set.textContent = `산타 세트: 4가지 중 ${SANTA_SET_MIN}가지 이상 입으면 1분에 코인 +${SANTA_SET_BONUS} (11월~1월)`;
    shopList.append(set);
    for (const id of SANTA_SET) {
      const outer = OUTERS.find((o) => o.id === id), acc = ACCESSORIES.find((a) => a.id === id);
      if (!isXmasSeason() && !save.outfits.includes(id)) continue;
      if (outer) wearCard(outer, "outer", "입기", "입는 중");
      else if (acc) { const w = accWear(acc); wearCard(acc, w.key, w.wear, w.on); }
    }
    return;
  }
  // 아우터: 하나만 입을 수 있고, 다시 누르면 벗음 (기간 한정 옷은 크리스마스 칸에)
  if (sub === "outer") {
    for (const item of OUTERS.filter((o) => !o.season)) wearCard(item, "outer", "입기", "입는 중");
    return;
  }
  for (const [list, key] of [[TOPS, "top"], [BOTTOMS, "bottom"]]) {
    if (key !== sub) continue;
    for (const item of list.filter((x) => x.price > 0)) {
      const look = Object.assign({}, save.look, { [key]: item.id });
      const owned = ownsCloth(item);
      const on = save.look[key] === item.id;
      let btn;
      if (!owned) {
        btn = makeButton("구매", () => confirmBuy(item.name, item.price, makeHeroPreview(look), () => {
          if (save.coins < item.price) return;
          save.coins -= item.price;
          save.outfits.push(item.id);
          updateCoins();
          setLook({ [key]: item.id });
          toast(`${withObject(item.name)} 샀어요.`);
        }));
        btn.dataset.price = item.price;
      } else {
        btn = makeButton(on ? "입는 중" : "입기", on ? null : () => setLook({ [key]: item.id }), on);
      }
      shopList.append(makeCard(makeHeroPreview(look), item.name,
        priceHtml(item.price) + (owned ? "<span>보유</span>" : ""), btn));
    }
  }
  // 액세서리: 머리·얼굴·목 자리마다 하나씩 쓸 수 있고, 다시 누르면 벗음 (기간 한정은 크리스마스 칸에)
  if (sub !== "acc") return;
  for (const slot of ACC_SLOTS) {
    const items = ACCESSORIES.filter((a) => (a.slot || "head") === slot.id && !a.season);
    if (!items.length) continue;
    sectionTitle(slot.name);
    for (const item of items) { const w = accWear(item); wearCard(item, w.key, w.wear, w.on); }
  }
}

// 함께하기 / 쉬게 하기 (여러 마리가 함께 지낼 수 있음)
function setPetWith(id, on) {
  const list = petsWith().filter((x) => x !== id);
  if (on) list.push(id);
  save.petsWith = list;
  save.pet = list[0] || null; // 예전 버전·친구 화면용 (첫째 아이)
  Save.save(save);
  syncPets();
}

// 친구 탭: 반려동물
function renderPets() {
  for (const pd of PETS) {
    const owned = save.pets.includes(pd.id);
    const on = petsWith().includes(pd.id);
    let btn;
    if (!owned) {
      btn = makeButton("데려오기", () => confirmBuy(pd.name, pd.price, makePetPreview(pd), () => {
        if (save.coins < pd.price) return;
        save.coins -= pd.price;
        save.pets.push(pd.id);
        setPetWith(pd.id, true);
        updateCoins();
        renderShop();
        toast(`${pd.name}${(pd.name.charCodeAt(pd.name.length - 1) - 0xac00) % 28 ? "이" : "가"} 함께하게 됐어요. 클릭하면 반가워해요.`);
      }, "데려올까요?"));
      btn.dataset.price = pd.price;
    } else if (on) {
      btn = makeButton("쉬게 하기", () => { setPetWith(pd.id, false); renderShop(); });
    } else {
      btn = makeButton("함께하기", () => { setPetWith(pd.id, true); renderShop(); });
    }
    const meta = owned ? (on ? "<span>함께하는 중</span>" : "<span>보유</span>") : priceHtml(pd.price);
    shopList.append(makeCard(makePetPreview(pd), pd.name, meta, btn));
  }
}

// 기간 한정 탭: 크리스마스는 11월 1일 ~ 1월 31일 (산 물건은 기간이 끝나도 계속 씀)
function isXmasSeason() {
  const m = now().getMonth(); // 0 = 1월
  return m === 10 || m === 11 || m === 0;
}

function renderShop() {
  const xmasTab = shopEl.querySelector('.tab[data-cat="xmas"]');
  xmasTab.hidden = !isXmasSeason();
  if (xmasTab.hidden && shopCategory === "xmas") shopCategory = "furniture";
  shopEl.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.cat === shopCategory));
  shopList.innerHTML = "";
  shopList.classList.toggle("wide", shopCategory === "room");
  if (shopCategory === "look") {
    renderLook();
    updateShopButtons();
    return;
  }
  if (shopCategory === "pet") {
    renderPets();
    updateShopButtons();
    return;
  }
  // 방 탭: 방 · 벽지 · 바닥으로 한 번 더 나눠 봄
  if (shopCategory === "room") {
    // 계단 디자인은 복층 방에 있을 때만
    if (shopSub.room === "stairs" && !loftOf()) shopSub.room = "room";
    subTabs("room", [{ id: "room", name: "방" }, { id: "grow", name: "넓히기" }, { id: "wall", name: "벽지" }, { id: "floor", name: "바닥" },
      ...(loftOf() ? [{ id: "stairs", name: "계단" }] : [])]);
    if (shopSub.room === "room") renderRooms();
    else if (shopSub.room === "grow") renderGrow();
    else renderStyles(shopSub.room);
    updateShopButtons();
    return;
  }
  if (shopCategory === "xmas") {
    const note = document.createElement("div");
    note.className = "shop-section";
    note.textContent = "기간 한정 · 1월 31일까지 살 수 있어요. 산 물건은 기간이 끝나도 계속 쓸 수 있어요.";
    shopList.append(note);
  }
  // 가구는 스타일, 소품은 종류로 한 번 더 나눠 봄
  const subs = shopCategory === "furniture" ? { field: "style", list: FURNITURE_STYLES }
    : shopCategory === "prop" ? { field: "kind", list: PROP_KINDS } : null;
  if (subs) {
    const row = document.createElement("div");
    row.className = "shop-subs";
    for (const t of [{ id: "all", name: "전체" }, ...subs.list]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "subtab" + (shopSub[shopCategory] === t.id ? " active" : "");
      b.textContent = t.name;
      b.addEventListener("click", () => { shopSub[shopCategory] = t.id; renderShop(); });
      row.append(b);
    }
    shopList.append(row);
  }
  const sub = subs && shopSub[shopCategory];
  const entries = Object.entries(FURNITURE)
    .filter(([, f]) => f.category === shopCategory && f.price != null && !f.variantOf) // 색상 변형은 원래 가구 카드에서 고름
    .filter(([, f]) => !f.ownerOnly || isOwnerAccount()) // 주인만 살 수 있는 물건 (생일 케이크)
    .filter(([, f]) => !sub || sub === "all" || f[subs.field] === sub)
    .sort((a, b) => a[1].price - b[1].price);
  for (const [baseId, f] of entries) {
    const card = document.createElement("div");
    card.className = "card";
    let id = shopColor[baseId] || baseId; // 색을 고를 수 있는 가구는 고른 색
    if (!FURNITURE[id]) id = baseId;
    const name = document.createElement("div");
    name.className = "card-name";
    name.textContent = f.name;
    name.title = f.name;
    const meta = document.createElement("div");
    meta.className = "card-meta";
    const owned = ownedCount(id);
    meta.innerHTML = `<span class="price"><i class="coin"></i>${f.price}</span>` + (owned ? `<span>보유 ${owned}</span>` : "");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.price = f.price;
    btn.addEventListener("click", () => {
      // 지금 방에 바로 놓을 수 있으면 [사서 놓기]를 먼저, [사서 보관]은 두 번째로
      if (canPlaceNow(id)) confirmBuy(furnName(id), f.price, makePreview(id), () => buyAndPlace(id), "살까요?", { yes: "사서 놓기", alt: { label: "사서 보관", onClick: () => buy(id) } });
      else confirmBuy(furnName(id), f.price, makePreview(id), () => buy(id));
    });
    // 카드마다 줄 수가 같게: 하는 일·색 고르기 줄은 없어도 자리를 비워 둠 (칸이 가지런하게)
    card.append(makePreview(id), nameBox(name));
    const t = document.createElement("div");
    t.className = "card-tags";
    t.textContent = furnTags(id).join(" · ");
    card.append(t);
    const row = document.createElement("div");
    row.className = "color-chips";
    card.append(row);
    if (f.colors) {
      for (const c of f.colors) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "color-chip" + (c.id === id ? " active" : "") + (ownedCount(c.id) ? " owned" : "");
        chip.style.background = c.hex;
        chip.title = c.name + (ownedCount(c.id) ? " (보유)" : "");
        chip.setAttribute("aria-label", c.name);
        chip.addEventListener("click", () => { shopColor[baseId] = c.id; renderShop(); });
        row.append(chip);
      }
    }
    card.append(meta, btn);
    shopList.append(card);
  }
  updateShopButtons();
}

function updateShopButtons() {
  if (lockEl && !lockEl.hidden) updateLock();
  shopList.querySelectorAll("button[data-price]").forEach((btn) => {
    const enough = save.coins >= Number(btn.dataset.price);
    btn.disabled = !enough;
    btn.textContent = enough ? "구매" : "코인 부족"; // 화면에는 안 보이지만 화면 읽기·키보드용으로 남겨 둠
    btn.closest(".card").classList.toggle("poor", !enough);
  });
  // 카드 전체가 버튼: 버튼은 화면에서 숨기고(키보드·화면 읽기용), 할 일은 글자 줄로 보여 줌
  // 카드마다 줄 수가 같아서 칸이 가지런함
  shopList.querySelectorAll(".card").forEach((card) => {
    const main = cardAction(card);
    if (main) main.classList.add("card-act");
    card.classList.toggle("tap", !!main && (!main.disabled || !!main.dataset.price));
    const hint = card.querySelector(".card-hint");
    if (hint) {
      hint.textContent = main && !main.dataset.price ? main.textContent : "";
      hint.classList.toggle("off", !main || main.disabled); // 사용 중·지금 방처럼 누를 일이 없으면 흐리게
    }
  });
}

// 카드의 맨 아래 버튼이 그 카드에서 하는 일 (구매, 적용, 입기, 함께하기 등)
function cardAction(card) {
  const b = card.lastElementChild;
  return b && b.tagName === "BUTTON" ? b : null;
}

// 카드 아무 곳이나 누르면 그 카드의 버튼을 누른 것과 같음 (색 고르기 같은 다른 버튼은 그대로)
shopList.addEventListener("click", (e) => {
  const card = e.target.closest(".card");
  if (!card || e.target.closest("button")) return;
  const main = cardAction(card);
  if (!main) return;
  if (!main.disabled) main.click();
  else if (main.dataset.price) toast(`코인이 ${(Number(main.dataset.price) - save.coins).toLocaleString()}개 부족해요.`);
});

// ---- 확인 창 (구매, 선물) ----
// 실수로 사거나 보내지 않게 한 번 물어봅니다.
const confirmEl = byId("confirm");
let confirmYes = null;
let confirmAlt = null; // 두 번째 선택 (예: 사서 보관만)

function openConfirm({ text, sub, preview, yes = "구매", onYes, alt = null }) {
  byId("confirm-text").textContent = text;
  byId("confirm-coins").textContent = sub || "";
  byId("confirm-yes").textContent = yes;
  const altBtn = byId("confirm-alt");
  altBtn.hidden = !alt;
  altBtn.textContent = alt ? alt.label : "";
  confirmAlt = alt && alt.onClick;
  const box = byId("confirm-preview");
  box.innerHTML = "";
  if (preview) box.append(preview);
  confirmYes = onYes;
  confirmEl.hidden = false;
  byId("confirm-yes").focus();
}

function confirmBuy(name, price, preview, onYes, ask = "살까요?", more = {}) {
  if (save.coins < price) return;
  openConfirm(Object.assign({
    text: `${withObject(name)} ${ask}`,
    sub: `${price.toLocaleString()}코인 · 사고 나면 ${(save.coins - price).toLocaleString()}코인 남아요`,
    preview,
    onYes,
  }, more));
}

function closeConfirm() {
  confirmEl.hidden = true;
  confirmYes = null;
  confirmAlt = null;
}

byId("confirm-yes").addEventListener("click", () => {
  const run = confirmYes;
  closeConfirm();
  if (run) run();
});
byId("confirm-alt").addEventListener("click", () => {
  const run = confirmAlt;
  closeConfirm();
  if (run) run();
});
byId("confirm-no").addEventListener("click", closeConfirm);
confirmEl.addEventListener("click", (e) => { if (e.target === confirmEl) closeConfirm(); }); // 바깥 누르면 취소

// 지금 로그인한 계정이 게임 주인(나)인지
function isOwnerAccount() {
  return typeof Cloud !== "undefined" && !!Cloud.userId && Cloud.userId() === OWNER_ID;
}

function buy(id, quiet = false) {
  const f = FURNITURE[id];
  if (f.ownerOnly && !isOwnerAccount()) return false;
  if (save.coins < f.price) return false;
  save.coins -= f.price;
  addToBag(id);
  updateCoins();
  renderShop();
  if (!quiet) toast(`${withObject(furnName(id))} 샀어요. 꾸미기의 보관함에서 꺼내 놓을 수 있어요.`);
  return true;
}

// 지금 방에서 바로 꾸밀 수 있는지 (내 방이고, 꾸미기 버튼을 쓸 수 있고, 둥근 방에 벽 장식이 아닌지)
function canPlaceNow(id) {
  if (visiting || editBtn.disabled || !ownsRoom()) return false;
  if (editBtn.ownerDocument.defaultView.getComputedStyle(editBtn).display === "none") return false; // 세로 보기처럼 꾸미기를 숨긴 화면
  return !(FURNITURE[id].type === "wall" && room.shape === "round");
}

// 사서 바로 놓기: 상점을 닫고 꾸미기를 켜서 빈자리에 놓고 골라 둠 (자리가 없으면 보관함에 남음)
function buyAndPlace(id) {
  if (!buy(id, true)) return;
  closeShop();
  if (!editing) setEditing(true);
  takeFromBag(id);
  if (selected) toast(`${withObject(furnName(id))} 놓았어요. 끌어서 원하는 자리로 옮겨 보세요.`);
}

shopBtn.addEventListener("click", () => (shopEl.hidden ? openShop() : closeShop()));
byId("lock-buy").addEventListener("click", () => {
  const r = room;
  if (r.points) { if (typeof Attendance !== "undefined") Attendance.openShop(); return; }
  confirmBuy(r.name, r.price, makeRoomPreview(r), () => buyRoom(r), "열까요?");
});
byId("shop-close").addEventListener("click", closeShop);
shopEl.addEventListener("click", (e) => { if (e.target === shopEl) closeShop(); }); // 바깥(어두운 곳)을 누르면 닫힘
shopEl.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
  shopCategory = t.dataset.cat;
  renderShop();
}));
