/*
 * practice-test-core.js
 * One job: turn the notes of a page into questions, run a test and score it.
 * No screen code here, so node can test it (tests/practice-test.test.js).
 *
 * Every page can have its own test, kept in that page's notes (.md) inside an HTML comment,
 * so the notes reader does not show the answers:
 *   <!-- practice-test
 *   { "title": "...", "secondsPerQuestion": 30, "questions": [ question, ... ] }
 *   -->
 * Text question:  { id, topic, ask, options: [..], answer: index, spot, steps: [..], trap, note? }
 * Shape question: { id, topic, ask, shape, frames: [..], next, wrong: [..], spot, steps, trap, note? }
 * "shape" is wheel, arrow, dots or corner. "note" is the number of the sticky note to read again.
 */
(function (root) {
  "use strict";

  const BLOCK = /<!--[ \t]*practice-test[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*-->/;
  const SHAPES = ["wheel", "arrow", "dots", "corner"];

  /** @returns {boolean} true when a question can be shown and scored */
  function isQuestion(q) {
    if (!q || !q.id || !q.ask || !q.topic || !Array.isArray(q.steps)) return false;
    if (q.shape) return SHAPES.includes(q.shape) && Array.isArray(q.frames) && !!q.next && Array.isArray(q.wrong) && q.wrong.length > 0;
    return Array.isArray(q.options) && q.options.length > 1 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length;
  }

  /**
   * @param {string} markdown notes of a page
   * @returns {{title:string, secondsPerQuestion:number, questions:object[], skipped:number}}
   * @throws {Error} with a readable message when there is no usable test
   */
  function parseQuiz(markdown) {
    const found = BLOCK.exec(String(markdown || ""));
    if (!found) throw new Error('This page has no test yet. Ask your AI: "make a test for this page".');
    let data;
    try { data = JSON.parse(found[1]); } catch (e) { throw new Error("The questions could not be read: " + e.message); }
    const all = Array.isArray(data.questions) ? data.questions : [];
    const questions = all.filter(isQuestion);
    if (!questions.length) throw new Error("The test has no complete questions.");
    return {
      title: String(data.title || "Practice test"),
      secondsPerQuestion: Number(data.secondsPerQuestion) > 0 ? Number(data.secondsPerQuestion) : 30,
      questions,
      skipped: all.length - questions.length
    };
  }

  /** @returns {Array} shuffled copy */
  function shuffle(list, random = Math.random) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /** @returns {{right:boolean, value:*}[]} the choices of a question, unshuffled */
  function choices(q) {
    if (q.shape) return [{ right: true, value: q.next }, ...q.wrong.map(value => ({ right: false, value }))];
    return q.options.map((value, i) => ({ right: i === q.answer, value }));
  }

  /**
   * @param {object[]} questions the questions to ask
   * @returns {{index:number, items:{q:object, order:number[], chosen:?number}[]}} a new run
   */
  function start(questions) {
    return {
      index: 0,
      items: shuffle(questions).map(q => ({ q, order: shuffle(choices(q).map((_, i) => i)), chosen: null }))
    };
  }

  /** @returns {boolean} true when the chosen answer of a run item is the right one */
  function isRight(item) {
    return item.chosen !== null && choices(item.q)[item.chosen].right;
  }

  /** @returns {{total:number, right:number, topics:Object<string,{right:number,total:number}>, missed:object[]}} */
  function score(run) {
    const result = { total: run.items.length, right: 0, topics: {}, missed: [] };
    for (const item of run.items) {
      const t = result.topics[item.q.topic] || (result.topics[item.q.topic] = { right: 0, total: 0 });
      t.total++;
      if (isRight(item)) { result.right++; t.right++; } else result.missed.push(item.q);
    }
    return result;
  }

  /** @returns {string} "x,y" on a circle in a 100x100 box, degrees clockwise from 12 o'clock */
  function point(deg) {
    const a = (deg - 90) * Math.PI / 180;
    return (50 + 42 * Math.cos(a)).toFixed(2) + "," + (50 + 42 * Math.sin(a)).toFixed(2);
  }

  const BOX = '<rect x="8" y="8" width="84" height="84" fill="#fff" stroke="#222" stroke-width="3"/>';

  // Numbers are forced with Number(), so text typed into the notes can never become markup.
  const PAINTERS = {
    wheel(f) {
      let out = "";
      for (let i = 0; i < 6; i++) {
        const fill = i === f.black ? "#111" : i === f.grey ? "#9a9a9a" : "#fff";
        out += `<path d="M50,50 L${point(i * 60)} A42,42 0 0 1 ${point(i * 60 + 60)} Z" fill="${fill}" stroke="#222" stroke-width="2"/>`;
      }
      return out;
    },
    arrow(f) {
      return BOX + `<g transform="rotate(${Number(f.deg) || 0} 50 50)"><path d="M50,18 L68,44 L56,44 L56,82 L44,82 L44,44 L32,44 Z" fill="#111"/></g>`;
    },
    dots(f) {
      let out = BOX;
      for (let i = 0; i < Math.min(Number(f.count) || 0, 9); i++) {
        out += `<circle cx="${28 + (i % 3) * 22}" cy="${28 + Math.floor(i / 3) * 22}" r="7" fill="#111"/>`;
      }
      return out;
    },
    corner(f) {
      const [x, y] = [[28, 28], [72, 28], [72, 72], [28, 72]][Number(f.corner) % 4 || 0];
      return BOX + `<circle cx="${x}" cy="${y}" r="11" fill="${f.filled ? "#111" : "#fff"}" stroke="#111" stroke-width="3"/>`;
    }
  };

  /** @returns {string} SVG of one picture of a shape question */
  function drawShape(shape, frame) {
    return `<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">${PAINTERS[shape](frame || {})}</svg>`;
  }

  const api = { parseQuiz, shuffle, choices, start, isRight, score, drawShape };
  if (typeof module !== "undefined") module.exports = api;
  else root.PracticeTestCore = api;
})(this);
