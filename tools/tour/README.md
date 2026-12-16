# Reproduce the OpenDevv tour

Open [the player](../../docs/tour/index.html) from a local copy in Chrome.
The repository includes the finished film. The tools below are for changing
it. They stay separate from the web and Electron applications.

## Capture the investigation

Install the root dependencies with `pnpm install --frozen-lockfile`. Use a
local Chrome installation and run `pnpm web` on port 3001. Reuse an existing
server after `pnpm build` if one is already running.

From the repository root, run the following commands with the server active.
FFmpeg needs libx264 and FFprobe.

```sh
node tools/tour/capture.mjs --draft
node tools/tour/capture.mjs
node tools/tour/gallery.mjs
```

The rehearsal checks the same sign-in, edit, review and recovery path at
normal resolution. The full pass captures a 1440 × 900 CSS viewport at
four device pixels per CSS pixel, including intermediate input states
and the bounds of clicked controls. Keep the original PNGs and coordinates
under the ignored `.opendevv/tour/capture` directory. The gallery command
writes nine 2880 × 1800 images into `docs/tour/frames`.

[The sample](sign-in/index.html) counts invocations of an in-memory API.
[The browser fixture](scenario.mjs) intercepts model and repository traffic,
derives the pull request from the same patch and rejects unexpected network
requests. It checks the actual files before and after approval and checks
the guidance sent to both the planner and generator. No account is needed.

## Compose and check

Follow [the narration instructions](audio.md) first to generate the stereo
mix. The optional authoring project uses [Remotion](https://www.remotion.dev/license).
Run these commands from the repository root.

```sh
(cd tools/tour && pnpm install --ignore-workspace --frozen-lockfile)
node tools/tour/render.mjs --proof
node tools/tour/render.mjs
pnpm test:tour
```

Review the full-size PNGs in `.opendevv/tour/proofs` against the
[framing guide](DESIGN.md). Change the camera, labels and pointer targets in
[timeline.mjs](timeline.mjs). Adjust the transcript, score, player and tests
together when changing a chapter boundary. The renderer uses the shared
transcript at each frame and pipes lossless PNGs to FFmpeg. It verifies the
encoded streams before replacing the MP4 and the single-play preview.

The preview starts at the approval and ends on the corrected request count.
The player checks require the server and exercise direct file playback too.
Browser timing, font rasterization and codec versions may change exact pixels
and output size. Keep the final film below the
[GitHub file limit](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github).
