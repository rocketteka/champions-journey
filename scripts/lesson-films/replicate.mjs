import fs from 'node:fs/promises'
import path from 'node:path'
import { ROOT, OUT } from './gemini.mjs'

export const BENCH = path.join(OUT, 'origami-model-comparison')

export async function replicateToken() {
  if (process.env.REPLICATE_API_TOKEN) return process.env.REPLICATE_API_TOKEN
  const lines = (await fs.readFile(path.join(ROOT, '.env'), 'utf8')).split(/\r?\n/)
  for (const line of lines) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    if (match && (/^replicate$/i.test(match[1]) || (/replicate/i.test(match[1]) && /token|key/i.test(match[1])))) {
      return match[2].trim().replace(/^(['"])(.*)\1$/, '$2')
    }
  }
  throw new Error('Replicate token not found in project environment')
}

export async function api(endpoint, { method = 'GET', body, headers = {} } = {}) {
  if (!endpoint.startsWith('/v1/')) throw new Error('Invalid Replicate API endpoint')
  const response = await fetch(`https://api.replicate.com${endpoint}`, {
    method,
    headers: { Authorization: `Bearer ${await replicateToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(60000),
  })
  const data = await response.json()
  if (!response.ok) {
    const error = new Error(`Replicate HTTP ${response.status}: ${data.detail || data.error || 'Request rejected'}`)
    error.httpStatus = response.status
    error.retryAfter = response.headers.get('retry-after')
    throw error
  }
  return data
}

if (process.argv[2] === 'discover') {
  await fs.mkdir(path.join(BENCH, 'schemas'), { recursive: true })
  const account = await api('/v1/account')
  console.log(JSON.stringify({ authenticated: Boolean(account.username), accountType: account.type }))
  const names = [
    'kwaivgi/kling-v3-video', 'bytedance/seedance-1.5-pro', 'wan-video/wan-2.6-i2v',
    'lightricks/ltx-2.3-pro', 'minimax/hailuo-2.3',
  ]
  const results = await Promise.allSettled(names.map(async name => {
    const model = await api(`/v1/models/${name}`)
    const schema = model.latest_version?.openapi_schema
    await fs.writeFile(path.join(BENCH, 'schemas', `${name.replace('/', '--')}.json`), JSON.stringify(model, null, 2))
    return { name, version: model.latest_version?.id, required: schema?.components?.schemas?.Input?.required, input: schema?.components?.schemas?.Input?.properties, definitions: Object.fromEntries(Object.entries(schema?.components?.schemas || {}).filter(([k]) => !['Input','Output','Status','PredictionResponse','ValidationError','HTTPValidationError','PredictionRequest','WebhookEvent'].includes(k))) }
  }))
  for (let i = 0; i < results.length; i++) console.log(JSON.stringify({ model: names[i], result: results[i].status === 'fulfilled' ? results[i].value : results[i].reason.message }))
}
