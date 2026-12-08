import React, {useEffect,useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowLeft,ArrowRight,BookOpen,Check,ChevronDown,ChevronRight,Copy,Dices,Expand,Globe,Maximize,
  MessageCircle,Minus,Monitor,Plus,Settings,Shield,Star,Trophy,UserRound,Users,Volume2,VolumeX,X} from 'lucide-react'
import {CLASSIC_LIMIT,MAX_PLAYERS,generateBoard,identities} from '../../../packages/board-generator/index.js'
import {applyAction,createMatch,moves,rulesFor} from '../../../packages/game-engine/index.js'
import {botAction} from '../../../packages/bots/index.js'
import {standings} from '../../../packages/game-engine/standings.js'
import {Avatar,PhotoPicker,diceStyles} from './appearance.jsx'
import {Board} from './Board.jsx'
import {mergeMatchDelta} from '../../../packages/protocol/updates.js'
import {playSound,startMusic,unlockSound} from './audio.js'
import {request,socket} from './net.js'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/bricolage-grotesque'
import './style.css'

const names = Array.from({length:MAX_PLAYERS},(_,i) => 'Jogador '+(i+1))
const limitFor = (mode) => mode === 'arena' ? MAX_PLAYERS : CLASSIC_LIMIT
const countsFor = (mode) => Array.from({length:limitFor(mode)-1},(_,i) => i+2)
const modes = {arena:'Arena (até 20)',classic:'Clássico',quick:'Rápido',teams:'Equipes',custom:'Personalizado',competitive:'Competitivo'}
const bots = {easy:'Fácil',normal:'Normal',hard:'Difícil'}
const avatars = ['🎲','🦊','🐼','🐸','🐯','🐱','🐙','🐝']
const defaultPrefs = {theme:'light',contrast:false,motion:true,volume:55,effects:85,music:0,chat:true,diceStyle:'classic',guestAvatar:null}
const archetypes = Array.from({length:MAX_PLAYERS},(_,i) => ({id:'local-'+i,name:names[i],color:i,bot:null,avatar:'🎲'}))
const faces = ['', '⚀','⚁','⚂','⚃','⚄','⚅']
const modeDescriptions = {
  arena:'Até 20 pessoas, uma peça em jogo por participante e sem capturas.',
  classic:'Quatro peças, capturas e casas seguras.',
  quick:'Duas peças por jogador para partidas mais curtas.',
  teams:'Vença quando todos os companheiros concluírem suas peças.',
  custom:'Escolha as regras da sua partida.',
  competitive:'Partidas com contas e resultados validados.',
}

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
function randomStart(count) {
  const byte = new Uint8Array(1)
  do crypto.getRandomValues(byte)
  while (byte[0] >= 256 - (256 % count))
  return byte[0] % count
}
function uniqueId() {
  return crypto.randomUUID?.() || [...crypto.getRandomValues(new Uint8Array(16))].map((b,i) => {
    const value = i === 6 ? (b&15)|64 : i === 8 ? (b&63)|128 : b
    return ([4,6,8,10].includes(i) ? '-' : '') + value.toString(16).padStart(2,'0')
  }).join('')
}
function eventText(event,players) {
  const name = players[event.player]?.name || ''
  if (event.kind === 'start') return 'A partida começou.'
  if (event.kind === 'roll') return name + ' tirou ' + event.die + (event.forfeited ? ' e passou a vez pelo terceiro 6.' : event.movable ? '.' : ' e ficou sem movimentos.')
  if (event.completed) return name + ' concluiu uma peça!'
  if (event.captured?.length) return name + ' capturou ' + event.captured.length + ' peça(s).'
  if (event.from === -1) return name + ' colocou uma peça em jogo.'
  return name + ' avançou ' + event.die + (event.safe ? ' para uma casa segura.' : ' casas.')
}

function Dialog({title,close,children}) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  },[])
  return <dialog className="modal" ref={ref} onCancel={close} onClick={(e) => {if (e.target === e.currentTarget) close()}}>
    <section className="modal-body"><header><h2>{title}</h2><button type="button" aria-label="Fechar" className="icon-button" onClick={close}><X size={19}/></button></header>{children}</section>
  </dialog>
}

