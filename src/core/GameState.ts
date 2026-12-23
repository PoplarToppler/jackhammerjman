import {
  COLLAPSE_DAMAGE_ENABLED_FROM_LEVEL,
  PLAYER_MAX_HEARTS,
  PLAYER_START_HEARTS,
} from '../config/constants';
import { JACKHAMMERS } from '../config/jackhammers';
import { MECHANICS } from '../config/mechanics';
import type {
  ArmorSpec,
  GameSnapshot,
  HeirloomChoice,
  JackhammerId,
  MechanicId,
  RunStats,
} from '../config/types';
import { eventBus } from './EventBus';
import { MetaProgression } from './MetaProgression';

export class GameState {
  readonly meta = new MetaProgression();

  phase: GameSnapshot['phase'] = 'menu';
  level = 1;
  hearts = PLAYER_START_HEARTS;
  maxHearts = PLAYER_START_HEARTS;
  armor = 0;
  damageBonus = 0;
  gold = 0;
  cx5Freed = false;
  carsRemaining = 0;
  carsFreedThisLevel = 0;
  equippedJackhammerId: JackhammerId = 'standard';
  ownedJackhammers: JackhammerId[] = ['standard'];
  ownedMechanics: MechanicId[] = [];
  armorItems: ArmorSpec[] = [];
  dashReadyRatio = 1;
  interactPrompt: GameSnapshot['interactPrompt'] = { label: '', kind: 'none' };
  muted = false;
  touchControlsForced = false;

  stats: RunStats = this.emptyStats();
  private toastCounter = 0;
  private toast: GameSnapshot['toast'] = null;
  private toastTimer: number | null = null;
  private armorBlockAccum = 0;

  private emptyStats(): RunStats {
    return {
      level: 1,
      carsRescued: 0,
      cx5Rescued: 0,
      peopleRescued: 0,
      goblinsDefeated: 0,
      goldEarned: 0,
      tilesBroken: 0,
    };
  }

  startNewRun(): void {
    this.phase = 'playing';
    this.level = 1;
    this.hearts = PLAYER_START_HEARTS;
    this.maxHearts = PLAYER_START_HEARTS;
    this.armor = 0;
    this.damageBonus = 0;
    this.gold = 0;
    this.cx5Freed = false;
    this.carsRemaining = 0;
    this.carsFreedThisLevel = 0;
    this.ownedJackhammers = ['standard'];
    this.equippedJackhammerId = 'standard';
    this.ownedMechanics = [];
    this.armorItems = [];
    this.dashReadyRatio = 1;
    this.interactPrompt = { label: '', kind: 'none' };
    this.stats = this.emptyStats();
    this.armorBlockAccum = 0;

    // Apply kept Heirloom from previous run (if chosen)
    const heirloom = this.meta.getHeirloom();
    if (heirloom) {
      if (heirloom.kind === 'jackhammer') {
        const jId = heirloom.id as JackhammerId;
        this.addJackhammer(jId, true);
        this.pushToast(`Heirloom equipped: ${JACKHAMMERS[jId].name}`, 'gold');
      } else {
        const mId = heirloom.id as MechanicId;
        this.addMechanic(mId);
        this.pushToast(`Heirloom active: ${MECHANICS[mId].name}`, 'gold');
      }
    }
    this.emitChange();
  }

  advanceLevel(): void {
    this.level += 1;
    this.stats.level = this.level;
    this.cx5Freed = false;
    this.carsFreedThisLevel = 0;
    this.phase = 'playing';
    this.interactPrompt = { label: '', kind: 'none' };
    this.emitChange();
  }

  hasMechanic(id: MechanicId): boolean {
    return this.ownedMechanics.includes(id);
  }

  addJackhammer(id: JackhammerId, autoEquip = false): boolean {
    const isNew = !this.ownedJackhammers.includes(id);
    if (isNew) {
      this.ownedJackhammers.push(id);
    }
    if (autoEquip || isNew) {
      this.equippedJackhammerId = id;
    }
    this.emitChange();
    return isNew;
  }

  equipJackhammer(id: JackhammerId): void {
    if (!this.ownedJackhammers.includes(id)) return;
    this.equippedJackhammerId = id;
    this.emitChange();
  }

  addMechanic(id: MechanicId): boolean {
    if (this.ownedMechanics.includes(id)) return false;
    this.ownedMechanics.push(id);
    this.emitChange();
    return true;
  }

  addArmorItem(item: ArmorSpec): void {
    this.armorItems.push(item);
    this.armor += item.armorBonus;
    this.emitChange();
  }

