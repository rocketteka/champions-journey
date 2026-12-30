import { buildAssetUrl } from '../lesson/build-assets'
import {
  Box3, Color, Group, Material, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, Vector3,
} from 'three'
import { LDrawLoader } from 'three/examples/jsm/loaders/LDrawLoader.js'
import { LDrawConditionalLineMaterial } from 'three/examples/jsm/materials/LDrawConditionalLineMaterial.js'

/**
 * Модель сборки: LDraw, упакованный скриптом `scripts/pack-ldraw.mjs`.
 *
 * Один файл на модель, внутри лежат и сама сборка, и все её детали, и все
 * примитивы, из которых детали состоят. В сеть за деталями никто не ходит —
 * это принципиально: библиотека LDraw весит 145 МБ, а урок должен открываться
 * на планшете через мобильный интернет.
 *
 * Шаги сборки автор размечает в Studio мета-командой `0 STEP`, а номер шага
 * каждой детали проставляет сам `LDrawLoader`. Наше дело — спрятать всё, что
 * позже текущего шага.
 */

const ROOT = '/models'

/**
 * Чем подсвечиваем детали, которые добавляются на этом шаге.
 *
 * Жёлтый, а не красный: красная деталь на модели из красных кирпичиков
 * теряется, а жёлтого в наборах WeDo почти нет. Подсветка не красит деталь
 * намертво, а мигает между её настоящим цветом и жёлтым (`pulseHighlights`):
 * ребёнку нужно и увидеть, куда встанет деталь, и найти её в коробке по
 * настоящему цвету. Одно мигание отвечает на оба вопроса.
 */
const HIGHLIGHT = new Color(0xffd60a)
const HIGHLIGHT_GLOW = new Color(0x7a5c00)

/** Материалы, которые сейчас мигают; их цвет и свечение обновляет `pulseHighlights`. */
const glowing = new Set<MeshStandardMaterial>()

export interface StepPart {
  /** Имя файла детали, например `32316.dat`. */
  readonly file: string
  /** Человеческое название из заголовка детали, если оно известно. */
  readonly name?: string
  readonly qty: number
}

export interface LoadedModel {
  readonly group: Group
  /** Сколько всего шагов сборки. */
  readonly steps: number
  /** Что добавляется на каждом шаге, по индексу шага. */
  readonly parts: ReadonlyArray<readonly StepPart[]>
}

/**
 * Считаем детали по дереву сцены, а не по файлу.
 *
 * Группа, чьё имя оканчивается на `.dat`, — это вставленная деталь. Внутрь неё
 * спускаться нельзя: у хаба внутри лежат «Hub» и «Battery Box», тоже настоящие
 * детали из parts/, и если считать их отдельно, один хаб превратится в три.
 * Нашли деталь — засчитали и дальше не идём. Всё, что не `.dat`, — подмодель
 * сборки (`back`, `front`, `wheel`), в неё спускаемся.
 *
 * Сцена здесь и есть источник правды: ровно её ребёнок видит на экране. Скрипт
 * упаковки печатает те же числа, посчитанные по файлу, — они обязаны сойтись.
 */
function collect(root: Object3D, steps: number, names: Record<string, string>): StepPart[][] {
  const byStep: Map<string, number>[] = Array.from({ length: steps }, () => new Map())

  const walk = (node: Object3D): void => {
    for (const child of node.children) {
      if (child.name.toLowerCase().endsWith('.dat')) {
        const step = (child.userData.buildingStep as number) ?? 0
        const bucket = byStep[step]
        if (bucket) bucket.set(child.name, (bucket.get(child.name) ?? 0) + 1)
      } else {
        walk(child)
      }
    }
  }
  walk(root)

  return byStep.map((bucket) =>
    [...bucket.entries()]
      .map(([file, qty]) => ({ file, qty, name: names[file] }))
      .sort((a, b) => b.qty - a.qty),
  )
}

export async function loadModel(id: string, options: { bundled?: boolean } = {}): Promise<LoadedModel> {
  const loader = new LDrawLoader()
  // Материал условных линий загрузчик больше не заводит сам: он зависит от
  // рендерера. У нас WebGL, поэтому обычный, не node-вариант.
  loader.setConditionalLineMaterial(LDrawConditionalLineMaterial)
  loader.smoothNormals = true
  await loader.preloadMaterials(`${ROOT}/LDConfig.ldr`)

  const asset = (file: string) => options.bundled ? `${ROOT}/${file}` : buildAssetUrl(id, file, `${ROOT}/${file}`)
  const [group, names] = await Promise.all([
    loader.loadAsync(asset(`${id}.mpd`)) as Promise<Group>,
    fetch(asset(`${id}.parts.json`))
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
      .catch(() => ({}) as Record<string, string>),
  ])

  // LDraw смотрит вниз по Y — в отличие от three, где вверх это +Y.
  group.rotation.x = Math.PI

  const steps = (group.userData.numBuildingSteps as number) ?? 1
  return { group, steps, parts: collect(group, steps, names) }
}

/** Показать сборку такой, какой она станет после шага `step`. */
export function showStep(model: LoadedModel, step: number): void {
  model.group.traverse((c) => {
    if (c instanceof Group && typeof c.userData.buildingStep === 'number') {
      c.visible = (c.userData.buildingStep as number) <= step
    }
  })
}

/**
 * Подсветить детали текущего шага — то же, что красный контур в бумажной
 * инструкции LEGO: «вот эта деталь новая, остальное ты уже собрал».
 *
 * Родной материал прячем в userData, чтобы вернуть его дословно: цвет детали
 * приходит из LDConfig и подбирать его заново на глаз нельзя.
 */
