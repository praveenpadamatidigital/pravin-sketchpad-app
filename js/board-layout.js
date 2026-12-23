/*
 * board-layout.js
 * One job: decide how much of the screen the board gets. One "Menu" button opens and closes all the menus, on every device.
 *
 *   Phone            the board fills the whole screen; the menu starts closed and opens over the board. Pan, Draw and
 *                    Fit float beside the Menu button, because they are used most.
 *   Laptop, tablet   looks as it always did, with the menu open. Closing it gives the board the whole window. The choice is
 *                    remembered on that device.
 *
 * The device is recognised by its screen and touch; there is no mode to switch by hand.
 * No menu is copied or removed: every button keeps working, and a button added to the page later needs nothing here.
 *
 * TO CHANGE IT: CLOSES_MENU lists the buttons that also close the phone menu, because you need to see the board after them.
 */
(function () {
  "use strict";

  const PHONE_WIDTH = 600; // the short side of a phone screen, in CSS pixels, is always below this
  const REMEMBER = "sketchpad_menu_closed_v1";
  const CLOSES_MENU = "#modeSegmented button, #shapesPop [data-shape], #zoomFitBtn, #cloudIconsBtn, #fullScreenBtn, #tplBlankBtn, #tplRevealBtn, #newPageBtn, .related-chip";

  const $ = id => document.getElementById(id);
  const root = document.documentElement, app = document.querySelector(".app"), modes = $("modeSegmented");
  const header = document.querySelector(".header"), toolbar = document.querySelector(".toolbar"), pageBar = $("pageTabsBar");
  const isPhone = window.matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < PHONE_WIDTH;

  const TOP = "env(safe-area-inset-top,0px)";
  const style = document.createElement("style");
  style.textContent =
    // the board fills the window: always on a phone, elsewhere while the menu is closed (class "board-only")
    ".board-only .app{position:relative;height:100dvh;min-height:0;overflow:hidden;padding:0}" +
    ".board-only .board-wrap:not(.fullscreen){flex:1 1 0;height:auto !important;min-height:0;border:0;border-radius:0}" +
    `.float-bar{display:none;position:absolute;z-index:35;top:calc(8px + ${TOP});left:calc(8px + env(safe-area-inset-left,0px));gap:6px}` +
    ".board-only .float-bar{display:flex}.float-bar .btn{min-height:44px;padding:4px 14px;font-size:14px;font-weight:600;white-space:nowrap;box-shadow:0 2px 10px rgba(0,0,0,.35)}" +
    ".float-bar .btn.on{background:var(--fill-primary);color:var(--text-on-primary);border-color:transparent}" +
    "h1 #menuBtn{margin-left:10px;padding:2px 10px;font-size:12px;vertical-align:middle}" +
    ".board-only:has(.icon-picker-panel.open) .float-bar{display:none}" + // the icon list has its own close button
    ".board-only:has(#liveSyncPill.offline) #menuBtn{border-color:#dc2626}" + // the "Live Sync" light is inside the menu
    // laptop with the menu closed: the label field floats, and only while a shape is selected
    "html.board-only:not(.phone) :is(.header,.toolbar,.page-tabs-bar,.tip){display:none}" +
    "html.board-only:not(.phone) .label-row{position:absolute;z-index:35;top:8px;left:120px;right:24px;max-width:560px;margin:0}" +
    "html.board-only:not(.phone) .label-row:has(#mainLabelInput:disabled){display:none}" +
    // phone: the menu is a panel over the board, with buttons big enough for a finger
    `.menu-panel{position:absolute;z-index:1100;left:6px;right:6px;top:calc(60px + ${TOP});max-height:calc(100% - 148px);` +
    "overflow-y:auto;padding:10px;border-radius:12px;border:1px solid var(--border-strong);background:var(--bg-base);box-shadow:0 12px 36px rgba(0,0,0,.6)}" +
    ".menu-panel[hidden]{display:none}.menu-panel .page-tabs-bar{max-height:none;margin-bottom:10px}.float-bar.open{z-index:1100}" +
    ".menu-panel :is(button,select,.btn,.toggle-pill,.pg-cmd-input,.pg-doc,.related-chip):not(.swatch){min-height:44px}.menu-panel .swatch{width:36px;height:36px}" +
    ".menu-panel .pg-doc{display:inline-flex;align-items:center}.menu-panel .toolbar{gap:8px}" +
    ".phone .ctx-btn{min-height:44px}.phone #tallerBtn{display:none}"; // "Taller": the board already has all the height
  document.head.appendChild(style);

  const bar = document.createElement("div"), menuBtn = document.createElement("button");
  bar.className = "float-bar";
  menuBtn.type = "button";
  menuBtn.className = "btn";
  menuBtn.id = "menuBtn";
  bar.append(menuBtn);
  app.prepend(bar);

  function label(open, openText) {
    menuBtn.textContent = open ? openText : "\u2630 Menu";
    menuBtn.title = open ? "Fold the menus away and give the board the room" : "Show the menus";
    menuBtn.setAttribute("aria-expanded", String(open));
  }

  // ---------- Keep the drawing in view when the board changes size (phone turned, full screen, menu folded) ----------
  // A view the user chose by moving or zooming stays theirs, unless nothing of the drawing would be left on screen.
  let viewMoved = false, fitted = false;
  const moved = () => { viewMoved = true; fitted = false; };
  ["pointerdown", "wheel"].forEach(type => $("sketchCanvas").addEventListener(type, moved, { passive: true }));
  ["zoomInBtn", "zoomOutBtn", "zoomResetBtn"].forEach(id => $(id).addEventListener("click", moved));
  $("zoomFitBtn").addEventListener("click", () => { viewMoved = false; fitted = true; });
  $("pageSelect").addEventListener("change", () => { viewMoved = fitted = false; });
  $("fsFitBtn").addEventListener("click", () => $("zoomFitBtn").click());
  let size = "", timer = null;
  new ResizeObserver(() => {
    const r = $("boardWrap").getBoundingClientRect(), now = Math.round(r.width) + "x" + Math.round(r.height);
    if (now === size) return;
    const first = !size;
    size = now;
    if (first) return; // the page is still opening; the app arranges it by itself
    arrange();
  }).observe($("boardWrap"));
  function arrange() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const view = window.__sketchpadView;
      if (fitted) view.fit(); else if (!viewMoved) view.open(); else if (view.nothingVisible()) view.fit();
    }, 120); // after the app has measured the board
  }
  // On a phone, Full screen does not change the size of the board, only the buttons over it.
  ["fullScreenBtn", "fsExitBtn", "qtFsBtn"].forEach(id => $(id).addEventListener("click", arrange));

  if (isPhone) phone(); else laptop();

  // ---------- Laptop and tablet ----------
  function laptop() {
    let closed = false;
    try { closed = localStorage.getItem(REMEMBER) === "1"; } catch (_) {}
    const show = () => {
      root.classList.toggle("board-only", closed);
      (closed ? bar : header.querySelector("h1")).append(menuBtn); // beside the title, or floating when the menu is folded away
      label(!closed, "\u2630 Hide menu");
    };
    menuBtn.addEventListener("click", () => {
      closed = !closed;
      try { localStorage.setItem(REMEMBER, closed ? "1" : "0"); } catch (_) {}
      show();
    });
    show();
  }

  // ---------- Phone ----------
  function phone() {
    root.classList.add("phone", "board-only");
    const menu = document.createElement("div");
    menu.className = "menu-panel";
    menu.id = "menuPanel";
    bar.insertAdjacentHTML("beforeend",
      '<button type="button" class="btn" data-float-mode="pan" title="One finger moves the board">Pan</button>' +
      '<button type="button" class="btn" data-float-mode="draw" title="One finger draws">Draw</button>' +
      '<button type="button" class="btn" id="floatFitBtn" title="Show the whole drawing">Fit</button>');
    bar.after(menu);
    menu.append(pageBar, header, toolbar); // the page list first

    function showMenu(open) {
      menu.hidden = !open;
      label(open, "\u2715 Close");
      menuBtn.classList.toggle("on", open);
      bar.classList.toggle("open", open);
    }
    showMenu(false);
    menuBtn.addEventListener("click", () => showMenu(menu.hidden));
    window.matchMedia("(orientation: portrait)").addEventListener("change", () => showMenu(false));
    $("boardWrap").addEventListener("pointerdown", () => showMenu(false), true);
    document.addEventListener("click", e => { if (e.target.closest && e.target.closest(CLOSES_MENU)) showMenu(false); });

    // Pan and Draw press the real buttons, so there is only one place in the app that knows the current tool.
    const tools = bar.querySelectorAll("[data-float-mode]");
    tools.forEach(b => b.addEventListener("click", () => modes.querySelector(`[data-mode="${b.dataset.floatMode}"]`).click()));
    $("floatFitBtn").addEventListener("click", () => $("zoomFitBtn").click());
    function showTool() {
      const active = modes.querySelector(".active");
      tools.forEach(b => b.classList.toggle("on", !!active && active.dataset.mode === b.dataset.floatMode));
    }
    new MutationObserver(showTool).observe(modes, { subtree: true, attributes: true, attributeFilter: ["class"] });
    showTool();

    $("pageSelect").addEventListener("change", () => showMenu(false));
  }
})();
