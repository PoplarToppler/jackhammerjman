import Phaser from 'phaser';
import { COLORS, TILE_SIZE } from '../config/constants';

/**
 * Generates stylized procedural Canvas textures for MVP (Decision 2A).
 * Keeping all texture creation in one module makes swapping in sprite sheets later trivial.
 */
export function buildProceduralTextures(scene: Phaser.Scene): void {
  makeConcreteTile(scene, 'floor_a', COLORS.concreteA, 11);
  makeConcreteTile(scene, 'floor_b', COLORS.concreteB, 29);
  makeWallTile(scene);
  makePillarTile(scene);
  makeRubbleTile(scene, 'rubble_0', 0);
  makeRubbleTile(scene, 'rubble_1', 1);
  makeRubbleTile(scene, 'rubble_2', 2);
  makeStairsTile(scene, 'stairs_locked', false);
  makeStairsTile(scene, 'stairs_open', true);
  makeParticleDot(scene);
  makeCoinTexture(scene);
  makeHeartTexture(scene);
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeConcreteTile(scene: Phaser.Scene, key: string, baseHex: number, seed: number): void {
  const g = scene.make.graphics({ x: 0, y: 0 });
  const rng = seededRand(seed);

  g.fillStyle(baseHex, 1);
  g.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

  // Subtle concrete slab seam border
  g.lineStyle(1, COLORS.concreteEdge, 0.35);
  g.strokeRect(0.5, 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

  // Aggregate grain speckles
  for (let i = 0; i < 26; i += 1) {
    const px = rng() * (TILE_SIZE - 2) + 1;
    const py = rng() * (TILE_SIZE - 2) + 1;
    const size = rng() < 0.7 ? 1.5 : 2.5;
    const bright = rng() < 0.5;
    g.fillStyle(bright ? 0xffffff : 0x000000, bright ? 0.05 : 0.07);
    g.fillRect(px, py, size, size);
  }

  g.generateTexture(key, TILE_SIZE, TILE_SIZE);
  g.destroy();
}

function makeWallTile(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 });
  g.fillStyle(COLORS.wall, 1);
  g.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

  // Raised concrete cap
  g.fillStyle(COLORS.wallTop, 1);
  g.fillRect(2, 2, TILE_SIZE - 4, TILE_SIZE - 10);

  // Inner hazard bevel stripe
  g.fillStyle(COLORS.hazardYellow, 0.85);
  g.fillRect(0, TILE_SIZE - 7, TILE_SIZE, 5);
  g.fillStyle(COLORS.hazardDark, 0.9);
  for (let x = -8; x < TILE_SIZE + 8; x += 12) {
    g.beginPath();
    g.moveTo(x, TILE_SIZE - 7);
    g.lineTo(x + 6, TILE_SIZE - 7);
    g.lineTo(x + 2, TILE_SIZE - 2);
    g.lineTo(x - 4, TILE_SIZE - 2);
    g.closePath();
    g.fillPath();
  }

  g.lineStyle(1, 0x0f1217, 0.8);
  g.strokeRect(0.5, 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

  g.generateTexture('wall_tile', TILE_SIZE, TILE_SIZE);
  g.destroy();
}

function makePillarTile(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 });
  // Base shadow
  g.fillStyle(0x000000, 0.35);
  g.fillRoundedRect(4, 6, TILE_SIZE - 4, TILE_SIZE - 4, 5);

  // Yellow safety bumper base
  g.fillStyle(COLORS.pillarBand, 1);
  g.fillRoundedRect(3, 3, TILE_SIZE - 6, TILE_SIZE - 6, 5);

  // Black diagonal hazard stripes on bumper
  g.fillStyle(COLORS.hazardDark, 0.9);
  for (let i = 0; i < 4; i += 1) {
    g.fillRect(6 + i * 10, TILE_SIZE - 10, 5, 6);
  }

  // Concrete structural column top
  g.fillStyle(COLORS.pillar, 1);
  g.fillRoundedRect(6, 5, TILE_SIZE - 12, TILE_SIZE - 14, 4);
  g.fillStyle(0xffffff, 0.12);
  g.fillRoundedRect(8, 7, TILE_SIZE - 16, 10, 2);

  g.lineStyle(2, 0x1b2028, 0.9);
  g.strokeRoundedRect(3, 3, TILE_SIZE - 6, TILE_SIZE - 6, 5);

  g.generateTexture('pillar_tile', TILE_SIZE, TILE_SIZE);
  g.destroy();
}

