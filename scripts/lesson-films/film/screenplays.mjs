/**
 * All lesson screenplays as data, one entry per lesson id:
 *   { poster, parts, lessonJson?, model?, T: {ru, en}, beats(ctx, T) → beats[] }
 * Split across screenplays-a/b/c.mjs to keep files readable. `plan-lesson.mjs`
 * turns one of them into timeline.<lang>.json.
 */
import * as a from './screenplays-a.mjs'
import * as b from './screenplays-b.mjs'
import * as c from './screenplays-c.mjs'
export const SCREENPLAYS = { ...a, ...b, ...c }
