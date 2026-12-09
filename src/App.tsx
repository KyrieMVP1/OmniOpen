import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { probeFile, extensionOf, KIND_LABEL, detectEncryption } from './core/probe'
import { findViewer, listViewers, registerViewer } from './core/registry'
import { CodeViewer } from './viewers/CodeViewer'
import { MarkdownViewer } from './viewers/MarkdownViewer'
import { ImageViewer } from './viewers/ImageViewer'
import { HexViewer } from './viewers/HexViewer'
import { CsvViewer } from './viewers/CsvViewer'
import { Model3DViewer } from './viewers/Model3DViewer'
import { EdaViewer } from './viewers/EdaViewer'
import { StepViewer } from './viewers/StepViewer'
import { PdfViewer } from './viewers/PdfViewer'
import { OfficeViewer } from './viewers/OfficeViewer'
import { ArchiveViewer } from './viewers/ArchiveViewer'
import { UnsupportedViewer } from './viewers/UnsupportedViewer'
import { EncryptedViewer } from './viewers/EncryptedViewer'
import type { EncryptionHint, OpenFile, ViewerProps } from './core/types'

const CODE_EXTS = [
  'c', 'h', 'cpp', 'hpp', 'cc', 'cxx', 'hh', 'ino', 's', 'asm', 'ld', 'map',
  'v', 'sv', 'vhd', 'vhdl', 'ucf', 'xdc', 'qsf', 'py', 'js', 'ts', 'jsx', 'tsx',
  'java', 'cs', 'go', 'rs', 'php', 'rb', 'swift', 'kt', 'lua', 'sh', 'ps1', 'bat',
  'sql', 'json', 'yaml', 'yml', 'toml', 'ini', 'conf', 'xml', 'properties',
  'log', 'txt', 'rst', 'makefile', 'cmake', 'gradle',
]

registerViewer({
  id: 'code', name: '代码 / 文本', kind: 'code',
  extensions: CODE_EXTS, component: CodeViewer, priority: 10,
})
registerViewer({
  id: 'markdown', name: 'Markdown', kind: 'markdown',
  extensions: ['md', 'markdown'], component: MarkdownViewer, priority: 10,
})
registerViewer({
  id: 'image', name: '图片', kind: 'image',
  extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'tiff', 'tif', 'ico', 'avif'],
  component: ImageViewer, priority: 10,
})
registerViewer({
  id: 'csv', name: '表格数据', kind: 'csv',
  extensions: ['csv', 'tsv'], component: CsvViewer, priority: 10,
})
registerViewer({
  id: 'hex', name: '二进制 / Hex', kind: 'hex',
  extensions: ['bin', 'hex', 'ihex', 'elf', 'exe', 'dll', 'dat'],
  component: HexViewer, priority: 10,
})
registerViewer({
  id: 'model3d-basic', name: '3D 模型', kind: 'model3d',
  extensions: ['stl', 'obj', 'ply', 'gltf', 'glb', '3mf'],
  component: Model3DViewer, priority: 10,
})
registerViewer({
  id: 'eda', name: 'EDA / PCB', kind: 'eda',
  extensions: [
    'schdoc', 'pcbdoc', 'schlib', 'pcblib', 'prjpcb', 'gbr', 'ger',
    'gtl', 'gbl', 'gts', 'gbs', 'gto', 'gbo', 'gtp', 'gbp', 'drl', 'xln',
    'kicad_sch', 'kicad_pcb', 'sch', 'brd', 'net',
  ],
  component: EdaViewer, priority: 10,
})
registerViewer({
  id: 'step', name: 'STEP / IGES', kind: 'model3d',
  extensions: ['step', 'stp', 'iges', 'igs'],
  component: StepViewer, priority: 20,
})
registerViewer({
  id: 'pdf', name: 'PDF 文档', kind: 'pdf',
  extensions: ['pdf'], component: PdfViewer, priority: 10,
})
registerViewer({
  id: 'office', name: 'Office 文档', kind: 'office',
  extensions: ['docx', 'xlsx', 'xls', 'pptx'], component: OfficeViewer, priority: 10,
})
registerViewer({
  id: 'archive', name: '压缩包', kind: 'archive',
  extensions: ['zip', '7z', 'rar', 'tgz', 'gz', 'tar'],
  component: ArchiveViewer, priority: 10,
})
registerViewer({
  id: 'unsupported', name: '格式诊断', kind: 'unsupported',
  extensions: [
    'usdz', 'fbx', 'dae', '3ds', 'off', 'amf', 'pcd', 'las', 'laz', 'gcode',
    'sldprt', 'sldasm', 'slddrw', 'catpart', 'catproduct', 'prt', 'ipt', 'iam',
    'par', 'jt', 'x_t', 'x_b', 'sat', 'sab', '3dm', 'dwg', 'dxf',
    'doc', 'ppt',
  ],
  component: UnsupportedViewer, priority: 10,
})