export function highlightStep(model: LoadedModel, step: number, on: boolean): void {
  const walk = (node: Object3D): void => {
    for (const child of node.children) {
      if (child.name.toLowerCase().endsWith('.dat')) {
        if ((child.userData.buildingStep as number) === step) paint(child, on)
      } else {
        walk(child)
      }
    }
  }
  walk(model.group)
}

function paint(part: Object3D, on: boolean): void {
  part.traverse((o) => {
    if (!(o instanceof Mesh)) return
    if (on) {
      if (o.userData.ownMaterial) return
      const own = o.material as Material | Material[]
      if (Array.isArray(own) || !(own instanceof MeshStandardMaterial)) return
      o.userData.ownMaterial = own
      // Свой экземпляр на каждую сетку: цвет базы у всех разный, а мигать
      // все должны в одном ритме.
      const glow = own.clone()
      glow.userData.base = own.color.clone()
      glow.emissive.copy(HIGHLIGHT_GLOW)
      glow.name = 'highlight'
      o.material = glow
      glowing.add(glow)
    } else if (o.userData.ownMaterial) {
      const glow = o.material as MeshStandardMaterial
      glowing.delete(glow)
      glow.dispose()
      o.material = o.userData.ownMaterial as Material
      delete o.userData.ownMaterial
    }
  })
}

/**
 * Один кадр мигания. Вызывается из цикла рисования; `seconds` — любое
 * монотонное время. Жёлтого больше, чем базы: подсветку должно быть видно
 * краем глаза с другого конца стола.
 */
export function pulseHighlights(seconds: number): void {
  if (glowing.size === 0) return
  const k = 0.5 + 0.5 * Math.sin(seconds * 5)
  for (const material of glowing) {
    const base = material.userData.base as Color
    material.color.copy(base).lerp(HIGHLIGHT, 0.45 + 0.55 * k)
    material.emissiveIntensity = 0.1 + 0.5 * k
  }
}

/**
 * Где на модели детали шага `step`: центр их общей коробки в координатах
 * сцены. `null`, если на шаге деталей нет (страницы проверки и кабеля).
 */
export function stepCenter(model: LoadedModel, step: number): Vector3 | null {
  model.group.updateWorldMatrix(true, true)
  const box = new Box3()
  const walk = (node: Object3D): void => {
    for (const child of node.children) {
      if (child.name.toLowerCase().endsWith('.dat')) {
        if ((child.userData.buildingStep as number) === step) box.expandByObject(child)
      } else {
        walk(child)
      }
    }
  }
  walk(model.group)
  return box.isEmpty() ? null : box.getCenter(new Vector3())
}

/**
 * Ставит камеру так, чтобы модель целиком влезла в кадр.
 *
 * Кадрируем по всей модели, а не по тому, что видно на текущем шаге. Иначе
 * камера прыгала бы после каждой детали: на первом шаге одна балка во весь
 * экран, на пятом отъезд. Сравнить шаг с предыдущим стало бы невозможно, а
 * ребёнка от таких скачков укачивает. Пусть в начале будет пусто, зато масштаб
 * один и тот же от первого шага до последнего.
 *
 * Расстояние считаем по описанной сфере и по меньшему из двух углов обзора:
 * по вертикали это fov камеры, по горизонтали он же через пропорции окна. На
 * узком экране ограничивает горизонталь, и если про неё забыть, модель вылезет
 * за края.
 */
export function fitCamera(
  camera: PerspectiveCamera,
  target: Vector3,
  group: Group,
  margin = 1.08,
): void {
  const box = new Box3().setFromObject(group)
  const radius = box.getSize(new Vector3()).length() / 2
  const center = box.getCenter(new Vector3())

  const vFov = (camera.fov * Math.PI) / 180
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect)
  const distance = radius / Math.sin(Math.min(vFov, hFov) / 2)

  target.copy(center)
  camera.position.copy(center).addScaledVector(new Vector3(0.55, 0.42, 1).normalize(), distance * margin)
  camera.near = Math.max(1, distance - radius * 2)
  camera.far = distance + radius * 4
  camera.updateProjectionMatrix()
  camera.lookAt(center)
}

/**
 * Куда встать камере, чтобы видеть точку `focus` на модели.
 *
 * Расстояние и цель те же, что у `fitCamera`: масштаб от шага к шагу не
 * скачет. Меняется только сторона: камера уходит на ту половину сферы, где
 * лежит новая деталь. Деталь снизу — камера опускается к горизонту, но под
 * модель не заглядывает: перевёрнутого робота ребёнок не узнает. Деталь на
 * оси модели (хаб посередине) — сторону не меняем, только высоту.
 */
export function aimAt(
  camera: PerspectiveCamera,
  group: Group,
  focus: Vector3,
  margin = 1.08,
): Vector3 {
  const box = new Box3().setFromObject(group)
  const radius = Math.max(box.getSize(new Vector3()).length() / 2, 1)
  const center = box.getCenter(new Vector3())

  const vFov = (camera.fov * Math.PI) / 180
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect)
  const distance = radius / Math.sin(Math.min(vFov, hFov) / 2)

  const side = focus.clone().sub(center)
  const flat = new Vector3(side.x, 0, side.z)
  if (flat.length() < radius * 0.12) {
    const now = camera.position.clone().sub(center)
    flat.set(now.x, 0, now.z)
    if (flat.length() < 1e-3) flat.set(0.55, 0, 1)
  }
  flat.normalize()
  const lift = Math.min(0.9, Math.max(-0.18, 0.38 + 0.7 * (side.y / radius)))
  const direction = new Vector3(flat.x, lift, flat.z).normalize()
  return center.clone().addScaledVector(direction, distance * margin)
}
