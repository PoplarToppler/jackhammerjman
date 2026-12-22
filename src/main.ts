import Phaser from 'phaser';
import './style.css';
import { COLORS } from './config/constants';
import { audioManager } from './core/AudioManager';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { inputAdapter } from './systems/InputAdapter';
import { OverlayManager } from './ui/OverlayManager';

const overlayRoot = document.getElementById('ui-overlay');
if (!overlayRoot) {
  throw new Error('Missing #ui-overlay root element');
}

const overlay = new OverlayManager(overlayRoot);

inputAdapter.attach({
  onInventoryToggle: () => overlay.toggleInventory(),
  onPauseToggle: () => overlay.handleEscape(),
});

// Unlock Web Audio on first user interaction
const unlockAudio = () => {
  audioManager.unlock();
  window.removeEventListener('pointerdown', unlockAudio);
  window.removeEventListener('keydown', unlockAudio);
};
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  backgroundColor: COLORS.bg,
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  scene: [BootScene, GameScene],
};

new Phaser.Game(config);
