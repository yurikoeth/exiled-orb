import { useEffect } from "react";
import { getLiveLeague, pickLiveLeague, setLiveLeague } from "@exiled-orb/shared";
import type { Game } from "@exiled-orb/shared";
import { clearNinjaCache, fetchNinjaCached } from "../utils/ninja-cache";

/** Re-check the league list this often (launch day: picks up the new league). */
const REFRESH_MS = 30 * 60_000;

const LEAGUES_URL: Record<Game, string> = {
  poe1: "https://poe.ninja/poe1/api/economy/leagues",
  poe2: "https://poe.ninja/poe2/api/economy/leagues",
};

/**
 * Ask poe.ninja which challenge league is current, per game, and record it
 * with setLiveLeague so every resolveLeague() call (price check, market,
 * map sessions) follows it. Returns true when any game's league changed.
 */
export async function refreshLiveLeagues(): Promise<boolean> {
  let changed = false;
  for (const game of ["poe1", "poe2"] as const) {
    try {
      const body = await fetchNinjaCached(LEAGUES_URL[game]);
      const picked = pickLiveLeague(JSON.parse(body));
      if (picked && picked !== getLiveLeague(game)) {
        setLiveLeague(game, picked);
        changed = true;
      }
    } catch (err) {
      // Offline or poe.ninja down: keep the manual seasons.ts config.
      console.warn(`[ExiledOrb] League detection failed for ${game}:`, err);
    }
  }
  // Cached price data belongs to the old league.
  if (changed) clearNinjaCache();
  return changed;
}

/** Detect the live leagues at startup and every 30 minutes. */
export function useLiveLeagues(): void {
  useEffect(() => {
    void refreshLiveLeagues();
    const timer = setInterval(() => void refreshLiveLeagues(), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
}
