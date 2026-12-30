/** Permit asset GETs from the web app and iOS WKWebView. Keeps existing CORS entries. */
import { accessToken } from './cli-token.mjs'
const url = 'https://storage.googleapis.com/storage/v1/b/champions-journey-97f98.firebasestorage.app'
const headers = { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' }
const response = await fetch(url, { headers })
if (!response.ok) throw new Error(`Bucket lookup: ${response.status}`)
const bucket = await response.json()
// WKWebView's custom scheme has an opaque origin. GCS does not consistently
// match the literal "null" origin; wildcard GET is Firebase's documented
// download configuration. This grants no object access or write permissions.
const origins = ['*']
const cors = bucket.cors ?? []
const missing = origins.filter(origin => !cors.some(rule =>
  (rule.origin?.includes(origin) || rule.origin?.includes('*')) && rule.method?.includes('GET')))
if (missing.length) {
  cors.push({ origin: missing, method: ['GET', 'HEAD'], responseHeader: ['Content-Type', 'Cache-Control'], maxAgeSeconds: 3600 })
  const saved = await fetch(`${url}?ifMetagenerationMatch=${bucket.metageneration}`, { method: 'PATCH', headers, body: JSON.stringify({ cors }) })
  if (!saved.ok) throw new Error(`CORS update: ${saved.status}`)
}
console.log('Asset read origins configured; existing rules and CORS entries preserved')
