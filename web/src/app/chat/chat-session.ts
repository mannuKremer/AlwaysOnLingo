import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import {
  Subscription,
  TimeoutError,
  catchError,
  forkJoin,
  of,
  scan,
  throwError,
  timeout,
} from 'rxjs';
import { currentLocale } from '../../i18n';
import {
  ChatRunState,
  ConversationResponse,
  ModelFailure,
  ModelProblem,
  Remembered,
  SavedListStatus,
  SuggestedWord,
} from '../api/types';
import { config } from '../config';
import { Auth } from '../core/auth';
import { Track } from '../core/catalog';
import { ChatRuns } from '../core/chat-runs';
import { PacksApi } from '../core/packs-api';
import { SettingsStore } from '../core/settings';
import { HistoryStore } from './history/history-store';
import { ReplyComponent, replyComponent } from './reply/reply-components';
import { ToolCall, applyTurnEvent, startingTurn } from './streamed-turn';

/**
 * What went wrong with a reply. The model's own problems (busy, unusable_answer, timeout, failed) come from the
 * service; the others are what the page sees of the request.
 */
export type ReplyProblem = ModelProblem | 'unreachable' | 'invalid' | 'quota';

/** Problems that sending the same text again may fix. Not the quota, and not a request it refused. */
export function canRetry(problem: ReplyProblem | undefined): boolean {
  return problem !== 'quota' && problem !== 'invalid';
}

const MODEL_PROBLEMS: readonly ReplyProblem[] = ['busy', 'unusable_answer', 'timeout', 'failed'];

export type UndoState = 'running' | 'done' | 'failed';

export interface UserMessage {
  id: number;
  role: 'user';
  text: string;
}

export interface AssistantMessage {
  id: number;
  role: 'assistant';
  status: 'pending' | 'done' | 'stopped' | 'error';
  /** While pending: the step the service is on (research, choose, check), when it said. */
  step?: string;
  /** Words shown in the list before the reply ended, as the model wrote them. */
  found?: string[];
  /** Components the reply shows below its text, chosen by the model (generative UI). */
  components?: ReplyComponent[];
  /** The bot's short reply: what changed, or a question. */
  text?: string;
  /** Words this reply added to the list, and words it took out. */
  added?: string[];
  removed?: string[];
  /** Words it did not add, because the user already knows them. */
  alreadyKnown?: string[];
  /** What this reply changed in long term memory. Only of a reply that just came, not after a reload. */
  remembered?: Remembered;
  /** Undo of the words it remembered, once asked for. */
  undoRemembered?: UndoState;
  problem?: ReplyProblem;
  /** When the daily quota renews, for a 'quota' problem. */
  resetsAt?: Date;
}

export type ChatMessage = UserMessage | AssistantMessage;

/** Loading a saved conversation at /conversations/:id. */
export type LoadState = 'idle' | 'loading' | 'missing' | 'failed';

/** The conversation's list and My lists: never saved, saved as it is now, or changed since. */
export type SaveState = 'unsaved' | 'saved' | 'changed';

export const MIN_MESSAGE_LENGTH = 1;

/**
 * The conversation on screen. The service keeps it: each turn is an AG-UI run (ChatRuns) that ends
 * with the whole list of words; this class only mirrors it for the page.
 */
@Injectable({ providedIn: 'root' })
export class ChatSession {
  private readonly api = inject(PacksApi);
  private readonly runs = inject(ChatRuns);
  private readonly settingsStore = inject(SettingsStore);
  private readonly router = inject(Router);
  private readonly history = inject(HistoryStore);
  private request?: Subscription;
  /** The run in flight, so Stop can stop it in the service too. */
  private runId?: string;
  /** The list and languages before the turn in flight, to put back if it fails or is stopped. */
  private beforeTurn?: { words: SuggestedWord[]; track: Track | null };
  /** The found words last shown: the reducer keeps the same array until a new word comes. */
  private shownFound?: SuggestedWord[];
  private nextId = 1;
  private userId?: string;

  readonly messages = signal<ChatMessage[]>([]);
  /** Set by the first answer, or by loading /conversations/:id. */
  readonly conversationId = signal<string | null>(null);
  /** Its title: named by the model in the first answer with words, or by the user (Rename). */
  readonly title = signal<string | null>(null);
  /** The conversation's languages, fixed by its first message. */
  readonly track = signal<Track | null>(null);
  /** The current list of words, as the service returned it last. */
  readonly words = signal<SuggestedWord[]>([]);
  readonly loadState = signal<LoadState>('idle');
  /** The list saved from this conversation, if any, and whether it still holds the current words. */
  readonly savedList = signal<SavedListStatus | null>(null);
  readonly saving = signal(false);
  readonly saveFailed = signal(false);
  readonly saveState = computed<SaveState>(() => {
    const saved = this.savedList();
    return !saved ? 'unsaved' : saved.up_to_date ? 'saved' : 'changed';
  });
  private saveRequest?: Subscription;
  /** Goes up when a reply, or its Undo, changed long term memory, so an open Memory section asks again. */
  readonly memoryChanges = signal(0);

