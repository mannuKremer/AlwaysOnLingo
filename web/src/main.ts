import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { loadLocale } from './i18n';

loadLocale()
  .then(() => bootstrapApplication(App, appConfig))
  .catch((error) => console.error(error));
