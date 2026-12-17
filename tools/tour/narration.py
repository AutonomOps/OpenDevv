"""Render a local English voice and mix it with the score. See audio.md."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import onnxruntime
from kokoro_onnx import Kokoro

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUTPUT = ROOT / ".opendevv/tour"
CACHE = OUTPUT / "speech"
SOURCE = "https://huggingface.co/fastrtc/kokoro-onnx/resolve/8d07950c9b6c87ce6809e9bba7bd494336217c2a"

VOICE_RATE = 24000
MIX_RATE = 48000

# Per film: the caption count, then each take's first caption index, pause
# before speaking in seconds and reading speed.
DIRECTION = {
    "intro": (22, [
        (0, .25, .93), (1, .12, .95), (2, .15, 1.00), (3, .10, .94),
        (5, .24, .92), (6, .13, .94), (7, .15, .94), (8, .22, .91),
        (9, .08, .92), (10, .08, .88), (11, .08, .92), (12, .17, .92), (13, .16, .98), (14, .18, .92),
        (15, .07, .96), (16, .10, .95), (17, .05, .98), (18, .22, .91),
        (20, .08, .96), (21, .04, .99),
    ]),
    "sign-in": (17, [
        (0, .08, 1.10), (1, .09, .96), (2, .08, 1.01), (3, .14, .99),
        (4, .04, .99), (5, .06, .99), (6, .05, .98),
        (7, .12, .96), (8, .05, .98), (9, .23, .91), (10, .08, .95),
        (11, .06, .97), (12, .06, .99), (13, .09, .96), (14, .09, .96),
        (15, .07, .96),
    ]),
    "overview": (20, [
        (0, .25, .95), (2, .15, .98), (3, .10, .95), (5, .15, .95),
        (6, .08, 1.02),
        (9, .12, .95), (10, .10, .95), (12, .15, .95), (13, .10, .95),
        (15, .12, .95), (16, .10, .95), (18, .15, .95),
    ]),
}

# Spoken forms, applied in order. Captions keep the written form.
PRONUNCIATION = {"’": "'", "OpenDevv": "Open Dev", "CodeHawk": "Code Hawk"}
FILM_PRONUNCIATION = {"overview": {"$50": "fifty dollars"}}


def asset(name, sha):
    def verify(path):
        with path.open("rb") as data:
            if hashlib.file_digest(data, "sha256").hexdigest() != sha:
                raise ValueError(f"Unexpected checksum for {path}")

    path = CACHE / name
    if not path.exists():
        with tempfile.TemporaryDirectory(dir=CACHE) as directory:
            part = Path(directory) / name
            subprocess.run(["curl", "-fL", "--retry", "2", "--max-time", "900",
                            "--output", part, f"{SOURCE}/{name}"], check=True)
            verify(part)
            part.replace(path)
    else:
        verify(path)
    return str(path)


def catalog(film):
    # The player's entry and the authoring file names, as the renderer reads them.
    script = ("import {films, sources} from './catalog.mjs'; const id = process.argv[1];"
              " process.stdout.write(JSON.stringify({...sources(id), ...films[id]}))")
    return json.loads(subprocess.check_output(["node", "--input-type=module", "-e", script, film], cwd=HERE))


def narration(film):
    # The offline player and the film share the same text. Synthesize connected
    # clauses as one utterance to keep the natural rise and fall of a sentence.
    duration = film["duration"]
    count, direction = DIRECTION[film["id"]]
    script = (ROOT / "docs/tour" / film["transcript"]).read_text(encoding="utf-8")
    cues = json.loads(script.removeprefix(f"window.{film['captions']} = "))
    if (len(cues) != count or cues[0]["start"] != 0 or cues[-1]["end"] != duration
            or any(a["end"] != b["start"] for a, b in zip(cues, cues[1:]))
            or any(c["end"] <= c["start"] or not c["text"].strip() for c in cues)):
        raise ValueError("Check the transcript against the voice direction")
    onnxruntime.set_seed(4242)
    model = Kokoro(
        asset("kokoro-v1.0.onnx", "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5"),
        asset("voices-v1.0.bin", "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d"),
    )
    spellings = {**PRONUNCIATION, **FILM_PRONUNCIATION.get(film["id"], {})}
    # Keep the articulation of Bella with a softer delivery, using the same
    # speaker embedding for every film, pauses and the final questions.
    voice = .78 * model.get_voice_style("af_bella") + .22 * model.get_voice_style("af_nicole")
    track = np.zeros(VOICE_RATE * duration, dtype="<f4")
    for i, (first, pause, speed) in enumerate(direction):
        end = direction[i + 1][0] if i + 1 < len(direction) else len(cues)
        text = " ".join(c["text"] for c in cues[first:end])
        spoken = text
        for written, said in spellings.items():
            spoken = spoken.replace(written, said)
        clip, rate = model.create(spoken, voice=voice, speed=speed, lang="en-us")
        onset = round((cues[first]["start"] + pause) * VOICE_RATE)
        limit = round(cues[end - 1]["end"] * VOICE_RATE)
        # Retake a late phrase at a slightly quicker cadence. Never cut words
        # or let a late syllable overwrite the following take.
        if len(clip) > limit - onset:
            speed = min(1.15, speed * len(clip) / (limit - onset) * 1.04)
            clip, rate = model.create(spoken, voice=voice, speed=speed, lang="en-us")
        release = onset + len(clip)
        print(f"{onset / VOICE_RATE:5.2f} – {release / VOICE_RATE:5.2f}   {text}")
        if rate != VOICE_RATE or not np.isfinite(clip).all() or np.max(np.abs(clip)) < .01:
            raise ValueError(f"Invalid speech for {text}")
        if release > limit:
            raise ValueError(f"Retake is too long for its slot: {text}")
        # Ease both ends over 5 ms in case the model's silence trim cuts a cycle.
        fade = np.linspace(0, 1, VOICE_RATE // 200)
        clip[:len(fade)] *= fade
        clip[-len(fade):] *= fade[::-1]
        track[onset:release] = clip
    return track


def measure(path):
    result = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af",
         "loudnorm=I=-16:TP=-2:LRA=8:print_format=json", "-f", "null", "-"],
        capture_output=True, check=True, text=True,
    )
    # Newer FFmpeg builds may append a muxing summary after the JSON.
    levels, _ = json.JSONDecoder().raw_decode(result.stderr[result.stderr.rindex("{"):])
    return levels


def mix(directory, film):
    duration = film["duration"]
    track = directory / "voice.f32"
    narration(film).tofile(track)
    music = directory / "keys.s16"
    with music.open("wb") as stream:
        subprocess.run(["node", "--input-type=module", "-e",
                        "import {score} from './score.mjs'; process.stdout.write(score({stereo:true, duration:Number(process.argv[1])}))", str(duration)],
                       cwd=HERE, stdout=stream, check=True)
    if music.stat().st_size != MIX_RATE * duration * 2 * 2:
        raise ValueError("Score does not cover the film")
    # Duck the score from the actual speech envelope. Keep a little room
    # above the final peaks for reconstruction after AAC encoding.
    raw = directory / "combined.wav"
    filters = (
        "[0:a]aresample=48000,highpass=f=65,acompressor=threshold=0.12:ratio=2.5:"
        "attack=7:release=110,asplit=2[key][mono];"
        f"[1:a]volume=-17dB,afade=t=out:st={duration-1}:d=1[bed];"
        "[bed][key]sidechaincompress=threshold=0.025:ratio=2:attack=35:release=400[quiet];"
        "[mono]pan=stereo|c0=c0|c1=c0[speech];"
        "[speech][quiet]amix=inputs=2:normalize=0"
    )
    subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(VOICE_RATE),
                    "-ac", "1", "-i", track, "-f", "s16le", "-ar", str(MIX_RATE),
                    "-ac", "2", "-i", music, "-filter_complex", filters,
                    "-c:a", "pcm_f32le", raw], check=True)
    levels = measure(raw)
    normalize = (
        "loudnorm=I=-16:TP=-2:LRA=8:linear=true:"
        f"measured_I={levels['input_i']}:measured_TP={levels['input_tp']}:"
        f"measured_LRA={levels['input_lra']}:measured_thresh={levels['input_thresh']}:"
        f"offset={levels['target_offset']}"
    )
    master = directory / "mix.wav"
    subprocess.run(["ffmpeg", "-v", "error", "-i", raw, "-af", normalize,
                    "-ar", str(MIX_RATE), "-c:a", "pcm_s24le", master], check=True)
    verify(master, duration)
    master.replace(OUTPUT / film["track"])


def verify(path, duration):
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-select_streams", "a:0", "-show_streams",
        "-of", "json", path]))["streams"][0]
    if (int(info["sample_rate"]) != MIX_RATE or info["channels"] != 2
            or int(info["duration_ts"]) != duration * MIX_RATE):
        raise ValueError(f"Expected exactly {duration} seconds of stereo PCM at 48 kHz")
    levels = measure(path)
    print(f"{levels['input_i']} LUFS, {levels['input_tp']} dBTP")
    if not (-16.5 <= float(levels["input_i"]) <= -15.5 and float(levels["input_tp"]) <= -1):
        raise ValueError("Master outside the release loudness range")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("film", help="a film id from docs/tour/films.js, such as intro")
    args = parser.parse_args()
    film = {**catalog(args.film), "id": args.film}
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUTPUT) as folder:
        mix(Path(folder), film)
