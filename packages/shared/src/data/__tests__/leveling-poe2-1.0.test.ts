import { describe, it, expect } from "vitest";
import { getLevelingGuide, findCurrentStep } from "../leveling-guide.js";

describe("PoE2 guide after 1.0", () => {
  const guide = getLevelingGuide("poe2");

  it("has no Interlude acts (1.0 removed them)", () => {
    const acts = [...new Set(guide.steps.map((s) => s.act))];
    expect(acts).toEqual([1, 2, 3, 4]);
    expect(guide.actLabels).toBeUndefined();
  });

  it("no longer resolves Interlude zones to steps", () => {
    expect(findCurrentStep(guide, "Scorched Farmlands", 60)).toBeNull();
    expect(findCurrentStep(guide, "The Refuge", 60)).toBeNull();
  });
});
