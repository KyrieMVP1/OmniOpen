import { useEffect, useState } from 'react'
import * as THREE from 'three'
import { Model3DViewer } from './Model3DViewer'
import { extensionOf } from '../core/probe'
import type { ViewerProps } from '../core/types'

export function StepViewer(props: ViewerProps) {
  const [object, setObject] = useState<THREE.Object3D | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stage, setStage] = useState('正在加载 CAD 解析引擎…')

  useEffect(() => {
    let active = true
    setObject(null)
    setError(null)

    const run = async () => {
      const ext = extensionOf(props.file.name)
      setStage('正在加载 CAD 解析引擎…')
      const module: any = await import('occt-import-js')
      const factory = module.default ?? module
      const occt = await factory({
        locateFile: (path: string) => `${import.meta.env.BASE_URL}occt/${path}`,
      })
      if (!active) return

      setStage('正在三角化模型，请稍候…')
      const data = new Uint8Array(await props.file.handle.arrayBuffer())
      const result = ext === 'igs' || ext === 'iges'
        ? occt.ReadIgesFile(data, null)
        : occt.ReadStepFile(data, null)
      if (!active) return

      if (!result?.meshes?.length) throw new Error('文件中没有可显示的几何体')
      const group = new THREE.Group()
      for (const mesh of result.meshes) {
        const geometry = new THREE.BufferGeometry()
        const positions = mesh.attributes?.position?.array
        if (!positions) continue
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3))
        const normals = mesh.attributes?.normal?.array
        if (normals) geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3))
        if (mesh.index?.array) {
          geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.index.array), 1))
        } else {
          geometry.computeVertexNormals()
        }
        const material = new THREE.MeshStandardMaterial({
          color: 0x6f9fb5, metalness: 0.18, roughness: 0.62, side: THREE.DoubleSide,
        })
        group.add(new THREE.Mesh(geometry, material))
      }
      if (!group.children.length) throw new Error('几何体转换失败')
      setObject(group)
      props.onInfo?.({ 'CAD 内核': 'OpenCascade', '网格数': result.meshes.length })
    }

    run().catch((caught: Error) => {
      if (!active) return
      setError(caught.message || 'STEP 解析失败')
    })
    return () => { active = false }
  }, [props.file.id])

  if (object) return <Model3DViewer {...props} externalObject={object} externalLabel="CAD" />

  return (
    <div className="viewer">
      <div className="viewer-toolbar">
        <span className="viewer-toolbar-title">{props.file.name}</span>
        <span className="tag">STEP / IGES</span>
      </div>
      <div className="step-loading">
        {error ? (
          <>
            <h2>解析失败</h2>
            <p>{error}</p>
            <p className="step-hint">可尝试在源软件中另存为 STL 或 GLB 后再打开。</p>
          </>
        ) : (
          <>
            <div className="step-spinner" />
            <h2>{stage}</h2>
            <p>精密 CAD 文件需要转换为网格，首次打开会稍慢。</p>
          </>
        )}
      </div>
    </div>
  )
}
