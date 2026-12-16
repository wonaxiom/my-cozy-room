// =============================================================
// menu.js — 아래 메뉴 버튼
// [☰ 메뉴]를 누르면 기능 목록(집중, 미니게임, 상점, 꾸미기, 세로 창)이 버튼 위로 올라옵니다.
// 항목을 고르거나, 바깥을 누르거나, Esc를 누르면 닫힙니다.
// 각 항목이 하는 일은 원래 파일(focus.js, game-shop.js 등)에 그대로 있고, 여기서는 열고 닫기만 합니다.
// =============================================================

const Menu = (() => {
  // 방 화면(app)이 세로 창으로 옮겨져 있어도 찾을 수 있게
  const $ = (id) => document.getElementById(id) || app.querySelector("#" + id);
  const btn = $("menu-btn");
  const list = $("menu-list");
  let doc = null; // 열려 있는 동안 바깥 누르기를 살피는 문서 (세로 창이면 그 창의 문서)

  const items = () => [...list.querySelectorAll("button")].filter((b) => !b.hidden && b.offsetParent);

  function onOutside(e) {
    if (!btn.parentElement.contains(e.target)) close();
  }

  function onKey(e) {
    if (e.key === "Escape") { e.stopPropagation(); close(); btn.focus(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    // 위아래 화살표로 항목 옮겨 다니기
    e.preventDefault();
    const all = items();
    const i = all.indexOf(btn.ownerDocument.activeElement);
    const next = e.key === "ArrowDown" ? (i + 1) % all.length : (i - 1 + all.length) % all.length;
    all[next]?.focus();
  }

  function open() {
    list.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    btn.classList.add("open");
    doc = btn.ownerDocument;
    doc.addEventListener("pointerdown", onOutside, true);
    list.addEventListener("keydown", onKey);
    btn.addEventListener("keydown", onKey);
  }

  function close() {
    if (list.hidden) return;
    list.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    btn.classList.remove("open");
    if (doc) doc.removeEventListener("pointerdown", onOutside, true);
    list.removeEventListener("keydown", onKey);
    btn.removeEventListener("keydown", onKey);
    doc = null;
  }

  btn.addEventListener("click", () => (list.hidden ? open() : close()));
  // 항목을 누르면 그 기능이 먼저 실행되고 메뉴는 닫힘
  list.addEventListener("click", (e) => { if (e.target.closest("button")) close(); });

  // 꾸미기 중에는 아래 꾸미기 칸의 [완료]로 끝냄 (메뉴를 다시 열지 않아도 되게)
  $("edit-done").addEventListener("click", () => $("edit-btn").click());

  return { open, close };
})();
