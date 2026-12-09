import type { ParsedItem, PriceResult, Game, NinjaLine, NinjaSource } from "@exiled-orb/shared";
import {
  buildNinjaSourceUrl,
  buildTradeUrl,
  matchNinjaLines,
  ninjaSourcesFor,
  parseNinjaResponse,
  resolveLeague,
  summarizeMatch,
} from "@exiled-orb/shared";
import type { PriceUnits } from "@exiled-orb/shared";
import { useSettingsStore } from "../stores/settings-store";
import { fetchNinjaCached } from "../utils/ninja-cache";

/** Fetch one poe.ninja overview via the Rust proxy (CORS) — cached 5 min per URL. */
async function ninjaFetch(game: Game, league: string, source: NinjaSource): Promise<NinjaLine[]> {
  const url = buildNinjaSourceUrl(game, league, source);
  try {
    const raw = await fetchNinjaCached(url);
    if (raw.trimStart().startsWith("<!")) {
      console.warn(
        `[ExiledOrb] poe.ninja returned HTML for ${source.type} (league or type unknown)`
      );
      return [];
    }
    return parseNinjaResponse(JSON.parse(raw));
  } catch (err) {
    console.error(`[ExiledOrb] poe.ninja ${source.type} fetch failed:`, err);
    return [];
  }
}

/** Chaos value of a currency on the game's Currency exchange overview. */
async function currencyChaos(game: Game, league: string, name: string): Promise<number | null> {
  const lines = await ninjaFetch(game, league, { kind: "exchange", type: "Currency" });
  const line = lines.find((l) => l.name.toLowerCase() === name.toLowerCase());
  return line && line.chaosValue > 0 ? line.chaosValue : null;
}

/** Cached exchange rates so the price card can print in trading units. */
let lastDivineRate = 200;
/** Chaos per exalted orb — PoE2 only, unknown until the exchange is fetched. */
let lastExaltedRate: number | undefined;

/** Get divine orb rate (chaos per divine); PoE2 also learns the exalted rate. */
async function getDivineRate(game: Game, league: string): Promise<number> {
  const rate = await currencyChaos(game, league, "Divine Orb");
  if (rate) lastDivineRate = rate;
  if (game === "poe2") {
    const ex = await currencyChaos(game, league, "Exalted Orb");
    if (ex) lastExaltedRate = ex;
  }
  return lastDivineRate;
}

/** Get the last fetched divine rate (for display) */
export function getDivineRateCached(): number {
  return lastDivineRate;
}

/** Units for printing a chaos value the way `game`'s economy trades. */
export function getPriceUnits(game: Game): PriceUnits {
  return {
    game,
    chaosPerDivine: lastDivineRate,
    chaosPerExalted: game === "poe2" ? lastExaltedRate : undefined,
  };
}

/**
 * Check the price of a parsed item against poe.ninja.
 *
 * Tries each overview `ninjaSourcesFor` lists until one has the item, matches
 * the exact variant (links, gem level/quality/corruption, ilvl/influence…),
 * and grades confidence by how exact the match was and how many listings
 * back it. Every result carries a link to the official trade site with the
 * item prefilled, for checking live listings.
 */
export async function checkPrice(item: ParsedItem, league?: string): Promise<PriceResult> {
  if (!league) {
    // Per-game override from settings, else the current season's league.
    league = resolveLeague(item.game, useSettingsStore.getState().settings.leagues);
  }
  const sources = ninjaSourcesFor(item);
  const tradeUrl = buildTradeUrl(item, league);

  // Rates first, so the card header and mod-tier estimates print in the right
  // units even when the item itself has no poe.ninja line.
  try {
    await getDivineRate(item.game, league);
  } catch (err) {
    console.warn("[ExiledOrb] rate lookup failed:", err);
  }

  const empty: PriceResult = {
    item,
    source: "unavailable",
    chaosValue: null,
    divineValue: null,
    confidence: "none",
    listingCount: null,
    priceRange: null,
    tradeUrl,
    timestamp: Date.now(),
  };

  for (const source of sources) {
    const lines = await ninjaFetch(item.game, league, source);
    if (lines.length === 0) continue;
    const match = matchNinjaLines(item, source, lines);
    if (!match) continue;
    const price = summarizeMatch(match, source);
    console.log(
      `[ExiledOrb] Price: "${item.name || item.baseType}" → ${source.kind}/${source.type} ` +
        `${price.chaosValue.toFixed(1)}c (${price.confidence}${price.note ? `, ${price.note}` : ""})`
    );

    // A rare's value is its mods — the base price is only a floor beside the
    // tier estimate, not the item's price.
    if (source.type === "BaseType" && item.rarity === "Rare") {
      return { ...empty, baseFloor: price.chaosValue, matchNote: price.note };
    }

    const divineRate = lastDivineRate;
    return {
      item,
      source: "poe.ninja",
      chaosValue: price.chaosValue,
      divineValue: divineRate > 0 ? price.chaosValue / divineRate : price.divineValue,
      confidence: price.confidence,
      listingCount: source.kind === "stash" ? price.listingCount : null,
      priceRange: price.priceRange,
      tradeUrl,
      matchNote: price.note,
      timestamp: Date.now(),
    };
  }

  return empty;
}
