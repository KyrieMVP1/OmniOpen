import { useEffect, useState } from 'react'
import { extensionOf } from '../core/probe'
import type { ViewerProps } from '../core/types'

interface EncryptedViewerProps extends ViewerProps {
  /** 用户确认判断有误时，回到按扩展名对应的查看器 */
  onIgnore?: () => void
}

interface Solution {
  tag: string
  title: string
  detail: string
}

const SOLUTIONS: Solution[] = [
  {
    tag: '推荐 · 一劳永逸',
    title: '让 IT 把万开加入加密软件的「授信进程 / 白名单」',
    detail:
      '透明加密是按进程判定是否解密的：Altium 在白名单里，所以它能正常打开；万开不在，读到的就是密文。把 OmniOpen.exe 加进授信列表后，万开读到的就是明文——只要明文是标准 Altium 格式（OLE2 或 ASCII 记录），现有解析能力可直接渲染原理图，并按层切换查看 PCB 走线。之后所有被加密的文件都能直接看，不用逐个导出。',
  },
  {
    tag: '自己就能做',
    title: '在已授信的 Altium 里导出一份明文副本',
    detail:
      'File » Export » PDF / SVG，或「另存为」ASCII 版 .SchDoc / .PcbDoc，再拖进万开（PDF / SVG / ASCII 原理图都已支持）。注意：部分加密策略会连新建/导出文件一起加密，导出后请用记事本确认能看到 %PDF、<svg 或 |RECORD= 开头的明文；若仍是乱码，需走下面的外发流程。',
  },
  {
    tag: '合规路径',
    title: '走公司流程申请解密 / 外发',
    detail:
      '向 IT 或信息安全部门申请该文件的解密版或外发版，拿到不带密文封装的文件后即可正常查看。这是公司加密环境下的标准做法。',
  },
]

function headDump(bytes: Uint8Array): string {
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

export function EncryptedViewer({ file, onInfo, onIgnore }: EncryptedViewerProps) {
  const ext = extensionOf(file.name)
  const hint = file.encryption
  const [head, setHead] = useState('')

  useEffect(() => {
    let active = true
    file.handle.slice(0, 64).arrayBuffer().then((buffer) => {
      if (active) setHead(headDump(new Uint8Array(buffer)))
    }).catch(() => { /* 文件头读取失败不影响诊断 */ })
    onInfo?.({
      '格式': `.${ext || '未知'}`,
      '状态': hint?.confidence === 'high' ? '已识别：企业加密壳' : '疑似加密 / 文件头异常',
      '文件头': hint?.head?.slice(0, 16) ?? '—',
    })
    return () => { active = false }
    // onInfo 为父组件每次渲染新建的回调，不列入依赖，避免 effect 无限重跑
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, ext, file.handle])

  return (
    <div className="viewer unsupported-viewer encrypted-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <span className="tag tag-warn">读不到明文</span>
        <span className="toolbar-spacer" />
        <span className="tag">.{ext || '未知'}</span>
      </div>
      <div className="unsupported-body">
        <div className="unsupported-icon encrypted-icon">锁</div>
        <h2>这个文件被公司加密软件加密了，不是格式不支持</h2>
        <p className="unsupported-why">
          按扩展名 <b>.{ext}</b> 本应能解析，但文件头是 <code>{hint?.head?.slice(0, 16) || '未知'}</code>，
          与该格式的原生魔数不符。<b>{hint?.label}</b>。
          这通常不是文件损坏，也不是本软件缺少解析器，而是公司透明加密 / DLP 在文件层加了密。
        </p>

        <div className="encrypted-callout">
          <b>为什么 Altium 能打开、万开不行？</b>
          <p>
            加密驱动按「进程」判定：白名单内的程序（Altium、Office 等）读文件时自动解密，拿到明文；
            白名单外的程序读到的始终是密文。因此换任何第三方查看器、加任何解析库都读不出内容——
            缺的是授信，不是解析器。万开也不会尝试破解或绕过加密。
          </p>
        </div>

        <div className="unsupported-fixes encrypted-fixes">
          <h3>怎么才能看到原理图 / PCB 走线</h3>
          <ol>
            {SOLUTIONS.map((item) => (
              <li key={item.title}>
                <span className="solution-tag">{item.tag}</span>
                <b>{item.title}</b>
                <p>{item.detail}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="encrypted-warning">
          请勿把密文拷到个人设备、改名或用第三方「解密工具」尝试绕过——既拿不到密钥，也可能违反公司信息安全规定。
          本软件全程只读、不修改原文件、不上传任何数据。
        </div>

        {head && (
          <details className="unsupported-head">
            <summary>查看文件头（加密壳封装头，可与明文文件对比）</summary>
            <pre>{head}</pre>
          </details>
        )}

        <div className="encrypted-actions">
          <button className="ghost-button" onClick={onIgnore}>
            判断有误？仍按 .{ext} 原格式打开
          </button>
          <p className="unsupported-hint">
            如果确认文件并未加密（例如只是扩展名写错或文件损坏），点上面的按钮回到原查看器；
            也可以把扩展名改为 .bin 用十六进制视图查看原始字节。
          </p>
        </div>
      </div>
    </div>
  )
}
