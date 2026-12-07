import React, {useEffect,useMemo,useRef} from 'react'
import {identities, tokenCell} from '../../../packages/board-generator/index.js'

const xy = (points) => points.map((point) => point.join(',')).join(' ')
const star = Array.from({length:10},(_, i) => {
  const a = -Math.PI / 2 + i * Math.PI / 5
  const r = i % 2 ? 0.43 : 1
  return [Math.cos(a)*r,Math.sin(a)*r]
})

function Pawn({piece, size, enabled, stepPoints, onMove}) {
  const group = useRef(null)
  const {x,y,player,token,identity} = piece
  useEffect(() => {
    if (!stepPoints?.length || document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const frames = [...stepPoints,[x,y]].map(([px,py]) => ({transform:'translate(' + px + 'px,' + py + 'px)'}))
    const animation = group.current?.animate(frames,{duration:Math.min(520,frames.length*96),easing:'linear'})
    return () => animation?.cancel()
  },[stepPoints,x,y])
  return <g ref={group} className={'pawn' + (enabled ? ' movable' : '')} transform={'translate(' + x + ' ' + y + ')'}
    role={enabled ? 'button' : undefined} tabIndex={enabled ? 0 : undefined} aria-label={'Mover peça ' + (token + 1)}
    onClick={enabled ? () => onMove(token) : undefined} onKeyDown={enabled ? (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onMove(token) }
    } : undefined} style={{'--piece':identity.color}} data-token={player + '-' + token}>
    <g transform={'scale(' + size / 44 + ')'}>
      {enabled && <circle className="pawn-ring" r="26"/>}
      <ellipse cy="19" rx="21" ry="7" fill="#261744" opacity=".21"/>
      <ellipse cy="11" rx="20" ry="11" fill={identity.color} stroke="#211a33" strokeWidth="2"/>
      <path d="M -15 10 Q -12 3 -8 -11 L 8 -11 Q 12 3 15 10 Q 0 20 -15 10Z" fill={identity.color} stroke="#211a33" strokeWidth="2"/>
      <path d="M -15 10 Q -12 3 -8 -11 L 8 -11 Q 12 3 15 10 Q 0 20 -15 10Z" fill="url(#pawn-shade)"/>
      <circle cy="-12" r="12.6" fill={identity.color} stroke="#211a33" strokeWidth="2"/>
      <circle cy="-12" r="12" fill="url(#pawn-shade)"/>
      <ellipse cx="-4" cy="-18" rx="5" ry="2.4" fill="#fff" opacity=".68" transform="rotate(-24 -4 -18)"/>
      <text y="10" className="pawn-symbol" textAnchor="middle" fontSize="12">{identity.symbol}</text>
    </g>
  </g>
}

