# -*- coding: utf-8 -*-
"""
Stereo mix with voice-over ducking, done in PCM so the music keeps its width.

The bundled ffmpeg (N-92722, 2018) refuses sidechaincompress when the music is
stereo and the voice is mono, and its amix normalises per active input. So:
music stays stereo, voice sits centred, and the ducking gain curve is computed
from the voice envelope and applied per block.

    python voice_mix2.py mix     -> mix.wav
    python voice_mix2.py film    -> out/OmniOpen-promo-voice.mp4
"""
import array, math, os, subprocess, sys, wave

HERE = os.path.dirname(os.path.abspath(__file__))
FF = os.path.join(HERE, "node_modules", "@ffmpeg-installer", "win32-x64", "ffmpeg.exe")
SR = 48000
BLOCK = 240            # 5 ms control rate
THRESH = 0.16          # voice above ~-16 dBFS triggers ducking
DUCK_DB = -9.0         # how far the music drops while the voice speaks
ATTACK = 0.020
RELEASE = 0.350


def run(args):
    return subprocess.run(args, capture_output=True, text=True)


def load(path):
    with wave.open(path, "rb") as w:
        ch, sr, n = w.getnchannels(), w.getframerate(), w.getnframes()
        raw = w.readframes(n)
    a = array.array("h")
    a.frombytes(raw)
    return ch, sr, a


def music_stereo_48k():
    out = os.path.join(HERE, "music48.wav")
    r = run([FF, "-y", "-i", os.path.join(HERE, "audio.wav"),
             "-af", "aresample=48000", "-ac", "2", "-c:a", "pcm_s16le", out])
    if r.returncode != 0:
        raise SystemExit(r.stderr[-800:])
    return out


def build_gain_curve(voice, nframes):
    nblocks = (nframes + BLOCK - 1) // BLOCK
    env = [0.0] * nblocks
    for i in range(nblocks):
        seg = voice[i * BLOCK:(i + 1) * BLOCK]
        if seg:
            env[i] = max(max(seg), -min(seg)) / 32768.0
    duck = 10 ** (DUCK_DB / 20.0)
    a_att = 1 - math.exp(-(BLOCK / SR) / ATTACK)
    a_rel = 1 - math.exp(-(BLOCK / SR) / RELEASE)
    g, gains = 1.0, [0.0] * nblocks
    for i, e in enumerate(env):
        target = duck if e > THRESH else 1.0
        coef = a_att if target < g else a_rel
        g += (target - g) * coef
        gains[i] = g
    return gains


def cmd_mix():
    mpath = music_stereo_48k()
    mch, _, music = load(mpath)
    vch, _, voice = load(os.path.join(HERE, "voice.wav"))
    if mch != 2 or vch != 1:
        raise SystemExit("expected stereo music + mono voice, got %d/%d" % (mch, vch))

    n = min(len(music) // 2, len(voice))
    gains = build_gain_curve(voice, n)

    out = array.array("h", [0]) * (n * 2)
    lim = 32767
    for bi, g in enumerate(gains):
        s, e = bi * BLOCK, min(bi * BLOCK + BLOCK, n)
        for k in range(s, e):
            v = voice[k]
            l = int(music[2 * k] * g) + v
            r = int(music[2 * k + 1] * g) + v
            out[2 * k] = lim if l > lim else (-lim if l < -lim else l)
            out[2 * k + 1] = lim if r > lim else (-lim if r < -lim else r)

    raw = os.path.join(HERE, "mix_raw.wav")
    with wave.open(raw, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(out.tobytes())

    final = os.path.join(HERE, "mix.wav")
    r = run([FF, "-y", "-i", raw, "-af", "loudnorm=I=-14:TP=-1.5:LRA=9",
             "-c:a", "pcm_s16le", "-ar", str(SR), final])
    if r.returncode != 0:
        raise SystemExit(r.stderr[-1200:])
    print("mix.wav %.2fs stereo" % (n / SR))


def cmd_film():
    video = os.path.join(HERE, "out", "OmniOpen-promo-1080p.mp4")
    out = os.path.join(HERE, "out", "OmniOpen-promo-voice.mp4")
    r = run([FF, "-y", "-i", video, "-i", os.path.join(HERE, "mix.wav"),
             "-map", "0:v:0", "-map", "1:a:0",
             "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ac", "2",
             "-shortest", "-movflags", "+faststart", out])
    if r.returncode != 0:
        raise SystemExit(r.stderr[-1200:])
    print(out, "%.2f MB" % (os.path.getsize(out) / 1048576.0))


if __name__ == "__main__":
    {"mix": cmd_mix, "film": cmd_film}[sys.argv[1] if len(sys.argv) > 1 else "mix"]()
