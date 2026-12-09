export interface OmniOpenBridge {
  isElectron: boolean
  readFile: (path: string) => Promise<ArrayBuffer>
  fileStats: (path: string) => Promise<{ size: number; mtime: number }>
  version: () => Promise<string>
  onOpenFiles: (callback: (paths: string[]) => void) => void
}

declare global {
  interface Window {
    omniopen?: OmniOpenBridge
  }
}
