import { useEffect, useMemo, useState } from "react";
import {
  actLabel,
  bestActDurations,
  compareToPb,
  personalBest,
  runDuration,
} from "@exiled-orb/shared";
import type { CampaignRun, Game } from "@exiled-orb/shared";
import { useCampaignStore } from "../stores/campaign-store";
import { useOverlayStore } from "../stores/overlay-store";
import { useSettingsStore } from "../stores/settings-store";
import { EmptyState, Panel, PanelHeader, SectionTitle } from "./ui";

/** 1:23:45 / 23:45 — race-clock style. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** −1:05 (ahead) / +0:42 (behind). */
export function formatDelta(ms: number): string {
  const sign = ms < 0 ? "−" : "+";
  return sign + formatClock(Math.abs(ms));
}

const AHEAD = "#4ade80";
const BEHIND = "#f87171";
const GOLD = "#facc15";

/** Re-render every second while a run is live. */
function useSecondNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

/** The active game's campaign data + derived PB/gold. */
export function useCampaign() {
  const detected = useOverlayStore((s) => s.detectedGame);
  const settingsGame = useSettingsStore((s) => s.settings.game);
  const game: Game = detected ?? settingsGame;
  const state = useCampaignStore((s) => s.byGame[game]);
  const history = useCampaignStore((s) => s.history[game]);
  const pb = useMemo(() => personalBest(state.closed), [state.closed]);
  const gold = useMemo(() => bestActDurations(state.closed), [state.closed]);
  return { game, current: state.current, closed: state.closed, history, pb, gold };
}

/** Live delta against the PB for a running run, at its current act. */
export function liveDelta(run: CampaignRun, pb: CampaignRun | null, now: number): number | null {
  if (!pb) return null;
  const act = run.splits[run.splits.length - 1].act;
  // Compare against when the PB LEFT this act (entered the next one, or
  // finished): if we're past that, we're behind by at least the overage.
  const pbNext = pb.splits.find((s) => s.act > act);
  const pbLeft = pbNext ? pbNext.at - pb.startedAt : runDuration(pb);
  const entered = run.splits[run.splits.length - 1].at - run.startedAt;
  const pbEntered = pb.splits.find((s) => s.act === act);
  if (!pbEntered) return null;
  const enteredDelta = entered - (pbEntered.at - pb.startedAt);
  const elapsed = now - run.startedAt;
  if (pbLeft != null && elapsed > pbLeft) return Math.max(enteredDelta, elapsed - pbLeft);
  return enteredDelta;
}

function SplitTable({
  run,
  pb,
  gold,
}: {
  run: CampaignRun;
  pb: CampaignRun | null;
  gold: Map<number, number>;
}) {
  const rows = compareToPb(run, pb, gold);
  return (
    <div className="px-3 py-1.5 space-y-0.5">
      {rows.map((r) => (
        <div key={r.act} className="flex items-center text-xs tabular-nums">
          <span className="w-14 shrink-0" style={{ color: "var(--text-secondary)" }}>
            {actLabel(r.act)}
          </span>
          <span
            className="flex-1"
            style={{ color: r.elapsed != null ? "#fff" : "var(--text-secondary)" }}
          >
            {r.elapsed != null ? formatClock(r.elapsed) : "—"}
          </span>
          {r.delta != null && (
            <span style={{ color: r.gold ? GOLD : r.delta <= 0 ? AHEAD : BEHIND }}>
              {formatDelta(r.delta)}
            </span>
          )}
          {r.delta == null && r.pbElapsed != null && (
            <span style={{ color: "var(--text-secondary)" }}>{formatClock(r.pbElapsed)}</span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Full campaign timer panel (Leveling page). */
export default function CampaignTimer() {
  const { current, closed, history, pb, gold } = useCampaign();
  const now = useSecondNow(current != null);

  const finished = closed.filter((r) => r.finishedAt != null);
  const recent = finished.slice(-5).reverse();

  if (!current && finished.length === 0) {
    return (
      <EmptyState>
        {history === "loading"
          ? "Reading your Client.txt history for past campaign runs…"
          : "No campaign runs yet. Make a character: the timer starts on the first zone and splits every act until your first map."}
      </EmptyState>
    );
  }

  return (
    <div className="space-y-2">
      {current && (
        <Panel gold className="overflow-hidden">
          <PanelHeader title="Campaign run">
            <span className="text-2xs" style={{ color: "var(--text-secondary)" }}>
              {current.character ?? "new character"}
              {current.level ? ` · Lv.${current.level}` : ""}
            </span>
          </PanelHeader>
          <div className="px-3 pt-2 flex items-baseline justify-between">
            <span className="text-2xl font-semibold tabular-nums" style={{ color: "#fff" }}>
              {formatClock(now - current.startedAt)}
            </span>
            <LiveDelta run={current} pb={pb} now={now} />
          </div>
          <div
            className="px-3 flex items-center gap-3 text-2xs"
            style={{ color: "var(--text-secondary)" }}
          >
            <span className="inline-flex items-center gap-1">
              {actLabel(current.splits[current.splits.length - 1].act)}
            </span>
            <span className="inline-flex items-center gap-1">☠ {current.deaths}</span>
            {pb && (
              <span className="inline-flex items-center gap-1">
                PB {formatClock(runDuration(pb)!)}
              </span>
            )}
          </div>
          <SplitTable run={current} pb={pb} gold={gold} />
        </Panel>
      )}

      {pb && (
        <Panel className="overflow-hidden">
          <PanelHeader title="Personal best">
            <span className="text-xs tabular-nums" style={{ color: GOLD }}>
              {formatClock(runDuration(pb)!)}
            </span>
          </PanelHeader>
          <SplitTable run={pb} pb={null} gold={gold} />
        </Panel>
      )}

      {recent.length > 0 && (
        <Panel className="px-3 py-2">
          <SectionTitle className="mb-1">Recent runs</SectionTitle>
          {recent.map((r) => (
            <div key={r.id} className="flex items-center text-xs tabular-nums gap-2">
              <span className="flex-1 truncate" style={{ color: "var(--text-primary)" }}>
                {r.character ?? "?"}
              </span>
              <span style={{ color: "var(--text-secondary)" }}>
                {new Date(r.startedAt).toLocaleDateString()}
              </span>
              <span className="w-16 text-right" style={{ color: r === pb ? GOLD : "#fff" }}>
                {formatClock(runDuration(r)!)}
              </span>
            </div>
          ))}
        </Panel>
      )}
    </div>
  );
}

function LiveDelta({ run, pb, now }: { run: CampaignRun; pb: CampaignRun | null; now: number }) {
  const d = liveDelta(run, pb, now);
  if (d == null) return null;
  return (
    <span className="text-sm font-semibold tabular-nums" style={{ color: d <= 0 ? AHEAD : BEHIND }}>
      {formatDelta(d)}
    </span>
  );
}
