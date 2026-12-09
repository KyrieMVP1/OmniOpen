import { useEffect, useState } from 'react'
import type { ViewerProps } from '../core/types'

type Sheet = { name: string; rows: string[][] }

interface OfficeState {
  loading: boolean
  error: string
  /** docx 的 HTML */
  html?: string
  /** xlsx 的工作表 */
  sheets?: Sheet[]
  /** pptx 的幻灯片（文本 + 图片） */
  slides?: Array<{ index: number; texts: string[]; images: string[] }>
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => (
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;'
  ))
}

export function OfficeViewer({ file, onInfo }: ViewerProps) {
  const [state, setState] = useState<OfficeState>({ loading: true, error: '' })
  const [activeSheet, setActiveSheet] = useState(0)
  const ext = file.name.toLowerCase().split('.').pop() || ''

  useEffect(() => {
    let active = true
    setState({ loading: true, error: '' })
    setActiveSheet(0)

    const run = async () => {
      try {
        const buffer = await file.handle.arrayBuffer()
        if (ext === 'docx') {
          const mammoth = await import('mammoth/mammoth.browser.js')
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer })
          if (!active) return
          onInfo?.({ '格式': 'Word 文档（只读预览）', '警告': result.messages.length })
          setState({ loading: false, error: '', html: result.value })
          return
        }

        if (ext === 'xlsx' || ext === 'xls') {
          const XLSX = await import('xlsx')
          const workbook = XLSX.read(buffer, { type: 'array' })
          const sheets: Sheet[] = workbook.SheetNames.map((name) => ({
            name,
            rows: XLSX.utils.sheet_to_json<string[]>(workbook.Sheets[name], {
              header: 1, defval: '', raw: false,
            }),
          }))
          if (!active) return
          onInfo?.({ '格式': 'Excel 表格（只读预览）', '工作表': sheets.length })
          setState({ loading: false, error: '', sheets })
          return
        }

        if (ext === 'pptx') {
          const JSZip = (await import('jszip')).default
          const zip = await JSZip.loadAsync(buffer)
          const slideFiles = Object.keys(zip.files)
            .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
            .sort((a, b) => {
              const na = Number(a.match(/slide(\d+)/)?.[1] || 0)
              const nb = Number(b.match(/slide(\d+)/)?.[1] || 0)
              return na - nb
            })
          const slides: Array<{ index: number; texts: string[]; images: string[] }> = []
          for (const path of slideFiles) {
            const xml = await zip.file(path)!.async('string')
            const texts = Array.from(xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g))
              .map((m) => m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim())
              .filter(Boolean)
            // 幻灯片里的图片走 rels 映射
            const relPath = path.replace('slides/', 'slides/_rels/') + '.rels'
            const images: string[] = []
            const relFile = zip.file(relPath)
            if (relFile) {
              const rels = await relFile.async('string')
              for (const m of rels.matchAll(/Target="\.\.\/media\/([^"]+)"/g)) {
                const media = zip.file(`ppt/media/${m[1]}`)
                if (!media) continue
                const blob = await media.async('blob')
                images.push(URL.createObjectURL(blob))
              }
            }
            const index = Number(path.match(/slide(\d+)/)?.[1] || 0)
            slides.push({ index, texts, images })
          }
          if (!active) return
          onInfo?.({ '格式': 'PowerPoint 演示（只读预览）', '幻灯片': slides.length })
          setState({ loading: false, error: '', slides })
          return
        }

        throw new Error(`不支持的 Office 格式：.${ext}`)
      } catch (err) {
        if (!active) return
        setState({ loading: false, error: `解析失败：${String(err)}` })
      }
    }
    void run()
    return () => { active = false }
  }, [file.id, ext])

  if (state.loading) return <div className="viewer"><div className="office-message">正在解析 Office 文档…</div></div>
  if (state.error) return <div className="viewer"><div className="office-message office-error">{state.error}</div></div>

  return (
    <div className="viewer office-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag">只读预览</span>
        {state.sheets && (
          <>
            <span className="toolbar-spacer" />
            {state.sheets.map((sheet, i) => (
              <button
                key={sheet.name}
                className={`tool-button ${i === activeSheet ? 'selected' : ''}`}
                onClick={() => setActiveSheet(i)}
              >{sheet.name}</button>
            ))}
          </>
        )}
      </div>

      {state.html !== undefined && (
        <div className="office-docx" dangerouslySetInnerHTML={{ __html: state.html }} />
      )}

      {state.sheets && (
        <div className="office-xlsx">
          <table>
            <tbody>
              {state.sheets[activeSheet]?.rows.map((row, ri) => (
                <tr key={ri}>
                  <td className="csv-index">{ri + 1}</td>
                  {row.map((cell, ci) => <td key={ci}>{cell}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {state.slides && (
        <div className="office-pptx">
          {state.slides.map((slide) => (
            <div className="pptx-slide" key={slide.index}>
              <div className="pptx-slide-num">第 {slide.index} 页</div>
              {slide.images.map((src, i) => <img key={i} src={src} alt="幻灯片图片" />)}
              <ul>
                {slide.texts.map((text, i) => <li key={i}>{escapeHtml(text)}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
