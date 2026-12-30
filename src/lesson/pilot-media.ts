import bundled from '../../shared/dimetrodon-pilot.json'
import sources from '../../shared/lesson-media-source.json'

export interface PilotMedia {
  version: number
  poster: string
  hide: string
  episodes: { ru: string[] }
  audio: { ru: Record<string, string> }
}
const https = (v: unknown): v is string => typeof v === 'string' && v.startsWith('https://')
export function validPilotMedia(v: unknown): v is PilotMedia {
  if (!v || typeof v !== 'object') return false
  const a = v as PilotMedia
  return a.version === 1 && https(a.poster) && https(a.hide) &&
    Array.isArray(a.episodes?.ru) && a.episodes.ru.length === 3 && a.episodes.ru.every(https) &&
    !!a.audio?.ru && typeof a.audio.ru === 'object' && Object.values(a.audio.ru).every(https)
}
/** Refresh a tiny pointer, not video binaries. URL replacements need no app release. */
export async function loadPilotMedia(): Promise<PilotMedia> {
  if (!sources.dimetrodon) return bundled
  const key = 'robolab.media.dimetrodon.v1'
  try {
    const response = await fetch(sources.dimetrodon, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if (!response.ok) throw new Error('Media configuration unavailable')
    const value: unknown = await response.json()
    if (!validPilotMedia(value)) throw new Error('Media configuration invalid')
    try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* Private browsing can reject storage. */ }
    return value
  } catch {
    try { const cached: unknown = JSON.parse(localStorage.getItem(key) ?? 'null'); if (validPilotMedia(cached)) return cached } catch { /* Use bundled media. */ }
    return bundled
  }
}
