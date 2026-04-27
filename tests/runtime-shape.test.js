const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('plugin runtime main.js does not depend on local relative requires', () => {
  const mainPath = path.join(__dirname, '..', 'main.js');
  const source = fs.readFileSync(mainPath, 'utf8');
  const relativeRequires = Array.from(
    source.matchAll(/require\((['"])(\.{1,2}\/[^'"]+)\1\)/g),
    (match) => match[2],
  );

  assert.deepEqual(relativeRequires, []);
});
