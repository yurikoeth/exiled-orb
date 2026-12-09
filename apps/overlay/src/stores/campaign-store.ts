import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import {
  emptyCampaignState,
  foldCampaign,
  fromRawCampaignEvents,
  reduceCampaign,
} from "@exiled-orb/shared";
import type {
  CampaignEvent,
  CampaignRun,
  CampaignState,
  Game,
  RawCampaignLogEvent,
} from "@exiled-orb/shared";
import { getStore, persistToStore } from "../utils/store";

/** Finished runs are also kept in the app store, so PBs survive a log wipe. */
const SAVED_KEY = (game: Game) => `campaign_runs_${game}`;
/** Keep this many finished runs per game in the app store. */
const MAX_SAVED = 50;

interface CampaignStoreState {
  byGame: Record<Game, CampaignState>;
  /** "idle" until the history scan for that game ran. */
  history: Record<Game, "idle" | "loading" | "ready" | "error">;
  /** Scan every Client.txt of a game and rebuild its runs (+ saved runs). */
  loadHistory: (game: Game) => Promise<void>;
  /** Fold one live log event (from the Client.txt watcher). */
  ingest: (game: Game, event: CampaignEvent) => void;
}

/** Merge runs by id; saved finished runs fill in what the logs no longer have. */
function mergeRuns(fromLog: CampaignRun[], saved: CampaignRun[]): CampaignRun[] {
  const byId = new Map<string, CampaignRun>();
  for (const r of saved) byId.set(r.id, r);
  for (const r of fromLog) byId.set(r.id, r); // log is authoritative
  return [...byId.values()].sort((a, b) => a.startedAt - b.startedAt);
}

async function saveFinished(game: Game, closed: CampaignRun[]): Promise<void> {
  const finished = closed.filter((r) => r.finishedAt != null).slice(-MAX_SAVED);
  await persistToStore(SAVED_KEY(game), finished);
}

export const useCampaignStore = create<CampaignStoreState>((set, get) => ({
  byGame: { poe1: emptyCampaignState(), poe2: emptyCampaignState() },
  history: { poe1: "idle", poe2: "idle" },

  loadHistory: async (game) => {
    if (get().history[game] === "loading") return;
    set((s) => ({ history: { ...s.history, [game]: "loading" } }));
    try {
      const [rows, saved] = await Promise.all([
        invoke<RawCampaignLogEvent[]>("scan_campaign_events", { game }),
        getStore()
          .then((st) => st.get<CampaignRun[]>(SAVED_KEY(game)))
          .catch(() => null),
      ]);
      const folded = foldCampaign(fromRawCampaignEvents(rows), game);
      const closed = mergeRuns(folded.closed, saved ?? []);
      set((s) => ({
        byGame: { ...s.byGame, [game]: { current: folded.current, closed } },
        history: { ...s.history, [game]: "ready" },
      }));
      void saveFinished(game, closed);
      console.log(
        `[ExiledOrb] Campaign history (${game}): ${closed.length} past runs, current=${folded.current ? "yes" : "no"}`
      );
    } catch (err) {
      console.error(`[ExiledOrb] Campaign history scan failed (${game}):`, err);
      set((s) => ({ history: { ...s.history, [game]: "error" } }));
    }
  },

  ingest: (game, event) => {
    const before = get().byGame[game];
    const after = reduceCampaign(before, event, game);
    if (after === before) return;
    set((s) => ({ byGame: { ...s.byGame, [game]: after } }));
    if (after.closed.length !== before.closed.length) void saveFinished(game, after.closed);
  },
}));
