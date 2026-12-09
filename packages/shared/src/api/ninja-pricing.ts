/**
 * Which poe.ninja overview prices a copied item, and which line on it is the
 * item. Split from the fetch so it can be tested without the network.
 *
 * Endpoint and type names verified 2026-12-09 against https://poe.ninja/docs/api
 * and live payloads:
 * - exchange overview (`/exchange/current/overview`) — bulk-traded items, one
 *   line per item, priced in the game's primary currency.
 * - stash item overview (`/stash/current/item/overview`) — items priced from
 *   public-stash listings, with variants (links, gem level/quality, ilvl…).
 * The PoE1 stash DivinationCard type errors since the exchange took cards
 * over, so cards route to the exchange.
 */

import type { Game, Influence, ParsedItem } from "../types/index.js";
import type { NinjaLine } from "./poe-ninja.js";
import { NINJA_BASE_URLS } from "./poe-ninja.js";
import { matchMod } from "../data/stat-mappings.js";

export interface NinjaSource {
  kind: "exchange" | "stash";
  /** poe.ninja `type=` value */
  type: string;
}

const ex = (type: string): NinjaSource => ({ kind: "exchange", type });
const st = (type: string): NinjaSource => ({ kind: "stash", type });

/** Every PoE1 exchange type, in rough order of how often a copy hits it. */
export const POE1_EXCHANGE_TYPES = [
  "Currency",
  "Fragment",
  "Essence",
  "Fossil",
  "Resonator",
  "Oil",
  "DeliriumOrb",
  "Omen",
  "Scarab",
  "Tattoo",
  "Runegraft",
  "AllflameEmber",
  "Astrolabe",
  "DjinnCoin",
  "Artifact",
  "DivinationCard",
] as const;

/** Every PoE2 exchange type. */
export const POE2_EXCHANGE_TYPES = [
  "Currency",
  "Fragments",
  "Essences",
  "Runes",
  "SoulCores",
  "Idols",
  "Ritual",
  "Expedition",
  "Delirium",
  "Breach",
  "Abyss",
  "Verisium",
  "UncutGems",
  "LineageSupportGems",
] as const;

/** Name keywords → the exchange type that lists them (checked before the sweep). */
const POE1_NAME_HINTS: Array<[RegExp, string]> = [
  [/essence|remnant of corruption/i, "Essence"],
  [/fossil/i, "Fossil"],
  [/resonator/i, "Resonator"],
  [/\boil$/i, "Oil"],
  [/delirium orb/i, "DeliriumOrb"],
  [/^omen /i, "Omen"],
  [/scarab/i, "Scarab"],
  [/tattoo/i, "Tattoo"],
  [/runegraft/i, "Runegraft"],
  [/allflame|ember/i, "AllflameEmber"],
  [/astrolabe/i, "Astrolabe"],
  [/djinn|coin of/i, "DjinnCoin"],
  [
    /exotic coinage|sun artifact|order artifact|broken circle|black scythe|astragali|burial medallion|scrap metal|dousing|exotic/i,
    "Artifact",
  ],
  [
    /splinter|fragment|emblem|offering|crest|key|reliquary|breachstone|invitation|sigil|timeless/i,
    "Fragment",
  ],
];

const POE2_NAME_HINTS: Array<[RegExp, string]> = [
  [/essence/i, "Essences"],
  [/\brune\b|talisman of/i, "Runes"],
  [/soul core/i, "SoulCores"],
  [/idol/i, "Idols"],
  [/^omen /i, "Ritual"],
  [/catalyst|breach ?splinter|breachstone/i, "Breach"],
  [/distilled|diluted liquid|concentrated liquid|liquid /i, "Delirium"],
  [/artifact|exotic coinage|logbook/i, "Expedition"],
  [/abyss|preserved/i, "Abyss"],
  [/verisium/i, "Verisium"],
  [/uncut/i, "UncutGems"],
  [/splinter|fragment|key|crest|tablet piece/i, "Fragments"],
];

