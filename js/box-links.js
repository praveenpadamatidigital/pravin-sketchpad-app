/*
 * box-links.js
 * One job: the "Open page" button of the selection menu opens the page named in the selected item's `link`
 * field, and a Back button returns to the page the reader came from. It never changes the board.
 *
 * A tap only selects, so drawing is never interrupted. index.html shows the button only for items with a link.
 */
(function () {
  "use strict";

  const openButton = document.getElementById("ctxOpenBtn");
  if (!openButton) return;

  const trail = []; // page ids the reader came from, the last one first to go back to

  const back = document.createElement("button");
  back.type = "button";
  back.textContent = "\u25C0 Back";
  back.hidden = true;
  back.style.cssText = "position:fixed;left:12px;bottom:18px;z-index:60;padding:12px 18px;border-radius:24px;" +
    "border:1px solid #60a5fa;background:#0f172a;color:#fff;font-size:15px;box-shadow:0 2px 10px rgba(0,0,0,.5)";
  document.body.appendChild(back);

  async function open(pageId, remember) {
    const from = window.__sketchpadLoadedPageId();
    if (!pageId || pageId === from) return;
    const opened = await window.__sketchpadOpenPage(pageId);
    if (!opened) return; // the link names a page that is not there
    if (remember && from) trail.push(from);
    back.hidden = !trail.length;
  }

  openButton.addEventListener("click", () => open(openButton.dataset.page, true));
  back.addEventListener("click", async () => {
    const to = trail.pop();
    if (to) await open(to, false);
    back.hidden = !trail.length;
  });
})();
