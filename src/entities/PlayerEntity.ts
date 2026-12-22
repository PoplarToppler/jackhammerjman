import Phaser from 'phaser';
import { JACKHAMMERS } from '../config/jackhammers';
import type { JackhammerId } from '../config/types';

/**
 * Renders the top-down human character wielding a cordless jackhammer.
 * Faces +X in local space and rotates cleanly to the player's facing angle.
 */
export class PlayerEntity {
  readonly container: Phaser.GameObjects.Container;
  private bodyGraphics: Phaser.GameObjects.Graphics;
  private weaponGraphics: Phaser.GameObjects.Graphics;
  private leftBoot: Phaser.GameObjects.Ellipse;
  private rightBoot: Phaser.GameObjects.Ellipse;
  private currentJackhammer: JackhammerId = 'standard';
  private walkPhase = 0;
  private recoil = 0;
  private hurtFlashMs = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.container = scene.add.container(x, y).setDepth(20);

    // Ground shadow
    const shadow = scene.add.ellipse(-1, 3, 30, 24, 0x000000, 0.34);
    this.leftBoot = scene.add.ellipse(-2, -8, 10, 6, 0x3b2f2f, 1);
    this.rightBoot = scene.add.ellipse(-2, 8, 10, 6, 0x3b2f2f, 1);
    this.bodyGraphics = scene.add.graphics();
    this.weaponGraphics = scene.add.graphics();

    this.container.add([shadow, this.leftBoot, this.rightBoot, this.bodyGraphics, this.weaponGraphics]);

    this.drawBody(false);
    this.drawJackhammer('standard');
  }

  private drawBody(hurt: boolean): void {
    const g = this.bodyGraphics;
    g.clear();

    // Denim shoulders / torso
    g.fillStyle(hurt ? 0xffffff : 0x1d4ed8, 1);
    g.fillRoundedRect(-11, -13, 18, 26, 7);

    // High-vis foreman safety vest straps
    if (!hurt) {
      g.fillStyle(0xfacc15, 1);
      g.fillRect(-9, -11, 14, 4);
      g.fillRect(-9, 7, 14, 4);
      g.fillStyle(0xe2e8f0, 0.9);
      g.fillRect(-7, -11, 3, 22);
    }

    // Arms reaching forward to grip the jackhammer
    g.fillStyle(hurt ? 0xffffff : 0x1e40af, 1);
    g.fillRoundedRect(2, -13, 13, 6, 3);
    g.fillRoundedRect(2, 7, 13, 6, 3);

    // Work gloves
    g.fillStyle(hurt ? 0xffffff : 0xf59e0b, 1);
    g.fillCircle(14, -8, 3.8);
    g.fillCircle(14, 8, 3.8);

    // Head / yellow hard hat
    g.fillStyle(hurt ? 0xffffff : 0xfbbf24, 1);
    g.fillCircle(-1, 0, 10.5);
    g.lineStyle(1.8, 0x78350f, 0.9);
    g.strokeCircle(-1, 0, 10.5);

    // Hard hat brim facing forward (+X)
    g.fillStyle(hurt ? 0xffffff : 0xfde047, 1);
    g.fillRoundedRect(4, -7.5, 8, 15, 4);
    g.fillStyle(0xffffff, 0.35);
    g.fillRoundedRect(-5, -5, 6, 10, 3);
  }

  private drawJackhammer(id: JackhammerId): void {
    const spec = JACKHAMMERS[id];
    const g = this.weaponGraphics;
    g.clear();

    // Battery pack at rear
    g.fillStyle(0x1f2937, 1);
    g.fillRoundedRect(6, -6, 7, 12, 2);

    // T-Handle crossbar
    g.fillStyle(0x374151, 1);
    g.fillRect(11, -11, 4, 22);

    // Main motor housing (variant color)
    g.fillStyle(spec.accentColor, 1);
    if (id === 'wide_chisel') {
      g.fillRoundedRect(13, -7, 15, 14, 3);
    } else if (id === 'seismic') {
      g.fillRoundedRect(13, -9, 14, 18, 5);
    } else {
      g.fillRoundedRect(13, -5, 14, 10, 3);
    }
    g.lineStyle(1.5, 0x111827, 0.85);
    g.strokeRoundedRect(
      13,
      id === 'seismic' ? -9 : id === 'wide_chisel' ? -7 : -5,
      id === 'wide_chisel' ? 15 : 14,
      id === 'seismic' ? 18 : id === 'wide_chisel' ? 14 : 10,
      3,
    );

    // Steel chisel / tip
    g.fillStyle(0xe5e7eb, 1);
    if (id === 'wide_chisel') {
      g.beginPath();
      g.moveTo(27, -4);
      g.lineTo(36, -12);
      g.lineTo(36, 12);
      g.lineTo(27, 4);
      g.closePath();
      g.fillPath();
    } else if (id === 'rapid_tap') {
      g.fillRect(27, -2, 16, 4);
      g.fillStyle(0x38bdf8, 1);
      g.fillCircle(42, 0, 2.5);
    } else if (id === 'seismic') {
      g.fillStyle(0xc084fc, 1);
      g.fillCircle(31, 0, 6.5);
      g.lineStyle(2, 0xf3e8ff, 0.9);
      g.strokeCircle(31, 0, 6.5);
    } else {
      g.beginPath();
      g.moveTo(27, -2.8);
      g.lineTo(38, 0);
      g.lineTo(27, 2.8);
      g.closePath();
      g.fillPath();
    }
  }

  setJackhammer(id: JackhammerId): void {
    if (this.currentJackhammer === id) return;
    this.currentJackhammer = id;
    this.drawJackhammer(id);
  }

  triggerPulse(): void {
    this.recoil = 1;
  }

  triggerHurtFlash(): void {
    this.hurtFlashMs = 200;
    this.drawBody(true);
  }

  update(dtMs: number, x: number, y: number, facingAngle: number, speed: number, isInvuln: boolean): void {
    this.container.setPosition(x, y);
    this.container.setRotation(facingAngle);

    if (speed > 8) {
      this.walkPhase += (dtMs / 1000) * 14;
      const offset = Math.sin(this.walkPhase) * 4.5;
      this.leftBoot.x = -2 + offset;
      this.rightBoot.x = -2 - offset;
    } else {
      this.leftBoot.x = -2;
      this.rightBoot.x = -2;
    }

    if (this.recoil > 0) {
      this.recoil = Math.max(0, this.recoil - dtMs / 110);
      this.weaponGraphics.x = -this.recoil * 5.5 + (Math.random() - 0.5) * this.recoil * 2.2;
      this.weaponGraphics.y = (Math.random() - 0.5) * this.recoil * 2.2;
    } else {
      this.weaponGraphics.setPosition(0, 0);
    }

    if (this.hurtFlashMs > 0) {
      this.hurtFlashMs -= dtMs;
      if (this.hurtFlashMs <= 0) {
        this.drawBody(false);
      }
    }

    this.container.setAlpha(isInvuln ? (Math.floor(Date.now() / 70) % 2 === 0 ? 0.55 : 0.95) : 1);
  }

  destroy(): void {
    this.container.destroy();
  }
}