function hinted(name: string, hints: Array<[RegExp, string]>): string[] {
  return hints.filter(([re]) => re.test(name)).map(([, t]) => t);
}

/** Exchange types to try for a stackable item: hinted first, then every other type. */
function exchangeSweep(game: Game, name: string): NinjaSource[] {
  const all: readonly string[] = game === "poe2" ? POE2_EXCHANGE_TYPES : POE1_EXCHANGE_TYPES;
  const first = ["Currency", ...hinted(name, game === "poe2" ? POE2_NAME_HINTS : POE1_NAME_HINTS)];
  const order = [...new Set([...first, ...all])];
  return order.map(ex);
}

const POE2_UNIQUE_TYPES: Record<string, string> = {
  UniqueWeapon: "UniqueWeapons",
  UniqueArmour: "UniqueArmours",
  UniqueAccessory: "UniqueAccessories",
  UniqueFlask: "UniqueFlasks",
  UniqueJewel: "UniqueJewels",
  UniqueCharm: "UniqueCharms",
  UniqueRelic: "UniqueSanctumRelics",
  UniqueTablet: "UniqueTablets",
};

/** Unique stash category from the item class (singular PoE1 names). */
export function uniqueCategory(item: ParsedItem): string {
  const cls = item.itemClass.toLowerCase();
  const name = (item.name ?? "").toLowerCase();
  if (item.game === "poe1" && /^forbidden (flame|flesh)$/.test(name)) return "ForbiddenJewel";
  if (cls.includes("charm")) return "UniqueCharm";
  if (cls.includes("relic")) return "UniqueRelic";
  if (cls.includes("tablet")) return "UniqueTablet";
  if (cls.includes("tincture")) return "UniqueTincture";
  if (cls.includes("jewel")) return "UniqueJewel";
  if (cls.includes("flask")) return "UniqueFlask";
  if (cls.includes("map") || cls.includes("waystone")) return "UniqueMap";
  if (/\b(rings?|amulets?|belts?)\b/.test(cls)) return "UniqueAccessory";
  if (
    /weapon|bow|wand|staff|staves|dagger|sceptre|mace|axe|sword|claw|spear|crossbow|quarterstaff|flail|talisman|rod/.test(
      cls
    )
  )
    return "UniqueWeapon";
  return "UniqueArmour";
}

/**
 * Overviews to try for an item, in order; the first one with a matching line
 * wins. Empty when poe.ninja has nothing for this kind of item.
 */
export function ninjaSourcesFor(item: ParsedItem): NinjaSource[] {
  const cls = item.itemClass.toLowerCase();
  const name = item.name || item.baseType;
  const g = item.game;

  if (item.rarity === "Divination Card") return [ex("DivinationCard")];

  if (item.rarity === "Unique") {
    const cat = uniqueCategory(item);
    if (g === "poe2") {
      const t = POE2_UNIQUE_TYPES[cat];
      return t ? [st(t)] : [];
    }
    return [st(cat)];
  }

  if (item.rarity === "Gem") {
    if (g === "poe2") {
      return /lineage/i.test(cls) || /lineage/i.test(item.baseType)
        ? [ex("LineageSupportGems")]
        : [ex("UncutGems")];
    }
    return /^imbued /i.test(item.baseType) ? [st("ImbuedGem")] : [st("SkillGem")];
  }

  if (g === "poe1") {
    if (cls.includes("incubator")) return [st("Incubator")];
    if (/wombgift/i.test(name)) return [st("Wombgift")];
    if (/^vial of/i.test(name)) return [st("Vial")];
    if (cls.includes("memor")) return [st("Memory")];
    if (cls === "maps" || cls === "map") {
      if (/blight-ravaged/i.test(item.baseType)) return [st("BlightRavagedMap")];
      if (/^blighted/i.test(item.baseType)) return [st("BlightedMap")];
      if (/valdo/i.test(item.baseType)) return [st("ValdoMap")];
      return [st("Map")];
    }
    if (/invitation/i.test(name)) return [st("Invitation"), ex("Fragment")];
  } else if (cls.includes("tablet")) {
    return [st("PrecursorTablets")];
  }

  if (
    item.rarity === "Currency" ||
    cls.includes("currency") ||
    cls.includes("fragment") ||
    cls.includes("misc map") ||
    cls.includes("omen") ||
    cls.includes("splinter") ||
    cls.includes("socketable") ||
    cls.includes("rune") ||
    cls.includes("soul core") ||
    cls.includes("tattoo") ||
    cls.includes("corpse") ||
    cls.includes("embers")
  )
    return exchangeSweep(g, name);

  // Class missing or unfamiliar, but the name says what it is.
  if (item.rarity !== "Rare" && item.rarity !== "Magic") {
    const hints = hinted(name, g === "poe2" ? POE2_NAME_HINTS : POE1_NAME_HINTS);
    if (hints.length > 0) return [...new Set(["Currency", ...hints])].map(ex);
  }

  // Normal/magic/rare gear: the base itself is priced (PoE1 only) — a floor
  // for crafting bases, the mods decide the rest.
  if (g === "poe1" && item.itemLevel && item.itemLevel >= 82) return [st("BaseType")];
  return [];
}

