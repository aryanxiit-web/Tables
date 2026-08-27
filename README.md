# Pahade — Tables Fluency Drill

## Files
- `index.html` — the app (add your standalone HTML build here)
- `manifest.json` — PWA manifest
- `service-worker.js` — offline caching
- `icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-512-maskable.png`

## 1. Put these in a GitHub repo
Push this whole folder to a new GitHub repo, e.g. `pahade-app`.

## 2. Enable GitHub Pages
Repo → Settings → Pages → Source: `main` branch, root folder → Save.
You'll get a URL like `https://<username>.github.io/pahade-app/`.

## 3. Register the service worker
In `index.html`, before `</body>`, add:
```html
<script>
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js');
}
</script>
```
And in `<head>`:
```html
<link rel="manifest" href="./manifest.json">
<meta name="theme-color" content="#12181B">
```

## 4. Generate the APK
Go to https://www.pwabuilder.com, paste your GitHub Pages URL, click
"Start", then choose the Android package. Download the signed APK/AAB.
