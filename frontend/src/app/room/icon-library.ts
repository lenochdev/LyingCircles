import { Injectable, signal } from '@angular/core';
import type { LucideIconNode } from '@lucide/angular';

/**
 * The drawings of all Lucide icons, which role sets name by their names. They
 * come in a file of their own, loaded when a token first needs one.
 */
@Injectable({ providedIn: 'root' })
export class IconLibrary {
  private readonly icons = signal<Readonly<Record<string, LucideIconNode[]>> | undefined>(
    undefined,
  );
  private loading?: Promise<void>;

  /** The drawing of an icon, missing while the icons load and for names Lucide does not have. */
  drawing(name: string): LucideIconNode[] | undefined {
    const icons = this.icons();
    if (!icons) {
      this.load();
      return undefined;
    }
    return Object.hasOwn(icons, name) ? icons[name] : undefined;
  }

  private load(): void {
    this.loading ??= import('./lucide-icons').then(
      ({ LUCIDE_ICONS }) => this.icons.set(LUCIDE_ICONS),
      () => {
        // Tried again with the next token that needs one.
        this.loading = undefined;
      },
    );
  }
}
