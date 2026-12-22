import Phaser from 'phaser';
import { buildProceduralTextures } from '../graphics/ProceduralTextures';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  create(): void {
    buildProceduralTextures(this);
    this.scene.start('GameScene');
  }
}