/** poe.ninja overview URL for a source. */
export function buildNinjaSourceUrl(game: Game, league: string, source: NinjaSource): string {
  const base = NINJA_BASE_URLS[game];
  const query = `league=${encodeURIComponent(league)}&type=${encodeURIComponent(source.type)}`;
  return source.kind === "exchange"
    ? `${base}/exchange/current/overview?${query}`
    : `${base}/stash/current/item/overview?${query}`;
}

export type MatchQuality = "exact" | "fuzzy" | "low";

export interface NinjaMatch {
  /** Lines the item could be — one when the match is unambiguous. */
  lines: NinjaLine[];
  quality: MatchQuality;
  /** Short note on what was matched, for the card ("21/20 corrupted", "ilvl 85 Shaper"). */
  note?: string;
}

const lower = (s: string | undefined | null) => (s ?? "").toLowerCase();

function influenceKey(list: readonly string[]): string {
  return [...list]
    .map((s) => s.toLowerCase())
    .sort()
    .join("/");
}

function matchGem(item: ParsedItem, lines: NinjaLine[]): NinjaMatch | null {
  const level = item.gemLevel ?? 1;
  const quality = item.quality ?? 0;
  const pool = lines.filter((l) => Boolean(l.corrupted) === item.corrupted);
  if (pool.length === 0) return null;
  // Exact level first; otherwise the nearest level below (prices only go up
  // with level, so rounding down never overprices the copy).
  const exactLevel = pool.filter((l) => (l.gemLevel ?? 1) === level);
  const below = pool
    .filter((l) => (l.gemLevel ?? 1) < level)
    .sort((a, b) => (b.gemLevel ?? 1) - (a.gemLevel ?? 1));
  const atLevel =
    exactLevel.length > 0
      ? exactLevel
      : below.filter((l) => (l.gemLevel ?? 1) === (below[0]?.gemLevel ?? 1));
  if (atLevel.length === 0) return null;
  // Quality: the highest listed bucket that does not exceed the copy's.
  const byQ = [...atLevel].sort((a, b) => (b.gemQuality ?? 0) - (a.gemQuality ?? 0));
  const line = byQ.find((l) => (l.gemQuality ?? 0) <= quality) ?? byQ[byQ.length - 1];
  const exact = exactLevel.length > 0 && (line.gemQuality ?? 0) === quality;
  const note = `${line.gemLevel ?? 1}/${line.gemQuality ?? 0}${line.corrupted ? " corrupted" : ""}`;
  return { lines: [line], quality: exact ? "exact" : "fuzzy", note };
}

