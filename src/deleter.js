function buildDeletionPlan(items) {
  const byFile = new Map();

  for (const item of items) {
    const key = item.sourcePath;
    if (!byFile.has(key)) byFile.set(key, new Map());
    byFile.get(key).set(`${item.from}:${item.to}`, { from: item.from, to: item.to });
  }

  return Array.from(byFile.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([sourcePath, rangeMap]) => ({
      sourcePath,
      ranges: Array.from(rangeMap.values()).sort((a, b) => b.from - a.from),
    }));
}

function applyReferenceDeletions(text, ranges) {
  let output = text;
  const sortedRanges = [...ranges].sort((a, b) => b.from - a.from);

  for (const range of sortedRanges) {
    if (range.from < 0 || range.to < range.from || range.to > output.length) {
      continue;
    }
    output = output.slice(0, range.from) + output.slice(range.to);
  }

  return output;
}

async function deleteBrokenReferences(app, items) {
  const plan = buildDeletionPlan(items);
  const results = [];

  for (const entry of plan) {
    const file = app.vault.getAbstractFileByPath(entry.sourcePath);
    if (!file) continue;

    const text = await app.vault.read(file);
    const updated = applyReferenceDeletions(text, entry.ranges);
    await app.vault.modify(file, updated);
    results.push({
      sourcePath: entry.sourcePath,
      deletedCount: entry.ranges.length,
    });
  }

  return results;
}

module.exports = {
  applyReferenceDeletions,
  buildDeletionPlan,
  deleteBrokenReferences,
};
