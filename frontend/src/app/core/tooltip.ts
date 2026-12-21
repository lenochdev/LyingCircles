import { DOCUMENT, Injectable, inject } from '@angular/core';

/** How far a tip keeps from what it is about, and from the edges of the window, in pixels. */
const GAP = 8;

/** What shows a tip: a data-tip that says something. */
const TIPPED = '[data-tip]:not([data-tip=""])';

/** Where the words of a title went for screen readers, see Tooltips.adopt. */
type Spoken = 'aria-label' | 'aria-description' | null;

/**
 * Tips in the look of the game, instead of those of the browser, which come late and
 * look like the system. Every title on the page becomes a data-tip the moment it is
 * set, so that the browser never shows its own: whatever has one, with an optional
 * data-tip-head above it, shows its tip at once while the mouse points at it. Screen
 * readers get the words as the name, if there is none, or else as the description.
 * Fingers have no pointing, so there are no tips for them.
 *
 * A title bound with [attr.title] should not turn null on an element that stays:
 * taking away an attribute that is gone already is no change the page can notice.
 */
@Injectable({ providedIn: 'root' })
export class Tooltips {
  private readonly document = inject(DOCUMENT);
  private tip?: HTMLElement;
  private head?: HTMLElement;
  private body?: HTMLElement;
  /** What the tip is about. */
  private current?: Element;
  /** Where the title of an element went for screen readers, see adopt. */
  private readonly spoken = new WeakMap<Element, Spoken>();

  /** Starts showing tips; once is enough. */
  install(): void {
    const document = this.document;
    if (this.tip || typeof document.body?.showPopover !== 'function') return;
    this.tip = document.createElement('div');
    this.tip.className = 'tip';
    this.tip.popover = 'manual';
    // Screen readers have the words already, see adopt.
    this.tip.setAttribute('aria-hidden', 'true');
    this.head = document.createElement('strong');
    this.head.className = 'tip-head';
    this.body = document.createElement('span');
    this.tip.append(this.head, this.body);
    document.body.append(this.tip);

    for (const element of document.querySelectorAll('[title]')) this.adopt(element);
    const observer = new MutationObserver((records) => {
      // What the page did last to each title, as the value before. The records tell
      // what happened since the last time, so only the page as it is now counts.
      const touched = new Map<Element, string | null>();
      const adopted = new Set<Element>();
      const adopt = (element: Element) => {
        this.adopt(element);
        adopted.add(element);
      };
      for (const record of records) {
        if (record.type === 'childList') {
          for (const node of record.addedNodes) {
            if (!(node instanceof Element)) continue;
            if (node.hasAttribute('title')) adopt(node);
            for (const element of node.querySelectorAll('[title]')) adopt(element);
          }
        } else if (record.target instanceof Element) {
          touched.set(record.target, record.oldValue);
        }
      }
      for (const [element, before] of touched) {
        if (element.hasAttribute('title')) adopt(element);
        // The page set a title and took it away again before this saw it.
        else if (!adopted.has(element) && before !== null) this.forget(element);
      }
      // Taking the titles away here is no news.
      observer.takeRecords();
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['title'],
      attributeOldValue: true,
    });

    document.addEventListener('pointerover', (event) => this.over(event), true);
    document.addEventListener('pointerout', (event) => this.out(event), true);
    for (const type of ['pointerdown', 'scroll', 'keydown', 'blur']) {
      document.addEventListener(type, () => this.hide(), true);
    }
  }

  /**
   * Turns the title of an element into its tip. Without a name of its own, the words
   * become its name, as the title would be; otherwise its description, unless they
   * say what the name says.
   */
  private adopt(element: Element): void {
    const text = element.getAttribute('title') ?? '';
    element.removeAttribute('title');
    element.setAttribute('data-tip', text);
    let spoken = this.spoken.get(element);
    if (spoken === undefined) {
      const named =
        element.hasAttribute('aria-label') ||
        element.hasAttribute('aria-labelledby') ||
        !!element.textContent?.trim();
      spoken = named ? 'aria-description' : 'aria-label';
      const said = [element.getAttribute('aria-label'), element.textContent?.trim()];
      if (spoken === 'aria-description' && said.some((words) => words?.includes(text.trim()))) {
        spoken = null;
      }
      this.spoken.set(element, spoken);
    }
    if (spoken && text) element.setAttribute(spoken, text);
    else if (spoken) element.removeAttribute(spoken);
    if (element === this.current) this.show(element);
  }

  /** The page has taken the title away: the tip goes with it. */
  private forget(element: Element): void {
    const spoken = this.spoken.get(element);
    if (spoken === undefined) return;
    element.removeAttribute('data-tip');
    if (spoken) element.removeAttribute(spoken);
    this.spoken.delete(element);
    if (element === this.current) this.hide();
  }

  private over(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    const target = event.target instanceof Element ? event.target : null;
    const element = target?.closest(TIPPED);
    if (element && element === this.current) return;
    this.hide();
    if (!element) return;
    this.current = element;
    this.show(element);
  }

  private out(event: PointerEvent): void {
    const element = this.current;
    const to = event.relatedTarget;
    if (element && !(to instanceof Node && element.contains(to))) this.hide();
  }

  private show(element: Element): void {
    const { tip, head, body } = this;
    const text = element.getAttribute('data-tip')?.trim();
    if (!tip || !head || !body || !text) return;
    head.textContent = element.getAttribute('data-tip-head')?.trim() ?? '';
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
    this.current = undefined;
    if (this.tip?.matches(':popover-open')) this.tip.hidePopover();
  }
}
