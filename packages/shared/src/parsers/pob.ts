import type { Game } from "../types/item.js";

/**
 * Path of Building import.
 *
 * A PoB export code is URL-safe base64 of zlib-deflated XML. Both PoB (PoE1,
 * root <PathOfBuilding>) and PoB2 (root <PathOfBuilding2>) use the same
 * scheme. We only read what a leveling race needs: skill sets (gem links per
 * stage), tree spec titles, and the notes.
 */

export interface PobGem {
  name: string;
  level: number | null;
  quality: number | null;
  enabled: boolean;
  support: boolean;
}

export interface PobSkillGroup {
  label: string | null;
  slot: string | null;
  enabled: boolean;
  gems: PobGem[];
}

export interface PobSkillSet {
  id: string;
  title: string;
  groups: PobSkillGroup[];
}

export interface PobPlan {
  game: Game;
  className: string | null;
  ascendancy: string | null;
  level: number | null;
  skillSets: PobSkillSet[];
  activeSkillSetId: string | null;
  treeSpecs: string[];
  notes: string;
}

/** URL-safe base64 → bytes (accepts standard base64 and missing padding). */
function base64ToBytes(code: string): Uint8Array {
  let b64 = code.trim().replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** zlib inflate via the platform DecompressionStream (browser + Node 18+). */
async function inflate(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  return await new Response(stream).text();
}

/** Decode a PoB export code to its XML. Throws on anything that isn't one. */
export async function decodePobCode(code: string): Promise<string> {
  let xml: string;
  try {
    xml = await inflate(base64ToBytes(code));
  } catch {
    throw new Error("Not a Path of Building code (couldn't decode it)");
  }
  if (!/<PathOfBuilding2?[\s>]/.test(xml)) {
    throw new Error("Decoded, but it isn't a Path of Building build");
  }
  return xml;
}

/** If `text` is a pobb.in link, the URL of its raw export code. */
export function pobbinRawUrl(text: string): string | null {
  const m = /^https?:\/\/pobb\.in\/(?:u\/[\w-]+\/)?([\w-]+)\/?$/i.exec(text.trim());
  return m ? `https://pobb.in/${m[1]}/raw` : null;
}

// --- tiny XML attribute reader (PoB XML is flat and regular) ---------------

const XML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#10;": "\n",
};

function unescapeXml(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|apos|#10);/g, (m) => XML_ENTITIES[m] ?? m);
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:]+)="([^"]*)"/g)) out[m[1]] = unescapeXml(m[2]);
  return out;
}

function num(v: string | undefined): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function isSupport(a: Record<string, string>): boolean {
  const id = a.skillId ?? a.gemId ?? "";
  return /(^|\/)Support/.test(id) || /Support$/.test(a.nameSpec ?? "");
}

function parseGroups(block: string): PobSkillGroup[] {
  const groups: PobSkillGroup[] = [];
  for (const m of block.matchAll(/<Skill\b([^>]*?)(\/>|>([\s\S]*?)<\/Skill>)/g)) {
    const a = attrs(m[1]);
    const gems: PobGem[] = [];
    for (const g of (m[3] ?? "").matchAll(/<Gem\b([^>]*?)\/?>/g)) {
      const ga = attrs(g[1]);
      const name = ga.nameSpec || ga.name;
      if (!name) continue;
      gems.push({
        name,
        level: num(ga.level),
        quality: num(ga.quality),
        enabled: ga.enabled !== "false",
        support: isSupport(ga),
      });
    }
    if (gems.length === 0) continue;
    groups.push({
      label: a.label || null,
      slot: a.slot || null,
      enabled: a.enabled !== "false",
      gems,
    });
  }
  return groups;
}

