import { JACKHAMMERS } from '../config/jackhammers';
import { MECHANICS } from '../config/mechanics';
import type { GameSnapshot, HeirloomChoice, MerchantState } from '../config/types';
import { eventBus } from '../core/EventBus';
import { gameState } from '../core/GameState';
import { inputAdapter } from '../systems/InputAdapter';

function isTouchCapable(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches)
  );
}

/**
 * Lightweight HTML/CSS overlay decoupled from Phaser via EventBus.
 * Manages HUD, Inventory modal, Merchant shop, Touch virtual controls, and Run/Heirloom screens.
 */
export class OverlayManager {
  private root: HTMLElement;
  private hudLayer: HTMLElement;
  private touchMount: HTMLElement;
  private modalLayer: HTMLElement;
  private lastTouchSig = '';
  private snapshot: GameSnapshot = gameState.getSnapshot();
  private inventoryOpen = false;
  private merchantOpen: MerchantState | null = null;
  private selectedHeirloomKey: string | null = null;
  private joystickPointerId: number | null = null;
  private attackPointerId: number | null = null;
  private touchAutoDetected = isTouchCapable();

  constructor(root: HTMLElement) {
    this.root = root;
    this.hudLayer = document.createElement('div');
    this.hudLayer.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;justify-content:space-between;pointer-events:none;';
    this.touchMount = document.createElement('div');
    this.touchMount.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    this.modalLayer = document.createElement('div');
    this.modalLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    this.root.append(this.hudLayer, this.touchMount, this.modalLayer);
    this.bindEvents();
    this.render();
  }

  private bindEvents(): void {
    eventBus.on('state:changed', (snap) => {
      this.snapshot = snap;
      if (snap.phase === 'game_over' && !this.selectedHeirloomKey) {
        const current = snap.heirloom;
        if (current) {
          this.selectedHeirloomKey = `${current.kind}:${current.id}`;
        }
      }
      this.render();
    });

    eventBus.on('ui:open-inventory', () => {
      this.inventoryOpen = true;
      this.merchantOpen = null;
      this.render();
    });

    eventBus.on('ui:close-inventory', () => {
      this.inventoryOpen = false;
      this.render();
    });

    eventBus.on('ui:open-merchant', (merchant) => {
      this.merchantOpen = merchant;
      this.inventoryOpen = false;
      this.render();
    });

    eventBus.on('ui:close-merchant', () => {
      this.merchantOpen = null;
      this.render();
    });
  }

  toggleInventory(): void {
    if (this.snapshot.phase === 'playing') {
      eventBus.emit('ui:open-inventory');
    } else if (this.inventoryOpen) {
      eventBus.emit('ui:close-inventory');
    }
  }

  handleEscape(): void {
    if (this.inventoryOpen) {
      eventBus.emit('ui:close-inventory');
    } else if (this.merchantOpen) {
      eventBus.emit('ui:close-merchant');
    }
  }

  private render(): void {
    const s = this.snapshot;
    this.hudLayer.innerHTML = '';
    this.modalLayer.innerHTML = '';

    if (s.phase === 'playing' || s.phase === 'paused') {
      this.hudLayer.appendChild(this.buildHud(s));
      if (s.interactPrompt.label && s.phase === 'playing') {
        this.hudLayer.appendChild(this.buildInteractBanner(s));
      }
    }

    // Keep virtual touch DOM mounted across HUD/toast/gold refreshes so active pointer captures never drop!
    const showTouch = (this.touchAutoDetected || s.touchControlsForced) && s.phase === 'playing';
    const touchSig = showTouch ? `on:${s.hasDash}` : 'off';
    if (touchSig !== this.lastTouchSig) {
      this.lastTouchSig = touchSig;
      this.touchMount.innerHTML = '';
      if (showTouch) {
        this.touchMount.appendChild(this.buildTouchControls(s));
      } else {
        inputAdapter.setTouchMove(0, 0);
        inputAdapter.setTouchAttack(false);
        this.joystickPointerId = null;
        this.attackPointerId = null;
      }
    }

    if (s.phase === 'menu') {
      this.modalLayer.appendChild(this.buildMenuModal(s));
    } else if (this.inventoryOpen) {
      this.modalLayer.appendChild(this.buildInventoryModal(s));
    } else if (this.merchantOpen) {
      this.modalLayer.appendChild(this.buildMerchantModal(s, this.merchantOpen));
    } else if (s.phase === 'level_clear') {
      this.modalLayer.appendChild(this.buildLevelClearModal(s));
    } else if (s.phase === 'game_over') {
      this.modalLayer.appendChild(this.buildGameOverModal(s));
    }
  }

