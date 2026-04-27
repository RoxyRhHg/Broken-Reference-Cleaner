const test = require('node:test');
const assert = require('node:assert/strict');

const { findBrokenReferencesInText } = require('../src/scanner');

test('findBrokenReferencesInText marks missing note targets as broken', async () => {
  const text = 'Alpha [[Missing Note]]';
  const broken = await findBrokenReferencesInText({
    sourcePath: 'source.md',
    text,
    resolveLink: () => null,
    getFileCache: () => null,
  });

  assert.equal(broken.length, 1);
  assert.equal(broken[0].kind, 'note');
  assert.equal(broken[0].raw, '[[Missing Note]]');
});

test('findBrokenReferencesInText marks missing headings and block ids as broken', async () => {
  const text = 'A [[Target#Missing Heading]] B [[Target#^missing-block]]';
  const broken = await findBrokenReferencesInText({
    sourcePath: 'source.md',
    text,
    resolveLink: () => ({ path: 'Target.md' }),
    getFileCache: () => ({
      headings: [{ heading: 'Another Heading' }],
      blocks: { existing: { id: 'existing' } },
    }),
  });

  assert.equal(broken.length, 2);
  assert.deepEqual(
    broken.map((item) => item.kind),
    ['heading', 'block'],
  );
});

test('findBrokenReferencesInText does not report valid note, heading, and block references', async () => {
  const text = [
    '[[Target]]',
    '[[Target#Good Heading]]',
    '[[Target#^good-block]]',
  ].join('\n');

  const broken = await findBrokenReferencesInText({
    sourcePath: 'source.md',
    text,
    resolveLink: () => ({ path: 'Target.md' }),
    getFileCache: () => ({
      headings: [{ heading: 'Good Heading' }],
      blocks: { 'good-block': { id: 'good-block' } },
    }),
  });

  assert.equal(broken.length, 0);
});
