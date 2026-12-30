import type { CharacterData, CharacterState, ItemState } from "../character";
import type { EquipmentOption } from "../creation-data";
import { entry, proficiencies, type RulesData } from "./context";

/** What the chosen starting equipment puts in the bag, with armor and shield worn. */
export function startingInventory(
  data: CharacterData,
  rules: RulesData,
): Pick<CharacterState, "inventory" | "coins"> {
  const { choices } = data;
  const options: (EquipmentOption | undefined)[] = [
    rules.creation.classes[choices.classId ?? ""]?.equipment.find(
      (o) => o.option === choices.classEquipment,
    ),
    rules.creation.backgrounds[choices.backgroundId ?? ""]?.equipment.find(
      (o) => o.option === choices.backgroundEquipment,
    ),
  ];
  const items: ItemState[] = [];
  const coins: CharacterState["coins"] = {};
  const add = (quantity: number, id?: string, name?: string) => {
    const same = items.find((i) => i.id === id && i.name === name);
    if (same) same.quantity += quantity;
    else {
      items.push({
        key: `item-${items.length + 1}`,
        ...(id ? { id } : {}),
        ...(name ? { name } : {}),
        quantity,
        equipped: false,
      });
    }
  };
  const { instruments, gamingSets } = rules.creation.tools;
  const variant = (id: string | undefined, quantity: number) => {
    if (!id) return;
    const instrument = instruments.find((i) => i.id === id);
    const game = gamingSets.find((i) => i.id === id);
    if (instrument) add(quantity, "musical-instrument", instrument.name.es);
    else if (game) add(quantity, "gaming-set", game.name.es);
    else add(quantity, id);
  };
  for (const option of options) {
    if (!option) continue;
    for (const item of option.items) {
      if ("id" in item) add(item.quantity, item.id);
      else if (item.choice === "gaming-set") {
        variant(choices.backgroundTool, item.quantity);
      } else variant(choices.classTools[0], item.quantity);
    }
    for (const [coin, amount] of Object.entries(option.coins)) {
      const key = coin as keyof CharacterState["coins"];
      coins[key] = (coins[key] ?? 0) + (amount ?? 0);
    }
  }
  // Wear the armor and the shield the character is trained with.
  const prof = proficiencies(data, rules);
  let worn = false;
  for (const item of items) {
    const armor = entry(rules, "equipment", item.id);
    if (armor?.kind !== "armor") continue;
    if (armor.category === "shield") {
      item.equipped = prof.armor.has("shield");
    } else if (!worn && prof.armor.has(armor.category)) {
      item.equipped = true;
      worn = true;
    }
  }
  return { inventory: items, coins };
}