function makeRubbleTile(scene: Phaser.Scene, key: string, damageStage: 0 | 1 | 2): void {
  const g = scene.make.graphics({ x: 0, y: 0 });
  const rng = seededRand(101 + damageStage * 37);

  // Drop shadow
  g.fillStyle(0x000000, 0.36);
  g.fillRoundedRect(3, 6, TILE_SIZE - 4, TILE_SIZE - 4, 6);

  // Base broken slab footprint
  const pad = damageStage === 0 ? 2 : damageStage === 1 ? 4 : 7;
  g.fillStyle(COLORS.rubbleDark, 1);
  g.fillRoundedRect(pad, pad, TILE_SIZE - pad * 2, TILE_SIZE - pad * 2, 6);

  // Chunky concrete facets
  const chunks = damageStage === 0 ? 7 : damageStage === 1 ? 6 : 5;
  for (let i = 0; i < chunks; i += 1) {
    const cx = pad + 4 + rng() * (TILE_SIZE - pad * 2 - 14);
    const cy = pad + 4 + rng() * (TILE_SIZE - pad * 2 - 14);
    const cw = 8 + rng() * 11;
    const ch = 7 + rng() * 10;
    g.fillStyle(rng() < 0.55 ? COLORS.rubbleMid : COLORS.rubbleLight, 0.95);
    g.fillRoundedRect(cx, cy, cw, ch, 2);
  }

  // Exposed rusted rebar rod
  g.lineStyle(2.5, COLORS.rubbleRebar, 0.9);
  g.beginPath();
  g.moveTo(pad + 5, TILE_SIZE * 0.28);
  g.lineTo(TILE_SIZE - pad - 4, TILE_SIZE * 0.62);
  g.strokePath();

  // Crack lines based on damage stage
  if (damageStage >= 1) {
    g.lineStyle(2, 0x15191f, 0.92);
    g.beginPath();
    g.moveTo(TILE_SIZE * 0.22, TILE_SIZE * 0.16);
    g.lineTo(TILE_SIZE * 0.48, TILE_SIZE * 0.48);
    g.lineTo(TILE_SIZE * 0.78, TILE_SIZE * 0.34);
    g.strokePath();
  }
  if (damageStage >= 2) {
    g.lineStyle(2.5, 0x0f1217, 0.98);
    g.beginPath();
    g.moveTo(TILE_SIZE * 0.48, TILE_SIZE * 0.48);
    g.lineTo(TILE_SIZE * 0.34, TILE_SIZE * 0.84);
    g.moveTo(TILE_SIZE * 0.48, TILE_SIZE * 0.48);
    g.lineTo(TILE_SIZE * 0.82, TILE_SIZE * 0.74);
    g.strokePath();
  }

  g.lineStyle(1.5, 0x1c2128, 0.9);
  g.strokeRoundedRect(pad, pad, TILE_SIZE - pad * 2, TILE_SIZE - pad * 2, 6);

  g.generateTexture(key, TILE_SIZE, TILE_SIZE);
  g.destroy();
}

function makeStairsTile(scene: Phaser.Scene, key: string, open: boolean): void {
  const size = TILE_SIZE * 2;
  const g = scene.make.graphics({ x: 0, y: 0 });

  g.fillStyle(0x13171d, 1);
  g.fillRoundedRect(4, 4, size - 8, size - 8, 8);

  // Descending stair treads
  for (let i = 0; i < 6; i += 1) {
    const shade = open ? 0x2a3f34 : 0x2f3640;
    g.fillStyle(shade, 1 - i * 0.1);
    g.fillRect(14, 16 + i * 11, size - 28, 8);
  }

  // Border frame
  g.lineStyle(4, open ? COLORS.stairsGreen : COLORS.stairsLocked, 1);
  g.strokeRoundedRect(6, 6, size - 12, size - 12, 8);

  if (!open) {
    // Caution bars while CX-5 is still trapped
    g.lineStyle(5, COLORS.hazardYellow, 0.88);
    g.beginPath();
    g.moveTo(14, 24);
    g.lineTo(size - 14, size - 24);
    g.moveTo(size - 14, 24);
    g.lineTo(14, size - 24);
    g.strokePath();
  } else {
    // Downward arrow
    g.fillStyle(COLORS.stairsGreen, 0.95);
    g.beginPath();
    g.moveTo(size / 2, size - 16);
    g.lineTo(size / 2 - 16, size - 36);
    g.lineTo(size / 2 + 16, size - 36);
    g.closePath();
    g.fillPath();
  }

  g.generateTexture(key, size, size);
  g.destroy();
}

function makeParticleDot(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 });
  g.fillStyle(0xffffff, 1);
  g.fillRect(0, 0, 6, 6);
  g.generateTexture('particle_dot', 6, 6);
  g.destroy();
}

function makeCoinTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 });
  g.fillStyle(0x92400e, 1);
  g.fillCircle(9, 9, 8);
  g.fillStyle(COLORS.gold, 1);
  g.fillCircle(9, 9, 6.5);
  g.fillStyle(0xfef08a, 1);
  g.fillCircle(7, 7, 2.2);
  g.generateTexture('pickup_gold', 18, 18);
  g.destroy();
}

function makeHeartTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 });
  g.fillStyle(0xffffff, 0.95);
  g.fillCircle(12, 12, 11);
  g.fillStyle(COLORS.heart, 1);
  g.fillCircle(8.5, 9.5, 4.2);
  g.fillCircle(15.5, 9.5, 4.2);
  g.beginPath();
  g.moveTo(4.6, 11);
  g.lineTo(12, 19.2);
  g.lineTo(19.4, 11);
  g.closePath();
  g.fillPath();
  g.generateTexture('pickup_heart', 24, 24);
  g.destroy();
}
