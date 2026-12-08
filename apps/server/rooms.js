import {createHash, randomBytes, randomInt, randomUUID} from 'node:crypto'
import {Server} from 'socket.io'
import {generateBoard, identities} from '../../packages/board-generator/index.js'
import {applyAction, createMatch, rulesFor} from '../../packages/game-engine/index.js'
import {botAction} from '../../packages/bots/index.js'
import {matchDelta} from '../../packages/protocol/updates.js'
import {inputs} from '../../packages/protocol/index.js'
import {hashPassword, openStorage, verifyPassword} from './storage.js'

const codeAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const sessionLifetime = 30 * 86400_000
const terminal = (match) => match?.phase === 'FINISHED' || match?.phase === 'CANCELLED'
const digest = (token) => createHash('sha256').update(token).digest('hex')

export function attachRooms(server, options = {}) {
  const db = openStorage(options.dataDir ?? './data')
  const allowOrigin = (request) => {
    const origin = request.headers.origin
    if (!origin) return true
    if (options.origin) return origin === options.origin
    try { return new URL(origin).host === request.headers.host } catch { return false }
  }
  const io = new Server(server, {maxHttpBufferSize:8192, serveClient:false,
    allowRequest:(req, callback) => callback(null, allowOrigin(req)),
  })
  const rooms = new Map()
  const timers = new Map()
  const clients = new Map()
  const limits = new Map()
  let closing = false
  const say = (condition, message) => { if (!condition) throw new Error(message) }
  function rate(key, maximum, window) {
    const now = Date.now()
    let item = limits.get(key)
    if (!item || now >= item.until) {
      item = {hits:0, until:now + window}
      limits.set(key,item)
    }
    say(++item.hits <= maximum, 'Muitas tentativas. Aguarde e tente novamente.')
  }
  function save(room) {
    const {board, messages, reports, ...snapshot} = room
    db.prepare('INSERT OR REPLACE INTO rooms(code,snapshot,updated) VALUES (?,?,?)')
      .run(room.code, JSON.stringify(snapshot), Date.now())
  }
  function commit(room) {
    db.exec('BEGIN')
    try {
      save(room)
      if (room.match?.phase === 'FINISHED') {
        const insert = db.prepare('INSERT OR IGNORE INTO results VALUES (?,?,?,?,?,?,?,?,?)')
        const profiles = new Map()
        room.match.players.forEach((player, i) => {
          if (!player.account) return
          const result = profiles.get(player.account) || {won:0, captures:0, finished:0}
          result.won ||= Number(room.match.winners.includes(i))
          result.captures += player.captures
          result.finished += player.tokens.filter((step) => step === room.board.finish).length
          profiles.set(player.account, result)
        })
        const eligible = room.settings.mode === 'competitive' && room.seats.every((seat) => seat.account && !seat.bot)
          && profiles.size === room.seats.length
        for (const [account, result] of profiles) insert.run(room.matchId, account, room.settings.mode,
          result.won, result.captures, result.finished, Math.round((Date.now() - room.started)/1000), Date.now(), Number(eligible))
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  function snapshot(room, sid) {
    const seats = room.seats.map(({sid:owner, account:_account, ...seat}) => ({
      ...seat, online: !!seat.bot || !!clients.get(owner)?.size, yours: owner === sid,
    }))
    const {password, ...settings} = room.settings
    const match = room.match && {...room.match, players:room.match.players.map(({account:_account, ...player}) => player)}
    return {code:room.code, host:room.host === sid, seats, settings, locked:room.locked, match,
      matchId:room.matchId, deadline:room.deadline, messages:room.messages, history:room.history,
      protected:!!password, hostPlayerId:room.seats.find((seat) => seat.sid === room.host)?.id,
    }
  }
  function withAvatar(room, owns, avatar) {
    const ids = new Set(room.seats.filter(owns).map(({id}) => id))
    const update = (seat) => ids.has(seat.id) ? {...seat,avatar} : seat
    return {...room,seats:room.seats.map(update),
      match:room.match && {...room.match,players:room.match.players.map(update)}}
  }
  const broadcast = (room) => {
    for (const id of io.sockets.adapter.rooms.get(room.code) || []) {
      const socket = io.sockets.sockets.get(id)
      if (socket) socket.emit('room:update', snapshot(room, socket.data.sid))
    }
  }
  function arm(room) {
    clearTimeout(timers.get(room.code))
    timers.delete(room.code)
    if (closing || !room.match || terminal(room.match)) return
    const seat = room.seats[room.match.active]
    const bot = seat.bot || seat.abandoned || (room.settings.botOnDisconnect && !clients.get(seat.sid)?.size)
    const delay = bot ? 550 : Math.max(0, room.deadline - Date.now())
    timers.set(room.code, setTimeout(() => {
      const action = botAction(room.match, room.board, seat.bot || 'normal')
      try { play(room, action, room.match.active) }
      catch { console.error('Falha ao persistir ação automática na sala.'); armRetry(room) }
    }, delay))
  }
  function armRetry(room) {
    timers.set(room.code, setTimeout(() => arm(room), 3000))
  }
  function play(room, action, index, id) {
    const match = applyAction(room.match, room.board, index, action)
    const deadline = match.phase === 'FINISHED' ? null : Date.now() + room.match.rules.seconds * 1000
    const history = [...room.history, {...match.event, version:match.version}].slice(-40)
    const receipts = id ? [...room.receipts, id].slice(-256) : room.receipts
    const patch = {matchId:room.matchId, deadline, ...matchDelta(room.match,match)}
    const updated = {...room, match, deadline, history, receipts}
    commit(updated)
    Object.assign(room, updated)
    arm(room)
    io.to(room.code).emit('match:event',patch)
    return {version:match.version}
  }
  for (const record of db.prepare('SELECT snapshot FROM rooms WHERE updated > ?').all(Date.now() - sessionLifetime)) {
    const room = JSON.parse(record.snapshot)
    room.messages = []
    room.reports = new Map()
    room.board = room.match && generateBoard(room.seats.length, room.match.rules)
    rooms.set(room.code, room)
    arm(room)
  }
  const cleanup = setInterval(() => {
    const now = Date.now()
    for (const [key, value] of limits) if (value.until <= now) limits.delete(key)
    for (const [code, room] of rooms) {
      if (!room.seats.some((seat) => clients.get(seat.sid)?.size)
        && (!room.match || terminal(room.match))
        && now - (room.deadline || room.started || room.created) > sessionLifetime) rooms.delete(code)
    }
    db.prepare('DELETE FROM rooms WHERE updated < ?').run(now - sessionLifetime)
    db.prepare('DELETE FROM sessions WHERE updated < ?').run(now - sessionLifetime)
  }, 60_000)
  cleanup.unref()
  const dummyPassword = hashPassword(randomBytes(32).toString('hex'))

  io.on('connection', (socket) => {
    const addr = socket.handshake.address
    const suppliedToken = socket.handshake.auth?.token
    let token = typeof suppliedToken === 'string' && /^[a-f0-9]{64}$/.test(suppliedToken) ? suppliedToken : null
    let session = token && db.prepare('SELECT * FROM sessions WHERE digest=? AND updated>?').get(digest(token), Date.now() - sessionLifetime)
    try {
      rate('connect:' + addr, 90, 60_000)
      if (!session) {
        token = randomBytes(32).toString('hex')
        session = {id:randomUUID(), account:null, digest:digest(token)}
        db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').run(session.digest, session.id, null, Date.now())
      } else db.prepare('UPDATE sessions SET updated=? WHERE id=?').run(Date.now(),session.id)
    } catch {
      socket.disconnect()
      return
    }
    const sid = session.id
    socket.data.sid = sid
    if (!clients.has(sid)) clients.set(sid,new Set())
    clients.get(sid).add(socket.id)
    let current
    const account = () => db.prepare('SELECT account FROM sessions WHERE id=?').get(sid)?.account
    const activeProfile = () => db.prepare('SELECT id,handle,name,avatar FROM accounts WHERE id=?').get(account() ?? '')
    const join = (room) => {
      if (current) socket.leave(current.code)
      current = room
      socket.join(room.code)
    }
    const roomOnly = () => {
      say(current, 'Entre em uma sala.')
      return current
    }
    const lobby = () => {
      const room = roomOnly()
      say(!room.match, 'A partida já começou.')
      return room
    }
    const host = () => {
      const room = lobby()
      say(room.host === sid, 'Somente o anfitrião pode fazer isso.')
      return room
    }
    const seatById = (room, id) => {
      const seat = room.seats.find((item) => item.id === id)
      say(seat, 'Participante inválido.')
      return seat
    }
    function newSeat(room, name, bot) {
      say(room.seats.length < room.settings.capacity, 'Sala cheia.')
      const color = identities.findIndex((_,i) => !room.seats.some((seat) => seat.color === i))
      return {id:randomUUID(), sid:bot ? null : sid, account:bot ? null : account(), name, color, bot,
        ready:!!bot, avatar:bot ? '🤖' : activeProfile()?.avatar ?? '🎲',
      }
    }
    function settings(raw, previous) {
      return {...raw, password:raw.password === undefined ? previous?.password : raw.password ? hashPassword(raw.password) : null}
    }
    function switchHost(room) {
      if (!room.seats.some((seat) => seat.sid === room.host)) room.host = room.seats.find((seat) => seat.sid)?.sid ?? null
    }
    const resumed = [...rooms.values()].reverse().find((room) => room.seats.some((seat) => seat.sid === sid && !seat.abandoned)
      && !terminal(room.match))
    if (resumed) join(resumed)
    socket.emit('session', {token, account:activeProfile() || null})
    if (resumed) {
      arm(resumed)
      broadcast(resumed)
    }

    function abandon(room, seats) {
      const updated = {...room, seats:room.seats.map((seat) => seats.includes(seat) ? {...seat,abandoned:true} : seat)}
      if (!updated.seats.some((seat) => !seat.abandoned && !seat.bot)) {
        updated.match = {...room.match, version:room.match.version+1, phase:'CANCELLED',die:null}
        updated.deadline = null
      }
      save(updated)
      Object.assign(room,updated)
      arm(room)
    }
    const handlers = {
      'rooms:list': () => [...rooms.values()].filter((room) => !room.settings.private && !room.locked && !room.match && room.host)
        .slice(0,100).map((room) => ({code:room.code, name:room.settings.name, mode:room.settings.mode,
          capacity:room.settings.capacity, players:room.seats.length, protected:!!room.settings.password})),
      'room:create': ({settings:raw, player}) => {
        say(!current,'Saia da sala atual primeiro.')
        rate('create:' + addr,12,60_000)
        say(rooms.size < 500, 'Limite de salas atingido.')
        let code
        do code = Array.from({length:8}, () => codeAlphabet[randomInt(codeAlphabet.length)]).join('')
        while (rooms.has(code))
        const room = {code, settings:settings(raw), host:sid, seats:[], messages:[], reports:new Map(), history:[],
          receipts:[], locked:false, match:null, board:null, deadline:null, created:Date.now()}
        room.seats.push(newSeat(room,player))
        save(room)
        rooms.set(code,room)
        join(room)
        broadcast(room)
        return snapshot(room,sid)
      },
      'room:join': ({code,name,password,spectator}) => {
        rate('join:' + addr,30,60_000)
        const room = rooms.get(code)
        say(!current || current === room,'Saia da sala atual primeiro.')
        say(room && room.host, 'Sala indisponível.')
        const owns = room.seats.some((seat) => seat.sid === sid && !seat.abandoned)
        if (!owns) {
          if (room.settings.password) say(password && verifyPassword(password,room.settings.password), 'Senha da sala inválida.')
          if (spectator) say(room.settings.spectators, 'Espectadores desativados.')
          else {
            say(!room.match && !room.locked, 'A sala não está aceitando participantes.')
            room.seats.push(newSeat(room,name))
          }
          save(room)
        }
        join(room)
        broadcast(room)
        return snapshot(room,sid)
      },
      'room:leave': () => {
        if (!current) return
        const room = current
        socket.leave(room.code)
        current = null
        if (room.match && !terminal(room.match)) {
          const owned = room.seats.filter((seat) => seat.sid === sid && !seat.abandoned)
          if (owned.length) abandon(room,owned)
        } else if (!room.match) {
          room.seats = room.seats.filter((seat) => seat.sid !== sid)
          switchHost(room)
          if (!room.host) rooms.delete(room.code)
        }
        save(room)
        broadcast(room)
      },
      'room:update-settings': (raw) => {
        const room = host()
        say(raw.capacity >= room.seats.length,'A capacidade é inferior ao total de participantes.')
        room.settings = settings(raw, room.settings)
        save(room)
        broadcast(room)
      },
      'room:lock': ({locked}) => {
        const room = host()
        room.locked = locked
        save(room)
        broadcast(room)
      },
      'room:transfer': ({playerId}) => {
        const room = host()
        const seat = seatById(room,playerId)
        say(seat.sid, 'Selecione uma pessoa.')
        room.host = seat.sid
        save(room)
        broadcast(room)
      },
      'participant:add': ({name,bot}) => {
        const room = bot ? host() : lobby()
        say(room.seats.some((seat) => seat.sid === sid), 'Entre como participante.')
        say(!room.locked || room.host === sid, 'Sala bloqueada.')
        room.seats.push(newSeat(room,name,bot))
        save(room)
        broadcast(room)
      },
      'participant:remove': ({playerId}) => {
        const room = lobby()
        const seat = seatById(room,playerId)
        say(room.host === sid || seat.sid === sid, 'Participante sem autorização.')
        room.seats = room.seats.filter((item) => item !== seat)
        switchHost(room)
        save(room)
        broadcast(room)
      },
      'participant:abandon': ({playerId}) => {
        const room = roomOnly()
        say(room.match && !terminal(room.match),'Partida indisponível.')
        const seat = seatById(room,playerId)
        say(seat.sid === sid && !seat.abandoned,'Participante sem autorização.')
        abandon(room,[seat])
        broadcast(room)
      },
      'player:ready': ({playerId,ready}) => {
        const room = lobby()
        const seat = seatById(room,playerId)
        say(seat.sid === sid,'Participante sem autorização.')
        seat.ready = ready
        save(room)
        broadcast(room)
      },
      'player:color': ({playerId,color}) => {
        const room = lobby()
        const seat = seatById(room,playerId)
        say(seat.sid === sid || (seat.bot && room.host === sid),'Participante sem autorização.')
        say(!room.seats.some((item) => item !== seat && item.color === color),'Cor em uso.')
        seat.color = color
        save(room)
        broadcast(room)
      },
      'match:start': () => {
        const room = host()
        say(room.seats.length >= 2 && room.seats.every((seat) => seat.ready && (seat.bot || clients.get(seat.sid)?.size)),
          'Todos os participantes precisam estar conectados e prontos.')
        if (room.settings.mode === 'competitive') {
          say(room.seats.every((seat) => seat.account && !seat.bot) && new Set(room.seats.map((seat) => seat.account)).size === room.seats.length,
            'O modo competitivo exige uma conta por participante e vagas exclusivamente humanas.')
        }
        const rules = rulesFor(room.settings.mode,room.settings.custom,true)
        const participants = room.seats.map(({id, name, color, bot, avatar, account}) => ({id, name, color, bot, avatar, account}))
        const match = createMatch(participants,rules,randomInt(participants.length))
        const updated = {...room, match, board:generateBoard(participants.length,rules), matchId:randomUUID(), started:Date.now(),
          deadline:Date.now() + rules.seconds*1000}
        save(updated)
        Object.assign(room,updated)
        arm(room)
        broadcast(room)
      },
      'match:snapshot': () => snapshot(roomOnly(),sid),
      'match:action': (request) => {
        const room = roomOnly()
        say(room.match && room.matchId === request.matchId,'Partida inválida.')
        const seat = seatById(room,request.playerId)
        say(seat.sid === sid && !seat.abandoned,'Participante sem autorização.')
        const receipt = sid + ':' + request.id
        if (room.receipts.includes(receipt)) return {version:room.match.version, duplicate:true}
        say(room.match.version === request.version,'Estado desatualizado.')
        say(Date.now() < room.deadline,'O tempo do turno terminou.')
        return play(room, request.action, room.seats.indexOf(seat), receipt)
      },
      'chat:send': ({text}) => {
        const room = roomOnly()
        rate('chat:' + sid,8,10_000)
        const seat = room.seats.find((item) => item.sid === sid && !item.abandoned)
        say(seat,'Somente participantes podem enviar mensagens.')
        const stripped = [...text].filter((letter) => letter.codePointAt(0) >= 32 && letter.codePointAt(0) !== 127).join('').trim()
        say(stripped.length && !room.reports.get('muted:' + seat.id),'Mensagem indisponível.')
        room.messages = [...room.messages, {id:randomUUID(), playerId:seat.id, name:seat.name,text:stripped}].slice(-40)
        broadcast(room)
      },
      'chat:report': ({id}) => {
        const room = roomOnly()
        rate('report:' + sid,8,60_000)
        const sender = room.seats.find((seat) => seat.sid === sid && !seat.abandoned)
        const message = room.messages.find((item) => item.id === id)
        say(sender && message && sender.id !== message.playerId,'Denúncia inválida.')
        const votes = room.reports.get(id) || new Set()
        votes.add(sid)
        room.reports.set(id,votes)
        if (room.host === sid || votes.size >= 2) {
          room.reports.set('muted:' + message.playerId,true)
          room.messages = room.messages.filter((item) => item.id !== id)
          room.reports.delete(id)
        }
        broadcast(room)
      },
      'account:register': ({name,handle,password}) => {
        rate('auth:' + addr,8,60_000)
        say(!current,'Saia da sala antes de alterar sua conta.')
        say(!db.prepare('SELECT 1 FROM accounts WHERE handle=?').get(handle),'Nome de usuário indisponível.')
        const id = randomUUID()
        db.prepare('INSERT INTO accounts(id,handle,name,password) VALUES (?,?,?,?)').run(id,handle,name,hashPassword(password))
        db.prepare('UPDATE sessions SET account=? WHERE id=?').run(id,sid)
        return activeProfile()
      },
      'account:login': ({handle,password}) => {
        rate('auth:' + addr,8,60_000)
        say(!current,'Saia da sala antes de alterar sua conta.')
        const user = db.prepare('SELECT id,password FROM accounts WHERE handle=?').get(handle)
        const valid = verifyPassword(password,user?.password || dummyPassword)
        say(user && valid,'Credenciais inválidas.')
        db.prepare('UPDATE sessions SET account=? WHERE id=?').run(user.id,sid)
        return activeProfile()
      },
      'account:logout': () => {
        say(!current,'Saia da sala antes de alterar sua conta.')
        db.prepare('UPDATE sessions SET account=NULL WHERE id=?').run(sid)
      },
      'player:guest-avatar': ({avatar}) => {
        const room = roomOnly()
        const owns = (seat) => seat.sid === sid && !seat.account && !seat.abandoned && !seat.bot
        say(!account() && room.seats.some(owns), 'Entre como convidado para alterar esta foto.')
        const updated = withAvatar(room,owns,avatar ?? '🎲')
        save(updated)
        Object.assign(room,updated)
        broadcast(room)
      },
      'account:customize': ({avatar}) => {
        const id = account()
        say(id,'Entre na sua conta.')
        const updated = current && withAvatar(current, (seat) => seat.account === id, avatar)
        db.exec('BEGIN')
        try {
          db.prepare('UPDATE accounts SET avatar=? WHERE id=?').run(avatar,id)
          if (updated) save(updated)
          db.exec('COMMIT')
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
        if (updated) {
          Object.assign(current,updated)
          broadcast(current)
        }
        return activeProfile()
      },
      'account:profile': () => {
        const id = account()
        say(id,'Entre na sua conta.')
        const history = db.prepare('SELECT mode,won,captures,finished,seconds,played FROM results WHERE account=? ORDER BY played DESC LIMIT 30').all(id)
        const stats = db.prepare(`SELECT COUNT(*) games, COALESCE(SUM(won),0) wins, COALESCE(SUM(captures),0) captures,
          COALESCE(SUM(finished),0) finished, COALESCE(ROUND(AVG(seconds)),0) seconds FROM results WHERE account=?`).get(id)
        const byMode = db.prepare('SELECT mode, COUNT(*) games, SUM(won) wins FROM results WHERE account=? GROUP BY mode').all(id)
        return {account:activeProfile(),history,stats,byMode}
      },
      'ranking:list': () => {
        say(options.rankingEnabled,'O ranking público ainda não foi habilitado.')
        return db.prepare(`SELECT a.name,a.avatar,SUM(r.won) wins,COUNT(*) games FROM results r
          JOIN accounts a ON a.id=r.account WHERE r.rank_eligible=1 GROUP BY a.id
          ORDER BY wins DESC, games ASC, a.id LIMIT 50`).all()
      },
    }
    for (const [event, handler] of Object.entries(handlers)) {
      socket.on(event, (payload, ack) => {
        if (typeof ack !== 'function') return
        try {
          rate('action:' + sid, 100, 10_000)
          const result = inputs[event].safeParse(payload)
          say(result.success,'Dados inválidos.')
          ack({ok:true, data:handler(result.data)})
        } catch (error) {
          if (error.code?.startsWith('ERR_SQLITE')) {
            console.error('Falha ao persistir uma operação de sala.')
            ack({ok:false,error:'Operação temporariamente indisponível.'})
          } else ack({ok:false, error:error.message})
        }
      })
    }
    socket.on('disconnect', () => {
      clients.get(sid)?.delete(socket.id)
      if (!clients.get(sid)?.size) clients.delete(sid)
      if (current) {
        if (current.settings.botOnDisconnect && current.seats[current.match?.active]?.sid === sid) arm(current)
        broadcast(current)
      }
    })
  })
  return {io, close:async () => {
    closing = true
    clearInterval(cleanup)
    for (const timer of timers.values()) clearTimeout(timer)
    await io.close()
    db.close()
  }}
}
