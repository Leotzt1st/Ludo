import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import {io} from 'socket.io-client'
import {generateBoard} from '../packages/board-generator/index.js'
import {botAction} from '../packages/bots/index.js'
import {mergeMatchDelta} from '../packages/protocol/updates.js'
import {createArenaServer} from '../apps/server/index.js'

async function fixture(t, dataDir=':memory:', options={}) {
  const app=await createArenaServer({dataDir,...options})
  app.server.listen(0,'127.0.0.1')
  await once(app.server,'listening')
  const url='http://127.0.0.1:'+app.server.address().port
  const clients=[]
  let closed=false
  const close=async () => {
    if (closed) return
    closed=true
    for (const client of clients) client.close()
    await app.close()
  }
  t.after(close)
  return {url,close, connect: async (token) => {
    const socket=io(url,{forceNew:true,transports:['websocket'],autoConnect:false,auth:{token}})
    clients.push(socket)
    let room
    const snapshotListeners = new Set()
    socket.on('room:update',(snapshot) => { room=snapshot;for (const listener of snapshotListeners) listener(room) })
    socket.on('match:event',(event) => {
      room=mergeMatchDelta(room,event)
      for (const listener of snapshotListeners) listener(room)
    })
    const ready=once(socket,'session')
    socket.connect()
    const [session]=await ready
    return {
      socket, session, room:() => room, snapshotListeners,
      request:(event,data={}) => socket.timeout(3000).emitWithAck(event,data),
      async run(event,data={}) {
        const result=await this.request(event,data)
        assert.equal(result.ok,true,result.error)
        return result.data
      },
    }
  }}
}
const settings=(capacity=8) => ({capacity,mode:'classic',name:'Sala de teste',private:false})
const ready=async (client) => {
  for (const seat of client.room().seats.filter(({yours}) => yours)) await client.run('player:ready',{playerId:seat.id,ready:true})
}
const state = async (client, predicate) => {
  const current=client.room()
  if (current && predicate(current)) return current
  return new Promise((resolve,reject) => {
    const finish=(room) => {
      if (!predicate(room)) return
      clearTimeout(timeout)
      client.snapshotListeners.delete(finish)
      resolve(room)
    }
    const timeout=setTimeout(() => {
      client.snapshotListeners.delete(finish)
      reject(new Error('Snapshot esperado não recebido.'))
    },3000)
    client.snapshotListeners.add(finish)
  })
}

test('oito sockets simultâneos, salas públicas, concorrência, reconexão e isolamento',async (t) => {
  const app=await fixture(t)
  const clients=await Promise.all(Array.from({length:8},() => app.connect()))
  const initial=await clients[0].run('room:create',{player:'Teste 0',settings:settings()})
  assert.equal((await clients[1].run('rooms:list'))[0].code,initial.code)
  for (const [i,client] of clients.slice(1).entries()) await client.run('room:join',{code:initial.code,name:'Teste '+(i+1)})
  for (const client of clients) await state(client,(room) => room.seats.length===8)
  for (const client of clients) await ready(client)
  await clients[0].run('match:start')
  const snapshots=await Promise.all(clients.map((client) => state(client,(room) => !!room.match)))
  assert.ok(snapshots.every(({match}) => match.players.length===8 && match.version===0))
  assert.ok(snapshots.every((room) => room.seats.filter((s) => s.yours).length===1))
  assert.ok(snapshots.every((room) => !('account' in room.match.players[0]) && !('sid' in room.seats[0])))
  const active=snapshots[0].match.active
  const owner=clients[active]
  const stranger=clients[(active+1)%8]
  const action={id:randomUUID(),matchId:snapshots[0].matchId,version:0,
    playerId:snapshots[0].match.players[active].id,action:{type:'roll'}}
  assert.equal((await stranger.request('match:action',action)).ok,false)
  const malformed={...action,action:{type:'roll',die:6}}
  assert.equal((await owner.request('match:action',malformed)).ok,false)
  const results=await Promise.all([owner.request('match:action',action),owner.request('match:action',action),
    owner.request('match:action',{...action,id:randomUUID()})])
  assert.equal(results.filter(({ok}) => ok).length,2)
  assert.equal(results.filter(({data}) => data?.duplicate).length,1)
  const after=await state(clients[0],(room) => room.match.version===1)
  assert.ok(after.match.event.die>=1 && after.match.event.die<=6)
  const token=owner.session.token
  owner.socket.disconnect()
  const resumed=await app.connect(token)
  const restored=await state(resumed,(room) => room.match?.version===1)
  assert.equal(restored.seats[active].yours,true)
  const outsider=await app.connect()
  assert.equal((await outsider.request('match:action',action)).ok,false)
  assert.equal((await stranger.request('room:update-settings',settings())).ok,false)
})

