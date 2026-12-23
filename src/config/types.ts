export type JackhammerId = 'standard' | 'wide_chisel' | 'rapid_tap' | 'seismic';

export type MechanicId =
  | 'magnetic_boots'
  | 'structural_sense'
  | 'vibration_dampeners'
  | 'spall_ricochet'
  | 'salvage_rig'
  | 'steel_toe_dash';

export type AttackShape = 'cone' | 'wide_arc' | 'narrow_ray' | 'radial';

export interface JackhammerSpec {
  id: JackhammerId;
  name: string;
  shortName: string;
  description: string;
  shape: AttackShape;
  cooldownMs: number;
  range: number;
  halfAngleRad: number; // ignored for radial
  halfWidthPx?: number; // used for narrow_ray
  enemyDamage: number;
  tileDamage: number;
  knockback: number;
  moveSpeedMult: number;
  accentColor: number;
  hexColor: string;
  shakeIntensity: number;
  shopPrice: number;
}

export interface MechanicSpec {
  id: MechanicId;
  name: string;
  shortName: string;
  description: string;
  accentColor: number;
  hexColor: string;
  shopPrice: number;
  icon: string;
}

export type ItemSlotType = 'armor' | 'gadget';

export interface ArmorSpec {
  id: string;
  name: string;
  slot: ItemSlotType;
  armorBonus: number;
  description: string;
}

export type TileKind = 'floor' | 'wall' | 'pillar';

export interface GridCoord {
  tx: number;
  ty: number;
}

export type CarOrientation = 'horizontal' | 'vertical';

export interface CarSpawn {
  id: string;
  tx: number; // top-left grid tile
  ty: number;
  widthTiles: number;
  heightTiles: number;
  orientation: CarOrientation;
  isCx5: boolean;
  color: number;
  name: string;
  perimeter: GridCoord[];
  exitDirX: number;
  exitDirY: number;
}

export interface RubbleSpawn {
  tx: number;
  ty: number;
  hp: number;
  maxHp: number;
  /** Optional predetermined reveal for guaranteed level pacing */
  forcedReveal?: RubbleRevealKind;
}

export type RubbleRevealKind = 'none' | 'gold' | 'person' | 'merchant' | 'jackhammer' | 'mechanic' | 'armor';

export interface GarageLayout {
  level: number;
  width: number;
  height: number;
  tiles: TileKind[][];
  playerSpawn: GridCoord;
  stairsPos: GridCoord;
  cars: CarSpawn[];
  rubble: RubbleSpawn[];
  stallLines: Array<{ x1: number; y1: number; x2: number; y2: number; yellow?: boolean }>;
}

export interface CollapseEventPayload {
  id: number;
  tx: number;
  ty: number;
  tiles: GridCoord[];
  telegraphMs: number;
  elapsedMs: number;
  canDamagePlayer: boolean; // Hook for future dodge mechanic
}

export interface ShopSlot {
  id: string;
  kind: 'damage' | 'armor' | 'jackhammer' | 'mechanic';
  title: string;
  description: string;
  price: number;
  purchased: boolean;
  isBonus?: boolean;
  jackhammerId?: JackhammerId;
  mechanicId?: MechanicId;
  hexColor: string;
  icon: string;
}

export interface MerchantState {
  id: string;
  name: string;
  slots: ShopSlot[];
}

export interface InputState {
  moveX: number;
  moveY: number;
  isAttacking: boolean;
  dashPressed: boolean;
  interactPressed: boolean;
}

export interface HeirloomChoice {
  kind: 'jackhammer' | 'mechanic';
  id: JackhammerId | MechanicId;
  name: string;
  description: string;
  hexColor: string;
}

export interface MetaSave {
  version: 1;
  heirloom: HeirloomChoice | null;
  bestLevel: number;
  totalRuns: number;
  totalCarsRescued: number;
  totalCx5Rescued: number;
  totalGoblinsDefeated: number;
  totalPeopleRescued: number;
}

export interface RunStats {
  level: number;
  carsRescued: number;
  cx5Rescued: number;
  peopleRescued: number;
  goblinsDefeated: number;
  goldEarned: number;
  tilesBroken: number;
}

export interface GameSnapshot {
  phase: 'menu' | 'playing' | 'paused' | 'level_clear' | 'game_over';
  level: number;
  hearts: number;
  maxHearts: number;
  armor: number;
  damageBonus: number;
  gold: number;
  cx5Freed: boolean;
  carsRemaining: number;
  carsFreedThisLevel: number;
  peopleRescued: number;
  goblinsDefeated: number;
  equippedJackhammerId: JackhammerId;
  ownedJackhammers: JackhammerId[];
  ownedMechanics: MechanicId[];
  armorItems: ArmorSpec[];
  dashReadyRatio: number; // 0..1
  hasDash: boolean;
  hasRadar: boolean;
  interactPrompt: { label: string; kind: 'merchant' | 'stairs' | 'none' };
  collapseDodgeActive: boolean;
  muted: boolean;
  touchControlsForced: boolean;
  heirloom: HeirloomChoice | null;
  toast: { id: number; text: string; tone: 'info' | 'gold' | 'danger' | 'success' } | null;
  stats: RunStats;
  meta: MetaSave;
}
