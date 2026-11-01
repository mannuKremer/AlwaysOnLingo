import { CdkMenu, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { Component } from '@angular/core';
import { config } from './config';
import { currentLocale, nativeLocaleName, setLocale } from '../i18n';

/** The interface language, for the whole site. Choosing one reloads the page. */
@Component({
  selector: 'app-locale-picker',
  imports: [CdkMenuTrigger, CdkMenu, CdkMenuItemRadio],
  templateUrl: './locale-picker.html',
})
export class LocalePicker {
  protected readonly locale = currentLocale();
  protected readonly currentName = nativeLocaleName(this.locale);
  protected readonly locales = config.interfaceLocales.map((code) => ({
    code,
    name: nativeLocaleName(code),
  }));

  protected pick(code: string): void {
    if (code !== this.locale) {
      setLocale(code);
    }
  }
}
