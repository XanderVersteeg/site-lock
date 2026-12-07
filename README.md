# Site Lock

A Brave / Chrome extension that password-locks the websites you choose. A locked site is hidden behind an unlock window until you enter your password and choose how long to stay unlocked. Everything locks again when that time runs out or when the browser closes.

## Features

- **Lock any website.** A locked domain also covers its subdomains, so `youtube.com` locks `m.youtube.com` too.
- **Timed unlock.** Choose how many hours to stay unlocked (`1`, `1,5`, `0.25`, …). The extension locks again automatically when the time is up.
- **Locks on browser close.** The unlock lives in memory only, so restarting the browser always locks everything.
- **Hides the page completely.** Locked pages are hidden, muted and paused, and keyboard shortcuts are blocked until you unlock.
- **Settings** (gear icon in the popup):
  - Default unlock time
  - Mute locked tabs
  - Lock when all windows close (for when the browser keeps running in the background)
  - Change password

## Install

1. Download or clone this repository.
2. Open `brave://extensions` (or `chrome://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and select this folder.
5. Pin **Site Lock** to the toolbar.

After changing any files, click the reload button on the extension's card. Reloading also locks everything again.

## Usage

1. Click the Site Lock icon and unlock with your password. The default is set in [`config.js`](config.js).
2. Add websites by typing a domain or clicking **+ Lock current site**.
3. Open the gear icon to change your password and other settings.
4. Click **Lock now** to lock right away.

## Password

The default password comes from `config.js`. Once you change it in the settings, the new password is stored as a salted SHA-256 hash in the extension's local storage and `config.js` is no longer used.

There is no way to recover a forgotten password. Removing and reinstalling the extension resets it to the default, but this also clears your list of locked sites and your settings.

> Site Lock is a self-control tool, not a security boundary. Anyone with access to `brave://extensions` can disable it.

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension manifest (Manifest V3) |
| `background.js` | Service worker: lock state, sites, settings, password |
| `content.js` | Runs on every page; hides it behind the lock overlay when locked |
| `popup.html` / `popup.js` | Toolbar popup: unlock, manage sites, settings |
| `unlock.html` / `unlock.js` | Unlock window shown on top of locked pages |
| `lock-form.js` | Unlock form shared by the popup and the unlock window |
| `config.js` | Default password |
| `styles.css` | Shared styles |
| `icons/` | Extension icons |
