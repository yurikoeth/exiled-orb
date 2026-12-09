import { describe, expect, it } from "vitest";
import { evaluateMod, evaluateItem, getModDB, poe2Patch, POE2_1_0_START } from "../mod-tiers.js";

const EA = POE2_1_0_START - 60_000;
const V1 = POE2_1_0_START + 60_000;

describe("PoE2 patch-aware tiers", () => {
  it("switches patch at the 1.0 launch", () => {
    expect(poe2Patch(EA)).toBe("ea");
    expect(poe2Patch(V1)).toBe("1.0");
    expect(getModDB("poe2", EA).some((r) => r.patch === "1.0")).toBe(false);
    expect(getModDB("poe2", V1).some((r) => r.patch === "ea")).toBe(false);
  });

  it("rates body armour life on the 1.0 bands (T1 225–250)", () => {
    expect(evaluateMod("+240 to maximum Life", "poe2", "Body Armours", V1)?.tier).toBe(1);
    expect(evaluateMod("+210 to maximum Life", "poe2", "Body Armours", V1)?.tier).toBe(2);
    // EA: 210 was T1; helmets keep the generic row either way.
    expect(evaluateMod("+210 to maximum Life", "poe2", "Body Armours", EA)?.tier).toBe(1);
  });

  it("uses per-slot cast speed (jewellery T1 21–24 on 1.0, 25–28 on EA)", () => {
    expect(evaluateMod("23% increased Cast Speed", "poe2", "Amulets", V1)?.tier).toBe(1);
    expect(evaluateMod("23% increased Cast Speed", "poe2", "Amulets", EA)?.tier).toBe(2);
    expect(evaluateMod("45% increased Cast Speed", "poe2", "Staves", V1)?.tier).toBe(1);
    expect(evaluateMod("45% increased Cast Speed", "poe2", "Staves", EA)?.tier).toBe(2);
  });

  it("caps spell levels at the 1.0 maximums", () => {
    expect(evaluateMod("+4 to Level of all Spell Skills", "poe2", "Staves", V1)?.tier).toBe(1);
    expect(evaluateMod("+4 to Level of all Spell Skills", "poe2", "Staves", EA)?.tier).toBe(3);
    expect(evaluateMod("+3 to Level of all Fire Spell Skills", "poe2", "Wands", V1)?.name).toBe(
      "Tagged Spell Levels"
    );
  });

  it("rates the reworked martial-weapon crit", () => {
    const local = evaluateMod("60% increased Critical Hit Chance", "poe2", "Spears", V1);
    expect(local?.name).toBe("Local Crit");
    expect(local?.tier).toBe(1);
    expect(evaluateMod("+4.5% to Critical Hit Chance", "poe2", "Bows", V1)?.tier).toBe(1);
    // Off-weapon crit still uses the generic row.
    expect(evaluateMod("30% increased Critical Hit Chance", "poe2", "Helmets", V1)?.name).toBe(
      "Crit Chance"
    );
  });

  it("ignores slot rows when the class is unknown", () => {
    expect(evaluateMod("23% increased Cast Speed", "poe2", null, V1)?.name).toBe("Cast Speed");
    expect(evaluateMod("+4 to Level of all Spell Skills", "poe2", null, V1)).toBeNull();
  });

  it("passes the item class through evaluateItem", () => {
    const item = evaluateItem(["+240 to maximum Life"], 80, null, null, "poe2", "Body Armours", V1);
    expect(item.t1Count).toBe(1);
  });
});