function Custom({mode,value,change,online}) {
  const update = (k,v) => change({...value,[k]:v})
  return <>
    {(mode === 'custom' || mode === 'teams') && <label>Equipes<select value={value.teams ?? (mode === 'teams' ? 2 : 0)}
      onChange={(e) => update('teams',+e.target.value)}>
      {mode === 'custom' && <option value={0}>Sem equipes</option>}{[2,3,4].map((n) => <option key={n}>{n}</option>)}
    </select></label>}
    {mode === 'custom' && <>
      <div className="field-grid">
        <label>Peças por jogador<select value={value.tokens ?? 4} onChange={(e) => update('tokens',+e.target.value)}>
          {[1,2,3,4].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Dado para sair<select value={value.entry ?? 6} onChange={(e) => update('entry',+e.target.value)}>
          {[1,2,3,4,5,6].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Intervalo seguro<select value={value.safeInterval ?? 3} onChange={(e) => update('safeInterval',+e.target.value)}>
          {[2,3,4,6].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label>Tempo por etapa<select value={value.seconds ?? (online ? 30 : 0)} onChange={(e) => update('seconds',+e.target.value)}>
          {!online && <option value={0}>Sem limite</option>}{[15,30,60,120].map((n) => <option key={n} value={n}>{n} s</option>)}</select></label>
      </div>
      {[['captures','Capturas'],['blocks','Bloqueios'],['captureBonus','Bônus por captura'],['finishBonus','Bônus por chegada'],['ranking','Jogar até a última colocação']].map(([key,label]) =>
        <label className="checkbox" key={key}><input type="checkbox" checked={value[key] ?? key === 'captures'} onChange={(e) => update(key,e.target.checked)}/>{label}</label>)}
    </>}
    {mode === 'quick' && <label className="checkbox"><input type="checkbox" checked={!!value.opening} onChange={(e) => update('opening',e.target.checked)}/>Começar com uma peça em jogo</label>}
  </>
}

function SetMode({mode,setMode,custom,setCustom,online}) {
  return <><label className="mode-field"><span>Modo de jogo</span>
    <span className="select-wrap"><Dices size={17}/><select value={mode} onChange={(e) => setMode(e.target.value)}>
      {Object.entries(modes).filter(([key]) => online || key !== 'competitive').map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select><ChevronDown size={15}/></span></label>
    <p className="field-note">{modeDescriptions[mode]}</p><Custom mode={mode} value={custom} change={setCustom} online={online}/>
  </>
}

function SeatIcon({color,bot,avatar}) {
  const identity = identities[color]
  return <span className="seat-icon" style={{'--seat':identity.color}} aria-label={identity.name}>{bot ? '🤖' : avatar && avatar !== '🎲' ? <Avatar value={avatar}/> : identity.symbol}</span>
}
function Setup({count,setCount,seats,setSeats,mode,setMode,custom,setCustom,start,resume}) {
  return <div className="panel-body">
    <SetMode mode={mode} setMode={setMode} custom={custom} setCustom={setCustom}/>
    <div className="field-title"><strong>Jogadores</strong><span>{count} participantes</span></div>
    <div className={'count-list'+(mode === 'arena' ? ' count-list-arena' : '')} aria-label="Número de jogadores">
      {countsFor(mode).map((n) => <button key={n} id={'count-'+n} type="button" aria-pressed={count===n} className={count===n ? 'selected' : ''} onClick={() => setCount(n)}>{n}</button>)}
    </div>
    <div className="setup-seats">{seats.slice(0,count).map((seat,i) => <div className="setup-seat" key={seat.id}>
      <SeatIcon color={seat.color} bot={seat.bot} avatar={seat.avatar}/>
      <input aria-label={'Nome do jogador '+(i+1)} maxLength={28} value={seat.name} onChange={(e) =>
        setSeats((old) => old.map((p,n) => n === i ? {...p,name:e.target.value} : p))}/>
      <select aria-label={'Controle do jogador '+(i+1)} value={seat.bot || ''} onChange={(e) =>
        setSeats((old) => old.map((p,n) => n === i ? {...p,bot:e.target.value || null,avatar:e.target.value ? '🤖' : '🎲'} : p))}>
        <option value="">Humano</option>{Object.entries(bots).map(([value,name]) => <option value={value} key={value}>Bot {name}</option>)}
      </select>
    </div>)}</div>
    <button type="button" className="primary full start" onClick={start}><Dices size={19}/> Iniciar partida <ArrowRight size={17}/></button>
    {resume && <button className="secondary full" type="button" onClick={resume}>Continuar partida salva</button>}
  </div>
}

function OnlineSetup({run,invite,ready,account}) {
  const [panel,setPanel] = useState(invite ? 'join' : 'create')
  const [name,setName] = useState(account?.name || '')
  const [roomName,setRoomName] = useState('Minha sala')
  const [code,setCode] = useState(invite || '')
  const [password,setPassword] = useState('')
  const [privateRoom,setPrivate] = useState(true)
  const [spectator,setSpectator] = useState(false)
  const [allowSpectators,setAllowSpectators] = useState(true)
  const [botOnDisconnect,setBotOnDisconnect] = useState(false)
  const [capacity,setCapacity] = useState(4)
  const [mode,setMode] = useState('classic')
  const [custom,setCustom] = useState({})
  const [publicRooms,setPublicRooms] = useState([])
  useEffect(() => {if (panel === 'public' && ready) run('rooms:list').then((rooms) => setPublicRooms(rooms || []))},[panel,ready,run])
  return <div className="panel-body">
    <div className="small-tabs" aria-label="Salas online">
      {[['create','Criar'],['join','Entrar'],['public','Públicas']].map(([key,label]) =>
        <button key={key} type="button" aria-pressed={panel===key} onClick={() => setPanel(key)}>{label}</button>)}
    </div>
    {panel === 'public' ? <div className="room-list">
      {publicRooms.length ? publicRooms.map((room) => <button type="button" key={room.code} onClick={() => {setCode(room.code);setPanel('join')}}>
        <div><strong>{room.name}</strong><small>{modes[room.mode]} · {room.players}/{room.capacity}{room.protected ? ' · senha' : ''}</small></div><ChevronRight size={17}/>
      </button>) : <p className="field-note">Nenhuma sala pública aberta.</p>}
    </div> : <form className="form-stack" onSubmit={(e) => {
      e.preventDefault()
      const player = name.trim() || 'Convidado'
      if (panel === 'create') run('room:create',{player,settings:{name:roomName.trim(),capacity,private:privateRoom,
        password,spectators:allowSpectators,botOnDisconnect,mode,custom}})
      else run('room:join',{code:code.trim().toUpperCase(),name:player,password,spectator})
    }}>
      <label>Seu nome<input placeholder="Convidado" value={name} maxLength={28} onChange={(e) => setName(e.target.value)}/></label>
      {panel === 'create' ? <>
        <label>Nome da sala<input required value={roomName} maxLength={28} onChange={(e) => setRoomName(e.target.value)}/></label>
        <SetMode mode={mode} setMode={(value) => {setMode(value);setCapacity((n) => Math.min(n,limitFor(value)))}} custom={custom} setCustom={setCustom} online/>
        <div className="field-grid"><label>Vagas<select value={capacity} onChange={(e) => setCapacity(+e.target.value)}>
          {countsFor(mode).map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>Visibilidade<select value={privateRoom ? 'private' : 'public'} onChange={(e) => setPrivate(e.target.value === 'private')}>
            <option value="private">Privada</option><option value="public">Pública</option></select></label></div>
        <label className="checkbox"><input type="checkbox" checked={botOnDisconnect} onChange={(e) => setBotOnDisconnect(e.target.checked)}/>Bot assume vagas desconectadas</label>
        <label className="checkbox"><input type="checkbox" checked={allowSpectators} onChange={(e) => setAllowSpectators(e.target.checked)}/>Permitir espectadores</label>
      </> : <>
        <label>Código da sala<input required minLength={8} maxLength={8} value={code} placeholder="XXXXXXXX" onChange={(e) => setCode(e.target.value.toUpperCase())}/></label>
        <label className="checkbox"><input type="checkbox" checked={spectator} onChange={(e) => setSpectator(e.target.checked)}/>Entrar como espectador</label>
      </>}
      <label>Senha da sala <span className="muted">(opcional)</span><input type="password" autoComplete="off" value={password} maxLength={80} onChange={(e) => setPassword(e.target.value)}/></label>
      <button className="primary full" disabled={!ready}><Globe size={16}/>{panel === 'create' ? 'Criar sala' : 'Entrar na sala'}<ArrowRight size={17}/></button>
      <small className="field-note">Use o link também em dispositivos da mesma rede local.</small>
    </form>}
  </div>
}

function Lobby({room,run,onLeave,invite}) {
  const [name,setName] = useState('')
  const [bot,setBot] = useState('')
  const [editing,setEditing] = useState(false)
  const [settings,setSettings] = useState(room.settings)
  useEffect(() => setSettings(room.settings),[room.settings.mode,room.settings.capacity,room.settings.name])
  const update = (key,value) => setSettings((old) => ({...old,[key]:value}))
  return <div className="panel-body">
    <div className="room-code"><div><small>Código da sala</small><strong>{room.code}</strong></div><button className="icon-button" type="button" aria-label="Copiar convite" onClick={invite}><Copy size={18}/></button></div>
    <p className="field-note">{room.settings.name} · {modes[room.settings.mode]} · {room.seats.length}/{room.settings.capacity}</p>
    <div className="lobby-seats">{room.seats.map((seat) => <div className="lobby-seat" key={seat.id}>
      <SeatIcon color={seat.color} bot={seat.bot} avatar={seat.avatar}/><div><strong>{seat.name}</strong><small>{seat.ready ? 'Pronto' : 'Aguardando'} · {seat.online ? 'Conectado' : 'Desconectado'}
        {seat.id === room.hostPlayerId ? ' · Anfitrião' : ''}{seat.yours ? ' · Você' : ''}</small></div>
      {(seat.yours || (room.host && seat.bot)) && <select aria-label={'Cor de '+seat.name} value={seat.color}
        onChange={(e) => run('player:color',{playerId:seat.id,color:+e.target.value})}>{identities.map((id,color) =>
        <option value={color} key={id.name} disabled={room.seats.some((p) => p.id !== seat.id && p.color === color)}>{id.name}</option>)}</select>}
      {seat.yours && <button className="icon-button" type="button" title="Alternar prontidão" aria-label={'Prontidão de '+seat.name} onClick={() => run('player:ready',{playerId:seat.id,ready:!seat.ready})}><Check size={17}/></button>}
      {(seat.yours || room.host) && room.hostPlayerId !== seat.id && <button className="icon-button" type="button" aria-label={'Remover '+seat.name} onClick={() => run('participant:remove',{playerId:seat.id})}><X size={16}/></button>}
    </div>)}</div>
    {room.seats.some((seat) => seat.yours) && room.seats.length < room.settings.capacity && <form className="form-stack add-seat" onSubmit={async (e) => {
      e.preventDefault()
      await run('participant:add',{name:name.trim() || (bot ? 'Bot ' : 'Jogador ') + (room.seats.length+1),...(bot ? {bot} : {})})
      setName('')
    }}>
      <label>Adicionar participante<input placeholder="Nome" value={name} maxLength={28} onChange={(e) => setName(e.target.value)}/></label>
      {room.host && <select aria-label="Tipo do participante adicional" value={bot} onChange={(e) => setBot(e.target.value)}>
        <option value="">Humano neste dispositivo</option>{Object.entries(bots).map(([key,label]) => <option key={key} value={key}>Bot {label}</option>)}
      </select>}
      <button className="secondary full"><Plus size={16}/> Adicionar</button>
    </form>}
    {room.host && <>
      <button className="primary full" type="button" onClick={() => run('match:start')} disabled={room.seats.length < 2 || room.seats.some((seat) => !seat.ready || !seat.online)}>
        <Dices size={17}/> Iniciar partida <ArrowRight size={17}/></button>
      <div className="small-tabs lobby-actions"><button type="button" onClick={() => setEditing(!editing)}>Editar regras</button><button type="button" onClick={() => run('room:lock',{locked:!room.locked})}>{room.locked ? 'Desbloquear' : 'Bloquear'}</button></div>
      {editing && <form className="form-stack" onSubmit={(e) => {e.preventDefault();run('room:update-settings',settings);setEditing(false)}}>
        <SetMode mode={settings.mode} setMode={(value) => setSettings((old) => ({...old,mode:value,capacity:Math.min(old.capacity,limitFor(value))}))} custom={settings.custom} setCustom={(value) => update('custom',value)} online/>
        <label>Vagas<select value={settings.capacity} onChange={(e) => update('capacity',+e.target.value)}>{countsFor(settings.mode).map((n) => <option key={n} disabled={n<room.seats.length}>{n}</option>)}</select></label>
        <label className="checkbox"><input type="checkbox" checked={settings.botOnDisconnect} onChange={(e) => update('botOnDisconnect',e.target.checked)}/>Bot assume vagas desconectadas</label>
        <label>Senha nova<input type="password" autoComplete="off" placeholder="Deixe como está para manter" onChange={(e) => update('password',e.target.value)}/></label>
        <button className="secondary">Salvar regras</button>
      </form>}
      <label className="field-note">Transferir anfitrião<select value="" onChange={(e) => {if (e.target.value) run('room:transfer',{playerId:e.target.value})}}>
        <option value="">Escolher participante</option>{room.seats.filter((seat) => !seat.bot && !seat.yours).map((seat) => <option key={seat.id} value={seat.id}>{seat.name}</option>)}
      </select></label>
    </>}
    <button className="quiet full" type="button" onClick={onLeave}><ArrowLeft size={15}/> Sair da sala</button>
  </div>
}

function GamePanel({match,board,players,legal,canMove,act,history,turnSeconds,leave,room,invite,abandon,diceStyle}) {
  const active = players[match.active]
  const cancelled = match.phase === 'CANCELLED'
  const finished = match.phase === 'FINISHED' || cancelled
  const die = match.die || match.event.die
  const places = match.phase === 'FINISHED' ? standings(match,board.finish) : players.map((_,player) => ({player}))
  const podiumLabels = {1:'🥇',2:'🥈',3:'🥉'}
  return <div className="panel-body">
    {room && <div className="room-code"><div><small>Código da sala</small><strong>{room.code}</strong></div><button className="icon-button" type="button" aria-label="Copiar convite" onClick={invite}><Copy size={18}/></button></div>}
    <div className="turn-card" key={finished ? match.phase : active.id} style={{'--seat':identities[active.color].color}}>
      <SeatIcon color={active.color} bot={active.bot} avatar={active.avatar}/>
      <div><small>{finished ? 'Resultado' : 'Vez de'}</small><strong>{cancelled ? 'Partida cancelada' : finished ? match.winners.map((i) => players[i].name).join(' e ') : active.name}</strong></div>
      {finished ? <Trophy size={23}/> : turnSeconds != null && <span className="timer">{turnSeconds}s</span>}
    </div>
    <div className="dice-area">
      <span className="die" data-style={diceStyle} key={match.event.kind === 'roll' ? match.version : 'resolved'} aria-label={die ? 'Dado: '+die : 'Dado'}>{die ? faces[die] : <Dices size={35}/>}</span>
      <p aria-live="polite">{cancelled ? 'Todos os participantes deixaram a partida.' : finished ? 'Partida encerrada' : eventText(match.event,players)}</p>
    </div>
    {!finished && (match.phase === 'WAITING_FOR_ROLL'
      ? <button className="primary full" type="button" disabled={!canMove} onClick={() => act({type:'roll'})}><Dices size={18}/> {canMove ? 'Lançar dado' : active.bot ? 'Bot jogando' : 'Aguardando jogador'}</button>
      : <div className="move-list" aria-label="Movimentos disponíveis">{legal.length ? legal.map(({token,to,cell}) =>
        <button type="button" className="secondary" key={token} onClick={() => act({type:'move',token})}>Peça {token+1} <small>{to === board.finish ? 'Chegada' : cell.isSafe ? 'Casa segura' : 'Mover'}</small></button>)
        : <p>Aguardando escolha de peça.</p>}</div>)}
    <h3 className="list-heading">{match.phase === 'FINISHED' ? 'Colocações' : 'Participantes'}</h3>
    {match.phase === 'FINISHED' && match.ranking.length < players.length && <p className="field-note">Quem ficou na pista foi classificado por peças concluídas, avanço e capturas.</p>}
    <div className="game-seats">{places.map(({player:i,rank,highlight}) => {
      const p = players[i]
      return <div key={p.id} className={highlight ? 'result-'+highlight : undefined} data-rank={rank}><SeatIcon color={p.color} bot={p.bot} avatar={p.avatar}/><span>{p.name}<small>{p.team != null ? 'Equipe '+(p.team+1) : room ? (room.seats[i].abandoned ? 'Abandonou' : room.seats[i].online ? 'Conectado' : 'Desconectado') : ''}</small></span>
        {rank && <span className="result-place">{highlight === 'podium' && <span aria-hidden="true">{podiumLabels[rank]} </span>}{rank}º</span>}
        {!finished && room?.seats[i].yours && !room.seats[i].abandoned && <button type="button" className="icon-button"
          title="Abandonar esta vaga" aria-label={'Abandonar vaga de '+p.name} onClick={() => abandon(room.seats[i].id)}><X size={15}/></button>}
        <strong>{p.tokens.filter((position) => position === board.finish).length}/{p.tokens.length}</strong></div>
    })}</div>
    <details className="history"><summary>Histórico de jogadas</summary><ol>{history.slice(-12).reverse().map((event,i) => <li key={event.version ?? i}>{eventText(event,players)}</li>)}</ol></details>
    <button className="quiet full" type="button" onClick={leave}><ArrowLeft size={15}/> {finished ? 'Voltar ao menu' : room ? 'Sair da partida' : 'Salvar e sair'}</button>
  </div>
}

function Chat({room,run,enabled}) {
  const [text,setText] = useState('')
  const [hidden,setHidden] = useState(false)
  const [muted,setMuted] = useState([])
  if (!enabled) return null
  const member = room.seats.some((seat) => seat.yours)
  const send = (message) => {if (message.trim()) run('chat:send',{text:message})}
  return <section className="card chat"><button className="chat-title" type="button" onClick={() => setHidden(!hidden)}><MessageCircle size={18}/> Conversa da sala <ChevronDown size={16}/></button>
    {!hidden && <>
      <ol aria-live="polite">{room.messages.filter((msg) => !muted.includes(msg.playerId)).map((msg) => <li key={msg.id}>
        <span><b>{msg.name}</b> {msg.text}</span>{member && !room.seats.some((seat) => seat.yours && seat.id === msg.playerId) &&
          <details><summary aria-label="Opções da mensagem">···</summary><button type="button" onClick={() => setMuted([...muted,msg.playerId])}>Silenciar</button><button type="button" onClick={() => run('chat:report',{id:msg.id})}>Denunciar</button></details>}
      </li>)}</ol>
      {member && <form onSubmit={(e) => {e.preventDefault();send(text);setText('')}}>
        <input aria-label="Mensagem" placeholder="Escreva uma mensagem" value={text} maxLength={240} onChange={(e) => setText(e.target.value)}/>
        <button className="secondary" type="button" onClick={() => send('👏 Boa jogada!')} aria-label="Reagir com aplausos">👏</button>
        <button className="secondary" type="submit">Enviar</button>
      </form>}
    </>}
  </section>
}

function Account({account,setAccount,run,announce}) {
  const [register,setRegister] = useState(false)
  const [tab,setTab] = useState('profile')
  const [profile,setProfile] = useState(null)
  const [ranking,setRanking] = useState(null)
  useEffect(() => {
    if (tab === 'ranking') run('ranking:list').then((items) => setRanking(items || null))
    else if (account) run('account:profile').then(setProfile)
  },[account,tab,run])
  if (!account) return <form className="form-stack" onSubmit={async (e) => {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.target))
    const result = await run(register ? 'account:register' : 'account:login',values)
    if(result) setAccount(result)
  }}>
    {register && <label>Nome de exibição<input name="name" required maxLength={28}/></label>}
    <label>Usuário<input name="handle" autoComplete="username" required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]+" /></label>
    <label>Senha<input name="password" type="password" minLength={10} required autoComplete={register ? 'new-password' : 'current-password'}/></label>
    <button className="primary">{register ? 'Criar conta' : 'Entrar'}</button>
    <button type="button" className="quiet" onClick={() => setRegister(!register)}>{register ? 'Já tenho uma conta' : 'Criar uma conta'}</button>
  </form>
  return <>
    <div className="small-tabs">{[['profile','Perfil'],['history','Histórico'],['ranking','Ranking'],['avatar','Avatar']].map(([id,name]) => <button key={id} aria-pressed={id === tab} type="button" onClick={() => setTab(id)}>{name}</button>)}</div>
    {tab === 'avatar' && <><div className="account-photo"><Avatar value={account.avatar}/></div>
      <PhotoPicker onError={announce} onPhoto={async (avatar) => {
        const result = await run('account:customize',{avatar})
        if (result) setAccount(result)
      }}/><div className="avatar-list">{avatars.map((avatar) => <button key={avatar} className="secondary" aria-pressed={account.avatar===avatar} aria-label={'Avatar '+avatar} type="button" onClick={async () => {
      const result = await run('account:customize',{avatar});if(result) setAccount(result)
    }}>{avatar}</button>)}</div></>}
    {tab === 'profile' && <><h3><Avatar value={account.avatar}/> {account.name}</h3><p>@{account.handle}</p>
      {profile?.stats && <dl className="profile-stats">
        <div><dt>Partidas</dt><dd>{profile.stats.games}</dd></div><div><dt>Vitórias</dt><dd>{profile.stats.wins}</dd></div>
        <div><dt>Derrotas</dt><dd>{profile.stats.games-profile.stats.wins}</dd></div><div><dt>Taxa de vitória</dt><dd>{profile.stats.games ? Math.round(profile.stats.wins*100/profile.stats.games) : 0}%</dd></div>
        <div><dt>Capturas</dt><dd>{profile.stats.captures}</dd></div><div><dt>Peças concluídas</dt><dd>{profile.stats.finished}</dd></div>
        <div><dt>Tempo médio</dt><dd>{profile.stats.seconds}s</dd></div><div><dt>Experiência · nível</dt><dd>{profile.stats.games*10+profile.stats.wins*25} XP · {1+Math.floor((profile.stats.games*10+profile.stats.wins*25)/100)}</dd></div>
      </dl>}
      {!!profile?.byMode?.length && <ul>{profile.byMode.map((row) => <li key={row.mode}>{modes[row.mode]} · {row.wins} de {row.games} vitórias</li>)}</ul>}
      {!!profile?.stats.wins && <p>🏆 Conquista: Primeira vitória</p>}
    </>}
    {tab === 'history' && (profile?.history?.length ? <ul>{profile.history.map((game,i) => <li key={i}>{modes[game.mode]} · {game.won ? 'Vitória' : 'Derrota'} · {new Date(game.played).toLocaleDateString('pt-BR')}</li>)}</ul> : <p>Nenhuma partida registrada.</p>)}
    {tab === 'ranking' && (ranking?.length ? <ol>{ranking.map((player,i) => <li key={i}><Avatar value={player.avatar}/> {player.name} · {player.wins} vitórias</li>)}</ol> : <p>{ranking ? 'Nenhum resultado competitivo.' : 'Ranking público indisponível.'}</p>)}
    <button className="quiet" type="button" onClick={async () => {
      if (await run('account:logout') !== null) setAccount(null)
    }}>Sair da conta</button>
  </>
}

function App() {
  const inviteCode = new URLSearchParams(location.search).get('sala')
  const [channel,setChannel] = useState(() => inviteCode ? 'online' : load('arena-channel','local'))
  const [count,setCount] = useState(4)
  const [seats,setSeats] = useState(archetypes)
  const [mode,setMode] = useState('classic')
  const [custom,setCustom] = useState({})
  const [local,setLocal] = useState(null)
  const [saved,setSaved] = useState(() => load('arena-local-v1',null))
  const [room,setRoom] = useState(null)
  const [connected,setConnected] = useState(false)
  const [account,setAccount] = useState(null)
  const [prefs,setPrefs] = useState(() => ({...defaultPrefs,...load('arena-prefs',{})}))
  const [modal,setModal] = useState(null)
  const [status,setStatus] = useState('')
  const [inviteLink,setInviteLink] = useState('')
  const [departure,setDeparture] = useState(null)
  const [zoom,setZoom] = useState(1)
  const [now,setNow] = useState(Date.now())
  const boardCard = useRef(null)
  const sending = useRef(false)
  const localRef = useRef(null)
  const roomRef = useRef(null)
  const statusTimeout = useRef(null)
  const announce = (message) => {
    clearTimeout(statusTimeout.current)
    setStatus(message)
    statusTimeout.current = setTimeout(() => setStatus(''),5000)
  }
  const run = useMemo(() => async (event,data) => {
    try { return await request(event,data) } catch (error) { announce(error.message); return null }
  },[])
  useEffect(() => {
    const connect = () => setConnected(true)
    const disconnect = () => setConnected(false)
    const update = (state) => {roomRef.current=state;setRoom(state)}
    const patch = (event) => {
      const next = mergeMatchDelta(roomRef.current,event)
      if (next) update(next)
      else request('match:snapshot').then((snapshot) => {
        if (!roomRef.current || snapshot.matchId !== roomRef.current.matchId || snapshot.match.version >= roomRef.current.match.version) update(snapshot)
      }).catch(() => {})
    }
    const session = ({account}) => setAccount(account)
    socket.on('connect',connect).on('disconnect',disconnect).on('session',session).on('room:update',update).on('match:event',patch)
    socket.connect()
    return () => {socket.off('connect',connect).off('disconnect',disconnect).off('session',session).off('room:update',update).off('match:event',patch);socket.disconnect()}
  },[])
  useEffect(() => {
    localStorage.setItem('arena-prefs',JSON.stringify(prefs))
    document.documentElement.dataset.theme = prefs.theme
    document.documentElement.dataset.contrast = prefs.contrast ? 'on' : 'off'
    document.documentElement.dataset.motion = prefs.motion ? 'on' : 'off'
  },[prefs])
  const guestAvatar = prefs.guestAvatar
  const guestPhotoPending = !account && room?.seats.some((seat) =>
    seat.yours && !seat.abandoned && seat.avatar !== (guestAvatar ?? '🎲'))
  useEffect(() => {
    if (connected && guestPhotoPending) run('player:guest-avatar',{avatar:guestAvatar})
  },[connected,guestPhotoPending,guestAvatar,room?.code,run])
  const online = channel === 'online'
  const match = online ? room?.match : local?.match
  const currentRules = match?.rules || (online && room ? rulesFor(room.settings.mode,room.settings.custom,true) : rulesFor(mode,custom))
  const previewPlayers = online && room?.seats.length >= 2 ? room.seats : seats.slice(0,count)
  const players = match?.players || previewPlayers
  const board = useMemo(() => generateBoard(players.length,{safeInterval:currentRules.safeInterval}),[players.length,currentRules.safeInterval])
  const active = players[match?.active]
  const owner = room?.seats[match?.active]
  const canMove = !!match && (!online ? !active?.bot : connected && owner?.yours && !owner.abandoned && !owner.bot)
  const legal = useMemo(() => canMove && match?.phase === 'WAITING_FOR_MOVE' ? moves(match,board) : [],[match,board,canMove])
  const refresh = (next) => {
    localRef.current = next
    setLocal(next)
    if (next) {
      localStorage.setItem('arena-local-v1',JSON.stringify(next))
      setSaved(next)
    }
  }
  function start() {
    try {
      unlockSound()
      const rules = rulesFor(mode,custom)
      const roster = seats.slice(0,count).map((seat,i) => ({...seat,name:seat.name.trim() || names[i],avatar:i===0 && !seat.bot ? (account?.avatar || prefs.guestAvatar || seat.avatar) : seat.avatar}))
      const match = createMatch(roster,rules,randomStart(count))
      setZoom(1)
      refresh({match,history:[],deadline:rules.seconds ? Date.now()+rules.seconds*1000 : null})
    } catch (error) { announce(error.message) }
  }
  function localAction(action,current = localRef.current) {
    if (!current) return
    const currentMatch = current.match
    const currentBoard = generateBoard(currentMatch.players.length,currentMatch.rules)
    const next = applyAction(currentMatch,currentBoard,currentMatch.active,action)
    refresh({match:next, history:[...current.history,{...next.event,version:next.version}].slice(-40),
      deadline:next.phase !== 'FINISHED' && next.rules.seconds ? Date.now() + next.rules.seconds*1000 : null})
  }
  async function act(action) {
    if (!canMove || sending.current) return
    unlockSound()
    if (!online) {
      try { localAction(action) } catch (error) {announce(error.message)}
      return
    }
    sending.current = true
    try { await run('match:action',{id:uniqueId(),matchId:room.matchId,version:match.version,playerId:active.id,action}) }
    finally { sending.current = false }
  }
  useEffect(() => {
    if (online || !match || match.phase === 'FINISHED' || (!active?.bot && !local.deadline)) return
    const timeout = setTimeout(() => {
      if (localRef.current !== local) return
      localAction(botAction(match,board,active.bot || 'normal'),local)
    },active.bot ? 570 : Math.max(0,local.deadline-Date.now()))
    return () => clearTimeout(timeout)
  },[online,local,match,active,board])
  const deadline = match?.phase !== 'FINISHED' && (online ? room?.deadline : local?.deadline)
  useEffect(() => {
    if (!deadline) return
    setNow(Date.now())
    const interval = setInterval(() => setNow(Date.now()),250)
    return () => clearInterval(interval)
  },[deadline])
  useEffect(() => {if (match) return startMusic(prefs.volume*prefs.music/10_000)},[!!match,prefs.volume,prefs.music])
  const matchVersion = match?.version
  useEffect(() => {
    if (!matchVersion || !match) return
    const won = match.phase === 'FINISHED'
    const defeat = won && online && room.seats.some(({yours}) => yours)
      && !match.winners.some((winner) => room.seats[winner].yours)
    playSound(defeat ? {kind:'defeat'} : match.event,won && !defeat,prefs.volume*prefs.effects/10_000)
  },[matchVersion,match?.phase])
  async function leave() {
    if (!online) {
      if (match?.phase === 'FINISHED') {
        localStorage.removeItem('arena-local-v1')
        setSaved(null)
      }
      refresh(null)
    } else if (await run('room:leave') !== null) {
      setRoom(null)
      roomRef.current = null
      if (inviteCode) history.replaceState(null,'',location.pathname)
    }
  }
  async function copyInvite() {
    const url = new URL(location.href)
    url.searchParams.set('sala',room.code)
    try {
      await navigator.clipboard.writeText(url.href)
      announce('Link de convite copiado.')
    } catch {
      setInviteLink(url.href)
      setModal('invite')
    }
  }
  function updatePref(key,value) { setPrefs((old) => ({...old,[key]:value})) }
  function changeChannel(next) {
    setChannel(next)
    localStorage.setItem('arena-channel',JSON.stringify(next))
    setZoom(1)
  }
  return <>
    <header className="topbar"><div className="top-inner">
      <a className="brand" href={location.pathname}><span className="brand-icon"><Dices size={23}/></span><span>Ludo <b>Arena</b></span></a>
      <nav aria-label="Menu principal"><button className="nav-active" type="button" onClick={() => changeChannel(channel)}><Dices size={17}/> Jogar</button>
        <button type="button" onClick={() => setModal('learn')}><BookOpen size={17}/> Como jogar</button></nav>
      <div className="head-actions"><button type="button" className="icon-button sound-head" aria-label={prefs.volume ? 'Silenciar' : 'Ativar som'} onClick={() => {unlockSound();updatePref('volume',prefs.volume ? 0 : 55)}}>
        {prefs.volume ? <Volume2 size={19}/> : <VolumeX size={19}/>}</button>
        <button type="button" className="icon-button" aria-label="Configurações" onClick={() => setModal('prefs')}><Settings size={19}/></button>
        <button type="button" className="guest" onClick={() => setModal('account')}>{account?.avatar || prefs.guestAvatar ? <span><Avatar value={account?.avatar || prefs.guestAvatar}/></span> : <UserRound size={16}/>}<span>{account?.name || 'Convidado'}</span><ChevronDown size={13}/></button>
      </div>
    </div></header>
    <main className="main">
      <section className="intro">
        <div className="intro-icon" aria-hidden="true"><Dices size={24}/></div>
        <div><h1>{match ? 'Sala de jogo' : 'Prepare a partida'}</h1>
          <p>{match ? modes[match.rules.mode] + ' · ' + players.length + ' jogadores' : 'O clássico jogo de tabuleiro, no seu ritmo.'}</p></div>
      </section>
      <div className="game-layout">
        <aside className="left-column">
          <section className="card control-card">
            <header className="panel-heading">
              <span className="panel-icon">{match ? <Dices size={19}/> : <Settings size={18}/>}</span>
              <div><h2>{match ? 'Sua partida' : room && online ? 'Lobby' : 'Configurar partida'}</h2>
                <p>{match ? 'Acompanhe os turnos e as peças.' : room && online ? 'Convide jogadores e marque sua prontidão.' : 'Escolha como você quer jogar.'}</p></div>
            </header>
            <div className="channel-tabs" aria-label="Modalidade">
              <button className={!online ? 'active' : ''} aria-pressed={!online} type="button" onClick={() => changeChannel('local')}><Monitor size={17}/> Local</button>
              <button className={online ? 'active' : ''} aria-pressed={online} type="button" onClick={() => changeChannel('online')}><Globe size={17}/> Online</button>
            </div>
            {match ? <GamePanel match={match} board={board} players={players} legal={legal} diceStyle={prefs.diceStyle} canMove={canMove} act={act} history={online ? room.history : local.history}
              turnSeconds={deadline ? Math.max(0,Math.ceil((deadline-now)/1000)) : null} leave={leave} room={online ? room : null} invite={copyInvite} abandon={(id) => {setDeparture(id);setModal('abandon')}}/>
              : online ? (room ? <Lobby room={room} run={run} onLeave={leave} invite={copyInvite}/>
                : <OnlineSetup run={run} invite={inviteCode} ready={connected} account={account}/>)
                : <Setup count={count} setCount={setCount} seats={seats} setSeats={setSeats} mode={mode} setMode={(value) => {setMode(value);setCount((n) => Math.min(n,limitFor(value)))}} custom={custom} setCustom={setCustom} start={start}
                  resume={saved?.match.phase !== 'FINISHED' && saved ? () => refresh({...saved,deadline:saved.match.rules.seconds ? Date.now()+saved.match.rules.seconds*1000 : null}) : null}/>}
          </section>
          {online && room && <Chat room={room} run={run} enabled={prefs.chat}/>}
          {online && !connected && <p className="connection-note" role="status"><span/> Reconectando ao servidor…</p>}
        </aside>
        <section className="card board-card" ref={boardCard}>
          <header className="board-heading"><div><h2>Tabuleiro</h2><p><Users size={15}/> {players.length} jogadores <span>·</span> {board.trackLength} casas</p></div>
            <div className="zoom-controls">
              <button className="icon-button" type="button" aria-label="Diminuir zoom" disabled={zoom === 1} onClick={() => setZoom((z) => Math.max(1,z-.25))}><Minus size={16}/></button>
              <span>{Math.round(100*zoom)}%</span>
              <button className="icon-button" type="button" aria-label="Ampliar tabuleiro" disabled={zoom === 2.5} onClick={() => setZoom((z) => Math.min(2.5,z+.25))}><Plus size={16}/></button>
              <button className="icon-button full-screen" type="button" aria-label="Tela cheia" onClick={() => {
                if (document.fullscreenElement) document.exitFullscreen()
                else if (boardCard.current.requestFullscreen) boardCard.current.requestFullscreen().catch(() => setZoom(1.5))
                else setZoom(1.5)
              }}><Maximize size={17}/></button>
            </div>
          </header>
          <div className="board-stage"><Board board={board} players={players} match={match} legal={legal} onMove={(token) => act({type:'move',token})} zoom={zoom} onZoom={setZoom}/></div>
          <footer className="board-legend"><span><Star size={16} className="legend-star"/> Casa segura</span><span><i className="lane-marker"/> Corredor final</span>
            <span className="legend-hint"><Expand size={14}/> Use os controles para ampliar</span></footer>
        </section>
      </div>
      <footer className="page-footer"><span><Dices size={15}/> Ludo Arena</span><button type="button" onClick={() => setModal('learn')}>Regras do jogo <ChevronRight size={15}/></button></footer>
    </main>
    {status && modal !== 'account' && modal !== 'prefs' && <div className="toast" role="status">{status}<button type="button" className="icon-button" aria-label="Dispensar aviso" onClick={() => setStatus('')}><X size={16}/></button></div>}
    {modal === 'learn' && <Dialog title="Como jogar" close={() => setModal(null)}>
      <p>Leve suas quatro peças da base até a chegada. No seu turno, lance o dado e escolha uma das peças destacadas.</p>
      <ul className="tutorial"><li><Dices/> Tire 6 para sair da base e ganhar uma jogada extra. O terceiro 6 seguido encerra sua vez.</li>
        <li><Star/> Estrelas marcam casas seguras. Peças de jogadores diferentes podem dividir essas casas sem captura.</li>
        <li><Shield/> Em casas comuns você captura adversários e os envia de volta à base. Aliados ficam protegidos.</li>
        <li><Trophy/> Complete a volta e entre no seu corredor. Você precisa do valor exato para chegar.</li></ul>
      <button type="button" className="primary" onClick={() => setModal(null)}>Entendi <Check size={16}/></button>
    </Dialog>}
    {modal === 'prefs' && <Dialog title="Configurações" close={() => setModal(null)}><div className="form-stack">
      {status && <p role="status">{status}</p>}
      <label>Estilo do dado<select value={prefs.diceStyle} onChange={(e) => updatePref('diceStyle',e.target.value)}>
        {Object.entries(diceStyles).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <span className="die dice-sample" data-style={prefs.diceStyle} aria-hidden="true">⚄</span>
      {!account && <><PhotoPicker onError={announce} onPhoto={(photo) => updatePref('guestAvatar',photo)}/>
        {prefs.guestAvatar && <button className="quiet" type="button" onClick={() => updatePref('guestAvatar',null)}>Remover foto local</button>}
      </>}
      <label>Tema<select value={prefs.theme} onChange={(e) => updatePref('theme',e.target.value)}><option value="light">Claro</option><option value="dark">Escuro</option></select></label>
      {[['contrast','Alto contraste'],['motion','Animações'],['chat','Conversa da sala']].map(([key,label]) => <label key={key} className="checkbox"><input type="checkbox" checked={prefs[key]} onChange={(e) => updatePref(key,e.target.checked)}/>{label}</label>)}
      {[['volume','Volume geral'],['effects','Efeitos sonoros'],['music','Música']].map(([key,label]) => <label key={key}>{label}<input type="range" min="0" max="100" value={prefs[key]} onChange={(e) => {unlockSound();updatePref(key,+e.target.value)}}/></label>)}
    </div></Dialog>}
    {modal === 'account' && <Dialog title={account ? 'Minha conta' : 'Entrar no Ludo Arena'} close={() => setModal(null)}>
      {!connected && <p>Conecte-se ao servidor para acessar a conta.</p>}
      {status && <p className="inline-status" role="status">{status}</p>}
      <Account account={account} setAccount={setAccount} run={run} announce={announce}/>
      {!account && <button className="quiet full" type="button" onClick={() => setModal(null)}>Continuar como convidado</button>}
    </Dialog>}
    {modal === 'abandon' && <Dialog title="Abandonar vaga?" close={() => setModal(null)}>
      <p>Você perderá o controle desta vaga. As outras vagas do seu dispositivo continuam na partida.</p>
      <button type="button" className="primary" onClick={async () => {
        if (await run('participant:abandon',{playerId:departure}) !== null) setModal(null)
      }}>Confirmar abandono</button>
    </Dialog>}
    {modal === 'invite' && <Dialog title="Link de convite" close={() => setModal(null)}><label>Compartilhe este endereço<input value={inviteLink} readOnly onFocus={(e) => e.target.select()}/></label></Dialog>}
  </>
}

createRoot(document.getElementById('root')).render(<App/>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(async () => {
    const registration = await navigator.serviceWorker.ready
    const urls = performance.getEntriesByType('resource').map(({name}) => name)
    registration.active?.postMessage({type:'CACHE_ASSETS',urls})
  }).catch(() => {})
}
