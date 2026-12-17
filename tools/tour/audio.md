# Rebuild the narration and score

Playback only needs the MP4. For a new mix, use Python 3.12, Node.js, curl,
FFmpeg and FFprobe. Run from the repository root in a dedicated environment.

```sh
python3.12 -m venv .opendevv/tour/speech/.venv
source .opendevv/tour/speech/.venv/bin/activate
python -m pip install kokoro-onnx==0.4.9 onnxruntime==1.32.0 numpy==2.5.5 espeakng-loader==0.2.4 phonemizer-fork==3.3.2
python tools/tour/narration.py intro
python tools/tour/narration.py sign-in
python tools/tour/narration.py overview
```

The first run downloads about 337 MiB of [Kokoro ONNX weights and voice data](https://huggingface.co/fastrtc/kokoro-onnx/tree/8d07950c9b6c87ce6809e9bba7bd494336217c2a).
The script verifies both SHA-256 digests before loading the files. Later
runs work offline. The script blends two US English voices locally, 78% `af_bella` and 22% `af_nicole`.
Keep the model, virtual environment and finished WAVs under the ignored
`.opendevv/tour` directory. The renderer reads `intro.wav`, `mix.wav` and `overview.wav` there.

## Edit the performance

1. Edit the JSON array in the [overview](../../docs/tour/overview-transcript.js), [detailed walkthrough](../../docs/tour/intro-transcript.js) or [investigation](../../docs/tour/transcript.js) transcript.
   Each time is in seconds. Keep captions contiguous and align the chapters
   with [the chapter list](../../docs/tour/films.js).
2. Adjust the film's entry in `DIRECTION` in [narration.py](narration.py) when changing a phrase.
   Add spoken forms for written words, such as `$50`, to `FILM_PRONUNCIATION`.
   Each take runs from its first caption through the one before the next
   take. The script rejects speech longer than its allotted time.
3. Listen along with the captions. For connected phrases, check the words
   at each internal cue boundary. A local speech recognizer can help locate
   them. Keep product names in their original spelling on screen.
4. Edit [score.mjs](score.mjs) to change the instrumental. At 96 BPM, use 24 bars for the introduction, 16 for the investigation and 20 for the overview. Speech lowers the music automatically.

The renderer checks the 48 kHz stereo WAV for exactly 2,880,000 or 1,920,000 samples per
channel, −16 LUFS within 0.5 LU and a true peak at or below −1 dBTP. Check
the final AAC track after encoding with the same measurement filter.

```sh
ffmpeg -hide_banner -nostats -i docs/tour/opendevv.mp4 -vn -af loudnorm=I=-16:TP=-2:LRA=8:print_format=json -f null -
```
