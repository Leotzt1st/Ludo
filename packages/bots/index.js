// @ts-check
/** @typedef {import('../game-engine/model.js').Difficulty} Difficulty */
/** @typedef {import('../game-engine/model.js').Match} Match */
/** @typedef {import('../game-engine/model.js').Action} Action */
/** @typedef {ReturnType<import('../board-generator/index.js').generateBoard>} Board */
import { moves, allied } from '../game-engine/index.js'

/** @param {Match} state @param {Board} board @param {Difficulty} difficulty @returns {Action} */
export function botAction(state, board, difficulty = 'normal', sample = Math.random) {
  if (state.phase === 'WAITING_FOR_ROLL') return {type: 'roll'}
  const choices = moves(state, board)
  let choice = choices[Math.floor(sample() * choices.length)]
  if (difficulty !== 'easy') {
    const actor = state.active
    /** @param {typeof choice} move */
    const score = (move) => {
      const finish = move.to === board.finish ? 36 : 0
      const progress = (move.to - move.from) * 0.45 + move.to * 0.05
      const cell = move.cell
      const safe = 'isSafe' in cell && cell.isSafe
      const safety = safe ? 6 : 0
      const launch = move.from === -1 ? 9 : 0
      const capture = move.captured.length * 17
      let risk = 0
      if (difficulty === 'hard' && !safe && 'index' in cell) {
        state.players.forEach(({tokens}, i) => {
          if (allied(state, actor, i)) return
          for (const pos of tokens) {
            if (pos < 0 || pos >= board.trackLength) continue
            const opponent = (pos + board.players[i].start) % board.trackLength
            const distance = (cell.index - opponent + board.trackLength) % board.trackLength
            if (distance >= 1 && distance <= 6 && pos + distance < board.trackLength) risk += 3
          }
        })
      }
      return finish + progress + safety + launch + capture - risk
    }
    for (const candidate of choices) if (score(candidate) > score(choice)) choice = candidate
  }
  return {type: 'move', token: choice.token}
}
