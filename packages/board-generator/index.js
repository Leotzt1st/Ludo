// @ts-check

export const MAX_PLAYERS = 20
export const CLASSIC_LIMIT = 8

export const identities = [
  { color: '#EF233C', symbol: '●', name: 'Vermelho' },
  { color: '#1677FF', symbol: '■', name: 'Azul' },
  { color: '#32B643', symbol: '▲', name: 'Verde' },
  { color: '#F5C518', symbol: '◆', name: 'Amarelo' },
  { color: '#9333EA', symbol: '★', name: 'Roxo' },
  { color: '#FF7900', symbol: '⬢', name: 'Laranja' },
  { color: '#EC4899', symbol: '♥', name: 'Rosa' },
  { color: '#06B6D4', symbol: '✚', name: 'Ciano' },
  { color: '#9A653E', symbol: '9', name: 'Caramelo' },
  { color: '#435586', symbol: '10', name: 'Índigo' },
  { color: '#779C29', symbol: '11', name: 'Oliva' },
  { color: '#AA315D', symbol: '12', name: 'Framboesa' },
  { color: '#1C857A', symbol: '13', name: 'Petróleo' },
  { color: '#DC8FAC', symbol: '14', name: 'Rosa-claro' },
  { color: '#896DC6', symbol: '15', name: 'Lavanda' },
  { color: '#C74823', symbol: '16', name: 'Terracota' },
  { color: '#52636C', symbol: '17', name: 'Grafite' },
  { color: '#83A6EC', symbol: '18', name: 'Azul-claro' },
  { color: '#66C9A0', symbol: '19', name: 'Menta' },
  { color: '#C3943D', symbol: '20', name: 'Ocre' },
]

/** @typedef {[number, number]} Point */
/** @type {Point} */
const center = [500, 500]
/** @type {(a:Point, b:Point, t:number) => Point} */
const lerp = ([x, y], [a, b], t) => [x + (a - x) * t, y + (b - y) * t]
/** @type {(radius:number, angle:number) => Point} */
const point = (radius, angle) => [500 + radius * Math.cos(angle), 500 + radius * Math.sin(angle)]
/** @type {(point:Point) => Point} */
const squarePoint = ([x, y]) => [50 + (x + 0.5) * 60, 50 + (y + 0.5) * 60]
/** @param {Point} point @param {number} times @returns {Point} */
function rotate(point, times) {
  let [x, y] = point
  for (let i = 0; i < times; i++) [x, y] = [14 - y, x]
  return [x, y]
}

/** @param {number} sector */
function squareGeometry(sector) {
  /** @param {Point} p */
  const at = (p) => squarePoint(rotate(p, sector))
  /** @type {Point[]} */
  const path = [[1, 6], [2, 6], [3, 6], [4, 6], [5, 6], [6, 5],
    [6, 4], [6, 3], [6, 2], [6, 1], [6, 0], [7.25, 0]]
  return {
    track: path.map(at),
    base: at([2.5, 2.5]), baseSize: 338,
    lane: Array.from({length: 5}, (_, i) => at([i + 1, 7])),
    finish: at([6.3, 7]), wedge: ([at([6, 6]), at([6, 8])]).map(([x,y]) => [
      x === 440 ? 410 : x === 560 ? 590 : x, y === 440 ? 410 : y === 560 ? 590 : y,
    ]),
    cellSize: 59, rotation: 0, trackRotation: 0,
  }
}

/** @param {number} sector @param {number} count */
function polygonGeometry(sector, count, cells = 12) {
  const angle = -Math.PI / 2 - Math.PI / count + sector * Math.PI * 2 / count
  const offset = Math.PI * 2 / count
  const first = point(347, angle)
  const last = point(347, angle + offset)
  const end = (cells - 0.85) / cells
  const entry = lerp(first, last, end)
  const laneAngle = Math.atan2(entry[1] - 500, entry[0] - 500)
  const trackRotation = (angle + offset / 2 + Math.PI / 2) * 180 / Math.PI
  return {
    track: Array.from({length: cells}, (_, i) => lerp(first, last, 0.85 / cells + i * (end - 0.85 / cells) / (cells - 1))),
    base: point(414, angle + offset / 2), baseSize: Math.min(149, 670 * Math.sin(Math.PI / count)),
    lane: Array.from({length: 5}, (_, i) => lerp(entry, center, 0.23 + i * 0.105)),
    finish: lerp(entry, center, 0.76),
    wedge: [point(100, angle + offset / 2), point(100, angle + offset * 1.5)],
    cellSize: Math.min(30, 694 * Math.sin(Math.PI / count) / cells * 0.84, count > CLASSIC_LIMIT ? 21 : 30), trackRotation, rotation: laneAngle * 180 / Math.PI,
  }
}

