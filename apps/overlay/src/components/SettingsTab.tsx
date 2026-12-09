import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Game } from "@exiled-orb/shared";
import { getCurrentLeague } from "@exiled-orb/shared";
import { useSettingsStore } from "../stores/settings-store";
import { syncInitialGameState } from "../hooks/useClientLog";
import { saveHudPosition } from "../hooks/useHudBridge";
import ApiKeyInline from "./characters/ApiKeyInline";
import { Btn, COLORS, Panel, SectionTitle } from "./ui";
import poe1Logo from "../assets/poe1-logo.png";
import poe2Logo from "../assets/poe2-logo.png";

const GAMES: Game[] = ["poe1", "poe2"];
const GAME_LABELS: Record<Game, string> = { poe1: "Path of Exile 1", poe2: "Path of Exile 2" };

const inputStyle = {
  background: "rgba(255,255,255,0.04)",
  border: "1px solid var(--border-color)",
  color: "var(--text-primary)",
} as const;

/** Per-game league override row: Auto (season league) or a custom league name. */
function LeagueRow({ game }: { game: Game }) {
  const override = useSettingsStore((s) => s.settings.leagues[game]);
  const setLeagueOverride = useSettingsStore((s) => s.setLeagueOverride);
  const [draft, setDraft] = useState(override ?? "");

  // Keep the draft in sync when the override changes elsewhere (e.g. Auto).
  useEffect(() => setDraft(override ?? ""), [override]);

  const commit = () => {
    const value = draft.trim();
    setLeagueOverride(game, value || null);
  };

  return (
    <div className="flex items-center gap-1.5">
      <span className="text-xs w-10 shrink-0" style={{ color: "var(--text-secondary)" }}>
        {game === "poe1" ? "PoE 1" : "PoE 2"}
      </span>
      <Btn
        variant="gold"
        active={override == null}
        onClick={() => setLeagueOverride(game, null)}
        title="Use the current season's league automatically"
      >
        Auto — {getCurrentLeague(game)}
      </Btn>
      <input
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
        placeholder="Custom (e.g. Standard)"
        className="flex-1 min-w-0 px-2 py-1 rounded text-xs"
        style={inputStyle}
      />
    </div>
  );
}

/** Client.txt source: auto-detect (most recently active game) or a custom path. */
function LogSection() {
  const autoDetectLog = useSettingsStore((s) => s.settings.autoDetectLog);
  const clientLogPath = useSettingsStore((s) => s.settings.clientLogPath);
  const updateSettings = useSettingsStore((s) => s.updateSettings);

  const [watching, setWatching] = useState<string | null>(null);
  const [draft, setDraft] = useState(clientLogPath ?? "");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    syncInitialGameState().then((s) => setWatching(s?.log_path ?? null));
  }, []);

  const applyCustom = async () => {
    const path = draft.trim();
    if (!path) return;
    setError(null);
    try {
      await invoke("set_log_path", { path });
      await updateSettings({ clientLogPath: path, autoDetectLog: false });
      const s = await syncInitialGameState();
      setWatching(s?.log_path ?? path);
    } catch (err) {
      setError(String(err));
    }
  };

  const useAutoDetect = async () => {
    setError(null);
    await updateSettings({ autoDetectLog: true, clientLogPath: null });
    try {
      const path = await invoke<string | null>("autodetect_log_path");
      if (path == null) {
        setError("No Client.txt found in the default install locations.");
        return;
      }
      const s = await syncInitialGameState();
      setWatching(s?.log_path ?? path);
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <Btn variant="gold" active={autoDetectLog} onClick={useAutoDetect}>
          Auto-detect
        </Btn>
        <Btn
          variant="gold"
          active={!autoDetectLog}
          onClick={() => updateSettings({ autoDetectLog: false })}
        >
          Custom path
        </Btn>
      </div>

      {watching && (
        <div className="text-xs break-all" style={{ color: "var(--text-secondary)" }}>
          Watching: <span style={{ color: "var(--text-primary)" }}>{watching}</span>
        </div>
      )}

      {!autoDetectLog && (
        <div className="flex gap-1.5">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && applyCustom()}
            placeholder="C:\...\Path of Exile 2\logs\Client.txt"
            className="flex-1 min-w-0 px-2 py-1 rounded text-xs"
            style={inputStyle}
          />
          <Btn variant="outline" size="sm" onClick={applyCustom}>
            Apply
          </Btn>
        </div>
      )}

      {error && (
        <div className="text-xs" style={{ color: COLORS.redSoft }}>
          {error}
        </div>
      )}
    </div>
  );
}

