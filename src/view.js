const { ItemView, Notice, MarkdownView } = require('obsidian');
const { scanVaultForBrokenReferences } = require('./scanner');
const { deleteBrokenReferences } = require('./deleter');

const VIEW_TYPE_BROKEN_REFERENCE_CLEANER = 'broken-reference-cleaner-view';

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
  }

  async onClose() {}

  setItems(items) {
    this.items = items;
    this.render();
  }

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
    const summary = container.createDiv({ cls: 'brc-summary' });
    summary.setText(`失效引用 ${this.items.length} 条，已选中 ${selectedCount} 条`);
  }

  renderEmpty(container) {
    const empty = container.createDiv({ cls: 'brc-empty' });
    empty.setText(this.isScanning ? '正在扫描…' : '暂无结果，点击 Scan 开始扫描。');
  }

  renderList(container) {
    const list = container.createDiv({ cls: 'brc-list' });

    for (const item of this.items) {
      const row = list.createDiv({ cls: 'brc-item' });

      const top = row.createDiv({ cls: 'brc-item-top' });
      const checkbox = top.createEl('input', { type: 'checkbox' });
      checkbox.checked = item.selected;
      checkbox.disabled = this.isDeleting;
      checkbox.addEventListener('change', () => {
        item.selected = checkbox.checked;
        this.render();
      });

      const meta = top.createDiv({ cls: 'brc-item-meta' });
      meta.createSpan({ text: `[${item.kind}] `, cls: 'brc-kind' });

      const fileButton = meta.createEl('button', { text: `${item.sourcePath}:${item.line}`, cls: 'brc-link-button' });
      fileButton.addEventListener('click', () => this.openItem(item));

      row.createDiv({ text: item.raw, cls: 'brc-raw' });
      row.createDiv({ text: item.context, cls: 'brc-context' });
      if (item.targetPath || item.targetSubpath) {
        row.createDiv({
          text: `target: ${item.targetPath ?? item.linkpath ?? '(missing)'}${item.targetSubpath ? `#${item.targetSubpath}` : ''}`,
          cls: 'brc-target',
        });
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

module.exports = {
  BrokenReferenceCleanerView,
  VIEW_TYPE_BROKEN_REFERENCE_CLEANER,
};
