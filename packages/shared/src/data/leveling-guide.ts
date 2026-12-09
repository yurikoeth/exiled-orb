import type { Game } from "../types/item.js";

export interface LevelingStep {
  zone: string;
  act: number;
  recommendedLevel: number;
  objective: string;
  /** Key gems available from quest rewards at this point */
  gemPickups: string[];
  /** Passive skill points from quests completed in this zone */
  skillPoints: number;
  /** Tips for the zone */
  tips: string[];
  /**
   * For zone names the campaign reuses (PoE1's The Twilight Strand in Act 1
   * and Act 6, The Control Blocks in Act 5 and Act 10): the lowest character
   * level at which this occurrence, rather than the earlier one, is meant.
   */
  minLevel?: number;
}

export interface LevelingGuide {
  game: Game;
  steps: LevelingStep[];
  /** Display labels for act numbers that are not literal acts (PoE2 Interludes). */
  actLabels?: Record<number, string>;
}

/**
 * PoE1 leveling guide — Act 1 through 10.
 * Zone names and boss locations checked against vhpg.com / maxroll act
 * walkthroughs; the 24 quest passive points against gamer.org's list
 * (2026-09-02). `skillPoints` is credited to the zone where the quest is
 * completed in the field, not the town it is turned in at.
 */
export const POE1_LEVELING: LevelingGuide = {
  game: "poe1",
  steps: [
    // Act 1
    {
      zone: "The Twilight Strand",
      act: 1,
      recommendedLevel: 1,
      objective: "Kill Hillock, enter Lioneye's Watch",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Pick up and equip any weapon"],
    },
    {
      zone: "The Coast",
      act: 1,
      recommendedLevel: 2,
      objective: "Go to The Mud Flats (Tidal Island is optional)",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Don't full-clear, keep moving"],
    },
    {
      zone: "The Mud Flats",
      act: 1,
      recommendedLevel: 4,
      objective: "Find 3 glyphs, enter The Submerged Passage",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Glyphs are in nests on the ground"],
    },
    {
      zone: "The Submerged Passage",
      act: 1,
      recommendedLevel: 5,
      objective: "Flooded Depths → kill the Dweller of the Deep → The Ledge",
      gemPickups: [],
      skillPoints: 1,
      tips: ["The Dweller of the Deep: +1 passive point from Tarkleigh"],
    },
    {
      zone: "The Ledge",
      act: 1,
      recommendedLevel: 7,
      objective: "Go to The Climb",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Linear zone, good for leveling if behind"],
    },
    {
      zone: "The Climb",
      act: 1,
      recommendedLevel: 8,
      objective: "Go to The Lower Prison",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Lower Prison",
      act: 1,
      recommendedLevel: 9,
      objective: "Find the Trial of Ascendancy → The Upper Prison",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Upper Prison",
      act: 1,
      recommendedLevel: 10,
      objective: "Kill Brutus",
      gemPickups: ["Support gems from Nessa after Brutus"],
      skillPoints: 0,
      tips: ["Dodge Brutus's chain attack"],
    },
    {
      zone: "Prisoner's Gate",
      act: 1,
      recommendedLevel: 11,
      objective: "Go to The Ship Graveyard",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Ship Graveyard",
      act: 1,
      recommendedLevel: 11,
      objective: "Ship Graveyard Cave → Allflame → The Marooned Mariner; then The Cavern of Wrath",
      gemPickups: [],
      skillPoints: 1,
      tips: ["The Marooned Mariner: +1 passive point from Bestel"],
    },
    {
      zone: "The Cavern of Wrath",
      act: 1,
      recommendedLevel: 12,
      objective: "Kill Merveil",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Bring cold resistance flasks"],
    },

    // Act 2
    {
      zone: "The Southern Forest",
      act: 2,
      recommendedLevel: 13,
      objective: "Enter The Forest Encampment",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Old Fields",
      act: 2,
      recommendedLevel: 14,
      objective: "Find The Den → kill the Great White Beast; The Crypt is nearby",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Crypt Level 2",
      act: 2,
      recommendedLevel: 15,
      objective: "Take the Golden Hand (Through Sacred Ground)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Through Sacred Ground: +1 passive point from Yeena"],
    },
    {
      zone: "The Chamber of Sins Level 1",
      act: 2,
      recommendedLevel: 15,
      objective: "Find the Trial → Level 2 → kill Fidelitas",
      gemPickups: ["Gem reward from Greust"],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Riverways",
      act: 2,
      recommendedLevel: 16,
      objective: "Find The Wetlands and The Western Forest",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Western Forest",
      act: 2,
      recommendedLevel: 17,
      objective: "Kill Alira (or help) → clear the blockage (The Way Forward)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["The Way Forward: +1 passive point"],
    },
    {
      zone: "The Wetlands",
      act: 2,
      recommendedLevel: 17,
      objective: "Kill Oak (or help) → find the waypoint",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Deal with the Bandits: killing all three gives +1 passive point"],
    },
    {
      zone: "The Vaal Ruins",
      act: 2,
      recommendedLevel: 18,
      objective: "Kill the Vaal Oversoul",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },

    // Act 3
    {
      zone: "The City of Sarn",
      act: 3,
      recommendedLevel: 23,
      objective: "Enter The Sarn Encampment",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Slums",
      act: 3,
      recommendedLevel: 23,
      objective: "Find The Crematorium",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Crematorium",
      act: 3,
      recommendedLevel: 24,
      objective: "Fight Piety, take Tolman's Bracelet",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Sewers",
      act: 3,
      recommendedLevel: 25,
      objective: "Find the 3 busts (Victario's Secrets) → The Ebony Barracks",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Victario's Secrets: +1 passive point"],
    },
    {
      zone: "The Ebony Barracks",
      act: 3,
      recommendedLevel: 27,
      objective: "Kill General Gravicius → The Lunaris Temple",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Lunaris Temple Level 2",
      act: 3,
      recommendedLevel: 28,
      objective: "Kill Piety (Piety's Pets)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Piety's Pets: +1 passive point"],
    },
    {
      zone: "The Imperial Gardens",
      act: 3,
      recommendedLevel: 29,
      objective: "Find the Trial → The Sceptre of God",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Sceptre of God",
      act: 3,
      recommendedLevel: 30,
      objective: "Climb to The Upper Sceptre of God",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Upper Sceptre of God",
      act: 3,
      recommendedLevel: 30,
      objective: "Kill Dominus",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Three phases — the blood rain phase needs movement"],
    },

    // Act 4
    {
      zone: "The Aqueduct",
      act: 4,
      recommendedLevel: 32,
      objective: "Enter Highgate",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Good zone for Humility div card farming"],
    },
    {
      zone: "The Dried Lake",
      act: 4,
      recommendedLevel: 33,
      objective: "Kill Voll",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Mines Level 2",
      act: 4,
      recommendedLevel: 34,
      objective: "Free Deshret's spirit (An Indomitable Spirit) → The Crystal Veins",
      gemPickups: [],
      skillPoints: 1,
      tips: ["An Indomitable Spirit: +1 passive point"],
    },
    {
      zone: "The Crystal Veins",
      act: 4,
      recommendedLevel: 35,
      objective:
        "Kaom's Dream → Kaom's Stronghold (Kaom); Daresso's Dream → The Grand Arena (Daresso)",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Either order works; both eyes are needed for The Belly of the Beast"],
    },
    {
      zone: "The Belly of the Beast",
      act: 4,
      recommendedLevel: 36,
      objective: "Level 2: kill Piety → The Harvest",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Harvest",
      act: 4,
      recommendedLevel: 37,
      objective: "Kill Malachai",
      gemPickups: ["Gem vendor unlocks after Malachai"],
      skillPoints: 0,
      tips: ["Three heart phases, then Malachai"],
    },

    // Act 5
    {
      zone: "The Slave Pens",
      act: 5,
      recommendedLevel: 38,
      objective: "Enter Overseer's Tower",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Control Blocks",
      act: 5,
      recommendedLevel: 39,
      objective: "Kill Overseer Krow; take the Miasmeter (In Service to Science)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["In Service to Science: +1 passive point"],
    },
    {
      zone: "The Templar Courts",
      act: 5,
      recommendedLevel: 41,
      objective: "Find Innocence",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Chamber of Innocence",
      act: 5,
      recommendedLevel: 42,
      objective: "Kill High Templar Avarius / Innocence",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Heavy fire damage — bring fire resist"],
    },
    {
      zone: "The Reliquary",
      act: 5,
      recommendedLevel: 42,
      objective: "Take Kitava's Torments → The Cathedral Rooftop",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Kitava's Torments: +1 passive point"],
    },
    {
      zone: "The Cathedral Rooftop",
      act: 5,
      recommendedLevel: 43,
      objective: "Kill Kitava (Act 5)",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Permanent -30% all resistances after this fight!"],
    },

    // Acts 6-10 abbreviated — key milestones only
    {
      zone: "The Twilight Strand",
      act: 6,
      recommendedLevel: 44,
      minLevel: 40,
      objective: "Kill Twilight Brutus, free Lilly Roth",
      gemPickups: ["Lilly Roth sells all gems after freeing her"],
      skillPoints: 0,
      tips: ["Cap resistances! You lost 30% from Act 5 Kitava"],
    },
    {
      zone: "Prisoner's Gate",
      act: 6,
      recommendedLevel: 45,
      minLevel: 40,
      objective: "Kill Abberath (The Cloven One)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["The Cloven One: +1 passive point"],
    },
    {
      zone: "The Riverways",
      act: 6,
      recommendedLevel: 46,
      minLevel: 40,
      objective: "Kill Ryslatha in the Wetlands (The Puppet Mistress)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["The Puppet Mistress: +1 passive point"],
    },
    {
      zone: "The Karui Fortress",
      act: 6,
      recommendedLevel: 46,
      objective: "Kill Tukohama (The Father of War)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["The Father of War: +1 passive point"],
    },
    {
      zone: "The Brine King's Reef",
      act: 6,
      recommendedLevel: 47,
      objective: "Kill The Brine King",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Pantheon unlocked"],
    },

    {
      zone: "The Ashen Fields",
      act: 7,
      recommendedLevel: 48,
      objective: "Kill Ralakesh (The Master of a Million Faces)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["The Master of a Million Faces: +1 passive point"],
    },
    {
      zone: "The Dread Thicket",
      act: 7,
      recommendedLevel: 49,
      objective: "Kill Gruthkul (Queen of Despair)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Queen of Despair: +1 passive point"],
    },
    {
      zone: "The Causeway",
      act: 7,
      recommendedLevel: 50,
      objective: "Take Kishara's Star → The Vaal City",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Kishara's Star: +1 passive point"],
    },
    {
      zone: "The Temple of Decay Level 2",
      act: 7,
      recommendedLevel: 51,
      objective: "Kill Arakaali",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },

    {
      zone: "The Sarn Ramparts",
      act: 8,
      recommendedLevel: 52,
      objective: "Enter The Sarn Encampment; kill Doedre in Doedre's Cesspool",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The High Gardens",
      act: 8,
      recommendedLevel: 53,
      objective: "Kill Yugul (Reflection of Terror)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Reflection of Terror: +1 passive point"],
    },
    {
      zone: "The Quay",
      act: 8,
      recommendedLevel: 54,
      objective: "Kill Tolman (Love is Dead)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Love is Dead: +1 passive point"],
    },
    {
      zone: "The Grain Gate",
      act: 8,
      recommendedLevel: 54,
      objective: "Kill the Gemling Legion",
      gemPickups: [],
      skillPoints: 1,
      tips: ["The Gemling Legion: +1 passive point"],
    },
    {
      zone: "Harbour Bridge",
      act: 8,
      recommendedLevel: 55,
      objective: "Kill Lunaris & Solaris",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },

    {
      zone: "The Blood Aqueduct",
      act: 9,
      recommendedLevel: 57,
      objective: "Farm to ~61+ if needed",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Best leveling zone in the game — Humility card drops here"],
    },
    {
      zone: "The Vastiri Desert",
      act: 9,
      recommendedLevel: 58,
      objective: "The Oasis → kill Shakari (Queen of the Sands)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Queen of the Sands: +1 passive point"],
    },
    {
      zone: "The Quarry",
      act: 9,
      recommendedLevel: 60,
      objective: "Shrine of the Winds → kill Garukhan (The Ruler of Highgate)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["The Ruler of Highgate: +1 passive point"],
    },
    {
      zone: "The Rotting Core",
      act: 9,
      recommendedLevel: 61,
      objective: "Kill the Depraved Trinity",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },

    {
      zone: "The Control Blocks",
      act: 10,
      recommendedLevel: 62,
      minLevel: 58,
      objective: "Kill Vilenta (Vilenta's Vengeance)",
      gemPickups: [],
      skillPoints: 1,
      tips: ["Vilenta's Vengeance: +1 passive point"],
    },
    {
      zone: "The Feeding Trough",
      act: 10,
      recommendedLevel: 63,
      objective: "Kill Kitava (An End to Hunger)",
      gemPickups: [],
      skillPoints: 2,
      tips: ["Another -30% all resistances! Cap resists before maps."],
    },
  ],
};

