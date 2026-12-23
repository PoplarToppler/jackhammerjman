export const TILE_SIZE = 48;

// Garage sizing grows gently each level (6A)
export const BASE_GRID_WIDTH = 36;
export const BASE_GRID_HEIGHT = 28;
export const GRID_GROW_X = 4;
export const GRID_GROW_Y = 3;
export const MAX_GRID_WIDTH = 70;
export const MAX_GRID_HEIGHT = 54;

// Structural garage rhythm (pillars spaced like a real parking deck)
export const PILLAR_SPACING = 6;
export const PILLAR_OFFSET = 4;

// Player baseline
export const PLAYER_START_HEARTS = 5;
export const PLAYER_MAX_HEARTS = 20;
export const PLAYER_BASE_SPEED = 215; // px/sec
export const PLAYER_RADIUS = 14;
export const PLAYER_INVULN_MS = 950;
export const PLAYER_ATTACK_MOVE_MULT = 0.62; // Overridden to 1.0 by Vibration Dampeners
export const PLAYER_DASH_SPEED = 560;
export const PLAYER_DASH_DURATION_MS = 190;
export const PLAYER_DASH_COOLDOWN_MS = 1050;
export const PLAYER_BASE_PICKUP_RADIUS = 62;
export const PLAYER_MAGNET_PICKUP_RADIUS = 185;
export const PLAYER_INTERACT_RADIUS = 88;

// Tile collapse rules (6A — extensible hook for later dodge mechanic)
export const COLLAPSE_TELEGRAPH_MS = 1650;
export const COLLAPSE_MIN_PLAYER_DIST_TILES = 3; // Never spawns directly on player
export const COLLAPSE_MAX_PLAYER_DIST_TILES = 11;
export const COLLAPSE_MAX_PIECE_TILES = 12;
export const COLLAPSE_PIECE_GROW_CHANCE = 0.25;
export const COLLAPSE_PIECE_EXTEND_CHANCE = 0.6;
export const COLLAPSE_BASE_INTERVAL_MS = 3100;
export const COLLAPSE_MIN_INTERVAL_MS = 1150;
export const COLLAPSE_DAMAGE_ENABLED_FROM_LEVEL = 99; // Hook: lower this later to enable dodgeable impacts!

// Goblins
export const GOBLIN_BASE_SPEED = 108;
export const GOBLIN_BASE_HP = 28;
export const GOBLIN_BASE_MAX_ACTIVE = 7;
export const GOBLIN_RADIUS = 13;
export const GOBLIN_CONTACT_COOLDOWN_MS = 700;

// Colors (2A: stylized concrete / industrial parking deck)
export const COLORS = {
  bg: 0x101419,
  concreteA: 0x3b424b,
  concreteB: 0x353c45,
  concreteEdge: 0x262c33,
  lanePaint: 0xd9a738,
  stallPaint: 0xd0d6de,
  wall: 0x20252c,
  wallTop: 0x2c333c,
  hazardYellow: 0xf5b82e,
  hazardDark: 0x1b1f25,
  pillar: 0x4b535e,
  pillarBand: 0xf5b82e,
  rubbleDark: 0x555c65,
  rubbleMid: 0x767f89,
  rubbleLight: 0x9aa3ad,
  rubbleRebar: 0xb4532a,
  cx5Silver: 0xc7ced6,
  cx5Glass: 0x2c3f52,
  stairsGreen: 0x22c55e,
  stairsLocked: 0x64748b,
  merchantPurple: 0x9333ea,
  personCyan: 0x38bdf8,
  gold: 0xfacc15,
  heart: 0xef4444,
  goblinSkin: 0x4f9d4a,
  goblinDark: 0x2f682c,
} as const;
