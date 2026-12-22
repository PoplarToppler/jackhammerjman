import type { InputState } from '../config/types';

/**
 * Unified input layer combining keyboard (desktop) and virtual touch controls (mobile/tablet).
 * Aiming follows decision 1B: jackhammer aims in the player's current movement/facing direction.
 */
export class InputAdapter {
  private keysDown = new Set<string>();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchAttacking = false;
  private queuedDash = false;
  private queuedInteract = false;
  private onInventoryToggle: (() => void) | null = null;
  private onPauseToggle: (() => void) | null = null;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;

  constructor() {
    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundKeyUp = (e) => this.handleKeyUp(e);
    this.boundBlur = () => this.clearAll();
  }

  attach(callbacks: { onInventoryToggle: () => void; onPauseToggle: () => void }): void {
    this.onInventoryToggle = callbacks.onInventoryToggle;
    this.onPauseToggle = callbacks.onPauseToggle;
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'Tab'
    ) {
      e.preventDefault();
    }

    if (!this.keysDown.has(code)) {
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyK') {
        this.queuedDash = true;
      } else if (code === 'KeyE') {
        this.queuedInteract = true;
      } else if (code === 'KeyI' || code === 'Tab') {
        this.onInventoryToggle?.();
      } else if (code === 'Escape' || code === 'KeyP') {
        this.onPauseToggle?.();
      }
    }
    this.keysDown.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keysDown.delete(e.code);
  }

  setTouchMove(x: number, y: number): void {
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      this.touchMoveX = x / mag;
      this.touchMoveY = y / mag;
    } else {
      this.touchMoveX = x;
      this.touchMoveY = y;
    }
  }

  setTouchAttack(active: boolean): void {
    this.touchAttacking = active;
  }

  triggerDash(): void {
    this.queuedDash = true;
  }

  triggerInteract(): void {
    this.queuedInteract = true;
  }

  clearAll(): void {
    this.keysDown.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchAttacking = false;
    this.queuedDash = false;
    this.queuedInteract = false;
  }

  sample(): InputState {
    let kx = 0;
    let ky = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) kx -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) kx += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) ky -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) ky += 1;

    const kMag = Math.hypot(kx, ky);
    if (kMag > 0) {
      kx /= kMag;
      ky /= kMag;
    }

    const useTouch = Math.hypot(this.touchMoveX, this.touchMoveY) > 0.08;
    const moveX = useTouch ? this.touchMoveX : kx;
    const moveY = useTouch ? this.touchMoveY : ky;

    const keyAttack =
      this.keysDown.has('Space') || this.keysDown.has('KeyJ') || this.keysDown.has('Enter');

    const dashPressed = this.queuedDash;
    const interactPressed = this.queuedInteract;
    this.queuedDash = false;
    this.queuedInteract = false;

    return {
      moveX,
      moveY,
      isAttacking: keyAttack || this.touchAttacking,
      dashPressed,
      interactPressed,
    };
  }
}

export const inputAdapter = new InputAdapter();
