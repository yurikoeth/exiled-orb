import { useEffect, useState } from "react";
import { actLabel } from "@exiled-orb/shared";
import { formatClock, formatDelta, liveDelta, useCampaign } from "./CampaignTimer";
import { Panel, SectionTitle } from "./ui";

/** Home panel: the live campaign clock and PB delta while a run is going. */
export default function CampaignHome({ onOpen }: { onOpen: () => void }) {
  const { current, pb } = useCampaign();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!current) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [current]);
  if (!current) return null;

  const d = liveDelta(current, pb, now);
  const act = current.splits[current.splits.length - 1].act;
  return (
    <Panel gold className="px-3 py-2 cursor-pointer hover:brightness-125" onClick={onOpen}>
      <div className="flex items-center justify-between">
        <SectionTitle>Campaign</SectionTitle>
        <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
          {actLabel(act)} · {current.deaths} deaths
        </span>
      </div>
      <div className="flex items-baseline justify-between mt-0.5">
        <span className="text-xl font-bold tabular-nums" style={{ color: "#fff" }}>
          {formatClock(now - current.startedAt)}
        </span>
        {d != null && (
          <span
            className="text-sm font-bold tabular-nums"
            style={{ color: d <= 0 ? "#4ade80" : "#f87171" }}
          >
            {formatDelta(d)}
          </span>
        )}
      </div>
    </Panel>
  );
}
