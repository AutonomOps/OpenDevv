# Reproduce the OpenDevv tour

Open [the player](../../docs/tour/index.html) from a local copy in Chrome.
The repository includes the finished films. The tools below are for changing
the films. They stay separate from the web and Electron applications.

Use `#overview` for the overview, `#intro` for the detailed walkthrough or
`#sign-in` for the investigation. Other hashes open the overview. The player
starts muted unless you prefer reduced motion. **Watch with sound** keeps
your position. **Replay** starts over. Drag the timeline or use its arrow
keys to scrub. Outside the video and timeline, the arrow keys pause on a step.

Add a start time in seconds to a film link, for example `#overview?t=27.5`,
`#intro?t=37` or `#sign-in?t=20`. README links point to a specific revision of the player on
GitHack. After publishing a changed player or film, update the pinned revision
and test every timestamp. Linking directly to raw MP4s can trigger a download.

## Capture the workspace

Install the root dependencies with `pnpm install --frozen-lockfile`. Use a
local Chrome installation and run `pnpm web` on port 3001. Reuse an existing
server after `pnpm build` if one is already running. To drive another server
of the same build, set `OPENDEVV_BASE`, for example to `http://127.0.0.1:3181/`.
The rehearsals, captures and `pnpm test:tour` all read it.

From the repository root, run the following commands with the server active.
Use FFmpeg with libx264, FFprobe and the libwebp tool `img2webp`.

```sh
pnpm test:scenario
node tools/tour/intro.mjs
node tools/tour/capture.mjs
node tools/tour/overview.mjs
node tools/tour/gallery.mjs
node tools/tour/features.mjs
node tools/tour/preparation.mjs
```

The rehearsal checks every sample project at normal resolution. The full pass captures a 1440 × 900 CSS viewport at
four device pixels per CSS pixel, including intermediate input states
and the bounds of clicked controls. Keep the original PNGs and coordinates
under `.opendevv/tour/intro` and `.opendevv/tour/capture`. The gallery command
writes six full views and four inspector details into `docs/tour/frames`.
The feature command captures ten tools at double density. Add `--check`
to the feature or preparation command to check the interactions without replacing the PNGs.
The preparation command captures the full workspace in light mode and checks
that the relevant graph, skills and workflow controls fit inside the viewport.

[Release search](intro/search/index.html) starts oldest first. The
[rehearsal](intro.mjs) checks filtering, equal dates, workflow trust,
the approved edit and the diff sent to review. An intercepted loopback
request stands in for a local model.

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
node tools/tour/render.mjs intro --proof
node tools/tour/render.mjs sign-in --proof
node tools/tour/render.mjs intro
node tools/tour/render.mjs sign-in
pnpm verify:tour
pnpm test:tour
```

Review the full-size PNGs in `.opendevv/tour/intro-proofs` and `.opendevv/tour/sign-in-proofs` against the
[framing guide](DESIGN.md). Change the camera, labels and pointer targets in
[intro-timeline.mjs](intro-timeline.mjs) or [timeline.mjs](timeline.mjs). Adjust the transcript, score, player and tests
together when changing a chapter boundary. The renderer uses the shared
transcript at each frame and pipes lossless PNGs to FFmpeg. It verifies the
encoded streams before replacing the MP4 and the README animation.

To rebuild just the README animations from the MP4s, run
`node tools/tour/preview.mjs` from the repository root, optionally with film ids. Each silent WebP
plays the whole film once at 20 fps. Keep each animation below 10 MB.

The player checks require the server and exercise direct file playback too.
Browser timing, font rasterization and codec versions may change exact pixels
and output size. Keep each film under 50 MiB, well within the
[GitHub file limit](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github).

## Add a film

Each film has an id in [films.js](../../docs/tour/films.js). Name its
rehearsal `<id>.mjs`, its scenario `<id>/scenario.mjs`, its timeline
`<id>-timeline.mjs` and its captions `docs/tour/<id>-transcript.js`. The
sign-in film keeps its original names; [catalog.mjs](catalog.mjs) maps them.
`pnpm test:scenario` rehearses every film in the catalog. The renderer,
`narration.py`, `verify.mjs` and `preview.mjs` take the film id, for example
`node tools/tour/render.mjs overview --proof`. A film is a draft until
`index.html` links it: the player and `pnpm verify:tour` cover linked films only.
In the [overview](overview.mjs), the run fails a cart test, fixes one line
and passes, and the rehearsal checks both states in the preview. Its checkout
files sit inside a storefront of about 100 small modules that
[storefront.mjs](overview/storefront.mjs) writes under `.opendevv/tour`, so
turning the graph on shows the first index building up. The rehearsal lets
the index read 24 files at a time, the size of its progress batches, and
captures the dialog before the first batch and after each one. The renderer
plays those captures in order, as it does the typing states.
