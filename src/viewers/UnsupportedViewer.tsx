import { useEffect, useState } from 'react'
import { extensionOf } from '../core/probe'
import type { ViewerProps } from '../core/types'

interface Advice {
  title: string
  why: string
  fixes: string[]
}

const CAD_EXTS = [
  'sldprt', 'sldasm', 'slddrw', 'catpart', 'catproduct', 'prt', 'ipt', 'iam',
  'par', 'jt', 'x_t', 'x_b', 'sat', 'sab', '3dm', 'dwg', 'dxf',
]
const MODEL_EXTS = ['fbx', 'dae', '3ds', 'off', 'amf', 'pcd', 'las', 'laz', 'gcode']
const LEGACY_OFFICE_EXTS = ['doc', 'ppt']

function adviceFor(ext: string): Advice {
  if (ext === 'usdz') {
    return {
      title: 'USDZ 暂无法直接显示',
      why: 'USDZ 是 Apple 的 USD 二进制封装，浏览器端没有完整的开源解析内核，强行打开只会得到空白或错乱的模型。',
      fixes: [
        '在 macOS「预览」或 Reality Converter 中导出为 .glb / .gltf，再拖入万开',
        '若只是要看外形，也可让建模软件另存为 .stl 或 .obj',
      ],
    }
  }
  if (CAD_EXTS.includes(ext)) {
    return {
      title: `${ext.toUpperCase()} 是商业 CAD 原生格式`,
      why: '这类格式闭源，且包含参数化特征树、装配关系与专有压缩，OpenCascade 等开源内核也无法直接读取，只能在原厂软件中打开。',
      fixes: [
        '在原 CAD 软件中「另存为 / 导出」为 .step 或 .stp（万开已支持 STEP 三角化渲染）',
        '只需看外形时导出 .stl 更轻快',
        '工程图 .dwg/.dxf 建议先由 CAD 软件导出为 PDF 或 SVG',
      ],
    }
  }
  if (MODEL_EXTS.includes(ext)) {
    return {
      title: `${ext.toUpperCase()} 暂未接入查看器`,
      why: '该格式缺少浏览器端成熟的开源解析器，或属于点云／加工路径数据而非三角网格，不适合直接用 three.js 渲染。',
      fixes: [
        '转换为 .glb / .gltf 或 .obj / .stl 后拖入万开',
        '点云类（.pcd / .las / .laz）建议用 CloudCompare 等专业工具查看',
        'G-code 可直接改名为 .txt，万开会按文本高亮显示',
      ],
    }
  }
  if (LEGACY_OFFICE_EXTS.includes(ext)) {
    return {
      title: `${ext.toUpperCase()} 是旧版 Office 二进制格式`,
      why: '旧版 .doc/.ppt 基于 OLE2 复合文档，而当前只读预览依赖的解析库只支持新版 OOXML（.docx/.xlsx/.pptx）。',
      fixes: [
        '用 Word / PowerPoint 打开后「另存为」.docx / .pptx，再拖入万开',
        '也可以直接导出为 PDF，万开对 PDF 支持分页、缩放和旋转',
      ],
    }
  }
  return {
    title: '此格式暂未接入查看器',
    why: '万开已识别到该文件，但目前没有对应的解析模块。',
    fixes: [
      '把扩展名改为 .bin 后拖入，可用十六进制视图查看原始字节',
      '若是文本类内容，改名为 .txt 即可直接阅读',
      '告诉我具体格式，我可以按需接入对应查看器',
    ],
  }
}

function headHex(bytes: Uint8Array): string {
  const view = bytes.subarray(0, 64)
  const lines: string[] = []
  for (let i = 0; i < view.length; i += 16) {
    const chunk = view.subarray(i, i + 16)
    const hex = Array.from(chunk, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')
    const ascii = Array.from(chunk, (b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.')).join('')
    lines.push(`${i.toString(16).toUpperCase().padStart(8, '0')}  ${hex.padEnd(47)}  ${ascii}`)
  }
  return lines.join('\n')
}

export function UnsupportedViewer({ file, onInfo }: ViewerProps) {
  const ext = extensionOf(file.name)
  const advice = adviceFor(ext)
  const [head, setHead] = useState('')

  useEffect(() => {
    let active = true
    file.handle.slice(0, 64).arrayBuffer().then((buffer) => {
      if (active) setHead(headHex(new Uint8Array(buffer)))
    }).catch(() => { /* 文件头读取失败不影响诊断 */ })
    onInfo?.({ '格式': `.${ext || '未知'}`, '状态': '暂不支持，已给出替代方案' })
    return () => { active = false }
    // onInfo 为父组件每次渲染新建的回调，不列入依赖，避免 effect 无限重跑
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, ext, file.handle])

  return (
    <div className="viewer unsupported-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag tag-warn">暂不支持</span>
        <span className="toolbar-spacer" />
        <span className="tag">. {ext || '未知'}</span>
      </div>
      <div className="unsupported-body">
        <div className="unsupported-icon">!</div>
        <h2>{advice.title}</h2>
        <p className="unsupported-why">{advice.why}</p>
        <div className="unsupported-fixes">
          <h3>建议的替代方式</h3>
          <ol>
            {advice.fixes.map((fix) => <li key={fix}>{fix}</li>)}
          </ol>
        </div>
        {head && (
          <details className="unsupported-head">
            <summary>查看文件头（可用于判断真实格式）</summary>
            <pre>{head}</pre>
          </details>
        )}
        <p className="unsupported-hint">
          提示：所有文件都在本机解析，不会上传。把扩展名改为 .bin 后拖入，即可用十六进制视图查看原始字节。
        </p>
      </div>
    </div>
  )
}
