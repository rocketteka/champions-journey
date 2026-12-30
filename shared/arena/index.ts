/**
 * Арена: ядро гонки. Чистый TypeScript без DOM — импортируют редактор
 * ребёнка, страница записи и облачная функция. Один вход на всё.
 */
export * from './core/types.ts'
export { makeRng } from './core/rng.ts'
export { parseMap, cellAt, countCells, lineLike, turnLeft, turnRight, stepsTo, stepsHome, DX, DY, type Parsed } from './core/grid.ts'
export { senseRace } from './core/sense.ts'
export { makeWorld, simulate, runRace, runWith, needsPick, deliveredOf } from './core/simulate.ts'
export { traceHash, frameAt } from './core/trace.ts'
export {
  BLOCKS, BLOCK_LIST, ARG_TEXT, SIDE_TEXT, BARE_HATS, SENSORS, isCond, isAction, isControl, isSensor, sideOf,
  flatActions, innerConds, blocksUsed, blockText, blockSpeech, actionText, actionsText, ruleText,
} from './blocks/index.ts'
export {
  race, maze, line, mission, DISCIPLINES, DISCIPLINE_LIST, disciplineById, mapProblemsFor, statOfFrame,
  type Discipline, type Stat, type StatKind,
} from './disciplines/index.ts'
export { score, scoreBreakdown } from './scoring.ts'
export { pickHint, debrief, type Hint, type Debrief } from './hints.ts'
export { CORE_VERSION } from './version.ts'
export { TRACKS } from './maps.ts'
export { SANDBOX_CHALLENGES, challengeById } from './challenges.ts'
export { EMPTY_BRAIN, validateBrain, normalizeBrain, encodeBrain, decodeBrain, speakBrain, starsOn } from './brain.ts'
export { challengeFor, generateMap, genKindOf, whoSeed, randomFinishes, sampleWho, RANDOM_SAMPLES, GEN, type GenKind } from './gen.ts'
export { NAME_FIRST, NAME_SECOND, NAME_PATTERN, isRobotName } from './names.ts'
export {
  LEAGUE, CHALLENGE_STATUSES, ENTRY_STATUSES, millis, parseSkin, parseBrain, parseChallengeDoc, publishProblems,
  parseEntryDoc, entryId, isOpen, judge, referenceOf, compareEntries, rankEntries, resultsOf, queuePosition, judgeStuck,
  type ChallengeStatus, type EntryStatus, type LeagueChallenge, type Entry, type Verdict, type Reference, type Results,
  type ResultRow,
} from './league.ts'
export {
  arenaSnapshot, brainNotes, eventText, previewRun, sec,
  type ArenaSnapshot, type LeagueInfo,
} from './assist/snapshot.ts'
export { addRuleCall, applyCall, applyCalls, condOf, explainCall, stepsOf, type ToolCallLike } from './assist/calls.ts'
export { classify, directAnswer, localAnswer, normalize, suggestAsks, type AskKind, type AssistMode, type LocalReply } from './assist/local.ts'
export { challengeOf, kidText, verifyCalls, type Outcome, type FixVerdict } from './assist/verify.ts'
export { FAQ, GLOSSARY, NOTES, PHYSICS, PLAYBOOK, RANDOM_MAP, UI, type Faq } from './assist/notes.ts'
