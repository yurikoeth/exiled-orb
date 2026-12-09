import { invoke } from "@tauri-apps/api/core";
import { useEffect } from "react";
import { emitTo } from "@tauri-apps/api/event";
import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { PhysicalPosition } from "@tauri-apps/api/dpi";
import { useOverlayStore } from "../stores/overlay-store";
import { useSettingsStore } from "../stores/settings-store";
import { useCampaignStore } from "../stores/campaign-store";
import { useSpeedrunStore } from "../stores/speedrun-store";
import { buildHudSnapshot } from "../utils/hud";

/** How often the main window pushes a fresh snapshot to the HUD. */
const PUSH_MS = 1000;

async function hudWindow(): Promise<WebviewWindow | null> {
  try {
    return await WebviewWindow.getByLabel("hud");
  } catch {
    return null;
  }
}

/** Snapshot the stores and send them to the HUD window. */
function pushSnapshot(): void {
  const o = useOverlayStore.getState();
  const settings = useSettingsStore.getState().settings;
  const game = o.detectedGame ?? settings.game;
  const camp = useCampaignStore.getState().byGame[game];
  const sr = useSpeedrunStore.getState();
  const snap = buildHudSnapshot({
    game,
    zone: o.currentZone,
    areaId: o.areaId,
    character: o.characterName,
    level: o.characterLevel,
    campaignCurrent: camp.current,
    campaignClosed: camp.closed,
    mapRun: sr.currentRun,
    mapPbs: sr.personalBests,
    unlocked: !settings.hud.locked,
    opacity: settings.hud.opacity,
    now: Date.now(),
  });
  void emitTo("hud", "hud-state", snap).catch(() => {});
}

/**
 * Save where the user dragged the HUD (call before locking it again). Uses
 * physical pixels so it lands in the same spot on the same monitor.
 */
export async function saveHudPosition(): Promise<void> {
  const hud = await hudWindow();
  if (!hud) return;
  try {
    const pos = await hud.outerPosition();
    await useSettingsStore.getState().setHud({ position: { x: pos.x, y: pos.y } });
  } catch (err) {
    console.error("[ExiledOrb] Couldn't read HUD position:", err);
  }
}

/**
 * Main-window side of the HUD: applies settings to the HUD window (shown,
 * click-through, position) and streams it snapshots once a second.
 */
export function useHudBridge(): void {
  const enabled = useSettingsStore((s) => s.settings.hud.enabled);
  const locked = useSettingsStore((s) => s.settings.hud.locked);
  const position = useSettingsStore((s) => s.settings.hud.position);

  // Visibility + click-through + saved position.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const hud = await hudWindow();
      if (!hud || cancelled) return;
      try {
        if (position) await hud.setPosition(new PhysicalPosition(position.x, position.y));
        // Locked = mouse goes straight through to the game.
        await hud.setIgnoreCursorEvents(locked);
        if (enabled) {
          await hud.show();
          // Re-pin above a borderless (topmost) game window.
          await invoke("raise_hud_window").catch(() => {});
        } else await hud.hide();
      } catch (err) {
        console.error("[ExiledOrb] HUD window update failed:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, locked, position]);

  // Stream snapshots while enabled (the hotkey can still hide the window;
  // a hidden webview just ignores them).
  useEffect(() => {
    if (!enabled) return;
    pushSnapshot();
    const t = setInterval(pushSnapshot, PUSH_MS);
    // Push immediately on the changes that matter most, not a second later.
    const unsubs = [
      useOverlayStore.subscribe((s, p) => {
        if (s.currentZone !== p.currentZone || s.areaId !== p.areaId) pushSnapshot();
      }),
      useSpeedrunStore.subscribe((s, p) => {
        if (s.currentRun !== p.currentRun) pushSnapshot();
      }),
      useSettingsStore.subscribe((s, p) => {
        if (s.settings.hud !== p.settings.hud) pushSnapshot();
      }),
    ];
    return () => {
      clearInterval(t);
      unsubs.forEach((u) => u());
    };
  }, [enabled]);
}
