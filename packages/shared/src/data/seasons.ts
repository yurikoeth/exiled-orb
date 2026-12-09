import type { Game } from "../types/item.js";

/**
 * Season (challenge league) dates — MANUAL CONFIG, update once per league.
 *
 * GGG's APIs cannot provide this (verified 2026-07-21): the legacy
 * `pathofexile.com/api/leagues` endpoint ignores `realm=poe2`, omits challenge
 * leagues, and returns `endAt: null`; the documented OAuth `/league` endpoint
 * needs the `service:leagues` scope with a confidential client, which our
 * public PKCE app can't use. So the dates live here, sourced from GGG
 * announcements.
 */
export interface SeasonInfo {
  game: Game;
  /** Challenge league name, e.g. "Mirage". */
  name: string;
  /**
   * League id used by APIs (poe.ninja, trade) when it differs from the
   * display name — e.g. PoE2 0.5 displays as "Return of the Ancients" but
   * the economy league is "Runes of Aldur".
   */
  leagueId?: string;
  /** League launch, ISO UTC. */
  startAt: string;
  /** League end, ISO UTC — null while GGG hasn't announced it. */
  endAt: string | null;
  /** The already-announced next league, if any. */
  next?: {
    name: string | null;
    startAt: string | null;
  };
}

export const SEASONS: Record<Game, SeasonInfo> = {
  poe1: {
    game: "poe1",
    // 3.30 "Covens of Umbra" launched Nov 13, 2026 11:00 AM PST.
    name: "Covens of Umbra",
    startAt: "2026-11-13T19:00:00Z",
    // End not announced yet.
    endAt: null,
    next: { name: null, startAt: null },
  },
  poe2: {
    game: "poe2",
    name: "Return of the Ancients",
    // poe.ninja economy league id for 0.5 (verified 2026-07-30 via
    // /poe2/api/data/index-state).
    leagueId: "Runes of Aldur",
    // 0.5.0 launched May 29, 2026 1:00 PM PDT.
    startAt: "2026-05-29T20:00:00Z",
    // Early Access ends Dec 11, 2026 1:00 PM PST; 1.0 and Conquerors of
    // Wraeclast follow the same day (start hour not announced). Live
    // detection (setLiveLeague, fed by poe.ninja's leagues endpoint)
    // switches API calls and labels over once poe.ninja lists the league.
    endAt: "2026-12-11T21:00:00Z",
    next: { name: "Conquerors of Wraeclast", startAt: null },
  },
};

export function getSeason(game: Game): SeasonInfo {
  return SEASONS[game];
}

/**
 * Current challenge league as reported live by poe.ninja's
 * `/<game>/api/economy/leagues` endpoint (first entry = current challenge
 * league, per https://poe.ninja/docs/api). Set at runtime by the overlay;
 * when present it wins over the manual SEASONS config, so a league launch
 * no longer needs a code change for prices to work.
 */
const liveLeagues: Partial<Record<Game, string>> = {};

/** Permanent leagues are never the "current" league. */
function isPermanentLeague(id: string): boolean {
  return /^(standard|hardcore)$/i.test(id) || /^(hc|ssf)\b/i.test(id);
}

/** Record the live league id for a game (ignores permanent leagues / blanks). */
export function setLiveLeague(game: Game, id: string | null | undefined): void {
  if (!id || isPermanentLeague(id.trim())) {
    delete liveLeagues[game];
    return;
  }
  liveLeagues[game] = id.trim();
}

/** The live league id for a game, if one has been detected. */
export function getLiveLeague(game: Game): string | null {
  return liveLeagues[game] ?? null;
}

/**
 * Pick the current challenge league from a poe.ninja `economy/leagues`
 * payload (`[{ id, name }]`). Returns null when the payload is unusable.
 */
export function pickLiveLeague(payload: unknown): string | null {
  if (!Array.isArray(payload)) return null;
  for (const entry of payload) {
    const id = (entry as { id?: unknown })?.id;
    if (typeof id === "string" && id.trim() && !isPermanentLeague(id.trim())) return id.trim();
  }
  return null;
}

/** The league id to use for API calls (price lookups, market data). */
export function getCurrentLeague(game: Game): string {
  const live = liveLeagues[game];
  if (live) return live;
  const season = SEASONS[game];
  return season.leagueId ?? season.name;
}

/**
 * Resolve the effective league for a game: the user's override if set,
 * otherwise the current season's league id.
 */
export function resolveLeague(
  game: Game,
  overrides?: Partial<Record<Game, string | null>>
): string {
  return overrides?.[game] || getCurrentLeague(game);
}

/** What the countdown should display for a season at time `now`. */
export type SeasonState =
  | { kind: "running"; msLeft: number }
  | { kind: "running-open"; dayNumber: number }
  | { kind: "ended"; msToNext: number | null; nextName: string | null }
  | { kind: "stale" };

const DAY_MS = 86_400_000;

/**
 * Classify a season relative to `now` (epoch ms):
 * - running:      endAt announced and in the future → countdown
 * - running-open: no endAt announced → show "day N" since launch
 * - ended:        endAt passed → countdown to the next league launch (if known)
 * - stale:        the next league has already launched → this config is outdated
 */
export function getSeasonState(season: SeasonInfo, now: number): SeasonState {
  const nextStart = season.next?.startAt ? Date.parse(season.next.startAt) : null;
  if (nextStart != null && now >= nextStart) return { kind: "stale" };

  const end = season.endAt ? Date.parse(season.endAt) : null;
  if (end == null) {
    const start = Date.parse(season.startAt);
    return { kind: "running-open", dayNumber: Math.max(1, Math.floor((now - start) / DAY_MS) + 1) };
  }
  if (now < end) return { kind: "running", msLeft: end - now };
  return {
    kind: "ended",
    msToNext: nextStart != null ? nextStart - now : null,
    nextName: season.next?.name ?? null,
  };
}
