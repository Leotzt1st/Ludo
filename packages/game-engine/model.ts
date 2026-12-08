export type Mode = 'arena' | 'classic' | 'quick' | 'competitive' | 'teams' | 'custom'
export type Difficulty = 'easy' | 'normal' | 'hard'
export type Rules = {
  mode: Mode
  tokens: number
  safeInterval: number
  entry: number
  captures: boolean
  blocks: boolean
  captureBonus: boolean
  finishBonus: boolean
  ranking: boolean
  opening: boolean
  teams: number
  seconds: number
}
export type Action = {type: 'roll'} | {type: 'move'; token: number}
export type Participant = {
  id: string
  name: string
  color: number
  bot?: Difficulty | null
  avatar?: string
  account?: string | null
}
export type Player = Participant & {team: number | null; captures: number; tokens: number[]}
export type Capture = {player: number; token: number}
export type MatchEvent =
  | {kind: 'start'}
  | {kind: 'roll'; player: number; die: number; forfeited: boolean; movable: boolean}
  | {kind: 'move'; player: number; token: number; from: number; to: number; safe: boolean; captured: Capture[]; completed: boolean; die: number | null}
export type Match = {
  phase: 'WAITING_FOR_ROLL' | 'WAITING_FOR_MOVE' | 'FINISHED' | 'CANCELLED'
  active: number
  rules: Rules
  die: number | null
  sixes: number
  version: number
  ranking: number[]
  winners: number[]
  event: MatchEvent
  turns: number
  players: Player[]
}