  private buildHud(s: GameSnapshot): HTMLElement {
    const top = document.createElement('div');
    top.className = 'hud-top';

    // Left: Hearts, Armor, Gold
    const left = document.createElement('div');
    left.className = 'hud-group';

    const heartsPill = document.createElement('div');
    heartsPill.className = 'hud-pill hearts';
    const heartsRow = document.createElement('span');
    heartsRow.className = 'hearts-row';
    for (let i = 0; i < s.maxHearts; i += 1) {
      const h = document.createElement('span');
      h.textContent = '❤️';
      if (i >= s.hearts) h.className = 'heart-empty';
      heartsRow.appendChild(h);
    }
    heartsPill.appendChild(heartsRow);
    left.appendChild(heartsPill);

    const goldPill = document.createElement('div');
    goldPill.className = 'hud-pill gold';
    goldPill.textContent = `🪙 ${s.gold}g`;
    left.appendChild(goldPill);

    if (s.armor > 0) {
      const armorPill = document.createElement('div');
      armorPill.className = 'hud-pill';
      armorPill.textContent = `🛡️ ${s.armor}`;
      left.appendChild(armorPill);
    }

    if (s.damageBonus > 0) {
      const dmgPill = document.createElement('div');
      dmgPill.className = 'hud-pill';
      dmgPill.textContent = `⚡ +${s.damageBonus}`;
      left.appendChild(dmgPill);
    }

    // Center: Level + Objective + Toast
    const center = document.createElement('div');
    center.className = 'hud-center';

    const objRow = document.createElement('div');
    objRow.className = 'hud-group';
    const deckPill = document.createElement('div');
    deckPill.className = 'hud-pill';
    deckPill.textContent = `DECK B${s.level}`;
    objRow.appendChild(deckPill);

    const cx5Pill = document.createElement('div');
    cx5Pill.className = `hud-pill objective ${s.cx5Freed ? 'ready' : ''}`;
    cx5Pill.textContent = s.cx5Freed
      ? `✅ EXIT OPEN · Take stairs down`
      : `🚗 Free 2013 CX-5 (${s.carsRemaining} car${s.carsRemaining === 1 ? '' : 's'} left)`;
    objRow.appendChild(cx5Pill);
    center.appendChild(objRow);

    if (s.toast) {
      const toast = document.createElement('div');
      toast.className = `toast ${s.toast.tone}`;
      toast.textContent = s.toast.text;
      center.appendChild(toast);
    }

    // Right: Equipped tool + Inventory + Touch toggle + Mute
    const right = document.createElement('div');
    right.className = 'hud-group';

    const activeSpec = JACKHAMMERS[s.equippedJackhammerId];
    const invBtn = document.createElement('button');
    invBtn.className = 'hud-btn';
    invBtn.title = 'Open Inventory (I / Tab)';
    invBtn.innerHTML = `⚒ <span style="color:${activeSpec.hexColor}">${activeSpec.shortName}</span> <span class="badge">I</span>`;
    invBtn.onclick = () => this.toggleInventory();
    right.appendChild(invBtn);

    const touchBtn = document.createElement('button');
    touchBtn.className = 'hud-btn';
    touchBtn.title = 'Toggle on-screen touch controls';
    touchBtn.textContent = this.touchAutoDetected || s.touchControlsForced ? '📱 ON' : '📱';
    touchBtn.onclick = () => eventBus.emit('ui:toggle-touch');
    right.appendChild(touchBtn);

    const muteBtn = document.createElement('button');
    muteBtn.className = 'hud-btn';
    muteBtn.title = 'Toggle sound';
    muteBtn.textContent = s.muted ? '🔇' : '🔊';
    muteBtn.onclick = () => eventBus.emit('ui:toggle-mute');
    right.appendChild(muteBtn);

    top.append(left, center, right);
    return top;
  }

