/** @param {import('../game-engine/model.js').Match} previous @param {import('../game-engine/model.js').Match} next */
export function matchDelta(previous, next) {
  const {players, rules:_rules, ...state} = next
  const seats = players.flatMap((player,index) => {
    if (previous.players[index] === player) return []
    const {tokens,captures} = player
    return [{index,tokens,captures}]
  })
  return {state,seats}
}

export function mergeMatchDelta(snapshot, patch) {
  if (!snapshot?.match || snapshot.matchId !== patch.matchId) return null
  if (patch.state.version <= snapshot.match.version) return snapshot
  if (patch.state.version !== snapshot.match.version+1) return null
  const players = [...snapshot.match.players]
  for (const {index,tokens,captures} of patch.seats) players[index] = {...players[index],tokens,captures}
  const match = {...snapshot.match,...patch.state,players}
  const history = [...snapshot.history,{...match.event,version:match.version}].slice(-40)
  return {...snapshot,match,history,deadline:patch.deadline}
}
