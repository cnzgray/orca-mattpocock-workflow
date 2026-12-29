/** Opaque per-claim handles. Only the worker knows the corresponding paths. */
export const BOT_PREFIX = 'bot-target:'
export const BOT_STATES = ['bound', 'unbound', 'choose', 'identity', 'profile', 'format', 'host', 'setup', 'catalog', 'remote', 'disabled'] as const
export type BotState = (typeof BOT_STATES)[number]
export interface BotPanel {
  state: BotState
  choices: { id: string; name: string }[]
  selected: string | null
}
