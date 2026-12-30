import {
  AmbientLight,
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  GridHelper,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { PrinterProfile } from './types'

const COLOR_OK = 0xffb020
const COLOR_OVER = 0xff5c5c
const COLOR_GRID = 0x2b303a
const COLOR_EDGE = 0x3a4150

/**
 * Сцена стоит Z вверх, как в слайсере: стол — это плоскость XY, высота — Z.
 * У three по умолчанию вверх Y, поэтому камере переставляем up, а сетку кладём.
 * Так STL из любого CAD ложится на стол той же стороной, что и при печати.
 */
export class PartViewer {
  private readonly scene = new Scene()
  private readonly camera: PerspectiveCamera
  private readonly renderer: WebGLRenderer
  private readonly controls: OrbitControls
  private readonly observer: ResizeObserver

  private mesh: Mesh<BufferGeometry, MeshStandardMaterial> | null = null
  private plate: GridHelper | null = null
  private bed: PrinterProfile['bed'] | null = null
  private frameId = 0

  constructor(private readonly host: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    host.append(this.renderer.domElement)

    this.camera = new PerspectiveCamera(45, 1, 1, 4000)
    this.camera.up.set(0, 0, 1)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    // Под стол не пускаем: снизу деталь всё равно не разглядеть, а потеряться легко.
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02

    this.scene.add(new AmbientLight(0xffffff, 1.6))
    const key = new DirectionalLight(0xffffff, 2.2)
    key.position.set(120, -160, 220)
    this.scene.add(key)
    const rim = new DirectionalLight(0x88aaff, 0.7)
    rim.position.set(-140, 120, 60)
    this.scene.add(rim)

    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(host)
    this.resize()
    this.tick()
  }

  /** Стол принтера: сетка по сантиметру и рамка рабочей области. */
  setPrinter(printer: PrinterProfile): void {
    if (this.plate) {
      this.scene.remove(this.plate)
      this.plate.geometry.dispose()
    }
    const side = Math.max(printer.bed.x, printer.bed.y)
    const grid = new GridHelper(side, Math.round(side / 10), COLOR_EDGE, COLOR_GRID)
    grid.rotation.x = Math.PI / 2
    this.scene.add(grid)
    this.plate = grid
    this.bed = printer.bed
    this.frame()
  }

  /** Кладём деталь на стол: середина над центром, низ ровно в ноль. */
  show(geometry: BufferGeometry, fits: boolean): void {
    this.clear()

    geometry.computeBoundingBox()
    geometry.computeVertexNormals()
    const box = geometry.boundingBox ?? new Box3()
    const centre = box.getCenter(new Vector3())
    geometry.translate(-centre.x, -centre.y, -box.min.z)

    const material = new MeshStandardMaterial({
      color: new Color(fits ? COLOR_OK : COLOR_OVER),
      roughness: 0.55,
      metalness: 0.05,
    })
    this.mesh = new Mesh(geometry, material)
    this.scene.add(this.mesh)
    this.frame()
  }

  clear(): void {
    if (!this.mesh) return
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh = null
  }

  /** Отвести камеру так, чтобы в кадр попало и то, что есть, и стол. */
  frame(): void {
    const target = new Box3()
    if (this.mesh) target.expandByObject(this.mesh)
    else if (this.bed) target.setFromCenterAndSize(
      new Vector3(0, 0, 0),
      new Vector3(this.bed.x, this.bed.y, 1),
    )
    else return

    const size = target.getSize(new Vector3())
    const centre = target.getCenter(new Vector3())
    const span = Math.max(size.x, size.y, size.z, 10)
    const distance = (span / 2 / Math.tan((this.camera.fov * Math.PI) / 360)) * 2.1

    this.camera.position.set(centre.x + distance * 0.6, centre.y - distance * 0.75, centre.z + distance * 0.55)
    this.controls.target.copy(centre)
    this.controls.update()
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.host
    if (w === 0 || h === 0) return
    // updateStyle оставляем включённым: иначе canvas раскладывается в свой
    // внутренний размер (ширина × pixelRatio) и вылезает за контейнер.
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  private tick = (): void => {
    this.frameId = requestAnimationFrame(this.tick)
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    cancelAnimationFrame(this.frameId)
    this.observer.disconnect()
    this.controls.dispose()
    this.clear()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
