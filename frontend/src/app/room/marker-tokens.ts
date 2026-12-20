import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideX } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { RoleToken } from './role-token';
import { MarkerGroup, MarkerText, SeatMarker } from './seat-markers';

/**
 * The reminders that lie by somebody or on the table, as tokens as they lie there:
 * dashed if they are your note, with a ring if everybody sees them. One you may take
 * away goes with a click.
 */
@Component({
  selector: 'app-placed-markers',
  imports: [LucideX, RoleToken, TranslatePipe],
  template: `
    <ul class="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-3">
      @for (marker of markers(); track $index) {
        <li class="relative">
          @if (marker.remove) {
            <button
              type="button"
              class="token-placed"
              [title]="marker.text"
              [attr.aria-label]="
                'room.markerPicker.remove'
                  | translate
                    : {
                        marker: marker.shared
                          ? marker.text + ', ' + ('room.markerPicker.forAll' | translate)
                          : marker.text,
                      }
              "
              (click)="marker.remove()"
            >
              <app-role-token
                class="w-full"
                [class.ring-2]="marker.shared"
                [class.ring-lamp]="marker.shared"
                [token]="{
                  name: marker.text,
                  tone: marker.tone,
                  icon: marker.icon,
                  image: marker.image,
                  noted: marker.noted,
                }"
              />
            </button>
            <span class="token-remove" aria-hidden="true"><svg lucideX size="12"></svg></span>
          } @else {
            <app-role-token
              class="w-full"
              [class.ring-2]="marker.shared"
              [class.ring-lamp]="marker.shared"
              [title]="marker.text"
              [attr.aria-label]="marker.text"
              role="img"
              [token]="{
                name: marker.text,
                tone: marker.tone,
                icon: marker.icon,
                image: marker.image,
                noted: marker.noted,
              }"
            />
          }
        </li>
      }
    </ul>
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlacedMarkers {
  readonly markers = input.required<readonly SeatMarker[]>();
}

/** The reminders the roles bring along, as tokens to put with a click, by role. */
@Component({
  selector: 'app-marker-suggestions',
  imports: [RoleToken, TranslatePipe],
  template: `
    @for (group of groups(); track group.name) {
      <section class="mt-3 first:mt-0" [attr.aria-label]="group.name">
        <h3
          class="text-muted mb-2 text-sm"
          [class.text-good]="group.tone === 'good'"
          [class.text-evil]="group.tone === 'evil'"
          aria-hidden="true"
        >
          {{ group.name }}
        </h3>
        <ul class="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-3">
          @for (item of group.items; track item.text) {
            <li>
              <button
                type="button"
                class="token-choice"
                [title]="item.text"
                [attr.aria-label]="'room.markerPicker.putOne' | translate: { marker: item.text }"
                (click)="put.emit(item)"
              >
                <app-role-token
                  class="w-full"
                  [token]="{
                    name: item.text,
                    tone: group.tone,
                    icon: group.icon,
                    image: group.image,
                  }"
                />
              </button>
            </li>
          }
        </ul>
      </section>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarkerSuggestions {
  readonly groups = input.required<readonly MarkerGroup[]>();
  readonly put = output<MarkerText>();
}
