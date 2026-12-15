"""Generate game assets through ElevenLabs. Set ELEVENLABS_API_KEY outside the project."""

import argparse
import concurrent.futures
import json
import os
from pathlib import Path
import tempfile
import urllib.error
import urllib.request
import runpy

ASSETS = Path(tempfile.gettempdir()) / "tigel-elevenlabs"
API = "https://api.elevenlabs.io/v1/"
SFX = {
    "water": (0.85, "A single small pour from a glass vial into water, bright splash, close and dry"),
    "powder": (0.7, "A pinch of dry granular powder sprinkled onto a copper bowl, delicate papery grit"),
    "crystal": (0.76, "One small crystal dropped into an iron cauldron: clear glassy tick and a faint sing"),
    "metal": (0.68, "Small heavy iron fragment striking the side of a seasoned metal cauldron, short warm clang"),
    "bubble": (0.83, "Two quiet thick liquid bubbles pop inside a heavy alchemy cauldron"),
    "stir": (0.92, "A wooden spoon makes one circular sweep through viscous liquid with a subtle scrape"),
    "filter": (1.2, "Fine gravel sifts through cloth with two soft drips into a glass flask"),
    "distill": (1.25, "Quiet boiling breath through a copper coil followed by clear drops into a vial"),
    "quench": (1.1, "Hot iron enters cold water: a short initial splash then quick soft steam hiss"),
    "ready": (0.9, "A compact ascending two-note wooden and glass chime, warm, clear, soft finish"),
    "warning": (0.76, "Two tense descending metallic clicks and a dry mechanism tick, clear danger cue"),
    "rock": (1.05, "Heavy rough stone strikes a rocky cave floor, low impact and small gravel settling"),
    "icicle": (0.91, "A suspended icicle snaps then splinters on stone, brittle crystalline crack"),
    "cart": (1.55, "An old loaded minecart rolls by on narrow steel rails, gritty wheels and two rail joints"),
    "jet": (1.1, "Short pressurized steam jet through a narrow valve, sharp onset and quickly trailing hiss"),
    "spore": (0.98, "A damp fungus pod lets loose a close short puff of powdery spores"),
    "shell": (0.7, "A large underwater shell snaps shut, blunt watery clack and one little bubble"),
    "beam": (0.8, "Short bright electrical sweep with a charged leading transient and soft end"),
    "saw": (1.2, "A suspended steel saw swings past, airy metallic swish with chain tension creak"),
    "fire": (1.0, "One tight fire flare, soft thump, rising orange flame crackle then clean decay"),
    "frost": (1.15, "A patch of water freezes rapidly, tiny icy crackles start at center and spread outward"),
    "shock": (0.64, "One dry electrical arc across metal, crisp crack then very short sizzling tail"),
    "acid": (0.87, "A drop hits metal and fizzes sharply, small bubbles, then a soft hiss"),
    "heal": (0.95, "An intimate rising pair of glass tones, gentle and reassuring, short decay"),
    "step": (0.56, "One leather boot step on compact damp stone, soft grit"),
    "jump": (0.56, "A short cloth and boot swish as a small character springs from stone"),
    "hit": (0.57, "Short impact on padded leather, tight low-mid body hit"),
    "ricochet": (0.72, "A blade glances off stone, bright quick metallic ping and a single scratch"),
    "lever": (0.73, "An old brass lever moves into its notch with a clear mechanical click"),
    "boss": (1.25, "A short deep supernatural pulse and distant stony groan, readable transition cue"),
    "growth": (1.1, "A small living root unfurls, tiny wet leaf clicks and a soft upward flutter"),
    "steam": (1.3, "A warm exhalation of steam from a cauldron, airy with subtle boiling underneath"),
    "rumble": (1.18, "Low distant shifting rock with a brief soft subterranean vibration"),
    "step-ice": (0.53, "One leather boot makes a light crisp crunchy step on glazed cave ice"),
    "step-root": (0.54, "One soft footstep on a wet woody root with a leaf rustle"),
    "step-crystal": (0.58, "One light boot step on mineral gravel, subtle glassy grains and no chime"),
    "step-rail": (0.55, "One quiet boot step on a wooden mine railway sleeper, slight hollow timber knock"),
    "step-ash": (0.54, "One boot presses into fine dry volcanic ash, gentle crunchy puff"),
    "step-wet": (0.55, "One boot step on shallow water, quick small splash and soft sole contact"),
}
AMBIENCE = [
    "An enclosed stone cave, sparse individual drops and a low airy opening, no distinct close events",
    "A quiet glacial cavern, very soft cold wind through cracks and occasional remote ice creak",
    "Sheltered underground jungle with faint insects, soft humid leaves and dripping water",
    "A quiet cosmic mineral cavern, deep slow air movement and faint distant hollow resonances",
    "An abandoned mine passage, very soft wooden timber creaks and remote draft in ventilation",
    "A sheltered volcanic cavern, very low warm rumble and distant faint steam",
    "A submerged cavern, soft deep water movement and remote muted bubble textures",
]
MUSIC = [
    "Stone cave, sparse felt piano, resonant low dulcimer and warm restrained bowed bass",
    "Glacial cavern, glass mallets, soft cold airy pads and delicate icy harmonics",
    "Underground jungle, muted wooden mallets, botanical textures, soft hand percussion",
    "Cosmic crystal cave, slow analog arpeggio, resonant pads and occasional crystalline bell",
    "Old mine, low brushed percussion, bowed strings and a quiet uneven mechanical pulse",
    "Volcanic shaft, controlled bass heartbeat, skin percussion and low uneasy harmonic beds",
    "Submerged cavern, slow mallet tones, filtered soft synth and a gently moving bass current",
]
SFX_SUFFIX = ". One isolated game sound, no music, no voice, no background ambience. Clean transient and short tail."
MUSIC_SUFFIX = (
    ". Original instrumental exploration soundtrack for a pixel-art alchemy platform game. "
    "Understated dynamics, cohesive with a dark fantasy cave world. A self-contained repeating phrase, "
    "matching harmonic and rhythmic character at both ends, immediate stable atmosphere, no intro, outro, "
    "cadence, fade, climax, voices or sound effects. Leave headroom for gameplay."
)


