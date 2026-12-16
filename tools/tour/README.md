# Render the checkout walkthrough

The application ships independently of the film tooling. To watch the tour
offline, open `docs/tour/index.html` in Chrome. To change the film, install
the repository dependencies first. Use local Chrome, FFmpeg with libx264
and FFprobe. The [Remotion terms](https://www.remotion.dev/license) apply
to use of the optional authoring tools.

```sh
pnpm install --frozen-lockfile
cd tools/tour
pnpm install --ignore-workspace --frozen-lockfile
node render.mjs --proof
node render.mjs
```

The first run saves a frame from every shot to the root `test-results`
folder. Check [the design notes](DESIGN.md), button targets and headline
widths before rendering. A full run produces the MP4 and animated README
preview in `docs/tour`. Both use the same 40-second timeline.

## Editing a scene

1. Replace the corresponding 1600 × 900 PNG in `docs/tour/frames`. Use the
   UI with a disposable project and simulated responses. Check every visible
   file name, message and account field before committing.
2. Update the camera center, zoom and pointer path in `timeline.mjs`.
   Preserve the 20 and 30 second cuts or update the score, player buttons,
   transcript, encoding keyframes and playback tests together.
3. Run the proof and full render, then test the chapter buttons and every
   paused step. The renderer intercepts all asset requests in an isolated
   browser context. It needs no development server.

The app, browser and encoder versions can affect text rasterization,
compression and file size. Check the output visually as well as measuring
its dimensions and duration.
