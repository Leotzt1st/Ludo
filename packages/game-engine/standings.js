// @ts-check

/** @param {import('./model.js').Match} match @param {number} finish */
export function standings(match, finish) {
  const rows = match.players.map(({tokens,captures}, player) => ({
    player, order:match.ranking.indexOf(player),
    completed:tokens.filter((position) => position === finish).length,
    progress:tokens.reduce((sum, position) => sum + position + 1, 0),
    captures,
  }))
  /** @param {typeof rows[number]} a @param {typeof rows[number]} b */
  const compare = (a,b) => {
    if (a.order !== -1 || b.order !== -1) return (a.order < 0 ? Infinity : a.order) - (b.order < 0 ? Infinity : b.order)
    return b.completed-a.completed || b.progress-a.progress || b.captures-a.captures
  }
  rows.sort(compare)
  const podium = Math.min(3, Math.max(1, rows.length - 2))
  let rank = 1
  return rows.map((row, i) => {
    if (i && compare(row,rows[i-1])) rank=i+1
    let end=i+1
    while (end<rows.length && !compare(row,rows[end])) end++
    const highlight = end <= podium ? 'podium' : rank > Math.max(podium, rows.length-2) ? 'rear' : null
    return {player:row.player,rank,highlight}
  })
}
