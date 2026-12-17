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
export type StartConversationRequest = components['schemas']['StartConversationRequest'];
export type ChatMessageRequest = components['schemas']['ChatMessageRequest'];
export type ChatTurnResponse = components['schemas']['ChatTurnResponse'];
export type ChatRunState = components['schemas']['ChatRunState'];
export type ConversationResponse = components['schemas']['ConversationResponse'];
export type ConversationMessage = components['schemas']['ConversationMessage'];
export type ConversationSummary = components['schemas']['ConversationSummary'];
export type RenameConversationRequest = components['schemas']['RenameConversationRequest'];
export type SavedListStatus = components['schemas']['SavedListStatus'];
export type ListSummary = components['schemas']['ListSummary'];
export type ListResponse = components['schemas']['ListResponse'];
export type UpdateListRequest = components['schemas']['UpdateListRequest'];
