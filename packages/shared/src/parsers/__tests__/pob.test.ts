import { describe, it, expect } from "vitest";
import { deflateSync } from "node:zlib";
import {
  decodePobCode,
  parsePobXml,
  importPob,
  pobbinRawUrl,
  titleLevelRange,
  skillSetForLevel,
  newGemsInSet,
  formatGroup,
} from "../pob.js";

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding>
  <Build level="92" className="Witch" ascendClassName="Necromancer" mainSocketGroup="1">
  </Build>
  <Skills activeSkillSet="3" defaultGemLevel="normalMaximum">
    <SkillSet id="1" title="Level 1-12">
      <Skill enabled="true" label="" slot="Weapon 1" mainActiveSkill="1">
        <Gem nameSpec="Summon Raging Spirit" skillId="SummonRagingSpirit" level="8" quality="0" enabled="true"/>
        <Gem nameSpec="Minion Damage" skillId="SupportMinionDamage" level="8" enabled="true"/>
      </Skill>
    </SkillSet>
    <SkillSet id="2" title="Lvl 12 - 38 (Act 2-4)">
      <Skill enabled="true" label="Absolution" slot="Body Armour">
        <Gem nameSpec="Absolution" skillId="Absolution" level="12" enabled="true"/>
        <Gem nameSpec="Added Lightning Damage" skillId="SupportAddedLightningDamage" level="10" enabled="true"/>
        <Gem nameSpec="Minion Damage" skillId="SupportMinionDamage" level="12" enabled="true"/>
        <Gem nameSpec="Faster Casting" skillId="SupportFasterCast" level="1" enabled="false"/>
      </Skill>
      <Skill enabled="false" label="unused">
        <Gem nameSpec="Frostblink" skillId="Frostblink" level="1" enabled="true"/>
      </Skill>
    </SkillSet>
    <SkillSet id="3" title="Endgame &amp; maps">
      <Skill enabled="true" label="">
        <Gem nameSpec="Summon Phantasm" skillId="SummonPhantasm" level="20" quality="20" enabled="true"/>
      </Skill>
    </SkillSet>
  </Skills>
  <Tree activeSpec="1">
    <Spec title="Level 1-30" treeVersion="3_30" nodes="1,2,3"/>
    <Spec title="Day 2 3.30" treeVersion="3_30" nodes="1,2"/>
  </Tree>
  <Notes>^xE05030Buy&#10;Spell Echo from Lilly</Notes>
</PathOfBuilding>`;

function encode(xml: string): string {
  return deflateSync(Buffer.from(xml)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
}

describe("PoB import", () => {
  it("round-trips a code and reads build, sets, specs and notes", async () => {
    const plan = await importPob(encode(XML));
    expect(plan.game).toBe("poe1");
    expect(plan.className).toBe("Witch");
    expect(plan.ascendancy).toBe("Necromancer");
    expect(plan.skillSets.map((s) => s.title)).toEqual([
      "Level 1-12",
      "Lvl 12 - 38 (Act 2-4)",
      "Endgame & maps",
    ]);
    expect(plan.activeSkillSetId).toBe("3");
    expect(plan.treeSpecs).toEqual(["Level 1-30", "Day 2 3.30"]);
    expect(plan.notes).toBe("Buy\nSpell Echo from Lilly");
    const abs = plan.skillSets[1].groups[0];
    expect(abs.gems.find((g) => g.name === "Added Lightning Damage")?.support).toBe(true);
    expect(abs.gems[0].support).toBe(false);
  });

  it("detects PoB2 and rejects garbage", async () => {
    const plan = parsePobXml(
      `<PathOfBuilding2><Build level="1" className="Sorceress"/></PathOfBuilding2>`
    );
    expect(plan.game).toBe("poe2");
    await expect(decodePobCode("not-a-code!!")).rejects.toThrow();
    await expect(decodePobCode(encode("<html>nope</html>"))).rejects.toThrow(/isn't a Path/);
  });

  it("reads level ranges from titles", () => {
    expect(titleLevelRange("Level 1-12")).toEqual([1, 12]);
    expect(titleLevelRange("Lvl 12 - 38 (Act 2-4)")).toEqual([12, 38]);
    expect(titleLevelRange("lvl 70+")).toEqual([70, 100]);
    expect(titleLevelRange("Endgame")).toBeNull();
  });

  it("picks the set for a level, falling back to the active set", () => {
    const plan = parsePobXml(XML);
    expect(skillSetForLevel(plan, 5)?.id).toBe("1");
    expect(skillSetForLevel(plan, 12)?.id).toBe("2"); // later start wins on overlap
    expect(skillSetForLevel(plan, 60)?.id).toBe("2"); // highest range passed
    expect(skillSetForLevel(plan, null)?.id).toBe("3");
  });

  it("lists gems new to a set and formats enabled links", () => {
    const plan = parsePobXml(XML);
    expect(newGemsInSet(plan, plan.skillSets[1])).toEqual(["Absolution", "Added Lightning Damage"]);
    expect(formatGroup(plan.skillSets[1].groups[0])).toBe(
      "Absolution (12) + Added Lightning Damage + Minion Damage"
    );
  });

  it("recognises pobb.in links", () => {
    expect(pobbinRawUrl("https://pobb.in/AbC_12-x")).toBe("https://pobb.in/AbC_12-x/raw");
    expect(pobbinRawUrl("https://pobb.in/u/someone/AbC")).toBe("https://pobb.in/AbC/raw");
    expect(pobbinRawUrl("eNrtfQ")).toBeNull();
  });
});