test('sala privada com senha, sessão híbrida e espectador sem controle',async (t) => {
  const app=await fixture(t)
  const a=await app.connect()
  const b=await app.connect()
  const watcher=await app.connect()
  const initial=await a.run('room:create',{player:'Teste A',settings:{...settings(4),private:true,password:'senha-ficticia'}})
  assert.deepEqual(await b.run('rooms:list'),[])
  assert.equal((await b.request('room:join',{code:initial.code,name:'Teste B',password:'errada'})).ok,false)
  await b.run('room:join',{code:initial.code,name:'Teste B',password:'senha-ficticia'})
  await watcher.run('room:join',{code:initial.code,name:'Observador',password:'senha-ficticia',spectator:true})
  await a.run('participant:add',{name:'Segundo local'})
  await a.run('participant:add',{name:'Bot de teste',bot:'easy'})
  await state(a,(room) => room.seats.length===4)
  await ready(a)
  await ready(b)
  await a.run('match:start')
  const observed=await state(watcher,(room) => !!room.match)
  assert.equal(observed.seats.filter((s) => s.yours).length,0)
  const id=observed.seats[observed.match.active].id
  assert.equal((await watcher.request('match:action',{id:randomUUID(),matchId:observed.matchId,version:0,playerId:id,action:{type:'roll'}})).ok,false)
  a.socket.disconnect()
  const resumed=await app.connect(a.session.token)
  const restored=await state(resumed,(room) => !!room.match)
  assert.equal(restored.seats.filter((s) => s.yours).length,2)
})

test('persistência de contas, limite de chat e moderação, ranking público desligado',async (t) => {
  const data=await mkdtemp(join(tmpdir(),'arena-test-'))
  t.after(() => rm(data,{recursive:true,force:true}))
  const first=await fixture(t,data)
  const a=await first.connect()
  const account=await a.run('account:register',{name:'Perfil Fictício',handle:'perfil_ficticio',password:'senha-local-ficticia'})
  assert.equal(account.handle,'perfil_ficticio')
  await a.run('account:customize',{avatar:'🐸'})
  const room=await a.run('room:create',{player:'Perfil',settings:{...settings(3),private:true}})
  const b=await first.connect()
  await b.run('room:join',{code:room.code,name:'Fictício'})
  for (let i=0;i<8;i++) await b.run('chat:send',{text:'Mensagem '+i})
  assert.equal((await b.request('chat:send',{text:'Limite'})).ok,false)
  const message=(await state(a,(snapshot) => snapshot.messages.length===8)).messages[0]
  await a.run('chat:report',{id:message.id})
  assert.equal(a.room().messages.some(({id}) => id===message.id),false)
  assert.equal((await b.request('ranking:list')).ok,false)
  await first.close()
  const second=await fixture(t,data)
  const c=await second.connect()
  assert.equal((await c.request('account:login',{handle:'perfil_ficticio',password:'senha-invalida'})).ok,false)
  const restored=await c.run('account:login',{handle:'perfil_ficticio',password:'senha-local-ficticia'})
  assert.equal(restored.avatar,'🐸')
  assert.equal((await c.run('account:profile')).stats.games,0)
  const aRestored=await second.connect(a.session.token)
  assert.equal((await state(aRestored,(snapshot) => snapshot.code===room.code)).seats[0].yours,true)
})

for (let n=2;n<=8;n++) {
  test('partida rápida completa por WebSocket: '+n+' jogadores',{timeout:50_000,concurrency:true},async (t) => {
    const app=await fixture(t)
    const clients=await Promise.all(Array.from({length:n},() => app.connect()))
    const roster={...settings(n),mode:'quick',custom:{opening:true}}
    if (n===2) for (const [i, client] of clients.entries()) {
      await client.run('account:register',{name:'Perfil Sintético '+i,handle:'perfil_sintetico_'+i,password:'senha-de-teste-'+i})
    }
    const initial=await clients[0].run('room:create',{player:'Cliente 1',settings:roster})
    for (let i=1;i<n;i++) await clients[i].run('room:join',{code:initial.code,name:'Cliente '+(i+1)})
    for (const client of clients) {
      await state(client,(snapshot) => snapshot.seats.length===n)
      await ready(client)
    }
    await clients[0].run('match:start')
    let current=await state(clients[0],(snapshot) => !!snapshot.match)
    const board=generateBoard(n,current.match.rules)
    const counters=Array.from({length:n},() => ({start:Date.now(),hits:0}))
    while (current.match.phase!=='FINISHED') {
      const {active,version,players}=current.match
      assert.ok(version<4000)
      const rate=counters[active]
      if (++rate.hits>=85) {
        const wait=rate.start+10_050-Date.now()
        if (wait>0) await new Promise((resolve) => setTimeout(resolve,wait))
        rate.start=Date.now()
        rate.hits=0
      }
      const response=await clients[active].request('match:action',{id:randomUUID(),matchId:current.matchId,version,playerId:players[active].id,
        action:botAction(current.match,board,'normal')})
      // A real server timeout can take the action while an automated client is pacing requests.
      if (!response.ok) assert.match(response.error,/Estado desatualizado|tempo do turno/)
      current=await state(clients[0],(snapshot) => snapshot.match.version>version)
    }
    const winner=current.match.winners[0]
    assert.ok(current.match.players[winner].tokens.every((step) => step===board.finish))
    const ending=await Promise.all(clients.map((client) => state(client,(snapshot) => snapshot.match?.phase==='FINISHED')))
    assert.ok(ending.every((snapshot) => snapshot.match.version===current.match.version))
    if (n===2) for (const [i, client] of clients.entries()) {
      const profile=await client.run('account:profile')
      assert.equal(profile.stats.games,1)
      assert.equal(profile.stats.wins,Number(i===winner))
      assert.equal(profile.history[0].mode,'quick')
      assert.equal(profile.byMode[0].games,1)
    }
  })
}

