/**
 * Mirror Firestore `users/{uid}.approved` (and `admins/{uid}`) into Firebase
 * Auth custom claims, so Storage rules can gate films without a cross-service
 * Firestore call (which fails in this project).
 *   node scripts/lesson-films/film/approve-claims.mjs            # every approved user and admin
 *   node scripts/lesson-films/film/approve-claims.mjs <uid> ...  # only these
 * Needs gcloud (owner) credentials. The claim reaches the client on its next
 * token refresh (≤1 h, or at once: the app forces one when it asks for a film).
 */
import { execFileSync } from 'node:child_process'
const PROJECT = 'champions-journey-97f98'
const token = execFileSync('gcloud', ['auth', 'print-access-token'], { encoding: 'utf8' }).trim()
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'x-goog-user-project': PROJECT }
const fs = async (path) => (await (await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${path}?pageSize=300`, { headers: H })).json()).documents ?? []
const only = process.argv.slice(2)
const admins = new Set((await fs('admins')).map((d) => d.name.split('/').pop()))
const approved = (await fs('users')).filter((d) => d.fields?.approved?.booleanValue === true).map((d) => d.name.split('/').pop())
const uids = [...new Set([...approved, ...admins])].filter((u) => !only.length || only.includes(u))
for (const uid of uids) {
  const claims = { approved: true, ...(admins.has(uid) ? { admin: true } : {}) }
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, { method: 'POST', headers: H, body: JSON.stringify({ localId: uid, customAttributes: JSON.stringify(claims) }) })
  const json = await res.json()
  console.log(uid, res.ok ? `claims ${JSON.stringify(claims)}` : `ERROR ${JSON.stringify(json).slice(0, 200)}`)
}
