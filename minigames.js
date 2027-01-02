// =============================================================
// minigames.js — 미니게임 목록 (아래 버튼 줄의 "미니게임")
// 버튼을 누르면 미니게임 목록이 열리고, 목록에서 고른 게임의 창이 열립니다.
// 다른 창(상점·집중·친구·꾸미기·세로 보기·친구 방 구경)을 열 때는 Minigames.closeAll()로
// 목록과 열려 있는 게임을 함께 닫습니다. (영업 중이던 게임은 그때까지의 매출로 마감)
//
// 새 게임 넣기: index.html의 목록(#minigames)에 게임 버튼을 하나 넣고, 아래 MINIGAMES에 한 줄 추가
//   btn: 목록 안 게임 버튼 id (게임 파일이 이 버튼에 열기를 붙임), panel: 게임 창 id, close: 게임 창 닫기
// =============================================================

const MINIGAMES = [
  { id: "cafe", btn: "cafe-btn", panel: "cafe", close: () => typeof Cafe !== "undefined" && Cafe.close() },
  { id: "bungeoppang", btn: "bungeoppang-btn", panel: "bungeoppang", close: () => typeof Bungeoppang !== "undefined" && Bungeoppang.close() },
];

const Minigames = (() => {
  const $ = (id) => document.getElementById(id) || app.querySelector("#" + id);
  const hub = $("minigames");
  const btn = $("minigame-btn");

  const gameOpen = () => MINIGAMES.some((g) => !$(g.panel).hidden);
  // 아래 버튼은 목록이나 게임 창이 열려 있는 동안 켜진 모양
  const refresh = () => btn.classList.toggle("active", !hub.hidden || gameOpen());

  function closeHub() {
    hub.hidden = true;
    refresh();
  }

  // 목록과 게임 창을 모두 닫음
  function closeAll() {
    closeHub();
    for (const g of MINIGAMES) if (!$(g.panel).hidden) g.close();
    refresh();
  }

  function open() {
    if (visiting || app.ownerDocument.body.classList.contains("side-mode")) return;
    if (editing) setEditing(false);
    closeShop();
    if (typeof Focus !== "undefined") Focus.close();
    if (typeof Friends !== "undefined") Friends.close();
    closeAll();
    hub.hidden = false;
    refresh();
  }

  btn.addEventListener("click", () => (!hub.hidden || gameOpen() ? closeAll() : open()));
  $("minigames-close").addEventListener("click", closeHub);
  // 목록에서 게임을 고르면 목록은 닫음 (게임 창은 게임 파일이 같은 버튼으로 엶)
  for (const g of MINIGAMES) $(g.btn).addEventListener("click", closeHub);
  // 게임 창이 열리고 닫힐 때 아래 버튼 모양도 맞춤 (게임의 닫기 버튼, Esc 등)
  const watch = new MutationObserver(refresh);
  for (const g of MINIGAMES) watch.observe($(g.panel), { attributes: true, attributeFilter: ["hidden"] });

  return { open, close: closeHub, closeAll };
})();
