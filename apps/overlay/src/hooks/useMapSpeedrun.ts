import { useEffect, useRef } from "react";
import { useOverlayStore } from "../stores/overlay-store";
import { useSettingsStore } from "../stores/settings-store";
import { useSpeedrunStore } from "../stores/speedrun-store";
import {
  isMapZone,
  endsMapRun,
  isBossArena,
  findMap,
  tierFromAreaLevel,
  parseAreaId,
  isSameMapInstance,
} from "@exiled-orb/shared";

/**
 * Hook that monitors zone changes and death events to automatically
 * track map runs (start → boss → complete cycle).
 *
 * When the player returns to hideout, the timer stops and a pending run
 * is shown with Clear/Brick buttons. Nothing is saved until the user decides.
 */
export function useMapSpeedrun() {
  const currentZone = useOverlayStore((s) => s.currentZone);
  const sessionDeaths = useOverlayStore((s) => s.sessionDeaths);
  const areaLevel = useOverlayStore((s) => s.areaLevel);
  const characterName = useOverlayStore((s) => s.characterName);
  const detectedGame = useOverlayStore((s) => s.detectedGame);
  const settingsGame = useSettingsStore((s) => s.settings.game);
  const lastDeathCountRef = useRef<number | null>(null);

  useEffect(() => {
    if (!currentZone) return;

    const store = useSpeedrunStore.getState();
    if (!store.tracking) return;

    const now = Date.now();
    // Every lookup below is game-scoped: several PoE2 waystone names contain
    // a PoE1 map name, so an unscoped search can resolve to the wrong game's
    // map (and tier).
    const game = detectedGame ?? settingsGame;

    if (store.currentRun && isBossArena(currentZone, game)) {
      // Entered a boss arena during the run. Checked before isMapZone: a
      // boss arena isn't necessarily a map zone itself (PoE1 pinnacle
      // arenas), and nesting this under isMapZone missed those entirely.
      // Only the first entry counts — this effect re-runs on any dependency
      // change while the zone is unchanged, which would otherwise keep
      // pushing bossEnteredAt forward and shrink the recorded boss phase.
      if (!store.currentRun.bossEnteredAt) store.enterBossArena(now);
    } else if (
      isMapZone(currentZone, game) ||
      // The area id ("Map…") catches waystones the name list doesn't know
      // yet (PoE2 1.0 adds maps; name lookups are exact-match only). Read
      // from the store, not a dependency: Client.txt logs the area line just
      // BEFORE the zone line, so at a zone change the id is already current,
      // while reacting to the id itself would fire with the previous zone.
      (!endsMapRun(currentZone) && parseAreaId(useOverlayStore.getState().areaId).isMap)
    ) {
      if (!store.currentRun) {
        const mapInfo = findMap(currentZone, game);
        const mapName = mapInfo?.name ?? currentZone;
        const seed = useOverlayStore.getState().areaSeed;

        // Back into the map we left (died and respawned in hideout, or a
        // stash trip): keep the same run and its clock instead of saving the
        // first part as a clear and starting over.
        if (store.pendingRun && isSameMapInstance(store.pendingRun, mapName, seed, now)) {
          store.resumeMapRun();
          return;
        }

        // New map run. The tier comes from the area level — PoE1 rotates map
        // tiers every league and a PoE2 waystone's tier isn't tied to the map
        // name, so the database never carries one (MapInfo.tier is always
        // null and only a fallback here). Area level is NOT the tier (a T16
        // PoE1 map is level 83), so it must go through tierFromAreaLevel.
        // Pinnacle arenas and invitations aren't tiered maps: their area level
        // (83-85) would otherwise read as "T16", so leave the tier blank.
        const isBossZone = mapInfo?.tags.includes("boss") ?? false;
        const tier = isBossZone
          ? null
          : ((areaLevel != null ? tierFromAreaLevel(areaLevel, game) : null) ??
            mapInfo?.tier ??
            null);
        store.startMapRun(mapName, tier, now, characterName, seed);
      }
    } else if (endsMapRun(currentZone, useOverlayStore.getState().areaId)) {
      // Back in a hideout or the endgame hub (PoE2 1.0's Ziggurat Refuge) —
      // stop timer, await user decision (Clear/Brick)
      if (store.currentRun) {
        store.finishMapRun(now);
      }
    }
    // Town/campaign zones don't end the run — player may portal back
  }, [currentZone, areaLevel, detectedGame, settingsGame, characterName]);

  // Track deaths during map runs — use ref to avoid re-counting on re-renders
  useEffect(() => {
    if (lastDeathCountRef.current === null) {
      // Initial mount — set baseline without adding deaths
      lastDeathCountRef.current = sessionDeaths;
      return;
    }

    const delta = sessionDeaths - lastDeathCountRef.current;
    lastDeathCountRef.current = sessionDeaths;

    if (delta > 0) {
      const store = useSpeedrunStore.getState();
      if (store.currentRun) {
        for (let i = 0; i < delta; i++) {
          store.addMapDeath();
        }
      }
    }
  }, [sessionDeaths]);
}
