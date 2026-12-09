import { describe, it, expect, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../store", () => ({
  getStore: vi.fn().mockRejectedValue(new Error("no store")),
  persistToStore: vi.fn(),
  getApiKey: vi.fn(),
}));

import { buildHudSnapshot } from "../hud";
import type { HudInputs } from "../hud";
import { foldCampaign } from "@exiled-orb/shared";
import type { CampaignEvent, MapRun } from "@exiled-orb/shared";

const MIN = 60_000;
const area = (at: number, areaId: string, level = 10): CampaignEvent => ({
  kind: "area",
  at,
  areaId,
  level,
});

function base(over: Partial<HudInputs> = {}): HudInputs {
  return {
    game: "poe1",
    zone: "The Coast",
    areaId: "1_1_2",
    character: "Racer",
    level: 3,
    campaignCurrent: null,
    campaignClosed: [],
    mapRun: null,
    mapPbs: new Map(),
    unlocked: false,
    opacity: 0.5,
    now: 10 * MIN,
    ...over,
  };
}

describe("HUD snapshot", () => {
  it("idle shows character and zone with the act from the area id", () => {
    const s = buildHudSnapshot(base());
    expect(s.mode).toBe("idle");
    expect(s.act).toBe(1);
    expect(s.campaign).toBeNull();
  });

  it("campaign mode carries the clock start, act, deaths and PB delta", () => {
    const pbRun = foldCampaign(
      [area(0, "1_1_1", 1), area(20 * MIN, "1_2_1"), area(30 * MIN, "1_3_1")],
      "poe1"
    ).current!;
    const pb = { ...pbRun, finishedAt: 300 * MIN };
    const cur = foldCampaign(
      [area(1000 * MIN, "1_1_1", 1), area(1015 * MIN, "1_2_1")],
      "poe1"
    ).current!;
    const s = buildHudSnapshot(
      base({ campaignCurrent: cur, campaignClosed: [pb], now: 1016 * MIN })
    );
    expect(s.mode).toBe("campaign");
    expect(s.campaign?.act).toBe(2);
    expect(s.campaign?.deltaMs).toBe(-5 * MIN); // entered Act 2 at 15m vs PB's 20m
    expect(s.campaign?.pbMs).toBe(300 * MIN);
  });

  it("a live map run wins and brings that map's PB", () => {
    const run = { mapName: "Grotto", mapTier: 16, startedAt: 9 * MIN, deaths: 1 } as MapRun;
    const s = buildHudSnapshot(base({ mapRun: run, mapPbs: new Map([["Grotto", 120_000]]) }));
    expect(s.mode).toBe("map");
    expect(s.map).toMatchObject({ name: "Grotto", tier: 16, pbMs: 120_000, deaths: 1 });
  });
});
