import { describe, it, expect, beforeEach, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());
const getApiKey = vi.hoisted(() => vi.fn<() => Promise<string | null>>());
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));
vi.mock("../../utils/store", () => ({ getApiKey }));

import { askClaudeAboutItem, showLocalAnalysis, canAskClaude } from "../useAiAnalysis";
import { useAiStore } from "../../stores/ai-store";
import { useSettingsStore } from "../../stores/settings-store";
import { DEFAULT_SETTINGS } from "@exiled-orb/shared";
import type { ParsedItem, PriceResult } from "@exiled-orb/shared";

let counter = 0;
/** Each rare gets a unique name so the module-level analysis cache never collides. */
function rare(
  mods: string[] = ["+120 to maximum Life", "+46% to Fire Resistance", "+45% to Cold Resistance"]
): ParsedItem {
  return {
    raw: "",
    game: "poe1",
    itemClass: "Body Armours",
    rarity: "Rare",
    name: `Item ${counter++}`,
    baseType: "Astral Plate",
    itemLevel: 86,
    quality: null,
    sockets: null,
    links: null,
    implicits: [],
    explicits: mods.map((text) => ({ text, type: "explicit" as const })),
    enchants: [],
    corrupted: false,
    mirrored: false,
    unidentified: false,
    influences: [],
    stackSize: null,
    mapTier: null,
    gemLevel: null,
    requirements: {},
    properties: {},
  };
}

const AI_JSON = JSON.stringify({
  itemSummary: "Almost worthy of me.",
  modTiers: [],
  priceRecommendation: { minChaos: 50, maxChaos: 100, confidence: "high", reasoning: "x" },
  craftAdvice: null,
  buyOrCraft: "buy",
  buyOrCraftReason: "",
});

function enableAi(enabled: boolean) {
  useSettingsStore.setState({
    settings: { ...DEFAULT_SETTINGS, ai: { enabled, witchPersona: false } },
  });
}

describe("price insight", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    getApiKey.mockReset().mockResolvedValue(null);
    useAiStore.getState().clearAnalysis();
    enableAi(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("the local card needs no key, no API call, and no AI setting", () => {
    enableAi(false);
    showLocalAnalysis(rare(), { chaosValue: 42 } as PriceResult);
    const analysis = useAiStore.getState().currentAnalysis;
    expect(invokeMock).not.toHaveBeenCalled();
    expect(getApiKey).not.toHaveBeenCalled();
    expect(analysis?.modTiers.map((m) => m.tier)).toEqual([1, 1, 2]);
    expect(analysis?.priceRecommendation.reasoning).toContain("42c listed");
    expect(analysis?.itemSummary).toContain("life + res");
  });

  it("uniques and modless rares get no local card", () => {
    showLocalAnalysis({ ...rare(), rarity: "Unique" }, null);
    expect(useAiStore.getState().currentAnalysis).toBeNull();
    showLocalAnalysis(rare([]), null);
    expect(useAiStore.getState().currentAnalysis).toBeNull();
  });

  it("Ask Claude is only offered for rares and uniques", () => {
    expect(canAskClaude(rare())).toBe(true);
    expect(canAskClaude({ ...rare(), rarity: "Unique" })).toBe(true);
    expect(canAskClaude({ ...rare(), rarity: "Currency" })).toBe(false);
    expect(canAskClaude(null)).toBe(false);
  });

  it("Ask Claude without a key explains instead of calling", async () => {
    await askClaudeAboutItem(rare(), null);
    expect(invokeMock).not.toHaveBeenCalled();
    expect(useAiStore.getState().aiError).toContain("API key");
  });

  it("Ask Claude calls Rust with the persona flag and caches per item", async () => {
    getApiKey.mockResolvedValue("sk-ant");
    invokeMock.mockResolvedValue("```json\n" + AI_JSON + "\n```");
    const item = rare();
    await askClaudeAboutItem(item, { chaosValue: 10, source: "poe.ninja" } as PriceResult);
    expect(invokeMock).toHaveBeenCalledWith(
      "analyze_item_price",
      expect.objectContaining({ apiKey: "sk-ant", persona: false })
    );
    const args = invokeMock.mock.calls[0][1] as { itemJson: string; marketContext: string };
    expect(JSON.parse(args.itemJson).explicits).toHaveLength(3);
    const ctx = JSON.parse(args.marketContext);
    expect(ctx).toMatchObject({ currentPriceChaos: 10, league: "Covens of Umbra" });
    expect(useAiStore.getState().currentAnalysis?.itemSummary).toBe("Almost worthy of me.");
    expect(useAiStore.getState().analysisLoading).toBe(false);

    await askClaudeAboutItem(item, null);
    expect(invokeMock).toHaveBeenCalledTimes(1);
  });

  it("an API failure keeps the local card and reports the error", async () => {
    getApiKey.mockResolvedValue("sk-ant");
    invokeMock.mockRejectedValue(new Error("Claude API error 401"));
    await askClaudeAboutItem(rare(), null);
    expect(useAiStore.getState().currentAnalysis?.priceRecommendation.reasoning).toContain(
      "mod tier analysis only"
    );
    expect(useAiStore.getState().aiError).toContain("401");
    expect(useAiStore.getState().analysisLoading).toBe(false);
  });

  it("unparseable output counts as a failure", async () => {
    getApiKey.mockResolvedValue("sk-ant");
    invokeMock.mockResolvedValue("The Witch says nothing useful.");
    await askClaudeAboutItem({ ...rare(), rarity: "Unique" }, null);
    expect(useAiStore.getState().currentAnalysis).toBeNull();
    expect(useAiStore.getState().aiError).toBeTruthy();
  });
});
