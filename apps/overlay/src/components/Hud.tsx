import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { actLabel } from "@exiled-orb/shared";
import type { HudSnapshot } from "../utils/hud";
import { formatClock, formatDelta } from "./CampaignTimer";

const AHEAD = "#4ade80";
const BEHIND = "#f87171";

/**
 * The compact in-game HUD (window label "hud"). Transparent, click-through
 * when locked; it renders whatever the main window last sent and ticks its
 * clocks locally so they stay smooth between snapshots.
 */
export default function Hud() {
  const [snap, setSnap] = useState<HudSnapshot | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // Let the game show through everything but the strip itself.
    // (index.css paints html, body and #root opaque for the main window.)
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    const root = document.getElementById("root");
    if (root) root.style.background = "transparent";
    const un = listen<HudSnapshot>("hud-state", (e) => setSnap(e.payload));
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(t);
      void un.then((f) => f());
    };
  }, []);

  const unlocked = snap?.unlocked ?? false;
  const bg = `rgba(0,0,0,${snap?.opacity ?? 0.55})`;

  return (
    <div
      data-tauri-drag-region
      className="w-screen h-screen select-none overflow-hidden"
      style={{ cursor: unlocked ? "move" : "default" }}
    >
      <div
        data-tauri-drag-region
        className="m-1 rounded-md px-2.5 py-1.5 tabular-nums"
        style={{
          background: bg,
          border: unlocked
            ? "1px dashed rgba(255,255,255,0.6)"
            : "1px solid rgba(255,255,255,0.08)",
          textShadow: "0 1px 2px rgba(0,0,0,0.9)",
          color: "#fff",
        }}
      >
        {!snap && <Line muted>Waiting for ExiledOrb…</Line>}
        {snap && <HudBody snap={snap} now={now} />}
        {unlocked && (
          <div data-tauri-drag-region className="text-[10px] pt-0.5" style={{ color: "#facc15" }}>
            Drag to move · lock it in ExiledOrb → Settings → HUD
          </div>
        )}
      </div>
    </div>
  );
}

function HudBody({ snap, now }: { snap: HudSnapshot; now: number }) {
  if (snap.mode === "map" && snap.map) {
    const m = snap.map;
    const elapsed = now - m.startedAt;
    return (
      <>
        <div data-tauri-drag-region className="flex items-baseline justify-between gap-2">
          <span data-tauri-drag-region className="text-xl font-semibold">
            {formatClock(elapsed)}
          </span>
          {m.pbMs != null && (
            <span
              data-tauri-drag-region
              className="text-sm font-semibold"
              style={{ color: elapsed <= m.pbMs ? AHEAD : BEHIND }}
            >
              PB {formatClock(m.pbMs)}
            </span>
          )}
        </div>
        <Line>
          {m.name}
          {m.tier != null ? ` · T${m.tier}` : ""} · {m.deaths} deaths
        </Line>
      </>
    );
  }

  if (snap.mode === "campaign" && snap.campaign) {
    const c = snap.campaign;
    return (
      <>
        <div data-tauri-drag-region className="flex items-baseline justify-between gap-2">
          <span data-tauri-drag-region className="text-xl font-semibold">
            {formatClock(now - c.startedAt)}
          </span>
          {c.deltaMs != null && (
            <span
              data-tauri-drag-region
              className="text-sm font-semibold"
              style={{ color: c.deltaMs <= 0 ? AHEAD : BEHIND }}
            >
              {formatDelta(c.deltaMs)}
            </span>
          )}
        </div>
        <Line>
          {actLabel(c.act)} · {c.deaths} deaths
          {snap.level != null ? ` · Lv.${snap.level}` : ""}
          {c.pbMs != null ? ` · PB ${formatClock(c.pbMs)}` : ""}
        </Line>
        {snap.zone && <Line muted>{snap.zone}</Line>}
      </>
    );
  }

  return (
    <>
      <Line>
        {snap.character ?? "ExiledOrb"}
        {snap.level != null ? ` · Lv.${snap.level}` : ""}
      </Line>
      {snap.zone && (
        <Line muted>
          {snap.zone}
          {snap.act != null ? ` · ${actLabel(snap.act)}` : ""}
        </Line>
      )}
    </>
  );
}

function Line({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return (
    <div
      data-tauri-drag-region
      className="text-xs truncate"
      style={{ color: muted ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.92)" }}
    >
      {children}
    </div>
  );
}
