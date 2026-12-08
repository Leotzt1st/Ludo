// @ts-check
/** @typedef {import('./model.js').Mode} Mode */
/** @typedef {import('./model.js').Action} Action */
/** @typedef {import('./model.js').Rules} Rules */
/** @typedef {import('./model.js').Match} Match */
/** @typedef {import('./model.js').Participant} Participant */
/** @typedef {import('./model.js').Capture} Capture */
/** @typedef {ReturnType<typeof generateBoard>} Board */
import { CLASSIC_LIMIT, generateBoard, tokenCell } from '../board-generator/index.js'

export function secureDie() {
  const bytes = new Uint8Array(1)
  do globalThis.crypto.getRandomValues(bytes)
  while (bytes[0] >= 252)
  return bytes[0] % 6 + 1
}

/** @param {Mode} mode @param {Partial<Rules>} custom @returns {Rules} */
export function rulesFor(mode = 'classic', custom = {}, online = false) {
  /** @type {Rules} */
  const standard = {
    mode, tokens: mode === 'arena' ? 1 : mode === 'quick' ? 2 : 4, safeInterval: 3, entry: 6, captures: mode !== 'arena',
    blocks: false, captureBonus: false, finishBonus: false, ranking: false, opening: false,
    teams: mode === 'teams' ? 2 : 0, seconds: online ? (mode === 'quick' ? 15 : mode === 'arena' ? 10 : 30) : 0,
  }
  return mode === 'custom' ? {...standard, ...custom, mode} : {
    ...standard, opening: mode === 'arena' || (mode === 'quick' && !!custom.opening),
    teams: mode === 'teams' ? (custom.teams || 2) : 0,
  }
}

/** @param {Participant[]} participants @param {Rules} rules @returns {Match} */
export function createMatch(participants, rules, first = 0) {
  const count = participants.length
  if (count > CLASSIC_LIMIT && rules.mode !== 'arena') throw new RangeError('Use o modo Arena para mais de 8 jogadores.')
  generateBoard(count, rules)
  if (rules.teams && (rules.teams < 2 || count % rules.teams || count / rules.teams < 2)) {
    throw new Error('Escolha equipes com o mesmo número de participantes.')
  }
  return {
    phase: 'WAITING_FOR_ROLL', active: first, rules, die: null, sixes: 0,
    version: 0, ranking: [], winners: [], event: {kind: 'start'}, turns: 1,
    players: participants.map((player, i) => ({
      ...player, team: rules.teams ? i % rules.teams : null, captures: 0,
      tokens: Array.from({length: rules.tokens}, (_, j) => j === 0 && rules.opening ? 0 : -1),
    })),
  }
}

/** @param {Match} state @param {number} a @param {number} b */
export function allied(state, a, b) {
  return a === b || (state.players[a].team !== null && state.players[a].team === state.players[b].team)
}

/** @param {Match} state @param {Board} board */
function occupancy(state, board) {
  /** @type {Map<number, Capture[]>} */
  const byCell = new Map()
  state.players.forEach(({tokens}, player) => tokens.forEach((progress, token) => {
    if (progress < 0 || progress >= board.trackLength) return
    const cell = (board.players[player].start + progress) % board.trackLength
    const stack = byCell.get(cell) || []
    stack.push({player, token})
    byCell.set(cell,stack)
  }))
  return byCell
}

