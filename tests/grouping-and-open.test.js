const test = require('node:test');
const assert = require('node:assert/strict');

const PluginModule = require('../main.js');

const internals = PluginModule.__test__ ?? {};

test('groupBrokenItemsBySourcePath groups items under the same source file and sorts them', () => {
  assert.equal(typeof internals.groupBrokenItemsBySourcePath, 'function');

  const groups = internals.groupBrokenItemsBySourcePath([
    { id: 'b2', sourcePath: 'b.md', line: 8, from: 20 },
    { id: 'a2', sourcePath: 'a.md', line: 10, from: 15 },
    { id: 'a1', sourcePath: 'a.md', line: 2, from: 3 },
    { id: 'b1', sourcePath: 'b.md', line: 1, from: 2 },
  ]);

  assert.deepEqual(
    groups.map((group) => ({
      sourcePath: group.sourcePath,
      ids: group.items.map((item) => item.id),
    })),
    [
      { sourcePath: 'a.md', ids: ['a1', 'a2'] },
      { sourcePath: 'b.md', ids: ['b1', 'b2'] },
    ],
  );
});

test('BrokenReferenceCleanerView automatically scans once on open', async () => {
  assert.ok(internals.BrokenReferenceCleanerView);

  const view = new internals.BrokenReferenceCleanerView({ app: {} }, {});
  let scanCount = 0;
  view.render = () => {};
  view.runScan = async () => {
    scanCount += 1;
  };

  await view.onOpen();

  assert.equal(scanCount, 1);
});
