# PokéVGC Quiz (Regulation I) — Static

A lightweight, fully static quiz app to help memorize Pokémon **types**, **abilities**, and **base stats** for **VGC Regulation I**.

- Shows a random Pokémon image
- **Show** reveals: name, type icons, abilities (with hover/tap descriptions), and base stat bars
- **Next** loads another Regulation I Pokémon
- No backend — runs as a static site and fetches data directly from PokéAPI

## Demo / Hosting

This project is designed for static hosting (GitHub Pages, Cloudflare Pages, etc.).

### GitHub Pages (free)
On free GitHub accounts, Pages requires the repository to be **public**.

1. Push these files to a repo (recommended structure below).
2. GitHub → **Settings** → **Pages**
3. Select:
   - **Source**: Deploy from a branch  
   - **Branch**: `main` (or `master`)  
   - **Folder**: `/` (root) or `/docs` (if you prefer)  
4. Your site will appear at:
   `https://<username>.github.io/<repo>/`

## Local development

You need a local web server (opening the HTML file directly may break `fetch()`).

### Python
```bash
cd poke-quiz-static
python -m http.server 8000
```
Open `http://localhost:8000`

### Node
```bash
cd poke-quiz-static
npx serve .
```

## Project structure

Recommended repo layout:

```
poke-quiz-static/
  index.html
  styles.css
  app.js
```

You can also move the contents to the repo root if you want GitHub Pages to serve from `/`.

## Data sources

- Pokémon data (sprites, stats, abilities): **PokéAPI**
- Type icons: **Pokémon Showdown** type sprites

## Notes

- The first load can take a bit longer because the app builds the Regulation I pool in the browser.
- After the first run it caches the pool in `localStorage` for faster loading.

## License

MIT
