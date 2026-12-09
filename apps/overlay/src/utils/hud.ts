import { parseAreaId, personalBest } from "@exiled-orb/shared";
import type { CampaignRun, Game, MapRun } from "@exiled-orb/shared";
import { liveDelta } from "../components/CampaignTimer";

/**
 * What the HUD window shows. Built in the main window (which owns all the
 * state) and sent to the HUD as the "hud-state" event — the HUD is a separate
 * webview with no stores of its own. Timestamps let the HUD tick its clocks
 * locally between snapshots.
 */
export interface HudSnapshot {
  mode: "campaign" | "map" | "idle";
  game: Game;
  zone: string | null;
  act: number | null;
  character: string | null;
  level: number | null;
  campaign: {
    startedAt: number;
    act: number;
    deaths: number;
    /** vs PB at this moment; negative = ahead. */
    deltaMs: number | null;
    pbMs: number | null;
  } | null;
  map: {
    name: string;
    tier: number | null;
    startedAt: number;
    deaths: number;
    pbMs: number | null;
  } | null;
  /** Unlocked = draggable, shows a frame. */
  unlocked: boolean;
  opacity: number;
}

export interface HudInputs {
  game: Game;
  zone: string | null;
  areaId: string | null;
  character: string | null;
  level: number | null;
  campaignCurrent: CampaignRun | null;
  campaignClosed: CampaignRun[];
  mapRun: MapRun | null;
  mapPbs: Map<string, number>;
  unlocked: boolean;
  opacity: number;
  now: number;
}

/** Pure: stores → snapshot. A live map run wins over the campaign clock. */
export function buildHudSnapshot(i: HudInputs): HudSnapshot {
  const pb = personalBest(i.campaignClosed);
  const cur = i.campaignCurrent;
  const campaign = cur
    ? {
        startedAt: cur.startedAt,
        act: cur.splits[cur.splits.length - 1].act,
        deaths: cur.deaths,
        deltaMs: liveDelta(cur, pb, i.now),
        pbMs: pb?.finishedAt != null ? pb.finishedAt - pb.startedAt : null,
      }
    : null;
  const map = i.mapRun
    ? {
        name: i.mapRun.mapName,
        tier: i.mapRun.mapTier,
        startedAt: i.mapRun.startedAt,
        deaths: i.mapRun.deaths,
        pbMs: i.mapPbs.get(i.mapRun.mapName) ?? null,
      }
    : null;
  return {
    mode: map ? "map" : campaign ? "campaign" : "idle",
    game: i.game,
    zone: i.zone,
    act: parseAreaId(i.areaId).act,
    character: i.character,
    level: i.level,
    campaign,
    map,
    unlocked: i.unlocked,
    opacity: i.opacity,
  };
}