/** Global overlay show/hide hotkey (registered in Rust, works in-game). */
function HotkeySection() {
  const overlay = useSettingsStore((s) => s.settings.overlay);
  const hudHotkey = useSettingsStore((s) => s.settings.hud.hotkey);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const [draft, setDraft] = useState(overlay.hotkey);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const apply = async () => {
    const hotkey = draft.trim();
    if (!hotkey) return;
    setStatus(null);
    try {
      await invoke("set_overlay_hotkey", { hotkey, hudHotkey });
      await updateSettings({ overlay: { ...overlay, hotkey } });
      setStatus({ ok: true, text: `Global toggle bound to ${hotkey}.` });
    } catch (err) {
      setStatus({ ok: false, text: String(err) });
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && apply()}
          placeholder="F5"
          className="flex-1 min-w-0 px-2 py-1 rounded text-xs"
          style={inputStyle}
        />
        <Btn variant="outline" size="sm" onClick={apply} disabled={!draft.trim()}>
          Apply
        </Btn>
      </div>
      <div className="text-xs" style={{ color: "var(--text-secondary)", fontSize: "0.65rem" }}>
        Global — hides/shows the overlay while the game has focus. Examples: "F5", "Ctrl+Shift+O",
        "Alt+X".
      </div>
      {status && (
        <div className="text-xs" style={{ color: status.ok ? COLORS.green : COLORS.redSoft }}>
          {status.text}
        </div>
      )}
    </div>
  );
}

/**
 * Compact in-game HUD: a small click-through strip over the game with the run
 * clock, PB delta, act and deaths (or the map timer while mapping).
 */
function HudSection() {
  const hud = useSettingsStore((s) => s.settings.hud);
  const overlayHotkey = useSettingsStore((s) => s.settings.overlay.hotkey);
  const setHud = useSettingsStore((s) => s.setHud);
  const [draft, setDraft] = useState(hud.hotkey);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const applyHotkey = async () => {
    const hudHotkey = draft.trim();
    if (!hudHotkey) return;
    setStatus(null);
    try {
      await invoke("set_overlay_hotkey", { hotkey: overlayHotkey, hudHotkey });
      await setHud({ hotkey: hudHotkey });
      setStatus({ ok: true, text: `HUD toggle bound to ${hudHotkey}.` });
    } catch (err) {
      setStatus({ ok: false, text: String(err) });
    }
  };

  const toggleLock = async () => {
    // Remember where it was dragged before it goes click-through again.
    if (!hud.locked) await saveHudPosition();
    await setHud({ locked: !hud.locked });
  };

  return (
    <div className="space-y-1.5">
      <ToggleRow
        label="Show HUD"
        hint="Campaign clock + PB delta, act and deaths; the map timer while mapping."
        value={hud.enabled}
        onChange={(v) => void setHud({ enabled: v })}
      />
      {hud.enabled && (
        <>
          <div className="flex items-center gap-2">
            <Btn variant="gold" active={!hud.locked} size="sm" onClick={toggleLock}>
              {hud.locked ? "Unlock to move" : "Lock position"}
            </Btn>
            <span
              className="text-xs"
              style={{ color: "var(--text-secondary)", fontSize: "0.65rem" }}
            >
              {hud.locked
                ? "Locked: clicks go through to the game."
                : "Drag the HUD, then lock it."}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs w-14 shrink-0" style={{ color: "var(--text-secondary)" }}>
              Backdrop
            </span>
            <input
              type="range"
              className="flex-1"
              min={0}
              max={90}
              step={5}
              value={Math.round(hud.opacity * 100)}
              onChange={(e) => void setHud({ opacity: Number(e.target.value) / 100 })}
            />
            <span className="text-xs w-8 text-right" style={{ color: "var(--text-primary)" }}>
              {Math.round(hud.opacity * 100)}%
            </span>
          </div>
        </>
      )}
      <div className="flex gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && applyHotkey()}
          placeholder="F6"
          className="flex-1 min-w-0 px-2 py-1 rounded text-xs"
          style={inputStyle}
        />
        <Btn variant="outline" size="sm" onClick={applyHotkey} disabled={!draft.trim()}>
          Apply
        </Btn>
      </div>
      <div className="text-xs" style={{ color: "var(--text-secondary)", fontSize: "0.65rem" }}>
        Global — shows/hides the HUD while the game has focus.
      </div>
      {status && (
        <div className="text-xs" style={{ color: status.ok ? COLORS.green : COLORS.redSoft }}>
          {status.text}
        </div>
      )}
    </div>
  );
}

