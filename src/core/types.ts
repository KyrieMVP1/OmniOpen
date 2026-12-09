import type { ComponentType } from 'react'

export type ViewerKind =
  | 'code' | 'markdown' | 'image' | 'csv' | 'hex'
  | 'model3d' | 'eda' | 'pdf' | 'office' | 'archive' | 'unsupported'
  | 'folder' | 'unknown'

/** 检测到企业透明加密 / 文件头异常时的诊断信息 */
export interface EncryptionHint {
  /** 人可读的判断结论 */
  label: string
  /** 文件头十六进制（前 16 字节） */
  head: string
  /** high = 命中已知加密壳魔数；medium = 扩展名与原生魔数不符 */
  confidence: 'high' | 'medium'
  /** 按扩展名声明的格式 */
  declaredFormat: string
}

export interface OpenFile {
  id: string
  name: string
  size: number
  lastModified: number
  handle: File
  url: string
  path?: string
  kind?: ViewerKind
  encoding?: string
  error?: string
  /** 非空时优先显示加密诊断页，而不是按扩展名对应的查看器 */
  encryption?: EncryptionHint
}

export interface ViewerProps {
  file: OpenFile
  onError?: (error: Error) => void
  onInfo?: (info: Record<string, string | number>) => void
}

export interface ViewerPlugin {
  id: string
  name: string
  extensions: string[]
  kind: ViewerKind
  component: ComponentType<ViewerProps>
  priority?: number
}
