# 宣传片源码

48 秒 1080p 宣传片（8 秒起因 + 40 秒主体）的全部画面与配乐都由代码生成，没有使用任何第三方素材。

## 文件

| 文件 | 作用 |
|---|---|
| `promo.html` | 1920×1080 Canvas 动画，5 幕，`window.__renderAt(t)` 支持按时间点确定性渲染 |
| `render.cjs` | Playwright 逐帧截图（30fps × 48s = 1440 帧）到 `frames/` |
| `audio.cjs` | 纯 JS 合成 48 秒配乐（前 8 秒轻铺长音 + 文件落地 tick，8 秒起接 pad / kick / arp / hat / impact），输出 `audio.wav` |
| `preview.cjs` | 只渲染若干关键帧到 `preview/`，用于快速检查构图 |
| `subs.cjs` | 从 `promo.html` 的 `SUBS` 数组导出 SRT / ASS 外挂字幕 |
| `tts_voice.py` | 纯配音版：分小段合成 + 去噪 + 按情绪调语速音高，输出 `out/OmniOpen-promo-voiceonly.mp4`（`build / track / film / stats`） |
| `tts_build.py` / `voice_mix2.py` | 配音 + 配乐版：逐句合成、立体声混音与侧链避让（较早版本，留作对照） |

## 用法

```bash
npm install                 # 需要 playwright-core 与 ffmpeg 静态包
npm run preview             # 出关键帧，先看构图
npm run render              # 出 1440 帧
npm run audio               # 合成配乐
npm run subs                # 导出 SRT / ASS 字幕
```

合成视频（用 `@ffmpeg-installer/ffmpeg` 的二进制）：

```bash
FF=node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe
"$FF" -y -framerate 30 -i frames/f_%05d.jpg -i audio.wav \
  -c:v libx264 -profile:v high -pix_fmt yuv420p -crf 18 -preset slow \
  -c:a aac -b:a 192k -shortest -movflags +faststart out/promo.mp4
```

## 改文案

动画里的所有文字都在 `promo.html` 中：

- `CARDS` —— 第 2 幕的 12 个格式卡片
- `EXTS` —— 开场飞入的文件后缀
- `scene5()` —— 结尾的版本、统计数字与链接文案

改完重新 `npm run render` 即可。字体使用系统「Microsoft YaHei」，无需额外安装。
