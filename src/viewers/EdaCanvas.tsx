import { useEffect, useMemo, useRef, useState } from 'react'
import type { ParsedEda } from '../core/edaParsers'

const COLORS = ['#17845c', '#3a7bd5', '#b8862b', '#8e5bbb', '#c0554a', '#4a9ba8', '#7a8b3c', '#b05a86']

interface Props { parsed: ParsedEda }

export function EdaCanvas({ parsed }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)
  const [transform, setTransform] = useState({ scale: 1, tx: 0, ty: 0 })
  const [hidden, setHidden] = useState<string[]>([])

  const bounds = useMemo(() => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const p of parsed.primitives) {
      const xs = p.kind === 'line' ? [p.x1, p.x2] : p.kind === 'circle' ? [p.cx - p.r, p.cx + p.r] : p.kind === 'rect' ? [p.x, p.x + p.w] : [p.x, p.x]
      const ys = p.kind === 'line' ? [p.y1, p.y2] : p.kind === 'circle' ? [p.cy - p.r, p.cy + p.r] : p.kind === 'rect' ? [p.y, p.y + p.h] : [p.y, p.y]
      minX = Math.min(minX, ...xs); maxX = Math.max(maxX, ...xs)
      minY = Math.min(minY, ...ys); maxY = Math.max(maxY, ...ys)
    }
    if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 1, maxY: 1 }
    return { minX, minY, maxX, maxY }
  }, [parsed])

  const fit = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const spanX = Math.max(bounds.maxX - bounds.minX, 1)
    const spanY = Math.max(bounds.maxY - bounds.minY, 1)
    const scale = Math.min((width - 60) / spanX, (height - 60) / spanY)
    setTransform({
      scale,
      tx: (width - spanX * scale) / 2,
      ty: (height - spanY * scale) / 2,
    })
  }

  useEffect(() => { fit() }, [parsed, bounds])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = canvas.clientWidth * dpr
    canvas.height = canvas.clientHeight * dpr
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight)
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight)

    const { scale, tx, ty } = transform
    const sx = (x: number) => tx + (x - bounds.minX) * scale
    const sy = (y: number) => ty + (bounds.maxY - y) * scale
    const colorFor = (layer: string) => {
      const index = parsed.layers.indexOf(layer)
      return COLORS[Math.max(index, 0) % COLORS.length]
    }

    context.lineCap = 'round'
    context.lineJoin = 'round'
    for (const primitive of parsed.primitives) {
      if (hidden.includes(primitive.layer)) continue
      context.strokeStyle = colorFor(primitive.layer)
      context.fillStyle = colorFor(primitive.layer)
      if (primitive.kind === 'line') {
        context.lineWidth = Math.max(primitive.w * scale, 1)
        context.beginPath()
        context.moveTo(sx(primitive.x1), sy(primitive.y1))
        context.lineTo(sx(primitive.x2), sy(primitive.y2))
        context.stroke()
      } else if (primitive.kind === 'circle') {
        context.lineWidth = Math.max(scale * primitive.r * 0.1, 1)
        context.beginPath()
        context.arc(sx(primitive.cx), sy(primitive.cy), Math.max(primitive.r * scale, 1), 0, Math.PI * 2)
        if (primitive.filled) context.fill(); else context.stroke()
      } else if (primitive.kind === 'rect') {
        context.lineWidth = Math.max(primitive.w * scale * 0.1, 1)
        const x = sx(primitive.x)
        const y = sy(primitive.y + primitive.h)
        const width = primitive.w * scale
        const height = primitive.h * scale
        if (primitive.filled) context.fillRect(x, y, width, height)
        else context.strokeRect(x, y, width, height)
      } else if (primitive.kind === 'text') {
        context.font = '11px "Microsoft YaHei", sans-serif'
        context.fillText(primitive.text, sx(primitive.x), sy(primitive.y))
      }
    }
  }, [parsed, transform, hidden, bounds])

  return (
    <div className="eda-canvas-wrap">
      <div className="eda-layer-bar">
        {parsed.layers.map((layer, index) => (
          <button
            key={layer}
            className={`layer-chip ${hidden.includes(layer) ? 'off' : ''}`}
            onClick={() => setHidden((prev) => prev.includes(layer) ? prev.filter((l) => l !== layer) : [...prev, layer])}
          >
            <span className="layer-swatch" style={{ background: COLORS[index % COLORS.length] }} />
            {layer}
          </button>
        ))}
        <button className="tool-button" onClick={fit}>适应窗口</button>
      </div>
      <canvas
        ref={canvasRef}
        className="eda-canvas"
        onWheel={(event) => {
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          const mx = event.clientX - rect.left
          const my = event.clientY - rect.top
          setTransform((prev) => {
            const factor = event.deltaY > 0 ? 0.9 : 1.1
            const scale = Math.min(Math.max(prev.scale * factor, 0.0001), 10000)
            const worldX = (mx - prev.tx) / prev.scale + bounds.minX
            const worldY = bounds.maxY - (my - prev.ty) / prev.scale
            return {
              scale,
              tx: mx - (worldX - bounds.minX) * scale,
              ty: my - (bounds.maxY - worldY) * scale,
            }
          })
        }}
        onMouseDown={(event) => {
          dragRef.current = { x: event.clientX, y: event.clientY, tx: transform.tx, ty: transform.ty }
        }}
        onMouseMove={(event) => {
          if (!dragRef.current) return
          setTransform((prev) => ({
            ...prev,
            tx: dragRef.current!.tx + (event.clientX - dragRef.current!.x),
            ty: dragRef.current!.ty + (event.clientY - dragRef.current!.y),
          }))
        }}
        onMouseUp={() => { dragRef.current = null }}
        onMouseLeave={() => { dragRef.current = null }}
      />
    </div>
  )
}
