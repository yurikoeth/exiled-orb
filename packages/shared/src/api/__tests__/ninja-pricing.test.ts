import { describe, expect, it } from "vitest";
import type { ParsedItem } from "../../types/index.js";
import type { NinjaLine } from "../poe-ninja.js";
import { parseNinjaResponse } from "../poe-ninja.js";
import {
  buildNinjaSourceUrl,
  buildTradeQuery,
  buildTradeUrl,
  matchNinjaLines,
  ninjaSourcesFor,
  summarizeMatch,
} from "../ninja-pricing.js";

function item(over: Partial<ParsedItem>): ParsedItem {
  return {
    raw: "",
    game: "poe1",
    itemClass: "Body Armours",
    rarity: "Rare",
    name: null,
    baseType: "Astral Plate",
    itemLevel: 86,
    quality: null,
    sockets: null,
    links: null,
    implicits: [],
    explicits: [],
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
    ...over,
  };
}

const line = (over: Partial<NinjaLine>): NinjaLine => ({
  name: "x",
  chaosValue: 1,
  divineValue: 0,
  icon: "",
  change: 0,
  listingCount: 50,
  ...over,
});

describe("parseNinjaResponse — exchange primary currency", () => {
  it("reads PoE1 exchange values as chaos and derives divines from rates.divine", () => {
    const lines = parseNinjaResponse({
      core: { primary: "chaos", rates: { divine: 0.004 } },
      items: [{ id: "deafening-essence-of-greed", name: "Deafening Essence of Greed" }],
      lines: [{ id: "deafening-essence-of-greed", primaryValue: 3.5 }],
    });
    expect(lines[0].name).toBe("Deafening Essence of Greed");
    expect(lines[0].chaosValue).toBe(3.5);
    expect(lines[0].divineValue).toBeCloseTo(0.014);
  });

  it("keeps PoE2 divine-primary conversion", () => {
    const lines = parseNinjaResponse({
      core: { primary: "divine", rates: { chaos: 10 } },
      items: [{ id: "a", name: "Exalted Orb" }],
      lines: [{ id: "a", primaryValue: 0.002 }],
    });
    expect(lines[0].chaosValue).toBeCloseTo(0.02);
    expect(lines[0].divineValue).toBe(0.002);
  });

  it("keeps gem and base variant fields from stash lines", () => {
    const [gem] = parseNinjaResponse({
      lines: [
        {
          name: "Arc",
          chaosValue: 5,
          gemLevel: 21,
          gemQuality: 20,
          corrupted: true,
          variant: "21/20c",
        },
      ],
    });
    expect(gem).toMatchObject({ gemLevel: 21, gemQuality: 20, corrupted: true, variant: "21/20c" });
  });
});

describe("ninjaSourcesFor", () => {
  it("routes PoE1 stackables through Currency, the hinted type, then the rest", () => {
    const src = ninjaSourcesFor(
      item({ itemClass: "Stackable Currency", rarity: "Currency", baseType: "Dense Fossil" })
    );
    expect(src[0]).toEqual({ kind: "exchange", type: "Currency" });
    expect(src[1]).toEqual({ kind: "exchange", type: "Fossil" });
    expect(src.length).toBeGreaterThan(10);
  });

  it("sends divination cards to the exchange, not the broken stash type", () => {
    expect(ninjaSourcesFor(item({ rarity: "Divination Card", baseType: "The Doctor" }))).toEqual([
      { kind: "exchange", type: "DivinationCard" },
    ]);
  });

  it("routes uniques by class, with PoE2 plural types and new categories", () => {
    expect(
      ninjaSourcesFor(item({ rarity: "Unique", name: "Forbidden Flame", itemClass: "Jewels" }))
    ).toEqual([{ kind: "stash", type: "ForbiddenJewel" }]);
    expect(
      ninjaSourcesFor(item({ game: "poe2", rarity: "Unique", name: "X", itemClass: "Charms" }))
    ).toEqual([{ kind: "stash", type: "UniqueCharms" }]);
    expect(
      ninjaSourcesFor(item({ game: "poe2", rarity: "Unique", name: "X", itemClass: "Rings" }))
    ).toEqual([{ kind: "stash", type: "UniqueAccessories" }]);
  });

  it("prices PoE1 rare bases only at ilvl 82+", () => {
    expect(ninjaSourcesFor(item({ itemLevel: 84 }))).toEqual([{ kind: "stash", type: "BaseType" }]);
    expect(ninjaSourcesFor(item({ itemLevel: 75 }))).toEqual([]);
  });

  it("builds exchange and stash URLs", () => {
    expect(buildNinjaSourceUrl("poe1", "Covens", { kind: "exchange", type: "Essence" })).toBe(
      "https://poe.ninja/poe1/api/economy/exchange/current/overview?league=Covens&type=Essence"
    );
    expect(buildNinjaSourceUrl("poe2", "Std", { kind: "stash", type: "UniqueWeapons" })).toContain(
      "/poe2/api/economy/stash/current/item/overview?league=Std&type=UniqueWeapons"
    );
  });
});

