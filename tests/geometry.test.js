import test from 'node:test'
import assert from 'node:assert/strict'
import {generateBoard,tokenCell} from '../packages/board-generator/index.js'

for (let count=2;count<=8;count++) {
  test('geometria determinística, circular e equidistante: '+count+' jogadores', () => {
    const board = generateBoard(count)
    const length = (count === 2 ? 4 : count)*12
    assert.deepEqual(board,generateBoard(count))
    assert.equal(board.track.length,length)
    assert.equal(board.safeCells.length,length/3)
    assert.equal(board.players.length,count)
    const coordinates = new Set()
    for (const cell of [...board.track,...board.players.flatMap((player) => [...player.lane,...player.baseSlots])]) {
      const key = cell.x.toFixed(6)+':'+cell.y.toFixed(6)
      assert.ok(!coordinates.has(key),key)
      coordinates.add(key)
      assert.ok(cell.x > 0 && cell.x < 1000 && cell.y > 0 && cell.y < 1000)
    }
    for (let i=0;i<length;i++) {
      const cell = board.track[i]
      assert.equal(cell.isSafe,i%3===0)
      assert.equal(cell.next,board.track[(i+1)%length].id)
      assert.equal(board.adjacency[cell.id][0],cell.next)
    }
    for (const [i, player] of board.players.entries()) {
      const next = board.players[(i+1)%count]
      assert.equal((next.start-player.start+length)%length,length/count)
      assert.equal(tokenCell(board,i,0,0).isSafe,true)
      assert.equal(tokenCell(board,i,length-1,0).index,player.entry)
      assert.equal(tokenCell(board,i,length,0).id,player.lane[0].id)
      assert.equal(board.adjacency['t'+player.entry][1],player.lane[0].id)
      assert.equal(player.lane.length,6)
      assert.equal(player.baseSlots.length,4)
      assert.deepEqual(board.adjacency[player.lane[5].id],[])
      for (let j=0;j<5;j++) assert.deepEqual(board.adjacency[player.lane[j].id],[player.lane[j+1].id])
    }
  })
}

test('variantes só aceitam intervalos com saídas protegidas e fechamento exato', () => {
  for (const safeInterval of [2,3,4,6]) assert.equal(generateBoard(5,{safeInterval}).safeCells.length,60/safeInterval)
  assert.throws(() => generateBoard(5,{safeInterval:5}))
  assert.throws(() => generateBoard(21))
})

function overlap(a,b) {
  const axes = [a,b].map(({rotation}) => {
    const angle = rotation*Math.PI/180
    const x = Math.cos(angle), y = Math.sin(angle)
    return [[x,y],[-y,x]]
  })
  const delta = [b.x-a.x,b.y-a.y]
  const dot = ([x,y],[u,v]) => x*u+y*v
  return axes.flat().every((direction) => {
    const span = (square,i) => (Math.abs(dot(direction,axes[i][0]))+Math.abs(dot(direction,axes[i][1])))*square.size/2
    return Math.abs(dot(direction,delta)) < span(a,0)+span(b,1)-0.005
  })
}

test('casas desenhadas sem interseção de áreas clicáveis',() => {
  for (let n=2;n<=20;n++) {
    const board=generateBoard(n)
    const track=board.track.map((cell) => ({...cell,size:board.cellSize}))
    const lanes=board.players.flatMap((player) => player.lane.slice(0,5))
      .map((cell) => ({...cell,size:board.cellSize*(board.square ? 1 : .86)}))
    const cells=[...track,...lanes]
    for (let i=0;i<cells.length;i++) for (let j=0;j<i;j++) {
      assert.ok(!overlap(cells[i],cells[j]),n+' jogadores: '+cells[i].id+' '+cells[j].id)
    }
  }
})

test('Arena tem 20 setores, saídas protegidas e bases sem interseção', () => {
  for (let n=9;n<=20;n++) {
    const board = generateBoard(n)
    assert.equal(board.trackLength, n*6)
    assert.equal(board.safeCells.length,n*2)
    const bases = board.players.map(({base:[x,y],trackRotation:rotation,baseSize:size}) => ({x,y,rotation,size}))
    for (const [i,seat] of board.players.entries()) {
      assert.equal(seat.start,i*6)
      assert.equal(board.track[seat.start].isSafe,true)
      assert.equal(board.track[seat.entry].next,'t'+seat.start)
      for (const prior of bases.slice(0,i)) assert.ok(!overlap(bases[i],prior),n+' bases')
    }
  }
})
