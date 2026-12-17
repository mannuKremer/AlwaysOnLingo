import { Component } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpAgent } from '@ag-ui/client';
import { Subject, scan, startWith, switchMap } from 'rxjs';
import { applyEvent, emptyReply } from './toy-reply';

/**
 * A learning page, in development only: runs the toy AG-UI server (services/packs/learn/04_toy_ag_ui.py,
 * reached through the dev proxy at /toy-agent) and draws its events as they arrive.
 */
@Component({
  selector: 'app-ag-ui-toy-page',
  host: { class: 'block px-4 py-10' },
  templateUrl: './ag-ui-toy-page.html',
})
export class AgUiToyPage {
  private readonly agent = new HttpAgent({ url: '/toy-agent' });
  private readonly runClicks = new Subject<void>();

  /**
   * Each click starts a run; switchMap drops the previous run if it is still going. Inside a run,
   * scan folds the events into one reply, and startWith clears the screen before the first event.
   */
  protected readonly reply = toSignal(
    this.runClicks.pipe(
      switchMap(() =>
        this.agent
          .run({
            threadId: 'toy',
            runId: crypto.randomUUID(),
            messages: [],
            tools: [],
            context: [],
            state: {},
            forwardedProps: {},
          })
          .pipe(scan(applyEvent, emptyReply), startWith(emptyReply)),
      ),
    ),
    { initialValue: emptyReply },
  );

  protected run(): void {
    this.runClicks.next();
  }
}
