# Rebuild the narration and score

Playback only needs the MP4. For a new mix, use Python 3.12, Node.js, curl,
FFmpeg and FFprobe. Run from the repository root in a dedicated environment.

```sh
python3.12 -m venv .opendevv/tour/speech/.venv
source .opendevv/tour/speech/.venv/bin/activate
python -m pip install kokoro-onnx==0.4.9 onnxruntime==1.32.0 numpy==2.5.5 espeakng-loader==0.2.4 phonemizer-fork==3.3.2
python tools/tour/narration.py
```

The first run downloads about 337 MiB of [Kokoro ONNX weights and voice data](https://huggingface.co/fastrtc/kokoro-onnx/tree/8d07950c9b6c87ce6809e9bba7bd494336217c2a).
The script verifies both SHA-256 digests before loading the files. Later
runs work offline. The script uses the US English `af_heart` voice locally.
Keep the model, virtual environment and finished WAV under the ignored
`.opendevv/tour` directory. The film renderer reads `.opendevv/tour/mix.wav`.

## Edit the performance

1. Edit the JSON array in [the shared transcript](../../docs/tour/transcript.js).
   Each time is in seconds. Keep captions contiguous and align the chapters
   at 0, 20 and 30 seconds.
2. Adjust `direction` in [narration.py](narration.py) when changing a phrase.
   Each take runs from its first caption through the one before the next
   take. The script rejects speech longer than its allotted time.
3. Listen along with the captions. For connected phrases, check the words
   at each internal cue boundary. A local speech recognizer can help locate
   them. Keep product names in their original spelling on screen.
4. Edit [score.mjs](score.mjs) to change the instrumental. Its 16 bars
   at 96 BPM cover exactly 40 seconds. Speech lowers the music automatically.

The renderer checks the 48 kHz stereo WAV for exactly 1,920,000 samples per
channel, −16 LUFS within 0.5 LU and a true peak at or below −1 dBTP. Check
the final AAC track after encoding with the same measurement filter.

```sh
ffmpeg -hide_banner -nostats -i docs/tour/opendevv.mp4 -vn -af loudnorm=I=-16:TP=-2:LRA=8:print_format=json -f null -
```
