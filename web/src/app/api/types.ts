// Short names for the generated contract of the packs service (schema.ts, from its OpenAPI).
import { components } from './schema';

export type SuggestRequest = components['schemas']['SuggestRequest'];
export type SuggestResponse = components['schemas']['SuggestResponse'];
export type MeResponse = components['schemas']['MeResponse'];
export type SuggestedWord = components['schemas']['SuggestedWord'];
export type Level = SuggestedWord['level'];
export type Look = components['schemas']['Look'];
export type Palette = components['schemas']['Palette'];
export type LookRequest = components['schemas']['LookRequest'];
export type LookResponse = components['schemas']['LookResponse'];
export type LookTurn = components['schemas']['LookTurn'];