/** @param {Match} state @param {Board} board */
export function moves(state, board, die = state.die, player = state.active) {
  if ((state.phase === 'FINISHED' || state.phase === 'CANCELLED') || die == null || !Number.isInteger(die)) return []
  const occupied = occupancy(state, board)
  return state.players[player].tokens.flatMap((from, token) => {
    if (from === -1 && die !== state.rules.entry) return []
    const to = from === -1 ? 0 : from + die
    if (to > board.finish) return []
    if (state.rules.blocks) {
      for (let step = from + 1; step <= to && step < board.trackLength; step++) {
        const cell = tokenCell(board, player, step, token)
        if (!('index' in cell) || cell.isSafe) continue
        const opponents = (occupied.get(cell.index) || []).filter((piece) => !allied(state, player, piece.player))
        if (opponents.length >= 2 && opponents.every((piece) => piece.player === opponents[0].player)) return []
      }
    }
    const cell = tokenCell(board, player, to, token)
    const onCell = 'index' in cell ? occupied.get(cell.index) || [] : []
    const enemies = onCell.filter((piece) => !allied(state, player, piece.player))
    if (cell.type === 'HOME_LANE' && state.players[player].tokens.includes(to)) return []
    if (!('index' in cell) || cell.isSafe) return [{token, from, to, cell, captured: /** @type {Capture[]} */ ([])}]
    if ((enemies.length && !state.rules.captures) || onCell.length - enemies.length >= 2) return []
    return [{token, from, to, cell, captured: enemies}]
  })
}

/** @param {Match} state @param {boolean} extra */
function next(state, extra) {
  state.phase = 'WAITING_FOR_ROLL'
  state.die = null
  if (extra && !state.ranking.includes(state.active)) return
  state.sixes = 0
  state.turns++
  do state.active = (state.active + 1) % state.players.length
  while (state.ranking.includes(state.active))
}

/** @param {Match} previous @param {Board} board @param {number} actor @param {Action} action */
export function applyAction(previous, board, actor, action, dieSource = secureDie) {
  if (previous.active !== actor || previous.phase === 'FINISHED' || previous.phase === 'CANCELLED') throw new Error('Fora do turno.')
  const state = {...previous, ranking:[...previous.ranking], players:[...previous.players]}
  state.version++
  if (action.type === 'roll' && state.phase === 'WAITING_FOR_ROLL') {
    const die = dieSource()
    if (!Number.isInteger(die) || die < 1 || die > 6) throw new Error('Resultado inválido.')
    state.die = die
    state.sixes = die === 6 ? state.sixes + 1 : 0
    const forfeited = state.sixes === 3
    const movable = !forfeited && moves(state, board).length > 0
    state.event = {kind: 'roll', player: actor, die, forfeited, movable}
    if (movable) state.phase = 'WAITING_FOR_MOVE'
    else next(state, die === 6 && !forfeited)
    return state
  }
  if (action.type !== 'move' || state.phase !== 'WAITING_FOR_MOVE') throw new Error('Ação inválida nesta etapa.')
  const move = moves(state, board).find(({token}) => token === action.token)
  if (!move) throw new Error('Movimento inválido.')
  const player = {...state.players[actor], tokens:[...state.players[actor].tokens]}
  state.players[actor] = player
  player.tokens[move.token] = move.to
  player.captures += move.captured.length
  for (const piece of move.captured) {
    const victim = state.players[piece.player]
    const tokens = [...victim.tokens]
    tokens[piece.token] = -1
    state.players[piece.player] = {...victim,tokens}
  }
  const completed = move.to === board.finish
  state.event = {kind: 'move', player: actor, token: move.token, from: move.from, to: move.to,
    safe: 'isSafe' in move.cell && move.cell.isSafe, captured: move.captured, completed, die: state.die}
  if (player.tokens.every((step) => step === board.finish)) {
    state.ranking.push(actor)
    if (state.rules.teams) {
      const team = state.players.flatMap((p, i) => p.team === player.team ? [i] : [])
      if (team.every((i) => state.ranking.includes(i)) && !state.winners.length) state.winners = team
    } else if (!state.winners.length) state.winners = [actor]
  }
  const end = state.ranking.length === state.players.length || (state.winners.length && !state.rules.ranking)
  if (end) {
    state.phase = 'FINISHED'
    state.die = null
    return state
  }
  next(state, state.die === 6 || (state.rules.captureBonus && move.captured.length > 0)
    || (state.rules.finishBonus && completed))
  return state
}