/**
 * PoE2 leveling guide — Acts 1 through 4. Zones and bosses from maxroll's
 * campaign walkthrough and game8's act list (2026-09-02). Quest rewards
 * granting passive points give 2 each. 1.0 adds Acts 5-6 and removes the
 * Interludes; Acts 5-6 steps are still to be added (see the note at the end
 * of the step list). Acts 1-4 have NOT been re-verified against 1.0, which
 * moved some Interlude rewards into the campaign.
 */
export const POE2_LEVELING: LevelingGuide = {
  game: "poe2",
  steps: [
    // Act 1
    {
      zone: "The Riverbank",
      act: 1,
      recommendedLevel: 1,
      objective: "Kill The Bloated Miller → Clearfell",
      gemPickups: ["Starting skill gem"],
      skillPoints: 0,
      tips: ["Explore for gold and gear"],
    },
    {
      zone: "Clearfell",
      act: 1,
      recommendedLevel: 2,
      objective: "Find Clearfell Encampment (Beira of the Rotten Pack is optional)",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Open layout, follow the road"],
    },
    {
      zone: "The Mud Burrow",
      act: 1,
      recommendedLevel: 3,
      objective: "Kill The Devourer (optional)",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Grelwood",
      act: 1,
      recommendedLevel: 5,
      objective: "Find The Red Vale; Areagne and Brambleghast are optional",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Red Vale",
      act: 1,
      recommendedLevel: 6,
      objective: "Collect the three Runes, kill The Rust King",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Runes open the Obelisks of Rust"],
    },
    {
      zone: "The Grim Tangle",
      act: 1,
      recommendedLevel: 7,
      objective: "Kill Ervig (optional) → Cemetery of the Eternals",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Cemetery of the Eternals",
      act: 1,
      recommendedLevel: 8,
      objective:
        "Kill Lachlann; Tomb of the Consort (Asinia) and Mausoleum of the Praetor (Draven)",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Hunting Grounds",
      act: 1,
      recommendedLevel: 10,
      objective: "Kill The Crowbell; Trail of Corruption",
      gemPickups: [],
      skillPoints: 2,
      tips: ["+2 passive points"],
    },
    {
      zone: "Freythorn",
      act: 1,
      recommendedLevel: 11,
      objective: "Kill The King in the Mists (optional)",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Ogham Farmlands",
      act: 1,
      recommendedLevel: 11,
      objective: "Find Una's Lute (optional)",
      gemPickups: [],
      skillPoints: 2,
      tips: ["+2 passive points"],
    },
    {
      zone: "Ogham Village",
      act: 1,
      recommendedLevel: 12,
      objective: "Kill The Executioner",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Manor Ramparts",
      act: 1,
      recommendedLevel: 13,
      objective: "Progress to Ogham Manor",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Ogham Manor",
      act: 1,
      recommendedLevel: 14,
      objective: "Kill Count Geonor",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Multi-phase fight — cold resistance helps"],
    },

    // Act 2
    {
      zone: "Vastiri Outskirts",
      act: 2,
      recommendedLevel: 15,
      objective: "Kill Rathbreaker → The Ardura Caravan",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Mawdun Quarry",
      act: 2,
      recommendedLevel: 16,
      objective: "Navigate to Mawdun Mine",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Mawdun Mine",
      act: 2,
      recommendedLevel: 17,
      objective: "Kill Rudja, the Dread Engineer",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Halani Gates",
      act: 2,
      recommendedLevel: 18,
      objective: "Kill Jamanra, the Risen King",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Traitor's Passage",
      act: 2,
      recommendedLevel: 19,
      objective: "Kill Balbala (optional) → Keth",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Keth",
      act: 2,
      recommendedLevel: 21,
      objective: "Kill Kabala, Constrictor Queen (optional)",
      gemPickups: [],
      skillPoints: 2,
      tips: ["+2 passive points"],
    },
    {
      zone: "The Lost City",
      act: 2,
      recommendedLevel: 22,
      objective: "Navigate to Buried Shrines",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Buried Shrines",
      act: 2,
      recommendedLevel: 23,
      objective: "Kill Azarian, The Forsaken Son",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Mastodon Badlands",
      act: 2,
      recommendedLevel: 19,
      objective: "Navigate to The Bone Pits",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Bone Pits",
      act: 2,
      recommendedLevel: 20,
      objective: "Kill Iktab, the Deathlord and Ekbab",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Valley of the Titans",
      act: 2,
      recommendedLevel: 23,
      objective: "Activate the Ancient Seals → The Titan Grotto",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Titan Grotto",
      act: 2,
      recommendedLevel: 24,
      objective: "Kill Zalmarath, the Colossus",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Deshar",
      act: 2,
      recommendedLevel: 25,
      objective: "Navigate to Path of Mourning",
      gemPickups: [],
      skillPoints: 2,
      tips: ["+2 passive points"],
    },
    {
      zone: "Path of Mourning",
      act: 2,
      recommendedLevel: 26,
      objective: "Navigate to The Spires of Deshar",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Spires of Deshar",
      act: 2,
      recommendedLevel: 27,
      objective: "Kill Tor Gul, the Defiler",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Dreadnought",
      act: 2,
      recommendedLevel: 28,
      objective: "Kill Jamanra, the Abomination",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Trial of the Sekhemas (first ascendancy) is available from Act 2"],
    },

    // Act 3
    {
      zone: "Sandswept Marsh",
      act: 3,
      recommendedLevel: 30,
      objective: "Cross the marsh → Ziggurat Encampment",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Jungle Ruins",
      act: 3,
      recommendedLevel: 31,
      objective: "Navigate to Infested Barrens (The Venom Crypts is a side area)",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Venom Crypts",
      act: 3,
      recommendedLevel: 31,
      objective: "Collect Corpse-snake Venom",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Infested Barrens",
      act: 3,
      recommendedLevel: 32,
      objective: "Navigate to Chimeral Wetlands",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Chimeral Wetlands",
      act: 3,
      recommendedLevel: 33,
      objective: "Kill Xyclucian, the Chimera",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Jiquani's Machinarium",
      act: 3,
      recommendedLevel: 34,
      objective: "Solve the Soul Core puzzles → Jiquani's Sanctum",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Jiquani's Sanctum",
      act: 3,
      recommendedLevel: 35,
      objective: "Kill Zicoatl, Warden of the Core",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Matlan Waterways",
      act: 3,
      recommendedLevel: 36,
      objective: "Drain the water sections",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Azak Bog",
      act: 3,
      recommendedLevel: 36,
      objective: "Kill Ignagduk, the Bog Witch (optional)",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Drowned City",
      act: 3,
      recommendedLevel: 37,
      objective: "Navigate to Apex of Filth (The Molten Vault / Mektul is optional)",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Apex of Filth",
      act: 3,
      recommendedLevel: 38,
      objective: "Kill the Queen of Filth",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Temple of Kopec",
      act: 3,
      recommendedLevel: 39,
      objective: "Kill Ketzuli, High Priest of the Sun",
      gemPickups: [],
      skillPoints: 0,
      tips: ["Temple of Chaos (second ascendancy) is nearby"],
    },
    {
      zone: "Utzaal",
      act: 3,
      recommendedLevel: 40,
      objective: "Kill Viper Napuatzi",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Aggorat",
      act: 3,
      recommendedLevel: 41,
      objective: "Sacrificial Heart → The Black Chambers",
      gemPickups: [],
      skillPoints: 2,
      tips: ["+2 passive points"],
    },
    {
      zone: "The Black Chambers",
      act: 3,
      recommendedLevel: 42,
      objective: "Kill Doryani, Royal Thaumaturge",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },

    // Act 4 — islands can be done in any order from Kingsmarch
    {
      zone: "Kingsmarch",
      act: 4,
      recommendedLevel: 42,
      objective: "Port hub — sail to the islands in any order",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Isle of Kin",
      act: 4,
      recommendedLevel: 43,
      objective: "Navigate to Volcanic Warrens",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Volcanic Warrens",
      act: 4,
      recommendedLevel: 44,
      objective: "Kill Krutog, Lord of Kin",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Kedge Bay",
      act: 4,
      recommendedLevel: 44,
      objective: "Navigate to Journey's End",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Journey's End",
      act: 4,
      recommendedLevel: 45,
      objective: "Kill Captain Hartlin and Omniphobia",
      gemPickups: [],
      skillPoints: 2,
      tips: ["+2 passive points"],
    },
    {
      zone: "Abandoned Prison",
      act: 4,
      recommendedLevel: 46,
      objective: "Navigate to Solitary Confinement",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Solitary Confinement",
      act: 4,
      recommendedLevel: 46,
      objective: "Kill The Prisoner",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Whakapanu Island",
      act: 4,
      recommendedLevel: 47,
      objective: "Navigate to Singing Caverns",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Singing Caverns",
      act: 4,
      recommendedLevel: 47,
      objective: "Kill Diamora, Song of Death",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Shrike Island",
      act: 4,
      recommendedLevel: 48,
      objective: "Kill the Scourge of the Skies",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Eye of Hinekora",
      act: 4,
      recommendedLevel: 49,
      objective: "Complete the three tests",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Halls of the Dead",
      act: 4,
      recommendedLevel: 50,
      objective: "Kill Yama, the White",
      gemPickups: [],
      skillPoints: 2,
      tips: ["+2 passive points"],
    },
    {
      zone: "Arastas",
      act: 4,
      recommendedLevel: 50,
      objective: "Navigate to The Excavation",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "The Excavation",
      act: 4,
      recommendedLevel: 51,
      objective: "Kill Benedictus, First Herald",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Ngakanu",
      act: 4,
      recommendedLevel: 51,
      objective: "Navigate to Heart of the Tribe",
      gemPickups: [],
      skillPoints: 0,
      tips: [],
    },
    {
      zone: "Heart of the Tribe",
      act: 4,
      recommendedLevel: 52,
      objective: "Kill Tavakai, the Chieftain",
      gemPickups: [],
      skillPoints: 0,
      tips: ["1.0: Act 5 (Oriath) follows — not in this guide yet"],
    },
    // 1.0 (2026-12-11) removes the Interludes and adds Acts 5 (Oriath) and
    // 6. Their zone list wasn't public when this was written, so they have
    // no steps yet; the campaign timer still splits them, because it reads
    // the act from the area id in Client.txt rather than from this list.
  ],
};

