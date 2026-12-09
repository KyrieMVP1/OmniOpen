# -*- coding: utf-8 -*-
"""
Track / mix / film stages for the OmniOpen promo voice-over.

Why not ffmpeg amix: the bundled ffmpeg (N-92722, 2018) normalises amix per
active input, so non-overlapping lines came out at different levels and clipped.
Placing each line into a silent buffer is exact and keeps levels stable.

    python voice_mix.py track
    python voice_mix.py mix
    python voice_mix.py film
"""
import array, json, os, subprocess, sys, wave

HERE = os.path.dirname(os.path.abspath(__file__))
FF = os.path.join(HERE, "node_modules", "@ffmpeg-installer", "win32-x64", "ffmpeg.exe")
VOICE_DIR = os.path.join(HERE, "voices")
SR = 48000
DURATION = 48.0
N = int(DURATION * SR)


def run(args):
    return subprocess.run(args, capture_output=True, text=True)


def lowpass_fifth():
    """Line 5 is an inner monologue: roll off highs so it sits closer, softer."""
    src = os.path.join(VOICE_DIR, "seg_05.wav")
    dst = os.path.join(VOICE_DIR, "seg_05_lp.wav")
    r = run([FF, "-y", "-i", src, "-af", "lowpass=f=7500", "-c:a", "pcm_s16le", dst])
    if r.returncode != 0:
        raise SystemExit(r.stderr[-800:])
    return dst


def read_mono(path):
    with wave.open(path, "rb") as w:
        ch, sr, n = w.getnchannels(), w.getframerate(), w.getnframes()
        data = array.array("h", w.readframes(n))
    if ch == 2:
        data = data[0::2]
    return data


def cmd_track():
    tl = json.load(open(os.path.join(VOICE_DIR, "timeline.json"), encoding="utf-8"))
    lp5 = lowpass_fifth()
    buf = array.array("h", [0]) * N
    for r in tl:
        path = lp5 if r["id"] == 5 else os.path.join(VOICE_DIR, "seg_%02d.wav" % r["id"])
        data = read_mono(path)
        if r["gain"]:
            k = 10 ** (r["gain"] / 20.0)
            data = array.array("h", [int(v * k) for v in data])
        off = int(round(r["anchor"] * SR))
        end = min(off + len(data), N)
        if off < N:
            buf[off:end] = data[: end - off]
    out = os.path.join(HERE, "voice.wav")
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(buf.tobytes())
    peak = max(abs(v) for v in buf) / 32768.0
    print("voice.wav %.2fs  peak %+.1f dBFS" % (N / SR, 20 * __import__("math").log10(peak)))


def cmd_mix():
    music = os.path.join(HERE, "audio.wav")
    voice = os.path.join(HERE, "voice.wav")
    fc = (
        "[0:a]aresample=48000,volume=-9dB[bg];"
        "[1:a]asplit=2[v1][v2];"
        # side-chain input must match the music's channel layout
        "[v2]pan=stereo|c0=c0|c1=c0[vs];"
        # music ducks ~9 dB further only while the voice is speaking
        "[bg][vs]sidechaincompress=threshold=0.16:ratio=3:attack=20:release=350[bgd];"
        "[v1]highpass=f=90,"
        "equalizer=f=3000:t=q:w=1.2:g=1.5,"
        "acompressor=threshold=-18dB:ratio=3:attack=8:release=180,"
        "pan=stereo|c0=c0|c1=c0[vc];"
        "[bgd][vc]amix=inputs=2:duration=first:dropout_transition=0,"
        "loudnorm=I=-14:TP=-1.5:LRA=9[aout]"
    )
    out = os.path.join(HERE, "mix.wav")
    r = run([FF, "-y", "-i", music, "-i", voice, "-filter_complex", fc,
             "-map", "[aout]", "-c:a", "pcm_s16le", "-ar", str(SR), out])
    if r.returncode != 0:
        raise SystemExit(r.stderr[-1500:])
    print("mix.wav %.2fs" % (os.path.getsize(out) / (SR * 2)))


def cmd_film():
    video = os.path.join(HERE, "out", "OmniOpen-promo-1080p.mp4")
    mix = os.path.join(HERE, "mix.wav")
    out = os.path.join(HERE, "out", "OmniOpen-promo-voice.mp4")
    r = run([FF, "-y", "-i", video, "-i", mix,
             "-map", "0:v:0", "-map", "1:a:0",
             "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
             "-shortest", "-movflags", "+faststart", out])
    if r.returncode != 0:
        raise SystemExit(r.stderr[-1500:])
    print("out:", out, "%.2f MB" % (os.path.getsize(out) / 1048576.0))


if __name__ == "__main__":
    {"track": cmd_track, "mix": cmd_mix, "film": cmd_film}[
        sys.argv[1] if len(sys.argv) > 1 else "track"
    ]()
