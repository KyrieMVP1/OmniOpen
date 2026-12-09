# -*- coding: utf-8 -*-
"""
OmniOpen 宣传片配音管线

    python tts_build.py build   逐句合成 -> 裁静音 -> 打印时长表
    python tts_build.py track   按画面锚点组装 48s 人声轨 voice.wav
    python tts_build.py mix     人声 + 音乐（音乐压低 + 侧链避让）-> mix.wav
    python tts_build.py film    mix.wav 替掉视频音轨 -> 配音版 mp4
"""
import asyncio, json, os, re, subprocess, sys, wave

import edge_tts

HERE = os.path.dirname(os.path.abspath(__file__))
FF = os.path.join(HERE, "node_modules", "@ffmpeg-installer", "win32-x64", "ffmpeg.exe")
VOICE_DIR = os.path.join(HERE, "voices")
SR = 48000
DURATION = 48.0

VOICE = "zh-CN-YunxiNeural"   # 云希：男声，Lively/Sunshine；默认语速含静音时约 249 字/分
BASE_RATE = -6                # 再慢 6%，让发音更从容，落进 240-260 字/分

# id, 文本, 锚点(秒), 相对语速, 音量增益(dB), 说明
# 锚点对应 promo.html 里 SUBS 的节点，保证声画同步
SEGMENTS = [
    (1,  "上午十点，同事发来八个文件。",        0.35, 0,  0, "幕0 文件落下"),
    (2,  "八个格式，六个软件。",                2.95, 0,  0, "幕0 安装卡；后停 0.4s"),
    (3,  "装到第四个，",                        5.21, 0,  0, "幕0；后停 0.6s"),
    (4,  "我不装了。",                          6.89, 0,  0, "幕0 情绪落点；后停 0.8s"),
    (5,  "我就想，能不能只装一个。",            8.36, -6, -3, "内心独白，轻"),
    (6,  "万开，OmniOpen。",                   11.60, 0,  0, "首次出现产品名"),
    (7,  "十二类格式，双击就开。",             14.60, 0,  0, "幕2 卡片点亮"),
    (8,  "同事那八个文件，一屏全开着。",       17.60, 0,  0, "回扣开场"),
    (9,  "就是它了。",                         20.90, 0, -1, "情绪小结"),
    (10, "三维的拖进来就能转，还能量尺寸。",   23.60, 0,  0, "3D"),
    (11, "电路图看器件连线，PCB 分层看走线。", 27.50, 0,  0, "PCB"),
    (12, "STEP 不装 CAD，也能看结构。",        31.90, 0,  0, "STEP"),
    (13, "全在本机跑，不联网。",               35.80, 0,  0, "幕4 隐私"),
    (14, "连公司加密的文件，也能认出来。",     38.50, 0,  0, "加密识别"),
    (15, "现在同事发什么，我都不慌了。",       41.90, 0,  0, "收尾"),
    (16, "开源免费，搜 OmniOpen。",            45.30, 6,  0, "行动号召"),
]


def run(args):
    return subprocess.run(args, capture_output=True, text=True)


def wav_info(path):
    with wave.open(path, "rb") as w:
        return w.getnframes() / w.getframerate()


def to_wav(src, dst):
    """转 48k 单声道，裁掉首尾静音（-45dB，留 30ms 余量）"""
    af = (
        "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,"
        "areverse,"
        "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,"
        "areverse,"
        "aresample=48000,aformat=channel_layouts=mono"
    )
    r = run([FF, "-y", "-i", src, "-af", af, "-c:a", "pcm_s16le", dst])
    if r.returncode != 0:
        raise RuntimeError(r.stderr[-600:])


async def synth(seg, rate_extra=0):
    sid, text, anchor, rate0, gain, note = seg
    rate = BASE_RATE + rate0 + rate_extra
    mp3 = os.path.join(VOICE_DIR, f"seg_{sid:02d}.mp3")
    wav = os.path.join(VOICE_DIR, f"seg_{sid:02d}.wav")
    c = edge_tts.Communicate(text, VOICE, rate=f"{rate:+d}%")
    await c.save(mp3)
    to_wav(mp3, wav)
    return wav


def char_count(text):
    """中文按字、英文按半个词折算，仅用于看节奏"""
    n = re.sub(r"[，。、：\s]", "", text)
    cjk = len(re.findall(r"[\u4e00-\u9fff]", n))
    latin = len(re.findall(r"[A-Za-z]+", n))
    return cjk + latin


