import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import {
  formatGroup,
  importPob,
  newGemsInSet,
  pobbinRawUrl,
  skillSetForLevel,
} from "@exiled-orb/shared";
import type { Game, PobPlan } from "@exiled-orb/shared";
import { getStore, persistToStore } from "../utils/store";

const STORE_KEY = "pob_plans";
/** Notes can be essays; the AI only needs the gist. */
const NOTES_LIMIT = 1500;

interface SavedPlans {
  poe1: PobPlan | null;
  poe2: PobPlan | null;
}

interface PobStoreState {
  /** One imported plan per game (the build you're racing with). */
  plans: SavedPlans;
  loaded: boolean;
  importing: boolean;
  error: string | null;
  load: () => Promise<void>;
  /** Import a PoB code or pobb.in link; the plan is filed under its own game. */
  importFrom: (codeOrLink: string) => Promise<PobPlan | null>;
  clear: (game: Game) => Promise<void>;
}

/** The plan reduced to what matters at `level` — fed to Ask AI. */
export function summarizePlanForLevel(plan: PobPlan, level: number | null): string {
  const lines: string[] = [];
  const who = [plan.className, plan.ascendancy].filter(Boolean).join(" / ");
  if (who) lines.push(`Class: ${who}${plan.level ? ` (planned level ${plan.level})` : ""}`);
  const set = skillSetForLevel(plan, level);
  if (set) {
    lines.push(`Gem setup to use now: "${set.title}"`);
    for (const g of set.groups) {
      if (!g.enabled) continue;
      const where = [g.label, g.slot].filter(Boolean).join(", ");
      lines.push(`- ${formatGroup(g)}${where ? ` [${where}]` : ""}`);
    }
    const fresh = newGemsInSet(plan, set);
    if (fresh.length) lines.push(`New in this stage (need to get): ${fresh.join(", ")}`);
  }
  const others = plan.skillSets.filter((s) => s !== set).map((s) => s.title);
  if (others.length) lines.push(`Other stages in the plan: ${others.join(" | ")}`);
  if (plan.treeSpecs.length) lines.push(`Tree stages: ${plan.treeSpecs.join(" | ")}`);
  if (plan.notes) {
    const notes =
      plan.notes.length > NOTES_LIMIT ? `${plan.notes.slice(0, NOTES_LIMIT)}…` : plan.notes;
    lines.push(`Guide notes:\n${notes}`);
  }
  return lines.join("\n");
}

export const usePobStore = create<PobStoreState>((set, get) => ({
  plans: { poe1: null, poe2: null },
  loaded: false,
  importing: false,
  error: null,

  load: async () => {
    try {
      const st = await getStore();
      const saved = await st.get<SavedPlans>(STORE_KEY);
      if (saved) set({ plans: { poe1: saved.poe1 ?? null, poe2: saved.poe2 ?? null } });
    } catch (err) {
      console.error("[ExiledOrb] Failed to load PoB plans:", err);
    }
    set({ loaded: true });
  },

  importFrom: async (input) => {
    const text = input.trim();
    if (!text) return null;
    set({ importing: true, error: null });
    try {
      let code = text;
      const raw = pobbinRawUrl(text);
      if (raw) {
        const id = raw.split("/").slice(-2)[0];
        code = await invoke<string>("fetch_pobbin", { id });
      }
      const plan = await importPob(code);
      const plans = { ...get().plans, [plan.game]: plan };
      set({ plans, importing: false });
      await persistToStore(STORE_KEY, plans);
      return plan;
    } catch (err) {
      set({ importing: false, error: err instanceof Error ? err.message : String(err) });
      return null;
    }
  },

  clear: async (game) => {
    const plans = { ...get().plans, [game]: null };
    set({ plans });
    await persistToStore(STORE_KEY, plans);
  },
}));
