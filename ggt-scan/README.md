# GGT Scan

A document scanner that uses the phone or laptop camera instead of a physical scanner. Three areas: Scanner, File processing and Document camera, plus Settings (DPI, formats, storage and naming rules, hotkeys).

- `www/` is the app (plain HTML/JS, no build step). `core.js` is the image engine (runs in a Web Worker), `app.js` the UI.
- `android/` is the Capacitor 6 Android wrapper (`com.ggt.scan`). Volume keys and Bluetooth camera remotes trigger a scan.
- `desktop/` is the Electron wrapper and NSIS installer script for Windows. Files are saved to `Documents\GGT Scan`.

Every push that changes `ggt-scan/` runs `.github/workflows/ggt-scan.yml`, which builds the APK and the Windows installer and publishes both as a `scan-v1.0.N` release.
