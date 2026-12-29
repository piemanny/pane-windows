# Pane Windows

Six messaging windows side by side in **one clean tab** — 4 vertical panes across the top, 2 landscape panes along the bottom. Each pane's web address can be changed in Settings. No toolbars, no prompt bars, no menus.

The only chrome in the main view is a floating gear in the corner. Click it to choose how many panes, set each pane's URL, switch layout, or turn on an optional prompt-broadcast bar.

![screenshot](docs/screenshot.png)

## What you get

- **Configurable pane count:** 4, 5, 6, 7, or 8 panes (default 6)
- **Default: 6 panes, 4 + 2 layout:** 4 vertical panes on top (Telegram, Telegram account 2, Telegram account 3, Messenger) and 2 landscape panes on the bottom (Discord, Teams)
- **Your own URL in each pane:** type any web address into each window's text box in the gear panel
- **Zero chrome per pane:** pure edge-to-edge iframes, no headers or bars
- **Drag the dividers** between columns to resize them (sizes are remembered)
- **Floating gear (bottom-right)** opens the settings drawer:
  - **Pane count picker** — 4 to 8 panes
  - **Per-pane URL input** — put your own web address in each window
  - **Per-pane zoom** — 50 %–200 % slider (double-click the % to reset to 100 %)
  - layout: **4 + 2** (default), **Columns**, or **Grid**
  - **Prompt broadcast bar** (off by default) — type once, send to every pane; attach files too
  - *Reload all panes* / *Reset to defaults* (back to the 6 default messaging panes)
- **Update check** — asks GitHub Releases once every 6 h (and on demand via *Check for updates*); if a newer version exists the gear gets a dot and the panel shows a download link
- **No account, no server, no analytics** — everything runs locally in the extension.

## Install (unpacked, Chrome 137+)

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and choose this folder (the one containing `manifest.json`)
4. Click the **Pane Windows** toolbar icon → `main.html` opens in a new tab

## Updating without losing your extension

This extension pins its ID with a `key` in `manifest.json`, so its ID is always
`ognoppaoepjgggicjmippciamdlmcdjm` — independent from AI Panes
(`mbajlplhbaphbemhhlimeledmklgcboo`), so both can be installed side by side.
No matter which folder you load it from, Chrome treats it as the same extension.

1. Download the new release zip and unzip it.
2. Either **replace the files inside your existing `pane-windows` folder** with the new ones,
   or replace the folder itself with the new one.
3. In `chrome://extensions`, click the ↻ **reload** icon on the Pane Windows card.
4. Open the Pane Windows tab again.

Your panes, URLs, layout, zoom and sizes are kept (settings live in Chrome's per-extension storage,
keyed by that pinned ID). The gear-panel **Check for updates** link tells you when there is a
new release.

## Install on Microsoft Edge (Windows) — PowerShell

Run [`install-pane-windows.ps1`](install-pane-windows.ps1) **as Administrator**. It is
add-only (it never removes or uninstalls anything, so AI Panes is left untouched):

1. Adds the Pane Windows and AI Panes IDs to the Edge `ExtensionInstallAllowlist` policy (additive only)
2. Downloads `pane-windows-crx-<version>.zip` from GitHub Releases and verifies the CRX SHA-256
3. Opens the extracted folder and `edge://extensions` — drag the `.crx` onto the page

Direct download: https://github.com/piemanny/pane-windows/releases/download/v1.1.0/install-pane-windows.ps1

## Prebuilt CRX package

Every release also ships a signed `.crx` (same pinned key → same ID).

Pane Windows is a separate extension from AI Panes. AI Panes = preset AI chat panes; Pane Windows = a generic multi-window browser where each pane's URL is whatever you type. On **Linux / ChromeOS**
you can drag the `.crx` onto `chrome://extensions` (Developer mode on) and Chrome installs a
copy into its own profile — no folder to keep. On **Windows / macOS** Chrome only installs CRX
files from the Chrome Web Store (or via enterprise policy); there, use **Load unpacked** and
keep the extracted folder somewhere permanent (e.g. `~/pane-windows`).

On **Microsoft Edge (Windows/macOS)** CRX works, but with two gotchas:

- Edge / Chrome **delete a .crx download** and show `CRX_REQUIRED_PROOF_MISSING` when the
  browser itself downloaded the file. Download `pane-windows-crx-<version>.zip` from the
  release instead, extract `pane-windows.crx`, then drag it onto `edge://extensions` with
  **Developer mode ON**.
- With Developer mode ON, Edge shows a "not from Edge Add-ons" warning — accept it.

The CRX does not carry an `update_url`, so Chrome won't silently auto-upgrade it — use
*Check for updates* in the gear panel and re-install the new `.crx` (drag it in).

## How it works

Most sites send `X-Frame-Options` / `Content-Security-Policy` headers that forbid being
embedded in an iframe. This extension uses Manifest V3's `declarativeNetRequest` to strip
those headers on sub-frame responses (`rules.json`), so sites render normally inside iframes
of a single extension page — signed in with your normal browser session.

Because the page is the extension's own origin, your existing cookies for those sites are
used. Nothing is proxied and no passwords are ever touched.

The optional prompt bar posts a `window.postMessage` to each iframe; a small content script
(`content/bridge.js`) finds the chat input, types the text, and submits it.

## Files

```
manifest.json          MV3 manifest
rules.json             declarativeNetRequest header rules (the iframe-embedding trick)
background.js          opens the panes tab on icon click
main.html / styles.css / app.js   the multi-pane UI + settings drawer
content/bridge.js      types/sends broadcast prompts into page inputs
icons/                 extension icons
```

## License

MIT
