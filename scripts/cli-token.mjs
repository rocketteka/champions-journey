/**
 * Токен доступа из Firebase CLI — для скриптов, которые ходят в проект по REST.
 *
 * Application Default Credentials на этой машине протухли, а gcloud не
 * установлен, поэтому firebase-admin из скриптов не работает. Зато в CLI
 * вход есть: берём его refresh-токен и меняем на access-токен теми же
 * функциями, что и сам CLI. Токен — OAuth владельца проекта: правила
 * Firestore он не проходит (обходит их), так что для проверки правил он не
 * годится, а для админских правок и чтения — да.
 */
import { createRequire } from 'node:module'
import { readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

export const PROJECT = 'champions-journey-97f98'

function findFirebaseTools() {
  const root = join(homedir(), '.npm', '_npx')
  if (!existsSync(root)) throw new Error('нет ~/.npm/_npx: запусти npx firebase-tools@latest --version')
  const found = readdirSync(root)
    .map((d) => join(root, d, 'node_modules', 'firebase-tools'))
    .filter((p) => existsSync(join(p, 'lib', 'auth.js')))
  if (found.length === 0) throw new Error('firebase-tools не найден в кэше npx')
  return found[0]
}

export async function accessToken() {
  const require = createRequire(import.meta.url)
  const auth = require(join(findFirebaseTools(), 'lib', 'auth.js'))
  const account = auth.getGlobalDefaultAccount()
  if (!account) throw new Error('в Firebase CLI никто не вошёл: npx firebase-tools@latest login')
  const tokens = await auth.getAccessToken(account.tokens.refresh_token, [])
  return tokens.access_token
}
