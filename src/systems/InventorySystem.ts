import {
  PLAYER_ATTACK_MOVE_MULT,
  PLAYER_BASE_PICKUP_RADIUS,
  PLAYER_MAGNET_PICKUP_RADIUS,
} from '../config/constants';
import { JACKHAMMERS } from '../config/jackhammers';
import type { JackhammerSpec } from '../config/types';
import type { GameState } from '../core/GameState';

export interface DerivedPlayerStats {
  jackhammer: JackhammerSpec;
  enemyDamage: number;
  tileDamage: number;
  pickupRadius: number;
  attackMoveMult: number;
  goblinKnockbackMult: number;
  hasSpallRicochet: boolean;
  hasSalvageRig: boolean;
  hasStructuralSense: boolean;
  hasSteelToeDash: boolean;
}

export function getDerivedPlayerStats(state: GameState): DerivedPlayerStats {
  const jackhammer = JACKHAMMERS[state.equippedJackhammerId];
  const hasDampeners = state.hasMechanic('vibration_dampeners');
  return {
    jackhammer,
    enemyDamage: jackhammer.enemyDamage + state.damageBonus,
    tileDamage: jackhammer.tileDamage + Math.round(state.damageBonus * 0.9),
    pickupRadius: state.hasMechanic('magnetic_boots')
      ? PLAYER_MAGNET_PICKUP_RADIUS
      : PLAYER_BASE_PICKUP_RADIUS,
    attackMoveMult: hasDampeners ? 1.0 : Math.min(jackhammer.moveSpeedMult, PLAYER_ATTACK_MOVE_MULT + 0.08),
    goblinKnockbackMult: hasDampeners ? 0.3 : 1.0,
    hasSpallRicochet: state.hasMechanic('spall_ricochet'),
    hasSalvageRig: state.hasMechanic('salvage_rig'),
    hasStructuralSense: state.hasMechanic('structural_sense'),
    hasSteelToeDash: state.hasMechanic('steel_toe_dash'),
  };
}
