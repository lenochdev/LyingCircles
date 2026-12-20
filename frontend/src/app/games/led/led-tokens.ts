import { Injectable, computed, inject } from '@angular/core';
import { I18n } from '../../core/i18n';
import { Person } from '../../core/protocol';
import { RoomStore } from '../../core/room-store';
import { SeatToken, TokenChoice, TokenField, mayNote, tokenFor } from '../../room/role-token';
import { MarkerGroup, SeatMarker, SeatMarkers, marksFor } from '../../room/seat-markers';
import { Led } from './led';
import { Marker, Player, Role, Side } from './protocol';

/**
 * The role tokens and reminders in the circle of a led game. The leaders set
 * the roles themselves through the tokens, and put the reminders that belong to
 * the game; players note what they think, for themselves alone.
 */
@Injectable()
export class LedTokens {
  private readonly store = inject(RoomStore);
  private readonly led = inject(Led);
  private readonly i18n = inject(I18n);

  /** The roles people can have, by group. */
  readonly choices = computed<TokenChoice[]>(() =>
    this.led.playable().flatMap((group) =>
      group.roles.map((role) => ({
        id: role.id,
        name: this.i18n.local(role.name),
        tone: group.side,
        group: this.i18n.local(group.name),
      })),
    ),
  );

  private readonly sides = computed<TokenChoice[]>(() =>
    (['good', 'evil'] as const).map((side) => ({
      id: side,
      name: this.led.sideName(side),
      tone: side,
    })),
  );

  /** The reminders of the roles in the game, and those that make sense anyway. */
  private readonly leaderReminders = computed(() => {
    const used = new Set(this.led.players().flatMap((p) => [p.role, p.shown]));
    for (const role of this.led.fabled()) used.add(role.id);
    return this.reminders((role) => used.has(role.id));
  });
  /** Players do not know which roles are in the game. */
  private readonly allReminders = computed(() => this.reminders(() => true));

  /** What to show at each seat, for the circle and the list of people. */
  readonly seat = computed(() => {
    const me = this.store.state()?.you.id;
    const own = this.ownToken();
    const leads = this.store.isLeader();
    const choices = this.choices();
    const suggestions = leads ? this.leaderReminders() : this.allReminders();
    return (person: Person): { token: SeatToken; markers: SeatMarkers } => {
      const player = this.led.player(person.id);
      const role = this.led.role(player?.role);
      const side = player?.side ?? this.led.roleSide(role);
      const known = role && { id: role.id, name: this.i18n.local(role.name), tone: side };
      const shown = (player?.markers ?? []).map((marker) => this.marker(person, marker, leads));
      if (leads && player) {
        return {
          token: { ...this.leaderToken(player), name: known?.name, tone: known?.tone },
          markers: {
            list: shown,
            add: (mark, shared) =>
              this.led.send({ type: 'addMarker', target: person.id, ...mark, public: shared }),
            sharable: true,
            weighs: true,
            suggestions,
          },
        };
      }
      return {
        token: person.id === me && own ? own : tokenFor(this.store, person, known, choices),
        markers: marksFor(this.store, person, shown, suggestions, (id) =>
          this.led.roleSide(this.led.role(id)),
        ),
      };
    };
  });

  /**
   * What players note about those who lead, as about everybody else: some roles
   * make them part of the game. Leaders and the gallery see nothing there.
   */
  readonly leader = computed(() => {
    const choices = this.choices();
    const suggestions = this.allReminders();
    const tone = (id: string | undefined) => this.led.roleSide(this.led.role(id));
    return (person: Person): { token?: SeatToken; markers?: SeatMarkers } =>
      mayNote(this.store)
        ? {
            token: tokenFor(this.store, person, undefined, choices),
            markers: marksFor(this.store, person, [], suggestions, tone),
          }
        : {};
  });

