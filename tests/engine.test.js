import test from 'node:test'
import assert from 'node:assert/strict'
import {generateBoard} from '../packages/board-generator/index.js'
import {applyAction,createMatch,moves,rulesFor,secureDie} from '../packages/game-engine/index.js'
import {botAction} from '../packages/bots/index.js'
import {standings} from '../packages/game-engine/standings.js'

const players = (n) => Array.from({length:n},(_,i) => ({id:'fake-'+i,name:'Teste '+i,color:i}))
const setup = (n=2, custom={}, mode='custom') => {
  const rules = rulesFor(mode,custom)
  return [generateBoard(n,rules),createMatch(players(n),rules)]
}
const roll = (s,b,d) => applyAction(s,b,s.active,{type:'roll'},() => d)
const move = (s,b,t) => applyAction(s,b,s.active,{type:'move',token:t})

test('sair apenas com seis e descartar o terceiro seis sem revertê-los', () => {
  const [b,s] = setup()
  assert.equal(roll(s,b,4).active,1)
  let game = roll(s,b,6)
  assert.equal(moves(game,b).length,4)
  game = move(game,b,0)
  assert.equal(game.players[0].tokens[0],0)
  game = move(roll(game,b,6),b,1)
  game = roll(game,b,6)
  assert.equal(game.active,1)
  assert.equal(game.event.forfeited,true)
  assert.deepEqual(game.players[0].tokens,[0,0,-1,-1])
  assert.throws(() => applyAction(game,b,0,{type:'roll'}),/Fora do turno/)
  assert.throws(() => move(game,b,0),/Ação inválida/)
})

test('captura em casa comum e coexistência em casa segura', () => {
  const [b,s] = setup()
  s.players[0].tokens[0] = 23
  s.players[1].tokens[0] = 0
  s.players[1].tokens[1] = 1
  const safe = move(roll(s,b,1),b,0)
  assert.equal(safe.players[1].tokens[0],0)
  assert.equal(safe.event.safe,true)
  assert.equal(safe.event.captured.length,0)
  const capture = move(roll(s,b,2),b,0)
  assert.equal(capture.players[1].tokens[1],-1)
  assert.equal(capture.players[0].captures,1)
})

test('bloqueio adversário impede passagem e pouso; estrelas não bloqueiam', () => {
  const [b,s] = setup(2,{blocks:true})
  s.players[0].tokens[0]=23
  s.players[1].tokens=[1,1,-1,-1]
  assert.equal(roll(s,b,3).active,1)
  assert.equal(roll(s,b,2).active,1)
  s.players[1].tokens=[0,0,-1,-1]
  assert.equal(roll(s,b,2).phase,'WAITING_FOR_MOVE')
})

test('corredor exclusivo, chegada exata, vitória e classificação', () => {
  const [b,s] = setup(2,{tokens:1,ranking:true})
  s.players[0].tokens[0]=b.trackLength-1
  assert.equal(moves(roll(s,b,1),b)[0].cell.owner,0)
  let game = move(roll(s,b,6),b,0)
  assert.deepEqual(game.winners,[0])
  assert.equal(game.active,1)
  assert.equal(game.phase,'WAITING_FOR_ROLL')
  game.players[1].tokens[0]=b.finish-1
  assert.equal(roll(game,b,3).event.movable,false)
  game=move(roll(game,b,1),b,0)
  assert.equal(game.phase,'FINISHED')
  assert.deepEqual(game.ranking,[0,1])
})

test('aliados não são capturados e a vitória depende de todos da equipe', () => {
  const [b,s] = setup(4,{teams:2,tokens:1})
  s.players[0].tokens[0]=24
  s.players[2].tokens[0]=1
  assert.deepEqual(moves(roll(s,b,1),b)[0].captured,[])
  s.players[0].tokens[0]=b.finish-1
  let game=move(roll(s,b,1),b,0)
  assert.deepEqual(game.winners,[])
  game.active=2
  game.players[2].tokens[0]=b.finish-1
  game=move(roll(game,b,1),b,0)
  assert.deepEqual(game.winners,[0,2])
})

test('captura e chegada podem conceder uma ação adicional', () => {
  const [b,s] = setup(2,{captureBonus:true,finishBonus:true})
  s.players[0].tokens[0]=24
  s.players[1].tokens[0]=1
  assert.equal(move(roll(s,b,1),b,0).active,0)
  s.players[0].tokens[0]=b.finish-1
  assert.equal(move(roll(s,b,1),b,0).active,0)
})

test('dado real gera inteiros no intervalo e amostra todas as faces', () => {
  const counts = Array(6).fill(0)
  for (let i=0;i<12000;i++) {
    const result=secureDie()
    assert.ok(Number.isInteger(result) && result>=1 && result<=6)
    counts[result-1]++
  }
  for (const count of counts) assert.ok(count > 1700 && count < 2300,counts)
})

test('propriedades em partidas completas para cada lotação e dificuldade', () => {
  let seed=49861
  const random=() => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
  for (let count=2;count<=8;count++) {
    for (const difficulty of ['easy','normal','hard']) {
      const [b,initial] = setup(count,{},'classic')
      let state=initial
      let actions=0
      while (state.phase !== 'FINISHED' && actions++ < 10000) {
        const before=state
        const action=botAction(before,b,difficulty,random)
        state=applyAction(before,b,before.active,action,() => 1+Math.floor(random()*6))
        assert.equal(state.version,before.version+1)
        assert.equal(state.players.length,count)
        for (const player of state.players) {
          assert.equal(player.tokens.length,4)
          assert.ok(player.tokens.every((pos) => Number.isInteger(pos) && pos>=-1 && pos<=b.finish))
        }
        if (state.event.safe) assert.equal(state.event.captured.length,0)
      }
      assert.equal(state.phase,'FINISHED')
      assert.equal(state.winners.length,1)
      assert.ok(state.players[state.winners[0]].tokens.every((p) => p===b.finish))
    }
  }
})

test('Arena permite 20 participantes e chega ao fim com uma peça sem capturas',() => {
  const [board,initial] = setup(20,{},'arena')
  assert.ok(initial.players.every((player) => player.tokens.length===1 && player.tokens[0]===0))
  assert.equal(initial.rules.captures,false)
  assert.throws(() => createMatch(players(20),rulesFor('classic')), /modo Arena/)
  let state=initial
  const die=() => 5
  for (let i=0;i<2000 && state.phase !== 'FINISHED';i++) {
    state=applyAction(state,board,state.active,botAction(state,board),die)
  }
  assert.equal(state.phase,'FINISHED')
  assert.equal(state.players[state.winners[0]].tokens[0],board.finish)
})

test('classificação usa chegada e progresso, preserva empates e separa os destaques',() => {
  const [board,state]=setup(6)
  state.ranking=[1]
  const positions=[30,board.finish,20,0,-1,-1]
  state.players.forEach((player,i) => { player.tokens=[positions[i]] })
  assert.deepEqual(standings(state,board.finish),[
    {player:1,rank:1,highlight:'podium'}, {player:0,rank:2,highlight:'podium'},
    {player:2,rank:3,highlight:'podium'}, {player:3,rank:4,highlight:null},
    {player:4,rank:5,highlight:'rear'}, {player:5,rank:5,highlight:'rear'},
  ])
})
