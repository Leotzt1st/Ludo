import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {performance} from 'node:perf_hooks'
import {generateBoard} from '../packages/board-generator/index.js'
import {applyAction,createMatch,rulesFor} from '../packages/game-engine/index.js'
import {botAction} from '../packages/bots/index.js'

function simulate({count,games,safeInterval}) {
  let seed=92751+count
  const random=() => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
  const dieSource=() => 1+Math.floor(random()*6)
  const seats=Array.from({length:count},(_,i) => ({id:'sim-'+i,name:'Bot '+(i+1),color:i}))
  const rules=safeInterval===3 ? rulesFor('classic') : rulesFor('custom',{safeInterval})
  const board=generateBoard(count,rules)
  const wins=Array(count).fill(0)
  const startWins=Array(count).fill(0)
  const starts=Array(count).fill(0)
  let turns=0, actions=0, captures=0, safeMoves=0, noMoves=0, unfinished=0, longest=0, protectedPieces=0, trackPieces=0
  const began=performance.now()
  for (let game=0;game<games;game++) {
    const first=Math.floor(random()*count)
    starts[first]++
    let state=createMatch(seats,rules,first)
    let steps=0
    while (state.phase!=='FINISHED' && steps<100_000) {
      const action=botAction(state,board,'normal',random)
      state=applyAction(state,board,state.active,action,dieSource)
      steps++
      if (state.event.safe) safeMoves++
      if (steps%24===0) for (const player of state.players) for (const pos of player.tokens) {
        if (pos<0 || pos>=board.trackLength) continue
        trackPieces++
        if (pos%safeInterval===0) protectedPieces++
      }
      captures+=state.event.captured?.length || 0
      if (state.event.kind==='roll' && !state.event.movable) noMoves++
    }
    actions+=steps
    turns+=state.turns
    longest=Math.max(longest,state.turns)
    if (state.phase==='FINISHED') {
      const winner=state.winners[0]
      wins[winner]++
      startWins[(winner-first+count)%count]++
    } else unfinished++
  }
  return {players:count,games,track:board.trackLength,safe:board.safeCells.length,
    safeInterval, starts,winsBySeat:wins,winsByOpeningOrder:startWins,avgTurns:+(turns/games).toFixed(2),
    longestTurns:longest,avgCaptures:+(captures/games).toFixed(2),avgSafeLandings:+(safeMoves/games).toFixed(2),
    safeOccupancyPercent:trackPieces ? +(100*protectedPieces/trackPieces).toFixed(2) : 0,
    avgRollsWithoutMove:+(noMoves/games).toFixed(2),actions,unfinished,milliseconds:Math.round(performance.now()-began)}
}
if (isMainThread) {
  const games=Number(process.argv[2] || 1000)
  if (!Number.isInteger(games) || games < 1) throw new Error('Informe uma quantidade positiva de partidas.')
  const safeInterval=Number(process.argv[3] || 3)
  if (![2,3,4,6].includes(safeInterval)) throw new Error('Intervalo válido: 2, 3, 4 ou 6.')
  const start=performance.now()
  const rows=await Promise.all(Array.from({length:7},(_,i) => new Promise((resolve,reject) => {
    const worker = new Worker(new URL(import.meta.url),{workerData:{count:i+2,games,safeInterval}})
    worker.once('message',resolve)
    worker.once('error',reject)
  })))
  process.stdout.write(JSON.stringify({
    runtime:process.version,platform:process.platform,architecture:process.arch,elapsedMilliseconds:Math.round(performance.now()-start),rows,
  },null,2)+'\n')
  if (rows.some((row) => row.unfinished)) process.exitCode=1
} else parentPort.postMessage(simulate(workerData))
