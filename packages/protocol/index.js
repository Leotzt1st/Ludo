import {z} from 'zod'

export const name = z.string().trim().min(1).max(28)
export const code = z.string().trim().toUpperCase().regex(/^[A-Z2-9]{8}$/)
export const mode = z.enum(['classic', 'quick', 'competitive', 'teams', 'custom'])
export const difficulty = z.enum(['easy', 'normal', 'hard'])
export const roomSettings = z.object({
  name, capacity: z.number().int().min(2).max(8), private: z.boolean(),
  password: z.string().max(80).optional(), spectators: z.boolean().default(true), botOnDisconnect: z.boolean().default(false),
  mode, custom: z.object({
    tokens: z.number().int().min(1).max(4), safeInterval: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(6)]),
    entry: z.number().int().min(1).max(6), captures: z.boolean(), blocks: z.boolean(),
    captureBonus: z.boolean(), finishBonus: z.boolean(), ranking: z.boolean(), seconds: z.number().int().min(10).max(180),
    teams: z.number().int().min(0).max(4).refine((n) => n !== 1), opening: z.boolean(),
  }).partial().default({}),
}).strict()
export const action = z.object({
  matchId: z.uuid(), id: z.uuid(), version: z.number().int().nonnegative(), playerId: z.uuid(),
  action: z.discriminatedUnion('type', [
    z.object({type:z.literal('roll')}).strict(),
    z.object({type:z.literal('move'), token:z.number().int().min(0).max(3)}).strict(),
  ]),
}).strict()

export const inputs = {
  'room:create': z.object({settings:roomSettings, player:name}).strict(),
  'room:join': z.object({code, name, password:z.string().max(80).optional(), spectator:z.boolean().optional()}).strict(),
  'room:leave': z.object({}),
  'room:update-settings': roomSettings,
  'room:lock': z.object({locked:z.boolean()}),
  'room:transfer': z.object({playerId:z.uuid()}),
  'participant:add': z.object({name, bot:difficulty.optional()}),
  'participant:remove': z.object({playerId:z.uuid()}),
  'participant:abandon': z.object({playerId:z.uuid()}),
  'player:ready': z.object({playerId:z.uuid(), ready:z.boolean()}),
  'player:color': z.object({playerId:z.uuid(), color:z.number().int().min(0).max(7)}),
  'match:start': z.object({}),
  'match:snapshot': z.object({}),
  'match:action': action,
  'chat:send': z.object({text:z.string().trim().min(1).max(240)}),
  'chat:report': z.object({id:z.uuid()}),
  'account:register': z.object({name, handle:z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/), password:z.string().min(10).max(100)}),
  'account:login': z.object({handle:z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,24}$/), password:z.string().min(10).max(100)}),
  'account:logout': z.object({}),
  'account:profile': z.object({}),
  'account:customize': z.object({avatar:z.enum(['🎲','🦊','🐼','🐸','🐯','🐱','🐙','🐝'])}),
  'ranking:list': z.object({}),
  'rooms:list': z.object({}),
}
