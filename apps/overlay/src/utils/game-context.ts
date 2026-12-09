import {
  actLabel,
  findCurrentStep,
  getLevelingGuide,
  parseAreaId,
  personalBest,
  resolveLeague,
} from "@exiled-orb/shared";
import type { CampaignRun, Game } from "@exiled-orb/shared";
import { useOverlayStore } from "../stores/overlay-store";
import { useSettingsStore } from "../stores/settings-store";
import { useCampaignStore } from "../stores/campaign-store";
import { useBuildStore } from "../stores/build-store";
import { usePobStore, summarizePlanForLevel } from "../stores/pob-store";
import { formatClock, formatDelta, liveDelta } from "../components/CampaignTimer";

/** Everything the Ask AI context block can mention. All optional. */
export interface GameContextInput {
  game: Game;
  league: string;
  character?: { name: string; className: string | null; level: number | null } | null;
  zone?: string | null;
  areaLevel?: number | null;
  act?: number | null;
  inMap?: boolean;
  guideObjective?: string | null;
  run?: { elapsedMs: number; act: number; deaths: number; deltaMs: number | null } | null;
  pbMs?: number | null;
  build?: {
    name: string;
    className: string;
    level: number;
    goal?: string | null;
    keyItems: string[];
    gearSummary?: string | null;
  } | null;
  /** The imported PoB plan, already reduced to what matters at this level. */
  buildPlan?: string | null;
}

/**
 * Render the <game_state> block for Ask AI. Plain "Key: value" lines — the
 * model reads them fine and the user can inspect exactly what's sent.
 */
export function formatGameContext(c: GameContextInput): string {
  const lines: string[] = [];
  lines.push(
    `Game: ${c.game === "poe1" ? "Path of Exile 1" : "Path of Exile 2"} · league ${c.league}`
  );
  if (c.character) {
    const bits = [c.character.name];
    if (c.character.className) bits.push(c.character.className);
    if (c.character.level != null) bits.push(`level ${c.character.level}`);
    lines.push(`Character: ${bits.join(", ")}`);
  }
  if (c.zone) {
    const where = [c.zone];
    if (c.act != null) where.push(actLabel(c.act));
    if (c.inMap) where.push("map");
    if (c.areaLevel != null) where.push(`area level ${c.areaLevel}`);
    lines.push(`Zone: ${where.join(" · ")}`);
  }
  if (c.guideObjective) lines.push(`Guide objective here: ${c.guideObjective}`);
  if (c.run) {
    const delta = c.run.deltaMs != null ? ` (${formatDelta(c.run.deltaMs)} vs PB)` : "";
    lines.push(
      `Campaign run: ${formatClock(c.run.elapsedMs)} elapsed, in ${actLabel(c.run.act)}, ${c.run.deaths} deaths${delta}`
    );
  }
  if (c.pbMs != null) lines.push(`Campaign PB (to maps): ${formatClock(c.pbMs)}`);
  if (c.build) {
    lines.push(
      `Active build: ${c.build.name} (${c.build.className}, level ${c.build.level})${c.build.goal ? ` — goal: ${c.build.goal}` : ""}`
    );
    if (c.build.keyItems.length) lines.push(`Key uniques: ${c.build.keyItems.join(", ")}`);
    if (c.build.gearSummary) lines.push(`Gear:\n${c.build.gearSummary}`);
  }
  if (c.buildPlan) lines.push(`Build plan (from Path of Building):\n${c.buildPlan}`);
  return lines.join("\n");
}

/** Snapshot the live stores into a GameContextInput. */
export function collectGameContext(now = Date.now()): GameContextInput {
  const o = useOverlayStore.getState();
  const settings = useSettingsStore.getState().settings;
  const game: Game = o.detectedGame ?? settings.game;
  const area = parseAreaId(o.areaId);

  const camp = useCampaignStore.getState().byGame[game];
  const pb = personalBest(camp.closed);
  const cur: CampaignRun | null = camp.current;

  const step =
    o.currentZone && !area.isMap
      ? findCurrentStep(getLevelingGuide(game), o.currentZone, o.characterLevel)
      : null;

  const ab = useBuildStore.getState().activeBuild;
  const hasGear = ab?.gearSummary && !ab.gearSummary.startsWith("(no gear data");

  const plan = usePobStore.getState().plans[game];

  return {
    game,
    league: resolveLeague(game, settings.leagues),
    character: o.characterName
      ? { name: o.characterName, className: o.characterClass, level: o.characterLevel }
      : null,
    zone: o.currentZone,
    areaLevel: o.areaLevel,
    act: area.act,
    inMap: area.isMap,
    guideObjective: step?.objective ?? null,
    run: cur
      ? {
          elapsedMs: now - cur.startedAt,
          act: cur.splits[cur.splits.length - 1].act,
          deaths: cur.deaths,
          deltaMs: liveDelta(cur, pb, now),
        }
      : null,
    pbMs: pb?.finishedAt != null ? pb.finishedAt - pb.startedAt : null,
    build: ab
      ? {
          name: ab.characterName,
          className: ab.characterClass,
          level: ab.level,
          goal: ab.goal ? `${ab.goal.buildName} (${ab.goal.focus.join(", ")})` : null,
          keyItems: ab.keyItems,
          gearSummary: hasGear ? ab.gearSummary : null,
        }
      : null,
    buildPlan: plan ? summarizePlanForLevel(plan, o.characterLevel) : null,
  };
}
