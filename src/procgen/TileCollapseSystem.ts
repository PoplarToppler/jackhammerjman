import {
  COLLAPSE_BASE_INTERVAL_MS,
  COLLAPSE_DAMAGE_ENABLED_FROM_LEVEL,
  COLLAPSE_MAX_PIECE_TILES,
  COLLAPSE_MAX_PLAYER_DIST_TILES,
  COLLAPSE_MIN_INTERVAL_MS,
  COLLAPSE_MIN_PLAYER_DIST_TILES,
  COLLAPSE_PIECE_EXTEND_CHANCE,
  COLLAPSE_PIECE_GROW_CHANCE,
  COLLAPSE_TELEGRAPH_MS,
} from '../config/constants';
import type { CollapseEventPayload, GridCoord } from '../config/types';
import { eventBus } from '../core/EventBus';

export interface ActiveTelegraph extends CollapseEventPayload {
  resolved: boolean;
}

export interface CollapseQuery {
  level: number;
  width: number;
  height: number;
  playerTile: GridCoord;
  isTileEligible: (tx: number, ty: number) => boolean;
  onImpact: (payload: CollapseEventPayload) => void;
}

/**
 * Schedules falling roof tiles with explicit telegraph -> impact lifecycle events.
 * MVP constraint: tiles never spawn directly on the player (canDamagePlayer = false).
 * Hook: lowering COLLAPSE_DAMAGE_ENABLED_FROM_LEVEL enables dodgeable falling impacts on later levels.
 */
export class TileCollapseSystem {
  private nextId = 1;
  private spawnTimerMs = 1800;
  private active: ActiveTelegraph[] = [];

  reset(level: number): void {
    this.active = [];
    this.spawnTimerMs = Math.max(1200, 2200 - (level - 1) * 90);
  }

  getActive(): readonly ActiveTelegraph[] {
    return this.active;
  }

  isDamageEnabledForLevel(level: number): boolean {
    return level >= COLLAPSE_DAMAGE_ENABLED_FROM_LEVEL;
  }

  private getIntervalMs(level: number): number {
    return Math.max(COLLAPSE_MIN_INTERVAL_MS, COLLAPSE_BASE_INTERVAL_MS - (level - 1) * 210);
  }

  update(dtMs: number, query: CollapseQuery): void {
    this.spawnTimerMs -= dtMs;
    if (this.spawnTimerMs <= 0) {
      this.spawnTimerMs = this.getIntervalMs(query.level);
      const count = query.level >= 4 ? 2 : 1;
      for (let i = 0; i < count; i += 1) {
        this.tryQueueCollapse(query);
      }
    }

    for (let i = this.active.length - 1; i >= 0; i -= 1) {
      const item = this.active[i];
      item.elapsedMs += dtMs;
      if (item.elapsedMs >= item.telegraphMs) {
        item.resolved = true;
        this.active.splice(i, 1);
        eventBus.emit('collapse:impact', {
          id: item.id,
          tx: item.tx,
          ty: item.ty,
          tiles: item.tiles,
          telegraphMs: item.telegraphMs,
          elapsedMs: item.elapsedMs,
          canDamagePlayer: item.canDamagePlayer,
        });
        query.onImpact(item);
      }
    }
  }

  private isTileTelegraphed(tx: number, ty: number): boolean {
    return this.active.some((a) => a.tiles.some((cell) => cell.tx === tx && cell.ty === ty));
  }

  private isSafeFromPlayer(tx: number, ty: number, query: CollapseQuery, canDamagePlayer: boolean): boolean {
    if (canDamagePlayer) return true;
    const chebDist = Math.max(Math.abs(tx - query.playerTile.tx), Math.abs(ty - query.playerTile.ty));
    return chebDist >= COLLAPSE_MIN_PLAYER_DIST_TILES;
  }

  private growPiece(seed: GridCoord, query: CollapseQuery, canDamagePlayer: boolean): GridCoord[] {
    const tiles: GridCoord[] = [{ ...seed }];
    const occupied = new Set<string>([`${seed.tx},${seed.ty}`]);
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    if (Math.random() >= COLLAPSE_PIECE_GROW_CHANCE) return tiles;

    while (tiles.length < COLLAPSE_MAX_PIECE_TILES) {
      const candidates: GridCoord[] = [];
      for (const tile of tiles) {
        for (const [dx, dy] of dirs) {
          const tx = tile.tx + dx;
          const ty = tile.ty + dy;
          const key = `${tx},${ty}`;
          if (occupied.has(key)) continue;
          if (this.isTileTelegraphed(tx, ty)) continue;
          if (!this.isSafeFromPlayer(tx, ty, query, canDamagePlayer)) continue;
          if (!query.isTileEligible(tx, ty)) continue;
          candidates.push({ tx, ty });
        }
      }
      if (candidates.length === 0) break;

      const next = candidates[Math.floor(Math.random() * candidates.length)];
      tiles.push(next);
      occupied.add(`${next.tx},${next.ty}`);

      if (Math.random() >= COLLAPSE_PIECE_EXTEND_CHANCE) break;
    }

    return tiles;
  }

  private tryQueueCollapse(query: CollapseQuery): void {
    const canDamagePlayer = this.isDamageEnabledForLevel(query.level);

    for (let attempt = 0; attempt < 40; attempt += 1) {
      const angle = Math.random() * Math.PI * 2;
      const dist =
        COLLAPSE_MIN_PLAYER_DIST_TILES +
        Math.random() * (COLLAPSE_MAX_PLAYER_DIST_TILES - COLLAPSE_MIN_PLAYER_DIST_TILES);
      const tx = Math.round(query.playerTile.tx + Math.cos(angle) * dist);
      const ty = Math.round(query.playerTile.ty + Math.sin(angle) * dist);

      if (tx <= 1 || ty <= 1 || tx >= query.width - 2 || ty >= query.height - 2) continue;

      // Hard safety rule: never drop directly on the player while dodge isn't enabled
      if (!this.isSafeFromPlayer(tx, ty, query, canDamagePlayer)) continue;

      if (this.isTileTelegraphed(tx, ty)) continue;
      if (!query.isTileEligible(tx, ty)) continue;

      const tiles = this.growPiece({ tx, ty }, query, canDamagePlayer);
      const payload: ActiveTelegraph = {
        id: this.nextId++,
        tx,
        ty,
        tiles,
        telegraphMs: COLLAPSE_TELEGRAPH_MS,
        elapsedMs: 0,
        canDamagePlayer,
        resolved: false,
      };
      this.active.push(payload);
      eventBus.emit('collapse:telegraph', payload);
      return;
    }
  }
}
