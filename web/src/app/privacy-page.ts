import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * What the site keeps and sends, open to everyone (Google asks for it before an app leaves testing).
 * In English only for now: one text to keep correct, until the product settles.
 */
@Component({
  selector: 'app-privacy-page',
  imports: [RouterLink],
  host: { class: 'block h-full overflow-y-auto px-4 py-10' },
  template: `
    <article class="mx-auto max-w-2xl space-y-5 text-start leading-relaxed" dir="ltr" lang="en">
      <h1 class="text-4xl font-extrabold tracking-tight">Privacy</h1>
      <p class="text-muted">AlwaysOnLingo web app. Last updated November 1, 2026.</p>

      <h2 class="pt-2 text-xl font-bold">What we keep</h2>
      <ul class="list-disc space-y-2 ps-6">
        <li>
          Your account: when you continue with Google, our sign in provider (Supabase) keeps your
          email address, name and Google account id, so you can sign in again.
        </li>
        <li>The invite list: the email addresses allowed to use the site.</li>
        <li>
          A count of your requests per day, to keep the daily limit. Not what you wrote, only how
          many times.
        </li>
      </ul>

      <h2 class="pt-2 text-xl font-bold">What you write</h2>
      <p>
        Your message and your learning settings are sent to our word service, which asks a language
        model (Google Gemini) for words and checks them against our word catalog. We do not store
        your messages, and a new chat starts empty. The model is used on Google's free tier, where
        Google may use what it receives to improve its products. Do not write anything you would not
        want a language model provider to process.
      </p>

      <h2 class="pt-2 text-xl font-bold">In your browser</h2>
      <p>
        Your session, your learning settings, the interface language and the theme are kept in your
        browser's local storage. Signing out removes the session. There are no ads, no analytics and
        no third party trackers.
      </p>

      <h2 class="pt-2 text-xl font-bold">Who runs it</h2>
      <p>
        The site is hosted on Google Firebase and Google Cloud, and accounts live in Supabase. We do
        not sell or share your data with anyone else.
      </p>

      <h2 class="pt-2 text-xl font-bold">Deleting your data</h2>
      <p>
        Write to
        <a class="text-accent underline" href="mailto:mannukremer@gmail.com"
          >mannukremer&#64;gmail.com</a
        >
        and your account, invite and request counts will be deleted.
      </p>

      <p class="pt-4">
        <a routerLink="/" class="text-accent underline" i18n="@@privacy.back"
          >Back to AlwaysOnLingo</a
        >
      </p>
    </article>
  `,
})
export class PrivacyPage {}
