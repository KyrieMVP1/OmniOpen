import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ThreeMFLoader } from 'three/examples/jsm/loaders/3MFLoader.js'
import { extensionOf } from '../core/probe'
import type { ViewerProps } from '../core/types'

type ShadeMode = 'solid' | 'wireframe' | 'transparent' | 'normals'
type ViewName = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' | 'iso'
type ClipAxis = 'off' | 'x' | 'y' | 'z'
type Unit = 'mm' | 'inch'

interface ModelStats { triangles: number; vertices: number; size: string }

const VIEW_LABEL: Record<ViewName, string> = {
  front: '前', back: '后', left: '左', right: '右', top: '顶', bottom: '底', iso: '等轴测',
}
const SHADE_LABEL: Record<ShadeMode, string> = {
  solid: '实体', wireframe: '线框', transparent: '半透明', normals: '法线',
}
const CLIP_LABEL: Record<ClipAxis, string> = { off: '剖切关', x: 'X 面', y: 'Y 面', z: 'Z 面' }

export interface Model3DViewerProps extends ViewerProps {
  externalObject?: THREE.Object3D
  externalLabel?: string
}

export function Model3DViewer({ file, onError, onInfo, externalObject }: Model3DViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const threeRef = useRef<{
    renderer: THREE.WebGLRenderer
    scene: THREE.Scene
    camera: THREE.PerspectiveCamera
    controls: OrbitControls
    root: THREE.Group
    grid: THREE.GridHelper
    animateTo: (position: THREE.Vector3) => void
  } | null>(null)
  const measureLineRef = useRef<THREE.Line | null>(null)
  const raycasterRef = useRef(new THREE.Raycaster())

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [shade, setShade] = useState<ShadeMode>('solid')
  const [autoRotate, setAutoRotate] = useState(false)
  const [stats, setStats] = useState<ModelStats | null>(null)
  const [activeView, setActiveView] = useState<ViewName>('iso')
  const [measureMode, setMeasureMode] = useState(false)
  const [measurePoints, setMeasurePoints] = useState<THREE.Vector3[]>([])
  const [distance, setDistance] = useState<number | null>(null)
  const [clipAxis, setClipAxis] = useState<ClipAxis>('off')
  const [clipPercent, setClipPercent] = useState(50)
  const [unit, setUnit] = useState<Unit>('mm')

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xeef2f0)
    const camera = new THREE.PerspectiveCamera(45, host.clientWidth / Math.max(host.clientHeight, 1), 0.01, 100000)
    camera.position.set(120, 90, 160)

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(host.clientWidth, host.clientHeight)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.localClippingEnabled = true
    host.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.screenSpacePanning = true
    controls.minDistance = 0.01
    controls.maxDistance = 100000

    scene.add(new THREE.AmbientLight(0xffffff, 1.5))
    const key = new THREE.DirectionalLight(0xffffff, 2.2)
    key.position.set(100, 200, 150)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xbcd8cc, 1.1)
    fill.position.set(-120, -40, -100)
    scene.add(fill)

    const grid = new THREE.GridHelper(400, 40, 0xc3d2ca, 0xdde6e1)
    grid.position.y = -0.01
    scene.add(grid)
    scene.add(new THREE.AxesHelper(60))

    const root = new THREE.Group()
    scene.add(root)

    let animationId = 0
    const animateTo = (target: THREE.Vector3) => {
      cancelAnimationFrame(animationId)
      const start = camera.position.clone()
      const begin = performance.now()
      const step = (now: number) => {
        const t = Math.min((now - begin) / 480, 1)
        const eased = 1 - Math.pow(1 - t, 3)
        camera.position.lerpVectors(start, target, eased)
        camera.lookAt(controls.target)
        controls.update()
        if (t < 1) animationId = requestAnimationFrame(step)
      }
      animationId = requestAnimationFrame(step)
    }

    threeRef.current = { renderer, scene, camera, controls, root, grid, animateTo }
    renderer.setAnimationLoop(() => {
      controls.update()
      renderer.render(scene, camera)
    })

    const resize = () => {
      camera.aspect = host.clientWidth / Math.max(host.clientHeight, 1)
      camera.updateProjectionMatrix()
      renderer.setSize(host.clientWidth, host.clientHeight)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)

    return () => {
      cancelAnimationFrame(animationId)
      renderer.setAnimationLoop(null)
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
      host.removeChild(renderer.domElement)
      threeRef.current = null
    }
  }, [file.id])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    setStats(null)
    setMeasurePoints([])
    setDistance(null)

    const load = async () => {
      const ctx = threeRef.current
      if (!ctx) return
      const ext = extensionOf(file.name)

      let object: THREE.Object3D
      if (externalObject) {
        object = externalObject
      } else {
      const buffer = await file.handle.arrayBuffer()
      switch (ext) {
        case 'stl': {
          const geometry = new STLLoader().parse(buffer)
          object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x4f9d7d, metalness: 0.1, roughness: 0.75 }))
          break
        }
        case 'obj':
          object = new OBJLoader().parse(new TextDecoder().decode(buffer))
          break
        case 'ply': {
          const geometry = new PLYLoader().parse(buffer)
          object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x4f9d7d, vertexColors: !!geometry.getAttribute('color'), roughness: 0.8 }))
          break
        }
        case 'gltf':
        case 'glb': {
          const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
            new GLTFLoader().parse(buffer, '', resolve, reject)
          })
          object = gltf.scene
          break
        }
        case '3mf':
          object = new ThreeMFLoader().parse(buffer)
          break
        default:
          throw new Error(`暂不支持的 3D 格式：.${ext}`)
      }
      }

      if (!active) return
      ctx.root.add(object)

      let triangles = 0
      let vertices = 0
      object.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return
        const geometry = child.geometry
        const position = geometry.getAttribute('position')
        if (position) vertices += position.count
        triangles += geometry.index ? geometry.index.count / 3 : (position?.count ?? 0) / 3
        child.userData.originalMaterial = Array.isArray(child.material) ? child.material[0] : child.material
      })

      const box = new THREE.Box3().setFromObject(object)
      const size = new THREE.Vector3()
      const center = new THREE.Vector3()
      box.getSize(size)
      box.getCenter(center)
      const maxDim = Math.max(size.x, size.y, size.z, 1)
      const viewDistance = maxDim * 1.8

      ctx.controls.target.copy(center)
      ctx.camera.position.set(center.x + viewDistance, center.y + viewDistance * 0.75, center.z + viewDistance)
      ctx.camera.near = Math.max(maxDim / 10000, 0.001)
      ctx.camera.far = maxDim * 100
      ctx.camera.updateProjectionMatrix()
      ctx.controls.update()
      ctx.grid.position.y = box.min.y - maxDim * 0.02
      ctx.grid.scale.setScalar(Math.max(maxDim / 200, 0.01))

      const result: ModelStats = {
        triangles: Math.round(triangles),
        vertices,
        size: `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`,
      }
      setStats(result)
      onInfo?.({
        '三角面': result.triangles.toLocaleString(),
        '顶点': result.vertices.toLocaleString(),
        '包围盒': result.size,
        '格式': ext.toUpperCase(),
      })
      setLoading(false)
    }

    load().catch((caught: Error) => {
      if (!active) return
      setError(caught.message || '模型解析失败')
      setLoading(false)
      onError?.(caught)
    })

    return () => {
      active = false
      const ctx = threeRef.current
      if (ctx && measureLineRef.current) {
        ctx.scene.remove(measureLineRef.current)
        measureLineRef.current.geometry.dispose()
        measureLineRef.current = null
      }
    }
  }, [file.id, externalObject])

  useEffect(() => {
    const ctx = threeRef.current
    if (!ctx) return
    const box = new THREE.Box3().setFromObject(ctx.root)
    const size = new THREE.Vector3()
    const center = new THREE.Vector3()
    box.getSize(size)
    box.getCenter(center)
    const planes: THREE.Plane[] = []
    if (clipAxis !== 'off' && !box.isEmpty()) {
      const axis = clipAxis === 'x' ? 0 : clipAxis === 'y' ? 1 : 2
      const min = [box.min.x, box.min.y, box.min.z][axis]
      const span = [size.x, size.y, size.z][axis]
      const value = min + span * (clipPercent / 100)
      const normal = new THREE.Vector3(0, 0, 0)
      normal.setComponent(axis, 1)
      planes.push(new THREE.Plane(normal, -value))
    }

    ctx.root.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return
      const original = child.userData.originalMaterial as THREE.Material | undefined
      if (!original) return
      let material: THREE.Material
      switch (shade) {
        case 'wireframe': {
          material = original.clone()
          if ('wireframe' in material) (material as THREE.MeshStandardMaterial).wireframe = true
          break
        }
        case 'transparent': {
          material = original.clone()
          material.transparent = true
          material.opacity = 0.35
          material.depthWrite = false
          break
        }
        case 'normals':
          material = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide })
          break
        default:
          material = original
      }
      material.clippingPlanes = planes
      material.clipShadows = true
      material.side = THREE.DoubleSide
      child.material = material
    })
  }, [shade, stats, clipAxis, clipPercent])

  useEffect(() => {
    const ctx = threeRef.current
    if (ctx) ctx.controls.autoRotate = autoRotate
  }, [autoRotate])

  useEffect(() => {
    const ctx = threeRef.current
    if (!ctx) return
    ctx.controls.enabled = !measureMode
  }, [measureMode])

  const handleStageClick = (event: React.MouseEvent) => {
    if (!measureMode) return
    const ctx = threeRef.current
    if (!ctx) return
    const rect = ctx.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    )
    raycasterRef.current.setFromCamera(ndc, ctx.camera)
    const hits = raycasterRef.current.intersectObject(ctx.root, true)
    if (!hits.length) return
    const point = hits[0].point.clone()
    const next = measurePoints.length === 1 ? [measurePoints[0], point] : [point]
    setMeasurePoints(next)
    setDistance(next.length === 2 ? next[0].distanceTo(next[1]) : null)

    if (measureLineRef.current) {
      ctx.scene.remove(measureLineRef.current)
      measureLineRef.current.geometry.dispose()
      measureLineRef.current = null
    }
    if (next.length === 2) {
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(next),
        new THREE.LineBasicMaterial({ color: 0xc8791f, depthTest: false }),
      )
      ctx.scene.add(line)
      measureLineRef.current = line
    }
  }

  const clearMeasure = () => {
    const ctx = threeRef.current
    if (ctx && measureLineRef.current) {
      ctx.scene.remove(measureLineRef.current)
      measureLineRef.current.geometry.dispose()
      measureLineRef.current = null
    }
    setMeasurePoints([])
    setDistance(null)
  }

  const changeView = (view: ViewName) => {
    const ctx = threeRef.current
    if (!ctx || !stats) return
    const target = ctx.controls.target
    const viewDistance = ctx.camera.position.distanceTo(target)
    switch (view) {
      case 'front': ctx.animateTo(new THREE.Vector3(target.x, target.y, target.z + viewDistance)); break
      case 'back': ctx.animateTo(new THREE.Vector3(target.x, target.y, target.z - viewDistance)); break
      case 'left': ctx.animateTo(new THREE.Vector3(target.x - viewDistance, target.y, target.z)); break
      case 'right': ctx.animateTo(new THREE.Vector3(target.x + viewDistance, target.y, target.z)); break
      case 'top': ctx.animateTo(new THREE.Vector3(target.x, target.y + viewDistance, target.z + 0.001)); break
      case 'bottom': ctx.animateTo(new THREE.Vector3(target.x, target.y - viewDistance, target.z + 0.001)); break
      case 'iso': ctx.animateTo(new THREE.Vector3(
        target.x + viewDistance * 0.75,
        target.y + viewDistance * 0.6,
        target.z + viewDistance * 0.75,
      )); break
    }
    setActiveView(view)
  }

  const fitView = () => {
    const ctx = threeRef.current
    if (!ctx) return
    const box = new THREE.Box3().setFromObject(ctx.root)
    if (box.isEmpty()) return
    const center = new THREE.Vector3()
    const size = new THREE.Vector3()
    box.getCenter(center)
    box.getSize(size)
    const viewDistance = Math.max(size.x, size.y, size.z, 1) * 1.6
    ctx.controls.target.copy(center)
    ctx.animateTo(new THREE.Vector3(center.x + viewDistance, center.y + viewDistance * 0.75, center.z + viewDistance))
  }

  const screenshot = () => {
    const ctx = threeRef.current
    if (!ctx) return
    ctx.renderer.render(ctx.scene, ctx.camera)
    const link = document.createElement('a')
    link.href = ctx.renderer.domElement.toDataURL('image/png')
    link.download = `${file.name.replace(/\.[^.]+$/, '')}-view.png`
    link.click()
  }

  const shownDistance = distance === null ? null : (unit === 'inch' ? distance / 25.4 : distance)

  return (
    <div className="viewer model-viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{file.name}</span>
        <div className="toolbar-group">
          {(Object.keys(SHADE_LABEL) as ShadeMode[]).map((mode) => (
            <button key={mode} className={`tool-button ${shade === mode ? 'selected' : ''}`} onClick={() => setShade(mode)}>
              {SHADE_LABEL[mode]}
            </button>
          ))}
        </div>
        <div className="toolbar-group">
          {(Object.keys(VIEW_LABEL) as ViewName[]).map((view) => (
            <button key={view} className={`tool-button ${activeView === view ? 'selected' : ''}`} onClick={() => changeView(view)}>
              {VIEW_LABEL[view]}
            </button>
          ))}
        </div>
        <div className="toolbar-group">
          {(Object.keys(CLIP_LABEL) as ClipAxis[]).map((axis) => (
            <button key={axis} className={`tool-button ${clipAxis === axis ? 'selected' : ''}`} onClick={() => setClipAxis(axis)}>
              {CLIP_LABEL[axis]}
            </button>
          ))}
          {clipAxis !== 'off' && (
            <input className="clip-slider" type="range" min="0" max="100" value={clipPercent}
              onChange={(event) => setClipPercent(Number(event.target.value))} />
          )}
        </div>
        <div className="toolbar-group">
          <button className={`tool-button ${measureMode ? 'selected' : ''}`} onClick={() => setMeasureMode((v) => !v)}>测距</button>
          <button className="tool-button" onClick={clearMeasure}>清除</button>
          <button className="tool-button" onClick={() => setUnit((u) => (u === 'mm' ? 'inch' : 'mm'))}>{unit}</button>
        </div>
        <button className={`tool-button ${autoRotate ? 'selected' : ''}`} onClick={() => setAutoRotate((v) => !v)}>自动旋转</button>
        <button className="tool-button" onClick={fitView}>适应窗口</button>
        <button className="tool-button" onClick={screenshot}>截图</button>
      </div>

      <div className="model-stage" ref={hostRef} onClick={handleStageClick} />

      <div className="model-status">
        {stats ? (
          <>
            <span>三角面 <b>{stats.triangles.toLocaleString()}</b></span>
            <span>顶点 <b>{stats.vertices.toLocaleString()}</b></span>
            <span>尺寸 <b>{stats.size}</b></span>
            {shownDistance !== null && <span className="measure-result">测得 <b>{shownDistance.toFixed(3)} {unit}</b></span>}
            {measureMode && <span className="measure-tip">在模型上点两个点</span>}
            <span className="model-hint">左键旋转 · 右键平移 · 滚轮缩放</span>
          </>
        ) : (
          <span>{error ? `解析失败：${error}` : '正在解析模型…'}</span>
        )}
      </div>
      {loading && !error && <div className="viewer-loading model-loading">正在解析模型…</div>}
    </div>
  )
}
