import type { CharacterData } from "../character";
import type { Ability } from "../schemas";
import { entry, ownedFeats, type RulesData } from "./context";

export type SpellKind = "cantrip" | "prepared" | "book" | "at-will";

export interface SheetSpell {
  id: string;
  name: string;
  level: number;
  kind: SpellKind;
  ability: Ability;
  /** Where it comes from, as `type/id` of an entry, and its name. */
  from: { ref: string; name: string };
  /** Resource that lets it be cast once or more without a slot. */
  resource?: string;
  /** Can be cast as a ritual from the book (class/wizard «Adepto en rituales»). */
  ritual: boolean;
}

/**
 * Every spell of the sheet, from the class, the species, the feats and the invocation. The
 * first source of a spell wins; the validation reports the repeated picks.
 */
export function characterSpells(
  data: CharacterData,
  rules: RulesData,
): SheetSpell[] {
  const { choices } = data;
  const cls = entry(rules, "class", choices.classId);
  const classData = rules.creation.classes[choices.classId ?? ""];
  const species = entry(rules, "species", choices.speciesId);
  const result: SheetSpell[] = [];

  const add = (
    id: string,
    kind: SpellKind | "auto",
    ability: Ability,
    from: SheetSpell["from"],
    resource?: string,
  ) => {
    const spell = entry(rules, "spell", id);
    if (!spell || result.some((s) => s.id === id)) return;
    result.push({
      id,
      name: spell.name.es,
      level: spell.level,
      kind:
        kind === "auto" ? (spell.level === 0 ? "cantrip" : "prepared") : kind,
      ability,
      from,
      ...(resource ? { resource } : {}),
      ritual: spell.ritual,
    });
  };

  if (cls && classData?.spellAbility) {
    const ability = classData.spellAbility;
    const from = { ref: `class/${cls.id}`, name: cls.name.es };
    for (const id of choices.cantrips) add(id, "cantrip", ability, from);
    for (const id of choices.spells) add(id, "prepared", ability, from);
    for (const id of choices.spellbook) add(id, "book", ability, from);
    // class/druid «Druídico»; class/ranger «Enemigo predilecto».
    if (cls.id === "druid") {
      add("speak-with-animals", "prepared", ability, from);
    }
    if (cls.id === "ranger") {
      add("hunters-mark", "prepared", ability, from, "favored-enemy");
    }
    if (cls.id === "warlock") {
      // rule/armadura-de-sombras, rule/pacto-de-la-cadena, rule/pacto-del-grimorio.
      if (choices.invocation === "armadura-de-sombras") {
        add("mage-armor", "at-will", ability, from);
      }
      if (choices.invocation === "pacto-de-la-cadena") {
        add("find-familiar", "at-will", ability, from);
      }
      if (choices.invocation === "pacto-del-grimorio") {
        for (const id of choices.tome?.cantrips ?? []) {
          add(id, "cantrip", ability, from);
        }
        for (const id of choices.tome?.rituals ?? []) {
          add(id, "prepared", ability, from);
        }
      }
    }
  }

  if (species) {
    const from = { ref: `species/${species.id}`, name: species.name.es };
    const ability = choices.species.ability ?? "cha";
    const lineage = rules.creation.species[species.id]?.lineages.find(
      (l) => l.id === choices.species.lineage,
    );
    for (const id of lineage?.cantrips ?? []) add(id, "cantrip", ability, from);
    for (const id of lineage?.spells ?? []) {
      // species/gnome «Gnomo del bosque»: proficiency bonus uses without a slot.
      add(id, "prepared", ability, from, id);
    }
    // species/tiefling «Presencia de ultratumba».
    if (species.id === "tiefling" && lineage) {
      add("thaumaturgy", "cantrip", ability, from);
    }
  }

  for (const owned of ownedFeats(data, rules)) {
    const feat = entry(rules, "feat", owned.id);
    if (!feat || !owned.choice || owned.id !== "magic-initiate") continue;
    const ability = owned.choice.ability ?? "wis";
    const from = { ref: `feat/${feat.id}`, name: feat.name.es };
    for (const id of owned.choice.cantrips) add(id, "cantrip", ability, from);
    if (owned.choice.spell) {
      add(
        owned.choice.spell,
        "prepared",
        ability,
        from,
        `magic-initiate-${owned.choice.spell}`,
      );
    }
  }
  return result;
}
