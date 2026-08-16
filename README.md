# Puzzle Blast

Puzzle Blast is an original, dependency-free block placement puzzle game designed for portrait mobile play. It includes a pure endless Classic mode, procedurally generated Ranked levels, a deterministic daily challenge, touch drag-and-drop, simultaneous row and column clears, scoring streaks, achievements, local leaderboards, themes, synthesized sound, and device-local persistence.

## Run locally

Serve the repository as a static site, or use Netlify Dev:

```bash
/opt/buildhome/node-deps/node_modules/.bin/netlify dev --port 8889
```

Open `http://localhost:8889` on a browser or mobile device. No build step or package installation is required.

## Project structure

- `index.html` contains the complete screen and modal structure.
- `style.css` contains the responsive portrait UI, themes, and animation system.
- `game-core.js` contains board rules, collision detection, line clearing, scoring, fair piece generation, and procedural Ranked generation.
- `script.js` contains rendering, touch input, audio, haptics, persistence, navigation, and game-state control.
- `assets/brand/` contains the original Puzzle Blast vector logo and app icon.
- `tests/game-core.test.js` validates the critical deterministic game rules.

## Persistence

Progress stays on the current device through browser local storage. Classic scores, Ranked progression, level records, Daily Challenge results, achievements, preferences, and local leaderboards remain separate and can be cleared from Settings.