function matchUnique(item: ParsedItem, lines: NinjaLine[]): NinjaMatch | null {
  let pool = lines;
  if (item.game === "poe1") {
    const links = item.links && item.links >= 5 ? item.links : 0;
    const linked = pool.filter((l) => (l.links ?? 0) === links);
    if (linked.length > 0) pool = linked;
    else if (links > 0) return null; // 5/6L copy, no linked line → don't price as unlinked
  } else if (item.baseType) {
    const sameBase = pool.filter((l) => lower(l.baseType) === lower(item.baseType));
    if (sameBase.length > 0) pool = sameBase;
  }
  // Relics/maps/jewels sometimes split by corruption.
  const sameCorruption = pool.filter(
    (l) => l.corrupted === undefined || Boolean(l.corrupted) === item.corrupted
  );
  if (sameCorruption.length > 0) pool = sameCorruption;
  if (pool.length === 1) {
    const l = pool[0];
    return {
      lines: pool,
      quality: "exact",
      note: l.variant || (l.links ? `${l.links}L` : undefined),
    };
  }
  // Several roll variants we cannot tell apart from the copy text: report the range.
  return { lines: pool, quality: "fuzzy", note: `${pool.length} variants` };
}

function matchBase(item: ParsedItem, lines: NinjaLine[]): NinjaMatch | null {
  const ilvl = item.itemLevel ?? 0;
  const wantInf = influenceKey(item.influences as Influence[]);
  const pool = lines.filter(
    (l) =>
      lower(l.name) === lower(item.baseType) &&
      influenceKey(l.variant ? l.variant.split("/") : []) === wantInf &&
      (l.levelRequired ?? 0) <= ilvl
  );
  if (pool.length === 0) return null;
  const line = pool.sort((a, b) => (b.levelRequired ?? 0) - (a.levelRequired ?? 0))[0];
  const inf = line.variant ? ` ${line.variant}` : "";
  return {
    lines: [line],
    quality: "low",
    note: `base only · ilvl ${line.levelRequired ?? "?"}${inf}`,
  };
}

function matchMap(item: ParsedItem, lines: NinjaLine[]): NinjaMatch | null {
  const pool = lines.filter((l) => lower(l.name) === lower(item.baseType));
  if (pool.length === 0) return null;
  const tiered = item.mapTier ? pool.filter((l) => l.mapTier === item.mapTier) : [];
  return tiered.length > 0
    ? { lines: [tiered[0]], quality: "exact", note: `T${item.mapTier}` }
    : { lines: [pool[0]], quality: "fuzzy" };
}

/** Find the item's line(s) in one overview. */
export function matchNinjaLines(
  item: ParsedItem,
  source: NinjaSource,
  lines: NinjaLine[]
): NinjaMatch | null {
  if (source.type === "BaseType") return matchBase(item, lines);
  if (/Map$/.test(source.type) && source.type !== "UniqueMap") return matchMap(item, lines);

  const wanted = lower(item.rarity === "Unique" ? item.name : item.name || item.baseType);
  const named = lines.filter((l) => lower(l.name) === wanted);
  // Gems copy their name as the base; some stackables only carry a base.
  const candidates =
    named.length > 0 ? named : lines.filter((l) => lower(l.name) === lower(item.baseType));
  if (candidates.length === 0) return null;

  if (source.type === "SkillGem" || source.type === "ImbuedGem") return matchGem(item, candidates);
  if (item.rarity === "Unique") return matchUnique(item, candidates);
  return { lines: [candidates[0]], quality: "exact" };
}

export interface NinjaPrice {
  chaosValue: number;
  divineValue: number;
  listingCount: number;
  priceRange: [number, number] | null;
  confidence: MatchQuality;
  note?: string;
}

const RANK: Record<MatchQuality, number> = { exact: 0, fuzzy: 1, low: 2 };

/**
 * Collapse a match into one price. Several candidate lines give their median
 * and the min–max range; thin listings lower the confidence (stash overviews
 * only — exchange lines carry no listing count).
 */
