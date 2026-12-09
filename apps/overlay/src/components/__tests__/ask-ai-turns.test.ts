import { describe, it, expect, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../../utils/store", () => ({
  getStore: vi.fn().mockRejectedValue(new Error("no store")),
  persistToStore: vi.fn(),
  getApiKey: vi.fn(),
}));

import { toTurns } from "../AskAi";
import { formatClock, formatDelta } from "../CampaignTimer";

describe("Ask AI turns", () => {
  it("maps roles, drops error bubbles, re-sends only the newest image", () => {
    const img = { dataUrl: "data:x", base64: "AAA", mediaType: "image/png" };
    const turns = toTurns([
      { role: "user", text: "old", image: img },
      { role: "ai", text: "No API key set", error: true },
      { role: "ai", text: "answer" },
      { role: "user", text: "new", image: img },
    ]);
    expect(turns.map((t) => t.role)).toEqual(["user", "assistant", "user"]);
    expect(turns[0].image).toBeNull();
    expect(turns[2].image).toEqual({ media_type: "image/png", data: "AAA" });
  });
});

describe("race clock", () => {
  it("formats clocks and signed deltas", () => {
    expect(formatClock(65_000)).toBe("1:05");
    expect(formatClock(3_725_000)).toBe("1:02:05");
    expect(formatDelta(-90_000)).toBe("−1:30");
    expect(formatDelta(42_000)).toBe("+0:42");
  });
});
