import path from 'node:path'
import { fileURLToPath } from 'node:url'
/** Project root and the (gitignored) folder where film renders, stems and timelines live. */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
export const FILMS = path.join(ROOT, 'artifacts/lesson-films')
export const PORT = Number(process.env.FILM_PORT || 8773)
