import type { Game } from "./item.js";

export interface BuildProfile {
  /** e.g. ["physical", "elemental", "spell", "chaos", "dot"] */
  damageTypes: string[];
  /** e.g. ["armour", "evasion", "energy-shield", "block", "dodge"] */
  defenseTypes: string[];
  /** e.g. ["leech", "regen", "life-flask", "es-recharge"] */
  recoveryTypes: string[];
}

export interface OverlayPrefs {
  fadeMs: number;
  hotkey: string;
  position: { x: number; y: number };
  opacity: number;
  fontSize: "small" | "medium" | "large";
}

/** Compact in-game HUD: a small click-through window over the game. */
export interface HudPrefs {
  /** Show the HUD (its hotkey still toggles it for the session). */
  enabled: boolean;
  /** Global show/hide hotkey for the HUD (default F6). */
  hotkey: string;
  /** Click-through when locked; unlock to drag it somewhere else. */
  locked: boolean;
  /** Last physical screen position; null = default corner. */
  position: { x: number; y: number } | null;
  /** 0..1 background opacity of the strip (text stays solid). */
  opacity: number;
}

export interface AiConfig {
  /** Offer the on-demand "Ask Claude" button on rare/unique price checks. */
  enabled: boolean;
  /** Answer in the PoE1 Witch's voice (off = plain, terse answers). */
  witchPersona: boolean;
}

/** Per-game league override; null = auto-resolve from season data. */
export type LeagueOverrides = Record<Game, string | null>;

export interface AppSettings {
  game: Game;
  leagues: LeagueOverrides;
  clientLogPath: string | null;
  autoDetectLog: boolean;
  overlay: OverlayPrefs;
  build: BuildProfile;
  ai: AiConfig;
  hud: HudPrefs;
}

export const DEFAULT_SETTINGS: AppSettings = {
  game: "poe2",
  leagues: { poe1: null, poe2: null },
  clientLogPath: null,
  autoDetectLog: true,
  overlay: {
    fadeMs: 10000,
    hotkey: "F5",
    position: { x: 20, y: 20 },
    opacity: 0.92,
    fontSize: "medium",
  },
  build: {
    damageTypes: [],
    defenseTypes: [],
    recoveryTypes: [],
  },
  ai: {
    enabled: false,
    witchPersona: false,
  },
  hud: {
    enabled: false,
    hotkey: "F6",
    locked: true,
    position: null,
    opacity: 0.55,
  },
};
