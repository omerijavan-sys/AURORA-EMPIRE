# AURORA EMPIRE

Official website of AURORA EMPIRE, the parent company of [Primegram X](https://primegramx.co.ke/). Founded in Kisii, Kenya.

## Run it

The site is plain HTML, CSS and JavaScript with no build step.

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Company home page |
| `store.html` | Prime Store: app downloads |
| `launcher/` | Aurora Launcher source code; run `launcher/build.sh` to build it |
| `downloads/` | App files served by Prime Store |
| `store.js` | Opens each app from its icon and highlights the visitor's device |
| `styles.css` | Colours, type and layout |
| `orbit.js` | The orbiting Primegram X badge |
| `assets/` | Images and fonts (font licences are in `assets/fonts/`) |

## Publish it

- **GitHub Pages:** Settings → Pages → Deploy from a branch → `main` → `/ (root)`.
- **Vercel:** import the repository and choose the "Other" framework preset.

Prime Store links to `primegramx.co.ke`, which serves the files from the GitHub releases of `liquid-dream-social`. Those releases must stay publicly accessible, or the downloads stop working.

## Aurora Launcher signing key

Every update must be signed with the same key, or phones will refuse to install it over the old version. Keep the key and its password somewhere private, never in this repository. Raise `VERSION_CODE` in `launcher/build.sh` for each release.