  private buildInteractBanner(s: GameSnapshot): HTMLElement {
    const btn = document.createElement('button');
    btn.className = `interact-banner ${s.interactPrompt.kind === 'stairs' ? 'stairs' : ''} ${s.interactPrompt.kind === 'none' ? 'disabled' : ''}`;
    btn.textContent =
      s.interactPrompt.kind === 'none' ? s.interactPrompt.label : `[E / Tap] ${s.interactPrompt.label}`;
    if (s.interactPrompt.kind !== 'none') {
      btn.onclick = () => eventBus.emit('ui:trigger-interact');
    }
    return btn;
  }

  private buildTouchControls(s: GameSnapshot): HTMLElement {
    const layer = document.createElement('div');
    layer.className = 'touch-layer';

    // Virtual Joystick (left)
    const joy = document.createElement('div');
    joy.className = 'joystick-zone';
    const knob = document.createElement('div');
    knob.className = 'joystick-knob';
    joy.appendChild(knob);

    const maxRadius = 40;
    const updateKnob = (clientX: number, clientY: number) => {
      const rect = joy.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      inputAdapter.setTouchMove(dx / maxRadius, dy / maxRadius);
    };

    const resetJoy = () => {
      this.joystickPointerId = null;
      knob.style.transform = 'translate(0, 0)';
      inputAdapter.setTouchMove(0, 0);
    };

    joy.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.joystickPointerId = e.pointerId;
      joy.setPointerCapture(e.pointerId);
      updateKnob(e.clientX, e.clientY);
    });
    joy.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joystickPointerId) return;
      e.preventDefault();
      updateKnob(e.clientX, e.clientY);
    });
    joy.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.joystickPointerId) resetJoy();
    });
    joy.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.joystickPointerId) resetJoy();
    });

    // Right action cluster: optional Dash + Hold-to-fire Jackhammer
    const actions = document.createElement('div');
    actions.className = 'touch-actions';

    if (s.hasDash) {
      const dashBtn = document.createElement('button');
      dashBtn.className = `touch-btn dash ${s.dashReadyRatio < 1 ? 'cooling' : ''}`;
      dashBtn.innerHTML = `<span class="touch-btn-glyph">🥾</span><span>DASH</span>`;
      dashBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        inputAdapter.triggerDash();
      });
      actions.appendChild(dashBtn);
    }

    const attackBtn = document.createElement('button');
    attackBtn.className = 'touch-btn attack';
    attackBtn.innerHTML = `<span class="touch-btn-glyph">⚒</span><span>HOLD</span>`;

    const releaseAttack = () => {
      this.attackPointerId = null;
      attackBtn.classList.remove('active');
      inputAdapter.setTouchAttack(false);
    };

    attackBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.attackPointerId = e.pointerId;
      attackBtn.setPointerCapture(e.pointerId);
      attackBtn.classList.add('active');
      inputAdapter.setTouchAttack(true);
    });
    attackBtn.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.attackPointerId) releaseAttack();
    });
    attackBtn.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.attackPointerId) releaseAttack();
    });

    actions.appendChild(attackBtn);
    layer.append(joy, actions);
    return layer;
  }

  private buildMenuModal(s: GameSnapshot): HTMLElement {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const card = document.createElement('div');
    card.className = 'modal-card';

    card.innerHTML = `
      <h1 class="modal-title" style="font-size:32px;color:#fde047;">JACKHAMMER J'MAN</h1>
      <div class="hazard-bar"></div>
      <p class="modal-sub">
        The parking garage is collapsing floor by floor. Break fallen concrete, fend off Garage Goblins for gold,
        unearth trapped people &amp; merchants, rescue the <strong>2013 silver Mazda CX-5</strong> for an extra heart,
        and reach the stairs down.
      </p>
      <div class="controls-grid">
        <div class="controls-box">
          <strong>Keyboard</strong><br />
          <code>WASD / Arrows</code> Move &amp; aim<br />
          <code>Hold Space / J</code> Jackhammer<br />
          <code>E</code> Shop / Exit &nbsp; <code>I</code> Bag &nbsp; <code>Shift</code> Dash
        </div>
        <div class="controls-box">
          <strong>Touchscreen</strong><br />
          Left stick moves &amp; aims<br />
          Hold <strong>⚒ HOLD</strong> to jackhammer<br />
          Tap contextual banner for Shop / Exit
        </div>
      </div>
    `;

    if (s.heirloom) {
      const h = document.createElement('div');
      h.className = 'item-card selected';
      h.style.marginBottom = '14px';
      h.innerHTML = `
        <div class="item-card-header">
          <span style="color:${s.heirloom.hexColor}">★ Kept Heirloom: ${s.heirloom.name}</span>
          <span class="badge gold">${s.heirloom.kind}</span>
        </div>
        <div class="item-card-desc">${s.heirloom.description}</div>
      `;
      card.appendChild(h);
    }

    if (s.meta.totalRuns > 0) {
      const stats = document.createElement('div');
      stats.className = 'stats-row';
      stats.innerHTML = `
        <div class="stat-box"><div class="stat-val">B${s.meta.bestLevel}</div><div class="stat-lbl">Best Deck</div></div>
        <div class="stat-box"><div class="stat-val">${s.meta.totalCx5Rescued}</div><div class="stat-lbl">CX-5s Freed</div></div>
        <div class="stat-box"><div class="stat-val">${s.meta.totalCarsRescued}</div><div class="stat-lbl">Cars Saved</div></div>
        <div class="stat-box"><div class="stat-val">${s.meta.totalGoblinsDefeated}</div><div class="stat-lbl">Goblins</div></div>
      `;
      card.appendChild(stats);
    }

    const startBtn = document.createElement('button');
    startBtn.className = 'btn-primary';
    startBtn.textContent = 'START SHIFT · DECK B1';
    startBtn.onclick = () => eventBus.emit('ui:start-run');
    card.appendChild(startBtn);

    backdrop.appendChild(card);
    return backdrop;
  }

  private buildInventoryModal(s: GameSnapshot): HTMLElement {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const card = document.createElement('div');
    card.className = 'modal-card';

    card.innerHTML = `
      <h2 class="modal-title">Foreman Loadout <span class="badge gold">Paused</span></h2>
      <div class="hazard-bar"></div>
      <div class="section-label">Jackhammers (${s.ownedJackhammers.length})</div>
    `;

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    for (const jId of s.ownedJackhammers) {
      const spec = JACKHAMMERS[jId];
      const equipped = jId === s.equippedJackhammerId;
      const el = document.createElement('div');
      el.className = `item-card ${equipped ? 'equipped' : ''}`;
      el.innerHTML = `
        <div class="item-card-header">
          <span style="color:${spec.hexColor}">${spec.name}</span>
          ${equipped ? '<span class="badge gold">Equipped</span>' : ''}
        </div>
        <div class="item-card-desc">${spec.description}</div>
        <div style="font-size:11px;font-family:monospace;color:#cbd5e1;">
          DMG ${spec.enemyDamage + s.damageBonus} · DIG ${spec.tileDamage + Math.round(s.damageBonus * 0.9)} · ${spec.cooldownMs}ms
        </div>
      `;
      if (!equipped) {
        const equipBtn = document.createElement('button');
        equipBtn.className = 'btn-secondary';
        equipBtn.textContent = 'Equip';
        equipBtn.onclick = () => eventBus.emit('ui:equip-jackhammer', jId);
        el.appendChild(equipBtn);
      }
      grid.appendChild(el);
    }
    card.appendChild(grid);

    const mechHeader = document.createElement('div');
    mechHeader.className = 'section-label';
    mechHeader.textContent = `Mechanic Upgrades (${s.ownedMechanics.length})`;
    card.appendChild(mechHeader);

    if (s.ownedMechanics.length === 0) {
      const none = document.createElement('p');
      none.className = 'modal-sub';
      none.textContent = 'Break rubble or check Merchant bonus slots to unlock mechanic changers.';
      card.appendChild(none);
    } else {
      const mGrid = document.createElement('div');
      mGrid.className = 'card-grid';
      for (const mId of s.ownedMechanics) {
        const spec = MECHANICS[mId];
        const el = document.createElement('div');
        el.className = 'item-card';
        el.innerHTML = `
          <div class="item-card-header">
            <span style="color:${spec.hexColor}">${spec.icon} ${spec.name}</span>
            <span class="badge">Active</span>
          </div>
          <div class="item-card-desc">${spec.description}</div>
        `;
        mGrid.appendChild(el);
      }
      card.appendChild(mGrid);
    }

    const armorHeader = document.createElement('div');
    armorHeader.className = 'section-label';
    armorHeader.textContent = `Armor Plating (${s.armor} Total)`;
    card.appendChild(armorHeader);

    const armorNote = document.createElement('p');
    armorNote.className = 'modal-sub';
    armorNote.textContent =
      s.armorItems.length > 0
        ? s.armorItems.map((a) => a.name).join(' · ')
        : s.armor > 0
          ? 'Merchant-fitted Kevlar deck plating active.'
          : 'No extra armor equipped yet.';
    card.appendChild(armorNote);

    const footer = document.createElement('div');
    footer.className = 'modal-footer';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn-primary';
    closeBtn.textContent = 'Resume Shift';
    closeBtn.onclick = () => eventBus.emit('ui:close-inventory');
    footer.appendChild(closeBtn);
    card.appendChild(footer);

    backdrop.appendChild(card);
    return backdrop;
  }

  private buildMerchantModal(s: GameSnapshot, merchant: MerchantState): HTMLElement {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const card = document.createElement('div');
    card.className = 'modal-card';

    card.innerHTML = `
      <h2 class="modal-title">${merchant.name}</h2>
      <div class="hazard-bar"></div>
      <p class="modal-sub">
        Unearthed garage merchant. Balance: <strong style="color:#fde047;">🪙 ${s.gold}g</strong>
      </p>
    `;

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    for (const slot of merchant.slots) {
      const el = document.createElement('div');
      el.className = `item-card ${slot.isBonus ? 'bonus' : ''}`;
      el.innerHTML = `
        <div class="item-card-header">
          <span style="color:${slot.hexColor}">${slot.icon} ${slot.title}</span>
          ${slot.isBonus ? '<span class="badge purple">10% Rare!</span>' : ''}
        </div>
        <div class="item-card-desc">${slot.description}</div>
      `;

      const buyBtn = document.createElement('button');
      buyBtn.className = slot.purchased ? 'btn-secondary' : 'btn-primary';
      buyBtn.style.padding = '9px 12px';
      buyBtn.style.fontSize = '13px';
      buyBtn.disabled = slot.purchased || s.gold < slot.price;
      buyBtn.style.opacity = buyBtn.disabled ? '0.5' : '1';
      buyBtn.textContent = slot.purchased ? 'SOLD' : `Buy · 🪙 ${slot.price}g`;
      buyBtn.onclick = () => eventBus.emit('ui:buy-slot', { merchantId: merchant.id, slotId: slot.id });
      el.appendChild(buyBtn);
      grid.appendChild(el);
    }
    card.appendChild(grid);

    const footer = document.createElement('div');
    footer.className = 'modal-footer';
    const closeBtn = document.createElement('button');
    closeBtn.className = 'btn-secondary';
    closeBtn.textContent = 'Leave Shop';
    closeBtn.onclick = () => eventBus.emit('ui:close-merchant');
    footer.appendChild(closeBtn);
    card.appendChild(footer);

    backdrop.appendChild(card);
    return backdrop;
  }

  private buildLevelClearModal(s: GameSnapshot): HTMLElement {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const card = document.createElement('div');
    card.className = 'modal-card';

    card.innerHTML = `
      <h2 class="modal-title" style="color:#86efac;">DECK B${s.level} CLEARED!</h2>
      <div class="hazard-bar"></div>
      <p class="modal-sub">The 2013 silver Mazda CX-5 is safe. Ready to descend deeper into the collapsing garage?</p>
      <div class="stats-row">
        <div class="stat-box"><div class="stat-val">${s.carsFreedThisLevel}</div><div class="stat-lbl">Cars Freed</div></div>
        <div class="stat-box"><div class="stat-val">${s.stats.peopleRescued}</div><div class="stat-lbl">Rescued</div></div>
        <div class="stat-box"><div class="stat-val">${s.gold}g</div><div class="stat-lbl">Gold</div></div>
        <div class="stat-box"><div class="stat-val">${s.hearts}/${s.maxHearts}</div><div class="stat-lbl">Hearts</div></div>
      </div>
    `;

    const nextBtn = document.createElement('button');
    nextBtn.className = 'btn-primary';
    nextBtn.textContent = `DESCEND TO DECK B${s.level + 1}`;
    nextBtn.onclick = () => eventBus.emit('ui:next-level');
    card.appendChild(nextBtn);

    backdrop.appendChild(card);
    return backdrop;
  }

  private buildGameOverModal(s: GameSnapshot): HTMLElement {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const card = document.createElement('div');
    card.className = 'modal-card';

    card.innerHTML = `
      <h2 class="modal-title" style="color:#fca5a5;">SHIFT ENDED · DECK B${s.level}</h2>
      <div class="hazard-bar"></div>
      <div class="stats-row">
        <div class="stat-box"><div class="stat-val">B${s.stats.level}</div><div class="stat-lbl">Reached</div></div>
        <div class="stat-box"><div class="stat-val">${s.stats.cx5Rescued}</div><div class="stat-lbl">CX-5s</div></div>
        <div class="stat-box"><div class="stat-val">${s.stats.carsRescued}</div><div class="stat-lbl">Cars</div></div>
        <div class="stat-box"><div class="stat-val">${s.stats.goblinsDefeated}</div><div class="stat-lbl">Goblins</div></div>
      </div>
      <div class="section-label">Choose 1 Jackhammer or Upgrade to Keep for Next Run</div>
    `;

    const options: HeirloomChoice[] = gameState.getKeepableHeirloomOptions();
    const grid = document.createElement('div');
    grid.className = 'card-grid';

    for (const opt of options) {
      const key = `${opt.kind}:${opt.id}`;
      const selected = this.selectedHeirloomKey === key;
      const el = document.createElement('div');
      el.className = `item-card ${selected ? 'selected' : ''}`;
      el.style.cursor = 'pointer';
      el.innerHTML = `
        <div class="item-card-header">
          <span style="color:${opt.hexColor}">${opt.name}</span>
          <span class="badge ${selected ? 'gold' : ''}">${selected ? 'Kept' : opt.kind}</span>
        </div>
        <div class="item-card-desc">${opt.description}</div>
      `;
      el.onclick = () => {
        this.selectedHeirloomKey = key;
        eventBus.emit('ui:select-heirloom', opt);
        this.render();
      };
      grid.appendChild(el);
    }
    card.appendChild(grid);

    const restartBtn = document.createElement('button');
    restartBtn.className = 'btn-primary';
    restartBtn.textContent = 'CLOCK IN AGAIN';
    restartBtn.onclick = () => {
      this.selectedHeirloomKey = null;
      eventBus.emit('ui:start-run');
    };
    card.appendChild(restartBtn);

    backdrop.appendChild(card);
    return backdrop;
  }
}
