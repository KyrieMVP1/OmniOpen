# -*- coding: utf-8 -*-
"""
OmniOpen 宣传片 · 纯配音版（无背景音乐）

    python tts_voice.py build   逐句分小段合成 + 去噪，打印时长与停顿
    python tts_voice.py track   按画面锚点组装 48s 人声轨 -> voice_only.wav
    python tts_voice.py film    替换视频音轨 -> out/OmniOpen-promo-voiceonly.mp4
    python tts_voice.py stats   测量成片电平与静音段噪声

设计要点
  * 一句话拆成若干小段分别合成，中间插入 110-260ms 停顿：整句一次合成会读成
    播音腔，拆开才有"边想边说"的语气。
  * 每段单独给语速/音高，形成起伏：平静 -> 泄气 -> 独白 -> 亮起来 -> 收尾上扬。
  * 去噪：silenceremove 裁首尾 + highpass + afftdn 频谱降噪 + agate 扩展门，
    句间是真正的数字静音（Python 写 0），不留一点底噪。
  * 只保留人声：不加载 audio.wav，不做 ducking，不做侧链。
"""
import array, asyncio, json, math, os, re, subprocess, sys, wave

import edge_tts

HERE = os.path.dirname(os.path.abspath(__file__))
FF = os.path.join(HERE, "node_modules", "@ffmpeg-installer", "win32-x64", "ffmpeg.exe")
VDIR = os.path.join(HERE, "voices_only")
SR = 48000
DURATION = 48.0
VOICE = "zh-CN-YunxiNeural"
BASE_RATE = 10          # global +10% (Yunxi default ~249 chars/min -> ~274)
TARGET_RMS = 0.100      # 每句归一化到 -20 dBFS，再按情绪加减
LIMIT = 0.62

# id, 锚点(秒)|"chain", 增益(dB), 附加滤镜, [(文本, 语速偏移, 音高Hz, 后接停顿ms), ...], 说明
SEGMENTS = [
    (1, 0.35, 0.0, "", [
        ("上午十点，", -4, -2, 150),
        ("同事发来八个文件。", -4, -1, 0)], "平静叙述"),
    (2, 2.95, 0.4, "", [
        ("八个格式，", 0, 0, 110),
        ("六个软件。", 2, -3, 0)], "有点无奈"),
    (3, "chain", -0.5, "", [
        ("装到第四个，", -4, -4, 0)], "下沉；后停 0.6s"),
    (4, "chain", -1.5, "", [
        ("我不装了。", -10, -9, 0)], "泄气；后停 0.8s"),
    (5, "chain", -3.5, ",lowpass=f=7500", [
        ("我就想……", -8, -5, 260),
        ("能不能只装一个。", -10, -7, 0)], "内心独白，轻"),
    (6, 11.60, 1.0, "", [
        ("万开，", 0, 4, 160),
        ("OmniOpen。", 4, 9, 0)], "首次出现产品名，亮起来"),
    (7, 14.60, 0.0, "", [
        ("十二类格式，", 2, 3, 110),
        ("双击就开。", 4, 5, 0)], "明快"),
    (8, 17.60, 0.5, "", [
        ("同事那八个文件，", 0, 2, 110),
        ("一屏全开着。", 2, 4, 0)], "轻松回扣"),
    (9, 20.90, -0.5, "", [
        ("就是它了。", -2, 3, 0)], "满足，收一点"),
    (10, 23.60, 0.0, "", [
        ("三维的拖进来就能转，", 0, 1, 120),
        ("还能量尺寸。", 2, 2, 0)], "展示"),
    (11, 27.50, 0.0, "", [
        ("电路图看器件连线，", 0, 0, 120),
        ("PCB 分层看走线。", 0, 1, 0)], "展示"),
    (12, 31.90, 0.5, "", [
        ("STEP 不装 CAD，", 0, 2, 110),
        ("也能看结构。", 2, 3, 0)], "展示"),
    (13, 35.80, -1.0, "", [
        ("全在本机跑，", -3, -3, 110),
        ("不联网。", -5, -5, 0)], "认真，压低"),
    (14, 38.50, -0.5, "", [
        ("连公司加密的文件，", -2, -2, 110),
        ("也能认出来。", 0, 0, 0)], "认真"),
    (15, 41.90, 0.5, "", [
        ("现在同事发什么，", 2, 4, 110),
        ("我都不慌了。", 4, 6, 0)], "放松，上扬"),
    (16, 45.30, 1.0, "", [
        ("开源免费，", 2, 5, 110),
        ("搜 OmniOpen。", 4, 8, 0)], "行动号召"),
]