/** Get the leveling guide for a game */
export function getLevelingGuide(game: Game): LevelingGuide {
  return game === "poe1" ? POE1_LEVELING : POE2_LEVELING;
}

/**
 * Steps whose zone is this zone. An exact (case-insensitive) name wins over
 * a substring match so "The Sceptre of God" is not picked for "The Upper
 * Sceptre of God".
 */
function matchingSteps(guide: LevelingGuide, zoneName: string): LevelingStep[] {
  const lower = zoneName.toLowerCase();
  const exact = guide.steps.filter((s) => s.zone.toLowerCase() === lower);
  if (exact.length > 0) return exact;
  return guide.steps.filter((s) => lower.includes(s.zone.toLowerCase()));
}

/**
 * Find the current step for a zone. When the campaign reuses a zone name
 * (The Twilight Strand in Act 1 and Act 6), `charLevel` picks the latest
 * occurrence the character has reached via `minLevel`; without a level the
 * first occurrence is returned.
 */
export function findCurrentStep(
  guide: LevelingGuide,
  zoneName: string,
  charLevel?: number | null
): LevelingStep | null {
  const matches = matchingSteps(guide, zoneName);
  if (matches.length === 0) return null;
  if (charLevel == null) return matches[0];
  let best = matches[0];
  for (const step of matches) {
    if ((step.minLevel ?? 0) <= charLevel) best = step;
  }
  return best;
}

/** Get the step after the current one for a zone */
export function getNextStep(
  guide: LevelingGuide,
  zoneName: string,
  charLevel?: number | null
): LevelingStep | null {
  const current = findCurrentStep(guide, zoneName, charLevel);
  if (!current) return null;
  const idx = guide.steps.indexOf(current);
  return idx >= 0 && idx < guide.steps.length - 1 ? guide.steps[idx + 1] : null;
}
