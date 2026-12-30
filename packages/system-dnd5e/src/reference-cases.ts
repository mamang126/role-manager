/*
 * Reference characters (F3-3): one per class at level 1, computed BY HAND from the imported
 * manual, written before the engine existed. If the engine disagrees, the manual decides:
 * never change a number here just to make a test pass.
 *
 * Common to all (rule «crear-tu-personaje»): modifier from the table «Puntuaciones de
 * característica y modificadores», proficiency bonus +2, saving throw and skill = modifier
 * (+2 if proficient), passive Perception = 10 + Perception, attack = modifier + 2, damage =
 * weapon die + the same modifier, spell DC = 8 + modifier + 2, spell attack = modifier + 2.
 * Base scores are the row of «Conjunto estándar por clase».
 *
 * Columns: abilities and saves are STR DEX CON INT WIS CHA. Skills are in the order of
 * `SKILL_ORDER`.
 */

export const SKILL_ORDER = [
  "acrobatics",
  "animal-handling",
  "arcana",
  "athletics",
  "deception",
  "history",
  "insight",
  "intimidation",
  "investigation",
  "medicine",
  "nature",
  "perception",
  "performance",
  "persuasion",
  "religion",
  "sleight-of-hand",
  "stealth",
  "survival",
] as const;

export interface ReferenceCase {
  classId: string;
  /** Input of `choicesSchema`. */
  choices: Record<string, unknown>;
  expect: {
    scores: number[];
    saves: number[];
    skills: number[];
    armorClass: number;
    hitPoints: number;
    initiative: number;
    speed: number;
    passive: number;
    /** Attack ID → attack bonus and damage. */
    attacks: Record<string, [number, string]>;
    spells?: {
      saveDc: number;
      attack: number;
      slots: number;
      /** Cantrips and level 1 spells the sheet must list, from any source. */
      cantrips: string[];
      prepared: string[];
    };
    /** Limited resources → maximum uses. */
    uses: Record<string, number>;
  };
}

const languages = ["elfo", "enano"];
const equipment = { classEquipment: "A", backgroundEquipment: "A" };

