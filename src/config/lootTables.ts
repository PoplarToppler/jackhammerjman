import type { ArmorSpec, RubbleRevealKind } from './types';

export const RUBBLE_UNEARTH_ODDS: Array<{ kind: RubbleRevealKind; weight: number }> = [
  { kind: 'none', weight: 58 },
  { kind: 'gold', weight: 19 },
  { kind: 'person', weight: 8 },
  { kind: 'merchant', weight: 4.5 },
  { kind: 'armor', weight: 4 },
  { kind: 'jackhammer', weight: 3.5 },
  { kind: 'mechanic', weight: 3 },
];

export const ARMOR_LOOT_POOL: ArmorSpec[] = [
  {
    id: 'hard_hat',
    name: 'Reinforced Hard Hat',
    slot: 'armor',
    armorBonus: 1,
    description: 'Reduces incoming damage chance and adds +1 Armor plating.',
  },
  {
    id: 'kevlar_vest',
    name: 'Foreman Kevlar Vest',
    slot: 'armor',
    armorBonus: 1,
    description: 'Blocks hits periodically with +1 Armor.',
  },
  {
    id: 'rebar_bracers',
    name: 'Rebar Wrist Bracers',
    slot: 'armor',
    armorBonus: 1,
    description: 'Deflects goblin swipes (+1 Armor).',
  },
  {
    id: 'steel_apron',
    name: 'Welder Steel Apron',
    slot: 'armor',
    armorBonus: 2,
    description: 'Heavy-duty protection (+2 Armor).',
  },
];

export const SHOP_BONUS_SLOT_CHANCE = 0.1; // Exact MVP rule: 10% chance for bonus slot

export function getDamageUpgradePrice(level: number, currentDamageBonus: number): number {
  return 28 + level * 6 + Math.floor(currentDamageBonus * 1.4);
}

export function getArmorUpgradePrice(level: number, currentArmor: number): number {
  return 34 + level * 6 + currentArmor * 14;
}

export function getGoblinGoldDrop(level: number): number {
  const base = 5 + Math.floor(Math.random() * 5);
  return base + Math.floor((level - 1) * 1.5);
}

export function getCarGoldDrop(level: number, hasSalvageRig: boolean): number {
  const base = 42 + (level - 1) * 14 + Math.floor(Math.random() * 18);
  return hasSalvageRig ? Math.round(base * 1.65) : base;
}

export function getPersonRescueGold(level: number): number {
  return 16 + (level - 1) * 4;
}

export function rollRubbleReveal(rng: () => number = Math.random): RubbleRevealKind {
  const total = RUBBLE_UNEARTH_ODDS.reduce((sum, entry) => sum + entry.weight, 0);
  let pick = rng() * total;
  for (const entry of RUBBLE_UNEARTH_ODDS) {
    pick -= entry.weight;
    if (pick <= 0) return entry.kind;
  }
  return 'none';
}
