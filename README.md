# Treningsapp

A personal workout log for the phone. It records each set, runs a 2-minute rest timer, suggests next
session's weight and reps, and shows the trained muscles on a 3D body. It is a static web app (PWA) and
works offline.

## Run locally

```sh
python3 -m http.server 8765
```

Open <http://localhost:8765>.

## Tools

- `node tools/parse-log.mjs` converts `log.md` (not in the repository) into `js/seed.js`.
- `node tools/make-icons.mjs` draws the app icons.
- `node tools/make-machine-images.mjs <dir>` recolours the Everkinetic drawings into `img/machines/`.

## Third-party material

- `models/muscles.glb`: Z-Anatomy / BodyParts3D via hoik-muscle-model, CC BY-SA 4.0. See `models/CREDITS.md`.
- `img/machines/`: Everkinetic, CC BY-SA 4.0. See `img/machines/CREDITS.md`.
- `vendor/three/`: three.js, MIT. See `vendor/three/LICENSE`.
- `fonts/`: Chakra Petch, JetBrains Mono and Plus Jakarta Sans, SIL OFL 1.1. See `fonts/CREDITS.md`.