async def cmd_build():
    os.makedirs(VOICE_DIR, exist_ok=True)
    rows, prev_end, report = [], 0.0, []
    print(f"{'#':>2}  {'起':>6} {'止':>6} {'时长':>5} {'字':>3} {'字/分':>6}  文本")
    for seg in SEGMENTS:
        wav = await synth(seg)
        d = wav_info(wav)
        sid, text, anchor, rate0, gain, note = seg
        n = char_count(text)
        cpm = round(n / d * 60) if d else 0
        end = anchor + d
        warn = "  ? 与上句重叠" if anchor < prev_end - 0.01 else ""
        print(f"{sid:>2}  {anchor:6.2f} {end:6.2f} {d:5.2f} {n:>3} {cpm:6.0f}  {text}{warn}")
        report.append({"id": sid, "text": text, "anchor": anchor,
                       "dur": round(d, 3), "gain": gain, "note": note})
        prev_end = end
        rows.append(d)
    with open(os.path.join(VOICE_DIR, "timeline.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f"\n人声总长 {sum(rows):.2f}s，末句止于 {prev_end:.2f}s，片长 {DURATION:.0f}s")


def cmd_track():
    tl = json.load(open(os.path.join(VOICE_DIR, "timeline.json"), encoding="utf-8"))
    inputs, filters, labels = [], [], []
    for i, r in enumerate(tl):
        inputs += ["-i", os.path.join(VOICE_DIR, f"seg_{r['id']:02d}.wav")]
        ms = int(round(r["anchor"] * 1000))
        # 句 5 是内心独白：低通让声音更近、更收
        extra = ",lowpass=f=7500" if r["id"] == 5 else ""
        filters.append(f"[{i}:a]adelay={ms}|{ms},volume={r['gain']}dB{extra}[s{i}]")
        labels.append(f"[s{i}]")
    fc = ";".join(filters) + ";" + "".join(labels) + \
         f"amix=inputs={len(labels)}:dropout_transition=0,volume=8," \
         f"apad=whole_len=2304000,atrim=0:{DURATION}," \
         f"aformat=channel_layouts=mono[vout]"
    out = os.path.join(HERE, "voice.wav")
    r = run([FF, "-y"] + inputs + ["-filter_complex", fc, "-map", "[vout]",
                                   "-c:a", "pcm_s16le", "-ar", str(SR), out])
    if r.returncode != 0:
        print(r.stderr[-1500:])
        raise SystemExit(1)
    print("voice.wav", round(os.path.getsize(out) / 1024, 1), "KB", f"{wav_info(out):.2f}s")


def cmd_mix():
    """音乐压低作底色；人声一出现，侧链再把音乐压到 -18dB 附近"""
    music = os.path.join(HERE, "audio.wav")
    voice = os.path.join(HERE, "voice.wav")
    fc = (
        "[0:a]volume=-9dB,aformat=channel_layouts=mono[bg];"
        "[1:a]asplit=2[v1][v2];"
        "[bg][v2]sidechaincompress=threshold=0.05:ratio=3:attack=25:release=400:"
        "level_sc=1:makeup=1[bgd];"
        "[v1]highpass=f=90,"
        "equalizer=f=3000:t=q:w=1.2:g=1.5,"
        "acompressor=threshold=-18dB:ratio=3:attack=8:release=180[vc];"
        "[bgd][vc]amix=inputs=2:duration=first,dropout_transition=0,"
        "loudnorm=I=-14:TP=-1.0:LRA=9[aout]"
    )
    out = os.path.join(HERE, "mix.wav")
    r = run([FF, "-y", "-i", music, "-i", voice, "-filter_complex", fc,
             "-map", "[aout]", "-c:a", "pcm_s16le", "-ar", str(SR), out])
    if r.returncode != 0:
        print(r.stderr[-1500:])
        raise SystemExit(1)
    print("mix.wav", round(os.path.getsize(out) / 1024, 1), "KB", f"{wav_info(out):.2f}s")


def cmd_film():
    video = os.path.join(HERE, "out", "OmniOpen-promo-1080p.mp4")
    mix = os.path.join(HERE, "mix.wav")
    out = os.path.join(HERE, "out", "OmniOpen-promo-配音版.mp4")
    r = run([FF, "-y", "-i", video, "-i", mix,
             "-map", "0:v:0", "-map", "1:a:0",
             "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
             "-shortest", "-movflags", "+faststart", out])
    if r.returncode != 0:
        print(r.stderr[-1500:])
        raise SystemExit(1)
    print(out, round(os.path.getsize(out) / 1024 / 1024, 2), "MB")


if __name__ == "__main__":
    action = sys.argv[1] if len(sys.argv) > 1 else "build"
    {"build": lambda: asyncio.run(cmd_build()),
     "track": cmd_track,
     "mix": cmd_mix,
     "film": cmd_film}[action]()
