const { extractReferenceCandidates, normalizeHeadingForCompare } = require('./parser');

function hasHeading(cache, subpath) {
  const target = normalizeHeadingForCompare(subpath);
  const headings = cache?.headings ?? [];
  return headings.some((heading) => normalizeHeadingForCompare(heading.heading) === target);
}

function hasBlock(cache, subpath) {
  const blockId = String(subpath).replace(/^\^/, '');
  const blocks = cache?.blocks ?? {};
  return Boolean(blocks[blockId]);
}

function toBrokenItem(sourcePath, candidate, targetPath) {
  return {
    id: `${sourcePath}:${candidate.from}:${candidate.to}`,
    kind: candidate.kind,
    sourcePath,
    line: candidate.line,
    from: candidate.from,
    to: candidate.to,
    raw: candidate.raw,
    context: candidate.context,
    targetPath,
    targetSubpath: candidate.subpath || '',
    selected: false,
  };
}

async function findBrokenReferencesInText({
  sourcePath,
  text,
  resolveLink,
  getFileCache,
}) {
  const candidates = extractReferenceCandidates(text);
  const broken = [];

  for (const candidate of candidates) {
    const targetFile = candidate.linkpath
      ? resolveLink(candidate.linkpath, sourcePath)
      : null;

    if (!targetFile) {
      broken.push(toBrokenItem(sourcePath, candidate));
      continue;
    }

    if (candidate.kind === 'heading') {
      const cache = getFileCache(targetFile);
      if (!hasHeading(cache, candidate.subpath)) {
        broken.push(toBrokenItem(sourcePath, candidate, targetFile.path));
      }
      continue;
    }

    if (candidate.kind === 'block') {
      const cache = getFileCache(targetFile);
      if (!hasBlock(cache, candidate.subpath)) {
        broken.push(toBrokenItem(sourcePath, candidate, targetFile.path));
      }
    }
  }

  return broken;
}

async function scanVaultForBrokenReferences(app) {
  const markdownFiles = app.vault.getMarkdownFiles();
  const results = [];

  for (const file of markdownFiles) {
    const text = await app.vault.cachedRead(file);
    const broken = await findBrokenReferencesInText({
      sourcePath: file.path,
      text,
      resolveLink: (linkpath, sourcePath) => app.metadataCache.getFirstLinkpathDest(linkpath, sourcePath),
      getFileCache: (targetFile) => app.metadataCache.getFileCache(targetFile),
    });
    results.push(...broken);
  }

  return results;
}

module.exports = {
  findBrokenReferencesInText,
  scanVaultForBrokenReferences,
};