  readonly busy = computed(() =>
    this.messages().some((message) => message.role === 'assistant' && message.status === 'pending'),
  );
  /** The failed reply that Retry can send again: the latest message, while nothing else runs. */
  readonly retryable = computed(() => {
    const last = this.messages().at(-1);
    return last?.role === 'assistant' && last.status === 'error' && canRetry(last.problem)
      ? last
      : null;
  });
  readonly fromCatalog = computed(() => this.words().filter((word) => word.verified).length);
  /** What the latest reply changed, to mark it in the list. */
  private readonly latestReply = computed(() =>
    this.messages()
      .filter(
        (message): message is AssistantMessage =>
          message.role === 'assistant' && message.status === 'done',
      )
      .at(-1),
  );
  /** The reply in flight, once it has found words: its words are the latest change. */
  private readonly findingReply = computed(() =>
    this.messages().find(
      (message): message is AssistantMessage =>
        message.role === 'assistant' && message.status === 'pending' && !!message.found?.length,
    ),
  );
  readonly lastAdded = computed(
    () => this.findingReply()?.found ?? this.latestReply()?.added ?? [],
  );
  readonly lastRemoved = computed(() =>
    this.findingReply() ? [] : (this.latestReply()?.removed ?? []),
  );
  /**
   * Words of the latest reply that arrived together, at its end, so the list lands them one by one.
   * Words found while the model wrote arrived one at a time already; while a reply is pending, none.
   */
  readonly landing = computed(() => {
    const reply = this.latestReply();
    if (this.busy() || !reply) return [];
    const found = new Set(reply.found);
    return (reply.added ?? []).filter((word) => !found.has(word));
  });

  constructor() {
    // A conversation belongs to one user: any sign out or switch of account clears it,
    // whether the user chose it or the service refused the session.
    const auth = inject(Auth);
    effect(() => {
      const userId = auth.session()?.user.id;
      if (userId !== this.userId) {
        this.userId = userId;
        untracked(() => this.reset());
      }
    });

    // The languages belong to the conversation: picking others in the settings starts a new one.
    // The level may change between messages.
    effect(() => {
      const { target, helper } = this.settingsStore.settings();
      const track = untracked(this.track);
      if (track && (track.target !== target || track.helper !== helper)) {
        untracked(() => {
          this.reset();
          this.router.navigateByUrl('/chat');
        });
      }
    });
  }

  send(text: string): boolean {
    const clean = text.trim();
    const { target, helper, level } = this.settingsStore.settings();
    if (clean.length < MIN_MESSAGE_LENGTH || this.busy() || !target || !helper) {
      return false;
    }

    const replyId = this.nextId + 1;
    this.messages.update((messages) => [
      ...messages,
      { id: this.nextId, role: 'user', text: clean },
      { id: replyId, role: 'assistant', status: 'pending' },
    ]);
    this.nextId += 2;

    const id = this.conversationId();
    this.beforeTurn = { words: this.words(), track: this.track() };
    // A new conversation takes its languages now, so the list can show its placeholders; a turn
    // that fails puts them back.
    if (!this.track()) this.track.set({ target, helper });
    const settings = { level, locale: currentLocale() };
    const runId = crypto.randomUUID();
    this.runId = runId;
    const events = id
      ? this.runs.send(id, clean, settings, runId)
      : this.runs.start(clean, { ...settings, target, helper }, runId);

    this.request = events
      .pipe(
        // The time limit is between events: a long turn that keeps reporting its steps goes on.
        timeout(config.requestTimeoutMs),
        // Each event folds into the turn so far; the page draws the turn, not the events.
        scan(applyTurnEvent, startingTurn),
      )
      .subscribe({
        next: (turn) => {
          if (turn.status === 'running') {
            this.updateReply(replyId, { step: turn.step ?? undefined });
            this.showFound(turn.found, replyId);
          } else if (turn.status === 'error') {
            this.putBack();
            this.updateReply(replyId, { status: 'error', problem: turn.problem });
          } else if (turn.status === 'done' && turn.state) {
            this.applyTurn(replyId, id, { target, helper }, turn.state, turn.text, turn.calls);
          }
        },
        error: (error: unknown) => {
          this.putBack();
          this.updateReply(replyId, { status: 'error', ...describeProblem(error) });
        },
      });
    return true;
  }

