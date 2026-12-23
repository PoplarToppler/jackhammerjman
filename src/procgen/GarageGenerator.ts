import {
  BASE_GRID_HEIGHT,
  BASE_GRID_WIDTH,
  COLORS,
  GRID_GROW_X,
  GRID_GROW_Y,
  MAX_GRID_HEIGHT,
  MAX_GRID_WIDTH,
  PILLAR_OFFSET,
  PILLAR_SPACING,
  TILE_SIZE,
} from '../config/constants';
import type { CarSpawn, GarageLayout, GridCoord, RubbleSpawn, TileKind } from '../config/types';

const CAR_PALETTE = [
  { color: 0x3b82f6, name: 'Blue Sedan' },
  { color: 0xef4444, name: 'Red Hatchback' },
  { color: 0x10b981, name: 'Emerald Coupe' },
  { color: 0xf59e0b, name: 'Amber Wagon' },
  { color: 0x64748b, name: 'Slate Crossover' },
  { color: 0xec4899, name: 'Berry Compact' },
];

export function computeGridSize(level: number): { width: number; height: number } {
  const width = Math.min(MAX_GRID_WIDTH, BASE_GRID_WIDTH + (level - 1) * GRID_GROW_X);
  const height = Math.min(MAX_GRID_HEIGHT, BASE_GRID_HEIGHT + (level - 1) * GRID_GROW_Y);
  return { width, height };
}

function keyOf(tx: number, ty: number): string {
  return `${tx},${ty}`;
}

export function getCarPerimeter(
  tx: number,
  ty: number,
  w: number,
  h: number,
  tiles: TileKind[][],
  gridW: number,
  gridH: number,
): GridCoord[] {
  const perimeter: GridCoord[] = [];
  for (let y = ty - 1; y <= ty + h; y += 1) {
    for (let x = tx - 1; x <= tx + w; x += 1) {
      const inside = x >= tx && x < tx + w && y >= ty && y < ty + h;
      if (inside) continue;
      if (x <= 0 || y <= 0 || x >= gridW - 1 || y >= gridH - 1) continue;
      if (tiles[y][x] === 'floor') {
        perimeter.push({ tx: x, ty: y });
      }
    }
  }
  return perimeter;
}

