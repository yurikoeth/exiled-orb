import { describe, it, expect } from "vitest";
import { SEASONS, getSeason, getCurrentLeague, getSeasonState } from "../seasons.js";

describe("SEASONS config", () => {
  it("has a valid entry per game", () => {
    for (const game of ["poe1", "poe2"] as const) {
      const season = getSeason(game);
      expect(season.game).toBe(game);
      expect(season.name.length).toBeGreaterThan(0);
      expect(Number.isNaN(Date.parse(season.startAt))).toBe(false);
      if (season.endAt)
        expect(Date.parse(season.endAt)).toBeGreaterThan(Date.parse(season.startAt));
      if (season.next?.startAt) {
        expect(Number.isNaN(Date.parse(season.next.startAt))).toBe(false);
      }
    }
  });

  it("is not stale for today's date", () => {
    // If this fails, a new league has launched: update seasons.ts.
    for (const game of ["poe1", "poe2"] as const) {
      expect(getSeasonState(SEASONS[game], Date.now()).kind).not.toBe("stale");
    }
  });

  it("resolves the API league id per game", () => {
    expect(getCurrentLeague("poe1")).toBe(SEASONS.poe1.leagueId ?? SEASONS.poe1.name);
    expect(getCurrentLeague("poe2")).toBe(SEASONS.poe2.leagueId ?? SEASONS.poe2.name);
  });
});

describe("live league detection", () => {
  it("picks the first non-permanent league from poe.ninja's list", async () => {
    const { pickLiveLeague } = await import("../seasons.js");
    expect(
      pickLiveLeague([
        { id: "Conquerors of Wraeclast", name: "Conquerors of Wraeclast" },
        { id: "Standard", name: "Standard" },
      ])
    ).toBe("Conquerors of Wraeclast");
    expect(pickLiveLeague([{ id: "Standard" }, { id: "Hardcore" }])).toBeNull();
    expect(pickLiveLeague({ nope: true })).toBeNull();
    expect(pickLiveLeague([{ id: "" }, { name: "x" }])).toBeNull();
  });

  it("live league wins over the manual config, overrides win over both", async () => {
    const { setLiveLeague, getCurrentLeague, resolveLeague, SEASONS } =
      await import("../seasons.js");
    setLiveLeague("poe2", "Conquerors of Wraeclast");
    expect(getCurrentLeague("poe2")).toBe("Conquerors of Wraeclast");
    expect(resolveLeague("poe2", { poe2: "Standard" })).toBe("Standard");
    setLiveLeague("poe2", "Hardcore");
    expect(getCurrentLeague("poe2")).toBe(SEASONS.poe2.leagueId ?? SEASONS.poe2.name);
    setLiveLeague("poe2", null);
  });
});

describe("league config for the 1.0 launch window", () => {
  it("PoE1 is on 3.30, PoE2 knows Conquerors of Wraeclast is next", () => {
    expect(SEASONS.poe1.name).toBe("Covens of Umbra");
    expect(SEASONS.poe2.next?.name).toBe("Conquerors of Wraeclast");
  });
});
