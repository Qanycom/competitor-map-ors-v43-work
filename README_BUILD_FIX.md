# Fix blank white window after installation

This version includes `vite.config.js` with `base: './'` so the packaged Electron app loads renderer assets correctly from `file://`.

Build:

```bash
npm install
npm run dist
```

Installer will be in:

```text
release/Competitor-Map-CRM-Setup-0.1.1.exe
```
