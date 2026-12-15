"""Level and loop the generated bank before it ships with the game."""

import argparse
from array import array
import math
from pathlib import Path
import subprocess
import tempfile

RATE = 44100
ROOT = Path(__file__).resolve().parents[1]
RESONATOR_HZ = {"quest-low": 261.63, "quest-middle": 329.63, "quest-high": 783.99}


def decode(executable, source, channels):
    return array("f", subprocess.check_output([
        executable, "-v", "error", "-i", str(source), "-f", "f32le",
        "-ac", str(channels), "-ar", str(RATE), "pipe:1",
    ]))


def crossfade_loop(samples, overlap, channels):
    """Keep the loop's head and tail phase-continuous at the splice."""
    frames = len(samples) // channels
    overlap = min(overlap, frames // 4)
    if not overlap:
        return samples
    middle = samples[overlap * channels:-overlap * channels]
    for frame in range(overlap):
        blend = .5 - .5 * math.cos(math.pi * (frame + 1) / (overlap + 1))
        tail = (frames - overlap + frame) * channels
        head = frame * channels
        for channel in range(channels):
            middle.append(samples[tail + channel] * (1 - blend) + samples[head + channel] * blend)
    return middle


def master(executable, source, target):
    music = source.stem.startswith("theme-")
    ambience = source.stem.startswith("ambient-")
    channels = 2 if music or ambience else 1
    samples = decode(executable, source, channels)
    frequency = RESONATOR_HZ.get(source.stem)
    if frequency and samples:
        # Keep the generated strike while giving each puzzle note a clear pitch.
        ring_level = 2.25 * math.sqrt(sum(sample * sample for sample in samples) / len(samples))
        for index, sample in enumerate(samples):
            elapsed = index / RATE
            phase = math.tau * frequency * elapsed
            envelope = min(1, elapsed / .008) * math.exp(-elapsed / .23)
            samples[index] = .28 * sample + ring_level * envelope * (math.sin(phase) + .12 * math.sin(phase * 2))
    if music or ambience:
        samples = crossfade_loop(samples, round(RATE * (.62 if music else .30)), channels)
    elif len(samples) > int(RATE * .015):
        tail = round(RATE * .015)
        for index in range(tail):
            samples[len(samples) - tail + index] *= 1 - index / (tail - 1)
    peak = max(map(abs, samples))
    rms = math.sqrt(sum(sample * sample for sample in samples) / len(samples))
    if rms < .0004 or not math.isfinite(peak):
        raise ValueError(f"{source.name}: missing or invalid audio")
    target_db = -20 if music else -27 if ambience else -21
    gain = min(3, 10 ** (target_db / 20) / rms, .82 / peak)
    mastered = array("f", (sample * gain for sample in samples))
    subprocess.run([
        executable, "-v", "error", "-y", "-f", "f32le", "-ar", str(RATE),
        "-ac", str(channels), "-i", "pipe:0", "-map_metadata", "-1",
        "-c:a", "libmp3lame", "-q:a", "3" if music else "4", str(target),
    ], input=mastered.tobytes(), check=True)
    decoded = decode(executable, target, channels)
    if abs(len(decoded) - len(mastered)) > channels * 64:
        raise ValueError(f"{target.name}: encoder changed loop length")
    return len(decoded) / RATE / channels


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    parser.add_argument("--source", type=Path, default=Path(tempfile.gettempdir()) / "tigel-elevenlabs")
    parser.add_argument("--output", type=Path, default=ROOT / "audio" / "bank")
    args = parser.parse_args()
    if args.source.resolve() == args.output.resolve():
        parser.error("Use separate source and output directories.")
    files = sorted(args.source.glob("*.mp3"))
    if not files:
        parser.error("No source files found.")
    args.output.mkdir(parents=True, exist_ok=True)
    for source in files:
        with tempfile.TemporaryDirectory(dir=args.output) as tmp:
            candidate = Path(tmp) / source.name
            length = master(args.ffmpeg, source, candidate)
            candidate.replace(args.output / source.name)
        print(f"{source.stem}: {length:.2f} s", flush=True)


if __name__ == "__main__":
    main()
