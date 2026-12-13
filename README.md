# 2d.wtf

A completely normal, totally flat, pure-frontend 2D webpage — until you touch it.

## Features
- **Deceptive "Normal" Webpage**: Starts crisp and calm, then shatters into live 2D rigid-body physics (`matter-js`) the moment you press `DO NOT PRESS` or drag any element.
- **6 Interactive 2D Tools** (shortcuts `1`–`6`):
  - `1` **GRAB**: Drag & fling giant letters, cards, and creatures.
  - `2` **ALIVE (Draw-to-Life)**: Draw any freehand doodle — it instantly becomes a 2D physics body, sprouts cursor-tracking googly eyes and animated walking legs, and waddles/hops around on its own.
  - `3` **SLICE**: Swipe across any letter, card, or doodle to cleanly split its 2D convex polygon AND visual typography in half along your exact cut line.
  - `4` **VORTEX**: Hold anywhere to open a 2D gravitational singularity; release to slingshot everything outward.
  - `5` **DROP**: Spawn absurd 2D objects (404-ton cast-iron anvil, bouncy slime, rubber duck, runaway button, dominoes, creatures).
  - `6` **BOOM**: Trigger radial 2D shockwaves (or hit `Space`).
- **Reality Modifiers**:
  - **Gravity (`G`)**: `1.0G` / `0.0G` (Zero-G) / `???` (rotating Chaos gravity) / `-1.0G` (Reverse).
  - **Visual Themes (`V`)**: `PAPER` (Neo-Swiss drafting sheet), `BLUEPRINT` (cyanotype with live velocity vectors & collision vertices), `NEON` (dark CRT with motion trails).
  - **1D Flatten (`F`)**: Squashes the entire 2D universe onto a razor-thin 1D horizontal axis.
  - **Zero-asset Web Audio Synth**: Procedural impact clacks, boings, katana slices, and creature chirps.
  - **Bilingual (`EN` / `中文`)** + **PNG Snapshot export** (`📸`).

## Local Dev & Build
```bash
npm install
npm run dev      # local dev server
npm run build    # outputs static site into dist/
```

## Deploy (Pure Static)
Upload the generated `dist/` folder directly to **Cloudflare Pages**, **Vercel**, **Netlify**, **GitHub Pages**, or any static file server (Nginx / Caddy / OSS). Zero backend, zero env vars, zero maintenance.
