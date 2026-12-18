import { describe, it, expect } from "vitest";
import { endsMapRun, isHideout } from "../hideout-names.js";

describe("isHideout", () => {
  it("recognises hideouts in both games", () => {
    expect(isHideout("Coastal Hideout")).toBe(true);
    expect(isHideout("Celestial Nebula Hideout")).toBe(true);
    expect(isHideout("Felled Hideout")).toBe(true);
    expect(isHideout("Guild Hideout")).toBe(true);
  });

  it("does not treat campaign zones or towns as hideouts", () => {
    // Was listed as a hideout — it is the Act 1 / Act 6 starting zone.
    expect(isHideout("The Twilight Strand")).toBe(false);
    expect(isHideout("Clearfell Encampment")).toBe(false);
    expect(isHideout("Ziggurat Encampment")).toBe(false);
    expect(isHideout("Kingsmarch")).toBe(false);
    expect(isHideout("Lioneye's Watch")).toBe(false);
  });
});

describe("endsMapRun", () => {
  it("ends on hideouts in both games", () => {
    expect(endsMapRun("Beacon of Salvation Hideout")).toBe(true);
    expect(endsMapRun("Coastal Hideout")).toBe(true);
  });

  // Real PoE2 1.0 Client.txt: MapCanyon → G_Endgame_Town "The Ziggurat
  // Refuge" after the map, never a hideout. The run used to keep ticking.
  it("ends on the PoE2 1.0 endgame hub, by name or area id", () => {
    expect(endsMapRun("The Ziggurat Refuge")).toBe(true);
    expect(endsMapRun("", "G_Endgame_Town")).toBe(true);
  });

  it("keeps the run open on towns, including the Act 3 Ziggurat Encampment", () => {
    expect(endsMapRun("Ziggurat Encampment", "G3_town")).toBe(false);
    expect(endsMapRun("Kingsmarch", "G4_town")).toBe(false);
    expect(endsMapRun("Lioneye's Watch", "1_1_town")).toBe(false);
  });
});
