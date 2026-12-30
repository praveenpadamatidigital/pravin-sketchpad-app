/*
 * practice-test.js
 * One job: the "Test me" button and its screen over the whiteboard.
 * It tests the page that is open, with the questions kept in that page's notes.
 * Two views: full screen (notes hidden, always used for exams) and side by side with the drawing,
 * where a wrong answer moves the board to the sticky note to read again.
 * It reads through /api/page-doc, which both the laptop server and the cloud mode answer,
 * only when the button is tapped, and it never writes anything.
 * Rules of the question format: practice-test-core.js.
 */
(function () {
  "use strict";
  const Core = window.PracticeTestCore;
  const pageSelect = document.getElementById("pageSelect");
  if (!Core || !pageSelect) return;
  let timer = null; // exam clock

  const style = document.createElement("style");
  // Colours come from the board's Theme menu variables, so the test follows the theme.
  style.textContent = `
    .pt{border:0;padding:0;margin:0;width:100%;max-width:100%;height:100%;max-height:100%;background:var(--bg-base);color:var(--text-primary);font:17px/1.45 system-ui,sans-serif;overflow:auto}
    .pt main{max-width:640px;margin:0 auto;padding:16px 16px 40px}
    .pt h2{font-size:1.4rem;margin:4px 0 12px}
    .pt button{font:inherit;cursor:pointer;border:1px solid var(--border-default);border-radius:10px;background:var(--bg-card);color:var(--text-primary);padding:12px 14px}
    .pt button:disabled{cursor:default;opacity:1}
    .pt header{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;color:var(--text-secondary)}
    .pt .go{display:block;width:100%;margin-top:12px;background:var(--fill-primary);border-color:var(--fill-primary);color:var(--text-on-primary)}
    .pt .topics{display:flex;flex-wrap:wrap;gap:8px}
    .pt .topics button[aria-pressed=true]{background:var(--fill-primary);color:var(--text-on-primary)}
    .pt .ask{font-size:1.15rem;font-weight:600}
    .pt .sequence{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
    .pt .sequence span{width:62px;height:62px;display:flex;align-items:center;justify-content:center}
    .pt .sequence .unknown{border:2px dashed var(--border-strong);font-size:1.6rem}
    .pt .choices{display:grid;gap:8px}
    .pt .shapes{grid-template-columns:1fr 1fr}
    .pt .choice{display:flex;align-items:center;gap:12px;text-align:left}
    .pt .shapes .choice span{width:76px;height:76px}
    .pt .chosen{border:3px solid var(--accent)}
    .pt .choice.right{background:rgba(34,197,94,.2);border:3px solid #16a34a}
    .pt .choice.wrong{background:rgba(239,68,68,.2);border:3px solid #dc2626}
    .pt .why{margin-top:14px;padding:12px 14px;background:var(--fill-secondary);border-left:4px solid var(--accent);border-radius:6px}
    .pt nav{display:flex;gap:8px;margin-top:14px}
    .pt nav button{flex:1;margin:0}
    .pt nav button:disabled{opacity:.4}
    .pt.side{position:fixed;inset:0 0 0 auto;width:min(440px,45vw);border-left:3px solid var(--accent);z-index:100000}
    body.pt-side{padding-right:min(440px,45vw);box-sizing:border-box}
    @media (orientation:portrait){
      .pt.side{inset:auto 0 0 0;width:100%;height:55vh;border-left:0;border-top:3px solid var(--accent)}
      body.pt-side{padding-right:0}
    }`;
  document.head.appendChild(style);

  /** @returns {HTMLElement} element with properties and children */
  function el(tag, props = {}, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }

  /** @returns {HTMLButtonElement} button that runs `onclick` */
  function button(text, onclick, className = "") {
    return el("button", { type: "button", textContent: text, onclick, className });
  }

  const main = el("main");
  const dialog = el("dialog", { className: "pt" }, main);
  dialog.setAttribute("aria-label", "Practice test");
  // Keys typed in the test must not reach the board's shortcuts (delete, q, v...).
  for (const type of ["keydown", "keyup"]) dialog.addEventListener(type, e => e.stopPropagation());
  let side = false; // side by side with the drawing
  dialog.addEventListener("close", () => {
    if (dialog.open) return; // only switching the view
    clearInterval(timer);
    fitApp();
    restoreBoard();
  });
  document.body.appendChild(dialog);

  const openButton = button("\u{1F4DD} Test me", open, "btn");
  openButton.id = "practiceTestBtn";
  openButton.title = "Test yourself on this page";
  pageSelect.parentNode.insertBefore(openButton, pageSelect.nextSibling);

  /** Puts a screen in the dialog. */
  function show(...nodes) {
    main.replaceChildren(...nodes);
    dialog.scrollTop = 0;
  }

  /** Makes room for the test beside the drawing, and lets the board redraw at its new size. */
  function fitApp() {
    document.body.classList.toggle("pt-side", dialog.open && side);
    window.dispatchEvent(new Event("resize"));
  }

  /** Opens the dialog in one of the two views. Side by side leaves the board usable. */
  function setView(beside) {
    side = beside;
    if (dialog.open) dialog.close();
    dialog.classList.toggle("side", side);
    if (side) dialog.show(); else dialog.showModal();
    if (!side) restoreBoard();
    fitApp();
  }

  let savedView = null; // where the board was before the test moved it

  /** Lights up the sticky note whose text starts with this number, in the part of the board the test leaves free. */
  function showNote(number) {
    const board = window.__sketchpadTour;
    if (!board || !number) return;
    const starts = new RegExp("^\\s*" + String(number).replace(/\D/g, "") + "(?![\\d]|\\.\\d)");
    const note = board.items().find(it => starts.test(it.label || it.text || ""));
    if (!note) return;
    savedView = savedView || board.saveView();
    const pane = dialog.getBoundingClientRect();
    board.highlight([note.id], { right: pane.left > 0 ? pane.left : window.innerWidth, bottom: pane.top > 0 ? pane.top : window.innerHeight });
  }

  /** Removes the light and puts the board back where it was. */
  function restoreBoard() {
    const board = window.__sketchpadTour;
    if (!board || !savedView) return;
    board.highlight([], { right: window.innerWidth, bottom: window.innerHeight });
    board.restoreView(savedView);
    savedView = null;
  }

  /** @returns {HTMLElement} top line with a Close button */
  function header(left) {
    return el("header", {}, el("span", { textContent: left }), button("Close", () => dialog.close()));
  }

  /** Opens the screen and reads the questions from the notes of the open page. */
  async function open() {
    const id = pageSelect.value;
    const name = (pageSelect.selectedOptions[0] || {}).textContent || id;
    setView(false);
    show(header(name), el("p", { textContent: "Loading questions..." }));
    try {
      const res = await fetch("/api/page-doc?page=" + encodeURIComponent(id), { cache: "no-store" });
      if (!res.ok) throw new Error("The notes could not be read (HTTP " + res.status + ").");
      startCard(Core.parseQuiz((await res.json()).content));
    } catch (e) {
      show(header(name), el("p", { textContent: e.message }));
    }
  }

  /** Start card: choose the topic and the mode. */
  function startCard(quiz) {
    clearInterval(timer);
    let topic = "";
    const names = [...new Set(quiz.questions.map(q => q.topic))];
    const picks = ["", ...names].map(name => {
      const b = button(name || "All topics", () => {
        topic = name;
        picks.forEach(x => x.setAttribute("aria-pressed", String(x === b)));
      });
      b.setAttribute("aria-pressed", String(!name));
      return b;
    });
    const go = exam => () => begin(quiz, quiz.questions.filter(q => !topic || q.topic === topic), exam);
    show(header("Practice test"), el("h2", { textContent: quiz.title }),
      el("p", { textContent: `${quiz.questions.length} questions.` + (quiz.skipped ? ` ${quiz.skipped} incomplete ones are left out.` : "") }),
      el("div", { className: "topics" }, ...picks),
      button("Practice: check each answer", go(false), "go"),
      button(`Exam: timed, ${quiz.secondsPerQuestion} seconds a question`, go(true), "go"));
  }

  /** Starts a run over the given questions. */
  function begin(quiz, questions, exam) {
    clearInterval(timer);
    if (exam && side) setView(false); // an exam hides the notes
    const run = Object.assign(Core.start(questions), { quiz, exam, endsAt: 0 });
    if (exam) {
      run.endsAt = Date.now() + questions.length * quiz.secondsPerQuestion * 1000;
      timer = setInterval(() => tick(run), 250);
    }
    question(run);
  }

  /** Updates the clock and ends the exam at zero. */
  function tick(run) {
    const left = Math.max(0, Math.ceil((run.endsAt - Date.now()) / 1000));
    const clock = main.querySelector(".clock");
    if (clock) clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
    if (left === 0) result(run);
  }

  /** @returns {HTMLElement} picture or text of one choice */
  function face(q, value) {
    const span = el("span");
    if (q.shape) span.innerHTML = Core.drawShape(q.shape, value); // numbers only, see the painters
    else span.textContent = value;
    return span;
  }

  /** @returns {HTMLElement[]} question and choices; `onPick` is absent once they are locked */
  function card(item, reveal, onPick) {
    const q = item.q, all = Core.choices(q);
    const nodes = [el("p", { className: "ask", textContent: q.ask })];
    if (q.shape) nodes.push(el("div", { className: "sequence" }, ...q.frames.map(f => face(q, f)), el("span", { className: "unknown", textContent: "?" })));
    nodes.push(el("div", { className: q.shape ? "choices shapes" : "choices" }, ...item.order.map((i, pos) => {
      const b = button("", () => onPick && onPick(i), "choice");
      b.append(el("b", { textContent: String.fromCharCode(65 + pos) }), face(q, all[i].value));
      b.disabled = !onPick;
      b.setAttribute("aria-label", `${String.fromCharCode(65 + pos)}${q.shape ? "" : ": " + all[i].value}`);
      if (item.chosen === i) b.classList.add("chosen");
      if (reveal && all[i].right) b.classList.add("right");
      if (reveal && item.chosen === i && !all[i].right) b.classList.add("wrong");
      return b;
    })));
    return nodes;
  }

  /** @returns {HTMLElement} how to spot, solve and avoid the trap, and which note to read */
  function explain(item) {
    const q = item.q;
    const box = el("div", { className: "why" },
      el("strong", { textContent: item.chosen === null ? "Not answered" : Core.isRight(item) ? "\u2713 Correct" : "\u2717 Not correct" }),
      el("p", {}, el("b", { textContent: "Spot it: " }), q.spot || ""),
      el("ol", {}, ...q.steps.map(s => el("li", { textContent: s }))),
      el("p", {}, el("b", { textContent: "Watch out: " }), q.trap || ""));
    if (q.note && !Core.isRight(item)) box.append(el("p", {}, el("b", { textContent: `Read note ${q.note} on this page again.` })));
    return box;
  }

  /** One question per screen. */
  function question(run) {
    const item = run.items[run.index];
    const reveal = !run.exam && item.chosen !== null;
    const last = run.index === run.items.length - 1;
    const pick = i => {
      item.chosen = i;
      question(run);
      if (side && !run.exam && !Core.isRight(item)) showNote(item.q.note);
    };
    const move = step => () => { run.index += step; question(run); dialog.scrollTop = 0; };
    const back = button("Back", move(-1));
    back.disabled = run.index === 0;
    const scrolled = dialog.scrollTop;
    const top = header(`Question ${run.index + 1} of ${run.items.length}`);
    if (run.exam) top.insertBefore(el("b", { className: "clock" }), top.lastChild);
    else top.insertBefore(button(side ? "Full screen" : "Side by side", () => {
      setView(!side);
      question(run);
      if (side && item.chosen !== null && !Core.isRight(item)) showNote(item.q.note);
    }), top.lastChild);
    show(top, ...card(item, reveal, reveal ? null : pick), ...(reveal ? [explain(item)] : []),
      el("nav", {}, back, button(last ? "Finish" : "Next", last ? () => result(run) : move(1), "go")));
    dialog.scrollTop = scrolled;
    if (run.exam) tick(run);
  }

  /** Result card: score per topic, retry of the wrong ones, and every answer explained. */
  function result(run) {
    clearInterval(timer);
    const s = Core.score(run);
    show(header(run.quiz.title),
      el("h2", { textContent: `${s.right} of ${s.total} correct` }),
      el("ul", {}, ...Object.entries(s.topics).map(([name, t]) => el("li", { textContent: `${name}: ${t.right} of ${t.total}` }))),
      ...(s.missed.length ? [button(`Retry the ${s.missed.length} wrong ones`, () => begin(run.quiz, s.missed, false), "go")] : []),
      button("New test", () => startCard(run.quiz), "go"),
      ...run.items.flatMap((item, n) => [el("h2", { textContent: `Question ${n + 1}` }), ...card(item, true), explain(item)]));
  }

})();