def build_jobs():
    jobs = {name: ("sound-generation", {
        "text": prompt + SFX_SUFFIX, "duration_seconds": length,
        "model_id": "eleven_text_to_sound_v3", "prompt_influence": 0.46,
    }) for name, (length, prompt) in SFX.items()}
    for index, prompt in enumerate(AMBIENCE):
        jobs[f"ambient-{index}"] = ("sound-generation", {
            "text": prompt + ". Seamless game ambience loop, moderately quiet, no voice or musical pulse.",
            "duration_seconds": 8, "loop": True, "model_id": "eleven_text_to_sound_v3",
        })
    for index, prompt in enumerate(MUSIC):
        jobs[f"theme-{index}"] = ("music", {
            "prompt": prompt + MUSIC_SUFFIX, "music_length_ms": 32000,
            "model_id": "music_v2_5", "force_instrumental": True,
        })
    return jobs


def expansion_jobs():
    extra = runpy.run_path(str(Path(__file__).with_name("extra-audio.py")))["extra_cues"]()
    return {name: ("sound-generation", {
        "text": prompt + SFX_SUFFIX, "duration_seconds": length,
        "model_id": "eleven_text_to_sound_v3", "prompt_influence": 0.53,
    }) for name, (length, prompt) in extra.items()}


def valid_mp3(data, seconds=0):
    """Walk every MPEG Layer III frame, including VBR streams and optional ID3 tags."""
    start, end = 0, len(data)
    if data.startswith(b"ID3"):
        if end < 10 or any(b & 128 for b in data[6:10]):
            return False
        start = 10 + sum(b << shift for b, shift in zip(data[6:10], (21, 14, 7, 0)))
        if data[3] == 4 and data[5] & 16:
            start += 10
    if data[-128:-125] == b"TAG":
        end -= 128
    duration = 0
    frames = 0
    expected = None
    while start < end:
        if start + 4 > end:
            return False
        sync, flags, info, channels = data[start:start + 4]
        version, rate, bitrate = (flags >> 3) & 3, (info >> 2) & 3, info >> 4
        if sync != 255 or flags & 0xE6 != 0xE2 or version == 1 or rate == 3 or bitrate in (0, 15):
            return False
        hz = (44100, 48000, 32000)[rate] // {3: 1, 2: 2, 0: 4}[version]
        rates = ((32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320)
                 if version == 3 else (8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160))
        samples = 1152 if version == 3 else 576
        if not frames:
            mono = channels >> 6 == 3
            side = (17 if mono else 32) if version == 3 else (9 if mono else 17)
            offset = start + 4 + side + (0 if flags & 1 else 2)
            if data[offset:offset+4] in (b"Xing", b"Info") and offset + 12 <= end and data[offset+7] & 1:
                expected = int.from_bytes(data[offset+8:offset+12], "big")
        start += samples * 125 * rates[bitrate-1] // hz + ((info >> 1) & 1)
        duration += samples / hz
        frames += 1
    return (start == end and frames >= 2 and duration >= seconds * .85
            and (expected is None or frames in (expected, expected+1)))


