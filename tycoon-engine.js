// =============================================================
// tycoon-engine.js — 타이쿤 미니게임 공통 엔진
// 여러 타이쿤(붕어빵 등)이 함께 쓰는 영업 규칙을 맡습니다.
//   영업 시간, 일시정지, 손님 오고 가기, 주문, 값 계산(팁·감액), 실수와 게임 오버,
//   코인 받기(하루 상한), 가게 늘리기(업그레이드), 저장, 영업 전·결과 화면
// 만드는 과정(굽기 등)과 그 화면은 게임 파일이 맡습니다. (bungeoppang.js 참고)
//
// 게임 만들기: Tycoon.create(정의)
//   정의에 들어가는 값과 함수는 아래 create()의 설명을 봅니다.
//   index.html에 게임 창(#게임id, #게임id-status, #게임id-body, #게임id-close)과
//   미니게임 목록 버튼(#게임id-btn)을 두고, minigames.js의 MINIGAMES에 한 줄 추가합니다.
//
// 저장: save.tycoons[게임id] (카페의 save.cafe는 건드리지 않음)
// 그림: Tycoon.load(경로)는 그림을 불러 두고, 다 불러왔으면 그 그림을 돌려줌 (아직이면 null)
// 날짜: 하루 코인 상한은 한국 날짜 기준 (출석·랭킹과 같음)
// 시간: 영업 시간과 손님 기다림은 '게임 시계'로 잼. 일시정지하거나 탭을 옮기면 게임 시계가 멈춤
// =============================================================