test('origem diferente é rejeitada pelo transporte e competição exige contas distintas',async (t) => {
  const application=await fixture(t)
  const response=await fetch(application.url+'/socket.io/?EIO=4&transport=polling',{headers:{Origin:'https://example.org'}})
  assert.equal(response.status,403)
  const same=await fetch(application.url+'/socket.io/?EIO=4&transport=polling',{headers:{Origin:application.url}})
  assert.equal(same.status,200)
  const a=await application.connect()
  await a.run('room:create',{player:'Convidado teste',settings:{...settings(2),mode:'competitive'}})
  await a.run('participant:add',{name:'Convidado local'})
  await ready(a)
  assert.match((await a.request('match:start')).error,/exige uma conta/)
})

test('abandono individual híbrido preserva a outra vaga; a última saída cancela',async (t) => {
  const app=await fixture(t)
  const a=await app.connect()
  const other=await app.connect()
  const room=await a.run('room:create',{player:'Primeira vaga',settings:{...settings(2),private:true}})
  await a.run('participant:add',{name:'Segunda vaga'})
  await other.run('room:join',{code:room.code,name:'Espectador',spectator:true})
  await ready(a)
  await a.run('match:start')
  const start=await state(other,(snapshot) => !!snapshot.match)
  const [first,second]=start.seats
  assert.equal((await other.request('participant:abandon',{playerId:first.id})).ok,false)
  await a.run('participant:abandon',{playerId:first.id})
  const hybrid=await state(other,(snapshot) => snapshot.seats[0].abandoned)
  assert.equal(hybrid.seats[1].abandoned,undefined)
  await a.run('participant:abandon',{playerId:second.id})
  const end=await state(other,(snapshot) => snapshot.match.phase==='CANCELLED')
  assert.equal(end.deadline,null)
  assert.deepEqual(end.match.winners,[])
})

test('bot temporário resolve uma etapa após queda sem perder a identidade',async (t) => {
  const app=await fixture(t)
  const a=await app.connect()
  const b=await app.connect()
  const room=await a.run('room:create',{player:'Teste A',settings:{...settings(2),botOnDisconnect:true}})
  await b.run('room:join',{code:room.code,name:'Teste B'})
  await ready(a)
  await ready(b)
  await a.run('match:start')
  const started=await state(a,(snapshot) => !!snapshot.match)
  const clients=[a,b]
  const client=clients[started.match.active]
  const observer=clients[1-started.match.active]
  client.socket.disconnect()
  const after=await state(observer,(snapshot) => snapshot.match?.version>=1)
  assert.equal(after.match.event.player,started.match.active)
  const resumed=await app.connect(client.session.token)
  const restored=await state(resumed,(snapshot) => snapshot.match?.version>=1)
  assert.equal(restored.seats[started.match.active].yours,true)
  assert.equal(restored.match.players[started.match.active].id,started.match.players[started.match.active].id)
})

test('lobby Arena inicia e sincroniza vinte vagas híbridas com identidades distintas',async (t) => {
  const app=await fixture(t)
  const host=await app.connect()
  const guest=await app.connect()
  const large={...settings(20),mode:'arena'}
  assert.equal((await host.request('room:create',{player:'Teste',settings:{...large,mode:'classic'}})).ok,false)
  const initial=await host.run('room:create',{player:'Teste A',settings:large})
  await guest.run('room:join',{code:initial.code,name:'Teste B'})
  for (let i=2;i<20;i++) await host.run('participant:add',{name:'Vaga '+i})
  await state(guest,(room) => room.seats.length===20)
  await ready(host)
  await ready(guest)
  await host.run('match:start')
  const match=await state(guest,(room) => !!room.match)
  assert.equal(new Set(match.seats.map(({color}) => color)).size,20)
  assert.equal(match.seats.filter(({yours}) => yours).length,1)
  assert.ok(match.match.players.every(({tokens}) => tokens.length===1 && tokens[0]===0))
})
