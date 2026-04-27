# Broken Reference Cleaner

An Obsidian plugin for scanning broken native Obsidian references and batch-deleting selected raw reference segments.
一个可以批量查找并删除obsidian无效引用的插件

## Current scope

This initial version scans:

- `[[note]]`
- `[[note|alias]]`
- `[[note#heading]]`
- `[[note#^block-id]]`
- `![[attachment]]`

It reports broken references in a side view and lets the user choose which ones to delete.

## Deletion behavior

The plugin deletes only the original raw reference text.

Example:

```md
This is [[Newton Rings|read note]] content.
```

If the target is broken, deletion becomes:

```md
This is  content.
```

It does **not**:

- preserve alias text
- auto-fix whitespace
- repair links to a new target
- scan standard Markdown links like `[text](path)`

## Commands

- `Open Broken Reference Cleaner`
- `Scan Broken References`

## Development

This version is intentionally build-free:

- runtime entry: `main.js`
- styles: `styles.css`
- manifest: `manifest.json`
- tests: `npm test`

## Test

```bash
npm test
```

## Notes

Before batch deletion, it is recommended to back up your vault or use version control.
