import { describe, it, expect, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../store", () => ({
  getStore: vi.fn().mockRejectedValue(new Error("no store")),
  persistToStore: vi.fn(),
  getApiKey: vi.fn(),
}));

import { formatGameContext } from "../game-context";
import { summarizePlanForLevel } from "../../stores/pob-store";
import { parsePobXml } from "@exiled-orb/shared";

describe("Ask AI game state", () => {
  it("renders only what's known, with run pace vs PB", () => {
    const text = formatGameContext({
      game: "poe1",
      league: "Covens of Umbra",
      character: { name: "Racer", className: "Witch", level: 34 },
      zone: "The Crossroads",
      act: 3,
      areaLevel: 32,
      guideObjective: "Go to the Ebony Barracks",
      run: { elapsedMs: 45 * 60_000, act: 3, deaths: 1, deltaMs: -90_000 },
      pbMs: 3 * 3_600_000,
    });
    expect(text).toContain("Game: Path of Exile 1 · league Covens of Umbra");
    expect(text).toContain("Character: Racer, Witch, level 34");
    expect(text).toContain("Zone: The Crossroads · Act 3 · area level 32");
    expect(text).toContain("Campaign run: 45:00 elapsed, in Act 3, 1 deaths (−1:30 vs PB)");
    expect(text).toContain("Campaign PB (to maps): 3:00:00");
    expect(text).not.toContain("Active build");
  });

  it("summarizes the PoB stage for the current level", () => {
    const plan = parsePobXml(`<PathOfBuilding>
      <Build level="90" className="Witch" ascendClassName="Necromancer"/>
      <Skills activeSkillSet="2">
        <SkillSet id="1" title="Level 1-12"><Skill enabled="true">
          <Gem nameSpec="Summon Raging Spirit" skillId="SummonRagingSpirit" level="6"/>
        </Skill></SkillSet>
        <SkillSet id="2" title="Level 12-40"><Skill enabled="true" slot="Body Armour">
          <Gem nameSpec="Absolution" skillId="Absolution" level="12"/>
          <Gem nameSpec="Minion Damage" skillId="SupportMinionDamage" level="10"/>
        </Skill></SkillSet>
      </Skills>
      <Notes>Lab 1: Commander of Darkness</Notes>
    </PathOfBuilding>`);
    const s = summarizePlanForLevel(plan, 20);
    expect(s).toContain("Class: Witch / Necromancer");
    expect(s).toContain('Gem setup to use now: "Level 12-40"');
    expect(s).toContain("- Absolution (12) + Minion Damage [Body Armour]");
    expect(s).toContain("New in this stage (need to get): Absolution, Minion Damage");
    expect(s).toContain("Other stages in the plan: Level 1-12");
    expect(s).toContain("Lab 1: Commander of Darkness");
  });
});