export function Board({board, players, match, legal, onMove, zoom, onZoom}) {
  const list = players.flatMap((player, i) => (player.tokens || Array(4).fill(-1)).map((position, token) => {
    const cell = tokenCell(board,i,position,token)
    return {player:i,token,position,cell,x:cell.x,y:cell.y,identity:identities[player.color ?? i]}
  }))
  const groups = Map.groupBy ? Map.groupBy(list,(piece) => piece.cell.id) : list.reduce((map,piece) => {
    if (!map.has(piece.cell.id)) map.set(piece.cell.id,[])
    map.get(piece.cell.id).push(piece)
    return map
  },new Map())
  const cells = [...board.track, ...board.players.flatMap((seat) => seat.lane.slice(0,5))]
  const scale = board.square ? 1 : 0.85
  const event = match?.event
  const motion = useMemo(() => event?.kind === 'move' ? Array.from({length:event.from < 0 ? 1 : event.to-event.from},(_,i) => {
    const cell = tokenCell(board,event.player,event.from + i,event.token)
    return [cell.x,cell.y]
  }) : null,[event,board])
  const returnMotion = useMemo(() => {
    if (event?.kind !== 'move' || !event.captured.length) return null
    const {x,y} = tokenCell(board,event.player,event.to,event.token)
    return [[x,y]]
  },[event,board])
  const size = zoom === 1 ? '100%' : (zoom * 100) + '%'
  return <div className={'board-scroll' + (zoom > 1 ? ' zoomed' : '')}>
    <svg xmlns="http://www.w3.org/2000/svg" className="board" viewBox="0 0 1000 1000"
      aria-label={'Tabuleiro para ' + players.length + ' jogadores'} style={{width:size}}
      onDoubleClick={() => onZoom(zoom === 1 ? 1.5 : 1)}>
      <defs>
        <linearGradient id="pawn-shade" x1="0" x2=".9" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".45"/>
          <stop offset=".45" stopColor="#fff" stopOpacity="0"/>
          <stop offset="1" stopColor="#1f1237" stopOpacity=".35"/>
        </linearGradient>
        <filter id="base-shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="5" stdDeviation="7" floodColor="#211740" floodOpacity=".17"/>
        </filter>
      </defs>
      {board.square ? <rect x="42" y="42" width="916" height="916" rx="30" fill="#37304e"/>
        : <polygon points={xy(board.sectors.map(({track}) => track[0]))} fill="#e6ddfa" stroke="#8f81ad" strokeWidth="3"/>}
      <polyline points={xy([...board.track,board.track[0]].map(({x,y}) => [x,y]))} fill="none" stroke="#3f3754"
        strokeWidth={board.cellSize+5} strokeLinejoin="round"/>
      {board.sectors.map(({start}) => {
        const from = board.track[(start-1+board.trackLength)%board.trackLength]
        const to = board.track[start]
        return <line key={start} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#b0a3c2" strokeWidth={board.cellSize*.40}/>
      })}
      {board.sectors.map((sector) => {
        const [x,y] = sector.base
        const active = sector.player !== null
        const identity = active ? identities[players[sector.player].color ?? sector.player] : null
        const d = sector.baseSize
        return <g key={sector.sector} aria-label={active ? 'Base de ' + players[sector.player].name : 'Base inativa'}>
          <g transform={'rotate('+sector.trackRotation+' '+x+' '+y+')'}><rect x={x-d/2} y={y-d/2} width={d} height={d} rx={board.square ? 22 : 30}
            fill={identity?.color || '#968eaa'} stroke="#37304e" strokeWidth={board.square ? 5 : 3}/>
          <rect x={x-d/2+9} y={y-d/2+9} width={d-18} height={d-18} rx="18"
            fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="2"/>
          <rect x={x-d*.365} y={y-d*.365} width={d*.73} height={d*.73} rx={d*.20}
            fill="#fffaf6" fillOpacity={active ? '.96' : '.74'} filter="url(#base-shadow)"/></g>
          {active && board.players[sector.player].baseSlots.map((slot) => <circle key={slot.id} data-cell={slot.id} cx={slot.x} cy={slot.y}
            r={d*.105} fill={identity.color} fillOpacity=".14" stroke={identity.color} strokeOpacity=".42" strokeWidth="2"/>)}
          {!active && <text x={x} y={y+13} textAnchor="middle" fill="#635b74" fontSize="38">—</text>}
        </g>
      })}
      {!board.square && <circle cx="500" cy="500" r="104" fill="#3f3754"/>}
      {board.players.map((seat,i) => <React.Fragment key={i}>
        {!board.square && <path d={'M'+ [board.track[seat.entry],...seat.lane].map(({x,y}) => x+','+y).join(' L')} fill="none" stroke="#3f3754" strokeWidth={board.cellSize+4} />}
        <polygon data-cell={seat.lane[5].id} points={xy([[500,500],...seat.wedge])}
          fill={identities[players[i].color ?? i].color} stroke="#3f3754" strokeWidth="3">
          <title>{'Chegada de ' + players[i].name}</title>
        </polygon>
      </React.Fragment>)}
      {board.square && board.sectors.filter((seat) => seat.player === null).map((seat) => <polygon key={seat.sector}
        points={xy([[500,500],...seat.wedge])} fill="#b4aabd" stroke="#3f3754" strokeWidth="3"/>)}
      <circle cx="500" cy="500" r={board.square ? 22 : 25} fill="#3f3754"/>
      <polygon points={xy(star)} transform="translate(500 500) scale(13)" fill="#fff3bc"/>
      {cells.map((cell) => {
        const d = cell.id.startsWith('t') ? board.cellSize : (board.square ? board.cellSize : board.cellSize*.86)
        const color = cell.owner != null ? identities[players[cell.owner].color ?? cell.owner].color : null
        const title = cell.type === 'HOME_LANE' ? 'Corredor final' : cell.type === 'START' ? 'Saída · casa segura' : cell.isSafe ? 'Casa segura' : 'Casa comum'
        return <g key={cell.id} data-cell={cell.id} data-safe={cell.isSafe || undefined}>
          <title>{title}</title>
          <rect x={cell.x-d/2} y={cell.y-d/2} width={d} height={d} rx={board.square ? '3' : '4'}
            transform={cell.rotation ? 'rotate('+cell.rotation+' '+cell.x+' '+cell.y+')' : undefined}
            fill={cell.type === 'HOME_LANE' ? color : '#fffdfb'} stroke={cell.type === 'START' ? color : '#463c55'} strokeWidth={cell.type === 'START' ? '3' : '1.8'}/>
          {cell.isSafe && <polygon points={xy(star)} transform={'translate('+cell.x+' '+cell.y+') scale('+d*.28+')'}
            fill={cell.type === 'START' ? color : '#f6c951'} stroke="#574221" strokeWidth=".07"/>}
        </g>
      })}
      {legal.map(({cell,token}) => <rect key={token} x={cell.x-board.cellSize*.42} y={cell.y-board.cellSize*.42}
        width={board.cellSize*.84} height={board.cellSize*.84} rx="6" fill="none" stroke="#7654e9" strokeWidth="4" strokeDasharray="7 4" />)}
      {list.map((piece) => {
        const stack = groups.get(piece.cell.id)
        const index = stack.indexOf(piece)
        const spread = stack.length > 1 ? Math.min(board.cellSize*.24,15) : 0
        const angle = index*2*Math.PI/stack.length
        const shifted = {...piece,x:piece.x+Math.cos(angle)*spread,y:piece.y+Math.sin(angle)*spread}
        const d = piece.position === -1 ? (board.square ? 49 : 30) : Math.min(board.cellSize*.83,48) * (stack.length > 1 ? .57 : scale)
        const moving = event?.player === piece.player && event?.token === piece.token
        const captured = event?.captured?.some(({player,token}) => player === piece.player && token === piece.token)
        return <Pawn key={piece.player+'-'+piece.token} piece={shifted} size={d} onMove={onMove}
          enabled={match?.active === piece.player && legal.some(({token}) => token === piece.token)}
          stepPoints={moving ? motion : captured ? returnMotion : null}/>
      })}
    </svg>
  </div>
}