export function summarizeMatch(match: NinjaMatch, source: NinjaSource): NinjaPrice {
  const sorted = [...match.lines].sort((a, b) => a.chaosValue - b.chaosValue);
  const mid = sorted[Math.floor((sorted.length - 1) / 2)];
  const listingCount = sorted.reduce((n, l) => n + (l.listingCount || 0), 0);
  let confidence = match.quality;
  if (source.kind === "stash") {
    const thin: MatchQuality = listingCount < 5 ? "low" : listingCount < 15 ? "fuzzy" : "exact";
    if (RANK[thin] > RANK[confidence]) confidence = thin;
  }
  return {
    chaosValue: mid.chaosValue,
    divineValue: mid.divineValue,
    listingCount,
    priceRange:
      sorted.length > 1 && sorted[sorted.length - 1].chaosValue > sorted[0].chaosValue
        ? [sorted[0].chaosValue, sorted[sorted.length - 1].chaosValue]
        : null,
    confidence,
    note: match.note,
  };
}

/* ── Trade-site link ──────────────────────────────────────────────────────
 * GGG supports only its documented API resources, so the app never calls the
 * trade search API itself. It builds a link to the official trade site with
 * the query prefilled (`?q=<json>`); the user's browser runs the search.
 */

const TRADE_ROOT: Record<Game, string> = {
  poe1: "https://www.pathofexile.com/trade/search",
  poe2: "https://www.pathofexile.com/trade2/search/poe2",
};

/** Build the trade-site query for an item, or null when a link adds nothing. */
export function buildTradeQuery(item: ParsedItem): Record<string, unknown> | null {
  const query: Record<string, unknown> = { status: { option: "online" } };
  const filters: Record<string, unknown> = {};
  const misc: Record<string, unknown> = {};

  if (item.rarity === "Unique") {
    if (!item.name) return null;
    query.name = item.name;
    query.type = item.baseType;
    if (item.game === "poe1" && item.links && item.links >= 5)
      filters.socket_filters = { filters: { links: { min: item.links } } };
  } else if (item.rarity === "Gem") {
    query.type = item.baseType;
    if (item.gemLevel) misc.gem_level = { min: item.gemLevel };
    if (item.quality) misc.quality = { min: item.quality };
  } else if (item.rarity === "Rare" || item.rarity === "Magic" || item.rarity === "Normal") {
    if (!item.baseType) return null;
    query.type = item.baseType;
    if (item.itemLevel) misc.ilvl = { min: Math.min(item.itemLevel, 86) };
    // Stat ids in the local table are PoE1's; PoE2 links search the base only.
    if (item.game === "poe1" && item.rarity !== "Normal") {
      const stats = item.explicits
        .map((m) => matchMod(m.text))
        .filter((m): m is { statId: string; min: number } => m !== null)
        .slice(0, 6)
        .map((m) => ({ id: m.statId, value: { min: m.min } }));
      if (stats.length > 0) query.stats = [{ type: "and", filters: stats }];
    }
    if (item.game === "poe1" && item.influences.length > 0) {
      for (const inf of item.influences) misc[`${inf.toLowerCase()}_item`] = { option: "true" };
    }
  } else {
    // Stackables, cards, fragments: search by name.
    query.type = item.name || item.baseType;
  }

  if (item.rarity !== "Unique" || item.corrupted)
    misc.corrupted = { option: item.corrupted ? "true" : "false" };
  if (Object.keys(misc).length > 0) filters.misc_filters = { filters: misc };
  if (Object.keys(filters).length > 0) query.filters = filters;
  return { query, sort: { price: "asc" } };
}

/** Official trade-site URL with the item's query prefilled. */
export function buildTradeUrl(item: ParsedItem, league: string): string | null {
  const q = buildTradeQuery(item);
  if (!q) return null;
  return `${TRADE_ROOT[item.game]}/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(q))}`;
}