def store_audio(target, data):
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        pending = Path(tmp) / target.name
        pending.write_bytes(data)
        pending.replace(target)


def generate(key, name, job, output):
    endpoint, payload = job
    target = output / f"{name}.mp3"
    duration = payload.get("duration_seconds", payload.get("music_length_ms", 0) / 1000)
    if target.is_file() and valid_mp3(target.read_bytes(), duration):
        return "kept", name, target.stat().st_size
    request = urllib.request.Request(
        API + endpoint + "?output_format=mp3_44100_128",
        json.dumps(payload).encode(),
        {"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=220) as response:
            data = response.read()
            media_type = response.headers.get_content_type()
            if not media_type.startswith("audio/") or not valid_mp3(data, duration):
                return "error", name, f"invalid_audio {media_type} {len(data)} bytes"
            store_audio(target, data)
            return "ok", name, f"{len(data)} bytes; character-cost={response.headers.get('character-cost', 'unreported')}"
    except urllib.error.HTTPError as error:
        try:
            detail = json.loads(error.read()).get("detail", {})
            code = detail.get("status", detail.get("code", "unknown")) if isinstance(detail, dict) else "validation"
            message = detail.get("message", "") if isinstance(detail, dict) and error.code in (401, 403, 429) else ""
            message = str(message).replace(key, "[redacted]")[:180]
        except (ValueError, TypeError):
            code, message = "unknown", ""
        return "error", name, f"HTTP {error.code} {code} {message}"
    except (OSError, TimeoutError) as error:
        return "error", name, type(error).__name__


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("names", nargs="*", help="Asset names. Omit for all ungenerated assets.")
    parser.add_argument("--group", choices=("sfx", "ambience", "music", "expansion"))
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--output", type=Path, default=ASSETS)
    args = parser.parse_args()
    key = os.environ.get("ELEVENLABS_API_KEY")
    if not key:
        parser.error("Set ELEVENLABS_API_KEY before running this tool.")
    jobs = expansion_jobs() if args.group == "expansion" else build_jobs()
    names = args.names or list(jobs)
    if args.group and args.group != "expansion":
        names = [name for name in names if (
            name.startswith("theme-") if args.group == "music"
            else name.startswith("ambient-") if args.group == "ambience" else name in SFX
        )]
    unknown = set(names) - jobs.keys()
    if unknown:
        parser.error(f"Unknown assets: {', '.join(sorted(unknown))}")
    args.output.mkdir(parents=True, exist_ok=True)
    # Keep batches small so permission or quota failures stop further requests.
    code = 0
    workers = min(3, max(1, args.workers))
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for start in range(0, len(names), workers):
            results = pool.map(lambda name: generate(key, name, jobs[name], args.output), names[start:start + workers])
            failed = False
            for status, name, detail in results:
                print(status, name, detail, flush=True)
                failed |= status == "error"
            if failed:
                code = 1
                break
    return code


if __name__ == "__main__":
    raise SystemExit(main())
