const REFERENCE_REGEX = /!?\[\[[^\]]+\]\]/g;

function normalizeHeadingForCompare(value) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function parseReferenceInner(inner) {
  const [targetPart, alias = ''] = String(inner).split('|');
  const hashIndex = targetPart.indexOf('#');

  if (hashIndex === -1) {
    return {
      linkpath: targetPart.trim(),
      subpath: '',
      alias: alias.trim(),
      kind: 'note',
    };
  }

  const linkpath = targetPart.slice(0, hashIndex).trim();
  const subpath = targetPart.slice(hashIndex + 1).trim();

  return {
    linkpath,
    subpath,
    alias: alias.trim(),
    kind: subpath.startsWith('^') ? 'block' : 'heading',
  };
}

function offsetToLineNumber(text, offset) {
  let line = 1;
  for (let i = 0; i < offset; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

function extractContext(text, start, end) {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const nextNewline = text.indexOf('\n', end);
  const lineEnd = nextNewline === -1 ? text.length : nextNewline;
  return text.slice(lineStart, lineEnd);
}

function extractReferenceCandidates(text) {
  const results = [];

  for (const match of text.matchAll(REFERENCE_REGEX)) {
    const raw = match[0];
    const from = match.index ?? 0;
    const to = from + raw.length;
    const isEmbed = raw.startsWith('!');
    const inner = raw.slice(isEmbed ? 3 : 2, -2);
    const parsed = parseReferenceInner(inner);

    results.push({
      raw,
      from,
      to,
      line: offsetToLineNumber(text, from),
      context: extractContext(text, from, to),
      inner,
      isEmbed,
      kind: isEmbed ? 'embed' : parsed.kind,
      linkpath: parsed.linkpath,
      subpath: parsed.subpath,
      alias: parsed.alias,
    });
  }

  return results;
}

module.exports = {
  REFERENCE_REGEX,
  extractReferenceCandidates,
  normalizeHeadingForCompare,
  parseReferenceInner,
};