PAUSE_AFTER = {2: 0.40, 3: 0.60, 4: 0.80}   # 指定停顿，锚点由前句结尾推算


def run(args):
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr[-900:])
    return r


def load(path):
    with wave.open(path, "rb") as w:
        n, sr, ch = w.getnframes(), w.getframerate(), w.getnchannels()
        a = array.array("h")
        a.frombytes(w.readframes(n))
    return a, sr, ch


def save(path, a, ch=1):
    with wave.open(path, "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(a.tobytes())


def dur_of(path):
    a, sr, ch = load(path)
    return len(a) / ch / sr


def clean_wav(src_mp3, dst):
    """裁首尾静音 -> 高通 -> 频谱降噪 -> 扩展门 -> 音色修整 -> 48k 单声道"""
    af = (
        "aresample=48000,"
        "silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.03,"
        "areverse,"
        "silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.03,"
        "areverse,"
        "highpass=f=78,"
        "afftdn=nr=20:nf=-52:tn=1,"
        "agate=threshold=0.0045:ratio=4:attack=5:release=140:detection=rms,"
        "acompressor=threshold=0.1:ratio=2.2:attack=6:release=160:knee=4:detection=rms,"
        "equalizer=f=3000:t=q:w=1.1:g=1.6,"
        "equalizer=f=6500:t=q:w=1.4:g=-1.6,"
        "aformat=channel_layouts=mono"
    )
    run([FF, "-y", "-i", src_mp3, "-af", af, "-c:a", "pcm_s16le", "-ar", str(SR), dst])


def voiced_rms(a, sr):
    win = int(0.02 * sr)
    acc, cnt = 0.0, 0
    for i in range(0, len(a) - win, win):
        s = a[i:i + win]
        r = math.sqrt(sum(x * x for x in s) / win) / 32768.0
        if r > 0.006:                      # 只统计真正发声的窗，避免静音拉低
            acc += r * r
            cnt += 1
    return math.sqrt(acc / cnt) if cnt else 0.0


async def synth_part(text, rate, pitch, path_mp3):
    r = BASE_RATE + rate
    c = edge_tts.Communicate(text, VOICE, rate="%+d%%" % r, pitch="%+dHz" % pitch)
    await c.save(path_mp3)


async def cmd_build():
    os.makedirs(VDIR, exist_ok=True)
    tl, prev_end = [], 0.0
    print("%3s %6s %6s %5s %5s  %s" % ("#", "起", "止", "时长", "停顿", "文本 / 语气"))
    for sid, anchor, gain, extra, parts, note in SEGMENTS:
        if anchor == "chain":
            anchor = prev_end + PAUSE_AFTER[sid - 1]
        buf, ptxt = array.array("h"), []
        for k, (text, rate, pitch, pause) in enumerate(parts):
            mp3 = os.path.join(VDIR, "p_%02d_%d.mp3" % (sid, k))
            wav = os.path.join(VDIR, "p_%02d_%d.wav" % (sid, k))
            await synth_part(text, rate, pitch, mp3)
            clean_wav(mp3, wav)
            a, sr, ch = load(wav)
            rms = voiced_rms(a, sr)
            scale = (TARGET_RMS / rms) if rms > 0 else 1.0
            buf.extend(max(-32768, min(32767, int(x * scale))) for x in a)
            if pause:
                buf.extend([0] * int(sr * pause / 1000))
            ptxt.append(text)
        rms = voiced_rms(buf, SR)
        g = 10 ** (gain / 20.0) * ((TARGET_RMS / rms) if rms > 0 else 1.0)
        buf = array.array("h", (max(-32768, min(32767, int(x * g))) for x in buf))
        seg_wav = os.path.join(VDIR, "seg_%02d.wav" % sid)
        save(seg_wav, buf)
        d = len(buf) / SR
        end = anchor + d
        gap = anchor - prev_end
        flag = "  ? 与上句重叠" if anchor < prev_end - 0.01 else ""
        print("%3d %6.2f %6.2f %5.2f %5.2f  %s%s" % (sid, anchor, end, d, gap, "".join(ptxt), flag))
        tl.append({"id": sid, "anchor": round(anchor, 3), "dur": round(d, 3),
                   "gain": gain, "extra": extra, "text": "".join(ptxt), "note": note})
        prev_end = end
    json.dump(tl, open(os.path.join(VDIR, "timeline.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=2)
    print("\n末句止于 %.2fs / 片长 %.0fs" % (prev_end, DURATION))


def cmd_track():
    tl = json.load(open(os.path.join(VDIR, "timeline.json"), encoding="utf-8"))
    buf = [0.0] * int(DURATION * SR)
    for r in tl:
        a, sr, ch = load(os.path.join(VDIR, "seg_%02d.wav" % r["id"]))
        if r["extra"]:
            tmp = os.path.join(VDIR, "tmp_eq.wav")
            run([FF, "-y", "-i", os.path.join(VDIR, "seg_%02d.wav" % r["id"]),
                 "-af", "highpass=f=78" + r["extra"], "-c:a", "pcm_s16le", "-ar", str(SR), tmp])
            a, sr, ch = load(tmp)
        off = int(round(r["anchor"] * SR))
        for i, v in enumerate(a):
            j = off + i
            if j < len(buf):
                buf[j] += v / 32768.0
    peak = max(abs(x) for x in buf) or 1.0
    k = LIMIT / peak if peak > LIMIT else 1.0
    out = array.array("h", (int(max(-1.0, min(1.0, x * k)) * 32767) for x in buf))
    stereo = array.array("h", [0]) * (len(out) * 2)
    stereo[0::2] = out
    stereo[1::2] = out
    raw = os.path.join(HERE, "voice_only_raw.wav")
    save(raw, stereo, ch=2)
    final = os.path.join(HERE, "voice_only.wav")
    run([FF, "-y", "-i", raw, "-af", "loudnorm=I=-16:TP=-1.5:LRA=7",
         "-c:a", "pcm_s16le", "-ar", str(SR), final])
    print("voice_only.wav %.2fs stereo, peak %.1f dBFS" %
          (len(out) / SR, 20 * math.log10(peak)))


def cmd_film():
    video = os.path.join(HERE, "out", "OmniOpen-promo-1080p.mp4")
    out = os.path.join(HERE, "out", "OmniOpen-promo-voiceonly.mp4")
    run([FF, "-y", "-i", video, "-i", os.path.join(HERE, "voice_only.wav"),
         "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
         "-c:a", "aac", "-b:a", "160k", "-ac", "2", "-ar", "48000",
         "-shortest", "-movflags", "+faststart", out])
    print(out, "%.2f MB" % (os.path.getsize(out) / 1048576.0))


def cmd_stats():
    mix = os.path.join(HERE, "voice_only.wav")
    r = run([FF, "-hide_banner", "-i", mix, "-af", "volumedetect", "-f", "null", "-"])
    for line in r.stderr.splitlines():
        if "mean_volume" in line or "max_volume" in line:
            print(line.split("]")[-1].strip())
    for label, t0, t1 in [("句间空隙 1.9-2.9s", 1.9, 2.9), ("句间空隙 22.4-23.4s", 22.4, 23.4)]:
        r = run([FF, "-hide_banner", "-ss", str(t0), "-t", str(t1 - t0), "-i", mix,
                 "-af", "volumedetect", "-f", "null", "-"])
        mv = [l.split(":")[-1].strip() for l in r.stderr.splitlines() if "max_volume" in l]
        print("%s 峰值 %s" % (label, mv[0] if mv else "?"))


if __name__ == "__main__":
    act = sys.argv[1] if len(sys.argv) > 1 else "build"
    {"build": lambda: asyncio.run(cmd_build()),
     "track": cmd_track, "film": cmd_film, "stats": cmd_stats}[act]()