/** Labeled on/off toggle row for AI feature flags. */
function ToggleRow({
  label,
  hint,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="text-xs" style={{ color: "var(--text-primary)" }}>
          {label}
        </div>
        {hint && (
          <div className="text-xs" style={{ color: "var(--text-secondary)", fontSize: "0.65rem" }}>
            {hint}
          </div>
        )}
      </div>
      <Btn variant="green" active={value} disabled={disabled} onClick={() => onChange(!value)}>
        {value ? "On" : "Off"}
      </Btn>
    </div>
  );
}

export default function SettingsTab() {
  const game = useSettingsStore((s) => s.settings.game);
  const ai = useSettingsStore((s) => s.settings.ai);
  const firstRun = useSettingsStore((s) => s.firstRun);
  const setGame = useSettingsStore((s) => s.setGame);
  const setAi = useSettingsStore((s) => s.setAi);

  return (
    <div className="space-y-2">
      {firstRun && (
        <Panel gold className="px-3 py-2">
          <SectionTitle className="mb-1">Welcome, exile</SectionTitle>
          <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
            One-time setup: pick your game and league, check the Client.txt path, and optionally add
            a Claude API key for AI features. Everything can be changed here later.
          </div>
        </Panel>
      )}

      <Panel className="px-3 py-2 space-y-1.5">
        <SectionTitle>Default game</SectionTitle>
        <div className="flex gap-1">
          {GAMES.map((g) => (
            <button
              key={g}
              onClick={() => setGame(g)}
              className="flex-1 py-1.5 rounded flex items-center justify-center transition-all"
              title={GAME_LABELS[g]}
              style={{
                background: game === g ? "rgba(255,255,255,0.08)" : "transparent",
                border:
                  game === g ? "1px solid var(--border-gold)" : "1px solid var(--border-color)",
                opacity: game === g ? 1 : 0.4,
              }}
            >
              <img src={g === "poe1" ? poe1Logo : poe2Logo} alt={g} className="h-4" />
            </button>
          ))}
        </div>
        <div className="text-xs" style={{ color: "var(--text-secondary)", fontSize: "0.65rem" }}>
          Used when no game is detected from the log (leveling guide, map stats).
        </div>
      </Panel>

      <Panel className="px-3 py-2 space-y-1.5">
        <SectionTitle>League</SectionTitle>
        <LeagueRow game="poe1" />
        <LeagueRow game="poe2" />
        <div className="text-xs" style={{ color: "var(--text-secondary)", fontSize: "0.65rem" }}>
          Auto follows the current season. Set a custom league for Standard/Hardcore or when a new
          league launches before the app updates.
        </div>
      </Panel>

      <Panel className="px-3 py-2 space-y-1.5">
        <SectionTitle>Client.txt</SectionTitle>
        <LogSection />
      </Panel>

      <Panel className="px-3 py-2 space-y-1.5">
        <SectionTitle>Overlay toggle hotkey</SectionTitle>
        <HotkeySection />
      </Panel>

      <Panel className="px-3 py-2 space-y-1.5">
        <SectionTitle>AI (Claude)</SectionTitle>
        <ApiKeyInline />
        <ToggleRow
          label="Ask Claude on price checks"
          hint="Adds an on-demand button to rare/unique price checks. Nothing is sent until you press it."
          value={ai.enabled}
          onChange={(v) => setAi({ enabled: v })}
        />
        <ToggleRow
          label="Witch persona"
          hint="Answers in the PoE1 Witch's voice. Off: short, plain answers (better mid-race)."
          value={ai.witchPersona}
          onChange={(v) => setAi({ witchPersona: v })}
        />
      </Panel>

      <Panel className="px-3 py-2 space-y-1.5">
        <SectionTitle>In-game HUD</SectionTitle>
        <HudSection />
      </Panel>
    </div>
  );
}
