import {
  AmbientLight, Box3, DirectionalLight, Group, LineSegments, Matrix4, Mesh, PerspectiveCamera, Scene,
  Sphere, Vector3, WebGLRenderer, type Material, type Object3D,
} from 'three'

/**
 * Картинка одной детали для выноски сборки: «возьми вот такую».
 *
 * Считаем её из той же модели, что на экране, — значит цвет и форма ровно
 * те, что ребёнок ищет в коробке. Отдельный маленький рендерер, а не кадр
 * основного: у основного своя камера, фон и мигание жёлтым, и трогать их
 * посреди сборки ради картинки 160×160 незачем.
 *
 * Картинки кэшируются по детали и цвету: на семидесяти шагах одних и тех же
 * балок и штифтов десяток, рисовать каждую заново — лишняя работа планшету.
 */

const SIZE = 160

let renderer: WebGLRenderer | null = null
const cache = new Map<string, string>()

function ownMaterial(o: Mesh | LineSegments): Material | Material[] {
  // Деталь может сейчас мигать: родной материал подсветка прячет в userData.
  return (o.userData.ownMaterial as Material | undefined) ?? o.material
}

function colorKey(part: Object3D): string {
  let key = ''
  part.traverse((o) => {
    if (key || !(o instanceof Mesh)) return
    const m = ownMaterial(o)
    const one = Array.isArray(m) ? m[0] : m
    key = (one as { color?: { getHexString(): string } } | undefined)?.color?.getHexString() ?? ''
  })
  return key
}

/** Копия детали без родителей: те же геометрии и материалы, своя матрица. */
function detach(part: Object3D): Group {
  part.updateWorldMatrix(true, true)
  const back = new Matrix4().copy(part.matrixWorld).invert()
  const group = new Group()
  part.traverse((o) => {
    const isLine = o instanceof LineSegments && !(o as { isConditionalLine?: boolean }).isConditionalLine
    if (!(o instanceof Mesh) && !isLine) return
    const src = o as Mesh | LineSegments
    const copy = src instanceof Mesh ? new Mesh(src.geometry, ownMaterial(src)) : new LineSegments(src.geometry, ownMaterial(src))
    copy.matrixAutoUpdate = false
    copy.matrix.multiplyMatrices(back, src.matrixWorld)
    group.add(copy)
  })
  // Та же ориентация, что у модели на экране: LDraw смотрит вниз по Y.
  group.rotation.x = Math.PI
  return group
}

export function partThumb(part: Object3D, file: string): string | null {
  const key = `${file}|${colorKey(part)}`
  const hit = cache.get(key)
  if (hit) return hit
  try {
    renderer ??= new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(1)
    renderer.setSize(SIZE, SIZE, false)
    renderer.setClearColor(0x000000, 0)

    const scene = new Scene()
    const model = detach(part)
    scene.add(model)
    scene.add(new AmbientLight(0xffffff, 1.6))
    const light = new DirectionalLight(0xffffff, 2.2)
    light.position.set(-3, 5, 4)
    scene.add(light)

    model.updateMatrixWorld(true)
    const sphere = new Box3().setFromObject(model).getBoundingSphere(new Sphere())
    const camera = new PerspectiveCamera(30, 1, 0.1, 100000)
    const distance = (sphere.radius || 1) / Math.sin((camera.fov * Math.PI) / 360) * 1.08
    const view = new Vector3(1, 0.85, 1.25).normalize()
    camera.position.copy(sphere.center).addScaledVector(view, distance)
    camera.near = Math.max(0.1, distance - sphere.radius * 2)
    camera.far = distance + sphere.radius * 2
    camera.lookAt(sphere.center)
    camera.updateProjectionMatrix()

    renderer.render(scene, camera)
    const url = renderer.domElement.toDataURL('image/png')
    cache.set(key, url)
    return url
  } catch (err) {
    console.warn('Картинка детали не нарисовалась:', err)
    return null
  }
}

/** Все вставленные детали шага с этим файлом — берём первую как образец. */
export function findPart(root: Object3D, file: string, step: number): Object3D | null {
  let found: Object3D | null = null
  const walk = (node: Object3D): void => {
    for (const child of node.children) {
      if (found) return
      if (child.name.toLowerCase().endsWith('.dat')) {
        if (child.name === file && (child.userData.buildingStep as number) === step) found = child
      } else {
        walk(child)
      }
    }
  }
  walk(root)
  return found
}
