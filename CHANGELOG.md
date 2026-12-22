# Changelog

This project uses [semantic versioning](https://semver.org). Before 1.0.0, a minor version can have breaking changes. The payload has its own `schemaVersion`.

## 0.1.1 (2026-12-22)

- Fixed: in picker mode, the highlight could jump back to an element in a cross-origin frame after the pointer had left it.

## 0.1.0 (2026-12-22)

First version:

- Report a bug, suggestion, feature request or note about any element, with Alt + right-click, every right-click, a picker or your own button.
- Exact selectors, also in shadow DOM, SVG, iframes and framesets.
- Cross-origin frames through `connectFrame()`, also nested.
- Optional capture of form values, with private areas.
- Headers, credentials, context, hooks and your own transport.
- Extra form fields, replaceable texts, light and dark themes.
- TypeScript types and a JSON Schema for the payload.
