import { describe, it, expect } from "vitest";
import {
  parseAreaId,
  foldCampaign,
  reduceCampaign,
  emptyCampaignState,
  personalBest,
  bestActDurations,
  compareToPb,
  fromRawCampaignEvents,
  parseLogTimestamp,
} from "../campaign.js";
import type { CampaignEvent } from "../campaign.js";

const MIN = 60_000;
const area = (at: number, areaId: string, level = 10): CampaignEvent => ({
  kind: "area",
  at,
  areaId,
  level,
});

/** A PoE1 run: act N entered at N*10 minutes, maps at 105 min. */
function poe1Run(t0: number, actMinutes: number[] = [], mapAt = 105): CampaignEvent[] {
  const ev: CampaignEvent[] = [area(t0, "1_1_1", 1)];
  ev.push({ kind: "level_up", at: t0 + 1000, name: "Racer", level: 2 });
  for (let act = 2; act <= 10; act++) {
    const m = actMinutes[act] ?? act * 10;
    ev.push(area(t0 + m * MIN, act <= 5 ? `1_${act}_1` : `2_${act}_1`));
  }
  ev.push(area(t0 + mapAt * MIN, "MapWorldsGrotto", 68));
  return ev;
}

describe("parseAreaId", () => {
  it("decodes PoE1, PoE2, maps and others", () => {
    expect(parseAreaId("1_1_1")).toEqual({ act: 1, isMap: false, isTown: false });
    expect(parseAreaId("2_10_town")).toEqual({ act: 10, isMap: false, isTown: true });
    expect(parseAreaId("G3_town")).toEqual({ act: 3, isMap: false, isTown: true });
    expect(parseAreaId("G6_4")).toMatchObject({ act: 6 });
    expect(parseAreaId("MapWorldsGrotto").isMap).toBe(true);
    expect(parseAreaId("HideoutLuxurious").act).toBeNull();
    expect(parseAreaId(null).act).toBeNull();
  });
});

