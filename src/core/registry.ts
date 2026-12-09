import type { ViewerKind, ViewerPlugin } from './types'

const plugins: ViewerPlugin[] = []

export function registerViewer(plugin: ViewerPlugin): void {
  if (!plugins.some((p) => p.id === plugin.id)) plugins.push(plugin)
}

export function findViewer(kind: ViewerKind, ext: string): ViewerPlugin | undefined {
  const exact = plugins.filter((p) => p.kind === kind && p.extensions.includes(ext))
  if (exact.length) {
    return exact.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))[0]
  }
  return plugins.find((p) => p.kind === kind)
}

export function listViewers(): ViewerPlugin[] {
  return plugins
}
