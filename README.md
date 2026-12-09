<div align="center">
  <img src="docs/promo/cover-logo.png" width="860" alt="OmniOpen 万开" />
  <h1>万开 OmniOpen</h1>
  <p><b>本地万能文件查看器</b>　·　一个窗口，打开所有文件　·　不上传、不联网、不改原文件</p>
  <p>
    <img alt="platform" src="https://img.shields.io/badge/platform-Windows%2010%20%2F%2011-1f7a4d?style=flat-square" />
    <img alt="license" src="https://img.shields.io/badge/license-MIT-1f7a4d?style=flat-square" />
    <img alt="version" src="https://img.shields.io/badge/version-v0.5-1f7a4d?style=flat-square" />
    <img alt="electron" src="https://img.shields.io/badge/Electron-34-1f7a4d?style=flat-square" />
    <img alt="no telemetry" src="https://img.shields.io/badge/telemetry-none-1f7a4d?style=flat-square" />
  </p>
</div>

![OmniOpen 演示](docs/promo/OmniOpen-preview.gif)

---

## 这是什么

工程师的电脑里总有一堆"打不开"的文件：客户发来的 `.SchDoc`、结构同事的 `.STEP`、供应商的 `.PcbDoc`、还有一堆 `.stl` `.glb` `.pdf` `.docx`。
为了看一眼，要么装几个 G 的 CAD / Altium，要么上传到某个在线转换站——前者太重，后者不安全。

**OmniOpen 把这些"看一眼"的需求收进一个 100 MB 的本地程序里**：拖进去就能看，3D 能转、PCB 能分层、原理图能缩放，所有解析都在本机完成。

## 支持什么

当前 **12 类查看器 / 145 个扩展名 / 38 项 Windows 文件关联**。

| 类别 | 扩展名 | 能做什么 |
|---|---|---|
| 代码 / 文本 | `c h cpp py js ts java go rs …`（51） | 语法高亮、行号、搜索、编码自动识别（UTF-8 / UTF-16 / GBK） |
| Markdown | `md markdown` | 双栏实时预览 |
| 图片 | `png jpg gif webp bmp svg tiff ico avif` | 缩放、旋转、镜像；TIFF 本地解码 |
| 表格 | `csv tsv` | 表格渲染 + 过滤 |
| 二进制 | `bin hex elf exe dll` | Hex + ASCII 双栏、字节搜索 |
| 3D 模型 | `stl obj ply gltf glb 3mf` | 轨道旋转、7 个标准视图、测距、剖切、截图 |
| 精密 CAD | `step stp iges igs` | OpenCascade WASM 三角化，免装 CAD |
| EDA / PCB | `SchDoc PcbDoc gbr drl kicad_sch kicad_pcb …`（22） | 原理图 / PCB 渲染，**按层查看走线** |
| PDF | `pdf` | 分页、缩放、旋转 |
| Office（只读） | `docx xlsx xls pptx` | 文档转 HTML、多工作表、幻灯片逐页 |
| 压缩包（只读） | `zip tar tgz gz` | 列目录、搜索、直接预览内部文本 / 图片 / Hex |
| 格式诊断 | `usdz fbx dwg sldprt …`（29） | 不白屏，给出原因与转换建议 |

> 未知扩展名会按内容自动降级为文本或 Hex——**任何文件都能打开，不会白屏**。

## 几个真实的设计取舍

- **只读，不编辑**。目标就是"看一眼"，不做写回，避免碰坏源文件。
- **不联网**。没有账号、没有云转换、没有遥测。断网可用。
- **诚实报错**。打不开就说明原因，而不是丢一个空窗口。
- **识别企业加密文件**。被公司 DLP / 透明加密的文件是一段密文，任何第三方解析器都读不出。OmniOpen 会识别出这种情况，并给出「加白名单 / 导出明文 / 申请解密」三条可执行路径，而不是让你对着乱码猜。

## 下载

前往 [Releases](../../releases) 下载：

- `OmniOpen Setup x.y.z.exe` —— NSIS 安装版（可选安装目录，自动注册文件关联）
- `OmniOpen x.y.z.exe` —— 便携版，双击即用
- `OmniOpen-x.y.z-Portable.zip` —— 绿色版，解压即用

系统要求：Windows 10 / 11（x64）。

## 从源码构建

```bash
npm install

npm run dev            # 浏览器调试（Vite）
npm run electron:dev   # 桌面窗口调试
npm run build          # 类型检查 + 前端构建
npm run dist           # 打包 Windows 安装包与便携版
```

国内网络建议走镜像：

```bash
npm install --registry=https://registry.npmmirror.com
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
export ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
```

## 技术栈

Electron 34 · React 18 · TypeScript · Vite 6
three.js（3D）· occt-import-js（STEP/IGES WASM）· pdfjs-dist · mammoth / SheetJS / JSZip · altiumts

架构上是「一张格式路由表 + 插件化 viewer」：每个查看器通过 `registerViewer({ id, name, kind, extensions, component })` 注册，`probeFile()` 负责按扩展名与文件头判定类型，找不到就降级而不是崩溃。

## 已知边界

- 不支持 **SolidWorks / CATIA / Creo / Inventor** 等商业 CAD 原生格式，需先导出 STEP/STL。
- `.doc` / `.ppt` 旧格式不支持，请另存为 `.docx` / `.pptx`。
- `7z` / `rar` 不解压（专有算法），请用 7-Zip 或改用 ZIP。
- **企业透明加密文件无法解密**——这是加密软件的设计，不是解析能力问题。
- PcbDoc 为概览级渲染，不做网络检查与走线规则校验。

## 目录结构

```
electron/        主进程与 preload
src/core/        格式探测、查看器注册、EDA 解析
src/viewers/     各类查看器
docs/promo/      宣传片与封面
promo-src/       宣传片的 Canvas 源码（可重新渲染）
```

## 宣传片

48 秒 1080p（8 秒起因 + 40 秒主体），画面、字幕与旁白全部由代码和脚本生成，无第三方素材：

- **[纯配音版（投稿推荐）](docs/promo/OmniOpen-promo-voiceonly.mp4)** — 无背景音乐，句间为数字静音，只有旁白 + 烧入字幕
- [配音 + 配乐版](docs/promo/OmniOpen-promo-voice.mp4) ｜ [纯画面版](docs/promo/OmniOpen-promo-1080p.mp4)
- 旁白：微软神经网络语音 `zh-CN-YunxiNeural`，一句拆成若干小段分别合成（句内带 110–260ms 自然停顿），逐段调语速与音高形成起伏
- 降噪：`highpass` + `afftdn` 频谱降噪 + `agate` 扩展门，句间空隙峰值低于 −90 dBFS
- 字幕：[SRT](docs/promo/OmniOpen-字幕.srt) / [ASS](docs/promo/OmniOpen-字幕.ass)（15 条叙事字幕，已烧进画面，外挂文件可自行改文案与样式）
- 源码在 `promo-src/`：`node render.cjs` 出画面，`node subs.cjs` 导出字幕，`node audio.cjs` 合成配乐，`python tts_voice.py` 生成纯配音版

## License

[MIT](LICENSE)

---

<div align="center">
  <sub>如果这个工具帮你省下了装 CAD 的时间，欢迎点个 Star。</sub>
</div>
