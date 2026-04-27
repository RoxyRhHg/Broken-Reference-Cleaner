'use strict';

const { Plugin, ItemView, Notice, MarkdownView } = require('obsidian');

const REFERENCE_REGEX = /!?\[\[[^\]]+\]\]/g;
const VIEW_TYPE_BROKEN_REFERENCE_CLEANER = 'broken-reference-cleaner-view';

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

function groupBrokenItemsBySourcePath(items) {
  const grouped = new Map();

  for (const item of items) {
    if (!grouped.has(item.sourcePath)) grouped.set(item.sourcePath, []);
    grouped.get(item.sourcePath).push(item);
  }

  return Array.from(grouped.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([sourcePath, groupedItems]) => ({
      sourcePath,
      items: groupedItems.sort((a, b) => {
        if (a.line !== b.line) return a.line - b.line;
        return a.from - b.from;
      }),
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

class BrokenReferenceCleanerView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.items = [];
    this.isScanning = false;
    this.isDeleting = false;
  }

  getViewType() {
    return VIEW_TYPE_BROKEN_REFERENCE_CLEANER;
  }

  getDisplayText() {
    return 'Broken Reference Cleaner';
  }

  getIcon() {
    return 'unlink';
  }

  async onOpen() {
    this.render();
    await this.runScan();
  }

  async onClose() {}

  getSelectedItems() {
    return this.items.filter((item) => item.selected);
  }

  async runScan() {
    if (this.isScanning) return;
    this.isScanning = true;
    this.render();

    try {
      const items = await scanVaultForBrokenReferences(this.app);
      this.items = items;
      new Notice(`扫描完成：找到 ${items.length} 条失效引用`);
    } catch (error) {
      console.error(error);
      new Notice('扫描失败，请查看控制台');
    } finally {
      this.isScanning = false;
      this.render();
    }
  }

  async deleteSelected() {
    const selected = this.getSelectedItems();
    if (!selected.length || this.isDeleting) return;

    const fileCount = new Set(selected.map((item) => item.sourcePath)).size;
    const confirmed = window.confirm(`将删除 ${selected.length} 条引用，涉及 ${fileCount} 个文件。是否继续？`);
    if (!confirmed) return;

    this.isDeleting = true;
    this.render();

    try {
      await deleteBrokenReferences(this.app, selected);
      const selectedIds = new Set(selected.map((item) => item.id));
      this.items = this.items.filter((item) => !selectedIds.has(item.id));
      new Notice(`删除完成：已删除 ${selected.length} 条失效引用`);
    } catch (error) {
      console.error(error);
      new Notice('删除失败，请查看控制台');
    } finally {
      this.isDeleting = false;
      this.render();
    }
  }

  async openItem(item) {
    const file = this.app.vault.getAbstractFileByPath(item.sourcePath);
    if (!file) return;

    const leaf = this.app.workspace.getMostRecentLeaf();
    await leaf.openFile(file);
    const view = leaf.view;
    if (view instanceof MarkdownView) {
      const editor = view.editor;
      const lineIndex = Math.max(0, item.line - 1);
      editor?.setCursor?.({ line: lineIndex, ch: 0 });
      view.currentMode?.applyScroll?.(lineIndex);
    }
  }

  renderToolbar(container) {
    const toolbar = container.createDiv({ cls: 'brc-toolbar' });

    const scanButton = toolbar.createEl('button', { text: this.isScanning ? 'Scanning...' : 'Scan' });
    scanButton.disabled = this.isScanning || this.isDeleting;
    scanButton.addEventListener('click', () => this.runScan());

    const selectAllButton = toolbar.createEl('button', { text: 'Select all' });
    selectAllButton.disabled = this.isScanning || this.isDeleting || !this.items.length;
    selectAllButton.addEventListener('click', () => {
      this.items.forEach((item) => {
        item.selected = true;
      });
      this.render();
    });

    const clearButton = toolbar.createEl('button', { text: 'Clear' });
    clearButton.disabled = this.isScanning || this.isDeleting || !this.items.length;
    clearButton.addEventListener('click', () => {
      this.items.forEach((item) => {
        item.selected = false;
      });
      this.render();
    });

    const deleteButton = toolbar.createEl('button', { text: this.isDeleting ? 'Deleting...' : 'Delete selected' });
    deleteButton.disabled = this.isScanning || this.isDeleting || !this.getSelectedItems().length;
    deleteButton.addEventListener('click', () => this.deleteSelected());
  }

  renderSummary(container) {
    const selectedCount = this.getSelectedItems().length;
    const groupCount = groupBrokenItemsBySourcePath(this.items).length;
    const summary = container.createDiv({ cls: 'brc-summary' });
    summary.setText(`共 ${groupCount} 个文件，${this.items.length} 条失效引用，已选中 ${selectedCount} 条`);
  }

  renderEmpty(container) {
    const empty = container.createDiv({ cls: 'brc-empty' });
    empty.setText(this.isScanning ? '正在扫描…' : '暂无结果，点击 Scan 开始扫描。');
  }

  renderList(container) {
    const list = container.createDiv({ cls: 'brc-list' });
    const groups = groupBrokenItemsBySourcePath(this.items);

    for (const group of groups) {
      const groupCard = list.createDiv({ cls: 'brc-group-card' });
      const groupHeader = groupCard.createDiv({ cls: 'brc-group-header' });

      const groupHeaderLeft = groupHeader.createDiv({ cls: 'brc-group-header-left' });
      groupHeaderLeft.createDiv({ text: group.sourcePath, cls: 'brc-group-title' });
      groupHeaderLeft.createDiv({ text: `${group.items.length} 条失效引用`, cls: 'brc-group-subtitle' });

      const groupHeaderRight = groupHeader.createDiv({ cls: 'brc-group-header-right' });
      const groupSelectAll = groupHeaderRight.createEl('button', { text: '本文件全选' });
      groupSelectAll.disabled = this.isDeleting;
      groupSelectAll.addEventListener('click', () => {
        group.items.forEach((item) => {
          item.selected = true;
        });
        this.render();
      });

      for (const item of group.items) {
        const row = groupCard.createDiv({ cls: 'brc-item' });

        const top = row.createDiv({ cls: 'brc-item-top' });
        const checkbox = top.createEl('input', { type: 'checkbox' });
        checkbox.checked = item.selected;
        checkbox.disabled = this.isDeleting;
        checkbox.addEventListener('change', () => {
          item.selected = checkbox.checked;
          this.render();
        });

        const jumpButton = top.createEl('button', { text: `定位到第 ${item.line} 行`, cls: 'brc-link-button' });
        jumpButton.addEventListener('click', () => this.openItem(item));

        const details = row.createDiv({ cls: 'brc-details' });

        const typeRow = details.createDiv({ cls: 'brc-field-row' });
        typeRow.createSpan({ text: '类型：', cls: 'brc-field-label' });
        typeRow.createSpan({ text: item.kind, cls: `brc-type-pill brc-type-${item.kind}` });

        const pathRow = details.createDiv({ cls: 'brc-field-row' });
        pathRow.createSpan({ text: '路径：', cls: 'brc-field-label' });
        pathRow.createSpan({ text: `${item.sourcePath}:${item.line}`, cls: 'brc-field-value' });

        const rawRow = details.createDiv({ cls: 'brc-field-row' });
        rawRow.createSpan({ text: '失效片段：', cls: 'brc-field-label' });
        rawRow.createSpan({ text: item.raw, cls: 'brc-field-value brc-raw' });

        const contextRow = details.createDiv({ cls: 'brc-field-row' });
        contextRow.createSpan({ text: '上下文：', cls: 'brc-field-label' });
        contextRow.createSpan({ text: item.context, cls: 'brc-field-value brc-context' });

        if (item.targetPath || item.targetSubpath) {
          const targetRow = details.createDiv({ cls: 'brc-field-row' });
          targetRow.createSpan({ text: '目标：', cls: 'brc-field-label' });
          targetRow.createSpan({
            text: `${item.targetPath ?? '(missing)'}${item.targetSubpath ? `#${item.targetSubpath}` : ''}`,
            cls: 'brc-field-value brc-target',
          });
        }
      }
    }
  }

  render() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass('broken-reference-cleaner-view');

    this.renderToolbar(contentEl);
    this.renderSummary(contentEl);

    if (!this.items.length) {
      this.renderEmpty(contentEl);
      return;
    }

    this.renderList(contentEl);
  }
}

class BrokenReferenceCleanerPlugin extends Plugin {
  async onload() {
    this.registerView(
      VIEW_TYPE_BROKEN_REFERENCE_CLEANER,
      (leaf) => new BrokenReferenceCleanerView(leaf, this),
    );

    this.addRibbonIcon('unlink', 'Open Broken Reference Cleaner', async () => {
      await this.activateView();
    });

    this.addCommand({
      id: 'open-broken-reference-cleaner',
      name: 'Open Broken Reference Cleaner',
      callback: async () => {
        await this.activateView();
      },
    });

    this.addCommand({
      id: 'scan-broken-references',
      name: 'Scan Broken References',
      callback: async () => {
        const view = await this.activateView();
        await view.runScan();
      },
    });
  }

  async onunload() {
    this.app.workspace.detachLeavesOfType(VIEW_TYPE_BROKEN_REFERENCE_CLEANER);
  }

  async activateView() {
    let leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_BROKEN_REFERENCE_CLEANER)[0];

    if (!leaf) {
      leaf = this.app.workspace.getRightLeaf(false);
      await leaf.setViewState({
        type: VIEW_TYPE_BROKEN_REFERENCE_CLEANER,
        active: true,
      });
    }

    this.app.workspace.revealLeaf(leaf);
    return leaf.view;
  }
}

module.exports = BrokenReferenceCleanerPlugin;
module.exports.__test__ = {
  groupBrokenItemsBySourcePath,
  BrokenReferenceCleanerView,
};
