import Phaser from 'phaser';
import {
  COLORS,
  GOBLIN_BASE_HP,
  GOBLIN_BASE_MAX_ACTIVE,
  GOBLIN_BASE_SPEED,
  GOBLIN_CONTACT_COOLDOWN_MS,
  GOBLIN_RADIUS,
  PLAYER_DASH_COOLDOWN_MS,
  PLAYER_DASH_DURATION_MS,
  PLAYER_DASH_SPEED,
  PLAYER_INTERACT_RADIUS,
  PLAYER_INVULN_MS,
  PLAYER_RADIUS,
  TILE_SIZE,
} from '../config/constants';
import { NON_STARTER_JACKHAMMERS, JACKHAMMERS } from '../config/jackhammers';
import {
  ARMOR_LOOT_POOL,
  getCarGoldDrop,
  getGoblinGoldDrop,
  getPersonRescueGold,
  rollRubbleReveal,
} from '../config/lootTables';
import { MECHANIC_IDS, MECHANICS } from '../config/mechanics';
import type {
  CarSpawn,
  CollapseEventPayload,
  GarageLayout,
  JackhammerId,
  MechanicId,
  MerchantState,
  RubbleRevealKind,
  TileKind,
} from '../config/types';
import { audioManager } from '../core/AudioManager';
import { eventBus } from '../core/EventBus';
import { gameState } from '../core/GameState';
import { CarEntity } from '../entities/CarEntity';
import { GoblinEntity } from '../entities/GoblinEntity';
import { PlayerEntity } from '../entities/PlayerEntity';
import { generateGarageLayout } from '../procgen/GarageGenerator';
import { TileCollapseSystem } from '../procgen/TileCollapseSystem';
import { inputAdapter } from '../systems/InputAdapter';
import { getDerivedPlayerStats } from '../systems/InventorySystem';
import { createMerchantState, purchaseShopSlot } from '../systems/ShopSystem';

interface RubbleEntry {
  tx: number;
  ty: number;
  hp: number;
  maxHp: number;
  forcedReveal?: RubbleRevealKind;
  sprite: Phaser.GameObjects.Image;
}

interface PickupEntry {
  kind: 'gold' | 'extra_heart' | 'jackhammer' | 'mechanic' | 'armor';
  x: number;
  y: number;
  value: number;
  jackhammerId?: JackhammerId;
  mechanicId?: MechanicId;
  armorIdx?: number;
  sprite: Phaser.GameObjects.GameObject;
  bobPhase: number;
}

interface NpcEntry {
  kind: 'person' | 'merchant';
  x: number;
  y: number;
  rescued?: boolean;
  visited?: boolean;
  merchant?: MerchantState;
  container: Phaser.GameObjects.Container;
  bobPhase: number;
}

interface ShardProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  lifeMs: number;
  damage: number;
  sprite: Phaser.GameObjects.Rectangle;
}

export class GameScene extends Phaser.Scene {
  private layout!: GarageLayout;
  private worldLayer!: Phaser.GameObjects.Container;
  private radarGraphics!: Phaser.GameObjects.Graphics;
  private telegraphGraphics!: Phaser.GameObjects.Graphics;

  private player!: PlayerEntity;
  private playerX = 0;
  private playerY = 0;
  private playerFacing = 0;
  private playerVx = 0;
  private playerVy = 0;
  private playerInvulnMs = 0;
  private attackCooldownMs = 0;
  private dashRemainingMs = 0;
  private dashCooldownMs = 0;
  private dashDirX = 1;
  private dashDirY = 0;

  private stairsSprite!: Phaser.GameObjects.Image;
  private rubble = new Map<string, RubbleEntry>();
  private cars: CarEntity[] = [];
  private goblins: GoblinEntity[] = [];
  private pickups: PickupEntry[] = [];
  private npcs: NpcEntry[] = [];
  private shards: ShardProjectile[] = [];

  private collapseSystem = new TileCollapseSystem();
  private goblinSpawnTimerMs = 2000;
  private goblinContactCooldownMs = 0;
  private activeMerchant: MerchantState | null = null;
  private nearMerchant: MerchantState | null = null;
  private nearStairs = false;
  private floorTransitioning = false;
  private modalPaused = false;
  private unsubscribers: Array<() => void> = [];

  private lookAheadX = 0;
  private lookAheadY = 0;
  private cameraTargetX = 0;
  private cameraTargetY = 0;

  constructor() {
    super({ key: 'GameScene' });
  }

  create(): void {
    this.cameras.main.setBackgroundColor(COLORS.bg);
    this.worldLayer = this.add.container(0, 0).setDepth(0);
    this.telegraphGraphics = this.add.graphics().setDepth(9);
    this.radarGraphics = this.add.graphics().setDepth(50).setScrollFactor(0);

    this.bindEvents();
    this.buildLevel(1);
    gameState.emitChange();
  }

