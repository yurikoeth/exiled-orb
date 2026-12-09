import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useAiStore } from "../ai-store";
import type { AiPriceAnalysis } from "@exiled-orb/shared";

const initial = useAiStore.getState();
describe("ai-store", () => {
  beforeEach(() => useAiStore.setState(initial, true));
  afterEach(() => vi.useRealTimers());

  it("sets and clears the current analysis", () => {
    const analysis = { itemSummary: "x" } as AiPriceAnalysis;
    useAiStore.getState().setAnalysis(null, true);
    expect(useAiStore.getState().analysisLoading).toBe(true);
    useAiStore.getState().setAnalysis(analysis, false);
    expect(useAiStore.getState().currentAnalysis).toBe(analysis);
    useAiStore.getState().clearAnalysis();
    expect(useAiStore.getState()).toMatchObject({ currentAnalysis: null, analysisLoading: false });
  });

  it("tracks and clears the Ask Claude error with the analysis", () => {
    useAiStore.getState().setAiError("401");
    expect(useAiStore.getState().aiError).toBe("401");
    useAiStore.getState().clearAnalysis();
    expect(useAiStore.getState().aiError).toBeNull();
  });

  it("accumulates token usage and resets after midnight", () => {
    vi.useFakeTimers({ now: new Date("2026-09-02T10:00:00") });
    useAiStore.setState({
      dailyTokensUsed: 0,
      dailyResetAt: new Date("2026-09-03T00:00:00").getTime(),
    });
    useAiStore.getState().addTokenUsage(100);
    useAiStore.getState().addTokenUsage(50);
    expect(useAiStore.getState().dailyTokensUsed).toBe(150);

    vi.setSystemTime(new Date("2026-09-03T00:00:01"));
    useAiStore.getState().addTokenUsage(10);
    expect(useAiStore.getState().dailyTokensUsed).toBe(10);
    expect(useAiStore.getState().dailyResetAt).toBe(new Date("2026-09-04T00:00:00").getTime());
  });
});