describe("matchNinjaLines", () => {
  const gems = [
    line({ name: "Arc", gemLevel: 20, gemQuality: 0, chaosValue: 1 }),
    line({ name: "Arc", gemLevel: 20, gemQuality: 20, chaosValue: 3 }),
    line({ name: "Arc", gemLevel: 21, gemQuality: 20, corrupted: true, chaosValue: 40 }),
    line({ name: "Arc", gemLevel: 21, gemQuality: 0, corrupted: true, chaosValue: 15 }),
  ];
  const gemSrc = { kind: "stash" as const, type: "SkillGem" };

  it("matches gem level, quality and corruption", () => {
    const g = item({
      rarity: "Gem",
      itemClass: "Skill Gems",
      baseType: "Arc",
      gemLevel: 21,
      quality: 20,
      corrupted: true,
    });
    const m = matchNinjaLines(g, gemSrc, gems)!;
    expect(m.lines[0].chaosValue).toBe(40);
    expect(m.quality).toBe("exact");
  });

  it("rounds an odd quality down to the nearest bucket and flags it fuzzy", () => {
    const g = item({
      rarity: "Gem",
      itemClass: "Skill Gems",
      baseType: "Arc",
      gemLevel: 20,
      quality: 13,
    });
    const m = matchNinjaLines(g, gemSrc, gems)!;
    expect(m.lines[0].chaosValue).toBe(1);
    expect(m.quality).toBe("fuzzy");
  });

  it("never prices an uncorrupted gem off a corrupted line", () => {
    const g = item({
      rarity: "Gem",
      itemClass: "Skill Gems",
      baseType: "Arc",
      gemLevel: 21,
      quality: 20,
    });
    expect(matchNinjaLines(g, gemSrc, gems)!.lines[0].chaosValue).toBe(3);
  });

  it("matches unique links and refuses an unlinked price for a 6L", () => {
    const lines = [
      line({ name: "Kaom's Heart", chaosValue: 10 }),
      line({ name: "Kaom's Heart", chaosValue: 90, links: 6 }),
    ];
    const src = { kind: "stash" as const, type: "UniqueArmour" };
    const u = item({ rarity: "Unique", name: "Kaom's Heart", baseType: "Glorious Plate" });
    expect(matchNinjaLines(u, src, lines)!.lines[0].chaosValue).toBe(10);
    expect(matchNinjaLines({ ...u, links: 6 }, src, lines)!.lines[0].chaosValue).toBe(90);
    expect(matchNinjaLines({ ...u, links: 5 }, src, lines)).toBeNull();
  });

  it("gives a range when a unique has roll variants", () => {
    const lines = [
      line({ name: "Watcher's Eye", chaosValue: 50, variant: "A" }),
      line({ name: "Watcher's Eye", chaosValue: 5, variant: "B" }),
      line({ name: "Watcher's Eye", chaosValue: 400, variant: "C" }),
    ];
    const src = { kind: "stash" as const, type: "UniqueJewel" };
    const m = matchNinjaLines(
      item({ rarity: "Unique", name: "Watcher's Eye", itemClass: "Jewels" }),
      src,
      lines
    )!;
    const p = summarizeMatch(m, src);
    expect(p.chaosValue).toBe(50);
    expect(p.priceRange).toEqual([5, 400]);
    expect(p.confidence).toBe("fuzzy");
  });

  it("prices bases by ilvl bucket and influence", () => {
    const lines = [
      line({ name: "Astral Plate", levelRequired: 82, chaosValue: 2 }),
      line({ name: "Astral Plate", levelRequired: 86, chaosValue: 8 }),
      line({ name: "Astral Plate", levelRequired: 86, variant: "Shaper", chaosValue: 30 }),
    ];
    const src = { kind: "stash" as const, type: "BaseType" };
    expect(matchNinjaLines(item({ itemLevel: 85 }), src, lines)!.lines[0].chaosValue).toBe(2);
    expect(matchNinjaLines(item({ itemLevel: 86 }), src, lines)!.lines[0].chaosValue).toBe(8);
    const shaper = matchNinjaLines(item({ itemLevel: 86, influences: ["Shaper"] }), src, lines)!;
    expect(shaper.lines[0].chaosValue).toBe(30);
    expect(shaper.quality).toBe("low");
  });

  it("drops confidence on thin stash listings", () => {
    const src = { kind: "stash" as const, type: "UniqueArmour" };
    const m = { lines: [line({ listingCount: 2 })], quality: "exact" as const };
    expect(summarizeMatch(m, src).confidence).toBe("low");
    expect(summarizeMatch(m, { kind: "exchange", type: "Currency" }).confidence).toBe("exact");
  });
});

describe("trade link", () => {
  it("prefills a unique search on the official site", () => {
    const url = buildTradeUrl(
      item({ rarity: "Unique", name: "Kaom's Heart", baseType: "Glorious Plate" }),
      "Covens of Umbra"
    )!;
    expect(url.startsWith("https://www.pathofexile.com/trade/search/Covens%20of%20Umbra?q=")).toBe(
      true
    );
    const q = JSON.parse(decodeURIComponent(url.split("?q=")[1]));
    expect(q.query).toMatchObject({ name: "Kaom's Heart", type: "Glorious Plate" });
  });

  it("adds PoE1 stat filters for rares and uses trade2 for PoE2", () => {
    const rare = item({ explicits: [{ text: "+120 to maximum Life", type: "explicit" }] });
    const q = buildTradeQuery(rare)!.query as { stats: Array<{ filters: unknown[] }> };
    expect(q.stats[0].filters.length).toBe(1);
    expect(buildTradeUrl({ ...rare, game: "poe2" }, "Dawn")).toContain(
      "/trade2/search/poe2/Dawn?q="
    );
  });
});
