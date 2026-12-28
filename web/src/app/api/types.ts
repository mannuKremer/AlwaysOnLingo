// Short names for the generated contract of the packs service (schema.ts, from its OpenAPI).
import { components } from './schema';

export type SuggestRequest = components['schemas']['SuggestRequest'];
export type SuggestResponse = components['schemas']['SuggestResponse'];
export type MeResponse = components['schemas']['MeResponse'];
export type ModelFailure = components['schemas']['ModelFailure'];
export type ModelProblem = components['schemas']['ModelProblem'];
export type SuggestedWord = components['schemas']['SuggestedWord'];
export type Level = SuggestedWord['level'];
export type Look = components['schemas']['Look'];
export type Palette = components['schemas']['Palette'];
export type LookRequest = components['schemas']['LookRequest'];
export type LookResponse = components['schemas']['LookResponse'];
export type LookTurn = components['schemas']['LookTurn'];
export type ChatSettings = components['schemas']['ChatSettings'];
export type StartChatSettings = components['schemas']['StartChatSettings'];
export type ChatRunState = components['schemas']['ChatRunState'];
export type MemoryResponse = components['schemas']['MemoryResponse'];
export type RememberedWord = components['schemas']['RememberedWord'];
export type Remembered = components['schemas']['Remembered'];
export type Comparison = components['schemas']['Comparison'];
export type ConversationResponse = components['schemas']['ConversationResponse'];
export type ConversationMessage = components['schemas']['ConversationMessage'];
export type ConversationSummary = components['schemas']['ConversationSummary'];
export type RenameConversationRequest = components['schemas']['RenameConversationRequest'];
export type SavedListStatus = components['schemas']['SavedListStatus'];
export type ListSummary = components['schemas']['ListSummary'];
export type ListResponse = components['schemas']['ListResponse'];
export type UpdateListRequest = components['schemas']['UpdateListRequest'];
export type TranscriptionResponse = components['schemas']['TranscriptionResponse'];
/** The languages to expect in a recording; the recording itself goes beside them, as a file. */
export type TranscriptionLanguages = Omit<
  components['schemas']['Body_transcribe_transcriptions_post'],
  'audio'
>;
