import type { Game } from "../types/item.js";

/**
 * Campaign timer: act splits from Client.txt.
 *
 * Every zone load writes `Generating level N area "<id>"` to Client.txt. The
 * internal area id encodes the act, so splits work without a zone-name list
 * (which matters for PoE2 1.0, whose Act 5-6 zone names weren't public when
 * this was written):
 *   PoE1  "<part>_<act>_<n>"   1_1_1 (Twilight Strand), 1_1_town, 2_10_town
 *   PoE2  "G<act>_<n>"         G1_1 (Riverbank), G1_town, G3_town
 *   maps  "Map…"               MapWorldsGrotto (PoE1), Map… waystones (PoE2)
 * PoE2 Acts 5-6 are expected to follow the G<act>_ scheme; if GGG uses
 * something else the run still times to maps, just without those splits.
 *
 * A run starts on the game's first zone (1_1_1 / G1_1) and finishes on the
 * first map after the final act — "campaign to maps", the usual race. Only the
 * first zone starts a run: other early Act 1 zones are also area level ≤ 2
 * (PoE2 1.0's G1_2 is level 2), and going back to them mid-run must not split it.
 */

export interface AreaInfo {
  /** Campaign act, or null for non-campaign areas (maps, hideouts, …). */
  act: number | null;
  isMap: boolean;
  isTown: boolean;
}

const POE1_AREA = /^(\d+)_(\d+)_(.+)$/;
const POE2_AREA = /^G(\d+)_(.+)$/;

/** Decode an internal area id from Client.txt. */
export function parseAreaId(id: string | null | undefined): AreaInfo {
  if (!id) return { act: null, isMap: false, isTown: false };
  if (/^Map/.test(id)) return { act: null, isMap: true, isTown: false };
  const p2 = POE2_AREA.exec(id);
  if (p2) return { act: Number(p2[1]), isMap: false, isTown: p2[2] === "town" };
  const p1 = POE1_AREA.exec(id);
  if (p1) return { act: Number(p1[2]), isMap: false, isTown: p1[3] === "town" };
  return { act: null, isMap: false, isTown: false };
}

/** The act a game's campaign has to reach before a map counts as "done". */
export function finalAct(game: Game): number {
  // PoE2: 4 keeps Early Access runs (Act 4 → maps) valid; 1.0 runs reach 6
  // first anyway.
  return game === "poe1" ? 10 : 4;
}

/** Act label for display: PoE1 "Act 7", PoE2 "Act 5". */
export function actLabel(act: number): string {
  return `Act ${act}`;
}

export type CampaignEvent =
  | { kind: "area"; at: number; areaId: string; level: number }
  | { kind: "level_up"; at: number; name: string; level: number }
  | { kind: "death"; at: number; name: string };

export interface CampaignSplit {
  act: number;
  /** Epoch ms the act was first entered. */
  at: number;
}

export interface CampaignRun {
  id: string;
  game: Game;
  /** First character to level up in the run (null until level 2). */
  character: string | null;
  startedAt: number;
  /** One entry per act reached, in order; splits[0] is Act 1 at startedAt. */
  splits: CampaignSplit[];
  /** First map after the final act, or null while running / abandoned. */
  finishedAt: number | null;
  deaths: number;
  level: number | null;
  lastEventAt: number;
}

export interface CampaignState {
  current: CampaignRun | null;
  /** Runs that finished or were abandoned (a new run started), oldest first. */
  closed: CampaignRun[];
}

/** A Twilight Strand respawn within this window is the same run, not a new one. */
const RESTART_GRACE_MS = 5 * 60_000;

export function emptyCampaignState(): CampaignState {
  return { current: null, closed: [] };
}

function maxAct(run: CampaignRun): number {
  return run.splits.length ? run.splits[run.splits.length - 1].act : 0;
}

/** The zone every new character spawns in: Twilight Strand (PoE1), Riverbank (PoE2). */
const FIRST_AREA_IDS = new Set(["1_1_1", "G1_1"]);

function startsRun(areaId: string, level: number): boolean {
  return FIRST_AREA_IDS.has(areaId) && level <= 2;
}

/**
 * Fold one event into the campaign state. Pure: returns a new state object
 * when anything changed, the same one otherwise.
 */
export function reduceCampaign(
  state: CampaignState,
  event: CampaignEvent,
  game: Game
): CampaignState {
  const cur = state.current;

  if (event.kind === "area") {
    const info = parseAreaId(event.areaId);

    if (startsRun(event.areaId, event.level)) {
      // Dying on the Twilight Strand reloads it — same run.
      if (cur && cur.splits.length <= 1 && event.at - cur.startedAt < RESTART_GRACE_MS) {
        return state;
      }
      const run: CampaignRun = {
        id: `${game}-${event.at}`,
        game,
        character: null,
        startedAt: event.at,
        splits: [{ act: 1, at: event.at }],
        finishedAt: null,
        deaths: 0,
        level: 1,
        lastEventAt: event.at,
      };
      return { current: run, closed: cur ? [...state.closed, cur] : state.closed };
    }

    if (!cur) return state;

    // Acts are played in order, so only the next act is a split. A jump of two
    // or more is another character of the same account passing through (e.g.
    // logging a level-50 main into its Act 4 town during an alt's Act 1).
    if (info.act != null && info.act === maxAct(cur) + 1) {
      return {
        ...state,
        current: {
          ...cur,
          splits: [...cur.splits, { act: info.act, at: event.at }],
          lastEventAt: event.at,
        },
      };
    }

    if (info.isMap && maxAct(cur) >= finalAct(game)) {
      const done = { ...cur, finishedAt: event.at, lastEventAt: event.at };
      return { current: null, closed: [...state.closed, done] };
    }
    return state;
  }

  if (!cur) return state;

  if (event.kind === "level_up") {
    // The run's own character is whoever hits level 2 first; later level-ups
    // from party members are ignored.
    if (cur.character == null && event.level <= 3) {
      return {
        ...state,
        current: { ...cur, character: event.name, level: event.level, lastEventAt: event.at },
      };
    }
    if (event.name === cur.character) {
      return { ...state, current: { ...cur, level: event.level, lastEventAt: event.at } };
    }
    return state;
  }

  // death
  if (cur.character == null || event.name === cur.character) {
    return { ...state, current: { ...cur, deaths: cur.deaths + 1, lastEventAt: event.at } };
  }
  return state;
}

