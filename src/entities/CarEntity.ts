import Phaser from 'phaser';
import { COLORS, TILE_SIZE } from '../config/constants';
import type { CarSpawn } from '../config/types';

export class CarEntity {
  readonly data: CarSpawn;
  readonly container: Phaser.GameObjects.Container;
  readonly bodyRect: Phaser.Geom.Rectangle;
  private beacon: Phaser.GameObjects.Arc | null = null;
  private label: Phaser.GameObjects.Text | null = null;
  private remainingBadge: Phaser.GameObjects.Text;
  freed = false;
  drivingOff = false;

  constructor(scene: Phaser.Scene, data: CarSpawn) {
    this.data = data;
    const x = data.tx * TILE_SIZE;
    const y = data.ty * TILE_SIZE;
    const w = data.widthTiles * TILE_SIZE;
    const h = data.heightTiles * TILE_SIZE;
    this.bodyRect = new Phaser.Geom.Rectangle(x + 6, y + 6, w - 12, h - 12);

    this.container = scene.add.container(x + w / 2, y + h / 2).setDepth(12);

    // Hero beacon ring around the 2013 silver Mazda CX-5
    if (data.isCx5) {
      this.beacon = scene.add.circle(0, 0, Math.max(w, h) * 0.58, 0x38bdf8, 0.14);
      this.beacon.setStrokeStyle(3, 0x38bdf8, 0.85);
      this.container.add(this.beacon);
      scene.tweens.add({
        targets: this.beacon,
        scale: { from: 0.95, to: 1.08 },
        alpha: { from: 0.85, to: 0.35 },
        duration: 950,
        yoyo: true,
        repeat: -1,
      });
    }

    const g = scene.add.graphics();
    const bw = w - 16;
    const bh = h - 16;
    const halfW = bw / 2;
    const halfH = bh / 2;

    // Ground shadow
    g.fillStyle(0x000000, 0.42);
    g.fillRoundedRect(-halfW + 4, -halfH + 6, bw, bh, 14);

    // Tires peeking out
    g.fillStyle(0x111318, 1);
    if (data.orientation === 'horizontal') {
      g.fillRoundedRect(-halfW + 14, -halfH - 3, 22, 7, 2);
      g.fillRoundedRect(halfW - 36, -halfH - 3, 22, 7, 2);
      g.fillRoundedRect(-halfW + 14, halfH - 4, 22, 7, 2);
      g.fillRoundedRect(halfW - 36, halfH - 4, 22, 7, 2);
    } else {
      g.fillRoundedRect(-halfW - 3, -halfH + 14, 7, 22, 2);
      g.fillRoundedRect(-halfW - 3, halfH - 36, 7, 22, 2);
      g.fillRoundedRect(halfW - 4, -halfH + 14, 7, 22, 2);
      g.fillRoundedRect(halfW - 4, halfH - 36, 7, 22, 2);
    }

    // Car body shell
    g.fillStyle(data.color, 1);
    g.fillRoundedRect(-halfW, -halfH, bw, bh, 14);
    g.lineStyle(2.5, data.isCx5 ? 0x94a3b8 : 0x0f172a, 0.9);
    g.strokeRoundedRect(-halfW, -halfH, bw, bh, 14);

    // Roof + windows
    g.fillStyle(COLORS.cx5Glass, 0.92);
    if (data.orientation === 'horizontal') {
      g.fillRoundedRect(-halfW + 20, -halfH + 9, bw - 42, bh - 18, 8);
      // Roof panel
      g.fillStyle(data.color, 1);
      g.fillRoundedRect(-halfW + 34, -halfH + 12, bw - 68, bh - 24, 6);
      // SUV roof rails on the 2013 Mazda CX-5
      if (data.isCx5) {
        g.lineStyle(2, 0x475569, 0.95);
        g.lineBetween(-halfW + 36, -halfH + 17, halfW - 36, -halfH + 17);
        g.lineBetween(-halfW + 36, halfH - 17, halfW - 36, halfH - 17);
      }
      // Headlights & taillights
      g.fillStyle(0xfef08a, 1);
      g.fillRect(halfW - 5, -halfH + 12, 5, 13);
      g.fillRect(halfW - 5, halfH - 25, 5, 13);
      g.fillStyle(0xef4444, 1);
      g.fillRect(-halfW, -halfH + 12, 5, 12);
      g.fillRect(-halfW, halfH - 24, 5, 12);
    } else {
      g.fillRoundedRect(-halfW + 9, -halfH + 20, bw - 18, bh - 42, 8);
      g.fillStyle(data.color, 1);
      g.fillRoundedRect(-halfW + 12, -halfH + 34, bw - 24, bh - 68, 6);
      if (data.isCx5) {
        g.lineStyle(2, 0x475569, 0.95);
        g.lineBetween(-halfW + 17, -halfH + 36, -halfW + 17, halfH - 36);
        g.lineBetween(halfW - 17, -halfH + 36, halfW - 17, halfH - 36);
      }
      g.fillStyle(0xfef08a, 1);
      g.fillRect(-halfW + 12, -halfH, 13, 5);
      g.fillRect(halfW - 25, -halfH, 13, 5);
      g.fillStyle(0xef4444, 1);
      g.fillRect(-halfW + 12, halfH - 5, 12, 5);
      g.fillRect(halfW - 24, halfH - 5, 12, 5);
    }

    // Subtle body shine
    g.fillStyle(0xffffff, data.isCx5 ? 0.35 : 0.16);
    g.fillRoundedRect(-halfW + 10, -halfH + 6, bw - 20, 10, 4);

    this.container.add(g);

    if (data.isCx5) {
      this.label = scene.add
        .text(0, -halfH - 18, '2013 CX-5', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#0f172a',
          backgroundColor: '#f4f6f9',
          padding: { x: 6, y: 2 },
        })
        .setOrigin(0.5);
      this.container.add(this.label);
    }

    this.remainingBadge = scene.add
      .text(0, 0, '', {
        fontFamily: 'monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#fef08a',
        backgroundColor: '#111827cc',
        padding: { x: 5, y: 2 },
      })
      .setOrigin(0.5);
    this.container.add(this.remainingBadge);
  }

  getCenter(): { x: number; y: number } {
    return { x: this.container.x, y: this.container.y };
  }

  setRemainingRubble(count: number): void {
    if (this.freed || count <= 0) {
      this.remainingBadge.setVisible(false);
    } else {
      this.remainingBadge.setVisible(true);
      this.remainingBadge.setText(`${count} left`);
    }
  }

  driveOff(scene: Phaser.Scene, onComplete: () => void): void {
    this.freed = true;
    this.drivingOff = true;
    this.remainingBadge.setVisible(false);
    if (this.beacon) this.beacon.destroy();
    if (this.label) this.label.destroy();

    const dx = this.data.exitDirX * 920;
    const dy = this.data.exitDirY * 920;

    // Orient toward exit direction
    scene.tweens.add({
      targets: this.container,
      x: this.container.x + dx,
      y: this.container.y + dy,
      alpha: { from: 1, to: 0 },
      duration: 900,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        this.container.destroy();
        onComplete();
      },
    });
  }

  destroy(): void {
    this.container.destroy();
  }
}
