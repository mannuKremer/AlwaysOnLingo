import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { Component, computed, inject, signal } from '@angular/core';
import { Level } from '../api/types';
import { Catalog } from '../core/catalog';
import { SettingsStore } from '../core/settings';
import { LevelLabelPipe } from './level-label.pipe';

const ABOVE: ConnectedPosition[] = [
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -10 },
  { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 10 },
];

const PILL =
  'rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-accent';
const PILL_ON = 'border-accent bg-accent text-on-accent';
const PILL_OFF = 'border-line bg-surface text-ink hover:border-accent/50';

/** What the user is learning, as a chip above the input; a tap opens the choices as buttons. */
@Component({
  selector: 'app-settings-bar',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, LevelLabelPipe],
  templateUrl: './settings-bar.html',
})
export class SettingsBar {
  protected readonly catalog = inject(Catalog);
  protected readonly store = inject(SettingsStore);

  protected readonly settings = this.store.settings;
  protected readonly open = signal(false);
  protected readonly positions = ABOVE;
  protected readonly levels: (Level | null)[] = [null, 1, 2, 3];

  protected readonly summary = computed(() => {
    const { target, helper } = this.settings();
    const targetName = this.catalog.name(target, true);
    const helperName = this.catalog.name(helper);
    return $localize`:@@settings.summary:${targetName}:target: from ${helperName}:helper:`;
  });

  protected pill(selected: boolean): string {
    return `${PILL} ${selected ? PILL_ON : PILL_OFF}`;
  }
}