  private bindEvents(): void {
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers = [];

    this.unsubscribers.push(
      eventBus.on('ui:start-run', () => {
        audioManager.unlock();
        this.modalPaused = false;
        this.activeMerchant = null;
        gameState.startNewRun();
        this.buildLevel(1);
      }),
      eventBus.on('ui:next-level', () => {
        audioManager.unlock();
        this.modalPaused = false;
        this.activeMerchant = null;
        gameState.advanceLevel();
        this.buildLevel(gameState.level);
      }),
      eventBus.on('ui:open-inventory', () => {
        if (gameState.phase !== 'playing') return;
        this.modalPaused = true;
        gameState.phase = 'paused';
        inputAdapter.clearAll();
        gameState.emitChange();
      }),
      eventBus.on('ui:close-inventory', () => {
        if (!this.activeMerchant && gameState.phase === 'paused') {
          this.modalPaused = false;
          gameState.phase = 'playing';
          gameState.emitChange();
        }
      }),
      eventBus.on('ui:open-merchant', () => {
        if (gameState.phase !== 'playing') return;
        this.modalPaused = true;
        gameState.phase = 'paused';
        inputAdapter.clearAll();
        gameState.emitChange();
      }),
      eventBus.on('ui:close-merchant', () => {
        this.activeMerchant = null;
        this.modalPaused = false;
        if (gameState.phase === 'paused') {
          gameState.phase = 'playing';
          gameState.emitChange();
        }
      }),
      eventBus.on('ui:equip-jackhammer', (id) => {
        gameState.equipJackhammer(id);
        this.player?.setJackhammer(id);
        audioManager.playGold();
      }),
      eventBus.on('ui:buy-slot', ({ merchantId, slotId }) => {
        if (!this.activeMerchant || this.activeMerchant.id !== merchantId) return;
        const result = purchaseShopSlot(gameState, this.activeMerchant, slotId);
        if (result.ok) {
          audioManager.playGold();
          this.player?.setJackhammer(gameState.equippedJackhammerId);
          eventBus.emit('ui:open-merchant', {
            ...this.activeMerchant,
            slots: this.activeMerchant.slots.map((s) => ({ ...s })),
          });
        } else {
          audioManager.playHurt();
        }
      }),
      eventBus.on('ui:select-heirloom', (choice) => {
        gameState.meta.setHeirloom(choice);
        gameState.pushToast(`Kept ${choice.name} for next run!`, 'gold');
        audioManager.playGold();
      }),
      eventBus.on('ui:toggle-mute', () => {
        gameState.muted = !gameState.muted;
        audioManager.setMuted(gameState.muted);
        gameState.emitChange();
      }),
      eventBus.on('ui:toggle-touch', () => {
        gameState.touchControlsForced = !gameState.touchControlsForced;
        gameState.emitChange();
      }),
      eventBus.on('ui:trigger-interact', () => {
        inputAdapter.triggerInteract();
      }),
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const unsub of this.unsubscribers) unsub();
      this.unsubscribers = [];
    });
  }

  private clearLevel(): void {
    this.worldLayer.removeAll(true);
    this.telegraphGraphics.clear();
    this.radarGraphics.clear();

    this.player?.destroy();
    for (const c of this.cars) c.destroy();
    for (const g of this.goblins) g.destroy();
    for (const p of this.pickups) p.sprite.destroy();
    for (const n of this.npcs) n.container.destroy();
    for (const s of this.shards) s.sprite.destroy();

    for (const entry of this.rubble.values()) entry.sprite.destroy();
    this.rubble.clear();
    this.cars = [];
    this.goblins = [];
    this.pickups = [];
    this.npcs = [];
    this.shards = [];
    this.nearMerchant = null;
    this.nearStairs = false;
    this.floorTransitioning = false;
  }

  private buildLevel(level: number): void {
    this.clearLevel();
    this.layout = generateGarageLayout(level);
    this.collapseSystem.reset(level);
    this.goblinSpawnTimerMs = 2400;
    this.playerInvulnMs = 0;
    this.attackCooldownMs = 0;
    this.dashRemainingMs = 0;
    this.dashCooldownMs = 0;

    // Render floor, walls, pillars
    for (let ty = 0; ty < this.layout.height; ty += 1) {
      for (let tx = 0; tx < this.layout.width; tx += 1) {
        const px = tx * TILE_SIZE + TILE_SIZE / 2;
        const py = ty * TILE_SIZE + TILE_SIZE / 2;
        const kind: TileKind = this.layout.tiles[ty][tx];

        if (kind === 'wall') {
          this.worldLayer.add(this.add.image(px, py, 'wall_tile'));
        } else {
          const floorKey = (tx + ty) % 2 === 0 ? 'floor_a' : 'floor_b';
          this.worldLayer.add(this.add.image(px, py, floorKey));
          if (kind === 'pillar') {
            this.worldLayer.add(this.add.image(px, py, 'pillar_tile').setDepth(8));
          }
        }
      }
    }

    // Painted parking garage lines
    const paint = this.add.graphics();
    for (const line of this.layout.stallLines) {
      paint.lineStyle(line.yellow ? 3 : 2, line.yellow ? COLORS.lanePaint : COLORS.stallPaint, line.yellow ? 0.34 : 0.25);
      if (line.yellow) {
        // Dashed centerline
        for (let x = line.x1; x < line.x2; x += 44) {
          paint.lineBetween(x, line.y1, Math.min(x + 22, line.x2), line.y2);
        }
      } else {
        paint.lineBetween(line.x1, line.y1, line.x2, line.y2);
      }
    }
    this.worldLayer.add(paint);

    // Stairs down (2x2 footprint centered on stairsPos)
    const sx = (this.layout.stairsPos.tx + 0.5) * TILE_SIZE;
    const sy = (this.layout.stairsPos.ty + 0.5) * TILE_SIZE;
    this.stairsSprite = this.add.image(sx, sy, gameState.cx5Freed ? 'stairs_open' : 'stairs_locked').setDepth(4);
    this.worldLayer.add(this.stairsSprite);

    const stairsTag = this.add
      .text(sx, sy - TILE_SIZE - 8, `EXIT · B${level + 1}`, {
        fontFamily: 'monospace',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#cbd5e1',
        backgroundColor: '#0f172acc',
        padding: { x: 5, y: 2 },
      })
      .setOrigin(0.5)
      .setDepth(5);
    this.worldLayer.add(stairsTag);

    // Cars (including 2013 silver Mazda CX-5)
    for (const carSpawn of this.layout.cars) {
      this.cars.push(new CarEntity(this, carSpawn));
    }
    gameState.carsRemaining = this.cars.length;

    // Rubble tiles
    for (const r of this.layout.rubble) {
      this.spawnRubbleTile(r.tx, r.ty, r.maxHp, r.forcedReveal);
    }
    this.refreshAllCarBadges();

    // Player spawn
    this.playerX = (this.layout.playerSpawn.tx + 0.5) * TILE_SIZE;
    this.playerY = (this.layout.playerSpawn.ty + 0.5) * TILE_SIZE;
    this.playerFacing = 0;
    this.player = new PlayerEntity(this, this.playerX, this.playerY);
    this.player.setJackhammer(gameState.equippedJackhammerId);

    // Camera setup (Decision 3A: smooth follow + subtle look-ahead)
    const worldW = this.layout.width * TILE_SIZE;
    const worldH = this.layout.height * TILE_SIZE;
    this.cameras.main.setBounds(0, 0, worldW, worldH);
    this.cameraTargetX = this.playerX;
    this.cameraTargetY = this.playerY;
    this.cameras.main.centerOn(this.playerX, this.playerY);

    // Start with a couple of goblins lurking nearby for immediate energy
    for (let i = 0; i < 2; i += 1) {
      this.trySpawnGoblin();
    }

    gameState.emitChange();
  }

  private rubbleKey(tx: number, ty: number): string {
    return `${tx},${ty}`;
  }

  private spawnRubbleTile(
    tx: number,
    ty: number,
    maxHp: number,
    forcedReveal?: RubbleRevealKind,
  ): void {
    const key = this.rubbleKey(tx, ty);
    if (this.rubble.has(key)) return;
    const px = tx * TILE_SIZE + TILE_SIZE / 2;
    const py = ty * TILE_SIZE + TILE_SIZE / 2;
    const sprite = this.add.image(px, py, 'rubble_0').setDepth(10);
    this.rubble.set(key, {
      tx,
      ty,
      hp: maxHp,
      maxHp,
      forcedReveal,
      sprite,
    });
  }

  private damageRubble(entry: RubbleEntry, damage: number, fromRicochet = false): void {
    entry.hp -= damage;
    const px = entry.tx * TILE_SIZE + TILE_SIZE / 2;
    const py = entry.ty * TILE_SIZE + TILE_SIZE / 2;

    // Concrete chip particles
    this.spawnDustBurst(px, py, COLORS.rubbleLight, fromRicochet ? 3 : 5);

    if (entry.hp <= 0) {
      this.breakRubble(entry, fromRicochet);
    } else {
      const ratio = entry.hp / entry.maxHp;
      if (ratio <= 0.35) entry.sprite.setTexture('rubble_2');
      else if (ratio <= 0.7) entry.sprite.setTexture('rubble_1');

      // Micro-jolt on hit
      this.tweens.add({
        targets: entry.sprite,
        x: px + (Math.random() - 0.5) * 4,
        y: py + (Math.random() - 0.5) * 4,
        duration: 45,
        yoyo: true,
        onComplete: () => {
          if (entry.sprite.active) entry.sprite.setPosition(px, py);
        },
      });
    }
  }

  private breakRubble(entry: RubbleEntry, fromRicochet: boolean): void {
    const key = this.rubbleKey(entry.tx, entry.ty);
    if (!this.rubble.has(key)) return;
    this.rubble.delete(key);

    const px = entry.tx * TILE_SIZE + TILE_SIZE / 2;
    const py = entry.ty * TILE_SIZE + TILE_SIZE / 2;
    entry.sprite.destroy();

    gameState.stats.tilesBroken += 1;
    audioManager.playRubbleBreak();
    this.spawnDustBurst(px, py, COLORS.rubbleMid, 11);

    // Roll unearth reveal
    const reveal = entry.forcedReveal ?? rollRubbleReveal();
    this.spawnUnearthedContent(reveal, px, py);

    // Spall Ricochet mechanic changer hook
    if (!fromRicochet && gameState.hasMechanic('spall_ricochet')) {
      this.spawnSpallShards(px, py);
    }

    // Check if freeing this tile completes any trapped car's perimeter (5A)
    this.refreshAllCarBadges();
    this.checkCarsFreed();
  }

  private spawnSpallShards(x: number, y: number): void {
    const shardCount = 4;
    const dmg = 14 + Math.round(gameState.damageBonus * 0.6);
    for (let i = 0; i < shardCount; i += 1) {
      const ang = (Math.PI * 2 * i) / shardCount + Math.random() * 0.5;
      const speed = 290;
      const sprite = this.add.rectangle(x, y, 7, 7, 0xd1d5db, 1).setDepth(24);
      sprite.setStrokeStyle(1, 0x374151, 1);
      this.shards.push({
        x,
        y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        lifeMs: 420,
        damage: dmg,
        sprite,
      });
    }
  }

  private spawnUnearthedContent(kind: RubbleRevealKind, x: number, y: number): void {
    if (kind === 'none') return;

    if (kind === 'gold') {
      const amount = 9 + Math.floor(Math.random() * 10) + (gameState.level - 1) * 3;
      this.spawnGoldPickup(x, y, amount);
      return;
    }

    if (kind === 'person') {
      this.spawnNpc('person', x, y);
      gameState.pushToast('Trapped person uncovered! Walk close to rescue.', 'info');
      return;
    }

    if (kind === 'merchant') {
      this.spawnNpc('merchant', x, y);
      gameState.pushToast('Merchant unearthed! Press E / tap to trade.', 'gold');
      return;
    }

    if (kind === 'jackhammer') {
      const unowned = NON_STARTER_JACKHAMMERS.filter((j) => !gameState.ownedJackhammers.includes(j));
      if (unowned.length === 0) {
        this.spawnGoldPickup(x, y, 24);
        return;
      }
      const chosen = unowned[Math.floor(Math.random() * unowned.length)];
      this.spawnGearPickup('jackhammer', x, y, JACKHAMMERS[chosen].accentColor, '⚒', chosen);
      gameState.pushToast(`Unearthed ${JACKHAMMERS[chosen].name}!`, 'gold');
      return;
    }

    if (kind === 'mechanic') {
      const unowned = MECHANIC_IDS.filter((m) => !gameState.ownedMechanics.includes(m));
      if (unowned.length === 0) {
        this.spawnGoldPickup(x, y, 26);
        return;
      }
      const chosen = unowned[Math.floor(Math.random() * unowned.length)];
      this.spawnGearPickup('mechanic', x, y, MECHANICS[chosen].accentColor, MECHANICS[chosen].icon, undefined, chosen);
      gameState.pushToast(`Unearthed ${MECHANICS[chosen].name}!`, 'success');
      return;
    }

    if (kind === 'armor') {
      const armorIdx = Math.floor(Math.random() * ARMOR_LOOT_POOL.length);
      this.spawnGearPickup('armor', x, y, 0x38bdf8, '🛡️', undefined, undefined, armorIdx);
    }
  }

  private spawnGoldPickup(x: number, y: number, value: number): void {
    const sprite = this.add.image(x, y, 'pickup_gold').setDepth(14);
    if (value >= 30) sprite.setScale(1.32);
    this.pickups.push({
      kind: 'gold',
      x,
      y,
      value,
      sprite,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private spawnExtraHeartPickup(x: number, y: number): void {
    const sprite = this.add.image(x, y, 'pickup_heart').setDepth(16).setScale(1.35);
    this.pickups.push({
      kind: 'extra_heart',
      x,
      y,
      value: 1,
      sprite,
      bobPhase: 0,
    });
  }

  private spawnGearPickup(
    kind: 'jackhammer' | 'mechanic' | 'armor',
    x: number,
    y: number,
    color: number,
    glyph: string,
    jackhammerId?: JackhammerId,
    mechanicId?: MechanicId,
    armorIdx?: number,
  ): void {
    const c = this.add.container(x, y).setDepth(15);
    const ring = this.add.circle(0, 0, 16, color, 0.25);
    ring.setStrokeStyle(2.5, color, 1);
    const icon = this.add.text(0, 0, glyph, { fontSize: '15px' }).setOrigin(0.5);
    c.add([ring, icon]);
    this.pickups.push({
      kind,
      x,
      y,
      value: 1,
      jackhammerId,
      mechanicId,
      armorIdx,
      sprite: c,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private findSafeNpcPosition(x: number, y: number): { x: number; y: number } {
    const baseTx = Math.floor(x / TILE_SIZE);
    const baseTy = Math.floor(y / TILE_SIZE);
    const isSafe = (tx: number, ty: number): boolean => {
      if (tx <= 1 || ty <= 1 || tx >= this.layout.width - 2 || ty >= this.layout.height - 2) return false;
      if (this.layout.tiles[ty][tx] !== 'floor') return false;
      if (this.rubble.has(this.rubbleKey(tx, ty))) return false;
      if (this.collapseSystem.getActive().some((t) => t.tiles.some((cell) => cell.tx === tx && cell.ty === ty))) {
        return false;
      }
      return true;
    };

    if (isSafe(baseTx, baseTy)) return { x, y };

    for (let radius = 1; radius <= 2; radius += 1) {
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          const tx = baseTx + dx;
          const ty = baseTy + dy;
          if (!isSafe(tx, ty)) continue;
          return { x: tx * TILE_SIZE + TILE_SIZE / 2, y: ty * TILE_SIZE + TILE_SIZE / 2 };
        }
      }
    }
    return { x, y };
  }

  private spawnNpc(kind: 'person' | 'merchant', x: number, y: number): void {
    const safePos = this.findSafeNpcPosition(x, y);
    x = safePos.x;
    y = safePos.y;
    const c = this.add.container(x, y).setDepth(16);
    const shadow = this.add.ellipse(0, 10, 22, 10, 0x000000, 0.35);
    const bodyColor = kind === 'merchant' ? COLORS.merchantPurple : COLORS.personCyan;
    const coat = this.add.circle(0, 0, 11, bodyColor, 1);
    coat.setStrokeStyle(2, 0x0f172a, 0.9);
    const head = this.add.circle(0, -6, 6.5, 0xfde68a, 1);
    head.setStrokeStyle(1.5, 0x451a03, 0.8);
    const tag = this.add
      .text(0, -24, kind === 'merchant' ? 'SHOP' : 'HELP!', {
        fontFamily: 'monospace',
        fontSize: '10px',
        fontStyle: 'bold',
        color: kind === 'merchant' ? '#fde047' : '#e0f2fe',
        backgroundColor: kind === 'merchant' ? '#581c87ee' : '#0369a1ee',
        padding: { x: 4, y: 1 },
      })
      .setOrigin(0.5);
    c.add([shadow, coat, head, tag]);

    this.npcs.push({
      kind,
      x,
      y,
      rescued: false,
      visited: false,
      merchant: kind === 'merchant' ? createMerchantState(gameState) : undefined,
      container: c,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private refreshAllCarBadges(): void {
    for (const car of this.cars) {
      if (car.freed) continue;
      let count = 0;
      for (const p of car.data.perimeter) {
        if (this.rubble.has(this.rubbleKey(p.tx, p.ty))) {
          count += 1;
        }
      }
      car.setRemainingRubble(count);
    }
  }

  private checkCarsFreed(): void {
    const hasSalvage = gameState.hasMechanic('salvage_rig');

    for (const car of this.cars) {
      if (car.freed) continue;
      const anyBlocked = car.data.perimeter.some((p) =>
        this.rubble.has(this.rubbleKey(p.tx, p.ty)),
      );
      if (anyBlocked) continue;

      const center = car.getCenter();
      gameState.stats.carsRescued += 1;
      gameState.carsFreedThisLevel += 1;
      gameState.carsRemaining = this.cars.filter((c) => !c.freed && c !== car).length;

      audioManager.playCarFree(car.data.isCx5);
      this.cameras.main.shake(220, car.data.isCx5 ? 0.008 : 0.005);
      this.spawnDustBurst(center.x, center.y, car.data.isCx5 ? 0xc7ced6 : COLORS.gold, 16);

      // Salvage Rig clears a sprint lane in the car's exit direction!
      if (hasSalvage) {
        this.clearSprintLane(car.data);
      }

      if (car.data.isCx5) {
        // Special reward: Extra Heart upgrade instead of gold + unlocks stairs!
        gameState.cx5Freed = true;
        gameState.stats.cx5Rescued += 1;
        this.stairsSprite.setTexture('stairs_open');
        this.spawnExtraHeartPickup(center.x, center.y);
        gameState.pushToast('2013 silver Mazda CX-5 FREED! Heart reward & EXIT UNLOCKED!', 'success');
      } else {
        const reward = getCarGoldDrop(gameState.level, hasSalvage);
        const piles = hasSalvage ? 4 : 3;
        for (let i = 0; i < piles; i += 1) {
          const ang = (Math.PI * 2 * i) / piles + Math.random() * 0.4;
          const dist = 16 + Math.random() * 14;
          this.spawnGoldPickup(
            center.x + Math.cos(ang) * dist,
            center.y + Math.sin(ang) * dist,
            Math.round(reward / piles),
          );
        }
        if (hasSalvage && Math.random() < 0.35) {
          this.spawnUnearthedContent('gold', center.x, center.y);
        }
        gameState.pushToast(`${car.data.name} freed! +${reward}g`, 'gold');
      }

      car.driveOff(this, () => {
        this.refreshAllCarBadges();
      });
      gameState.emitChange();
    }
  }

  private clearSprintLane(car: CarSpawn): void {
    const startX = Math.floor(car.tx + car.widthTiles / 2);
    const startY = Math.floor(car.ty + car.heightTiles / 2);
    for (let step = 1; step <= 6; step += 1) {
      const tx = startX + car.exitDirX * step;
      const ty = startY + car.exitDirY * step;
      for (let spread = -1; spread <= 1; spread += 1) {
        const lx = car.exitDirX === 0 ? tx + spread : tx;
        const ly = car.exitDirY === 0 ? ty + spread : ty;
        const entry = this.rubble.get(this.rubbleKey(lx, ly));
        if (entry) {
          entry.sprite.destroy();
          this.rubble.delete(this.rubbleKey(lx, ly));
        }
      }
    }
  }

  private spawnDustBurst(x: number, y: number, color: number, count: number): void {
    for (let i = 0; i < count; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 16 + Math.random() * 34;
      const p = this.add.image(x, y, 'particle_dot').setTint(color).setDepth(26);
      p.setScale(0.7 + Math.random() * 0.9);
      this.tweens.add({
        targets: p,
        x: x + Math.cos(ang) * dist,
        y: y + Math.sin(ang) * dist,
        alpha: 0,
        scale: 0.2,
        duration: 240 + Math.random() * 200,
        onComplete: () => p.destroy(),
      });
    }
  }

  private isSolidForBody(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.layout.width || ty >= this.layout.height) return true;
    const kind = this.layout.tiles[ty][tx];
    if (kind === 'wall' || kind === 'pillar') return true;
    if (this.rubble.has(this.rubbleKey(tx, ty))) return true;
    return false;
  }

  private resolveCircleCollisions(x: number, y: number, radius: number): { x: number; y: number } {
    let rx = x;
    let ry = y;

    // 1. Tile grid (walls, pillars, rubble)
    const minTx = Math.floor((rx - radius) / TILE_SIZE);
    const maxTx = Math.floor((rx + radius) / TILE_SIZE);
    const minTy = Math.floor((ry - radius) / TILE_SIZE);
    const maxTy = Math.floor((ry + radius) / TILE_SIZE);

    for (let ty = minTy; ty <= maxTy; ty += 1) {
      for (let tx = minTx; tx <= maxTx; tx += 1) {
        if (!this.isSolidForBody(tx, ty)) continue;
        const rectLeft = tx * TILE_SIZE;
        const rectTop = ty * TILE_SIZE;
        const nearestX = Math.max(rectLeft, Math.min(rx, rectLeft + TILE_SIZE));
        const nearestY = Math.max(rectTop, Math.min(ry, rectTop + TILE_SIZE));
        const dx = rx - nearestX;
        const dy = ry - nearestY;
        const distSq = dx * dx + dy * dy;
        if (distSq < radius * radius) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = radius - dist;
            rx += (dx / dist) * push;
            ry += (dy / dist) * push;
          } else {
            rx += radius;
          }
        }
      }
    }

    // 2. Non-freed cars
    for (const car of this.cars) {
      if (car.freed) continue;
      const r = car.bodyRect;
      const nearestX = Math.max(r.x, Math.min(rx, r.right));
      const nearestY = Math.max(r.y, Math.min(ry, r.bottom));
      const dx = rx - nearestX;
      const dy = ry - nearestY;
      const distSq = dx * dx + dy * dy;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          rx += (dx / dist) * push;
          ry += (dy / dist) * push;
        }
      }
    }

    return { x: rx, y: ry };
  }

  private performJackhammerPulse(): void {
    const derived = getDerivedPlayerStats(gameState);
    const spec = derived.jackhammer;
    this.attackCooldownMs = spec.cooldownMs;
    this.player.triggerPulse();

    const pitchMap: Record<JackhammerId, number> = {
      standard: 1,
      wide_chisel: 0.78,
      rapid_tap: 1.38,
      seismic: 0.56,
    };
    audioManager.playJackhammer(pitchMap[spec.id]);
    this.cameras.main.shake(90, spec.shakeIntensity);

    const originX = this.playerX;
    const originY = this.playerY;
    const dirX = Math.cos(this.playerFacing);
    const dirY = Math.sin(this.playerFacing);

    // Draw snappy hit VFX
    this.drawAttackVisual(originX, originY, this.playerFacing, spec.range, spec.halfAngleRad, spec.shape, spec.accentColor, spec.halfWidthPx ?? 20);

    const isHit = (tx: number, ty: number, targetRadius = 0): boolean => {
      const dx = tx - originX;
      const dy = ty - originY;
      const dist = Math.hypot(dx, dy);
      if (spec.shape === 'radial') {
        return dist <= spec.range + targetRadius;
      }
      if (spec.shape === 'narrow_ray') {
        const forward = dx * dirX + dy * dirY;
        if (forward < -8 || forward > spec.range + targetRadius) return false;
        const perp = Math.abs(-dx * dirY + dy * dirX);
        return perp <= (spec.halfWidthPx ?? 20) + targetRadius;
      }
      if (dist > spec.range + targetRadius) return false;
      if (dist < 18) return true;
      const angle = Math.atan2(dy, dx);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(angle - this.playerFacing));
      return diff <= spec.halfAngleRad + 0.14;
    };

    // Hit goblins
    for (let i = this.goblins.length - 1; i >= 0; i -= 1) {
      const goblin = this.goblins[i];
      if (!isHit(goblin.x, goblin.y, GOBLIN_RADIUS)) continue;
      const ang = Math.atan2(goblin.y - originY, goblin.x - originX);
      const dead = goblin.takeDamage(
        derived.enemyDamage,
        Math.cos(ang) * spec.knockback,
        Math.sin(ang) * spec.knockback,
      );
      this.spawnDustBurst(goblin.x, goblin.y, 0x86efac, 4);
      if (dead) {
        this.spawnGoldPickup(goblin.x, goblin.y, getGoblinGoldDrop(gameState.level));
        this.spawnDustBurst(goblin.x, goblin.y, COLORS.goblinSkin, 8);
        goblin.destroy();
        this.goblins.splice(i, 1);
        gameState.stats.goblinsDefeated += 1;
        gameState.emitChange();
      }
    }

    // Hit rubble tiles (iterate over snapshot because breaking can remove entries)
    const hitList: RubbleEntry[] = [];
    for (const entry of this.rubble.values()) {
      const rx = entry.tx * TILE_SIZE + TILE_SIZE / 2;
      const ry = entry.ty * TILE_SIZE + TILE_SIZE / 2;
      if (isHit(rx, ry, TILE_SIZE * 0.42)) {
        hitList.push(entry);
      }
    }
    for (const entry of hitList) {
      this.damageRubble(entry, derived.tileDamage, false);
    }
  }

  private drawAttackVisual(
    ox: number,
    oy: number,
    angle: number,
    range: number,
    halfAngle: number,
    shape: string,
    color: number,
    halfWidth: number,
  ): void {
    if (shape === 'radial') {
      const ring = this.add.circle(ox, oy, 18, color, 0.22).setDepth(27);
      ring.setStrokeStyle(5, color, 0.95);
      this.tweens.add({
        targets: ring,
        radius: range,
        alpha: 0,
        duration: 240,
        ease: 'Cubic.easeOut',
        onComplete: () => ring.destroy(),
      });
      return;
    }

    const g = this.add.graphics().setDepth(27);

    if (shape === 'narrow_ray') {
      const endX = ox + Math.cos(angle) * range;
      const endY = oy + Math.sin(angle) * range;
      g.lineStyle(halfWidth * 1.15, color, 0.55);
      g.lineBetween(ox + Math.cos(angle) * 20, oy + Math.sin(angle) * 20, endX, endY);
      g.lineStyle(5, 0xffffff, 0.85);
      g.lineBetween(ox + Math.cos(angle) * 24, oy + Math.sin(angle) * 24, endX, endY);
    } else {
      g.fillStyle(color, 0.28);
      g.beginPath();
      g.moveTo(ox, oy);
      g.arc(ox, oy, range, angle - halfAngle, angle + halfAngle, false);
      g.closePath();
      g.fillPath();

      g.lineStyle(3.5, 0xffffff, 0.72);
      g.beginPath();
      g.arc(ox, oy, range, angle - halfAngle, angle + halfAngle, false);
      g.strokePath();
    }

    this.tweens.add({
      targets: g,
      alpha: 0,
      duration: 120,
      onComplete: () => g.destroy(),
    });
  }

  private trySpawnGoblin(): void {
    const maxActive = GOBLIN_BASE_MAX_ACTIVE + (gameState.level - 1) * 2;
    if (this.goblins.length >= maxActive) return;

    const ptx = Math.floor(this.playerX / TILE_SIZE);
    const pty = Math.floor(this.playerY / TILE_SIZE);

    for (let attempt = 0; attempt < 25; attempt += 1) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 9 + Math.random() * 6;
      const tx = Math.round(ptx + Math.cos(ang) * dist);
      const ty = Math.round(pty + Math.sin(ang) * dist);
      if (tx <= 1 || ty <= 1 || tx >= this.layout.width - 2 || ty >= this.layout.height - 2) continue;
      if (this.isSolidForBody(tx, ty)) continue;
      const gx = tx * TILE_SIZE + TILE_SIZE / 2;
      const gy = ty * TILE_SIZE + TILE_SIZE / 2;
      const hp = GOBLIN_BASE_HP + (gameState.level - 1) * 8;
      const speed = GOBLIN_BASE_SPEED + (gameState.level - 1) * 6 + Math.random() * 14;
      this.goblins.push(new GoblinEntity(this, gx, gy, hp, speed));
      return;
    }
  }

  private handleCollapseImpact(payload: CollapseEventPayload): void {
    const hp = 30 + (gameState.level - 1) * 7;
    const pieceTiles = payload.tiles.length > 0 ? payload.tiles : [{ tx: payload.tx, ty: payload.ty }];
    const dustPerTile = Math.max(3, Math.ceil(14 / pieceTiles.length));
    let impacted = 0;
    let nearestDist = Infinity;
    let hitPlayerX: number | null = null;
    let hitPlayerY = 0;

    for (const tile of pieceTiles) {
      if (!this.isTileEligibleForCollapse(tile.tx, tile.ty)) continue;
      const px = tile.tx * TILE_SIZE + TILE_SIZE / 2;
      const py = tile.ty * TILE_SIZE + TILE_SIZE / 2;
      this.spawnRubbleTile(tile.tx, tile.ty, hp);
      this.spawnDustBurst(px, py, COLORS.rubbleLight, dustPerTile);
      impacted += 1;

      const distToPlayer = Math.hypot(px - this.playerX, py - this.playerY);
      if (distToPlayer < nearestDist) nearestDist = distToPlayer;

      // Extensible hook for future dodge mechanic on later levels
      if (
        hitPlayerX === null &&
        payload.canDamagePlayer &&
        distToPlayer < TILE_SIZE * 0.65 &&
        this.dashRemainingMs <= 0
      ) {
        hitPlayerX = px;
        hitPlayerY = py;
      }
    }

    if (impacted === 0) return;

    audioManager.playCollapseImpact();

    if (nearestDist < TILE_SIZE * 10) {
      const baseShake = Math.max(0.0025, 0.0085 * (1 - nearestDist / (TILE_SIZE * 11)));
      const sizeMult = Math.min(1.6, 1 + (impacted - 1) * 0.06);
      this.cameras.main.shake(170, Math.min(0.013, baseShake * sizeMult));
    }

    if (hitPlayerX !== null) {
      this.hurtPlayer(hitPlayerX, hitPlayerY);
    }

    this.refreshAllCarBadges();
  }

  private isTileEligibleForCollapse(tx: number, ty: number): boolean {
    if (tx <= 1 || ty <= 1 || tx >= this.layout.width - 2 || ty >= this.layout.height - 2) return false;
    if (this.layout.tiles[ty][tx] !== 'floor') return false;
    if (this.rubble.has(this.rubbleKey(tx, ty))) return false;

    // Never seal stairs down
    const stx = this.layout.stairsPos.tx;
    const sty = this.layout.stairsPos.ty;
    if (Math.abs(tx - stx) <= 1 && Math.abs(ty - sty) <= 1) return false;

    // Never drop directly onto a car footprint
    for (const car of this.cars) {
      if (car.freed) continue;
      if (
        tx >= car.data.tx &&
        tx < car.data.tx + car.data.widthTiles &&
        ty >= car.data.ty &&
        ty < car.data.ty + car.data.heightTiles
      ) {
        return false;
      }
    }

    // Don't crush NPCs
    for (const npc of this.npcs) {
      const ntx = Math.floor(npc.x / TILE_SIZE);
      const nty = Math.floor(npc.y / TILE_SIZE);
      if (Math.abs(tx - ntx) <= 0 && Math.abs(ty - nty) <= 0) return false;
    }

    return true;
  }

  private hurtPlayer(fromX: number, fromY: number): void {
    if (this.playerInvulnMs > 0 || gameState.phase !== 'playing') return;
    const derived = getDerivedPlayerStats(gameState);
    const { blocked, died } = gameState.applyPlayerDamage(1);
    this.playerInvulnMs = PLAYER_INVULN_MS;
    this.player.triggerHurtFlash();
    audioManager.playHurt();

    // Knockback (reduced by Vibration Dampeners)
    const ang = Math.atan2(this.playerY - fromY, this.playerX - fromX);
    const knock = 240 * derived.goblinKnockbackMult;
    this.playerVx += Math.cos(ang) * knock;
    this.playerVy += Math.sin(ang) * knock;

    if (!blocked) {
      this.cameras.main.shake(180, 0.01);
    }
    if (died) {
      inputAdapter.clearAll();
    }
  }

  private traceTelegraphOutline(
    tiles: ReadonlyArray<{ tx: number; ty: number }>,
  ): Array<Array<{ x: number; y: number }>> {
    const occupied = new Set(tiles.map((t) => `${t.tx},${t.ty}`));
    const pointKey = (x: number, y: number): string => `${x},${y}`;
    const outgoing = new Map<string, Array<{ x: number; y: number }>>();
    const addEdge = (x1: number, y1: number, x2: number, y2: number): void => {
      const key = pointKey(x1, y1);
      const list = outgoing.get(key);
      if (list) list.push({ x: x2, y: y2 });
      else outgoing.set(key, [{ x: x2, y: y2 }]);
    };

    for (const tile of tiles) {
      const x0 = tile.tx * TILE_SIZE;
      const y0 = tile.ty * TILE_SIZE;
      const x1 = x0 + TILE_SIZE;
      const y1 = y0 + TILE_SIZE;
      if (!occupied.has(`${tile.tx},${tile.ty - 1}`)) addEdge(x0, y0, x1, y0);
      if (!occupied.has(`${tile.tx + 1},${tile.ty}`)) addEdge(x1, y0, x1, y1);
      if (!occupied.has(`${tile.tx},${tile.ty + 1}`)) addEdge(x1, y1, x0, y1);
      if (!occupied.has(`${tile.tx - 1},${tile.ty}`)) addEdge(x0, y1, x0, y0);
    }

    const loops: Array<Array<{ x: number; y: number }>> = [];
    while (outgoing.size > 0) {
      const startKey = outgoing.keys().next().value as string;
      const [sx, sy] = startKey.split(',').map(Number);
      const startList = outgoing.get(startKey)!;
      let current = startList.pop()!;
      if (startList.length === 0) outgoing.delete(startKey);

      const loop: Array<{ x: number; y: number }> = [{ x: sx, y: sy }];
      let guard = 0;
      while (guard < 1000) {
        guard += 1;
        loop.push(current);
        const currentKey = pointKey(current.x, current.y);
        if (currentKey === startKey) break;
        const nextList = outgoing.get(currentKey);
        if (!nextList || nextList.length === 0) break;
        const next = nextList.pop()!;
        if (nextList.length === 0) outgoing.delete(currentKey);
        current = next;
      }
      if (loop.length > 2) loops.push(loop);
    }
    return loops;
  }

  private buildRoundedTelegraphLoop(
    loop: Array<{ x: number; y: number }>,
    centerX: number,
    centerY: number,
    scale: number,
    cornerRadius: number,
  ): Array<{ x: number; y: number }> {
    const points = loop.map((p) => ({
      x: centerX + (p.x - centerX) * scale,
      y: centerY + (p.y - centerY) * scale,
    }));
    if (
      points.length > 1 &&
      Math.abs(points[0].x - points[points.length - 1].x) < 0.01 &&
      Math.abs(points[0].y - points[points.length - 1].y) < 0.01
    ) {
      points.pop();
    }
    if (points.length < 3) return points;

    const rounded: Array<{ x: number; y: number }> = [];
    const steps = 6;
    for (let i = 0; i < points.length; i += 1) {
      const prev = points[(i - 1 + points.length) % points.length];
      const cur = points[i];
      const next = points[(i + 1) % points.length];
      const ax = prev.x - cur.x;
      const ay = prev.y - cur.y;
      const bx = next.x - cur.x;
      const by = next.y - cur.y;
      const aLen = Math.hypot(ax, ay);
      const bLen = Math.hypot(bx, by);
      if (aLen < 0.01 || bLen < 0.01) {
        rounded.push(cur);
        continue;
      }
      const cross = Math.abs(ax * by - ay * bx);
      if (cross < 0.001 * aLen * bLen) {
        rounded.push(cur);
        continue;
      }

      const r = Math.min(cornerRadius, aLen * 0.45, bLen * 0.45);
      const p1x = cur.x + (ax / aLen) * r;
      const p1y = cur.y + (ay / aLen) * r;
      const p2x = cur.x + (bx / bLen) * r;
      const p2y = cur.y + (by / bLen) * r;
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        const mt = 1 - t;
        rounded.push({
          x: mt * mt * p1x + 2 * mt * t * cur.x + t * t * p2x,
          y: mt * mt * p1y + 2 * mt * t * cur.y + t * t * p2y,
        });
      }
    }
    return rounded;
  }

  private drawTelegraphs(): void {
    this.telegraphGraphics.clear();
    const g = this.telegraphGraphics;
    const list = this.collapseSystem.getActive();
    for (const t of list) {
      const progress = Math.min(1, t.elapsedMs / t.telegraphMs);
      const ringColor = t.canDamagePlayer ? 0xef4444 : 0xf59e0b;
      const ringAlpha = 0.45 + progress * 0.5;

      for (const tile of t.tiles) {
        // Dark falling slab shadow growing with warning
        g.fillStyle(0x000000, 0.14 + progress * 0.42);
        g.fillRect(tile.tx * TILE_SIZE + 4, tile.ty * TILE_SIZE + 4, TILE_SIZE - 8, TILE_SIZE - 8);
      }

      if (t.tiles.length === 1) {
        const tile = t.tiles[0];
        const cx = tile.tx * TILE_SIZE + TILE_SIZE / 2;
        const cy = tile.ty * TILE_SIZE + TILE_SIZE / 2;
        // Amber/red pulsing warning ring shrinking to impact
        const radius = (TILE_SIZE * 0.65) * (1 - progress * 0.58);
        g.lineStyle(2.5, ringColor, ringAlpha);
        g.strokeCircle(cx, cy, Math.max(5, radius));
        continue;
      }

      // Multi-tile pieces: one unified pulsing blob outline around the whole slab
      let minTx = Infinity;
      let maxTx = -Infinity;
      let minTy = Infinity;
      let maxTy = -Infinity;
      for (const tile of t.tiles) {
        minTx = Math.min(minTx, tile.tx);
        maxTx = Math.max(maxTx, tile.tx);
        minTy = Math.min(minTy, tile.ty);
        maxTy = Math.max(maxTy, tile.ty);
      }
      const centerX = ((minTx + maxTx + 1) * TILE_SIZE) / 2;
      const centerY = ((minTy + maxTy + 1) * TILE_SIZE) / 2;
      const scale = 1 - progress * 0.58;

      const cornerRadius = TILE_SIZE * 0.32 * scale;
      g.lineStyle(2.5, ringColor, ringAlpha);
      g.lineJoin('round');
      for (const loop of this.traceTelegraphOutline(t.tiles)) {
        const rounded = this.buildRoundedTelegraphLoop(loop, centerX, centerY, scale, cornerRadius);
        if (rounded.length < 3) continue;
        g.beginPath();
        for (let i = 0; i < rounded.length; i += 1) {
          if (i === 0) g.moveTo(rounded[i].x, rounded[i].y);
          else g.lineTo(rounded[i].x, rounded[i].y);
        }
        g.closePath();
        g.strokePath();
      }
    }
  }

  private drawRadarArrows(): void {
    this.radarGraphics.clear();
    const showFullRadar = gameState.hasMechanic('structural_sense');
    // Always show subtle exit cue once CX-5 is freed, and full CX-5/Merchant radar with Structural Sense!
    const targets: Array<{ x: number; y: number; color: number }> = [];

    if (!gameState.cx5Freed && showFullRadar) {
      const cx5 = this.cars.find((c) => c.data.isCx5 && !c.freed);
      if (cx5) {
        const pos = cx5.getCenter();
        targets.push({ x: pos.x, y: pos.y, color: 0xc7ced6 });
      }
    } else if (gameState.cx5Freed) {
      targets.push({
        x: (this.layout.stairsPos.tx + 0.5) * TILE_SIZE,
        y: (this.layout.stairsPos.ty + 0.5) * TILE_SIZE,
        color: COLORS.stairsGreen,
      });
    }

    if (showFullRadar) {
      for (const npc of this.npcs) {
        if (npc.kind === 'merchant' && !npc.visited) {
          targets.push({ x: npc.x, y: npc.y, color: COLORS.merchantPurple });
        }
      }
    }

    const cam = this.cameras.main;
    const vw = cam.width;
    const vh = cam.height;
    const pad = 42;

    for (const target of targets) {
      const sx = target.x - cam.scrollX;
      const sy = target.y - cam.scrollY;
      // Skip if already visible on screen
      if (sx > pad && sx < vw - pad && sy > pad && sy < vh - pad) continue;

      const ang = Math.atan2(sy - vh / 2, sx - vw / 2);
      const ax = Math.max(pad, Math.min(vw - pad, vw / 2 + Math.cos(ang) * (Math.min(vw, vh) * 0.44)));
      const ay = Math.max(pad + 34, Math.min(vh - pad - 24, vh / 2 + Math.sin(ang) * (Math.min(vw, vh) * 0.42)));

      const tipX = ax + Math.cos(ang) * 14;
      const tipY = ay + Math.sin(ang) * 14;
      const leftX = ax + Math.cos(ang + 2.4) * 10;
      const leftY = ay + Math.sin(ang + 2.4) * 10;
      const rightX = ax + Math.cos(ang - 2.4) * 10;
      const rightY = ay + Math.sin(ang - 2.4) * 10;

      this.radarGraphics.fillStyle(target.color, 0.92);
      this.radarGraphics.beginPath();
      this.radarGraphics.moveTo(tipX, tipY);
      this.radarGraphics.lineTo(leftX, leftY);
      this.radarGraphics.lineTo(rightX, rightY);
      this.radarGraphics.closePath();
      this.radarGraphics.fillPath();

      this.radarGraphics.lineStyle(2, 0x0f172a, 0.85);
      this.radarGraphics.strokePath();
    }
  }

  update(_time: number, rawDelta: number): void {
    const dtMs = Math.min(50, rawDelta);
    const dtSec = dtMs / 1000;

    if (gameState.phase !== 'playing' || this.modalPaused || this.floorTransitioning) {
      // Still keep radar/camera gently drawn while paused or on menu
      this.drawTelegraphs();
      this.drawRadarArrows();
      return;
    }

    const input = inputAdapter.sample();
    const derived = getDerivedPlayerStats(gameState);

    // Cooldowns
    if (this.playerInvulnMs > 0) this.playerInvulnMs = Math.max(0, this.playerInvulnMs - dtMs);
    if (this.attackCooldownMs > 0) this.attackCooldownMs = Math.max(0, this.attackCooldownMs - dtMs);
    if (this.goblinContactCooldownMs > 0) {
      this.goblinContactCooldownMs = Math.max(0, this.goblinContactCooldownMs - dtMs);
    }
    if (this.dashCooldownMs > 0) {
      this.dashCooldownMs = Math.max(0, this.dashCooldownMs - dtMs);
    }
    gameState.dashReadyRatio = Math.max(0, Math.min(1, 1 - this.dashCooldownMs / PLAYER_DASH_COOLDOWN_MS));

    // Facing follows movement direction (Decision 1B)
    const moveMag = Math.hypot(input.moveX, input.moveY);
    if (moveMag > 0.1) {
      this.playerFacing = Math.atan2(input.moveY, input.moveX);
    }

    // Steel-Toe Dash (unlockable mechanic changer)
    if (input.dashPressed && derived.hasSteelToeDash && this.dashCooldownMs <= 0 && this.dashRemainingMs <= 0) {
      this.dashRemainingMs = PLAYER_DASH_DURATION_MS;
      this.dashCooldownMs = PLAYER_DASH_COOLDOWN_MS;
      this.dashDirX = moveMag > 0.1 ? input.moveX / moveMag : Math.cos(this.playerFacing);
      this.dashDirY = moveMag > 0.1 ? input.moveY / moveMag : Math.sin(this.playerFacing);
      audioManager.playDash();
      this.spawnDustBurst(this.playerX, this.playerY, 0xe879f9, 8);
    }

    // Compute velocity
    let speed = 215;
    if (input.isAttacking && this.dashRemainingMs <= 0) {
      speed *= derived.attackMoveMult;
    }

    let vx = input.moveX * speed + this.playerVx;
    let vy = input.moveY * speed + this.playerVy;
    this.playerVx *= Math.pow(0.002, dtSec);
    this.playerVy *= Math.pow(0.002, dtSec);

    if (this.dashRemainingMs > 0) {
      this.dashRemainingMs = Math.max(0, this.dashRemainingMs - dtMs);
      vx = this.dashDirX * PLAYER_DASH_SPEED;
      vy = this.dashDirY * PLAYER_DASH_SPEED;

      // Steel-Toe Dash smashes cracked rubble right in front of the player!
      const aheadTx = Math.floor((this.playerX + this.dashDirX * 26) / TILE_SIZE);
      const aheadTy = Math.floor((this.playerY + this.dashDirY * 26) / TILE_SIZE);
      const hitRubble = this.rubble.get(this.rubbleKey(aheadTx, aheadTy));
      if (hitRubble) {
        if (hitRubble.hp <= hitRubble.maxHp * 0.72) {
          this.breakRubble(hitRubble, false);
        } else {
          this.damageRubble(hitRubble, 22, false);
        }
      }
    }

    const nextPos = this.resolveCircleCollisions(
      this.playerX + vx * dtSec,
      this.playerY + vy * dtSec,
      PLAYER_RADIUS,
    );
    this.playerX = nextPos.x;
    this.playerY = nextPos.y;

    this.player.setJackhammer(gameState.equippedJackhammerId);
    this.player.update(dtMs, this.playerX, this.playerY, this.playerFacing, Math.hypot(vx, vy), this.playerInvulnMs > 0);

    // Hold-to-fire jackhammer
    if (input.isAttacking && this.attackCooldownMs <= 0 && this.dashRemainingMs <= 0) {
      this.performJackhammerPulse();
    }

    // Update camera (Decision 3A: smooth follow + subtle look-ahead)
    const targetLookX = Math.cos(this.playerFacing) * (moveMag > 0.1 ? 38 : 16);
    const targetLookY = Math.sin(this.playerFacing) * (moveMag > 0.1 ? 30 : 12);
    this.lookAheadX += (targetLookX - this.lookAheadX) * Math.min(1, dtSec * 4.5);
    this.lookAheadY += (targetLookY - this.lookAheadY) * Math.min(1, dtSec * 4.5);
    this.cameraTargetX += (this.playerX + this.lookAheadX - this.cameraTargetX) * Math.min(1, dtSec * 8);
    this.cameraTargetY += (this.playerY + this.lookAheadY - this.cameraTargetY) * Math.min(1, dtSec * 8);
    this.cameras.main.centerOn(this.cameraTargetX, this.cameraTargetY);

    // Falling roof tiles (TileCollapseSystem)
    this.collapseSystem.update(dtMs, {
      level: gameState.level,
      width: this.layout.width,
      height: this.layout.height,
      playerTile: {
        tx: Math.floor(this.playerX / TILE_SIZE),
        ty: Math.floor(this.playerY / TILE_SIZE),
      },
      isTileEligible: (tx, ty) => this.isTileEligibleForCollapse(tx, ty),
      onImpact: (payload) => this.handleCollapseImpact(payload),
    });

    // Update goblins
    this.goblinSpawnTimerMs -= dtMs;
    if (this.goblinSpawnTimerMs <= 0) {
      this.goblinSpawnTimerMs = Math.max(1300, 3400 - (gameState.level - 1) * 260);
      this.trySpawnGoblin();
    }

    for (const goblin of this.goblins) {
      const dx = this.playerX - goblin.x;
      const dy = this.playerY - goblin.y;
      const dist = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);

      const moveVx = dist > 6 ? Math.cos(ang) * goblin.speed : 0;
      const moveVy = dist > 6 ? Math.sin(ang) * goblin.speed : 0;

      const gx = goblin.x + (moveVx + goblin.vx) * dtSec;
      const gy = goblin.y + (moveVy + goblin.vy) * dtSec;
      goblin.vx *= Math.pow(0.002, dtSec);
      goblin.vy *= Math.pow(0.002, dtSec);

      const resolved = this.resolveCircleCollisions(gx, gy, GOBLIN_RADIUS);
      goblin.x = resolved.x;
      goblin.y = resolved.y;
      goblin.updateVisual(dtMs, ang);

      if (dist < PLAYER_RADIUS + GOBLIN_RADIUS + 2 && this.goblinContactCooldownMs <= 0 && this.dashRemainingMs <= 0) {
        this.goblinContactCooldownMs = GOBLIN_CONTACT_COOLDOWN_MS;
        this.hurtPlayer(goblin.x, goblin.y);
      }
    }

    // Update flying Spall Ricochet shards
    for (let i = this.shards.length - 1; i >= 0; i -= 1) {
      const shard = this.shards[i];
      shard.lifeMs -= dtMs;
      shard.x += shard.vx * dtSec;
      shard.y += shard.vy * dtSec;
      shard.sprite.setPosition(shard.x, shard.y);
      shard.sprite.rotation += dtSec * 12;

      let remove = shard.lifeMs <= 0;

      // Hit goblin?
      if (!remove) {
        for (let gi = this.goblins.length - 1; gi >= 0; gi -= 1) {
          const g = this.goblins[gi];
          if (Math.hypot(g.x - shard.x, g.y - shard.y) < GOBLIN_RADIUS + 6) {
            const dead = g.takeDamage(shard.damage, shard.vx * 0.25, shard.vy * 0.25);
            this.spawnDustBurst(g.x, g.y, 0xd1d5db, 3);
            if (dead) {
              this.spawnGoldPickup(g.x, g.y, getGoblinGoldDrop(gameState.level));
              g.destroy();
              this.goblins.splice(gi, 1);
              gameState.stats.goblinsDefeated += 1;
              gameState.emitChange();
            }
            remove = true;
            break;
          }
        }
      }

      // Crack adjacent rubble?
      if (!remove) {
        const stx = Math.floor(shard.x / TILE_SIZE);
        const sty = Math.floor(shard.y / TILE_SIZE);
        const hitRubble = this.rubble.get(this.rubbleKey(stx, sty));
        if (hitRubble && shard.lifeMs < 350) {
          this.damageRubble(hitRubble, Math.round(shard.damage * 0.8), true);
          remove = true;
        }
      }

      if (remove) {
        shard.sprite.destroy();
        this.shards.splice(i, 1);
      }
    }

    // Update pickups (with Magnetic Rebar Boots attraction!)
    for (let i = this.pickups.length - 1; i >= 0; i -= 1) {
      const p = this.pickups[i];
      p.bobPhase += dtSec * 4.5;
      const dx = this.playerX - p.x;
      const dy = this.playerY - p.y;
      const dist = Math.hypot(dx, dy);

      if (dist < derived.pickupRadius) {
        const pull = 360 * (1 - dist / (derived.pickupRadius + 10));
        p.x += (dx / Math.max(1, dist)) * pull * dtSec;
        p.y += (dy / Math.max(1, dist)) * pull * dtSec;
      }

      if (p.sprite instanceof Phaser.GameObjects.Image || p.sprite instanceof Phaser.GameObjects.Container) {
        p.sprite.setPosition(p.x, p.y + Math.sin(p.bobPhase) * 2.5);
      }

      if (dist < PLAYER_RADIUS + 18) {
        if (p.kind === 'gold') {
          gameState.addGold(p.value);
          audioManager.playGold();
        } else if (p.kind === 'extra_heart') {
          const heartResult = gameState.grantExtraHeart();
          if (heartResult === 'max_up') {
            audioManager.playCarFree(true);
            gameState.pushToast('+1 MAX HEART!', 'success');
          } else if (heartResult === 'healed') {
            audioManager.playCarFree(true);
            gameState.pushToast('+1 HEART HEALED!', 'success');
          }
        } else if (p.kind === 'jackhammer' && p.jackhammerId) {
          gameState.addJackhammer(p.jackhammerId, true);
          this.player.setJackhammer(gameState.equippedJackhammerId);
          audioManager.playGold();
          gameState.pushToast(`Equipped ${JACKHAMMERS[p.jackhammerId].name}!`, 'gold');
        } else if (p.kind === 'mechanic' && p.mechanicId) {
          gameState.addMechanic(p.mechanicId);
          audioManager.playGold();
          gameState.pushToast(`Active: ${MECHANICS[p.mechanicId].name}!`, 'success');
        } else if (p.kind === 'armor' && p.armorIdx !== undefined) {
          const armorSpec = ARMOR_LOOT_POOL[p.armorIdx];
          gameState.addArmorItem(armorSpec);
          audioManager.playGold();
          gameState.pushToast(`${armorSpec.name} (+${armorSpec.armorBonus} Armor)!`, 'info');
        }
        p.sprite.destroy();
        this.pickups.splice(i, 1);
      }
    }

    // Update NPCs (trapped people rescue + merchant interaction)
    let closestMerchant: MerchantState | null = null;
    let closestMerchantDist = PLAYER_INTERACT_RADIUS;

    for (let i = this.npcs.length - 1; i >= 0; i -= 1) {
      const npc = this.npcs[i];
      npc.bobPhase += dtSec * 4;
      npc.container.setPosition(npc.x, npc.y + Math.sin(npc.bobPhase) * 2.5);
      const dist = Math.hypot(this.playerX - npc.x, this.playerY - npc.y);

      if (npc.kind === 'person' && !npc.rescued && dist < 44) {
        npc.rescued = true;
        gameState.stats.peopleRescued += 1;
        const reward = getPersonRescueGold(gameState.level);
        gameState.addGold(reward);
        audioManager.playGold();
        gameState.pushToast(`Person rescued! +${reward}g`, 'success');
        this.spawnDustBurst(npc.x, npc.y, COLORS.personCyan, 10);
        npc.container.destroy();
        this.npcs.splice(i, 1);
        continue;
      }

      if (npc.kind === 'merchant' && npc.merchant && dist < closestMerchantDist) {
        closestMerchantDist = dist;
        closestMerchant = npc.merchant;
      }
    }

    this.nearMerchant = closestMerchant;

    // Check stairs proximity
    const stairsX = (this.layout.stairsPos.tx + 0.5) * TILE_SIZE;
    const stairsY = (this.layout.stairsPos.ty + 0.5) * TILE_SIZE;
    const stairsDist = Math.hypot(this.playerX - stairsX, this.playerY - stairsY);
    this.nearStairs = stairsDist < TILE_SIZE * 1.15;

    // Update contextual prompt for keyboard/touch parity
    let newPrompt: { label: string; kind: 'merchant' | 'stairs' | 'none' } = {
      label: '',
      kind: 'none',
    };
    if (this.nearMerchant) {
      newPrompt = { label: `Shop · ${this.nearMerchant.name}`, kind: 'merchant' };
    } else if (this.nearStairs && gameState.cx5Freed) {
      newPrompt = { label: `Descend to B${gameState.level + 1}`, kind: 'stairs' };
    } else if (this.nearStairs && !gameState.cx5Freed) {
      newPrompt = { label: 'Free the 2013 CX-5 first!', kind: 'none' };
    }
    if (
      newPrompt.label !== gameState.interactPrompt.label ||
      newPrompt.kind !== gameState.interactPrompt.kind
    ) {
      gameState.interactPrompt = newPrompt;
      gameState.emitChange();
    }

    if (input.interactPressed) {
      if (this.nearMerchant) {
        const visitedNpc = this.npcs.find(
          (npc) => npc.kind === 'merchant' && npc.merchant === this.nearMerchant,
        );
        if (visitedNpc) visitedNpc.visited = true;
        this.activeMerchant = this.nearMerchant;
        eventBus.emit('ui:open-merchant', {
          ...this.nearMerchant,
          slots: this.nearMerchant.slots.map((s) => ({ ...s })),
        });
      } else if (this.nearStairs && gameState.cx5Freed) {
        this.floorTransitioning = true;
        audioManager.playCarFree(true);
        gameState.phase = 'level_clear';
        gameState.emitChange();
      }
    } else if (stairsDist < TILE_SIZE * 0.65 && gameState.cx5Freed) {
      this.floorTransitioning = true;
      audioManager.playCarFree(true);
      gameState.phase = 'level_clear';
      gameState.emitChange();
    }

    this.drawTelegraphs();
    this.drawRadarArrows();
  }
}