function Placeholder({ file }: ViewerProps) {
  return (
    <div className="placeholder">
      <div className="placeholder-icon">{KIND_LABEL[file.kind ?? 'unknown'].slice(0, 1)}</div>
      <h2>{KIND_LABEL[file.kind ?? 'unknown']}</h2>
      <p>这个文件类型已识别，但对应查看器还在后续批次实现中。</p>
      <p className="placeholder-meta">
        文件名：{file.name}　·　扩展名：.{extensionOf(file.name) || '无'}　·　大小：{formatSize(file.size)}
      </p>
    </div>
  )
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export default function App() {
  const [files, setFiles] = useState<OpenFile[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [info, setInfo] = useState<Record<string, string | number>>({})
  const [dragDepth, setDragDepth] = useState(0)
  const [showHelp, setShowHelp] = useState(false)
  /** 用户主动点「仍按原格式打开」的文件 id，不再拦截 */
  const [ignoredEncryption, setIgnoredEncryption] = useState<Set<string>>(() => new Set())
  const [recent, setRecent] = useState<Array<{ name: string; path: string }>>(() => {
    try { return JSON.parse(localStorage.getItem('omniopen.recent') || '[]') } catch { return [] }
  })
  const inputRef = useRef<HTMLInputElement>(null)
  const openCount = useRef(0)

  const openFiles = useCallback(async (incoming: FileList | File[], paths?: string[]) => {
    const list = Array.from(incoming)
    if (!list.length) return
    const opened: OpenFile[] = []
    for (const file of list) {
      try {
        const kind = await probeFile(file)
        let encryption: EncryptionHint | undefined
        try {
          const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer())
          encryption = detectEncryption(head, extensionOf(file.name)) ?? undefined
        } catch { /* 文件头读取失败不影响正常打开 */ }
        opened.push({
          id: `${Date.now()}-${openCount.current++}`,
          name: file.name,
          size: file.size,
          lastModified: file.lastModified,
          handle: file,
          url: URL.createObjectURL(file),
          path: paths?.[opened.length],
          kind,
          encryption,
        })
      } catch (error) {
        opened.push({
          id: `${Date.now()}-${openCount.current++}`,
          name: file.name,
          size: file.size,
          lastModified: file.lastModified,
          handle: file,
          url: '',
          kind: 'unknown',
          error: String(error),
        })
      }
    }
    setFiles((prev) => [...prev, ...opened])
    setActiveId(opened[0].id)
    setInfo({})
    const entries = opened
      .map((file, index) => ({ name: file.name, path: paths?.[index] ?? '' }))
      .filter((entry) => entry.path)
    if (entries.length) {
      setRecent((prev) => {
        const next = [...entries, ...prev.filter((item) => !entries.some((entry) => entry.path === item.path))].slice(0, 20)
        localStorage.setItem('omniopen.recent', JSON.stringify(next))
        return next
      })
    }
  }, [])

  useEffect(() => {
    const bridge = window.omniopen
    if (!bridge?.onOpenFiles) return
    bridge.onOpenFiles(async (paths: string[]) => {
      const loaded: File[] = []
      for (const filePath of paths) {
        try {
          const buffer = await bridge.readFile(filePath)
          loaded.push(new File([buffer], filePath.split(/[\\/]/).pop() || filePath))
        } catch { /* 忽略无法读取的文件 */ }
      }
      if (loaded.length) void openFiles(loaded, paths.slice(0, loaded.length))
    })
  }, [openFiles])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') {
        event.preventDefault()
        inputRef.current?.click()
      }
      if (event.key === 'Escape') setShowHelp(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const filesRef = useRef(files)
  useEffect(() => { filesRef.current = files }, [files])
  useEffect(() => () => {
    filesRef.current.forEach((file) => { if (file.url) URL.revokeObjectURL(file.url) })
  }, [])

  const active = useMemo(
    () => files.find((file) => file.id === activeId) ?? null,
    [files, activeId],
  )

  const Viewer = active
    ? (findViewer(active.kind ?? 'unknown', extensionOf(active.name))?.component ?? Placeholder)
    : null

  const showEncryption = !!active?.encryption && !ignoredEncryption.has(active.id)

  const closeTab = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((file) => file.id === id)
      if (target?.url) URL.revokeObjectURL(target.url)
      const next = prev.filter((file) => file.id !== id)
      if (activeId === id) setActiveId(next.length ? next[next.length - 1].id : null)
      return next
    })
    setInfo({})
  }

  const openByPath = async (filePath: string) => {
    const bridge = window.omniopen
    if (!bridge) return
    try {
      const buffer = await bridge.readFile(filePath)
      const file = new File([buffer], filePath.split(/[\\/]/).pop() || filePath)
      void openFiles([file], [filePath])
    } catch { /* 文件可能已被移动或删除 */ }
  }

  const supported = listViewers().map((plugin) => plugin.name)

  return (
    <div
      className="app"
      onDragEnter={(event) => { event.preventDefault(); setDragDepth((d) => d + 1) }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => { event.preventDefault(); setDragDepth((d) => Math.max(0, d - 1)) }}
      onDrop={(event) => {
        event.preventDefault()
        setDragDepth(0)
        void openFiles(event.dataTransfer.files)
      }}
    >
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark">万</span>
          <div>
            <div className="brand-name">万开 OmniOpen</div>
            <div className="brand-sub">本地万能文件查看器 · v0.5 · 加密识别</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="primary-button" onClick={() => inputRef.current?.click()}>
            打开文件
          </button>
          <button className="ghost-button" onClick={() => setShowHelp(true)}>快捷键</button>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            if (event.target.files) void openFiles(event.target.files)
            event.target.value = ''
          }}
        />
      </header>

      {files.length > 0 && (
        <div className="tab-bar">
          {files.map((file) => (
            <div
              key={file.id}
              className={`tab ${file.id === activeId ? 'active' : ''}`}
              onClick={() => { setActiveId(file.id); setInfo({}) }}
              title={file.name}
            >
              <span className={`tab-dot kind-${file.kind}`} />
              <span className="tab-name">{file.name}</span>
              <button
                className="tab-close"
                onClick={(event) => { event.stopPropagation(); closeTab(file.id) }}
                aria-label="关闭"
              >×</button>
            </div>
          ))}
        </div>
      )}

      <div className="workspace">
        <aside className="sidebar">
          <section>
            <h3>文件信息</h3>
            {active ? (
              <>
                <div className="info-name" title={active.name}>{active.name}</div>
                <dl className="info-list">
                  <dt>类型</dt><dd>{KIND_LABEL[active.kind ?? 'unknown']}</dd>
                  <dt>大小</dt><dd>{formatSize(active.size)}</dd>
                  <dt>修改时间</dt><dd>{new Date(active.lastModified).toLocaleString('zh-CN')}</dd>
                  {Object.entries(info).map(([key, value]) => (
                    <div key={key} className="info-pair"><dt>{key}</dt><dd>{String(value)}</dd></div>
                  ))}
                </dl>
              </>
            ) : (
              <p className="sidebar-empty">尚未打开文件</p>
            )}
          </section>
          {recent.length > 0 && (
            <section>
              <h3>最近打开</h3>
              <ul className="recent-list">
                {recent.slice(0, 8).map((item) => (
                  <li key={item.path}>
                    <button title={item.path} onClick={() => void openByPath(item.path)}>{item.name}</button>
                    <button
                      className="recent-remove"
                      title="从列表移除"
                      onClick={() => setRecent((prev) => {
                        const next = prev.filter((entry) => entry.path !== item.path)
                        localStorage.setItem('omniopen.recent', JSON.stringify(next))
                        return next
                      })}
                    >×</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <h3>已启用查看器</h3>
            <ul className="viewer-list">
              {supported.map((name) => <li key={name}>{name}</li>)}
            </ul>
            <p className="sidebar-note">未知扩展名会按内容自动降级为文本或 Hex 视图</p>
          </section>
          <section className="privacy-note">
            <h3>隐私</h3>
            <p>所有文件都在本机解析，不会上传到任何服务器。</p>
          </section>
        </aside>

        <main className="content">
          {active && showEncryption ? (
            <EncryptedViewer
              key={active.id}
              file={active}
              onInfo={(next) => setInfo((prev) => ({ ...prev, ...next }))}
              onIgnore={() => {
                setIgnoredEncryption((prev) => new Set(prev).add(active.id))
                setInfo({})
              }}
            />
          ) : active && Viewer ? (
            <Viewer
              key={active.id}
              file={active}
              onInfo={(next) => setInfo((prev) => ({ ...prev, ...next }))}
              onError={(error) => setInfo({ '错误': error.message })}
            />
          ) : (
            <div className="empty-state">
              <div className="empty-mark">万</div>
              <h1>把文件拖到这里</h1>
              <p>支持代码、图片、PDF、Office、压缩包、3D 模型、原理图与 PCB</p>
              <p className="empty-hint">或点击右上角「打开文件」，也可以按 Ctrl + O</p>
              <div className="empty-formats">
                <span>.c</span><span>.md</span><span>.png</span><span>.pdf</span>
                <span>.docx</span><span>.xlsx</span><span>.pptx</span><span>.zip</span>
                <span>.STL</span><span>.STEP</span><span>.SchDoc</span><span>.PcbDoc</span>
              </div>
            </div>
          )}
        </main>
      </div>

      {dragDepth > 0 && (
        <div className="drop-overlay">
          <div className="drop-card">
            <div className="drop-icon">＋</div>
            <h2>松开即可打开</h2>
            <p>可同时拖入多个文件，每个文件会开一个标签页</p>
          </div>
        </div>
      )}

      {showHelp && (
        <div className="modal-backdrop" onClick={() => setShowHelp(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>快捷键</h2>
            <dl className="shortcut-list">
              <dt>Ctrl + O</dt><dd>打开文件</dd>
              <dt>Esc</dt><dd>关闭弹窗</dd>
              <dt>拖入文件</dt><dd>批量打开</dd>
              <dt>Ctrl + F</dt><dd>在代码 / Markdown 中搜索</dd>
            </dl>
            <button className="primary-button" onClick={() => setShowHelp(false)}>知道了</button>
          </div>
        </div>
      )}
    </div>
  )
}