describe("campaign runs", () => {
  it("splits every act and finishes on the first map after act 10", () => {
    const s = foldCampaign(poe1Run(0), "poe1");
    expect(s.current).toBeNull();
    expect(s.closed).toHaveLength(1);
    const run = s.closed[0];
    expect(run.character).toBe("Racer");
    expect(run.splits.map((x) => x.act)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(run.finishedAt).toBe(105 * MIN);
  });

  it("a map before the final act does not finish the run", () => {
    const ev = [area(0, "1_1_1", 1), area(5 * MIN, "1_2_1"), area(6 * MIN, "MapWorldsGrotto", 68)];
    const s = foldCampaign(ev, "poe1");
    expect(s.current?.finishedAt).toBeNull();
  });

  it("PoE2 finishes after act 4 (EA) and tracks G-prefixed acts", () => {
    const ev = [
      area(0, "G1_1", 1),
      area(10 * MIN, "G2_1"),
      area(20 * MIN, "G3_1"),
      area(30 * MIN, "G4_1"),
      area(40 * MIN, "MapAzmerianRanges", 65),
    ];
    const s = foldCampaign(ev, "poe2");
    expect(s.closed[0].finishedAt).toBe(40 * MIN);
  });

  it("a Twilight Strand reload right after starting is the same run", () => {
    let s = reduceCampaign(emptyCampaignState(), area(0, "1_1_1", 1), "poe1");
    s = reduceCampaign(s, area(2 * MIN, "1_1_1", 1), "poe1");
    expect(s.closed).toHaveLength(0);
    expect(s.current?.startedAt).toBe(0);
  });

  // Area ids and levels from a real PoE2 1.0 launch-day Client.txt: G1_2 is
  // area level 2, and going back to it mid-run used to start a new run.
  it("PoE2 1.0: re-entering G1_2 (area level 2) mid-run does not split it", () => {
    const ev: CampaignEvent[] = [
      area(0, "G1_1", 1),
      { kind: "level_up", at: 1 * MIN, name: "Racer", level: 2 },
      area(2 * MIN, "G1_1", 1), // death reload inside the grace window
      area(6 * MIN, "G1_2", 2),
      area(12 * MIN, "G1_town", 15),
      area(25 * MIN, "G1_2", 2), // back to Clearfell 25 min in
      area(170 * MIN, "G2_1", 16),
      area(450 * MIN, "G3_1", 33),
      area(600 * MIN, "G1_2", 2), // waypoint back from Act 3
      area(700 * MIN, "G4_1_1", 46),
    ];
    const s = foldCampaign(ev, "poe2");
    expect(s.closed).toHaveLength(0);
    expect(s.current?.startedAt).toBe(0);
    expect(s.current?.character).toBe("Racer");
    expect(s.current?.splits.map((x) => x.act)).toEqual([1, 2, 3, 4]);
  });

  it("PoE1: an early Act 1 zone other than the Twilight Strand never starts a run", () => {
    const ev = [area(0, "1_1_1", 1), area(10 * MIN, "1_2_1", 13), area(30 * MIN, "1_1_2", 2)];
    const s = foldCampaign(ev, "poe1");
    expect(s.closed).toHaveLength(0);
    expect(s.current?.splits.map((x) => x.act)).toEqual([1, 2]);
  });

  // Real launch-day pattern: an alt in Act 1, then the main (Act 4) logs in to
  // its town for a moment, then back to the alt.
  it("another character's later-act town visit does not skip the run's acts", () => {
    const ev: CampaignEvent[] = [
      area(0, "G1_1", 1),
      { kind: "level_up", at: 1 * MIN, name: "Alt", level: 2 },
      area(60 * MIN, "G4_town", 53), // main character, briefly
      area(75 * MIN, "G1_town", 15), // back on the alt
      area(120 * MIN, "G2_1", 16),
      area(300 * MIN, "G3_1", 33),
    ];
    const s = foldCampaign(ev, "poe2");
    expect(s.current?.splits.map((x) => x.act)).toEqual([1, 2, 3]);
    expect(s.current?.splits[1].at).toBe(120 * MIN);
  });

  it("a second PoE2 character starting at G1_1 opens a new run", () => {
    const ev = [area(0, "G1_1", 1), area(60 * MIN, "G2_1", 16), area(24 * 60 * MIN, "G1_1", 1)];
    const s = foldCampaign(ev, "poe2");
    expect(s.closed).toHaveLength(1);
    expect(s.current?.startedAt).toBe(24 * 60 * MIN);
  });

  it("a new character closes the old run as abandoned", () => {
    const ev = [area(0, "1_1_1", 1), area(20 * MIN, "1_2_1"), area(60 * MIN, "1_1_1", 1)];
    const s = foldCampaign(ev, "poe1");
    expect(s.closed).toHaveLength(1);
    expect(s.closed[0].finishedAt).toBeNull();
    expect(s.current?.startedAt).toBe(60 * MIN);
  });

  it("counts only the run character's deaths", () => {
    const ev: CampaignEvent[] = [
      area(0, "1_1_1", 1),
      { kind: "level_up", at: 1, name: "Racer", level: 2 },
      { kind: "level_up", at: 2, name: "PartyGuy", level: 40 },
      { kind: "death", at: 3, name: "PartyGuy" },
      { kind: "death", at: 4, name: "Racer" },
    ];
    expect(foldCampaign(ev, "poe1").current?.deaths).toBe(1);
  });
});

describe("PB comparison", () => {
  const slow = foldCampaign(poe1Run(0), "poe1").closed[0];
  const fastActs = [0, 0, 8, 18, 30, 40, 50, 60, 70, 80, 90];
  const fast = foldCampaign(poe1Run(1000 * MIN, fastActs, 95), "poe1").closed[0];

  it("PB is the fastest finished run", () => {
    expect(personalBest([slow, fast])).toBe(fast);
  });

  it("deltas are negative when ahead and gold marks best segments", () => {
    const gold = bestActDurations([slow, fast]);
    const rows = compareToPb(fast, slow, gold);
    const act3 = rows.find((r) => r.act === 3)!;
    expect(act3.delta).toBe(-12 * MIN);
    // Act 3 took 12 min here vs 10 in the slow run → not gold.
    expect(act3.gold).toBe(false);
    // Act 1 took 8 min vs 20 → gold.
    expect(rows.find((r) => r.act === 1)!.gold).toBe(true);
  });
});

describe("raw scan rows", () => {
  it("parses timestamps as local time and drops malformed rows", () => {
    const at = parseLogTimestamp("2026/12/11 13:00:00");
    expect(new Date(at).getHours()).toBe(13);
    const ev = fromRawCampaignEvents([
      { ts: "2026/12/11 13:00:00", kind: "area", area_id: "1_1_1", level: 1, name: null },
      { ts: "garbage", kind: "area", area_id: "1_1_1", level: 1, name: null },
      { ts: "2026/12/11 13:00:05", kind: "level_up", area_id: null, level: 2, name: "Racer" },
      { ts: "2026/12/11 13:00:06", kind: "death", area_id: null, level: null, name: null },
    ]);
    expect(ev.map((e) => e.kind)).toEqual(["area", "level_up"]);
  });
});
