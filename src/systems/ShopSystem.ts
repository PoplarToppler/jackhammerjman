import { NON_STARTER_JACKHAMMERS, JACKHAMMERS } from '../config/jackhammers';
import {
  getArmorUpgradePrice,
  getDamageUpgradePrice,
  SHOP_BONUS_SLOT_CHANCE,
} from '../config/lootTables';
import { MECHANIC_IDS, MECHANICS } from '../config/mechanics';
import type { MerchantState, ShopSlot } from '../config/types';
import type { GameState } from '../core/GameState';

const MERCHANT_NAMES = [
  'Sal "Rebar" Vance',
  'Marge the Foreman',
  'Dexter Bolt',
  'Tanya Torque',
  'Earl "Level 4" Gus',
];

let merchantCounter = 1;

/**
 * Generates merchant inventory following the exact MVP rules:
 * - Always stocks 1 Damage upgrade
 * - Always stocks 1 Armor upgrade
 * - 10% chance for a special bonus slot (jackhammer variant OR mechanic-changing upgrade)
 */
export function createMerchantState(state: GameState, rng: () => number = Math.random): MerchantState {
  const id = `merchant-${merchantCounter++}`;
  const name = MERCHANT_NAMES[Math.floor(rng() * MERCHANT_NAMES.length)];

  const damageGain = 4 + Math.floor((state.level - 1) * 0.5);
  const damagePrice = getDamageUpgradePrice(state.level, state.damageBonus);
  const armorPrice = getArmorUpgradePrice(state.level, state.armor);

  const slots: ShopSlot[] = [
    {
      id: `${id}-dmg`,
      kind: 'damage',
      title: `Carbide Tip (+${damageGain} DMG)`,
      description: 'Boosts jackhammer damage against both goblins and fallen concrete.',
      price: damagePrice,
      purchased: false,
      hexColor: '#f97316',
      icon: '⚡',
    },
    {
      id: `${id}-arm`,
      kind: 'armor',
      title: 'Kevlar Deck Vest (+1 Armor)',
      description: 'Increases hit-deflection chance against Garage Goblins.',
      price: armorPrice,
      purchased: false,
      hexColor: '#38bdf8',
      icon: '🛡️',
    },
  ];

  // Exact 10% chance for special bonus slot: jackhammer variant OR mechanic-changing upgrade
  if (rng() < SHOP_BONUS_SLOT_CHANCE) {
    const pickJackhammer = rng() < 0.5;
    if (pickJackhammer) {
      const unowned = NON_STARTER_JACKHAMMERS.filter((j) => !state.ownedJackhammers.includes(j));
      const pool = unowned.length > 0 ? unowned : NON_STARTER_JACKHAMMERS;
      const chosenId = pool[Math.floor(rng() * pool.length)];
      const spec = JACKHAMMERS[chosenId];
      slots.push({
        id: `${id}-bonus`,
        kind: 'jackhammer',
        title: spec.name,
        description: spec.description,
        price: spec.shopPrice,
        purchased: false,
        isBonus: true,
        jackhammerId: spec.id,
        hexColor: spec.hexColor,
        icon: '🛠️',
      });
    } else {
      const unowned = MECHANIC_IDS.filter((m) => !state.ownedMechanics.includes(m));
      const pool = unowned.length > 0 ? unowned : MECHANIC_IDS;
      const chosenId = pool[Math.floor(rng() * pool.length)];
      const spec = MECHANICS[chosenId];
      slots.push({
        id: `${id}-bonus`,
        kind: 'mechanic',
        title: spec.name,
        description: spec.description,
        price: spec.shopPrice,
        purchased: false,
        isBonus: true,
        mechanicId: spec.id,
        hexColor: spec.hexColor,
        icon: spec.icon,
      });
    }
  }

  return { id, name, slots };
}

export function purchaseShopSlot(
  state: GameState,
  merchant: MerchantState,
  slotId: string,
): { ok: boolean; reason?: string } {
  const slot = merchant.slots.find((s) => s.id === slotId);
  if (!slot) return { ok: false, reason: 'Item not found' };
  if (slot.purchased) return { ok: false, reason: 'Already purchased' };
  if (!state.spendGold(slot.price)) {
    state.pushToast('Not enough goblin gold!', 'danger');
    return { ok: false, reason: 'Not enough gold' };
  }

  slot.purchased = true;

  if (slot.kind === 'damage') {
    const gain = 4 + Math.floor((state.level - 1) * 0.5);
    state.addDamageBonus(gain);
    state.pushToast(`+${gain} Jackhammer DMG!`, 'gold');
  } else if (slot.kind === 'armor') {
    state.addArmor(1);
    state.pushToast('+1 Armor plating!', 'info');
  } else if (slot.kind === 'jackhammer' && slot.jackhammerId) {
    state.addJackhammer(slot.jackhammerId, true);
    state.pushToast(`Equipped ${JACKHAMMERS[slot.jackhammerId].name}!`, 'gold');
  } else if (slot.kind === 'mechanic' && slot.mechanicId) {
    const added = state.addMechanic(slot.mechanicId);
    state.pushToast(
      added
        ? `Unlocked ${MECHANICS[slot.mechanicId].name}!`
        : `Already active: ${MECHANICS[slot.mechanicId].name}`,
      'success',
    );
  }

  return { ok: true };
}