  /**
   * During the game your own token is the role you have in mind for yourself. Before
   * the start it shows the role you were handed, if the leaders did already.
   */
  private readonly ownToken = computed<SeatToken | undefined>(() => {
    const state = this.led.state();
    const stage = this.store.state()?.stage;
    const running = stage === 'running';
    if (!(running || (stage === 'lobby' && state?.dealt))) return undefined;
    if (this.store.isLeader() || this.store.inGallery()) return undefined;
    const role = this.led.role(state?.role);
    const side = state?.side;
    const fields: TokenField[] =
      role && running
        ? [
            {
              label: this.i18n.t('games.led.roleCard.side'),
              choices: this.sides(),
              chosen: side,
              none: side ? undefined : this.i18n.t('games.led.roleCard.unknownSide'),
              set: (id) => this.led.send({ type: 'setOwnRole', role: role.id, side: id as Side }),
            },
          ]
        : [];
    return {
      name: role && this.i18n.local(role.name),
      tone: side ?? this.led.roleSide(role),
      chosen: role?.id,
      set: running ? (id) => this.led.send({ type: 'setOwnRole', role: id }) : undefined,
      clearable: running && !!role,
      fields,
      flash: this.led.dealt(),
    };
  });

  /**
   * The leaders set the role of a player, how the player sees it, and the side.
   * Before the start, chance decides who has which role and side, unless the
   * modifier for it is on; how somebody sees their own role is up to the leaders.
   */
  private leaderToken(player: Player): SeatToken {
    const { id, role, shown, side, shownSide } = player;
    const t = (key: string, args?: Record<string, string>) =>
      this.i18n.t(`games.led.personRole.${key}`, args);
    const shownRole = this.led.roleName(shown);
    const fixed = this.store.state()?.stage === 'lobby' && (!role || !this.led.byHand());
    const fields: TokenField[] = role
      ? [
          {
            label: t('shown'),
            choices: this.choices().map(({ id, name }) => ({ id, name })),
            chosen: shown,
            none: t('really'),
            set: (to) =>
              this.led.send({ type: 'assign', target: id, role, shown: to, side, shownSide }),
          },
          ...(fixed
            ? []
            : [
                {
                  label: t('side'),
                  choices: this.sides(),
                  chosen: side,
                  set: (to: string) =>
                    this.led.send({ type: 'setSide', target: id, side: to as Side, shownSide }),
                },
              ]),
          ...(!this.led.running() || player.hideSide
            ? [
                {
                  label: t('shownSide'),
                  choices: this.sides(),
                  chosen: shownSide,
                  none: shownRole ? t('as', { role: shownRole }) : t('reallySide'),
                  set: (to: string) =>
                    this.led.send({
                      type: 'setSide',
                      target: id,
                      side: side ?? 'good',
                      shownSide: (to || undefined) as Side | undefined,
                    }),
                },
              ]
            : []),
        ]
      : [];
    const ended = this.store.state()?.stage === 'ended';
    return {
      chosen: role,
      set:
        ended || fixed
          ? undefined
          : (to) => this.led.send({ type: 'assign', target: id, role: to, shown }),
      fixed: fixed && role ? t('fixed') : undefined,
      shared: true,
      fields,
    };
  }

  private marker(person: Person, marker: Marker, leads: boolean): SeatMarker {
    return {
      // How it changes the hand, which only matters to those who see it.
      text: marker.votes === undefined ? marker.text : `${marker.text} (×${marker.votes})`,
      tone: this.led.roleSide(this.led.role(marker.role)),
      shared: leads && marker.public,
      remove: leads
        ? () => this.led.send({ type: 'removeMarker', target: person.id, ...marker })
        : undefined,
    };
  }

  private reminders(include: (role: Role) => boolean): MarkerGroup[] {
    return (this.led.set()?.roles ?? [])
      .map((role) => ({
        role,
        texts: [
          ...new Set(
            [...(include(role) ? (role.reminders ?? []) : []), ...(role.remindersGlobal ?? [])].map(
              (text) => this.i18n.local(text),
            ),
          ),
        ],
      }))
      .filter(({ texts }) => texts.length > 0)
      .map(({ role, texts }) => ({
        name: this.i18n.local(role.name),
        tone: this.led.roleSide(role),
        items: texts.map((text) => ({ role: role.id, text })),
      }));
  }
}