/** Fold a whole (chronological) event list. */
export function foldCampaign(events: CampaignEvent[], game: Game): CampaignState {
  let state = emptyCampaignState();
  for (const e of events) state = reduceCampaign(state, e, game);
  return state;
}

/** "2026/12/11 13:00:00" (local, as Client.txt writes it) → epoch ms. */
export function parseLogTimestamp(ts: string): number {
  const m = /^(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(ts);
  if (!m) return NaN;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
}

/** Shape returned by the Rust `scan_campaign_events` command. */
export interface RawCampaignLogEvent {
  ts: string;
  kind: "area" | "level_up" | "death";
  area_id: string | null;
  level: number | null;
  name: string | null;
}

/** Convert Rust scan rows into CampaignEvents (drops malformed rows). */
export function fromRawCampaignEvents(rows: RawCampaignLogEvent[]): CampaignEvent[] {
  const out: CampaignEvent[] = [];
  for (const r of rows) {
    const at = parseLogTimestamp(r.ts);
    if (Number.isNaN(at)) continue;
    if (r.kind === "area" && r.area_id && r.level != null) {
      out.push({ kind: "area", at, areaId: r.area_id, level: r.level });
    } else if (r.kind === "level_up" && r.name && r.level != null) {
      out.push({ kind: "level_up", at, name: r.name, level: r.level });
    } else if (r.kind === "death" && r.name) {
      out.push({ kind: "death", at, name: r.name });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Comparisons
// ---------------------------------------------------------------------------

/** Total time of a finished run, or null. */
export function runDuration(run: CampaignRun): number | null {
  return run.finishedAt != null ? run.finishedAt - run.startedAt : null;
}

/** Fastest finished run (the PB), or null. */
export function personalBest(runs: CampaignRun[]): CampaignRun | null {
  let best: CampaignRun | null = null;
  for (const r of runs) {
    const d = runDuration(r);
    if (d == null) continue;
    if (!best || d < runDuration(best)!) best = r;
  }
  return best;
}

/** Elapsed time at which a run entered `act`, or null if it never did. */
export function actEnteredAfter(run: CampaignRun, act: number): number | null {
  const s = run.splits.find((x) => x.act === act);
  return s ? s.at - run.startedAt : null;
}

/** Length of each act (entry → next act's entry, last act → finish). */
export function actDurations(run: CampaignRun): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; i < run.splits.length; i++) {
    const end = i + 1 < run.splits.length ? run.splits[i + 1].at : run.finishedAt;
    if (end != null) out.set(run.splits[i].act, end - run.splits[i].at);
  }
  return out;
}

/** Best time ever spent in each act ("gold" splits) across finished runs. */
export function bestActDurations(runs: CampaignRun[]): Map<number, number> {
  const best = new Map<number, number>();
  for (const r of runs) {
    if (r.finishedAt == null) continue;
    for (const [act, d] of actDurations(r)) {
      if (!best.has(act) || d < best.get(act)!) best.set(act, d);
    }
  }
  return best;
}

export interface SplitRow {
  act: number;
  /** Elapsed at act entry in this run (null = not reached). */
  elapsed: number | null;
  /** Elapsed at act entry in the PB (null = no PB / PB never reached it). */
  pbElapsed: number | null;
  /** elapsed − pbElapsed: negative = ahead. */
  delta: number | null;
  /** This run's time in the act beat the best-ever ("gold"). */
  gold: boolean;
}

/** Split table for a run against the PB (acts 1..max of either). */
export function compareToPb(
  run: CampaignRun,
  pb: CampaignRun | null,
  gold: Map<number, number>
): SplitRow[] {
  const acts = new Set<number>(run.splits.map((s) => s.act));
  if (pb) for (const s of pb.splits) acts.add(s.act);
  const mine = actDurations(run);
  return [...acts]
    .sort((a, b) => a - b)
    .map((act) => {
      const elapsed = actEnteredAfter(run, act);
      const pbElapsed = pb && pb !== run ? actEnteredAfter(pb, act) : null;
      const d = mine.get(act);
      const g = gold.get(act);
      return {
        act,
        elapsed,
        pbElapsed,
        delta: elapsed != null && pbElapsed != null ? elapsed - pbElapsed : null,
        gold: d != null && g != null && d <= g,
      };
    });
}