/** Read the parts of a PoB XML a leveling race needs. */
export function parsePobXml(xml: string): PobPlan {
  const game: Game = /<PathOfBuilding2[\s>]/.test(xml) ? "poe2" : "poe1";
  const build = attrs(/<Build\b([^>]*)>/.exec(xml)?.[1] ?? "");

  const skillsTag = /<Skills\b([^>]*)>([\s\S]*?)<\/Skills>/.exec(xml);
  const skillSets: PobSkillSet[] = [];
  let activeSkillSetId: string | null = null;
  if (skillsTag) {
    activeSkillSetId = attrs(skillsTag[1]).activeSkillSet ?? null;
    const body = skillsTag[2];
    const sets = [...body.matchAll(/<SkillSet\b([^>]*)>([\s\S]*?)<\/SkillSet>/g)];
    if (sets.length) {
      for (const s of sets) {
        const a = attrs(s[1]);
        skillSets.push({
          id: a.id ?? String(skillSets.length + 1),
          title: a.title || `Set ${a.id ?? skillSets.length + 1}`,
          groups: parseGroups(s[2]),
        });
      }
    } else {
      // Older exports: skills directly under <Skills>.
      skillSets.push({ id: "1", title: "Skills", groups: parseGroups(body) });
      activeSkillSetId = "1";
    }
  }

  const treeSpecs = [...xml.matchAll(/<Spec\b([^>]*?)\/?>/g)]
    .map((m) => attrs(m[1]).title)
    .filter((t): t is string => !!t);

  const notesRaw = /<Notes>([\s\S]*?)<\/Notes>/.exec(xml)?.[1] ?? "";
  const notes = unescapeXml(notesRaw)
    .replace(/\^x[0-9A-Fa-f]{6}|\^\d/g, "") // PoB colour codes
    .trim();

  return {
    game,
    className: build.className || null,
    ascendancy:
      build.ascendClassName && build.ascendClassName !== "None" ? build.ascendClassName : null,
    level: num(build.level),
    skillSets,
    activeSkillSetId,
    treeSpecs,
    notes,
  };
}

/** Decode + parse in one go. */
export async function importPob(code: string): Promise<PobPlan> {
  return parsePobXml(await decodePobCode(code));
}

/**
 * Level range a skill-set / tree title claims ("Level 12-28", "lvl 30+",
 * "Act 3 (24-31)"), or null when it names none.
 */
export function titleLevelRange(title: string): [number, number] | null {
  const range = /(\d{1,3})\s*(?:-|–|to)\s*(\d{1,3})/.exec(title);
  if (range) return [Number(range[1]), Number(range[2])];
  const plus = /(\d{1,3})\s*\+/.exec(title);
  if (plus) return [Number(plus[1]), 100];
  const lvl = /(?:level|lvl|lv)\.?\s*(\d{1,3})/i.exec(title);
  if (lvl) return [Number(lvl[1]), Number(lvl[1])];
  return null;
}

/**
 * The skill set to follow at a character level: the one whose title range
 * contains the level (latest start wins), else the highest range already
 * passed, else the build's active set.
 */
export function skillSetForLevel(plan: PobPlan, level: number | null): PobSkillSet | null {
  if (plan.skillSets.length === 0) return null;
  const active = plan.skillSets.find((s) => s.id === plan.activeSkillSetId) ?? plan.skillSets[0];
  if (level == null) return active;
  let best: { set: PobSkillSet; start: number } | null = null;
  let passed: { set: PobSkillSet; start: number } | null = null;
  for (const set of plan.skillSets) {
    const r = titleLevelRange(set.title);
    if (!r) continue;
    if (level >= r[0] && level <= r[1] && (!best || r[0] >= best.start))
      best = { set, start: r[0] };
    if (level > r[1] && (!passed || r[0] >= passed.start)) passed = { set, start: r[0] };
  }
  return best?.set ?? passed?.set ?? active;
}

/** Gems in `set` (by name) that the previous set in the plan didn't use. */
export function newGemsInSet(plan: PobPlan, set: PobSkillSet): string[] {
  const idx = plan.skillSets.indexOf(set);
  const prev = idx > 0 ? plan.skillSets[idx - 1] : null;
  const had = new Set(prev?.groups.flatMap((g) => g.gems.map((x) => x.name)) ?? []);
  const out: string[] = [];
  for (const g of set.groups) {
    if (!g.enabled) continue;
    for (const gem of g.gems) {
      if (gem.enabled && !had.has(gem.name) && !out.includes(gem.name)) out.push(gem.name);
    }
  }
  return out;
}

/** "Arc (20) + Spell Echo + Added Lightning Damage" for one group. */
export function formatGroup(group: PobSkillGroup): string {
  return group.gems
    .filter((g) => g.enabled)
    .map((g) => (g.level != null && !g.support ? `${g.name} (${g.level})` : g.name))
    .join(" + ");
}
