# Jackhammer J'Man

A top-down 2D rogue-lite web game built with **Vite + TypeScript + Phaser 3** and a lightweight HTML/CSS overlay. Fight off Garage Goblins, dig through collapsing parking garage floors, unearth trapped people and merchants, rescue the **2013 silver Mazda CX-5**, and descend deeper down the infinite deck!

**Live (GitHub Pages):** https://poplartoppler.github.io/jackhammerjman/

## Controls

| Action | Keyboard | Touchscreen |
| --- | --- | --- |
| Move & Aim | `WASD` / Arrow Keys | Left virtual joystick |
| Jackhammer (hold-to-fire) | Hold `Space` / `J` / `Enter` | Hold **⚒ HOLD** button |
| Interact (Shop / Stairs) | `E` | Tap contextual banner |
| Inventory / Loadout | `I` / `Tab` | Tap **⚒ [Tool]** HUD button |
| Steel-Toe Dash (when unlocked) | `Shift` / `K` | **DASH** button |
| Close modal | `Esc` / `P` | Modal button |

*(Desktop users can also toggle on-screen touch controls via the `📱` button in the top-right HUD.)*

## Local Development

```bash
npm install
npm run dev      # Local dev server
npm run build    # Typecheck + production build into dist/
npm run preview  # Preview dist/ locally
```

## Architecture

- `src/config/` — Data-driven constants, jackhammer variants, mechanic changers, and loot/shop tables
- `src/core/` — Typed `EventBus`, `GameState`, `MetaProgression` (`localStorage` single heirloom slot), and procedural Web Audio SFX
- `src/procgen/` — Pure TS `GarageGenerator` (no Phaser imports) and `TileCollapseSystem` (`telegraph → impact` with extensible `canDamagePlayer` dodge hook)
- `src/systems/` — `InputAdapter` (keyboard + touch parity), `InventorySystem`, and `ShopSystem`
- `src/entities/` — Procedural top-down `PlayerEntity`, `CarEntity` (incl. 2013 silver Mazda CX-5), and `GoblinEntity`
- `src/graphics/` — `ProceduralTextures` canvas asset generator (swappable for sprite sheets later)
- `src/scenes/` — `BootScene` and `GameScene`
- `src/ui/` — Decoupled HTML/CSS `OverlayManager` (HUD, Inventory, Merchant Shop, Touch Controls, Run Summary / Heirloom selector)

## Deploying to GitHub Pages

Push to `master` (or `main`) and enable **Settings → Pages → Source: GitHub Actions**. The workflow in `.github/workflows/deploy.yml` builds with `base: '/jackhammerjman/'` and publishes `dist/`.