  addDamageBonus(amount: number): void {
    this.damageBonus += amount;
    this.emitChange();
  }

  addArmor(amount: number): void {
    this.armor += amount;
    this.emitChange();
  }

  addGold(amount: number): void {
    if (amount <= 0) return;
    this.gold += amount;
    this.stats.goldEarned += amount;
    this.emitChange();
  }

  spendGold(amount: number): boolean {
    if (this.gold < amount) return false;
    this.gold -= amount;
    this.emitChange();
    return true;
  }

  grantExtraHeart(): 'max_up' | 'healed' | 'full' {
    if (this.maxHearts >= PLAYER_MAX_HEARTS) {
      if (this.hearts >= this.maxHearts) return 'full';
      this.hearts = Math.min(this.maxHearts, this.hearts + 1);
      this.emitChange();
      return 'healed';
    }
    this.maxHearts += 1;
    this.hearts = Math.min(this.maxHearts, this.hearts + 1);
    this.emitChange();
    return 'max_up';
  }

  healHeart(amount = 1): void {
    this.hearts = Math.min(this.maxHearts, this.hearts + amount);
    this.emitChange();
  }

  /**
   * Applies armor mitigation deterministically so every +1 Armor feels meaningful:
   * each armor point contributes deflect chance via a smooth accumulator (blocks ~1 hit out of every N).
   * Returns true if the hit was blocked by armor.
   */
  applyPlayerDamage(rawHearts = 1): { blocked: boolean; died: boolean } {
    if (this.armor > 0) {
      const deflectChance = Math.min(0.6, this.armor * 0.12);
      this.armorBlockAccum += deflectChance;
      if (this.armorBlockAccum >= 1) {
        this.armorBlockAccum -= 1;
        this.pushToast('ARMOR BLOCKED HIT!', 'info');
        return { blocked: true, died: false };
      }
    }
    this.hearts = Math.max(0, this.hearts - rawHearts);
    const died = this.hearts <= 0;
    if (died) {
      this.phase = 'game_over';
      this.meta.recordRunEnd(this.stats);
    }
    this.emitChange();
    return { blocked: false, died };
  }

  getKeepableHeirloomOptions(): HeirloomChoice[] {
    const options: HeirloomChoice[] = [];
    for (const jId of this.ownedJackhammers) {
      const spec = JACKHAMMERS[jId];
      options.push({
        kind: 'jackhammer',
        id: jId,
        name: spec.name,
        description: spec.description,
        hexColor: spec.hexColor,
      });
    }
    for (const mId of this.ownedMechanics) {
      const spec = MECHANICS[mId];
      options.push({
        kind: 'mechanic',
        id: mId,
        name: spec.name,
        description: spec.description,
        hexColor: spec.hexColor,
      });
    }
    return options;
  }

  pushToast(text: string, tone: 'info' | 'gold' | 'danger' | 'success' = 'info'): void {
    this.toastCounter += 1;
    this.toast = { id: this.toastCounter, text, tone };
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toast = null;
      this.emitChange();
    }, 2600);
    this.emitChange();
  }

  getSnapshot(): GameSnapshot {
    return {
      phase: this.phase,
      level: this.level,
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      armor: this.armor,
      damageBonus: this.damageBonus,
      gold: this.gold,
      cx5Freed: this.cx5Freed,
      carsRemaining: this.carsRemaining,
      carsFreedThisLevel: this.carsFreedThisLevel,
      peopleRescued: this.stats.peopleRescued,
      goblinsDefeated: this.stats.goblinsDefeated,
      equippedJackhammerId: this.equippedJackhammerId,
      ownedJackhammers: [...this.ownedJackhammers],
      ownedMechanics: [...this.ownedMechanics],
      armorItems: [...this.armorItems],
      dashReadyRatio: this.dashReadyRatio,
      hasDash: this.hasMechanic('steel_toe_dash'),
      hasRadar: this.hasMechanic('structural_sense'),
      interactPrompt: { ...this.interactPrompt },
      collapseDodgeActive: this.level >= COLLAPSE_DAMAGE_ENABLED_FROM_LEVEL,
      muted: this.muted,
      touchControlsForced: this.touchControlsForced,
      heirloom: this.meta.getHeirloom(),
      toast: this.toast ? { ...this.toast } : null,
      stats: { ...this.stats },
      meta: this.meta.getData(),
    };
  }

  emitChange(): void {
    eventBus.emit('state:changed', this.getSnapshot());
  }
}

export const gameState = new GameState();
