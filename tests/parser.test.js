const test = require('node:test');
const assert = require('node:assert/strict');

const {
  extractReferenceCandidates,
  parseReferenceInner,
  normalizeHeadingForCompare,
} = require('../src/parser');

test('extractReferenceCandidates finds note, embed, heading, and block references', () => {
  const text = [
    'Alpha [[Note A]]',
    'Beta ![[img.png]]',
    'Gamma [[Target#Section Name]]',
    'Delta [[Target#^block-1]]',
    'Epsilon [[Target|Alias Text]]',
  ].join('\n');

  const items = extractReferenceCandidates(text);

  assert.equal(items.length, 5);
  assert.deepEqual(
    items.map((item) => item.raw),
    [
      '[[Note A]]',
      '![[img.png]]',
      '[[Target#Section Name]]',
      '[[Target#^block-1]]',
      '[[Target|Alias Text]]',
    ],
  );
  assert.deepEqual(
    items.map((item) => item.kind),
    ['note', 'embed', 'heading', 'block', 'note'],
  );
  assert.deepEqual(
    items.map((item) => item.line),
    [1, 2, 3, 4, 5],
  );
});

test('parseReferenceInner separates linkpath, subpath, and alias', () => {
  assert.deepEqual(parseReferenceInner('Note A'), {
    linkpath: 'Note A',
    subpath: '',
    alias: '',
    kind: 'note',
  });

  assert.deepEqual(parseReferenceInner('Note A|Shown'), {
    linkpath: 'Note A',
    subpath: '',
    alias: 'Shown',
    kind: 'note',
  });

  assert.deepEqual(parseReferenceInner('Note A#Heading Here'), {
    linkpath: 'Note A',
    subpath: 'Heading Here',
    alias: '',
    kind: 'heading',
  });

  assert.deepEqual(parseReferenceInner('Note A#^block-1|Shown'), {
    linkpath: 'Note A',
    subpath: '^block-1',
    alias: 'Shown',
    kind: 'block',
  });
});

test('normalizeHeadingForCompare ignores case and extra spaces', () => {
  assert.equal(
    normalizeHeadingForCompare('  Section   Name  '),
    normalizeHeadingForCompare('section name'),
  );
});