  /**
   * Sends the message of a failed reply again. The failed pair leaves the chat, as the service kept
   * nothing of that turn, and the same text goes as a new turn.
   */
  retry(replyId: number): boolean {
    const messages = this.messages();
    const reply = this.retryable();
    const question = messages.at(-2);
    if (reply?.id !== replyId || question?.role !== 'user') {
      return false;
    }
    this.messages.set(messages.slice(0, -2));
    if (!this.send(question.text)) {
      this.messages.set(messages);
      return false;
    }
    return true;
  }

  /**
   * Forgets the words a reply remembered. They stay out of this conversation, where the user said they
   * know them; new ones may offer them again.
   */
  undoRemembered(replyId: number): void {
    const reply = this.messages().find((message) => message.id === replyId);
    if (
      reply?.role !== 'assistant' ||
      !reply.remembered?.known_words.length ||
      reply.undoRemembered === 'running' ||
      reply.undoRemembered === 'done'
    ) {
      return;
    }
    this.changeReply(replyId, { undoRemembered: 'running' });
    const deletions = reply.remembered.known_words.map(({ id }) =>
      this.api.deleteKnownWord(id).pipe(
        // Already gone (deleted in another tab, or by an Undo that half worked): what the user wanted.
        catchError((error: unknown) =>
          error instanceof HttpErrorResponse && error.status === 404
            ? of(undefined)
            : throwError(() => error),
        ),
      ),
    );
    forkJoin(deletions)
      .pipe(timeout(config.requestTimeoutMs))
      .subscribe({
        next: () => {
          this.changeReply(replyId, { undoRemembered: 'done' });
          this.memoryChanges.update((changes) => changes + 1);
        },
        error: () => this.changeReply(replyId, { undoRemembered: 'failed' }),
      });
  }

  /** Words found so far join the list at once, after the words it had; the end of the turn settles it. */
  private showFound(found: SuggestedWord[], replyId: number): void {
    if (!found.length || found === this.shownFound) return;
    this.shownFound = found;
    const before = this.beforeTurn?.words ?? [];
    const known = new Set(before.map((word) => word.word));
    this.words.set([...before, ...found.filter((word) => !known.has(word.word))]);
    this.updateReply(replyId, { found: found.map((word) => word.word) });
  }

  /** A turn that failed or was stopped changes nothing: the list and languages go back as they were. */
  private putBack(): void {
    if (this.beforeTurn) {
      this.words.set(this.beforeTurn.words);
      this.track.set(this.beforeTurn.track);
      this.beforeTurn = undefined;
    }
  }

  /** A finished turn: the words, the title, the reply, and for a new conversation its address. */
  private applyTurn(
    replyId: number,
    id: string | null,
    track: Track,
    result: ChatRunState,
    reply: string,
    calls: ToolCall[],
  ): void {
    this.beforeTurn = undefined;
    this.words.set(result.words);
    // A saved list is a copy: a reply that changed the words leaves it behind until Save again.
    if (result.added.length || result.removed.length) {
      this.savedList.update((saved) => saved && { ...saved, up_to_date: false });
    }
    this.title.set(result.title ?? null);
    this.updateReply(replyId, {
      status: 'done',
      text: reply,
      added: result.added,
      removed: result.removed,
      alreadyKnown: result.already_known,
      remembered: result.remembered ?? undefined,
      components: calls.flatMap((call) => replyComponent(call.name, call.props) ?? []),
    });
    if (result.remembered) this.memoryChanges.update((changes) => changes + 1);
    if (!id) {
      // The first answer names the conversation: from now on it lives at /conversations/:id.
      this.conversationId.set(result.conversation_id);
      this.track.set(track);
      this.router.navigate(['/conversations', result.conversation_id]);
    }
    // A new conversation joins the list with its title; an older one moves to the top.
    this.history.refresh();
  }

  /** Saves the current list to My lists, or saves it again with the new words. */
  save(): void {
    const id = this.conversationId();
    if (!id || this.saving() || this.busy() || !this.words().length) {
      return;
    }
    this.saving.set(true);
    this.saveFailed.set(false);
    this.saveRequest = this.api
      .saveList(id)
      .pipe(timeout(config.requestTimeoutMs))
      .subscribe({
        next: (saved) => {
          this.savedList.set({ id: saved.id, up_to_date: true });
          this.saving.set(false);
        },
        error: () => {
          this.saveFailed.set(true);
          this.saving.set(false);
        },
      });
  }

