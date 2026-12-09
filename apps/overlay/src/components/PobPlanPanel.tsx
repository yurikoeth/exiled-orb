import { useEffect, useMemo, useState } from "react";
import { formatGroup, newGemsInSet, skillSetForLevel } from "@exiled-orb/shared";
import type { Game } from "@exiled-orb/shared";
import { usePobStore } from "../stores/pob-store";
import { useOverlayStore } from "../stores/overlay-store";
import { useSettingsStore } from "../stores/settings-store";
import { Btn, IconBtn, Input, Panel, PanelHeader, Segmented } from "./ui";

/**
 * Build plan from Path of Building: paste a code (or pobb.in link) once, and
 * the panel shows the gem setup for your current level plus what's new in
 * this stage. The same plan feeds Ask AI's context.
 */
export default function PobPlanPanel() {
  const detected = useOverlayStore((s) => s.detectedGame);
  const settingsGame = useSettingsStore((s) => s.settings.game);
  const level = useOverlayStore((s) => s.characterLevel);
  const game: Game = detected ?? settingsGame;

  const plan = usePobStore((s) => s.plans[game]);
  const importing = usePobStore((s) => s.importing);
  const error = usePobStore((s) => s.error);
  const [code, setCode] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);

  // A new level band → follow the plan again unless the user picked a stage.
  const auto = useMemo(() => (plan ? skillSetForLevel(plan, level) : null), [plan, level]);
  useEffect(() => setPickedId(null), [auto?.id]);
  const set = plan?.skillSets.find((s) => s.id === pickedId) ?? auto;
  const fresh = plan && set ? newGemsInSet(plan, set) : [];

  const doImport = async () => {
    if (await usePobStore.getState().importFrom(code)) setCode("");
  };

  if (!plan) {
    return (
      <Panel className="overflow-hidden">
        <PanelHeader title="Build plan" />
        <div className="px-3 py-2 space-y-1.5">
          <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Paste a Path of Building code or pobb.in link. You get the gem links for your level, and
            Ask AI knows the build.
          </div>
          <div className="flex gap-1.5">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && doImport()}
              placeholder="eNrt… or https://pobb.in/…"
              className="flex-1"
              disabled={importing}
            />
            <Btn variant="gold" size="sm" onClick={doImport} disabled={importing || !code.trim()}>
              {importing ? "Importing…" : "Import"}
            </Btn>
          </div>
          {error && (
            <div className="text-xs" style={{ color: "var(--danger-deadly)" }}>
              {error}
            </div>
          )}
        </div>
      </Panel>
    );
  }

  return (
    <Panel className="overflow-hidden">
      <PanelHeader title="Build plan">
        <span className="text-2xs" style={{ color: "var(--text-secondary)" }}>
          {[plan.className, plan.ascendancy].filter(Boolean).join(" / ")}
        </span>
        <IconBtn
          onClick={() => usePobStore.getState().clear(game)}
          title="Remove this plan (paste a new one after)"
        >
          ✕
        </IconBtn>
      </PanelHeader>

      {plan.skillSets.length > 1 && (
        <div className="px-3 pt-2">
          <Segmented<string>
            wrap
            value={set?.id ?? ""}
            onChange={(id) => setPickedId(id)}
            options={plan.skillSets.map((s) => ({
              id: s.id,
              label: s.title,
              marked: s.id === auto?.id,
              title: s.id === auto?.id ? "Matches your level" : undefined,
            }))}
          />
        </div>
      )}

      {set && (
        <div className="px-3 py-2 space-y-1">
          {set.groups
            .filter((g) => g.enabled)
            .map((g, i) => (
              <div key={i} className="text-xs">
                <span style={{ color: "#fff" }}>{formatGroup(g)}</span>
                {(g.label || g.slot) && (
                  <span className="text-2xs ml-1" style={{ color: "var(--text-secondary)" }}>
                    {[g.label, g.slot].filter(Boolean).join(" · ")}
                  </span>
                )}
              </div>
            ))}
          {fresh.length > 0 && (
            <div className="text-2xs pt-1" style={{ color: "var(--accent)" }}>
              New this stage: {fresh.join(", ")}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
