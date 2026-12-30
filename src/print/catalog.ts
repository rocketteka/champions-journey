import type { BufferGeometry } from 'three'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import type { CatalogManifest, CatalogPart } from './types'
import { PrintError } from './types'

/** Каталог живёт в public/parts, чтобы файлы можно было класть без пересборки. */
const ROOT = '/parts'
const loader = new STLLoader()

export async function loadCatalog(): Promise<readonly CatalogPart[]> {
  const res = await fetch(`${ROOT}/manifest.json`, { cache: 'no-store' })
  if (!res.ok) {
    throw new PrintError(
      `нет ${ROOT}/manifest.json — положите модели в public/parts и запустите npm run parts`,
    )
  }
  const data = (await res.json()) as CatalogManifest
  return data.parts ?? []
}

export async function loadModel(part: CatalogPart): Promise<BufferGeometry> {
  const url = `${ROOT}/${part.model}`
  const res = await fetch(url)
  if (!res.ok) throw new PrintError(`не открывается модель ${part.model}`)
  return loader.parse(await res.arrayBuffer())
}
