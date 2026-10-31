// Short names for the generated contract of the packs service (schema.ts, from its OpenAPI).
import { components } from './schema';

export type SuggestRequest = components['schemas']['SuggestRequest'];
export type SuggestResponse = components['schemas']['SuggestResponse'];
export type MeResponse = components['schemas']['MeResponse'];
export type SuggestedWord = components['schemas']['SuggestedWord'];
export type Level = SuggestedWord['level'];