const Tycoon = (() => {
  // 화면 (카페와 같은 크기): 280 × 200 도트, 캔버스는 2배로 그림. 만드는 화면 안은 140 × 100 칸 (한 칸 = 2도트)
  const W = 280, H = 200, PX = 2, U = 2;
  const COUNTER_Y = 120;   // 주문 화면 카운터 윗선 (손님 다리는 이 아래로 가려짐)
  const DOOR_X = 20;       // 손님이 드나드는 곳 가운데
  const SPOTS = [104, 162, 220]; // 손님이 서는 자리 (가운데 x)
  const FEET_Y = 130;      // 손님 발 위치 (발은 카운터에 가려짐)
  const GUEST_H = 70;      // 손님 키
  const GUEST_ART_H = 54;  // 특별 손님 그림에서 모자를 뺀 키 (카페 그림과 같음)
  const WALK = 55;         // 걷는 속도 (도트/초)
  const SLIDE_MS = 220;    // 화면을 옮기는 시간
  const STEP_MS = 100;     // 한 번에 흐르는 게임 시간의 최대 (창이 멈췄다 돌아와도 시간이 한꺼번에 흐르지 않게)
  const OVER_TEXT = "Game Over";
  const OVER_MS = 2200;    // 게임 오버를 보여 주는 시간
  const NAV = {
    order: { x: W - 19, y: 58, w: 19, h: 48 },   // 주문 화면 오른쪽 탭 (만드는 화면으로)
    station: { x: 0, y: 58, w: 19, h: 48 },      // 만드는 화면 왼쪽 탭 (주문 화면으로)
  };
  // 기다림이 얼마나 남았을 때 건넸는지에 따라: 넉넉하면 팁, 조금 남았으면 덜 냄 (카페와 같은 기본값)
  const PAY = { tipOver: 0.6, lateUnder: 0.3, lateCut: 2 };

  const kstDay = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }

  // 무작위 손님 모습 (카페와 같음)
  function randomLook() {
    return {
      gender: Math.random() < 0.5 ? "female" : "male",
      hair: pick(HAIR_STYLES).id,
      hairColor: pick(HAIR_COLORS).id,
      skin: pick(SKIN_TONES).id,
      eyes: Math.random() < 0.7 ? "basic" : pick(EYES).id,
      mouth: pick(["smile", "grin", "smile", "neutral"]),
      head: "normal",
      top: pick(TOPS).id,
      bottom: pick(BOTTOMS).id,
    };
  }

  // 캐릭터 그림의 빈 여백을 잘라 냄 (키를 맞추기 쉽게)
  function trimmed(c) {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] < 10) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 < 0) return c;
    const out = document.createElement("canvas");
    out.width = x1 - x0 + 1;
    out.height = y1 - y0 + 1;
    out.getContext("2d").drawImage(c, -x0, -y0);
    return out;
  }

  // 캔버스용 그림 (경로별로 한 번 불러 둠)
  const images = {};
  function img(path) {
    if (!images[path]) {
      const i = new Image();
      i.src = path;
      images[path] = i;
    }
    const i = images[path];
    return i.complete && i.naturalWidth ? i : null;
  }

  // 그리기 도구 (게임 파일도 함께 씀). ctx는 그리는 순간의 캔버스
  function makeDraw(getCtx) {
    const D = {
      get ctx() { return getCtx(); },
      rect(x, y, w, h, color) {
        const ctx = getCtx();
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w, h);
      },
      text(str, x, y, color, size = 8, align = "center") {
        const ctx = getCtx();
        ctx.font = `bold ${size}px system-ui, sans-serif`;
        ctx.textAlign = align;
        ctx.textBaseline = "middle";
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#fffdf8";
        ctx.strokeText(str, x, y);
        ctx.fillStyle = color;
        ctx.fillText(str, x, y);
      },
      roundRect(x, y, w, h, r) {
        const ctx = getCtx();
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
      },
      // 마우스를 올린 물건: 둥근 테두리로 은은하게
      highlight(h) {
        const ctx = getCtx();
        D.roundRect(h.x - 1, h.y - 1, h.w + 2, h.h + 2, 4);
        ctx.fillStyle = "rgba(255, 246, 220, 0.30)";
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.stroke();
      },
      // 바닥에 놓인 물건 아래 옅은 그림자
      shadow(cx, by, w) {
        const ctx = getCtx();
        ctx.fillStyle = "rgba(60, 40, 30, 0.22)";
        ctx.beginPath();
        ctx.ellipse(cx, by - 0.5, w / 2, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
      },
      // 말풍선 (아래 가운데에 꼬리)
      bubble(x, y, w, h) {
        D.rect(x - 1, y, w + 2, h, "#3a2a24");
        D.rect(x, y - 1, w, h + 2, "#3a2a24");
        D.rect(x, y, w, h, "#fffdf8");
        const cx = Math.round(x + w / 2);
        for (let i = 0; i < 3; i++) D.rect(cx - 2 + i, y + h + i, 5 - i * 2, 1, "#fffdf8");
        for (const [dx, dy] of [[-3, 0], [3, 0], [-2, 1], [2, 1], [-1, 2], [1, 2], [0, 3]]) D.rect(cx + dx, y + h + dy, 1, 1, "#3a2a24");
      },
      // 그림 한 장 (바닥 가운데 기준). 그림이 아직 없으면 false
      img(path, cx, by) {
        const i = img(path);
        if (!i) return false;
        getCtx().drawImage(i, Math.round(cx - i.width / 2), Math.round(by - i.height));
        return true;
      },
    };
    return D;
  }

  // =============================================================
  // 게임 하나 만들기
  // def (게임 정의):
  //   id, name                     게임 id(저장·창 id), 이름
  //   modes [{ id, name, patience, tip, dailyMax, lives }]  난이도 (손님 기다림 초, 팁, 하루 코인 상한, 실수 횟수)
  //   guests [{ id, name, chance, tipMul, midTip, patienceMul, hello, color, art }]  특별 손님 (art: 그림 경로, 없으면 무작위 모습)
  //   roundSeconds, firstGuestMs, lastGuestMs   영업 시간, 첫 손님, 마감 몇 밀리초 전까지 손님이 오는지
  //   saveDefaults {}              저장 기본값 (served, best, mode, daily는 엔진이 채움)
  //   upgrades [{ id, name, desc, prices }]      단계형 가게 늘리기 (저장값 data[id]가 지금 단계)
  //   unlocks [{ id, name, desc, price }]        메뉴 열기 (저장값 data.menu에 id를 넣음)
  //   zones { order, station }     화면 옆 탭 글자 (예: "주문", "굽기")
  //   patience(data, mode), spawnGap(data)       손님 기다림(초), 손님 간격 [최소, 최대](초)
  //   createOrder(game, kind)      주문 만들기 → { items: [{ id, qty }], price }
  //   initStation(game)            만드는 쪽 상태 (게임 파일이 마음대로 씀)
  //   step(game, now, dt)          게임 시간이 흐를 때마다
  //   serve(game, order)           손님에게 건네기 → { ok: true } / { msg } (아무 일 없음) / { wrong: true, msg } (실수)
  //   drawBg(D), drawCounterTop(D), drawCounter(D, now)          주문 화면 배경, 카운터, 카운터 위 물건
  //   orderSize(order), drawOrder(D, order, x, y, w)             말풍선 크기 [가로, 세로]와 안쪽
  //   drawStation(D, now), drawTickets(D, list, now)             만드는 화면 (140 × 100 칸), 위쪽 주문서
  //   counterHotspots(game), stationHotspots(game)               누를 수 있는 곳 (주문 화면 도트, 만드는 화면 칸)
  //   onKey(game, e)               (선택) 캔버스에서 누른 키. 처리했으면 true
  //   intro(game), menuBoard(game), playHelp(game), shopIcon(kind, id, level)   영업 전·영업 중 HTML
  // =============================================================
  function create(def) {
    const $ = (id) => document.getElementById(id) || app.querySelector("#" + id);
    const panel = $(def.id);
    const openBtn = $(`${def.id}-btn`);
    const body = $(`${def.id}-body`);
    const statusEl = $(`${def.id}-status`);

    // ---- 저장 데이터 (save.tycoons[id]) ----
    // 없는 값만 채움 (같은 객체를 계속 써야 산 것이 저장됨). 날이 바뀌면 오늘 받은 코인을 비움
    function data() {
      if (!save.tycoons || typeof save.tycoons !== "object") save.tycoons = {};
      let d = save.tycoons[def.id];
      if (!d || typeof d !== "object") d = save.tycoons[def.id] = {};
      const base = { served: 0, best: 0, menu: [], ...(def.saveDefaults || {}) };
      for (const k in base) {
        if (Array.isArray(base[k])) { if (!Array.isArray(d[k])) d[k] = [...base[k]]; }
        else if (typeof d[k] !== typeof base[k]) d[k] = base[k];
      }
      if (!def.modes.some((m) => m.id === d.mode)) d.mode = def.modes[0].id;
      if (!d.daily || d.daily.date !== kstDay() || !d.daily.coins || typeof d.daily.coins !== "object") d.daily = { date: kstDay(), coins: {} };
      return d;
    }
    const mode = () => def.modes.find((m) => m.id === data().mode);
    const todayCoins = (id) => data().daily.coins[id] || 0;
    const level = (id) => data()[id] || 0;
    const unlocked = (id) => data().menu.includes(id);

    // ---- 영업 상태 ----
    // view: "lobby"(영업 전) / "play"(영업 중) / "result"(끝)
    let view = "lobby";
    let rt = null;          // 영업 중인 판
    let lastResult = null;
    let canvas = null, ctx = null, pauseBox = null;
    let hover = null;       // 마우스가 올라간 물건
    let frameId = null;
    let frozen = false;     // 테스트용: 실제 시간으로는 게임 시계가 흐르지 않게 (tick으로만)
    const D = makeDraw(() => ctx);

    // 게임 파일에 넘기는 손잡이
    const game = {
      data, mode, level, unlocked,
      get rt() { return rt; },
      get now() { return rt ? rt.t : 0; },
      say, floatText, strike,
      U, W, H, COUNTER_Y,
    };

    function newRound() {
      return {
        t: 0,                                  // 게임 시계 (밀리초, 영업 시작부터)
        endAt: def.roundSeconds * 1000,
        nextAt: def.firstGuestMs,
        zone: "order",                         // 지금 보는 곳: order(주문) / station(만드는 곳)
        slide: null,                           // 화면 옮기는 중 { from, t0 }
        guests: [],
        orders: [],                            // 주문 { id, guestId, items, price, status: waiting / completed / failed }
        floats: [],                            // 떠오르는 글자 (주문 화면)
        tip: "", tipUntil: 0,
        sales: 0, served: 0, missed: 0,
        strikes: 0,                            // 실수한 횟수 (mode().lives번이면 게임 오버)
        overStart: 0, overAt: 0,               // 게임 오버 표시 시작, 마감 시각
        paused: null,                          // 일시정지 중 { auto }
        last: performance.now(),               // 마지막 그림 시각 (실제 시간)
        seq: 0,
        station: null,
      };
    }

    function say(text) {
      rt.tip = text;
      rt.tipUntil = rt.t + 1800;
    }

    function floatText(x, y, text, color) {
      rt.floats.push({ x, y, text, color, t0: rt.t });
    }

    // 실수 하나. 다 쓰면 잠깐 "게임 오버"를 보여 주고 마감
    function strike(why) {
      if (rt.overAt) return;
      rt.strikes += 1;
      const left = mode().lives - rt.strikes;
      if (left > 0) return say(`${why} 실수 ${rt.strikes}/${mode().lives}`);
      rt.overStart = rt.t;
      rt.overAt = rt.t + OVER_MS;
      hover = null;
    }

    function goZone(zone) {
      if (!rt || rt.zone === zone || rt.paused) return;
      rt.slide = { from: rt.zone, t0: rt.t };
      rt.zone = zone;
      hover = null;
    }

    // ---- 손님과 주문 ----
    const orderOf = (g) => rt.orders.find((o) => o.id === g.orderId);
    const ratio = (g) => Math.max(0, (g.until - rt.t) / g.total);
    const patience = () => (def.patience ? def.patience(data(), mode()) : mode().patience);

    // 이번 손님이 특별 손님인지 (이미 가게에 있는 같은 특별 손님은 또 오지 않음)
    function pickKind() {
      let r = Math.random();
      for (const k of def.guests || []) {
        if (r < k.chance) return rt.guests.some((g) => g.kind === k && g.state !== "leave") ? null : k;
        r -= k.chance;
      }
      return null;
    }

    function spawn() {
      const taken = rt.guests.map((g) => g.spot);
      const free = SPOTS.map((_, i) => i).filter((i) => !taken.includes(i));
      if (!free.length) return;
      const kind = pickKind();
      const g = {
        id: ++rt.seq,
        spot: pick(free),
        kind,              // 특별 손님 또는 null
        art: kind && kind.art ? null : trimmed(makeHeroPreview(randomLook())),
        x: DOOR_X,
        state: "enter",    // enter(들어오는 중) / wait(주문하고 기다림) / leave(나가는 중)
        until: 0,
        total: patience() * (kind ? kind.patienceMul || 1 : 1) * 1000,
        mood: null,        // 나갈 때 표정: happy / angry
        wrongUntil: 0,
        orderId: null,
      };
      const o = def.createOrder(game, kind);
      o.id = ++rt.seq;
      o.guestId = g.id;
      o.status = "waiting";
      g.orderId = o.id;
      rt.orders.push(o);
      rt.guests.push(g);
    }

    function leave(g, mood) {
      g.state = "leave";
      g.mood = mood;
      const o = orderOf(g);
      if (o && o.status === "waiting") o.status = mood === "happy" ? "completed" : "failed";
    }

    function stepGuests(now, dt) {
      for (const g of rt.guests) {
        const target = SPOTS[g.spot];
        if (g.state === "enter") {
          g.x = Math.min(target, g.x + WALK * dt);
          if (g.x >= target) {
            g.state = "wait";
            g.until = now + g.total;
            if (g.kind && g.kind.hello) floatText(g.x, FEET_Y - 34, g.kind.hello, g.kind.color || "#7a5034");
          }
        } else if (g.state === "wait" && now >= g.until) {
          rt.missed += 1;
          floatText(g.x, FEET_Y - GUEST_H - 14, "흥! 너무 늦어요", "#c0463a");
          leave(g, "angry");
          strike("손님이 화나서 나갔어요.");
        } else if (g.state === "leave") {
          g.x -= WALK * 1.2 * dt;
        }
      }
      rt.guests = rt.guests.filter((g) => !(g.state === "leave" && g.x <= DOOR_X));
      rt.orders = rt.orders.filter((o) => o.status === "waiting" || rt.guests.some((g) => g.orderId === o.id));
    }

    // 손님을 눌러 건네기: 게임 파일이 건넬 수 있는지 보고, 되면 기다린 시간에 따라 값을 받음
    function serve(g) {
      if (g.state !== "wait") return;
      const o = orderOf(g);
      const r = def.serve(game, o) || {};
      if (r.wrong) {
        g.until -= g.total * 0.2;
        g.wrongUntil = rt.t + 1200;
        floatText(g.x, FEET_Y - GUEST_H - 6, "이게 아니에요", "#c0463a");
        strike(r.msg || "주문과 달라요.");
        return;
      }
      if (!r.ok) return say(r.msg || "아직 건넬 수 없어요.");
      pay(g, o);
    }

    // 값 받기: 빨리 주면 팁 (큰손 손님은 몇 배로, 조금 기다려도 기본 팁), 늦으면 덜 냄
    function pay(g, o) {
      const left = (g.until - rt.t) / g.total;
      const k = g.kind;
      let price = o.price, note = "", tip = 0;
      if (left > PAY.tipOver) tip = mode().tip * (k ? k.tipMul || 1 : 1);
      else if (left >= PAY.lateUnder && k && k.midTip) tip = mode().tip;
      if (tip) { price += tip; note = ` (팁 ${tip})`; }
      else if (left < PAY.lateUnder) { price = Math.max(1, price - PAY.lateCut); note = " (늦었어요)"; }
      rt.sales += price;
      rt.served += 1;
      floatText(g.x, FEET_Y - GUEST_H - 6, `+${price}${note}`, left < PAY.lateUnder ? "#a0743a" : "#4f7a3a");
      leave(g, "happy");
    }

    // ---- 누를 수 있는 곳 (도트 좌표) ----
    const scaleSpot = (h) => ({ ...h, x: h.x * U, y: h.y * U, w: h.w * U, h: h.h * U });

    function hotspots() {
      if (rt.zone === "station") {
        return [
          { name: `${def.zones.order} 화면으로`, ...NAV.station, act: () => goZone("order") },
          ...def.stationHotspots(game).map(scaleSpot),
        ];
      }
      const list = [
        { name: `${def.zones.station} 화면으로`, ...NAV.order, act: () => goZone("station") },
        ...(def.counterHotspots ? def.counterHotspots(game) : []),
      ];
      for (const g of rt.guests) {
        if (g.state !== "wait") continue;
        list.push({ id: "guest", name: `${g.kind ? g.kind.name : "손님"}에게 건네기`, x: g.x - 18, y: FEET_Y - GUEST_H - 42, w: 36, h: COUNTER_Y - (FEET_Y - GUEST_H - 42), act: () => serve(g) });
      }
      return list;
    }

    // 누른 곳의 물건. 휴대폰처럼 손가락으로 누를 때는(pad) 물건에서 조금 벗어나도 가장 가까운 물건을 고름
    function hit(px, py, pad = 0) {
      if (!rt || rt.slide || rt.overAt || rt.paused) return null;
      const list = hotspots();
      for (let i = list.length - 1; i >= 0; i--) {
        const h = list[i];
        if (px >= h.x && px <= h.x + h.w && py >= h.y && py <= h.y + h.h) return h;
      }
      let best = null, bestD = pad;
      for (const h of list) {
        const dx = Math.max(h.x - px, 0, px - (h.x + h.w));
        const dy = Math.max(h.y - py, 0, py - (h.y + h.h));
        const d = Math.hypot(dx, dy);
        if (d <= bestD) { best = h; bestD = d; }
      }
      return best;
    }

    function toLocal(e) {
      const r = canvas.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
    }

    // ---- 시간 흐름 ----
    // 게임 시계를 ms만큼 흘림 (일시정지 중에는 부르지 않음)
    function advance(ms) {
      rt.t += ms;
      const now = rt.t, dt = ms / 1000;
      stepGuests(now, dt);
      if (def.step) def.step(game, now, dt);
      rt.floats = rt.floats.filter((f) => now - f.t0 < 1400);
      if (rt.slide && now - rt.slide.t0 >= SLIDE_MS) rt.slide = null;
      if (!rt.overAt && now >= rt.nextAt && now < rt.endAt - def.lastGuestMs) {
        spawn();
        const [a, b] = def.spawnGap(data());
        rt.nextAt = now + (a + Math.random() * (b - a)) * 1000;
      }
      if (now >= rt.endAt || (rt.overAt && now >= rt.overAt)) finish();
    }

    const win = () => (typeof pipWin !== "undefined" && pipWin ? pipWin : window);

    function frame() {
      frameId = null;
      if (!rt) return;
      const real = performance.now();
      const ms = Math.min(STEP_MS, real - rt.last);
      rt.last = real;
      // 창이 가려지면(탭 이동, 창 내림) 자동으로 멈춤
      if (!rt.paused && app.ownerDocument.hidden) pause(true);
      if (!rt.paused && !frozen && ms > 0) advance(ms);
      if (!rt) return;
      updateHud();
      draw();
      frameId = win().requestAnimationFrame(frame);
    }

    // ---- 일시정지 ----
    // 멈춘 동안에는 영업 시간, 손님 기다림, 굽기 같은 모든 게임 시간이 멈추고 화면을 가림
    function pause(auto) {
      if (!rt || rt.paused || rt.overAt) return;
      rt.paused = { auto: !!auto };
      hover = null;
      showPause();
      updateHud(true);
    }

    function resume() {
      if (!rt || !rt.paused) return;
      rt.paused = null;
      rt.last = performance.now();
      showPause();
      updateHud(true);
      if (canvas) canvas.focus({ preventScroll: true });
    }

    function showPause() {
      if (!pauseBox) return;
      pauseBox.hidden = !(rt && rt.paused);
      if (rt && rt.paused) pauseBox.querySelector(".tycoon-pause-why").textContent = rt.paused.auto
        ? "다른 창으로 옮겨서 잠깐 멈췄어요."
        : "영업 시간과 손님이 기다리는 시간이 멈춰 있어요.";
    }

    document.addEventListener("visibilitychange", () => {
      if (rt && document.hidden && app.ownerDocument === document) pause(true);
    });

    // ---- 그리기 ----
    function drawGuest(g, now) {
      const c = g.art || img(g.kind.art);
      if (!c) return;
      const s = g.art ? GUEST_H / c.height : GUEST_H / GUEST_ART_H; // 특별 손님은 모자만큼 더 큼
      const w = c.width * s, h = c.height * s;
      const walking = g.state !== "wait";
      const bob = walking && Math.floor(now / 140) % 2 ? 1 : 0;
      const shake = g.wrongUntil > now || (g.state === "wait" && ratio(g) < 0.15) ? Math.round(Math.sin(now / 40)) : 0;
      ctx.save();
      ctx.translate(Math.round(g.x + shake), FEET_Y - h - bob);
      if (g.state === "leave") ctx.scale(-1, 1);
      ctx.drawImage(c, -w / 2, 0, w, h);
      ctx.restore();
    }

    const barColor = (r) => (r > PAY.tipOver ? "#7fae5a" : r > PAY.lateUnder ? "#e0b24f" : "#d0574a");

    // 기다림 막대
    function patienceBar(x, y, w, r) {
      D.rect(x, y, w, 3, "#e4ded6");
      D.rect(x, y, Math.round(w * r), 3, barColor(r));
    }

    function drawOrderBubble(g) {
      const headY = FEET_Y - GUEST_H;
      if (g.state === "leave") {
        if (g.mood) drawMood(g.mood, g.x, headY - 1);
        return;
      }
      if (g.state !== "wait") return;
      const o = orderOf(g);
      const [bw, ih] = def.orderSize(o);
      const bh = ih + 9, bx = Math.round(g.x - bw / 2), by = Math.max(1, headY - bh - 5); // 화면 위로 넘치지 않게
      D.bubble(bx, by, bw, bh);
      def.drawOrder(D, o, bx, by + 2, bw);
      patienceBar(bx + 3, by + bh - 5, bw - 6, ratio(g));
    }

    // 나갈 때 표정 (카페 그림을 씀)
    function drawMood(mood, cx, by) {
      if (D.img(`img/cafe/${mood === "happy" ? "heart" : "angry"}.png`, cx, by)) return;
      D.text(mood === "happy" ? "♥" : "!", cx, by - 6, mood === "happy" ? "#d0574a" : "#c0463a", 10);
    }

    // 화면 옆 탭 (다른 화면으로 가기). alert면 빨갛게 깜빡임
    function navTab(n, label, arrow, alert, now) {
      const blink = alert && Math.floor(now / 350) % 2;
      D.roundRect(n.x + 0.5, n.y + 0.5, n.w - 1, n.h - 1, 6);
      ctx.fillStyle = blink ? "rgba(236, 160, 150, 0.96)" : "rgba(255, 250, 240, 0.94)";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#7a5034";
      ctx.stroke();
      ctx.fillStyle = "#7a5034";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 8px system-ui, sans-serif";
      const cx = n.x + n.w / 2;
      ctx.fillText(arrow, cx, n.y + 9);
      [...label].forEach((ch, i) => ctx.fillText(ch, cx, n.y + 21 + i * 10));
    }

    function drawOrderZone(now) {
      def.drawBg(D);
      const guests = rt.guests.slice().sort((a, b) => a.x - b.x);
      guests.forEach((g) => drawGuest(g, now));
      def.drawCounterTop(D);
      guests.forEach((g) => drawOrderBubble(g));
      def.drawCounter(D, now);
      for (const f of rt.floats) {
        const t = (now - f.t0) / 1400;
        ctx.globalAlpha = 1 - t * t;
        D.text(f.text, f.x, f.y - t * 14, f.color);
        ctx.globalAlpha = 1;
      }
      navTab(NAV.order, def.zones.station, "▶", false, now);
    }

    function drawStationZone(now) {
      ctx.save();
      ctx.scale(U, U);
      def.drawStation(D, now);
      ctx.restore();
      // 주문서: 손님 자리 순서대로 (도트 크기 그대로)
      const list = [];
      let hurry = false;
      SPOTS.forEach((_, i) => {
        const g = rt.guests.find((x) => x.spot === i && x.state === "wait");
        if (!g) return;
        const r = ratio(g);
        if (r < PAY.lateUnder) hurry = true;
        list.push({ spot: i, order: orderOf(g), ratio: r, shake: r < 0.15 ? Math.round(Math.sin(now / 40)) : 0, barColor: barColor(r) });
      });
      def.drawTickets(D, list, now);
      navTab(NAV.station, def.zones.order, "◀", hurry, now);
    }

    // 영업 시작 알림 (처음 잠깐)
    function drawBanner(now) {
      if (now >= 1400) return;
      ctx.globalAlpha = now < 1000 ? 1 : 1 - (now - 1000) / 400;
      D.roundRect(W / 2 - 40, 50, 80, 20, 10);
      ctx.fillStyle = "rgba(255, 250, 240, 0.96)"; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = "#7a5034"; ctx.stroke();
      ctx.font = "bold 10px system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "#7a5034";
      ctx.fillText("영업 시작!", W / 2, 60.5);
      ctx.globalAlpha = 1;
    }

    // 게임 오버 (마감 전 잠깐): 화면을 어둡게 하고, 글자가 왼쪽부터 하나씩 위로 튀어 오름
    function drawGameOver(now) {
      const t = now - rt.overStart;
      ctx.fillStyle = `rgba(58, 42, 36, ${Math.min(0.35, t / 600)})`;
      ctx.fillRect(0, 0, W, H);
      D.roundRect(W / 2 - 64, 76, 128, 44, 12);
      ctx.fillStyle = "rgba(255, 250, 240, 0.97)"; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = "#c0463a"; ctx.stroke();
      const chars = [...OVER_TEXT];
      ctx.font = "bold 15px system-ui, sans-serif";
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      const widths = chars.map((c) => ctx.measureText(c).width);
      let x = W / 2 - widths.reduce((a, b) => a + b, 0) / 2;
      chars.forEach((c, i) => {
        const k = ((t - i * 60) % 900) / 300;
        const lift = t >= i * 60 && k < 1 ? Math.sin(k * Math.PI) * 5 : 0;
        ctx.fillStyle = "#c0463a";
        ctx.fillText(c, x, 94 - lift);
        x += widths[i];
      });
      ctx.textAlign = "center";
      ctx.fillStyle = "#7a5034";
      ctx.font = "bold 7px system-ui, sans-serif";
      ctx.fillText(`실수 ${rt.strikes}번`, W / 2, 111);
    }

    function draw() {
      const now = rt.t;
      ctx.setTransform(PX, 0, 0, PX, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, W, H);
      // 화면 옮기는 중이면 두 화면을 옆으로 밀며 그림 (주문 화면이 왼쪽, 만드는 화면이 오른쪽)
      let cam = rt.zone === "station" ? 1 : 0;
      if (rt.slide) {
        const t = Math.min(1, (now - rt.slide.t0) / SLIDE_MS);
        const e = 1 - (1 - t) * (1 - t);
        const from = rt.slide.from === "station" ? 1 : 0;
        cam = from + (cam - from) * e;
      }
      if (cam < 1) {
        ctx.save(); ctx.translate(Math.round(-cam * W), 0);
        drawOrderZone(now);
        if (hover && rt.zone === "order" && hover.id !== "guest" && !rt.slide) D.highlight(hover);
        ctx.restore();
      }
      if (cam > 0) {
        ctx.save(); ctx.translate(Math.round((1 - cam) * W), 0);
        drawStationZone(now);
        if (hover && rt.zone === "station" && !rt.slide) D.highlight(hover);
        ctx.restore();
      }
      const tip = rt.tipUntil > now ? rt.tip : hover ? hover.name : "";
      if (tip) D.text(tip, W / 2, H - 5, "#5a4636");
      drawBanner(now);
      if (rt.overAt) drawGameOver(now);
    }

    // 창 제목줄: 매출, 남은 시간(마지막 10초는 빨갛게), 남은 실수, 난이도, 일시정지 버튼
    let hudText = "";
    function updateHud(force) {
      const left = Math.max(0, Math.ceil((rt.endAt - rt.t) / 1000));
      const key = `${rt.sales}|${left}|${rt.strikes}|${!!rt.paused}`;
      if (key === hudText && !force) return;
      hudText = key;
      statusEl.innerHTML = `<span class="cafe-hud"><i class="coin"></i>${rt.sales}</span>`
        + `<span class="cafe-hud${left <= 10 ? " hurry" : ""}">남은 ${left}초</span>`
        + `<span class="cafe-hud lives" title="실수할 수 있는 횟수">${"♥".repeat(Math.max(0, mode().lives - rt.strikes))}${"♡".repeat(Math.min(rt.strikes, mode().lives))}</span>`
        + (mode().id === "hard" ? `<span class="cafe-hud hard">${mode().name}</span>` : "");
      const b = el("button", "tycoon-pause-btn", rt.paused ? "계속" : "일시정지");
      b.type = "button";
      b.addEventListener("click", () => (rt && rt.paused ? resume() : pause(false)));
      statusEl.append(b);
    }

    // ---- 시작과 끝 ----
    function startRound() {
      if (visiting || sideMode()) return;
      if (frameId) win().cancelAnimationFrame(frameId);
      hudText = "";
      rt = newRound();
      rt.station = def.initStation(game);
      view = "play";
      render();
      frame();
    }

    // 영업을 마치고 코인 받기 (난이도마다 하루 상한까지). 한 판에 한 번만
    function finish() {
      if (!rt) return;
      if (frameId) win().cancelAnimationFrame(frameId);
      frameId = null;
      const r = rt;
      rt = null;
      const d = data(), m = mode();
      const coins = Math.max(0, Math.min(r.sales, m.dailyMax - todayCoins(m.id)));
      d.daily.coins[m.id] = todayCoins(m.id) + coins;
      d.served += r.served;
      const best = r.sales > d.best;
      if (best) d.best = r.sales;
      lastResult = { sales: r.sales, served: r.served, missed: r.missed, coins, best, mode: m.name, dailyMax: m.dailyMax,
        over: !!r.overAt, strikes: r.strikes, lives: m.lives };
      if (coins) {
        save.coins += coins;
        updateCoins(coins);
      }
      Save.save(save);
      view = "result";
      hover = null;
      render();
    }

    // ---- HTML 화면 (영업 전, 결과) ----
    function render() {
      body.innerHTML = "";
      canvas = null;
      pauseBox = null;
      if (view === "play") return renderPlay();
      statusEl.textContent = "";
      if (view === "result") return renderResult();
      renderLobby();
    }

    function stats() {
      const d = data();
      const row = el("div", "cafe-stats");
      row.append(
        ...def.modes.map((m) => el("span", "", `오늘 ${m.name} 코인 ${todayCoins(m.id)}/${m.dailyMax}`)),
        el("span", "", `최고 매출 ${d.best}`),
        el("span", "", `누적 손님 ${d.served}`),
      );
      return row;
    }

    // 영업 전·결과 화면 위쪽의 가게 그림 띠
    function hero(title) {
      const h = el("div", `cafe-hero tycoon-hero tycoon-hero-${def.id}`);
      if (title) h.append(el("span", "cafe-hero-title", title));
      return h;
    }

    // 난이도 고르기 (계정에 저장)
    function modePicker() {
      const wrap = el("div", "cafe-modes");
      for (const m of def.modes) {
        const sec = def.patience ? def.patience(data(), m) : m.patience;
        const b = el("button", m.id === data().mode ? "active" : "", `${m.name} · 손님 ${Math.round(sec * 10) / 10}초 · 팁 +${m.tip}`);
        b.type = "button";
        b.addEventListener("click", () => {
          if (data().mode === m.id) return;
          data().mode = m.id;
          Save.save(save);
          render();
        });
        wrap.append(b);
      }
      return wrap;
    }

    function renderLobby() {
      const intro = el("p", "cafe-text", def.intro(game));
      const start = el("button", "primary cafe-start", "영업 시작");
      start.type = "button";
      start.addEventListener("click", startRound);
      if (todayCoins(mode().id) >= mode().dailyMax) {
        const other = def.modes.find((m) => todayCoins(m.id) < m.dailyMax);
        intro.textContent = other
          ? `오늘 ${mode().name} 난이도로 받을 수 있는 코인은 다 받았어요. ${other.name} 난이도로 받거나, 영업은 계속 연습할 수 있어요.`
          : `오늘 받을 수 있는 ${def.name} 코인은 다 받았어요. 영업은 계속 연습할 수 있어요.`;
      }
      body.append(hero(), intro, modePicker(), start, stats(), def.menuBoard(game), el("h3", "cafe-sub", "가게 늘리기"));
      const list = el("div", "cafe-shop");
      const d = data();
      for (const x of def.unlocks || []) {
        list.append(shopRow(def.shopIcon("unlock", x.id, 0), x.name, x.desc, unlocked(x.id) ? null : x.price, () => d.menu.push(x.id)));
      }
      for (const u of def.upgrades || []) {
        const lv = level(u.id);
        const max = lv >= u.prices.length;
        const multi = u.prices.length > 1;
        const name = multi ? `${u.name} (지금 ${lv + 1}단계)` : u.name;
        const desc = multi && !max ? `${u.desc} · ${lv + 2}단계로 올리기` : u.desc;
        list.append(shopRow(def.shopIcon("upgrade", u.id, Math.min(lv + 1, u.prices.length)), name, desc, max ? null : u.prices[lv], () => {
          d[u.id] = lv + 1;
        }));
      }
      body.append(list);
    }

    // 사기: 코인을 내고 산 것을 저장. 코인이 모자라면 버튼이 꺼짐
    function shopRow(pic, name, desc, price, buy) {
      const row = el("div", "cafe-item");
      const icon = el("div", "cafe-item-pic");
      icon.append(pic);
      const info = el("div", "cafe-item-info");
      info.append(el("strong", "", name), el("span", "", desc));
      const btn = el("button", "", price == null ? "보유" : "");
      btn.type = "button";
      if (price == null) btn.disabled = true;
      else {
        btn.innerHTML = `<i class="coin"></i>${price}`;
        btn.disabled = save.coins < price;
        btn.addEventListener("click", () => {
          if (save.coins < price || rt) return;
          save.coins -= price;
          buy();
          updateCoins();
          Save.save(save);
          render();
        });
      }
      row.append(icon, info, btn);
      return row;
    }

    function renderPlay() {
      const wrap = el("div", "cafe-scene");
      canvas = el("canvas", "cafe-canvas");
      canvas.width = W * PX;
      canvas.height = H * PX;
      ctx = canvas.getContext("2d");
      canvas.addEventListener("pointerdown", (e) => {
        if (!rt) return;
        e.preventDefault();
        canvas.focus({ preventScroll: true });
        const h = hit(...toLocal(e), e.pointerType === "mouse" ? 0 : 8);
        if (h) h.act();
      });
      canvas.addEventListener("pointermove", (e) => {
        if (!rt) return;
        hover = e.pointerType === "mouse" ? hit(...toLocal(e)) : null;
        canvas.style.cursor = hover ? "pointer" : "default";
      });
      canvas.addEventListener("pointerleave", () => { hover = null; });
      // 키보드: ← → 로 화면 옮기기, 스페이스로 일시정지 (캔버스를 누른 뒤)
      canvas.tabIndex = 0;
      canvas.addEventListener("keydown", (e) => {
        if (!rt) return;
        if (!rt.paused && !rt.overAt && !rt.slide && def.onKey && def.onKey(game, e)) { e.preventDefault(); e.stopPropagation(); return; }
        if (e.key === "ArrowRight") goZone("station");
        else if (e.key === "ArrowLeft") goZone("order");
        else if (e.code === "Space") (rt.paused ? resume() : pause(false));
        else return;
        e.preventDefault();
        e.stopPropagation();
      });
      // 일시정지 가림막
      pauseBox = el("div", "tycoon-pause");
      pauseBox.hidden = true;
      const go = el("button", "primary", "계속하기");
      go.type = "button";
      go.addEventListener("click", resume);
      pauseBox.append(el("strong", "", "일시정지"), el("p", "tycoon-pause-why"), go);
      wrap.append(canvas, pauseBox);
      body.append(wrap, def.playHelp(game));
    }

    function renderResult() {
      const r = lastResult;
      body.append(hero(r.over ? OVER_TEXT : r.best && r.sales ? "최고 매출 달성!" : "오늘 영업 끝"));
      const box = el("div", "cafe-result");
      const dl = el("dl", "cafe-result-list");
      for (const [k, v] of [["난이도", r.mode], ["매출", r.sales], ["손님", `${r.served}명`], ["놓친 손님", `${r.missed}명`], ["실수", `${r.strikes}/${r.lives}`], ["받은 코인", r.coins]]) {
        dl.append(el("dt", "", k), el("dd", "", String(v)));
      }
      box.append(dl);
      if (r.over) box.append(el("p", "cafe-note", `실수가 ${r.lives}번 쌓여서 영업을 일찍 마쳤어요. 그때까지의 매출은 받아요.`));
      if (r.coins < r.sales) box.append(el("p", "cafe-note", `${r.mode} 난이도 ${def.name} 코인은 하루 ${r.dailyMax}까지 받을 수 있어요.`));
      const row = el("div", "cafe-actions");
      const lobby = el("button", "", "가게로");
      lobby.type = "button";
      lobby.addEventListener("click", () => { view = "lobby"; render(); });
      const again = el("button", "primary", "다시 영업");
      again.type = "button";
      again.addEventListener("click", startRound);
      row.append(lobby, again);
      box.append(row);
      body.append(box);
    }

    // ---- 창 열기/닫기 ----
    // 세로 보기(세로 창)에서는 화면 비율이 맞지 않아 열지 않음
    const sideMode = () => app.ownerDocument.body.classList.contains("side-mode");

    function open() {
      if (visiting || sideMode()) return;
      if (editing) setEditing(false);
      closeShop();
      if (typeof Focus !== "undefined") Focus.close();
      if (typeof Friends !== "undefined") Friends.close();
      if (typeof Minigames !== "undefined") Minigames.closeAll();
      panel.hidden = false;
      if (!rt) { view = view === "play" ? "lobby" : view; render(); }
    }

    // 닫으면 영업 중이던 판은 그때까지의 매출로 마감
    function close() {
      if (rt) finish();
      if (view === "result") view = "lobby";
      panel.hidden = true;
    }

    openBtn.addEventListener("click", () => (panel.hidden ? open() : close()));
    $(`${def.id}-close`).addEventListener("click", close);

    // 테스트용: 게임 시계를 ms만큼 바로 흘림 (STEP_MS씩 나눠서)
    function tick(ms) {
      while (rt && ms > 0) {
        const s = Math.min(STEP_MS, ms);
        if (!rt.paused) advance(s);
        ms -= s;
      }
      if (rt) { updateHud(); draw(); }
    }

    // 테스트용 (tests/bungeoppang.js): round, tick, freeze, hotspots
    return { open, close, pause, resume, data, game, round: () => rt, tick, freeze: (on) => { frozen = !!on; }, hotspots: () => (rt ? hotspots() : []) };
  }

  return { create, makeDraw, kstDay, load: img, W, H, U };
})();