  /** Draws a saved conversation, at /conversations/:id after a reload or from a link. */
  load(id: string): void {
    if (id === this.conversationId()) {
      return;
    }
    this.reset();
    this.loadState.set('loading');
    this.request = this.api
      .conversation(id)
      .pipe(timeout(config.requestTimeoutMs))
      .subscribe({
        next: (conversation) => this.show(conversation),
        error: (error: unknown) =>
          this.loadState.set(
            error instanceof HttpErrorResponse && error.status === 404 ? 'missing' : 'failed',
          ),
      });
  }

  /** Stop: the turn in flight ends on the page and in the service, which saves nothing of it. */
  stop(): void {
    if (this.busy() && this.runId) this.runs.stop(this.runId);
    this.drop();
  }

  /**
   * Leaves the request in flight: the browser drops the HTTP call, and the service still finishes the
   * turn and saves it, as when the tab closes. For a new conversation, a sign out or a switch of account.
   */
  private drop(): void {
    this.runId = undefined;
    this.request?.unsubscribe();
    if (this.busy()) this.putBack();
    this.messages.update((messages) =>
      messages.map((message) =>
        message.role === 'assistant' && message.status === 'pending'
          ? { ...message, status: 'stopped' }
          : message,
      ),
    );
  }

  reset(): void {
    this.drop();
    this.messages.set([]);
    this.conversationId.set(null);
    this.title.set(null);
    this.track.set(null);
    this.words.set([]);
    this.loadState.set('idle');
    this.saveRequest?.unsubscribe();
    this.savedList.set(null);
    this.saving.set(false);
    this.saveFailed.set(false);
  }

  private show(conversation: ConversationResponse): void {
    const track = { target: conversation.target, helper: conversation.helper };
    // Track first, so the settings effect sees a match and keeps the conversation.
    this.track.set(track);
    this.settingsStore.update(track);
    this.conversationId.set(conversation.id);
    this.title.set(conversation.title ?? null);
    this.words.set(conversation.words);
    this.savedList.set(conversation.saved_list ?? null);
    this.messages.set(
      conversation.messages.map((message) =>
        message.role === 'user'
          ? { id: this.nextId++, role: 'user', text: message.text }
          : {
              id: this.nextId++,
              role: 'assistant',
              status: 'done',
              text: message.text,
              added: message.added,
              removed: message.removed,
              alreadyKnown: message.already_known,
              components: message.comparisons.map((props): ReplyComponent => ({
                name: 'show_comparison',
                props,
              })),
            },
      ),
    );
    this.loadState.set('idle');
  }

  private updateReply(id: number, patch: Partial<AssistantMessage>): void {
    const current = this.messages().find((message) => message.id === id);
    // A finished reply keeps its end: a late event (after stop) changes nothing.
    if (current?.role !== 'assistant' || current.status !== 'pending') {
      return;
    }
    this.changeReply(id, patch);
  }

  private changeReply(id: number, patch: Partial<AssistantMessage>): void {
    this.messages.update((messages) =>
      messages.map((message) =>
        message.id === id && message.role === 'assistant' ? { ...message, ...patch } : message,
      ),
    );
  }
}

/** What went wrong, in the words of the reply. 401 and 403 also change the page (authInterceptor). */
export function describeProblem(error: unknown): Pick<AssistantMessage, 'problem' | 'resetsAt'> {
  if (error instanceof TimeoutError) {
    return { problem: 'timeout' };
  }
  if (!(error instanceof HttpErrorResponse)) {
    return { problem: 'failed' };
  }
  switch (error.status) {
    case 0:
    case 502:
    case 504:
      return { problem: 'unreachable' };
    // 409: the conversation's previous message is still being answered (after a Stop, say).
    case 409:
      return { problem: 'busy' };
    case 503: {
      // The service names the model's problem; a 503 without one (a proxy, an older service) is busy.
      const problem = (error.error as Partial<ModelFailure> | null)?.problem;
      return { problem: problem && MODEL_PROBLEMS.includes(problem) ? problem : 'busy' };
    }
    case 422:
      return { problem: 'invalid' };
    case 429: {
      // Seconds until the next midnight UTC, rounded down by the service: round up to the minute,
      // so the user reads 02:00, not 01:59.
      const seconds = Number(error.headers.get('Retry-After'));
      const minute = 60_000;
      const resetsAt =
        Number.isFinite(seconds) && seconds > 0
          ? new Date(Math.ceil((Date.now() + seconds * 1000) / minute) * minute)
          : undefined;
      return { problem: 'quota', resetsAt };
    }
    default:
      return { problem: 'failed' };
  }
}
