const test = require('node:test');
const assert = require('node:assert/strict');

const {
  applyReferenceDeletions,
  buildDeletionPlan,
} = require('../src/deleter');

test('applyReferenceDeletions removes only selected raw reference spans', () => {
  const text = 'A [[One]] B [[Two|Alias]] C';
  const result = applyReferenceDeletions(text, [
    { from: 2, to: 9 },
    { from: 12, to: 25 },
  ]);

  assert.equal(result, 'A  B  C');
});

test('applyReferenceDeletions deletes from the end to preserve offsets', () => {
  const text = '[[A]] middle [[B]] tail';
  const result = applyReferenceDeletions(text, [
    { from: 13, to: 18 },
    { from: 0, to: 5 },
  ]);

  assert.equal(result, ' middle  tail');
});

test('buildDeletionPlan groups by file and de-duplicates identical ranges', () => {
  const items = [
    { id: '1', sourcePath: 'a.md', from: 1, to: 5 },
    { id: '2', sourcePath: 'a.md', from: 1, to: 5 },
    { id: '3', sourcePath: 'a.md', from: 10, to: 15 },
    { id: '4', sourcePath: 'b.md', from: 2, to: 6 },
  ];

  const plan = buildDeletionPlan(items);

  assert.equal(plan.length, 2);
  assert.equal(plan[0].sourcePath, 'a.md');
  assert.deepEqual(plan[0].ranges, [
    { from: 10, to: 15 },
    { from: 1, to: 5 },
  ]);
  assert.equal(plan[1].sourcePath, 'b.md');
});
