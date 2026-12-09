import { describe, it, expect } from "vitest";
import { isSameMapInstance, RESUME_WINDOW_MS } from "../speedrun.js";

const pending = { mapName: "Sunken City", areaSeed: 777, completedAt: 1_000 };

describe("isSameMapInstance", () => {
  it("same seed resumes, a new seed is a new map — however much time passed", () => {
    expect(isSameMapInstance(pending, "Sunken City", 777, 1_000 + 3_600_000)).toBe(true);
    expect(isSameMapInstance(pending, "Sunken City", 778, 1_001)).toBe(false);
  });

  it("a different map never resumes", () => {
    expect(isSameMapInstance(pending, "Strand", 777, 1_001)).toBe(false);
  });

  it("without seeds, the same map name within the window resumes", () => {
    const noSeed = { ...pending, areaSeed: null };
    expect(isSameMapInstance(noSeed, "Sunken City", null, 1_000 + RESUME_WINDOW_MS)).toBe(true);
    expect(isSameMapInstance(noSeed, "Sunken City", null, 1_001 + RESUME_WINDOW_MS)).toBe(false);
  });
});
