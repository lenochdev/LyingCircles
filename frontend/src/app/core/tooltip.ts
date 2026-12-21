import { DOCUMENT, Injectable, inject } from '@angular/core';

/** How far a tip keeps from what it is about, and from the edges of the window, in pixels. */
const GAP = 8;

/**
 * Tips in the look of the game, instead of those of the browser, which come late and
 * look like the system. Whatever has a title, or a data-tip with an optional
 * data-tip-head above it, shows its tip at once while the mouse points at it. The
 * title is taken away meanwhile, so that the browser does not show its own as
 * well, and put back afterwards for screen readers. Fingers have no pointing, so
 * there are none for them.
 */
@Injectable({ providedIn: 'root' })
export class Tooltips {
  private readonly document = inject(DOCUMENT);
  private tip?: HTMLElement;
  private head?: HTMLElement;
  private body?: HTMLElement;
  /** What the tip is about, and its title while it is taken away. */
  private current?: { element: Element; title: string | null };

  /** Starts showing tips; once is enough. */
  install(): void {
    const document = this.document;
    if (this.tip || typeof document.body?.showPopover !== 'function') return;
    this.tip = document.createElement('div');
    this.tip.className = 'tip';
    this.tip.popover = 'manual';
    // Screen readers have the title, which is back as soon as the mouse moves on.
    this.tip.setAttribute('aria-hidden', 'true');
    this.head = document.createElement('strong');
    this.head.className = 'tip-head';
    this.body = document.createElement('span');
    this.tip.append(this.head, this.body);
    document.body.append(this.tip);
    document.addEventListener('pointerover', (event) => this.over(event), true);
    document.addEventListener('pointerout', (event) => this.out(event), true);
    for (const type of ['pointerdown', 'scroll', 'keydown', 'blur']) {
      document.addEventListener(type, () => this.hide(), true);
    }
  }

  private over(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    const target = event.target instanceof Element ? event.target : null;
    const element = target?.closest('[title], [data-tip]');
    if (element && element === this.current?.element) return;
    this.hide();
    if (!element) return;
    const title = element.getAttribute('title');
    if (title !== null) element.removeAttribute('title');
    this.current = { element, title };
    const text = (title || element.getAttribute('data-tip') || '').trim();
    if (text) this.show(element, element.getAttribute('data-tip-head')?.trim() ?? '', text);
  }

  private out(event: PointerEvent): void {
    const element = this.current?.element;
    const to = event.relatedTarget;
    if (element && !(to instanceof Node && element.contains(to))) this.hide();
  }

  private show(element: Element, heading: string, text: string): void {
    const { tip, head, body } = this;
    if (!tip || !head || !body) return;
    head.textContent = heading;
    body.textContent = text;
    // Shown again, the newest top layer element, so that it is above an open dialog.
    if (tip.matches(':popover-open')) tip.hidePopover();
    tip.showPopover();
    const at = element.getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    const view = this.document.documentElement;
    const left = at.left + at.width / 2 - size.width / 2;
    let top = at.top - size.height - GAP;
    // Below, if there is no room above.
    if (top < GAP) top = Math.min(at.bottom + GAP, view.clientHeight - size.height - GAP);
    tip.style.left = `${Math.max(GAP, Math.min(left, view.clientWidth - size.width - GAP))}px`;
    tip.style.top = `${Math.max(GAP, top)}px`;
  }

  private hide(): void {
    const current = this.current;
    this.current = undefined;
    // Unless the page has given it a new one meanwhile.
    if (current?.title != null && !current.element.hasAttribute('title')) {
      current.element.setAttribute('title', current.title);
    }
    if (this.tip?.matches(':popover-open')) this.tip.hidePopover();
  }
}
