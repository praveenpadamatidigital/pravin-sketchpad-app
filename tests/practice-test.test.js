/** Checks the "Test me" question logic. Run: node --test tests/practice-test.test.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const C = require('../js/practice-test-core');

const quiz = { title: 'T', secondsPerQuestion: 20, questions: [
  { id: 'a', topic: 'Math', ask: '2+2?', options: ['3', '4'], answer: 1, steps: ['4'] },
  { id: 'b', topic: 'Spatial', ask: 'Next?', shape: 'arrow', frames: [{ deg: 0 }], next: { deg: 90 }, wrong: [{ deg: 180 }], steps: ['turn'] },
  { id: 'broken', ask: 'no options' }
] };
const notes = '# Page\r\n\r\n<!-- practice-test\r\n' + JSON.stringify(quiz) + '\r\n-->\r\n';

test('reads the hidden block from notes and leaves out incomplete questions', () => {
  const read = C.parseQuiz(notes);
  assert.strictEqual(read.questions.length, 2);
  assert.strictEqual(read.skipped, 1);
  assert.throws(() => C.parseQuiz('# nothing'), /no test yet/);
});

test('scores a run and lists the missed questions', () => {
  const run = C.start(C.parseQuiz(notes).questions);
  assert.strictEqual(C.score(run).missed.length, 2);
  for (const item of run.items) item.chosen = C.choices(item.q).findIndex(c => c.right);
  assert.strictEqual(C.score(run).right, 2);
});

test('text from the notes never becomes markup in a picture', () => {
  assert.ok(!C.drawShape('arrow', { deg: '"><script>' }).includes('script'));
});
