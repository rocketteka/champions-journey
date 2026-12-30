import published from '../../shared/build-assets.json'

interface PublishedBuild {
  readonly prefix: string
  readonly downloadToken: string
}
const builds: Readonly<Record<string, PublishedBuild>> = published.builds

/** Metadata is tiny and bundled; media is requested only by the active view.
 * These are Firebase download links for published teaching assets, never user files.
 */
export function buildAssetUrl(id: string, file: string, local: string): string {
  const build = builds[id]
  if (!build) return local
  return `https://firebasestorage.googleapis.com/v0/b/${published.bucket}/o/${encodeURIComponent(build.prefix + file)}?alt=media&token=${encodeURIComponent(build.downloadToken)}`
}