/** @param {number} playerCount */
export function generateBoard(playerCount, {safeInterval = 3} = {}) {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > MAX_PLAYERS) throw new RangeError('Use de 2 a 20 jogadores.')
  const square = playerCount === 2 || playerCount === 4
  const sectorCount = square ? 4 : playerCount
  const cells = playerCount > CLASSIC_LIMIT ? 6 : 12
  const trackLength = sectorCount * cells
  if (!Number.isInteger(safeInterval) || safeInterval < 1 || cells % safeInterval) throw new RangeError('O intervalo deve dividir o setor.')
  const shapes = Array.from({length: sectorCount}, (_, i) => square ? squareGeometry(i) : polygonGeometry(i, sectorCount, cells))
  const sectors = shapes.map((shape, sector) => {
    const player = playerCount === 2 ? [0, null, 1, null][sector] : sector
    const start = sector * cells
    return {...shape, sector, player, start, entry: (start - 1 + trackLength) % trackLength}
  })
  const track = sectors.flatMap(({ track, sector, player, trackRotation }) => track.map(([x,y], offset) => {
    const index = sector * cells + offset
    const isSafe = index % safeInterval === 0
    return { id: 't' + index, index, sector, owner: offset === 0 ? player : null,
      type: offset === 0 && player !== null ? /** @type {const} */ ('START') : isSafe ? /** @type {const} */ ('SAFE') : /** @type {const} */ ('TRACK'),
      isSafe, x, y, rotation:trackRotation, next: 't' + ((index + 1) % trackLength) }
  }))
  const players = sectors.filter(({player}) => player !== null).map((sector) => {
    // On polygons the preceding sector's last cell anchors this player's private lane.
    const geometry = square ? sector : sectors[(sector.sector + sectorCount - 1) % sectorCount]
    const lane = [...geometry.lane, geometry.finish].map(([x,y], i) => ({
      id: 'p' + sector.player + '-' + i, type: i === 5 ? /** @type {const} */ ('FINISH') : /** @type {const} */ ('HOME_LANE'), owner: sector.player, x, y, rotation:geometry.rotation,
    }))
    const angle = sector.trackRotation * Math.PI / 180
    const baseSlots = Array.from({length: 4}, (_, i) => {
      const x = (i % 2 ? 1 : -1) * sector.baseSize * 0.16
      const y = (i >= 2 ? 1 : -1) * sector.baseSize * 0.16
      return {
        id: 'b' + sector.player + '-' + i, type: /** @type {const} */ ('BASE'), owner: sector.player,
        x: sector.base[0] + x * Math.cos(angle) - y * Math.sin(angle),
        y: sector.base[1] + x * Math.sin(angle) + y * Math.cos(angle),
      }
    })
    return {...sector, lane, baseSlots, wedge: geometry.wedge, rotation: geometry.rotation}
  })
  const adjacency = Object.fromEntries(track.map(({id, next}) => [id, [next]]))
  for (const player of players) {
    adjacency['t' + player.entry].push(player.lane[0].id)
    player.lane.forEach((cell, i) => { adjacency[cell.id] = player.lane[i + 1] ? [player.lane[i + 1].id] : [] })
    player.baseSlots.forEach((cell) => { adjacency[cell.id] = ['t' + player.start] })
  }
  return {
    id: 'arena-v1-' + playerCount + '-' + safeInterval, version: 1,
    square, track, trackLength, sectors, players, cellSize: shapes[0].cellSize,
    safeCells: track.filter(({isSafe}) => isSafe), finish: trackLength + 5, adjacency,
  }
}

/** @param {ReturnType<typeof generateBoard>} board @param {number} player @param {number} position @param {number} token */
export function tokenCell(board, player, position, token) {
  const seat = board.players[player]
  if (position === -1) return seat.baseSlots[token]
  if (position < board.trackLength) return board.track[(seat.start + position) % board.trackLength]
  return seat.lane[position - board.trackLength]
}