export const REFERENCE_CASES: ReferenceCase[] = [
  {
    // class/barbarian, background/soldier (+2 STR, +1 CON), species/goliath.
    classId: "barbarian",
    choices: {
      classId: "barbarian",
      backgroundId: "soldier",
      speciesId: "goliath",
      species: { lineage: "fires-burn" },
      abilities: {
        method: "standard",
        base: { str: 15, dex: 13, con: 14, int: 10, wis: 12, cha: 8 },
        bonus: { str: 2, con: 1 },
      },
      classSkills: ["perception", "survival"],
      weaponMastery: ["greataxe", "handaxe"],
      backgroundTool: "dados",
      languages,
      ...equipment,
    },
    expect: {
      scores: [17, 13, 15, 10, 12, 8],
      // Saves: STR and CON proficient.
      saves: [5, 1, 4, 0, 1, -1],
      // Soldier: athletics, intimidation.
      skills: [1, 1, 0, 5, -1, 0, 1, 1, 0, 1, 0, 3, -1, -1, 0, 1, 1, 3],
      // class/barbarian «Defensa sin armadura»: 10 + DEX 1 + CON 2.
      armorClass: 13,
      // 12 + CON 2.
      hitPoints: 14,
      initiative: 1,
      // species/goliath.
      speed: 10.5,
      passive: 13,
      attacks: {
        greataxe: [5, "1d12+3"],
        handaxe: [5, "1d6+3"],
        spear: [5, "1d6+3"],
        shortbow: [3, "1d6+1"],
        // term/ataque-sin-armas: 1 + STR.
        unarmed: [5, "4"],
      },
      // Table «Rasgos de bárbaro»: 2 rages. Giant ancestry: proficiency bonus.
      uses: { rage: 2, "giant-ancestry": 2 },
    },
  },
  {
    // class/bard, background/acolyte (+2 CHA, +1 WIS), species/human with feat/skilled.
    classId: "bard",
    choices: {
      classId: "bard",
      backgroundId: "acolyte",
      speciesId: "human",
      species: {
        size: "medium",
        skill: "perception",
        originFeat: "skilled",
        originFeatChoice: {
          proficiencies: ["stealth", "investigation", "history"],
        },
      },
      abilities: {
        method: "standard",
        base: { str: 8, dex: 14, con: 12, int: 13, wis: 10, cha: 15 },
        bonus: { cha: 2, wis: 1 },
      },
      backgroundFeat: {
        list: "cleric",
        ability: "wis",
        cantrips: ["guidance", "sacred-flame"],
        spell: "bless",
      },
      classSkills: ["performance", "persuasion", "deception"],
      classTools: ["laud", "flauta", "tambor"],
      cantrips: ["vicious-mockery", "dancing-lights"],
      spells: [
        "charm-person",
        "healing-word",
        "color-spray",
        "dissonant-whispers",
      ],
      languages,
      ...equipment,
    },
    expect: {
      scores: [8, 14, 12, 13, 11, 17],
      saves: [-1, 4, 1, 1, 0, 5],
      skills: [2, 0, 1, -1, 5, 3, 2, 3, 3, 0, 1, 2, 5, 5, 3, 2, 4, 0],
      // equipment/leather-armor: 11 + DEX 2.
      armorClass: 13,
      hitPoints: 9,
      initiative: 2,
      speed: 9,
      passive: 12,
      attacks: { dagger: [4, "1d4+2"], unarmed: [1, "0"] },
      spells: {
        saveDc: 13,
        attack: 5,
        slots: 2,
        cantrips: [
          "vicious-mockery",
          "dancing-lights",
          "guidance",
          "sacred-flame",
        ],
        prepared: [
          "charm-person",
          "healing-word",
          "color-spray",
          "dissonant-whispers",
          "bless",
        ],
      },
      // «Inspiración bárdica»: CHA modifier uses. Magic Initiate: once per long rest.
      // Human «Ingenioso» grants inspiration, which is not a counter.
      uses: { "bardic-inspiration": 3, "magic-initiate-bless": 1 },
    },
  },
  {
    // class/cleric (protector), background/acolyte (+2 WIS, +1 CHA), species/dwarf.
    classId: "cleric",
    choices: {
      classId: "cleric",
      backgroundId: "acolyte",
      speciesId: "dwarf",
      abilities: {
        method: "standard",
        base: { str: 14, dex: 8, con: 13, int: 10, wis: 15, cha: 12 },
        bonus: { wis: 2, cha: 1 },
      },
      backgroundFeat: {
        list: "cleric",
        ability: "wis",
        cantrips: ["light", "spare-the-dying"],
        spell: "healing-word",
      },
      order: "protector",
      classSkills: ["history", "medicine"],
      cantrips: ["guidance", "sacred-flame", "thaumaturgy"],
      spells: ["bless", "cure-wounds", "shield-of-faith", "guiding-bolt"],
      languages,
      ...equipment,
    },
    expect: {
      scores: [14, 8, 13, 10, 17, 13],
      saves: [2, -1, 1, 0, 5, 3],
      skills: [-1, 3, 0, 2, 1, 2, 5, 1, 0, 5, 0, 3, 1, 1, 2, -1, -1, 3],
      // Chain shirt 13 + DEX -1, shield +2.
      armorClass: 14,
      // 8 + CON 1 + 1 («Fortaleza enana»).
      hitPoints: 10,
      initiative: -1,
      speed: 9,
      passive: 13,
      attacks: { mace: [4, "1d6+2"], unarmed: [4, "3"] },
      spells: {
        saveDc: 13,
        attack: 5,
        slots: 2,
        cantrips: [
          "guidance",
          "sacred-flame",
          "thaumaturgy",
          "light",
          "spare-the-dying",
        ],
        prepared: [
          "bless",
          "cure-wounds",
          "shield-of-faith",
          "guiding-bolt",
          "healing-word",
        ],
      },
      // «Afinidad con la piedra»: proficiency bonus.
      uses: { stonecunning: 2, "magic-initiate-healing-word": 1 },
    },
  },
  {
    // class/druid (naturalist), background/sage (+2 WIS, +1 CON), species/elf (wood).
    classId: "druid",
    choices: {
      classId: "druid",
      backgroundId: "sage",
      speciesId: "elf",
      species: {
        lineage: "elfo-de-los-bosques",
        ability: "wis",
        skill: "perception",
      },
      abilities: {
        method: "standard",
        base: { str: 8, dex: 12, con: 14, int: 13, wis: 15, cha: 10 },
        bonus: { wis: 2, con: 1 },
      },
      backgroundFeat: {
        list: "wizard",
        ability: "int",
        cantrips: ["mage-hand", "light"],
        spell: "shield",
      },
      order: "naturalist",
      classSkills: ["animal-handling", "medicine"],
      cantrips: ["produce-flame", "guidance", "mending"],
      spells: [
        "cure-wounds",
        "animal-friendship",
        "faerie-fire",
        "thunderwave",
      ],
      languages,
      ...equipment,
    },
    expect: {
      scores: [8, 12, 15, 13, 17, 10],
      saves: [-1, 1, 2, 3, 5, 0],
      // «Naturalista»: arcana and nature add the WIS modifier (3).
      skills: [1, 5, 6, -1, 0, 3, 3, 0, 1, 5, 4, 5, 0, 0, 1, 1, 1, 3],
      // Leather 11 + DEX 1, shield +2.
      armorClass: 14,
      hitPoints: 10,
      initiative: 1,
      // «Elfo de los bosques».
      speed: 10.5,
      passive: 15,
      attacks: {
        sickle: [1, "1d4-1"],
        quarterstaff: [1, "1d6-1"],
        unarmed: [1, "0"],
      },
      spells: {
        saveDc: 13,
        attack: 5,
        slots: 2,
        cantrips: [
          "produce-flame",
          "guidance",
          "mending",
          "druidcraft",
          "mage-hand",
          "light",
        ],
        prepared: [
          "cure-wounds",
          "animal-friendship",
          "faerie-fire",
          "thunderwave",
          "speak-with-animals",
          "shield",
        ],
      },
      uses: { "magic-initiate-shield": 1 },
    },
  },
  {
    // class/fighter (feat/defense), background/soldier (+2 STR, +1 CON), species/orc.
    classId: "fighter",
    choices: {
      classId: "fighter",
      backgroundId: "soldier",
      speciesId: "orc",
      abilities: {
        method: "standard",
        base: { str: 15, dex: 14, con: 13, int: 8, wis: 10, cha: 12 },
        bonus: { str: 2, con: 1 },
      },
      fightingStyle: "defense",
      classSkills: ["perception", "survival"],
      weaponMastery: ["greatsword", "flail", "javelin"],
      backgroundTool: "naipes",
      languages,
      ...equipment,
    },
    expect: {
      scores: [17, 14, 14, 8, 10, 12],
      saves: [5, 2, 4, -1, 0, 1],
      skills: [2, 0, -1, 5, 1, -1, 0, 3, -1, 0, -1, 2, 1, 1, -1, 2, 2, 2],
      // Chain mail 16 + 1 (feat/defense).
      armorClass: 17,
      hitPoints: 12,
      initiative: 2,
      speed: 9,
      passive: 12,
      attacks: {
        greatsword: [5, "2d6+3"],
        flail: [5, "1d8+3"],
        javelin: [5, "1d6+3"],
        spear: [5, "1d6+3"],
        shortbow: [4, "1d6+2"],
        unarmed: [5, "4"],
      },
      // Table «Rasgos de guerrero»: 2 uses of «Tomar aliento». Orc: adrenaline and endurance.
      uses: {
        "second-wind": 2,
        "adrenaline-rush": 2,
        "relentless-endurance": 1,
      },
    },
  },
  {
    // class/monk, background/criminal (+2 DEX, +1 CON; feat/alert), species/halfling.
    classId: "monk",
    choices: {
      classId: "monk",
      backgroundId: "criminal",
      speciesId: "halfling",
      abilities: {
        method: "standard",
        base: { str: 12, dex: 15, con: 13, int: 10, wis: 14, cha: 8 },
        bonus: { dex: 2, con: 1 },
      },
      classSkills: ["acrobatics", "insight"],
      classTools: ["flauta"],
      languages,
      ...equipment,
    },
    expect: {
      scores: [12, 17, 14, 10, 14, 8],
      saves: [3, 5, 2, 0, 2, -1],
      skills: [5, 2, 0, 1, -1, 0, 4, -1, 0, 2, 0, 2, -1, -1, 0, 5, 5, 2],
      // class/monk «Defensa sin armadura»: 10 + DEX 3 + WIS 2.
      armorClass: 15,
      hitPoints: 10,
      // DEX 3 + 2 (feat/alert).
      initiative: 5,
      speed: 9,
      passive: 12,
      // «Artes marciales»: DEX may replace STR and 1d6 may replace the damage die.
      attacks: {
        spear: [5, "1d6+3"],
        dagger: [5, "1d6+3"],
        unarmed: [5, "1d6+3"],
      },
      uses: {},
    },
  },
  {
    // class/paladin, background/soldier (+2 STR, +1 CON), species/dragonborn (red).
    classId: "paladin",
    choices: {
      classId: "paladin",
      backgroundId: "soldier",
      speciesId: "dragonborn",
      species: { lineage: "rojo" },
      abilities: {
        method: "standard",
        base: { str: 15, dex: 10, con: 13, int: 8, wis: 12, cha: 14 },
        bonus: { str: 2, con: 1 },
      },
      classSkills: ["persuasion", "religion"],
      weaponMastery: ["longsword", "javelin"],
      backgroundTool: "dados",
      spells: ["searing-smite", "heroism"],
      languages,
      ...equipment,
    },
    expect: {
      scores: [17, 10, 14, 8, 12, 14],
      saves: [3, 0, 2, -1, 3, 4],
      skills: [0, 1, -1, 5, 2, -1, 1, 4, -1, 1, -1, 1, 2, 4, 1, 0, 0, 1],
      // Chain mail 16, shield +2.
      armorClass: 18,
      hitPoints: 12,
      initiative: 0,
      speed: 9,
      passive: 11,
      attacks: {
        longsword: [5, "1d8+3"],
        javelin: [5, "1d6+3"],
        spear: [5, "1d6+3"],
        shortbow: [2, "1d6"],
        unarmed: [5, "4"],
      },
      spells: {
        saveDc: 12,
        attack: 4,
        slots: 2,
        cantrips: [],
        prepared: ["searing-smite", "heroism"],
      },
      // «Imponer las manos»: 5 × level. Breath weapon: proficiency bonus.
      uses: { "lay-on-hands": 5, "breath-weapon": 2 },
    },
  },
  {
    // class/ranger, background/criminal (+2 DEX, +1 CON; feat/alert), species/gnome (forest).
    classId: "ranger",
    choices: {
      classId: "ranger",
      backgroundId: "criminal",
      speciesId: "gnome",
      species: { lineage: "forest-gnome", ability: "wis" },
      abilities: {
        method: "standard",
        base: { str: 12, dex: 15, con: 13, int: 8, wis: 14, cha: 10 },
        bonus: { dex: 2, con: 1 },
      },
      classSkills: ["survival", "perception", "animal-handling"],
      weaponMastery: ["longbow", "shortsword"],
      spells: ["cure-wounds", "ensnaring-strike"],
      languages,
      ...equipment,
    },
    expect: {
      scores: [12, 17, 14, 8, 14, 10],
      saves: [3, 5, 2, -1, 2, 0],
      skills: [3, 4, -1, 1, 0, -1, 2, 0, -1, 2, -1, 4, 0, 0, -1, 5, 5, 4],
      // Studded leather 12 + DEX 3.
      armorClass: 15,
      hitPoints: 12,
      initiative: 5,
      speed: 9,
      passive: 14,
      attacks: {
        scimitar: [5, "1d6+3"],
        shortsword: [5, "1d6+3"],
        longbow: [5, "1d8+3"],
        dagger: [5, "1d4+3"],
        unarmed: [3, "2"],
      },
      spells: {
        saveDc: 12,
        attack: 4,
        slots: 2,
        cantrips: ["minor-illusion"],
        // «Enemigo predilecto»: hunter's mark always prepared.
        prepared: [
          "cure-wounds",
          "ensnaring-strike",
          "hunters-mark",
          "speak-with-animals",
        ],
      },
      uses: { "favored-enemy": 2, "speak-with-animals": 2 },
    },
  },
  {
    // class/rogue, background/criminal (+2 DEX, +1 INT; feat/alert), species/elf (drow).
    classId: "rogue",
    choices: {
      classId: "rogue",
      backgroundId: "criminal",
      speciesId: "elf",
      species: { lineage: "drow", ability: "cha", skill: "insight" },
      abilities: {
        method: "standard",
        base: { str: 12, dex: 15, con: 13, int: 14, wis: 10, cha: 8 },
        bonus: { dex: 2, int: 1 },
      },
      classSkills: ["perception", "investigation", "deception", "acrobatics"],
      expertise: ["sleight-of-hand", "stealth"],
      weaponMastery: ["dagger", "shortbow"],
      extraLanguage: "gnomo",
      languages,
      ...equipment,
    },
    expect: {
      scores: [12, 17, 13, 15, 10, 8],
      saves: [1, 5, 1, 4, 0, -1],
      // Expertise doubles the proficiency bonus: 3 + 4.
      skills: [5, 0, 2, 1, 1, 2, 2, -1, 4, 0, 2, 2, -1, -1, 2, 7, 7, 0],
      // Leather 11 + DEX 3.
      armorClass: 14,
      hitPoints: 9,
      initiative: 5,
      speed: 9,
      passive: 12,
      attacks: {
        shortsword: [5, "1d6+3"],
        dagger: [5, "1d4+3"],
        shortbow: [5, "1d6+3"],
        unarmed: [3, "2"],
      },
      spells: {
        // Only the lineage cantrip, with CHA.
        saveDc: 9,
        attack: 1,
        slots: 0,
        cantrips: ["dancing-lights"],
        prepared: [],
      },
      uses: {},
    },
  },
  {
    // class/sorcerer, background/acolyte (+2 CHA, +1 WIS), species/tiefling (infernal).
    classId: "sorcerer",
    choices: {
      classId: "sorcerer",
      backgroundId: "acolyte",
      speciesId: "tiefling",
      species: { lineage: "infernal", ability: "cha", size: "medium" },
      abilities: {
        method: "standard",
        base: { str: 10, dex: 13, con: 14, int: 8, wis: 12, cha: 15 },
        bonus: { cha: 2, wis: 1 },
      },
      backgroundFeat: {
        list: "cleric",
        ability: "cha",
        cantrips: ["guidance", "sacred-flame"],
        spell: "bless",
      },
      classSkills: ["arcana", "deception"],
      cantrips: [
        "shocking-grasp",
        "sorcerous-burst",
        "light",
        "prestidigitation",
      ],
      spells: ["detect-magic", "burning-hands"],
      languages,
      ...equipment,
    },
    expect: {
      scores: [10, 13, 14, 8, 13, 17],
      saves: [0, 1, 4, -1, 1, 5],
      skills: [1, 1, 1, 0, 5, -1, 3, 3, -1, 1, -1, 1, 3, 3, 1, 1, 1, 1],
      armorClass: 11,
      hitPoints: 8,
      initiative: 1,
      speed: 9,
      passive: 11,
      attacks: {
        spear: [2, "1d6"],
        dagger: [3, "1d4+1"],
        unarmed: [2, "1"],
      },
      spells: {
        saveDc: 13,
        attack: 5,
        slots: 2,
        cantrips: [
          "shocking-grasp",
          "sorcerous-burst",
          "light",
          "prestidigitation",
          "fire-bolt",
          "thaumaturgy",
          "guidance",
          "sacred-flame",
        ],
        prepared: ["detect-magic", "burning-hands", "bless"],
      },
      // «Hechicería innata»: 2 uses.
      uses: { "innate-sorcery": 2, "magic-initiate-bless": 1 },
    },
  },
  {
    // class/warlock (armor of shadows), background/acolyte (+2 CHA, +1 INT), species/human.
    classId: "warlock",
    choices: {
      classId: "warlock",
      backgroundId: "acolyte",
      speciesId: "human",
      species: {
        size: "small",
        skill: "perception",
        originFeat: "alert",
      },
      abilities: {
        method: "standard",
        base: { str: 8, dex: 14, con: 13, int: 12, wis: 10, cha: 15 },
        bonus: { cha: 2, int: 1 },
      },
      backgroundFeat: {
        list: "cleric",
        ability: "cha",
        cantrips: ["guidance", "sacred-flame"],
        spell: "bless",
      },
      invocation: "armadura-de-sombras",
      classSkills: ["arcana", "history"],
      cantrips: ["eldritch-blast", "prestidigitation"],
      spells: ["charm-person", "hex"],
      languages,
      ...equipment,
    },
    expect: {
      scores: [8, 14, 13, 13, 10, 17],
      saves: [-1, 2, 1, 1, 2, 5],
      skills: [2, 0, 3, -1, 3, 3, 2, 3, 1, 0, 1, 2, 3, 3, 3, 2, 2, 0],
      armorClass: 13,
      hitPoints: 9,
      initiative: 4,
      speed: 9,
      passive: 12,
      attacks: {
        sickle: [1, "1d4-1"],
        dagger: [4, "1d4+2"],
        unarmed: [1, "0"],
      },
      spells: {
        saveDc: 13,
        attack: 5,
        slots: 1,
        cantrips: [
          "eldritch-blast",
          "prestidigitation",
          "guidance",
          "sacred-flame",
        ],
        prepared: ["charm-person", "hex", "bless"],
      },
      uses: { "magic-initiate-bless": 1 },
    },
  },
  {
    // class/wizard, background/sage (+2 INT, +1 CON), species/gnome (rock).
    classId: "wizard",
    choices: {
      classId: "wizard",
      backgroundId: "sage",
      speciesId: "gnome",
      species: { lineage: "rock-gnome", ability: "int" },
      abilities: {
        method: "standard",
        base: { str: 8, dex: 12, con: 13, int: 15, wis: 14, cha: 10 },
        bonus: { int: 2, con: 1 },
      },
      backgroundFeat: {
        list: "wizard",
        ability: "int",
        cantrips: ["fire-bolt", "shocking-grasp"],
        spell: "shield",
      },
      classSkills: ["investigation", "insight"],
      cantrips: ["light", "mage-hand", "ray-of-frost"],
      spellbook: [
        "mage-armor",
        "feather-fall",
        "detect-magic",
        "sleep",
        "thunderwave",
        "magic-missile",
      ],
      spells: ["mage-armor", "detect-magic", "sleep", "magic-missile"],
      languages,
      ...equipment,
    },
    expect: {
      scores: [8, 12, 14, 17, 14, 10],
      saves: [-1, 1, 2, 5, 4, 0],
      skills: [1, 2, 5, -1, 0, 5, 4, 0, 5, 2, 3, 2, 0, 0, 3, 1, 1, 2],
      armorClass: 11,
      hitPoints: 8,
      initiative: 1,
      speed: 9,
      passive: 12,
      attacks: {
        dagger: [3, "1d4+1"],
        quarterstaff: [1, "1d6-1"],
        unarmed: [1, "0"],
      },
      spells: {
        saveDc: 13,
        attack: 5,
        slots: 2,
        cantrips: [
          "light",
          "mage-hand",
          "ray-of-frost",
          "prestidigitation",
          "mending",
          "fire-bolt",
          "shocking-grasp",
        ],
        prepared: [
          "mage-armor",
          "detect-magic",
          "sleep",
          "magic-missile",
          "shield",
        ],
      },
      uses: { "arcane-recovery": 1, "magic-initiate-shield": 1 },
    },
  },
];