export function generateGarageLayout(level: number, rng: () => number = Math.random): GarageLayout {
  const { width, height } = computeGridSize(level);
  const tiles: TileKind[][] = [];
  const stallLines: GarageLayout['stallLines'] = [];

  for (let y = 0; y < height; y += 1) {
    const row: TileKind[] = [];
    for (let x = 0; x < width; x += 1) {
      const isBorder = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      row.push(isBorder ? 'wall' : 'floor');
    }
    tiles.push(row);
  }

  // Place structural garage pillars on a clean grid
  for (let y = PILLAR_OFFSET; y < height - 3; y += PILLAR_SPACING) {
    for (let x = PILLAR_OFFSET; x < width - 3; x += PILLAR_SPACING) {
      tiles[y][x] = 'pillar';
    }
  }

  // Decorative parking stall paint lines along horizontal aisles
  for (let y = PILLAR_OFFSET - 1; y < height - 4; y += PILLAR_SPACING) {
    // Yellow drive-lane centerline
    stallLines.push({
      x1: TILE_SIZE * 2,
      y1: (y + 3.5) * TILE_SIZE,
      x2: (width - 2) * TILE_SIZE,
      y2: (y + 3.5) * TILE_SIZE,
      yellow: true,
    });
    // White parking stall dividers
    for (let x = 2; x < width - 2; x += 2) {
      if (tiles[y][x] === 'pillar') continue;
      stallLines.push({
        x1: x * TILE_SIZE,
        y1: (y + 0.15) * TILE_SIZE,
        x2: x * TILE_SIZE,
        y2: (y + 1.85) * TILE_SIZE,
      });
    }
  }

  const playerSpawn: GridCoord = { tx: 3, ty: Math.floor(height / 2) };
  // Ensure player spawn area is completely free of pillars
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const sx = playerSpawn.tx + dx;
      const sy = playerSpawn.ty + dy;
      if (sx > 0 && sy > 0 && sx < width - 1 && sy < height - 1) {
        tiles[sy][sx] = 'floor';
      }
    }
  }

  // Place stairs down on far right half
  const stairsPos: GridCoord = {
    tx: width - 4,
    ty: Math.max(4, Math.min(height - 5, Math.floor(height / 2) + (rng() < 0.5 ? -5 : 5))),
  };
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const sx = stairsPos.tx + dx;
      const sy = stairsPos.ty + dy;
      if (sx > 0 && sy > 0 && sx < width - 1 && sy < height - 1) {
        tiles[sy][sx] = 'floor';
      }
    }
  }

  const reserved = new Set<string>();
  const reserveRect = (x0: number, y0: number, w: number, h: number, pad = 0) => {
    for (let y = y0 - pad; y < y0 + h + pad; y += 1) {
      for (let x = x0 - pad; x < x0 + w + pad; x += 1) {
        reserved.add(keyOf(x, y));
      }
    }
  };

  reserveRect(playerSpawn.tx - 2, playerSpawn.ty - 2, 5, 5);
  reserveRect(stairsPos.tx - 1, stairsPos.ty - 1, 3, 3);

  const cars: CarSpawn[] = [];
  const totalCars = Math.min(7, 3 + Math.floor((level + 1) / 2));

  const tryPlaceCar = (isCx5: boolean, index: number): boolean => {
    for (let attempt = 0; attempt < 180; attempt += 1) {
      const orientation = rng() < 0.65 ? 'horizontal' : 'vertical';
      const w = orientation === 'horizontal' ? 3 : 2;
      const h = orientation === 'horizontal' ? 2 : 3;

      const minX = isCx5 ? Math.floor(width * 0.4) : 4;
      const maxX = width - w - 3;
      const minY = 3;
      const maxY = height - h - 3;
      if (maxX <= minX || maxY <= minY) return false;

      const tx = minX + Math.floor(rng() * (maxX - minX));
      const ty = minY + Math.floor(rng() * (maxY - minY));

      // Keep clear of reserved areas & pillars
      let blocked = false;
      for (let y = ty - 1; y <= ty + h; y += 1) {
        for (let x = tx - 1; x <= tx + w; x += 1) {
          const inside = x >= tx && x < tx + w && y >= ty && y < ty + h;
          if (inside && (tiles[y][x] !== 'floor' || reserved.has(keyOf(x, y)))) {
            blocked = true;
            break;
          }
          if (!inside && tiles[y][x] === 'pillar') {
            // Allow pillar adjacent only on corner? Better to keep full ring clean for crisp 5A clearing
            blocked = true;
            break;
          }
        }
        if (blocked) break;
      }
      if (blocked) continue;

      // Also avoid overlapping existing car footprints + 2 tile spacing
      for (const other of cars) {
        const overlaps =
          tx < other.tx + other.widthTiles + 2 &&
          tx + w + 2 > other.tx &&
          ty < other.ty + other.heightTiles + 2 &&
          ty + h + 2 > other.ty;
        if (overlaps) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const perimeter = getCarPerimeter(tx, ty, w, h, tiles, width, height);
      if (perimeter.length < 6) continue;

      const paletteEntry = CAR_PALETTE[Math.floor(rng() * CAR_PALETTE.length)];
      const exitDirX =
        orientation === 'horizontal' ? (tx + w / 2 < width / 2 ? -1 : 1) : 0;
      const exitDirY =
        orientation === 'vertical' ? (ty + h / 2 < height / 2 ? -1 : 1) : 0;

      cars.push({
        id: isCx5 ? `cx5-lvl-${level}` : `car-${level}-${index}`,
        tx,
        ty,
        widthTiles: w,
        heightTiles: h,
        orientation,
        isCx5,
        color: isCx5 ? COLORS.cx5Silver : paletteEntry.color,
        name: isCx5 ? '2013 silver Mazda CX-5' : paletteEntry.name,
        perimeter,
        exitDirX,
        exitDirY,
      });

      reserveRect(tx, ty, w, h, 0);
      return true;
    }
    return false;
  };

  // Guarantee the 2013 silver Mazda CX-5 on every level
  tryPlaceCar(true, 0);
  // Fallback in the unlikely event random placement failed
  if (!cars.some((c) => c.isCx5)) {
    const tx = Math.max(6, Math.floor(width * 0.55));
    const ty = Math.max(4, Math.floor(height * 0.5));
    for (let y = ty - 1; y <= ty + 2; y += 1) {
      for (let x = tx - 1; x <= tx + 3; x += 1) {
        if (x > 0 && y > 0 && x < width - 1 && y < height - 1) {
          tiles[y][x] = 'floor';
        }
      }
    }
    cars.push({
      id: `cx5-lvl-${level}`,
      tx,
      ty,
      widthTiles: 3,
      heightTiles: 2,
      orientation: 'horizontal',
      isCx5: true,
      color: COLORS.cx5Silver,
      name: '2013 silver Mazda CX-5',
      perimeter: getCarPerimeter(tx, ty, 3, 2, tiles, width, height),
      exitDirX: 1,
      exitDirY: 0,
    });
    reserveRect(tx, ty, 3, 2, 0);
  }

  for (let i = 1; i < totalCars; i += 1) {
    tryPlaceCar(false, i);
  }

  // Build rubble map
  const rubbleMap = new Map<string, RubbleSpawn>();
  const baseRubbleHp = 30 + (level - 1) * 7;

  const addRubble = (tx: number, ty: number, hpMult = 1, forcedReveal?: RubbleSpawn['forcedReveal']) => {
    const k = keyOf(tx, ty);
    if (rubbleMap.has(k)) return;
    if (tx <= 0 || ty <= 0 || tx >= width - 1 || ty >= height - 1) return;
    if (tiles[ty][tx] !== 'floor') return;
    if (reserved.has(k)) return;
    const hp = Math.round(baseRubbleHp * hpMult);
    rubbleMap.set(k, { tx, ty, hp, maxHp: hp, forcedReveal });
  };

  // Surround every trapped car's full perimeter (5A) with fallen roof rubble
  for (const car of cars) {
    for (const p of car.perimeter) {
      // Leave at most 0 blocked — full perimeter is wrapped so clearing feels deliberate
      const hpMult = car.isCx5 ? 1.15 : 0.95;
      addRubble(p.tx, p.ty, hpMult);
    }
  }

  // Scatter natural collapsed rubble clusters across the garage
  const targetClusters = Math.round((width * height) / 72);
  for (let i = 0; i < targetClusters; i += 1) {
    const cx = 2 + Math.floor(rng() * (width - 4));
    const cy = 2 + Math.floor(rng() * (height - 4));
    const clusterSize = 3 + Math.floor(rng() * 5);
    let x = cx;
    let y = cy;
    for (let s = 0; s < clusterSize; s += 1) {
      addRubble(x, y, 0.85 + rng() * 0.45);
      const dir = Math.floor(rng() * 4);
      if (dir === 0) x += 1;
      else if (dir === 1) x -= 1;
      else if (dir === 2) y += 1;
      else y -= 1;
    }
  }

  // Ensure a couple of rubble tiles near spawn contain a fun early unearth (including 1 guaranteed merchant per level!)
  const rubbleList = Array.from(rubbleMap.values());
  const nearPlayer = rubbleList
    .filter((r) => {
      const dist = Math.hypot(r.tx - playerSpawn.tx, r.ty - playerSpawn.ty);
      return dist >= 3.2 && dist <= 12;
    })
    .sort((a, b) => {
      const da = Math.hypot(a.tx - playerSpawn.tx, a.ty - playerSpawn.ty);
      const db = Math.hypot(b.tx - playerSpawn.tx, b.ty - playerSpawn.ty);
      return da - db;
    });

  if (nearPlayer.length > 0) {
    nearPlayer[0].forcedReveal = 'gold';
  }
  if (nearPlayer.length > 2) {
    nearPlayer[2].forcedReveal = 'merchant';
  } else if (rubbleList.length > 0) {
    rubbleList[Math.floor(rubbleList.length / 2)].forcedReveal = 'merchant';
  }
  if (nearPlayer.length > 4) {
    nearPlayer[4].forcedReveal = 'person';
  }

  return {
    level,
    width,
    height,
    tiles,
    playerSpawn,
    stairsPos,
    cars,
    rubble: rubbleList,
    stallLines,
  };
}
