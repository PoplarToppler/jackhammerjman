import Phaser from 'phaser';
import { COLORS } from '../config/constants';

export class GoblinEntity {
  readonly container: Phaser.GameObjects.Container;
  private body: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  hp: number;
  maxHp: number;
  speed: number;
  private hopPhase = Math.random() * Math.PI * 2;
  private hitFlashMs = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, hp: number, speed: number) {
    this.x = x;
    this.y = y;
    this.hp = hp;
    this.maxHp = hp;
    this.speed = speed;

    this.container = scene.add.container(x, y).setDepth(18);
    const shadow = scene.add.ellipse(0, 6, 24, 14, 0x000000, 0.35);
    this.body = scene.add.graphics();
    this.container.add([shadow, this.body]);
    this.draw(false);
  }

  private draw(hit: boolean): void {
    const g = this.body;
    g.clear();

    // Pointy ears
    g.fillStyle(hit ? 0xffffff : COLORS.goblinDark, 1);
    g.beginPath();
    g.moveTo(-4, -10);
    g.lineTo(-14, -17);
    g.lineTo(-9, -4);
    g.closePath();
    g.fillPath();

    g.beginPath();
    g.moveTo(-4, 10);
    g.lineTo(-14, 17);
    g.lineTo(-9, 4);
    g.closePath();
    g.fillPath();

    // Hunched goblin body
    g.fillStyle(hit ? 0xffffff : COLORS.goblinSkin, 1);
    g.fillCircle(0, 0, 12);
    g.lineStyle(2, 0x1a2e1a, 0.9);
    g.strokeCircle(0, 0, 12);

    // Little claws forward (+X)
    g.fillStyle(hit ? 0xffffff : 0xd9f99d, 1);
    g.fillCircle(10, -8, 3.2);
    g.fillCircle(10, 8, 3.2);

    // Glowing amber eyes
    if (!hit) {
      g.fillStyle(0xfef08a, 1);
      g.fillCircle(6, -4, 2.4);
      g.fillCircle(6, 4, 2.4);
      g.fillStyle(0x7c2d12, 1);
      g.fillCircle(7, -4, 1.1);
      g.fillCircle(7, 4, 1.1);
    }
  }

  takeDamage(amount: number, knockX: number, knockY: number): boolean {
    this.hp -= amount;
    this.vx += knockX;
    this.vy += knockY;
    this.hitFlashMs = 110;
    this.draw(true);
    return this.hp <= 0;
  }

  updateVisual(dtMs: number, facingAngle: number): void {
    this.hopPhase += (dtMs / 1000) * 10;
    const bounce = Math.abs(Math.sin(this.hopPhase)) * 2.5;
    this.container.setPosition(this.x, this.y - bounce);
    this.container.setRotation(facingAngle);

    if (this.hitFlashMs > 0) {
      this.hitFlashMs -= dtMs;
      if (this.hitFlashMs <= 0) {
        this.draw(false);
      }
    }
  }

  destroy(): void {
    this.container.destroy();
  }
}
