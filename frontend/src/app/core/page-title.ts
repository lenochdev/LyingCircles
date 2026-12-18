import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { I18n } from './i18n';

/** What a route may give as its title: a key under core.pageTitle in public/i18n. */
export type PageKey = 'home' | 'room';

/** Sets the title of the tab in the language of the page, also when it changes. */
@Injectable({ providedIn: 'root' })
export class PageTitle extends TitleStrategy {
  private readonly i18n = inject(I18n);
  private readonly key = signal<PageKey>('home');
  private readonly text = computed(() => this.i18n.t(`core.pageTitle.${this.key()}`));

  constructor() {
    super();
    const title = inject(Title);
    effect(() => title.setTitle(this.text()));
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.key.set(this.buildTitle(snapshot) === 'room' ? 'room' : 'home');
  }
}
