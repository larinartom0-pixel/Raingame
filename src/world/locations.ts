import type { CustomLocationData, EditorPlatform } from '../types';

// Safe spawn resolver for arbitrary entity dimensions: prevents spawning inside walls/monoliths
export function resolveSafeEntitySpawn(
  loc: CustomLocationData,
  entityWidth: number,
  entityHeight: number,
  requestedX?: number,
  requestedY?: number
): { x: number; y: number } {
  const maxW = Math.max(200, loc.width || 1000);
  const maxH = Math.max(200, loc.height || 580);
  let x = typeof requestedX === 'number' && Number.isFinite(requestedX) ? requestedX : (loc.playerSpawn?.x ?? 180);
  let y = typeof requestedY === 'number' && Number.isFinite(requestedY) ? requestedY : (loc.playerSpawn?.y ?? 420);

  x = Math.max(18, Math.min(maxW - entityWidth - 18, x));
  y = Math.max(20, Math.min(maxH - entityHeight - 20, y));

  // Multiple passes ensure pushing out of one solid block does not overlap an adjacent wall
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const plat of loc.platforms) {
      const isSolidBlock = plat.type === 'wall' || plat.type === 'shelter' || plat.h >= 45;
      if (!isSolidBlock) continue;
      const overlapX = x + entityWidth > plat.x && x < plat.x + plat.w;
      const overlapY = y + entityHeight > plat.y + 4 && y < plat.y + plat.h - 4;
      if (overlapX && overlapY) {
        if (y + entityHeight - plat.y <= 38 && plat.y >= entityHeight + 8) {
          y = plat.y - entityHeight - 2;
          moved = true;
        } else {
          const distLeft = Math.abs(x + entityWidth - plat.x);
          const distRight = Math.abs(plat.x + plat.w - x);
          if (distLeft <= distRight && plat.x - entityWidth - 4 >= 16) {
            x = plat.x - entityWidth - 4;
            moved = true;
          } else if (plat.x + plat.w + 4 <= maxW - entityWidth - 16) {
            x = plat.x + plat.w + 4;
            moved = true;
          }
        }
      }
    }
    if (!moved) break;
  }

  return { x: Math.round(x), y: Math.round(y) };
}

export function resolveSafeSpawn(
  loc: CustomLocationData,
  requestedX?: number,
  requestedY?: number
): { x: number; y: number } {
  return resolveSafeEntitySpawn(loc, 24, 38, requestedX, requestedY);
}

export function resolveSafeLizardSpawn(
  loc: CustomLocationData,
  requestedX?: number,
  requestedY?: number
): { x: number; y: number } {
  return resolveSafeEntitySpawn(loc, 52, 24, requestedX, requestedY);
}

export function getLocationFloorY(loc: CustomLocationData): number {
  let lowestTop = (loc.height || 580) - 60;
  let widestFloor: EditorPlatform | null = null;
  for (const plat of loc.platforms) {
    if (plat.w >= 200 && plat.y >= (loc.height || 580) * 0.55) {
      if (!widestFloor || plat.w > widestFloor.w) {
        widestFloor = plat;
      }
    }
  }
  if (widestFloor) {
    lowestTop = widestFloor.y;
  }
  return lowestTop;
}

// ============================================================================
// UNIFIED REGION: ОКРАЇНИ (OUTSKIRTS - SU)
// 10 interconnected sector rooms (including 1 enormous central hall SU_H01),
// 6 shelter chambers, and 3 dedicated lizard dens spanning the entire location.
// ============================================================================

// 1. SU_A01 — Вхідний двір Окраїн (Outskirts Courtyard)
export const DEFAULT_OUTSKIRTS_LOCATION: CustomLocationData = {
  id: 'outskirts-default',
  name: 'Окраїни: Вхідний двір (SU_A01)',
  region: 'SU',
  version: 3,
  width: 1200,
  height: 640,
  playerSpawn: { x: 180, y: 530 },
  npcSpawn: { x: 820, y: 530 },
  platforms: [
    // Continuous ground floor
    { id: 'su-ground', x: 0, y: 580, w: 1200, h: 60, type: 'concrete', label: 'SU_A01 ОКРАЇНИ' },

    // Left stepped tower shelves
    { id: 'su-shelf-1', x: 30, y: 460, w: 150, h: 18, type: 'metal' },
    { id: 'su-shelf-2', x: 20, y: 340, w: 150, h: 18, type: 'metal' },
    { id: 'su-shelf-3', x: 30, y: 220, w: 150, h: 18, type: 'metal' },

    // Walkable monolith platforms
    { id: 'su-mono-1', x: 240, y: 430, w: 110, h: 150, type: 'concrete', label: '히' },
    { id: 'su-mono-2', x: 460, y: 370, w: 110, h: 210, type: 'concrete', label: '어' },
    { id: 'su-mono-3', x: 630, y: 320, w: 100, h: 260, type: 'concrete', label: 'F' },
    { id: 'su-mono-4', x: 840, y: 420, w: 120, h: 160, type: 'concrete', label: 'ㄷ' },

    // Barrier wall with poles on both sides
    { id: 'su-wall-1', x: 765, y: 420, w: 24, h: 160, type: 'wall', label: "БАР'ЄР" },

    // Upper steel transit girders & lizard den ledge
    { id: 'su-bridge-mid', x: 320, y: 200, w: 480, h: 18, type: 'pipe', label: 'ВЕРХНЯ МАГІСТРАЛЬ' },
    { id: 'su-bridge-den', x: 920, y: 200, w: 260, h: 20, type: 'metal', label: 'ВИХІД ЛІГВА DEN1' }
  ],
  poles: [
    { id: 'su-pole-1', x: 185, yMin: 180, yMax: 580 },
    { id: 'su-pole-2', x: 385, yMin: 100, yMax: 580 },
    { id: 'su-pole-3', x: 590, yMin: 140, yMax: 580 },
    { id: 'su-pole-4', x: 745, yMin: 160, yMax: 580 },
    { id: 'su-pole-5', x: 810, yMin: 160, yMax: 580 },
    { id: 'su-pole-6', x: 980, yMin: 160, yMax: 580 }
  ],
  transitPipes: [
    // Local internal shortcuts
    { id: 'su-sc-1', startX: 140, startY: 438, endX: 460, endY: 178, label: 'Тунель-шлях 1' },
    { id: 'su-sc-2', startX: 680, startY: 556, endX: 900, endY: 398, label: 'Тунель-шлях 2' },

    // Entrance to dedicated Shelter SU-S01
    {
      id: 'pipe-shelter-enter',
      startX: 1060,
      startY: 556,
      endX: 1110,
      endY: 556,
      label: '⛊ УКРИТТЯ SU-S01',
      isShelterPipe: true,
      targetLocationId: 'shelter-outskirts',
      targetSpawnX: 120,
      targetSpawnY: 315
    },

    // Den #1 Pipe -> West Lizard Den
    {
      id: 'pipe-outskirts-to-den',
      startX: 1040,
      startY: 178,
      endX: 1085,
      endY: 178,
      label: '▼ ЛІГВО ЯЩЕРА SU-DEN1',
      isDenPipe: true,
      targetLocationId: 'lizard-den-outskirts',
      targetSpawnX: 120,
      targetSpawnY: 315
    },

    // East Pipe -> SU_A02 Lower Drains
    {
      id: 'pipe-outskirts-to-drainage',
      startX: 1160,
      startY: 556,
      endX: 1190,
      endY: 556,
      label: '➔ НИЖНІ ВОДОСТОКИ (A02)',
      targetLocationId: 'drainage-system',
      targetSpawnX: 95,
      targetSpawnY: 500
    },

    // West Pipe -> SU_B01 Pipe Ruins
    {
      id: 'pipe-outskirts-to-industrial',
      startX: 45,
      startY: 556,
      endX: 12,
      endY: 556,
      label: '➔ РУЇНИ ТРУБ (B01)',
      targetLocationId: 'industrial-complex',
      targetSpawnX: 1690,
      targetSpawnY: 770
    },

    // Upper Pipe -> SU_H01 Great Hall (West Ground)
    {
      id: 'pipe-outskirts-to-great-hall',
      startX: 640,
      startY: 178,
      endX: 640,
      endY: 132,
      label: '➔ ВЕЛИКА ЗАЛА (H01)',
      targetLocationId: 'outskirts-great-hall',
      targetSpawnX: 105,
      targetSpawnY: 1225
    }
  ],
  items: [
    { id: 'su-spear-1', type: 'spear', x: 280, y: 410 },
    { id: 'su-spear-2', type: 'spear', x: 660, y: 300 },
    { id: 'su-espear-1', type: 'explosive_spear', x: 705, y: 300 },
    { id: 'su-rock-1', type: 'rock', x: 495, y: 350 },
    { id: 'su-rock-2', type: 'rock', x: 890, y: 400 },
    { id: 'su-cherry-1', type: 'cherrybomb', x: 325, y: 410 },
    { id: 'su-pearl-1', type: 'pearl', x: 85, y: 200, pearlVariant: 0 },
    { id: 'su-batfly-1', type: 'batfly', x: 420, y: 270 },
    { id: 'su-batfly-2', type: 'batfly', x: 740, y: 240 },
    { id: 'su-berry-1', type: 'berry', x: 370, y: 180 },
    { id: 'su-berry-2', type: 'berry', x: 430, y: 180 },
    { id: 'su-berry-3', type: 'berry', x: 510, y: 180 },
    { id: 'su-berry-4', type: 'berry', x: 620, y: 180 },
    { id: 'su-berry-5', type: 'berry', x: 95, y: 320 },
    { id: 'su-berry-6', type: 'berry', x: 1090, y: 180 }
  ]
};

// 2. SU_A02 — Нижні водостоки Окраїн (Lower Storm Drains)
export const DRAINAGE_SYSTEM_LOCATION: CustomLocationData = {
  id: 'drainage-system',
  name: 'Окраїни: Нижні водостоки (SU_A02)',
  region: 'SU',
  version: 3,
  width: 1600,
  height: 760,
  playerSpawn: { x: 100, y: 500 },
  npcSpawn: { x: 1260, y: 650 },
  platforms: [
    { id: 'ds-ground-w', x: 0, y: 700, w: 620, h: 60, type: 'concrete', label: 'ВОДОСТІК ЗАХІД' },
    { id: 'ds-basin-bridge', x: 620, y: 720, w: 140, h: 40, type: 'metal', label: 'РЕШІТКА' },
    { id: 'ds-ground-e', x: 760, y: 700, w: 840, h: 60, type: 'concrete', label: 'ВОДОСТІК СХІД' },

    { id: 'ds-wall-left', x: 340, y: 470, w: 34, h: 230, type: 'wall', label: 'ШЛЮЗ A' },
    { id: 'ds-wall-center', x: 940, y: 440, w: 40, h: 260, type: 'wall', label: 'ШЛЮЗ B' },

    { id: 'ds-west-entry', x: 0, y: 540, w: 220, h: 22, type: 'metal', label: 'ВХІД A01' },
    { id: 'ds-plat-mid1', x: 250, y: 450, w: 300, h: 20, type: 'pipe' },
    { id: 'ds-plat-top', x: 460, y: 280, w: 540, h: 18, type: 'pipe', label: 'ВЕРХНІЙ КОЛЕКТОР' },
    { id: 'ds-plat-mid2', x: 800, y: 420, w: 340, h: 20, type: 'metal' },
    { id: 'ds-east-deck', x: 1240, y: 380, w: 360, h: 24, type: 'concrete', label: 'ШЛЮЗ СХІДНИЙ' }
  ],
  poles: [
    { id: 'ds-pole-1', x: 190, yMin: 280, yMax: 700 },
    { id: 'ds-pole-2', x: 315, yMin: 280, yMax: 700 },
    { id: 'ds-pole-3', x: 410, yMin: 240, yMax: 700 },
    { id: 'ds-pole-4', x: 690, yMin: 240, yMax: 720 },
    { id: 'ds-pole-5', x: 910, yMin: 240, yMax: 700 },
    { id: 'ds-pole-6', x: 1020, yMin: 240, yMax: 700 },
    { id: 'ds-pole-7', x: 1280, yMin: 260, yMax: 700 }
  ],
  transitPipes: [
    { id: 'ds-sc-1', startX: 280, startY: 428, endX: 520, endY: 258, label: 'Колектор 1' },
    { id: 'ds-sc-2', startX: 850, startY: 398, endX: 1120, endY: 676, label: 'Колектор 2' },

    {
      id: 'ds-pipe-shelter',
      startX: 1360,
      startY: 356,
      endX: 1410,
      endY: 356,
      label: '⛊ УКРИТТЯ SU-S02',
      isShelterPipe: true,
      targetLocationId: 'shelter-drainage',
      targetSpawnX: 120,
      targetSpawnY: 315
    },

    {
      id: 'ds-pipe-to-outskirts',
      startX: 45,
      startY: 516,
      endX: 12,
      endY: 516,
      label: '➔ ВХІДНИЙ ДВІР (A01)',
      targetLocationId: 'outskirts-default',
      targetSpawnX: 1105,
      targetSpawnY: 530
    },

    {
      id: 'ds-pipe-to-garbage',
      startX: 1555,
      startY: 356,
      endX: 1588,
      endY: 356,
      label: '➔ ЗАВАЛИ БРУХТУ (B02)',
      targetLocationId: 'garbage-wastes',
      targetSpawnX: 95,
      targetSpawnY: 590
    },

    {
      id: 'ds-pipe-to-great-hall',
      startX: 720,
      startY: 256,
      endX: 720,
      endY: 210,
      label: '➔ ВЕЛИКА ЗАЛА (H01)',
      targetLocationId: 'outskirts-great-hall',
      targetSpawnX: 620,
      targetSpawnY: 1225
    }
  ],
  items: [
    { id: 'ds-spear-1', type: 'spear', x: 140, y: 520 },
    { id: 'ds-spear-2', type: 'spear', x: 860, y: 400 },
    { id: 'ds-spear-3', type: 'spear', x: 1310, y: 360 },
    { id: 'ds-cherry-1', type: 'cherrybomb', x: 520, y: 430 },
    { id: 'ds-pearl-1', type: 'pearl', x: 690, y: 260, pearlVariant: 1 },
    { id: 'ds-batfly-1', type: 'batfly', x: 610, y: 380 },
    { id: 'ds-batfly-2', type: 'batfly', x: 1120, y: 300 },
    { id: 'ds-rock-1', type: 'rock', x: 480, y: 680 },
    { id: 'ds-rock-2', type: 'rock', x: 1100, y: 680 },
    { id: 'ds-berry-1', type: 'berry', x: 520, y: 260 },
    { id: 'ds-berry-2', type: 'berry', x: 600, y: 260 },
    { id: 'ds-berry-3', type: 'berry', x: 760, y: 260 },
    { id: 'ds-berry-4', type: 'berry', x: 840, y: 260 },
    { id: 'ds-berry-5', type: 'berry', x: 920, y: 260 }
  ]
};

// 3. SU_B01 — Руїни труб Окраїн (Outskirts Pipe Ruins)
export const INDUSTRIAL_COMPLEX_LOCATION: CustomLocationData = {
  id: 'industrial-complex',
  name: 'Окраїни: Руїни труб (SU_B01)',
  region: 'SU',
  version: 3,
  width: 1800,
  height: 880,
  playerSpawn: { x: 150, y: 760 },
  npcSpawn: { x: 1380, y: 760 },
  platforms: [
    { id: 'hi-ground', x: 0, y: 820, w: 1800, h: 60, type: 'concrete', label: 'РУЇНИ ТРУБ' },

    { id: 'hi-tower-1', x: 260, y: 380, w: 90, h: 440, type: 'concrete', label: 'ВЕЖА 1' },
    { id: 'hi-tower-2', x: 780, y: 240, w: 120, h: 580, type: 'concrete', label: 'ВЕЖА 2' },
    { id: 'hi-tower-3', x: 1320, y: 340, w: 100, h: 480, type: 'concrete', label: 'ВЕЖА 3' },

    { id: 'hi-catwalk-west', x: 0, y: 260, w: 280, h: 20, type: 'pipe', label: 'ТУНЕЛЬ НА ЗАВАЛИ' },
    { id: 'hi-catwalk-1', x: 350, y: 520, w: 430, h: 18, type: 'metal' },
    { id: 'hi-catwalk-2', x: 900, y: 420, w: 420, h: 18, type: 'metal' },
    { id: 'hi-catwalk-east', x: 1420, y: 380, w: 380, h: 20, type: 'metal', label: 'МІСТ ГАЛЕРЕЙ' },
    { id: 'hi-pipe-sky', x: 240, y: 240, w: 1120, h: 18, type: 'pipe', label: 'МАГІСТРАЛЬ' },

    { id: 'hi-plat-left', x: 40, y: 660, w: 170, h: 20, type: 'metal' },
    { id: 'hi-plat-mid', x: 480, y: 670, w: 220, h: 20, type: 'metal' },
    { id: 'hi-plat-right', x: 1020, y: 650, w: 240, h: 20, type: 'metal' }
  ],
  poles: [
    { id: 'hi-pole-1', x: 160, yMin: 240, yMax: 820 },
    { id: 'hi-pole-2', x: 380, yMin: 180, yMax: 820 },
    { id: 'hi-pole-3', x: 600, yMin: 220, yMax: 820 },
    { id: 'hi-pole-4', x: 940, yMin: 160, yMax: 820 },
    { id: 'hi-pole-5', x: 1180, yMin: 220, yMax: 820 },
    { id: 'hi-pole-6', x: 1480, yMin: 220, yMax: 820 },
    { id: 'hi-pole-7', x: 1670, yMin: 360, yMax: 820 }
  ],
  transitPipes: [
    { id: 'hi-sc-1', startX: 190, startY: 638, endX: 400, endY: 498, label: 'Шахта 1' },
    { id: 'hi-sc-2', startX: 740, startY: 498, endX: 930, endY: 398, label: 'Шахта 2' },
    { id: 'hi-sc-3', startX: 1280, startY: 398, endX: 1520, endY: 796, label: 'Шахта 3' },

    {
      id: 'hi-pipe-shelter',
      startX: 110,
      startY: 796,
      endX: 60,
      endY: 796,
      label: '⛊ УКРИТТЯ SU-S03',
      isShelterPipe: true,
      targetLocationId: 'shelter-industrial',
      targetSpawnX: 120,
      targetSpawnY: 315
    },

    {
      id: 'hi-pipe-to-outskirts',
      startX: 1755,
      startY: 796,
      endX: 1788,
      endY: 796,
      label: '➔ ВХІДНИЙ ДВІР (A01)',
      targetLocationId: 'outskirts-default',
      targetSpawnX: 95,
      targetSpawnY: 530
    },

    {
      id: 'hi-pipe-to-garbage',
      startX: 50,
      startY: 236,
      endX: 12,
      endY: 236,
      label: '➔ ЗАВАЛИ БРУХТУ (B02)',
      targetLocationId: 'garbage-wastes',
      targetSpawnX: 1300,
      targetSpawnY: 220
    },

    {
      id: 'hi-pipe-to-chimney',
      startX: 840,
      startY: 216,
      endX: 840,
      endY: 165,
      label: '➔ ВЕРХНІ БАШТИ (C01)',
      targetLocationId: 'chimney-canopy',
      targetSpawnX: 145,
      targetSpawnY: 820
    },

    {
      id: 'hi-pipe-to-shaded',
      startX: 1755,
      startY: 356,
      endX: 1788,
      endY: 356,
      label: '➔ ЗАТІНЕНІ ГАЛЕРЕЇ (C02)',
      targetLocationId: 'shaded-citadel',
      targetSpawnX: 1390,
      targetSpawnY: 635
    }
  ],
  items: [
    { id: 'hi-spear-1', type: 'spear', x: 290, y: 360 },
    { id: 'hi-spear-2', type: 'spear', x: 820, y: 220 },
    { id: 'hi-spear-3', type: 'spear', x: 1360, y: 320 },
    { id: 'hi-spear-4', type: 'spear', x: 560, y: 650 },
    { id: 'hi-espear-1', type: 'explosive_spear', x: 1080, y: 400 },
    { id: 'hi-pearl-1', type: 'pearl', x: 1620, y: 360, pearlVariant: 2 },
    { id: 'hi-batfly-1', type: 'batfly', x: 540, y: 380 },
    { id: 'hi-batfly-2', type: 'batfly', x: 1120, y: 310 },
    { id: 'hi-rock-1', type: 'rock', x: 420, y: 500 },
    { id: 'hi-rock-2', type: 'rock', x: 960, y: 400 },
    { id: 'hi-rock-3', type: 'rock', x: 1120, y: 630 },
    { id: 'hi-berry-1', type: 'berry', x: 420, y: 220 },
    { id: 'hi-berry-2', type: 'berry', x: 520, y: 220 },
    { id: 'hi-berry-3', type: 'berry', x: 640, y: 220 },
    { id: 'hi-berry-4', type: 'berry', x: 1020, y: 220 },
    { id: 'hi-berry-5', type: 'berry', x: 1140, y: 220 }
  ]
};

// 4. SU_B02 — Завали металобрухту Окраїн (Outskirts Scrap Heaps)
export const GARBAGE_WASTES_LOCATION: CustomLocationData = {
  id: 'garbage-wastes',
  name: 'Окраїни: Завали брухту (SU_B02)',
  region: 'SU',
  version: 3,
  width: 1400,
  height: 700,
  playerSpawn: { x: 110, y: 590 },
  npcSpawn: { x: 1000, y: 590 },
  platforms: [
    { id: 'gw-ground', x: 0, y: 640, w: 1400, h: 60, type: 'concrete', label: 'КУПИ МЕТАЛОБРУХТУ' },

    { id: 'gw-pile-1', x: 250, y: 490, w: 120, h: 150, type: 'metal', label: 'БРУХТ' },
    { id: 'gw-wall-1', x: 375, y: 410, w: 28, h: 230, type: 'wall', label: 'ЩИТ' },
    { id: 'gw-pile-2', x: 540, y: 430, w: 150, h: 210, type: 'concrete' },
    { id: 'gw-pile-3', x: 800, y: 460, w: 120, h: 180, type: 'metal' },
    { id: 'gw-wall-2', x: 925, y: 390, w: 28, h: 250, type: 'wall', label: 'ЗАВАЛ' },

    { id: 'gw-pipe-1', x: 80, y: 270, w: 360, h: 18, type: 'pipe' },
    { id: 'gw-pipe-2', x: 470, y: 230, w: 430, h: 18, type: 'pipe' },
    { id: 'gw-pipe-3', x: 930, y: 270, w: 470, h: 18, type: 'pipe', label: 'ВЕРХНІЙ ПРОХІД' }
  ],
  poles: [
    { id: 'gw-pole-1', x: 190, yMin: 250, yMax: 640 },
    { id: 'gw-pole-2', x: 435, yMin: 210, yMax: 640 },
    { id: 'gw-pole-3', x: 740, yMin: 210, yMax: 640 },
    { id: 'gw-pole-4', x: 990, yMin: 230, yMax: 640 },
    { id: 'gw-pole-5', x: 1200, yMin: 250, yMax: 640 }
  ],
  transitPipes: [
    { id: 'gw-sc-1', startX: 280, startY: 468, endX: 520, endY: 208, label: 'Нора брухту 1' },
    { id: 'gw-sc-2', startX: 670, startY: 408, endX: 980, endY: 248, label: 'Нора брухту 2' },

    {
      id: 'gw-pipe-shelter',
      startX: 1120,
      startY: 616,
      endX: 1170,
      endY: 616,
      label: '⛊ УКРИТТЯ SU-S04',
      isShelterPipe: true,
      targetLocationId: 'shelter-garbage',
      targetSpawnX: 120,
      targetSpawnY: 315
    },

    {
      id: 'gw-pipe-to-drainage',
      startX: 45,
      startY: 616,
      endX: 12,
      endY: 616,
      label: '➔ НИЖНІ ВОДОСТОКИ (A02)',
      targetLocationId: 'drainage-system',
      targetSpawnX: 1500,
      targetSpawnY: 335
    },

    {
      id: 'gw-pipe-to-industrial',
      startX: 1355,
      startY: 246,
      endX: 1388,
      endY: 246,
      label: '➔ РУЇНИ ТРУБ (B01)',
      targetLocationId: 'industrial-complex',
      targetSpawnX: 105,
      targetSpawnY: 215
    },

    {
      id: 'gw-pipe-to-south',
      startX: 1350,
      startY: 616,
      endX: 1388,
      endY: 616,
      label: '➔ СТАРІ ТУНЕЛІ (D01)',
      targetLocationId: 'outskirts-south',
      targetSpawnX: 95,
      targetSpawnY: 610
    }
  ],
  items: [
    { id: 'gw-spear-1', type: 'spear', x: 300, y: 470 },
    { id: 'gw-spear-2', type: 'spear', x: 600, y: 410 },
    { id: 'gw-spear-3', type: 'spear', x: 840, y: 440 },
    { id: 'gw-espear-1', type: 'explosive_spear', x: 640, y: 410 },
    { id: 'gw-cherry-1', type: 'cherrybomb', x: 290, y: 250 },
    { id: 'gw-cherry-2', type: 'cherrybomb', x: 880, y: 440 },
    { id: 'gw-pearl-1', type: 'pearl', x: 1060, y: 250, pearlVariant: 3 },
    { id: 'gw-batfly-1', type: 'batfly', x: 480, y: 320 },
    { id: 'gw-rock-1', type: 'rock', x: 160, y: 620 },
    { id: 'gw-rock-2', type: 'rock', x: 480, y: 620 },
    { id: 'gw-rock-3', type: 'rock', x: 760, y: 620 },
    { id: 'gw-berry-1', type: 'berry', x: 520, y: 210 },
    { id: 'gw-berry-2', type: 'berry', x: 600, y: 210 },
    { id: 'gw-berry-3', type: 'berry', x: 680, y: 210 },
    { id: 'gw-berry-4', type: 'berry', x: 760, y: 210 }
  ]
};

// 5. SU_C01 — Верхні башти Окраїн (Outskirts Upper Towers)
export const CHIMNEY_CANOPY_LOCATION: CustomLocationData = {
  id: 'chimney-canopy',
  name: 'Окраїни: Верхні башти (SU_C01)',
  region: 'SU',
  version: 3,
  width: 1600,
  height: 940,
  playerSpawn: { x: 145, y: 820 },
  npcSpawn: { x: 1080, y: 480 },
  platforms: [
    { id: 'cc-ground-left', x: 0, y: 870, w: 460, h: 70, type: 'concrete', label: 'ЗАХІДНИЙ ПІЛОН' },
    { id: 'cc-ground-bridge', x: 460, y: 890, w: 720, h: 50, type: 'pipe', label: 'НИЖНІЙ ПЕРЕХІД' },
    { id: 'cc-ground-right', x: 1180, y: 870, w: 420, h: 70, type: 'concrete', label: 'СХІДНИЙ ПІЛОН' },

    { id: 'cc-tower-w', x: 240, y: 400, w: 100, h: 470, type: 'concrete', label: 'БАШТА 1' },
    { id: 'cc-tower-mid', x: 720, y: 280, w: 120, h: 610, type: 'concrete', label: 'ГОЛОВНА БАШТА' },
    { id: 'cc-tower-e', x: 1240, y: 360, w: 100, h: 510, type: 'concrete', label: 'БАШТА 2' },

    { id: 'cc-catwalk-low', x: 340, y: 650, w: 380, h: 18, type: 'metal' },
    { id: 'cc-catwalk-mid', x: 840, y: 530, w: 400, h: 18, type: 'metal' },
    { id: 'cc-catwalk-high', x: 340, y: 380, w: 380, h: 18, type: 'metal', label: 'МЕТАЛЕВИЙ МІСТ' },
    { id: 'cc-catwalk-sky', x: 840, y: 260, w: 440, h: 18, type: 'metal', label: 'ВЕРХНІЙ МІСТ' },

    { id: 'cc-pipe-w', x: 60, y: 500, w: 180, h: 18, type: 'pipe' },
    { id: 'cc-pipe-e', x: 1340, y: 500, w: 260, h: 18, type: 'pipe', label: 'ШЛЯХ ДО ГАЛЕРЕЙ' }
  ],
  poles: [
    { id: 'cc-pole-1', x: 170, yMin: 380, yMax: 870 },
    { id: 'cc-pole-2', x: 375, yMin: 340, yMax: 890 },
    { id: 'cc-pole-3', x: 580, yMin: 340, yMax: 890 },
    { id: 'cc-pole-4', x: 880, yMin: 240, yMax: 890 },
    { id: 'cc-pole-5', x: 1120, yMin: 240, yMax: 890 },
    { id: 'cc-pole-6', x: 1410, yMin: 340, yMax: 870 }
  ],
  transitPipes: [
    { id: 'cc-sc-1', startX: 290, startY: 378, endX: 430, endY: 628, label: 'Шахта C01-1' },
    { id: 'cc-sc-2', startX: 800, startY: 508, endX: 940, endY: 238, label: 'Шахта C01-2' },

    {
      id: 'cc-pipe-shelter',
      startX: 640,
      startY: 356,
      endX: 690,
      endY: 356,
      label: '⛊ УКРИТТЯ SU-S05',
      isShelterPipe: true,
      targetLocationId: 'shelter-chimney',
      targetSpawnX: 120,
      targetSpawnY: 315
    },

    {
      id: 'cc-pipe-to-industrial',
      startX: 70,
      startY: 846,
      endX: 70,
      endY: 890,
      label: '➔ РУЇНИ ТРУБ (B01)',
      targetLocationId: 'industrial-complex',
      targetSpawnX: 840,
      targetSpawnY: 195
    },

    {
      id: 'cc-pipe-to-shaded',
      startX: 1555,
      startY: 476,
      endX: 1588,
      endY: 476,
      label: '➔ ЗАТІНЕНІ ГАЛЕРЕЇ (C02)',
      targetLocationId: 'shaded-citadel',
      targetSpawnX: 105,
      targetSpawnY: 200
    },

    {
      id: 'cc-pipe-to-bridge',
      startX: 1555,
      startY: 846,
      endX: 1588,
      endY: 846,
      label: '➔ ЗРУЙНОВАНИЙ МІСТ (D02)',
      targetLocationId: 'outskirts-bridge',
      targetSpawnX: 95,
      targetSpawnY: 245
    }
  ],
  items: [
    { id: 'cc-spear-1', type: 'spear', x: 270, y: 380 },
    { id: 'cc-spear-2', type: 'spear', x: 760, y: 260 },
    { id: 'cc-spear-3', type: 'spear', x: 1280, y: 340 },
    { id: 'cc-espear-1', type: 'explosive_spear', x: 1020, y: 240 },
    { id: 'cc-pearl-1', type: 'pearl', x: 1180, y: 240, pearlVariant: 1 },
    { id: 'cc-batfly-1', type: 'batfly', x: 510, y: 520 },
    { id: 'cc-batfly-2', type: 'batfly', x: 1040, y: 410 },
    { id: 'cc-rock-1', type: 'rock', x: 400, y: 630 },
    { id: 'cc-rock-2', type: 'rock', x: 960, y: 240 },
    { id: 'cc-berry-1', type: 'berry', x: 440, y: 360 },
    { id: 'cc-berry-2', type: 'berry', x: 520, y: 360 },
    { id: 'cc-berry-3', type: 'berry', x: 920, y: 510 },
    { id: 'cc-berry-4', type: 'berry', x: 1000, y: 510 }
  ]
};

// 6. SU_C02 — Затінені галереї Окраїн (Shaded Galleries)
export const SHADED_CITADEL_LOCATION: CustomLocationData = {
  id: 'shaded-citadel',
  name: 'Окраїни: Затінені галереї (SU_C02)',
  region: 'SU',
  version: 3,
  width: 1500,
  height: 740,
  playerSpawn: { x: 105, y: 200 },
  npcSpawn: { x: 1180, y: 620 },
  platforms: [
    { id: 'sh-ground', x: 0, y: 680, w: 1500, h: 60, type: 'concrete', label: 'ЗАТІНЕНА ГАЛЕРЕЯ' },

    { id: 'sh-pillar-1', x: 250, y: 360, w: 90, h: 320, type: 'concrete', label: 'ОПОРА 1' },
    { id: 'sh-pillar-2', x: 560, y: 300, w: 90, h: 380, type: 'concrete', label: 'ОПОРА 2' },
    { id: 'sh-pillar-3', x: 920, y: 340, w: 100, h: 340, type: 'concrete', label: 'ОПОРА 3' },
    { id: 'sh-pillar-4', x: 1240, y: 380, w: 90, h: 300, type: 'concrete', label: 'ОПОРА 4' },

    { id: 'sh-arch-1', x: 0, y: 240, w: 280, h: 22, type: 'concrete', label: 'ВХІД З БАШТ' },
    { id: 'sh-arch-2', x: 340, y: 440, w: 220, h: 20, type: 'metal' },
    { id: 'sh-arch-3', x: 650, y: 360, w: 270, h: 22, type: 'concrete', label: 'СПУСК У ЗАЛУ' },
    { id: 'sh-arch-4', x: 1020, y: 450, w: 220, h: 20, type: 'metal', label: 'СХІДНИЙ ПРОХІД' },
    { id: 'sh-high-beam', x: 430, y: 170, w: 660, h: 18, type: 'pipe', label: 'ВЕРХНІЙ АКВЕДУК' },

    { id: 'sh-wall-1', x: 420, y: 460, w: 28, h: 220, type: 'wall' },
    { id: 'sh-wall-2', x: 1110, y: 470, w: 28, h: 210, type: 'wall' }
  ],
  poles: [
    { id: 'sh-pole-1', x: 175, yMin: 220, yMax: 680 },
    { id: 'sh-pole-2', x: 480, yMin: 170, yMax: 680 },
    { id: 'sh-pole-3', x: 780, yMin: 170, yMax: 680 },
    { id: 'sh-pole-4', x: 1060, yMin: 170, yMax: 680 },
    { id: 'sh-pole-5', x: 1370, yMin: 240, yMax: 680 }
  ],
  transitPipes: [
    { id: 'sh-sc-1', startX: 295, startY: 338, endX: 370, endY: 418, label: 'Перехід 1' },
    { id: 'sh-sc-2', startX: 680, startY: 338, endX: 1040, endY: 428, label: 'Перехід 2' },

    {
      id: 'sh-pipe-shelter',
      startX: 760,
      startY: 656,
      endX: 810,
      endY: 656,
      label: '⛊ УКРИТТЯ SU-S06',
      isShelterPipe: true,
      targetLocationId: 'shelter-shaded',
      targetSpawnX: 120,
      targetSpawnY: 315
    },

    {
      id: 'sh-pipe-to-chimney',
      startX: 45,
      startY: 216,
      endX: 12,
      endY: 216,
      label: '➔ ВЕРХНІ БАШТИ (C01)',
      targetLocationId: 'chimney-canopy',
      targetSpawnX: 1495,
      targetSpawnY: 460
    },

    {
      id: 'sh-pipe-to-industrial',
      startX: 1455,
      startY: 656,
      endX: 1488,
      endY: 656,
      label: '➔ РУЇНИ ТРУБ (B01)',
      targetLocationId: 'industrial-complex',
      targetSpawnX: 1695,
      targetSpawnY: 335
    },

    {
      id: 'sh-pipe-to-great-hall',
      startX: 830,
      startY: 336,
      endX: 830,
      endY: 290,
      label: '➔ ВЕЛИКА ЗАЛА (H01)',
      targetLocationId: 'outskirts-great-hall',
      targetSpawnX: 900,
      targetSpawnY: 315
    },

    {
      id: 'sh-pipe-to-east-gate',
      startX: 1180,
      startY: 426,
      endX: 1220,
      endY: 426,
      label: '➔ СХІДНИЙ ФОРПОСТ (E01)',
      targetLocationId: 'outskirts-east-gate',
      targetSpawnX: 95,
      targetSpawnY: 215
    }
  ],
  items: [
    { id: 'sh-spear-1', type: 'spear', x: 270, y: 340 },
    { id: 'sh-spear-2', type: 'spear', x: 950, y: 320 },
    { id: 'sh-cherry-1', type: 'cherrybomb', x: 440, y: 420 },
    { id: 'sh-pearl-1', type: 'pearl', x: 1120, y: 430, pearlVariant: 2 },
    { id: 'sh-batfly-1', type: 'batfly', x: 650, y: 260 },
    { id: 'sh-batfly-2', type: 'batfly', x: 900, y: 260 },
    { id: 'sh-rock-1', type: 'rock', x: 190, y: 660 },
    { id: 'sh-rock-2', type: 'rock', x: 740, y: 340 },
    { id: 'sh-rock-3', type: 'rock', x: 1320, y: 660 },
    { id: 'sh-berry-1', type: 'berry', x: 480, y: 150 },
    { id: 'sh-berry-2', type: 'berry', x: 560, y: 150 },
    { id: 'sh-berry-3', type: 'berry', x: 640, y: 150 },
    { id: 'sh-berry-4', type: 'berry', x: 720, y: 150 },
    { id: 'sh-berry-5', type: 'berry', x: 800, y: 150 }
  ]
};

// 7. SU_H01 — ВЕЛИКА ЗАЛА ОКРАЇН (Enormous Multi-Tier Central Hall: 3200 x 1360)
export const GREAT_HALL_LOCATION: CustomLocationData = {
  id: 'outskirts-great-hall',
  name: 'Окраїни: Велика зала (SU_H01)',
  region: 'SU',
  version: 3,
  width: 3200,
  height: 1360,
  playerSpawn: { x: 160, y: 1225 },
  npcSpawn: { x: 1580, y: 1225 },
  platforms: [
    // Enormous ground floor spanning full 3200px
    { id: 'gh-ground', x: 0, y: 1280, w: 3200, h: 80, type: 'concrete', label: 'ВЕЛИКА ЗАЛА ОКРАЇН' },

    // Four monumental concrete pillars
    { id: 'gh-pillar-1', x: 420, y: 660, w: 120, h: 620, type: 'concrete', label: 'ПІЛОН I' },
    { id: 'gh-pillar-2', x: 1120, y: 520, w: 130, h: 760, type: 'concrete', label: 'ПІЛОН II' },
    { id: 'gh-pillar-3', x: 1920, y: 540, w: 130, h: 740, type: 'concrete', label: 'ПІЛОН III' },
    { id: 'gh-pillar-4', x: 2620, y: 680, w: 120, h: 600, type: 'concrete', label: 'ПІЛОН IV' },

    // Ground barriers flanked by vertical poles
    { id: 'gh-wall-1', x: 820, y: 1020, w: 28, h: 260, type: 'wall', label: 'ПЕРЕГОРОДКА W' },
    { id: 'gh-wall-2', x: 2300, y: 1020, w: 28, h: 260, type: 'wall', label: 'ПЕРЕГОРОДКА E' },

    // Tier 1: Lower Catwalks
    { id: 'gh-low-w', x: 60, y: 1040, w: 360, h: 20, type: 'metal' },
    { id: 'gh-low-1', x: 540, y: 1000, w: 580, h: 20, type: 'metal' },
    { id: 'gh-low-mid', x: 1250, y: 1020, w: 670, h: 22, type: 'concrete', label: 'НИЖНІЙ ПРОГІН' },
    { id: 'gh-low-2', x: 2050, y: 980, w: 570, h: 20, type: 'metal' },
    { id: 'gh-low-e', x: 2740, y: 1030, w: 400, h: 20, type: 'metal' },

    // Tier 2: Mid Bridges
    { id: 'gh-mid-1', x: 140, y: 720, w: 280, h: 18, type: 'pipe' },
    { id: 'gh-mid-2', x: 540, y: 680, w: 580, h: 20, type: 'metal', label: 'ЗАХІДНИЙ МІСТ' },
    { id: 'gh-mid-3', x: 1250, y: 690, w: 670, h: 20, type: 'metal', label: 'ЦЕНТРАЛЬНИЙ ПРОЛІТ' },
    { id: 'gh-mid-4', x: 2050, y: 660, w: 570, h: 20, type: 'metal', label: 'СХІДНИЙ МІСТ' },
    { id: 'gh-mid-e', x: 2740, y: 700, w: 460, h: 20, type: 'pipe', label: 'ВИХІД НА МІСТ' },

    // Tier 3: Upper Rafters & High Pipes
    { id: 'gh-top-1', x: 520, y: 360, w: 720, h: 18, type: 'pipe', label: 'ВЕРХНЯ МАГІСТРАЛЬ W' },
    { id: 'gh-top-2', x: 1320, y: 340, w: 680, h: 18, type: 'pipe', label: 'КУПОЛЬНИЙ ПЕРЕХІД' },
    { id: 'gh-top-3', x: 2080, y: 370, w: 780, h: 18, type: 'pipe', label: 'ВЕРХНЯ МАГІСТРАЛЬ E' }
  ],
  poles: [
    { id: 'gh-pole-1', x: 130, yMin: 680, yMax: 1280 },
    { id: 'gh-pole-2', x: 380, yMin: 620, yMax: 1280 },
    { id: 'gh-pole-3', x: 580, yMin: 320, yMax: 1280 },
    { id: 'gh-pole-4', x: 780, yMin: 340, yMax: 1280 },
    { id: 'gh-pole-5', x: 1050, yMin: 320, yMax: 1280 },
    { id: 'gh-pole-6', x: 1310, yMin: 310, yMax: 1280 },
    { id: 'gh-pole-7', x: 1580, yMin: 310, yMax: 1280 },
    { id: 'gh-pole-8', x: 1860, yMin: 310, yMax: 1280 },
    { id: 'gh-pole-9', x: 2120, yMin: 330, yMax: 1280 },
    { id: 'gh-pole-10', x: 2365, yMin: 330, yMax: 1280 },
    { id: 'gh-pole-11', x: 2580, yMin: 340, yMax: 1280 },
    { id: 'gh-pole-12', x: 2840, yMin: 340, yMax: 1280 },
    { id: 'gh-pole-13', x: 3060, yMin: 660, yMax: 1280 }
  ],
  transitPipes: [
    // Internal Hall Shortcut Conduits
    { id: 'gh-sc-1', startX: 220, startY: 1256, endX: 640, endY: 656, label: 'Шахта Захід' },
    { id: 'gh-sc-2', startX: 1420, startY: 996, endX: 1740, endY: 316, label: 'Шахта Центр' },
    { id: 'gh-sc-3', startX: 2960, startY: 1256, endX: 2460, endY: 636, label: 'Шахта Схід' },

    // Den #2 Pipe -> Central Lizard Den
    {
      id: 'gh-pipe-to-den',
      startX: 1590,
      startY: 1256,
      endX: 1590,
      endY: 1300,
      label: '▼ ЛІГВО ЯЩЕРА SU-DEN2',
      isDenPipe: true,
      targetLocationId: 'lizard-den-hall',
      targetSpawnX: 120,
      targetSpawnY: 315
    },

    // West Ground -> SU_A01 Courtyard
    {
      id: 'gh-pipe-to-outskirts',
      startX: 48,
      startY: 1256,
      endX: 12,
      endY: 1256,
      label: '➔ ВХІДНИЙ ДВІР (A01)',
      targetLocationId: 'outskirts-default',
      targetSpawnX: 640,
      targetSpawnY: 165
    },

    // South-West Ground -> SU_A02 Lower Drains
    {
      id: 'gh-pipe-to-drainage',
      startX: 620,
      startY: 1256,
      endX: 620,
      endY: 1300,
      label: '➔ НИЖНІ ВОДОСТОКИ (A02)',
      targetLocationId: 'drainage-system',
      targetSpawnX: 720,
      targetSpawnY: 245
    },

    // South-East Ground -> SU_D01 Old Tunnels
    {
      id: 'gh-pipe-to-south',
      startX: 1980,
      startY: 1256,
      endX: 1980,
      endY: 1300,
      label: '➔ СТАРІ ТУНЕЛІ (D01)',
      targetLocationId: 'outskirts-south',
      targetSpawnX: 780,
      targetSpawnY: 195
    },

    // High Rafters -> SU_C02 Shaded Galleries
    {
      id: 'gh-pipe-to-shaded',
      startX: 900,
      startY: 336,
      endX: 900,
      endY: 290,
      label: '➔ ЗАТІНЕНІ ГАЛЕРЕЇ (C02)',
      targetLocationId: 'shaded-citadel',
      targetSpawnX: 830,
      targetSpawnY: 325
    },

    // East Mid -> SU_D02 Broken Bridge
    {
      id: 'gh-pipe-to-bridge',
      startX: 3152,
      startY: 676,
      endX: 3188,
      endY: 676,
      label: '➔ ЗРУЙНОВАНИЙ МІСТ (D02)',
      targetLocationId: 'outskirts-bridge',
      targetSpawnX: 105,
      targetSpawnY: 505
    },

    // East Ground -> SU_E01 East Outpost
    {
      id: 'gh-pipe-to-east-gate',
      startX: 3152,
      startY: 1256,
      endX: 3188,
      endY: 1256,
      label: '➔ СХІДНИЙ ФОРПОСТ (E01)',
      targetLocationId: 'outskirts-east-gate',
      targetSpawnX: 95,
      targetSpawnY: 650
    }
  ],
  items: [
    { id: 'gh-spear-1', type: 'spear', x: 300, y: 1260 },
    { id: 'gh-spear-2', type: 'spear', x: 740, y: 980 },
    { id: 'gh-spear-3', type: 'spear', x: 1520, y: 670 },
    { id: 'gh-spear-4', type: 'spear', x: 2240, y: 960 },
    { id: 'gh-spear-5', type: 'spear', x: 2880, y: 1260 },
    { id: 'gh-espear-1', type: 'explosive_spear', x: 1180, y: 500 },
    { id: 'gh-espear-2', type: 'explosive_spear', x: 1980, y: 520 },
    { id: 'gh-rock-1', type: 'rock', x: 460, y: 640 },
    { id: 'gh-rock-2', type: 'rock', x: 1380, y: 1260 },
    { id: 'gh-rock-3', type: 'rock', x: 2150, y: 640 },
    { id: 'gh-rock-4', type: 'rock', x: 2670, y: 660 },
    { id: 'gh-cherry-1', type: 'cherrybomb', x: 910, y: 660 },
    { id: 'gh-cherry-2', type: 'cherrybomb', x: 2420, y: 350 },
    { id: 'gh-pearl-1', type: 'pearl', x: 640, y: 340, pearlVariant: 0 },
    { id: 'gh-pearl-2', type: 'pearl', x: 2520, y: 350, pearlVariant: 3 },
    { id: 'gh-batfly-1', type: 'batfly', x: 350, y: 880 },
    { id: 'gh-batfly-2', type: 'batfly', x: 960, y: 510 },
    { id: 'gh-batfly-3', type: 'batfly', x: 1620, y: 850 },
    { id: 'gh-batfly-4', type: 'batfly', x: 2280, y: 510 },
    { id: 'gh-batfly-5', type: 'batfly', x: 2900, y: 880 },
    { id: 'gh-berry-1', type: 'berry', x: 200, y: 1020 },
    { id: 'gh-berry-2', type: 'berry', x: 740, y: 340 },
    { id: 'gh-berry-3', type: 'berry', x: 820, y: 340 },
    { id: 'gh-berry-4', type: 'berry', x: 1460, y: 320 },
    { id: 'gh-berry-5', type: 'berry', x: 1560, y: 320 },
    { id: 'gh-berry-6', type: 'berry', x: 1660, y: 320 },
    { id: 'gh-berry-7', type: 'berry', x: 1700, y: 1000 },
    { id: 'gh-berry-8', type: 'berry', x: 2240, y: 350 },
    { id: 'gh-berry-9', type: 'berry', x: 2340, y: 350 },
    { id: 'gh-berry-10', type: 'berry', x: 2880, y: 1010 }
  ]
};

// 8. SU_D01 — Старі тунелі Окраїн (Old Culvert Tunnels)
export const OUTSKIRTS_SOUTH_LOCATION: CustomLocationData = {
  id: 'outskirts-south',
  name: 'Окраїни: Старі тунелі (SU_D01)',
  region: 'SU',
  version: 3,
  width: 1550,
  height: 720,
  playerSpawn: { x: 100, y: 610 },
  npcSpawn: { x: 1120, y: 600 },
  platforms: [
    { id: 'sd-ground', x: 0, y: 660, w: 1550, h: 60, type: 'concrete', label: 'СТАРІ ТУНЕЛІ' },
    { id: 'sd-block-1', x: 280, y: 470, w: 110, h: 190, type: 'concrete', label: 'КАМЕРА 1' },
    { id: 'sd-wall-1', x: 540, y: 420, w: 28, h: 240, type: 'wall', label: 'ПЕРЕКРИТТЯ' },
    { id: 'sd-block-2', x: 980, y: 450, w: 120, h: 210, type: 'concrete', label: 'КАМЕРА 2' },
    { id: 'sd-wall-2', x: 1240, y: 430, w: 28, h: 230, type: 'wall' },

    { id: 'sd-mid-1', x: 120, y: 450, w: 320, h: 18, type: 'metal' },
    { id: 'sd-mid-2', x: 640, y: 440, w: 340, h: 18, type: 'metal' },
    { id: 'sd-top-1', x: 460, y: 240, w: 620, h: 18, type: 'pipe', label: 'ПІДЗЕМНИЙ ХІД У ЗАЛУ' }
  ],
  poles: [
    { id: 'sd-pole-1', x: 180, yMin: 240, yMax: 660 },
    { id: 'sd-pole-2', x: 485, yMin: 220, yMax: 660 },
    { id: 'sd-pole-3', x: 615, yMin: 220, yMax: 660 },
    { id: 'sd-pole-4', x: 920, yMin: 220, yMax: 660 },
    { id: 'sd-pole-5', x: 1185, yMin: 240, yMax: 660 },
    { id: 'sd-pole-6', x: 1325, yMin: 260, yMax: 660 }
  ],
  transitPipes: [
    { id: 'sd-sc-1', startX: 330, startY: 428, endX: 800, endY: 416, label: 'Колектор D01' },

    {
      id: 'sd-pipe-to-garbage',
      startX: 45,
      startY: 636,
      endX: 12,
      endY: 636,
      label: '➔ ЗАВАЛИ БРУХТУ (B02)',
      targetLocationId: 'garbage-wastes',
      targetSpawnX: 1285,
      targetSpawnY: 595
    },

    {
      id: 'sd-pipe-to-great-hall',
      startX: 780,
      startY: 216,
      endX: 780,
      endY: 170,
      label: '➔ ВЕЛИКА ЗАЛА (H01)',
      targetLocationId: 'outskirts-great-hall',
      targetSpawnX: 1980,
      targetSpawnY: 1220
    },

    {
      id: 'sd-pipe-to-bridge',
      startX: 1505,
      startY: 636,
      endX: 1538,
      endY: 636,
      label: '➔ ЗРУЙНОВАНИЙ МІСТ (D02)',
      targetLocationId: 'outskirts-bridge',
      targetSpawnX: 105,
      targetSpawnY: 710
    }
  ],
  items: [
    { id: 'sd-spear-1', type: 'spear', x: 310, y: 450 },
    { id: 'sd-spear-2', type: 'spear', x: 1030, y: 430 },
    { id: 'sd-rock-1', type: 'rock', x: 420, y: 640 },
    { id: 'sd-rock-2', type: 'rock', x: 860, y: 640 },
    { id: 'sd-cherry-1', type: 'cherrybomb', x: 690, y: 420 },
    { id: 'sd-pearl-1', type: 'pearl', x: 520, y: 220, pearlVariant: 2 },
    { id: 'sd-batfly-1', type: 'batfly', x: 560, y: 330 },
    { id: 'sd-batfly-2', type: 'batfly', x: 1100, y: 310 },
    { id: 'sd-berry-1', type: 'berry', x: 580, y: 220 },
    { id: 'sd-berry-2', type: 'berry', x: 660, y: 220 },
    { id: 'sd-berry-3', type: 'berry', x: 900, y: 220 },
    { id: 'sd-berry-4', type: 'berry', x: 980, y: 220 }
  ]
};

// 9. SU_D02 — Зруйнований міст Окраїн (Broken Viaduct Bridge)
export const OUTSKIRTS_BRIDGE_LOCATION: CustomLocationData = {
  id: 'outskirts-bridge',
  name: 'Окраїни: Зруйнований міст (SU_D02)',
  region: 'SU',
  version: 3,
  width: 1700,
  height: 820,
  playerSpawn: { x: 110, y: 505 },
  npcSpawn: { x: 1280, y: 700 },
  platforms: [
    { id: 'br-ground', x: 0, y: 760, w: 1700, h: 60, type: 'concrete', label: 'НИЗ ВІАДУКА' },
    { id: 'br-pier-1', x: 340, y: 340, w: 100, h: 420, type: 'concrete', label: 'ОПОРА А' },
    { id: 'br-pier-2', x: 860, y: 300, w: 110, h: 460, type: 'concrete', label: 'ОПОРА Б' },
    { id: 'br-pier-3', x: 1320, y: 360, w: 100, h: 400, type: 'concrete', label: 'ОПОРА В' },

    { id: 'br-deck-w-top', x: 0, y: 300, w: 340, h: 20, type: 'pipe', label: 'ВЕРХНІЙ ПРОЛІТ' },
    { id: 'br-deck-w-mid', x: 0, y: 550, w: 340, h: 20, type: 'metal', label: 'МІСТ У ЗАЛУ' },
    { id: 'br-deck-c-mid', x: 440, y: 520, w: 420, h: 20, type: 'metal' },
    { id: 'br-deck-c-top', x: 440, y: 300, w: 420, h: 18, type: 'pipe' },
    { id: 'br-deck-e-mid', x: 970, y: 550, w: 730, h: 20, type: 'metal', label: 'СХІДНИЙ ПРОЛІТ' },
    { id: 'br-deck-e-top', x: 970, y: 320, w: 420, h: 18, type: 'pipe' }
  ],
  poles: [
    { id: 'br-pole-1', x: 180, yMin: 280, yMax: 760 },
    { id: 'br-pole-2', x: 495, yMin: 280, yMax: 760 },
    { id: 'br-pole-3', x: 790, yMin: 280, yMax: 760 },
    { id: 'br-pole-4', x: 1040, yMin: 280, yMax: 760 },
    { id: 'br-pole-5', x: 1265, yMin: 300, yMax: 760 },
    { id: 'br-pole-6', x: 1520, yMin: 340, yMax: 760 }
  ],
  transitPipes: [
    { id: 'br-sc-1', startX: 390, startY: 318, endX: 1120, endY: 526, label: 'Ферма моста' },

    {
      id: 'br-pipe-to-chimney',
      startX: 45,
      startY: 276,
      endX: 12,
      endY: 276,
      label: '➔ ВЕРХНІ БАШТИ (C01)',
      targetLocationId: 'chimney-canopy',
      targetSpawnX: 1495,
      targetSpawnY: 825
    },

    {
      id: 'br-pipe-to-great-hall',
      startX: 45,
      startY: 526,
      endX: 12,
      endY: 526,
      label: '➔ ВЕЛИКА ЗАЛА (H01)',
      targetLocationId: 'outskirts-great-hall',
      targetSpawnX: 3080,
      targetSpawnY: 655
    },

    {
      id: 'br-pipe-to-south',
      startX: 45,
      startY: 736,
      endX: 12,
      endY: 736,
      label: '➔ СТАРІ ТУНЕЛІ (D01)',
      targetLocationId: 'outskirts-south',
      targetSpawnX: 1445,
      targetSpawnY: 610
    },

    {
      id: 'br-pipe-to-east-gate',
      startX: 1655,
      startY: 526,
      endX: 1688,
      endY: 526,
      label: '➔ СХІДНИЙ ФОРПОСТ (E01)',
      targetLocationId: 'outskirts-east-gate',
      targetSpawnX: 95,
      targetSpawnY: 420
    }
  ],
  items: [
    { id: 'br-spear-1', type: 'spear', x: 375, y: 320 },
    { id: 'br-spear-2', type: 'spear', x: 910, y: 280 },
    { id: 'br-espear-1', type: 'explosive_spear', x: 640, y: 500 },
    { id: 'br-rock-1', type: 'rock', x: 610, y: 740 },
    { id: 'br-rock-2', type: 'rock', x: 1180, y: 530 },
    { id: 'br-pearl-1', type: 'pearl', x: 1365, y: 340, pearlVariant: 1 },
    { id: 'br-batfly-1', type: 'batfly', x: 650, y: 410 },
    { id: 'br-batfly-2', type: 'batfly', x: 1150, y: 420 },
    { id: 'br-berry-1', type: 'berry', x: 560, y: 280 },
    { id: 'br-berry-2', type: 'berry', x: 710, y: 280 },
    { id: 'br-berry-3', type: 'berry', x: 1080, y: 300 },
    { id: 'br-berry-4', type: 'berry', x: 1160, y: 300 }
  ]
};

// 10. SU_E01 — Східний форпост Окраїн (East Perimeter Outpost + Lizard Den #3)
export const OUTSKIRTS_EAST_GATE_LOCATION: CustomLocationData = {
  id: 'outskirts-east-gate',
  name: 'Окраїни: Східний форпост (SU_E01)',
  region: 'SU',
  version: 3,
  width: 1500,
  height: 760,
  playerSpawn: { x: 110, y: 650 },
  npcSpawn: { x: 1050, y: 650 },
  platforms: [
    { id: 'eg-ground', x: 0, y: 700, w: 1500, h: 60, type: 'concrete', label: 'СХІДНИЙ ФОРПОСТ' },

    { id: 'eg-tower-1', x: 360, y: 340, w: 110, h: 360, type: 'concrete', label: 'ВАРТОВА 1' },
    { id: 'eg-wall-1', x: 680, y: 440, w: 28, h: 260, type: 'wall', label: 'БРАМА' },
    { id: 'eg-tower-2', x: 960, y: 300, w: 120, h: 400, type: 'concrete', label: 'ВАРТОВА 2' },

    { id: 'eg-ledge-top-w', x: 0, y: 260, w: 360, h: 20, type: 'pipe', label: 'ВЕРХНІЙ ХІД' },
    { id: 'eg-ledge-mid-w', x: 0, y: 470, w: 360, h: 20, type: 'metal', label: 'НАСТИЛ МОСТА' },
    { id: 'eg-ledge-mid-c', x: 470, y: 460, w: 490, h: 20, type: 'metal' },
    { id: 'eg-ledge-top-c', x: 470, y: 250, w: 490, h: 18, type: 'pipe' },
    { id: 'eg-ledge-den', x: 1080, y: 260, w: 390, h: 22, type: 'metal', label: 'ГНІЗДОВИЙ КАРНИЗ DEN3' }
  ],
  poles: [
    { id: 'eg-pole-1', x: 185, yMin: 240, yMax: 700 },
    { id: 'eg-pole-2', x: 520, yMin: 230, yMax: 700 },
    { id: 'eg-pole-3', x: 750, yMin: 230, yMax: 700 },
    { id: 'eg-pole-4', x: 920, yMin: 230, yMax: 700 },
    { id: 'eg-pole-5', x: 1150, yMin: 240, yMax: 700 },
    { id: 'eg-pole-6', x: 1380, yMin: 240, yMax: 700 }
  ],
  transitPipes: [
    { id: 'eg-sc-1', startX: 415, startY: 318, endX: 1240, endY: 676, label: 'Шлюз Форпосту' },

    // Den #3 Pipe -> East Lizard Den
    {
      id: 'eg-pipe-to-den',
      startX: 1290,
      startY: 236,
      endX: 1340,
      endY: 236,
      label: '▼ ЛІГВО ЯЩЕРА SU-DEN3',
      isDenPipe: true,
      targetLocationId: 'lizard-den-east',
      targetSpawnX: 120,
      targetSpawnY: 315
    },

    {
      id: 'eg-pipe-to-shaded',
      startX: 45,
      startY: 236,
      endX: 12,
      endY: 236,
      label: '➔ ЗАТІНЕНІ ГАЛЕРЕЇ (C02)',
      targetLocationId: 'shaded-citadel',
      targetSpawnX: 1135,
      targetSpawnY: 405
    },

    {
      id: 'eg-pipe-to-bridge',
      startX: 45,
      startY: 446,
      endX: 12,
      endY: 446,
      label: '➔ ЗРУЙНОВАНИЙ МІСТ (D02)',
      targetLocationId: 'outskirts-bridge',
      targetSpawnX: 1595,
      targetSpawnY: 505
    },

    {
      id: 'eg-pipe-to-great-hall',
      startX: 45,
      startY: 676,
      endX: 12,
      endY: 676,
      label: '➔ ВЕЛИКА ЗАЛА (H01)',
      targetLocationId: 'outskirts-great-hall',
      targetSpawnX: 3080,
      targetSpawnY: 1220
    },
    {
      id: 'eg-pipe-to-gate-sd',
      startX: 1455,
      startY: 676,
      endX: 1488,
      endY: 676,
      label: '➔ БРАМА КАРМИ V (GATE)',
      targetLocationId: 'gate-su-sd',
      targetSpawnX: 95,
      targetSpawnY: 430
    }
  ],
  items: [
    { id: 'eg-spear-1', type: 'spear', x: 400, y: 320 },
    { id: 'eg-spear-2', type: 'spear', x: 1010, y: 280 },
    { id: 'eg-espear-1', type: 'explosive_spear', x: 840, y: 440 },
    { id: 'eg-cherry-1', type: 'cherrybomb', x: 600, y: 440 },
    { id: 'eg-pearl-1', type: 'pearl', x: 1340, y: 680, pearlVariant: 3 },
    { id: 'eg-batfly-1', type: 'batfly', x: 640, y: 340 },
    { id: 'eg-batfly-2', type: 'batfly', x: 1220, y: 420 },
    { id: 'eg-rock-1', type: 'rock', x: 260, y: 680 },
    { id: 'eg-rock-2', type: 'rock', x: 880, y: 680 },
    { id: 'eg-berry-1', type: 'berry', x: 580, y: 230 },
    { id: 'eg-berry-2', type: 'berry', x: 660, y: 230 },
    { id: 'eg-berry-3', type: 'berry', x: 810, y: 230 },
    { id: 'eg-berry-4', type: 'berry', x: 1210, y: 240 }
  ]
};

// ============================================================================
// DEDICATED SHELTER ROOMS IN ОКРАЇНИ (БУНКЕРИ ГІБЕРНАЦІЇ SU)
// ============================================================================

function makeShelterLocation(cfg: {
  id: string;
  name: string;
  label: string;
  exitLabel: string;
  exitTargetId: string;
  exitX: number;
  exitY: number;
  berryPositions: Array<{ id: string; x: number; y: number }>;
}): CustomLocationData {
  return {
    id: cfg.id,
    name: cfg.name,
    region: 'SU',
    version: 3,
    width: 580,
    height: 420,
    isShelterRoom: true,
    playerSpawn: { x: 280, y: 295 },
    npcSpawn: { x: 420, y: 310 },
    platforms: [
      { id: `${cfg.id}-floor`, x: 0, y: 360, w: 580, h: 60, type: 'metal', label: cfg.label },
      { id: `${cfg.id}-wall-l`, x: 0, y: 0, w: 56, h: 360, type: 'wall' },
      { id: `${cfg.id}-wall-r`, x: 524, y: 0, w: 56, h: 360, type: 'wall' },
      { id: `${cfg.id}-ceiling`, x: 0, y: 0, w: 580, h: 48, type: 'concrete' },
      { id: `${cfg.id}-bunk`, x: 210, y: 340, w: 160, h: 20, type: 'concrete' },
      { id: `${cfg.id}-pipe`, x: 80, y: 165, w: 420, h: 16, type: 'pipe' }
    ],
    poles: [
      { id: `${cfg.id}-pole-1`, x: 150, yMin: 48, yMax: 360 },
      { id: `${cfg.id}-pole-2`, x: 430, yMin: 48, yMax: 360 }
    ],
    transitPipes: [
      {
        id: `${cfg.id}-exit-pipe`,
        startX: 110,
        startY: 336,
        endX: 62,
        endY: 336,
        label: cfg.exitLabel,
        targetLocationId: cfg.exitTargetId,
        targetSpawnX: cfg.exitX,
        targetSpawnY: cfg.exitY
      }
    ],
    items: cfg.berryPositions.map(b => ({ id: b.id, type: 'berry', x: b.x, y: b.y }))
  };
}

export const SHELTER_OUTSKIRTS_LOCATION = makeShelterLocation({
  id: 'shelter-outskirts',
  name: 'Укриття SU-S01 (Вхідний двір)',
  label: 'УКРИТТЯ SU-S01',
  exitLabel: '➔ ВИХІД У ДВІР (A01)',
  exitTargetId: 'outskirts-default',
  exitX: 1015,
  exitY: 530,
  berryPositions: [
    { id: 'su-sh-fruit-1', x: 340, y: 320 },
    { id: 'su-sh-fruit-2', x: 240, y: 320 }
  ]
});

export const SHELTER_DRAINAGE_LOCATION = makeShelterLocation({
  id: 'shelter-drainage',
  name: 'Укриття SU-S02 (Водостоки)',
  label: 'УКРИТТЯ SU-S02',
  exitLabel: '➔ ВИХІД У ВОДОСТОКИ (A02)',
  exitTargetId: 'drainage-system',
  exitX: 1315,
  exitY: 335,
  berryPositions: [{ id: 'ds-sh-fruit-1', x: 290, y: 320 }]
});

export const SHELTER_INDUSTRIAL_LOCATION = makeShelterLocation({
  id: 'shelter-industrial',
  name: 'Укриття SU-S03 (Руїни труб)',
  label: 'УКРИТТЯ SU-S03',
  exitLabel: '➔ ВИХІД У РУЇНИ (B01)',
  exitTargetId: 'industrial-complex',
  exitX: 155,
  exitY: 770,
  berryPositions: [{ id: 'hi-sh-fruit-1', x: 290, y: 320 }]
});

export const SHELTER_GARBAGE_LOCATION = makeShelterLocation({
  id: 'shelter-garbage',
  name: 'Укриття SU-S04 (Завали брухту)',
  label: 'УКРИТТЯ SU-S04',
  exitLabel: '➔ ВИХІД НА ЗАВАЛИ (B02)',
  exitTargetId: 'garbage-wastes',
  exitX: 1075,
  exitY: 590,
  berryPositions: [{ id: 'gw-sh-fruit-1', x: 290, y: 320 }]
});

export const SHELTER_CHIMNEY_LOCATION = makeShelterLocation({
  id: 'shelter-chimney',
  name: 'Укриття SU-S05 (Верхні башти)',
  label: 'УКРИТТЯ SU-S05',
  exitLabel: '➔ ВИХІД НА БАШТИ (C01)',
  exitTargetId: 'chimney-canopy',
  exitX: 595,
  exitY: 335,
  berryPositions: [{ id: 'cc-sh-fruit-1', x: 290, y: 320 }]
});

export const SHELTER_SHADED_LOCATION = makeShelterLocation({
  id: 'shelter-shaded',
  name: 'Укриття SU-S06 (Затінені галереї)',
  label: 'УКРИТТЯ SU-S06',
  exitLabel: '➔ ВИХІД У ГАЛЕРЕЇ (C02)',
  exitTargetId: 'shaded-citadel',
  exitX: 715,
  exitY: 630,
  berryPositions: [{ id: 'sh-sh-fruit-1', x: 290, y: 320 }]
});

// ============================================================================
// 3 DEDICATED LIZARD DEN CHAMBERS ACROSS ОКРАЇНИ (СУБТЕРРАНЕЇ ХИЖАКІВ)
// ============================================================================

function makeLizardDenLocation(cfg: {
  id: string;
  name: string;
  exitLabel: string;
  exitTargetId: string;
  exitX: number;
  exitY: number;
}): CustomLocationData {
  return {
    id: cfg.id,
    name: cfg.name,
    region: 'SU',
    version: 3,
    width: 800,
    height: 520,
    isLizardDenRoom: true,
    playerSpawn: { x: 135, y: 315 },
    npcSpawn: { x: 420, y: 340 },
    lizardDen: { x: 385, y: 315, w: 90, h: 65, spawnX: 430, spawnY: 345 },
    platforms: [
      { id: 'den-floor', x: 0, y: 440, w: 800, h: 80, type: 'concrete', label: 'ДНО ЛІГВА' },
      { id: `${cfg.id}-wall-l`, x: 0, y: 0, w: 66, h: 440, type: 'wall' },
      { id: `${cfg.id}-wall-r`, x: 734, y: 0, w: 66, h: 440, type: 'wall' },
      { id: `${cfg.id}-ceiling`, x: 0, y: 0, w: 800, h: 56, type: 'concrete' },
      { id: `${cfg.id}-shelf-entry`, x: 66, y: 360, w: 165, h: 22, type: 'pipe', label: 'ВХІДНИЙ ТУНЕЛЬ' },
      { id: `${cfg.id}-nest-main`, x: 300, y: 380, w: 260, h: 26, type: 'concrete', label: 'ГНІЗДО ХИЖАКА' },
      { id: `${cfg.id}-upper-1`, x: 200, y: 220, w: 180, h: 20, type: 'metal' },
      { id: `${cfg.id}-upper-2`, x: 480, y: 200, w: 190, h: 20, type: 'concrete' }
    ],
    poles: [
      { id: `${cfg.id}-pole-1`, x: 225, yMin: 56, yMax: 440 },
      { id: `${cfg.id}-pole-2`, x: 520, yMin: 56, yMax: 440 }
    ],
    transitPipes: [
      {
        id: 'den-exit-pipe',
        startX: 115,
        startY: 336,
        endX: 72,
        endY: 336,
        label: cfg.exitLabel,
        isDenPipe: true,
        targetLocationId: cfg.exitTargetId,
        targetSpawnX: cfg.exitX,
        targetSpawnY: cfg.exitY
      }
    ],
    items: [
      { id: `${cfg.id}-spear-1`, type: 'spear', x: 360, y: 360 },
      { id: `${cfg.id}-rock-1`, type: 'rock', x: 460, y: 360 },
      { id: `${cfg.id}-berry-1`, type: 'berry', x: 240, y: 200 },
      { id: `${cfg.id}-berry-2`, type: 'berry', x: 550, y: 180 }
    ]
  };
}

// Den #1 (West Sector — Courtyard)
export const LIZARD_DEN_OUTSKIRTS_LOCATION = makeLizardDenLocation({
  id: 'lizard-den-outskirts',
  name: 'Лігво SU-DEN1 (Західна нора)',
  exitLabel: '➔ ВИХІД У ДВІР (A01)',
  exitTargetId: 'outskirts-default',
  exitX: 995,
  exitY: 155
});

// Den #2 (Center Sector — Enormous Great Hall Undercroft)
export const LIZARD_DEN_HALL_LOCATION = makeLizardDenLocation({
  id: 'lizard-den-hall',
  name: 'Лігво SU-DEN2 (Центральне лігво)',
  exitLabel: '➔ ВИХІД У ВЕЛИКУ ЗАЛУ (H01)',
  exitTargetId: 'outskirts-great-hall',
  exitX: 1540,
  exitY: 1220
});

// Den #3 (East Sector — East Outpost)
export const LIZARD_DEN_EAST_LOCATION = makeLizardDenLocation({
  id: 'lizard-den-east',
  name: 'Лігво SU-DEN3 (Східна нора)',
  exitLabel: '➔ ВИХІД НА ФОРПОСТ (E01)',
  exitTargetId: 'outskirts-east-gate',
  exitX: 1240,
  exitY: 215
});

export const NEW_YEAR_ARENA_LOCATION: CustomLocationData = {
  id: 'newyear-arena',
  name: 'Новорічна Арена (NY_ARENA)',
  region: 'NEW_YEAR',
  version: 1,
  width: 2400,
  height: 1020,
  playerSpawn: { x: 1200, y: 860 },
  npcSpawn: { x: 520, y: 860 },
  platforms: [
    // Snowy arena floor & perimeter walls
    { id: 'ny-floor', x: 0, y: 930, w: 2400, h: 90, type: 'concrete', label: 'СНІГОВА ПЛОЩА' },
    { id: 'ny-wall-l', x: 0, y: 0, w: 26, h: 1020, type: 'wall' },
    { id: 'ny-wall-r', x: 2374, y: 0, w: 26, h: 1020, type: 'wall' },

    // West Ice Bastion tiers
    { id: 'ny-w-1', x: 110, y: 750, w: 340, h: 24, type: 'concrete' },
    { id: 'ny-w-2', x: 75, y: 550, w: 290, h: 22, type: 'metal' },
    { id: 'ny-w-3', x: 340, y: 355, w: 270, h: 22, type: 'concrete' },
    { id: 'ny-w-cover', x: 250, y: 690, w: 26, h: 60, type: 'wall' },

    // East Ice Bastion tiers
    { id: 'ny-e-1', x: 1950, y: 750, w: 340, h: 24, type: 'concrete' },
    { id: 'ny-e-2', x: 2035, y: 550, w: 290, h: 22, type: 'metal' },
    { id: 'ny-e-3', x: 1790, y: 355, w: 270, h: 22, type: 'concrete' },
    { id: 'ny-e-cover', x: 2124, y: 690, w: 26, h: 60, type: 'wall' },

    // Central Holiday Plaza & Festive Spire
    { id: 'ny-c-plaza', x: 840, y: 760, w: 720, h: 26, type: 'concrete', label: 'ЦЕНТРАЛЬНА ЯЛИНКА' },
    { id: 'ny-c-mid', x: 960, y: 555, w: 480, h: 24, type: 'metal' },
    { id: 'ny-c-top', x: 1055, y: 330, w: 290, h: 22, type: 'pipe' },
    { id: 'ny-c-pillar-l', x: 920, y: 695, w: 26, h: 65, type: 'wall' },
    { id: 'ny-c-pillar-r', x: 1454, y: 695, w: 26, h: 65, type: 'wall' },

    // Connecting Sky Bridges
    { id: 'ny-b-wl', x: 500, y: 650, w: 270, h: 20, type: 'pipe' },
    { id: 'ny-b-el', x: 1630, y: 650, w: 270, h: 20, type: 'pipe' },
    { id: 'ny-b-wu', x: 645, y: 430, w: 275, h: 20, type: 'metal' },
    { id: 'ny-b-eu', x: 1480, y: 430, w: 275, h: 20, type: 'metal' },
    { id: 'ny-b-high-w', x: 760, y: 215, w: 220, h: 18, type: 'pipe' },
    { id: 'ny-b-high-e', x: 1420, y: 215, w: 220, h: 18, type: 'pipe' },
  ],
  poles: [
    { id: 'ny-p-1', x: 205, yMin: 530, yMax: 930 },
    { id: 'ny-p-2', x: 430, yMin: 340, yMax: 760 },
    { id: 'ny-p-3', x: 655, yMin: 415, yMax: 930 },
    { id: 'ny-p-4', x: 895, yMin: 200, yMax: 770 },
    { id: 'ny-p-5', x: 1200, yMin: 315, yMax: 930 },
    { id: 'ny-p-6', x: 1505, yMin: 200, yMax: 770 },
    { id: 'ny-p-7', x: 1745, yMin: 415, yMax: 930 },
    { id: 'ny-p-8', x: 1970, yMin: 340, yMax: 760 },
    { id: 'ny-p-9', x: 2195, yMin: 530, yMax: 930 },
  ],
  transitPipes: [
    { id: 'ny-pipe-flank', startX: 160, startY: 912, endX: 2240, endY: 912 },
    { id: 'ny-pipe-west-sky', startX: 135, startY: 532, endX: 840, endY: 742 },
    { id: 'ny-pipe-east-sky', startX: 2265, startY: 532, endX: 1560, endY: 742 },
  ],
  items: [
    { id: 'ny-sb-1', type: 'snowball', x: 290, y: 918 },
    { id: 'ny-sb-2', type: 'snowball', x: 620, y: 918 },
    { id: 'ny-sb-3', type: 'snowball', x: 960, y: 918 },
    { id: 'ny-sb-4', type: 'snowball', x: 1200, y: 918 },
    { id: 'ny-sb-5', type: 'snowball', x: 1440, y: 918 },
    { id: 'ny-sb-6', type: 'snowball', x: 1780, y: 918 },
    { id: 'ny-sb-7', type: 'snowball', x: 2110, y: 918 },
    { id: 'ny-sb-8', type: 'snowball', x: 310, y: 738 },
    { id: 'ny-sb-9', type: 'snowball', x: 2090, y: 738 },
    { id: 'ny-sb-10', type: 'snowball', x: 630, y: 638 },
    { id: 'ny-sb-11', type: 'snowball', x: 1770, y: 638 },
    { id: 'ny-sb-12', type: 'snowball', x: 1020, y: 748 },
    { id: 'ny-sb-13', type: 'snowball', x: 1380, y: 748 },
    { id: 'ny-sb-14', type: 'snowball', x: 185, y: 538 },
    { id: 'ny-sb-15', type: 'snowball', x: 2215, y: 538 },
    { id: 'ny-sb-16', type: 'snowball', x: 1120, y: 543 },
    { id: 'ny-sb-17', type: 'snowball', x: 1280, y: 543 },
    { id: 'ny-sb-18', type: 'snowball', x: 780, y: 418 },
    { id: 'ny-sb-19', type: 'snowball', x: 1620, y: 418 },
    { id: 'ny-sb-20', type: 'snowball', x: 475, y: 343 },
    { id: 'ny-sb-21', type: 'snowball', x: 1925, y: 343 },
    { id: 'ny-sb-22', type: 'snowball', x: 1200, y: 318 },
  ],
};

// ============================================================================
// KARMA-5 REGION GATE (СУ ➔ СНІЖНА ДОЛИНА SD)
// ============================================================================

export const GATE_SU_SD_LOCATION: CustomLocationData = {
  id: 'gate-su-sd',
  name: 'Брама Карми V (SU ⇄ SD)',
  region: 'GATE',
  version: 1,
  width: 960,
  height: 540,
  isGateRoom: true,
  snowSurfaceStyle: true,
  gateConfig: {
    gateX: 480,
    gateWidth: 34,
    requiredKarmaEast: 5,
    requiredKarmaWest: 1,
    westRegion: 'SU',
    eastRegion: 'SD'
  },
  playerSpawn: { x: 110, y: 420 },
  npcSpawn: { x: 800, y: 420 },
  platforms: [
    { id: 'gate-floor', x: 0, y: 480, w: 960, h: 60, type: 'metal', label: 'ШЛЮЗ БРАМИ' },
    { id: 'gate-ceil', x: 0, y: 0, w: 960, h: 48, type: 'concrete' },
    { id: 'gate-wall-l', x: 0, y: 48, w: 28, h: 432, type: 'wall' },
    { id: 'gate-wall-r', x: 932, y: 48, w: 28, h: 432, type: 'wall' },
    { id: 'gate-arch-w', x: 28, y: 48, w: 365, h: 150, type: 'concrete' },
    { id: 'gate-arch-e', x: 567, y: 48, w: 365, h: 150, type: 'concrete' },
    { id: 'gate-header', x: 416, y: 48, w: 128, h: 145, type: 'concrete', label: 'ШЛЮЗ КАРМА V' },
    { id: 'gate-ledge-w', x: 120, y: 345, w: 190, h: 18, type: 'metal' },
    { id: 'gate-ledge-e', x: 650, y: 345, w: 190, h: 18, type: 'metal' }
  ],
  poles: [
    { id: 'gate-pole-w', x: 215, yMin: 198, yMax: 480 },
    { id: 'gate-pole-e', x: 745, yMin: 198, yMax: 480 }
  ],
  transitPipes: [
    {
      id: 'gate-pipe-west-su',
      startX: 60,
      startY: 456,
      endX: 28,
      endY: 456,
      label: '➔ ОКРАЇНИ (SU_E01)',
      targetLocationId: 'outskirts-east-gate',
      targetSpawnX: 1405,
      targetSpawnY: 645
    },
    {
      id: 'gate-pipe-east-sd',
      startX: 900,
      startY: 456,
      endX: 932,
      endY: 456,
      label: '➔ СНІЖНА ДОЛИНА (SD_A01)',
      targetLocationId: 'sd-entry',
      targetSpawnX: 100,
      targetSpawnY: 700
    }
  ],
  heatSources: [
    { id: 'gate-lantern-east', x: 745, y: 392, mount: 'hanging', radius: 165, heatRate: 4.4 }
  ],
  items: [
    { id: 'gate-spear-w', type: 'spear', x: 200, y: 460 },
    { id: 'gate-rock-e', type: 'rock', x: 760, y: 460 }
  ]
};

// ============================================================================
// REGION 2: SNOW VALLEY (SD — СНІЖНА ДОЛИНА)
// Plains, rolling hills, high alpine climbs, 3 enormous rooms, lanterns,
// 3 shelters & 2 lizard dens. Continuous snowfall + ambient cold mechanics.
// ============================================================================

export const SD_ENTRY_LOCATION: CustomLocationData = {
  id: 'sd-entry',
  name: 'Сніжна долина: Вхідна рівнина (SD_A01)',
  region: 'SD',
  version: 1,
  width: 1950,
  height: 840,
  snowSurfaceStyle: true,
  playerSpawn: { x: 115, y: 700 },
  npcSpawn: { x: 1150, y: 690 },
  platforms: [
    { id: 'sd-e-floor', x: 0, y: 760, w: 1950, h: 80, type: 'concrete', label: 'ЗАСНІЖЕНА РІВНИНА' },
    // Gentle rolling hills
    { id: 'sd-e-hill1', x: 380, y: 710, w: 380, h: 50, type: 'concrete' },
    { id: 'sd-e-hill2', x: 470, y: 665, w: 200, h: 45, type: 'concrete' },
    { id: 'sd-e-hill3', x: 980, y: 705, w: 460, h: 55, type: 'concrete' },
    { id: 'sd-e-hill4', x: 1090, y: 655, w: 240, h: 50, type: 'concrete' },
    // Ruined stone arch & upper trail
    { id: 'sd-e-arch-p', x: 790, y: 500, w: 54, h: 260, type: 'concrete' },
    { id: 'sd-e-bridge', x: 640, y: 480, w: 360, h: 22, type: 'metal' },
    { id: 'sd-e-east-ridge', x: 1550, y: 530, w: 400, h: 24, type: 'concrete' },
    { id: 'sd-e-sh-shelf', x: 120, y: 470, w: 220, h: 20, type: 'metal', label: 'УКРИТТЯ SD-S01' }
  ],
  poles: [
    { id: 'sd-e-pole-1', x: 260, yMin: 440, yMax: 760 },
    { id: 'sd-e-pole-2', x: 690, yMin: 460, yMax: 760 },
    { id: 'sd-e-pole-3', x: 1210, yMin: 390, yMax: 655 },
    { id: 'sd-e-pole-4', x: 1620, yMin: 480, yMax: 760 }
  ],
  transitPipes: [
    {
      id: 'sd-e-to-gate',
      startX: 52,
      startY: 736,
      endX: 16,
      endY: 736,
      label: '➔ БРАМА КАРМИ V (GATE)',
      targetLocationId: 'gate-su-sd',
      targetSpawnX: 860,
      targetSpawnY: 430
    },
    {
      id: 'sd-e-to-plains',
      startX: 1905,
      startY: 736,
      endX: 1938,
      endY: 736,
      label: '➔ БЕЗКРАЇ РІВНИНИ (SD_H01)',
      targetLocationId: 'sd-plains-west',
      targetSpawnX: 95,
      targetSpawnY: 775
    },
    {
      id: 'sd-e-to-basin',
      startX: 1905,
      startY: 506,
      endX: 1938,
      endY: 506,
      label: '➔ МОРОЗНА УЛОГОВИНА (SD_B01)',
      targetLocationId: 'sd-frost-basin',
      targetSpawnX: 95,
      targetSpawnY: 710
    },
    {
      id: 'sd-e-to-shelter',
      startX: 175,
      startY: 446,
      endX: 175,
      endY: 406,
      label: '▼ УКРИТТЯ SD-S01',
      isShelterPipe: true,
      targetLocationId: 'sd-shelter-west',
      targetSpawnX: 145,
      targetSpawnY: 300
    }
  ],
  heatSources: [
    { id: 'sd-e-lan-1', x: 570, y: 615, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-e-lan-2', x: 1210, y: 605, mount: 'post', radius: 165, heatRate: 4.5 }
  ],
  items: [
    { id: 'sd-e-spear-1', type: 'spear', x: 490, y: 645 },
    { id: 'sd-e-rock-1', type: 'rock', x: 310, y: 740 },
    { id: 'sd-e-snow-1', type: 'snowball', x: 750, y: 740 },
    { id: 'sd-e-snow-2', type: 'snowball', x: 1480, y: 740 },
    { id: 'sd-e-berry-1', type: 'berry', x: 820, y: 460 },
    { id: 'sd-e-berry-2', type: 'berry', x: 1180, y: 635 },
    { id: 'sd-e-batfly-1', type: 'batfly', x: 960, y: 420 }
  ]
};

// ENORMOUS #1: 3300x920 Sweeping Snow Plains & Rolling Hills
export const SD_PLAINS_WEST_LOCATION: CustomLocationData = {
  id: 'sd-plains-west',
  name: 'Сніжна долина: Безкраї рівнини (SD_H01)',
  region: 'SD',
  version: 1,
  width: 3300,
  height: 920,
  snowSurfaceStyle: true,
  playerSpawn: { x: 105, y: 775 },
  npcSpawn: { x: 1650, y: 770 },
  platforms: [
    { id: 'sd-pw-floor', x: 0, y: 830, w: 3300, h: 90, type: 'concrete', label: 'ВЕЛИКА СНІГОВА ДОЛИНА' },
    // Rolling snowy hills across the wide plain
    { id: 'sd-pw-h1a', x: 350, y: 780, w: 460, h: 50, type: 'concrete' },
    { id: 'sd-pw-h1b', x: 460, y: 730, w: 240, h: 50, type: 'concrete' },
    { id: 'sd-pw-h2a', x: 1100, y: 775, w: 540, h: 55, type: 'concrete' },
    { id: 'sd-pw-h2b', x: 1240, y: 720, w: 260, h: 55, type: 'concrete' },
    { id: 'sd-pw-h3a', x: 1960, y: 780, w: 500, h: 50, type: 'concrete' },
    { id: 'sd-pw-h3b', x: 2090, y: 725, w: 240, h: 55, type: 'concrete' },
    { id: 'sd-pw-h4a', x: 2720, y: 770, w: 420, h: 60, type: 'concrete' },
    // Elevated viaduct spans & lookout climb
    { id: 'sd-pw-via1', x: 760, y: 510, w: 390, h: 22, type: 'metal' },
    { id: 'sd-pw-via2', x: 1480, y: 465, w: 420, h: 24, type: 'concrete' },
    { id: 'sd-pw-via3', x: 2280, y: 500, w: 380, h: 22, type: 'metal' },
    { id: 'sd-pw-tower', x: 1620, y: 270, w: 260, h: 22, type: 'pipe', label: 'ПІДЙОМ ДО ВЕРШИН' },
    { id: 'sd-pw-den-ledge', x: 2420, y: 315, w: 260, h: 20, type: 'concrete' }
  ],
  poles: [
    { id: 'sd-pw-p1', x: 580, yMin: 490, yMax: 730 },
    { id: 'sd-pw-p2', x: 960, yMin: 450, yMax: 830 },
    { id: 'sd-pw-p3', x: 1680, yMin: 255, yMax: 720 },
    { id: 'sd-pw-p4', x: 2150, yMin: 470, yMax: 725 },
    { id: 'sd-pw-p5', x: 2540, yMin: 295, yMax: 830 },
    { id: 'sd-pw-p6', x: 2920, yMin: 460, yMax: 770 }
  ],
  transitPipes: [
    {
      id: 'sd-pw-sc1',
      startX: 310,
      startY: 806,
      endX: 2680,
      endY: 806,
      label: 'Підсніжний тунель'
    },
    {
      id: 'sd-pw-to-entry',
      startX: 52,
      startY: 806,
      endX: 16,
      endY: 806,
      label: '➔ ВХІДНА РІВНИНА (SD_A01)',
      targetLocationId: 'sd-entry',
      targetSpawnX: 1850,
      targetSpawnY: 700
    },
    {
      id: 'sd-pw-to-basin',
      startX: 1660,
      startY: 441,
      endX: 1660,
      endY: 405,
      label: '➔ МОРОЗНА УЛОГОВИНА (SD_B01)',
      targetLocationId: 'sd-frost-basin',
      targetSpawnX: 950,
      targetSpawnY: 710
    },
    {
      id: 'sd-pw-to-peaks',
      startX: 1750,
      startY: 246,
      endX: 1750,
      endY: 208,
      label: '➔ ВИСОКІ ВЕРШИНИ (SD_C01)',
      targetLocationId: 'sd-high-peaks',
      targetSpawnX: 115,
      targetSpawnY: 1390
    },
    {
      id: 'sd-pw-to-hills',
      startX: 3248,
      startY: 806,
      endX: 3284,
      endY: 806,
      label: '➔ ЗАСНІЖЕНІ ПАГОРБИ (SD_D01)',
      targetLocationId: 'sd-hills-center',
      targetSpawnX: 105,
      targetSpawnY: 800
    },
    {
      id: 'sd-pw-to-den1',
      startX: 2610,
      startY: 291,
      endX: 2650,
      endY: 291,
      label: '▼ ЛІГВО SD-DEN1',
      isDenPipe: true,
      targetLocationId: 'sd-den-1',
      targetSpawnX: 120,
      targetSpawnY: 315
    }
  ],
  heatSources: [
    { id: 'sd-pw-lan-1', x: 580, y: 680, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-pw-lan-2', x: 1370, y: 670, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-pw-lan-3', x: 1700, y: 415, mount: 'post', radius: 160, heatRate: 4.4 },
    { id: 'sd-pw-lan-4', x: 2210, y: 675, mount: 'post', radius: 165, heatRate: 4.5 }
  ],
  items: [
    { id: 'sd-pw-spear-1', type: 'spear', x: 540, y: 710 },
    { id: 'sd-pw-spear-2', type: 'spear', x: 1720, y: 445 },
    { id: 'sd-pw-espear-1', type: 'explosive_spear', x: 2340, y: 480 },
    { id: 'sd-pw-rock-1', type: 'rock', x: 920, y: 810 },
    { id: 'sd-pw-rock-2', type: 'rock', x: 2790, y: 750 },
    { id: 'sd-pw-snow-1', type: 'snowball', x: 390, y: 810 },
    { id: 'sd-pw-snow-2', type: 'snowball', x: 1510, y: 810 },
    { id: 'sd-pw-snow-3', type: 'snowball', x: 2510, y: 810 },
    { id: 'sd-pw-berry-1', type: 'berry', x: 860, y: 490 },
    { id: 'sd-pw-berry-2', type: 'berry', x: 1340, y: 700 },
    { id: 'sd-pw-berry-3', type: 'berry', x: 2180, y: 705 },
    { id: 'sd-pw-batfly-1', type: 'batfly', x: 1120, y: 620 },
    { id: 'sd-pw-batfly-2', type: 'batfly', x: 2680, y: 600 },
    { id: 'sd-pw-pearl-1', type: 'pearl', x: 1670, y: 250, pearlVariant: 2 }
  ]
};

export const SD_FROST_BASIN_LOCATION: CustomLocationData = {
  id: 'sd-frost-basin',
  name: 'Сніжна долина: Морозна улоговина (SD_B01)',
  region: 'SD',
  version: 1,
  width: 1850,
  height: 860,
  snowSurfaceStyle: true,
  playerSpawn: { x: 105, y: 710 },
  npcSpawn: { x: 920, y: 710 },
  platforms: [
    { id: 'sd-fb-floor', x: 0, y: 770, w: 1850, h: 90, type: 'concrete', label: 'МОРОЗНА УЛОГОВИНА' },
    { id: 'sd-fb-step-w', x: 0, y: 630, w: 280, h: 24, type: 'concrete' },
    { id: 'sd-fb-hill-c', x: 640, y: 715, w: 540, h: 55, type: 'concrete' },
    { id: 'sd-fb-hill-c2', x: 760, y: 660, w: 300, h: 55, type: 'concrete' },
    { id: 'sd-fb-bridge-m', x: 380, y: 440, w: 460, h: 22, type: 'metal' },
    { id: 'sd-fb-bridge-e', x: 1040, y: 410, w: 520, h: 22, type: 'metal' },
    { id: 'sd-fb-high-n', x: 720, y: 230, w: 420, h: 20, type: 'pipe' }
  ],
  poles: [
    { id: 'sd-fb-p1', x: 260, yMin: 420, yMax: 770 },
    { id: 'sd-fb-p2', x: 910, yMin: 215, yMax: 660 },
    { id: 'sd-fb-p3', x: 1460, yMin: 390, yMax: 770 }
  ],
  transitPipes: [
    {
      id: 'sd-fb-to-entry',
      startX: 52,
      startY: 746,
      endX: 16,
      endY: 746,
      label: '➔ ВХІДНА РІВНИНА (SD_A01)',
      targetLocationId: 'sd-entry',
      targetSpawnX: 1840,
      targetSpawnY: 480
    },
    {
      id: 'sd-fb-to-plains',
      startX: 950,
      startY: 746,
      endX: 950,
      endY: 786,
      label: '▼ БЕЗКРАЇ РІВНИНИ (SD_H01)',
      targetLocationId: 'sd-plains-west',
      targetSpawnX: 1660,
      targetSpawnY: 410
    },
    {
      id: 'sd-fb-to-peaks',
      startX: 1802,
      startY: 746,
      endX: 1834,
      endY: 746,
      label: '➔ ВИСОКІ ВЕРШИНИ (SD_C01)',
      targetLocationId: 'sd-high-peaks',
      targetSpawnX: 115,
      targetSpawnY: 850
    }
  ],
  heatSources: [
    { id: 'sd-fb-lan-1', x: 910, y: 610, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-fb-lan-2', x: 1300, y: 360, mount: 'post', radius: 155, heatRate: 4.4 }
  ],
  items: [
    { id: 'sd-fb-spear-1', type: 'spear', x: 520, y: 420 },
    { id: 'sd-fb-cherry-1', type: 'cherrybomb', x: 1200, y: 390 },
    { id: 'sd-fb-snow-1', type: 'snowball', x: 420, y: 750 },
    { id: 'sd-fb-snow-2', type: 'snowball', x: 1500, y: 750 },
    { id: 'sd-fb-berry-1', type: 'berry', x: 840, y: 210 },
    { id: 'sd-fb-berry-2', type: 'berry', x: 1000, y: 640 },
    { id: 'sd-fb-batfly-1', type: 'batfly', x: 640, y: 540 }
  ]
};

// ENORMOUS #2: 2150x1540 High Alpine Climb & Switchback Ridges
export const SD_HIGH_PEAKS_LOCATION: CustomLocationData = {
  id: 'sd-high-peaks',
  name: 'Сніжна долина: Високі вершини (SD_C01)',
  region: 'SD',
  version: 1,
  width: 2150,
  height: 1540,
  snowSurfaceStyle: true,
  playerSpawn: { x: 120, y: 1390 },
  npcSpawn: { x: 1240, y: 1380 },
  platforms: [
    { id: 'sd-hp-floor', x: 0, y: 1450, w: 2150, h: 90, type: 'concrete', label: 'ПІДНІЖЖЯ ВЕРШИН' },
    // Lower hills & foothill shelf
    { id: 'sd-hp-foot-hill', x: 620, y: 1395, w: 540, h: 55, type: 'concrete' },
    { id: 'sd-hp-t1-w', x: 0, y: 1210, w: 580, h: 24, type: 'concrete' },
    { id: 'sd-hp-t1-e', x: 1320, y: 1210, w: 830, h: 24, type: 'concrete' },
    { id: 'sd-hp-t2-c', x: 460, y: 1010, w: 1120, h: 26, type: 'metal', label: 'КАРНИЗ ХРЕБТА' },
    { id: 'sd-hp-t3-w', x: 0, y: 890, w: 460, h: 24, type: 'concrete' },
    { id: 'sd-hp-t3-e', x: 1520, y: 810, w: 630, h: 24, type: 'concrete' },
    { id: 'sd-hp-t4-c', x: 420, y: 620, w: 960, h: 24, type: 'concrete' },
    { id: 'sd-hp-t5-e', x: 1260, y: 420, w: 890, h: 24, type: 'metal', label: 'ВЕРХНЯ КРОМКА' },
    { id: 'sd-hp-summit', x: 420, y: 240, w: 820, h: 26, type: 'concrete', label: 'ГІРСЬКА ВЕРШИНА' },
    // Structural pillars for mountain feel
    { id: 'sd-hp-pil1', x: 960, y: 644, w: 64, h: 366, type: 'concrete' }
  ],
  poles: [
    { id: 'sd-hp-p1', x: 380, yMin: 890, yMax: 1450 },
    { id: 'sd-hp-p2', x: 740, yMin: 600, yMax: 1395 },
    { id: 'sd-hp-p3', x: 1440, yMin: 400, yMax: 1210 },
    { id: 'sd-hp-p4', x: 1850, yMin: 400, yMax: 1450 },
    { id: 'sd-hp-p5', x: 640, yMin: 220, yMax: 620 },
    { id: 'sd-hp-p6', x: 1140, yMin: 220, yMax: 620 }
  ],
  transitPipes: [
    {
      id: 'sd-hp-sc1',
      startX: 1620,
      startY: 1426,
      endX: 1620,
      endY: 786,
      label: 'Скельний ліфт-тунель'
    },
    {
      id: 'sd-hp-to-plains',
      startX: 52,
      startY: 1426,
      endX: 16,
      endY: 1426,
      label: '➔ БЕЗКРАЇ РІВНИНИ (SD_H01)',
      targetLocationId: 'sd-plains-west',
      targetSpawnX: 1750,
      targetSpawnY: 225
    },
    {
      id: 'sd-hp-to-basin',
      startX: 52,
      startY: 866,
      endX: 16,
      endY: 866,
      label: '➔ МОРОЗНА УЛОГОВИНА (SD_B01)',
      targetLocationId: 'sd-frost-basin',
      targetSpawnX: 1755,
      targetSpawnY: 710
    },
    {
      id: 'sd-hp-to-hills',
      startX: 1080,
      startY: 1426,
      endX: 1080,
      endY: 1466,
      label: '▼ ЗАСНІЖЕНІ ПАГОРБИ (SD_D01)',
      targetLocationId: 'sd-hills-center',
      targetSpawnX: 1120,
      targetSpawnY: 280
    },
    {
      id: 'sd-hp-to-shelter',
      startX: 830,
      startY: 216,
      endX: 830,
      endY: 175,
      label: '▼ ГІРСЬКЕ УКРИТТЯ SD-S02',
      isShelterPipe: true,
      targetLocationId: 'sd-shelter-high',
      targetSpawnX: 145,
      targetSpawnY: 300
    },
    {
      id: 'sd-hp-to-overlook',
      startX: 2102,
      startY: 396,
      endX: 2134,
      endY: 396,
      label: '➔ СХІДНИЙ ХРЕБЕТ (SD_E01)',
      targetLocationId: 'sd-east-overlook',
      targetSpawnX: 105,
      targetSpawnY: 310
    },
    {
      id: 'sd-hp-to-glacier',
      startX: 2102,
      startY: 1426,
      endX: 2134,
      endY: 1426,
      label: '➔ ВЕЛИКИЙ ЛЬОДОВИК (SD_H02)',
      targetLocationId: 'sd-great-glacier',
      targetSpawnX: 110,
      targetSpawnY: 500
    }
  ],
  heatSources: [
    { id: 'sd-hp-lan-1', x: 890, y: 1345, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-hp-lan-2', x: 1100, y: 960, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-hp-lan-3', x: 760, y: 570, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-hp-lan-4', x: 960, y: 190, mount: 'post', radius: 170, heatRate: 4.6 }
  ],
  items: [
    { id: 'sd-hp-spear-1', type: 'spear', x: 480, y: 990 },
    { id: 'sd-hp-spear-2', type: 'spear', x: 1580, y: 400 },
    { id: 'sd-hp-espear-1', type: 'explosive_spear', x: 650, y: 220 },
    { id: 'sd-hp-rock-1', type: 'rock', x: 700, y: 1375 },
    { id: 'sd-hp-snow-1', type: 'snowball', x: 300, y: 1190 },
    { id: 'sd-hp-snow-2', type: 'snowball', x: 1740, y: 790 },
    { id: 'sd-hp-berry-1', type: 'berry', x: 520, y: 600 },
    { id: 'sd-hp-berry-2', type: 'berry', x: 1420, y: 1190 },
    { id: 'sd-hp-berry-3', type: 'berry', x: 1100, y: 220 },
    { id: 'sd-hp-batfly-1', type: 'batfly', x: 1080, y: 780 },
    { id: 'sd-hp-pearl-1', type: 'pearl', x: 470, y: 220, pearlVariant: 4 }
  ]
};

export const SD_HILLS_CENTER_LOCATION: CustomLocationData = {
  id: 'sd-hills-center',
  name: 'Сніжна долина: Засніжені пагорби (SD_D01)',
  region: 'SD',
  version: 1,
  width: 2300,
  height: 960,
  snowSurfaceStyle: true,
  playerSpawn: { x: 110, y: 800 },
  npcSpawn: { x: 1350, y: 780 },
  platforms: [
    { id: 'sd-hc-floor', x: 0, y: 860, w: 2300, h: 100, type: 'concrete', label: 'ЗАСНІЖЕНІ ПАГОРБИ' },
    // Tall stepped rolling hills
    { id: 'sd-hc-m1a', x: 260, y: 805, w: 560, h: 55, type: 'concrete' },
    { id: 'sd-hc-m1b', x: 360, y: 750, w: 360, h: 55, type: 'concrete' },
    { id: 'sd-hc-m1c', x: 450, y: 700, w: 180, h: 50, type: 'concrete' },
    { id: 'sd-hc-m2a', x: 1080, y: 800, w: 660, h: 60, type: 'concrete' },
    { id: 'sd-hc-m2b', x: 1200, y: 740, w: 420, h: 60, type: 'concrete' },
    { id: 'sd-hc-m2c', x: 1300, y: 685, w: 220, h: 55, type: 'concrete' },
    // Upper trail connecting climbs
    { id: 'sd-hc-high1', x: 760, y: 480, w: 480, h: 22, type: 'metal' },
    { id: 'sd-hc-high2', x: 1000, y: 310, w: 320, h: 22, type: 'pipe' },
    { id: 'sd-hc-east-ledge', x: 1680, y: 510, w: 420, h: 22, type: 'metal' }
  ],
  poles: [
    { id: 'sd-hc-p1', x: 540, yMin: 460, yMax: 700 },
    { id: 'sd-hc-p2', x: 1120, yMin: 295, yMax: 800 },
    { id: 'sd-hc-p3', x: 1790, yMin: 485, yMax: 860 }
  ],
  transitPipes: [
    {
      id: 'sd-hc-to-plains',
      startX: 52,
      startY: 836,
      endX: 16,
      endY: 836,
      label: '➔ БЕЗКРАЇ РІВНИНИ (SD_H01)',
      targetLocationId: 'sd-plains-west',
      targetSpawnX: 3190,
      targetSpawnY: 775
    },
    {
      id: 'sd-hc-to-peaks',
      startX: 1120,
      startY: 286,
      endX: 1120,
      endY: 248,
      label: '▲ ВИСОКІ ВЕРШИНИ (SD_C01)',
      targetLocationId: 'sd-high-peaks',
      targetSpawnX: 1080,
      targetSpawnY: 1390
    },
    {
      id: 'sd-hc-to-glacier',
      startX: 2248,
      startY: 836,
      endX: 2284,
      endY: 836,
      label: '➔ ВЕЛИКИЙ ЛЬОДОВИК (SD_H02)',
      targetLocationId: 'sd-great-glacier',
      targetSpawnX: 110,
      targetSpawnY: 1120
    }
  ],
  heatSources: [
    { id: 'sd-hc-lan-1', x: 540, y: 650, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-hc-lan-2', x: 1410, y: 635, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-hc-lan-3', x: 1890, y: 460, mount: 'post', radius: 160, heatRate: 4.4 }
  ],
  items: [
    { id: 'sd-hc-spear-1', type: 'spear', x: 950, y: 460 },
    { id: 'sd-hc-rock-1', type: 'rock', x: 640, y: 730 },
    { id: 'sd-hc-cherry-1', type: 'cherrybomb', x: 1830, y: 490 },
    { id: 'sd-hc-snow-1', type: 'snowball', x: 290, y: 840 },
    { id: 'sd-hc-snow-2', type: 'snowball', x: 1960, y: 840 },
    { id: 'sd-hc-berry-1', type: 'berry', x: 510, y: 680 },
    { id: 'sd-hc-berry-2', type: 'berry', x: 1360, y: 665 },
    { id: 'sd-hc-batfly-1', type: 'batfly', x: 1550, y: 620 }
  ]
};

// ENORMOUS #3: 3600x1280 Great Glacier — vast plains, high glacial ridges, shelter & den
export const SD_GREAT_GLACIER_LOCATION: CustomLocationData = {
  id: 'sd-great-glacier',
  name: 'Сніжна долина: Великий льодовик (SD_H02)',
  region: 'SD',
  version: 1,
  width: 3600,
  height: 1280,
  snowSurfaceStyle: true,
  playerSpawn: { x: 110, y: 1120 },
  npcSpawn: { x: 2100, y: 1100 },
  platforms: [
    { id: 'sd-gg-floor', x: 0, y: 1180, w: 3600, h: 100, type: 'concrete', label: 'ВЕЛИКИЙ ЛЬОДОВИК' },
    // Plains & glacial hills
    { id: 'sd-gg-h1', x: 460, y: 1125, w: 580, h: 55, type: 'concrete' },
    { id: 'sd-gg-h1b', x: 600, y: 1070, w: 300, h: 55, type: 'concrete' },
    { id: 'sd-gg-h2', x: 1520, y: 1120, w: 680, h: 60, type: 'concrete' },
    { id: 'sd-gg-h2b', x: 1680, y: 1060, w: 360, h: 60, type: 'concrete' },
    { id: 'sd-gg-h3', x: 2660, y: 1125, w: 540, h: 55, type: 'concrete' },
    // Upper frozen bridges & high climbs
    { id: 'sd-gg-u-w', x: 0, y: 540, w: 520, h: 24, type: 'concrete' },
    { id: 'sd-gg-u-c1', x: 680, y: 740, w: 560, h: 24, type: 'metal' },
    { id: 'sd-gg-u-c2', x: 1420, y: 580, w: 680, h: 24, type: 'concrete' },
    { id: 'sd-gg-u-peak', x: 1580, y: 310, w: 400, h: 22, type: 'pipe' },
    { id: 'sd-gg-u-e1', x: 2360, y: 710, w: 520, h: 24, type: 'metal' },
    { id: 'sd-gg-u-e2', x: 3040, y: 540, w: 560, h: 26, type: 'concrete', label: 'УКРИТТЯ SD-S03' },
    { id: 'sd-gg-den-plat', x: 2560, y: 370, w: 280, h: 22, type: 'concrete' }
  ],
  poles: [
    { id: 'sd-gg-p1', x: 360, yMin: 520, yMax: 1180 },
    { id: 'sd-gg-p2', x: 760, yMin: 720, yMax: 1070 },
    { id: 'sd-gg-p3', x: 1760, yMin: 290, yMax: 1060 },
    { id: 'sd-gg-p4', x: 2620, yMin: 350, yMax: 1125 },
    { id: 'sd-gg-p5', x: 3160, yMin: 520, yMax: 1180 }
  ],
  transitPipes: [
    {
      id: 'sd-gg-sc1',
      startX: 1180,
      startY: 1156,
      endX: 2920,
      endY: 1156,
      label: 'Льодовий шлюз'
    },
    {
      id: 'sd-gg-to-hills',
      startX: 52,
      startY: 1156,
      endX: 16,
      endY: 1156,
      label: '➔ ЗАСНІЖЕНІ ПАГОРБИ (SD_D01)',
      targetLocationId: 'sd-hills-center',
      targetSpawnX: 2195,
      targetSpawnY: 800
    },
    {
      id: 'sd-gg-to-peaks',
      startX: 52,
      startY: 516,
      endX: 16,
      endY: 516,
      label: '➔ ВИСОКІ ВЕРШИНИ (SD_C01)',
      targetLocationId: 'sd-high-peaks',
      targetSpawnX: 2040,
      targetSpawnY: 1390
    },
    {
      id: 'sd-gg-to-overlook',
      startX: 3548,
      startY: 516,
      endX: 3584,
      endY: 516,
      label: '➔ СХІДНИЙ ХРЕБЕТ (SD_E01)',
      targetLocationId: 'sd-east-overlook',
      targetSpawnX: 1840,
      targetSpawnY: 890
    },
    {
      id: 'sd-gg-to-shelter',
      startX: 3360,
      startY: 516,
      endX: 3360,
      endY: 476,
      label: '▼ УКРИТТЯ SD-S03',
      isShelterPipe: true,
      targetLocationId: 'sd-shelter-east',
      targetSpawnX: 145,
      targetSpawnY: 300
    },
    {
      id: 'sd-gg-to-den2',
      startX: 2770,
      startY: 346,
      endX: 2810,
      endY: 346,
      label: '▼ ЛІГВО SD-DEN2',
      isDenPipe: true,
      targetLocationId: 'sd-den-2',
      targetSpawnX: 120,
      targetSpawnY: 315
    }
  ],
  heatSources: [
    { id: 'sd-gg-lan-1', x: 750, y: 1020, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-gg-lan-2', x: 1860, y: 1010, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-gg-lan-3', x: 1760, y: 530, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-gg-lan-4', x: 2930, y: 1075, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-gg-lan-5', x: 3250, y: 490, mount: 'post', radius: 160, heatRate: 4.5 }
  ],
  items: [
    { id: 'sd-gg-spear-1', type: 'spear', x: 840, y: 720 },
    { id: 'sd-gg-spear-2', type: 'spear', x: 2520, y: 690 },
    { id: 'sd-gg-espear-1', type: 'explosive_spear', x: 1740, y: 290 },
    { id: 'sd-gg-rock-1', type: 'rock', x: 1260, y: 1160 },
    { id: 'sd-gg-snow-1', type: 'snowball', x: 520, y: 1160 },
    { id: 'sd-gg-snow-2', type: 'snowball', x: 2150, y: 1160 },
    { id: 'sd-gg-berry-1', type: 'berry', x: 680, y: 1050 },
    { id: 'sd-gg-berry-2', type: 'berry', x: 1840, y: 1040 },
    { id: 'sd-gg-berry-3', type: 'berry', x: 1660, y: 560 },
    { id: 'sd-gg-batfly-1', type: 'batfly', x: 1380, y: 840 },
    { id: 'sd-gg-batfly-2', type: 'batfly', x: 2800, y: 840 },
    { id: 'sd-gg-pearl-1', type: 'pearl', x: 1920, y: 290, pearlVariant: 5 }
  ]
};

export const SD_EAST_OVERLOOK_LOCATION: CustomLocationData = {
  id: 'sd-east-overlook',
  name: 'Сніжна долина: Східний хребет (SD_E01)',
  region: 'SD',
  version: 1,
  width: 1950,
  height: 1040,
  snowSurfaceStyle: true,
  playerSpawn: { x: 120, y: 310 },
  npcSpawn: { x: 1250, y: 890 },
  platforms: [
    { id: 'sd-eo-floor', x: 0, y: 950, w: 1950, h: 90, type: 'concrete', label: 'ПІДНІЖЖЯ ХРЕБТА' },
    { id: 'sd-eo-high-w', x: 0, y: 370, w: 540, h: 24, type: 'metal' },
    { id: 'sd-eo-mid-c', x: 640, y: 600, w: 620, h: 24, type: 'concrete' },
    { id: 'sd-eo-hill-c', x: 760, y: 895, w: 460, h: 55, type: 'concrete' },
    { id: 'sd-eo-ridge-e', x: 1420, y: 460, w: 410, h: 22, type: 'metal' }
  ],
  poles: [
    { id: 'sd-eo-p1', x: 420, yMin: 350, yMax: 950 },
    { id: 'sd-eo-p2', x: 960, yMin: 580, yMax: 895 },
    { id: 'sd-eo-p3', x: 1560, yMin: 440, yMax: 950 }
  ],
  transitPipes: [
    {
      id: 'sd-eo-to-peaks',
      startX: 52,
      startY: 346,
      endX: 16,
      endY: 346,
      label: '➔ ВИСОКІ ВЕРШИНИ (SD_C01)',
      targetLocationId: 'sd-high-peaks',
      targetSpawnX: 2040,
      targetSpawnY: 360
    },
    {
      id: 'sd-eo-to-glacier',
      startX: 1902,
      startY: 926,
      endX: 1934,
      endY: 926,
      label: '➔ ВЕЛИКИЙ ЛЬОДОВИК (SD_H02)',
      targetLocationId: 'sd-great-glacier',
      targetSpawnX: 3480,
      targetSpawnY: 480
    }
  ],
  heatSources: [
    { id: 'sd-eo-lan-1', x: 310, y: 320, mount: 'post', radius: 165, heatRate: 4.5 },
    { id: 'sd-eo-lan-2', x: 990, y: 845, mount: 'post', radius: 165, heatRate: 4.5 }
  ],
  items: [
    { id: 'sd-eo-spear-1', type: 'spear', x: 860, y: 580 },
    { id: 'sd-eo-snow-1', type: 'snowball', x: 520, y: 930 },
    { id: 'sd-eo-berry-1', type: 'berry', x: 1610, y: 440 },
    { id: 'sd-eo-pearl-1', type: 'pearl', x: 1730, y: 440, pearlVariant: 1 }
  ]
};

function makeSdShelterLocation(cfg: {
  id: string;
  name: string;
  label: string;
  exitLabel: string;
  exitTargetId: string;
  exitX: number;
  exitY: number;
  berryPositions: Array<{ id: string; x: number; y: number }>;
}): CustomLocationData {
  const base = makeShelterLocation(cfg);
  return {
    ...base,
    region: 'SD',
    snowSurfaceStyle: true,
    heatSources: [
      { id: `${cfg.id}-lantern`, x: 290, y: 215, mount: 'hanging', radius: 220, heatRate: 4.5 }
    ]
  };
}

export const SD_SHELTER_WEST_LOCATION = makeSdShelterLocation({
  id: 'sd-shelter-west',
  name: 'Укриття SD-S01 (Західний край)',
  label: 'УКРИТТЯ SD-S01',
  exitLabel: '➔ ВИХІД НА РІВНИНУ (SD_A01)',
  exitTargetId: 'sd-entry',
  exitX: 175,
  exitY: 410,
  berryPositions: [
    { id: 'sd-sh1-f1', x: 330, y: 320 },
    { id: 'sd-sh1-f2', x: 245, y: 320 }
  ]
});

export const SD_SHELTER_HIGH_LOCATION = makeSdShelterLocation({
  id: 'sd-shelter-high',
  name: 'Укриття SD-S02 (Високі вершини)',
  label: 'УКРИТТЯ SD-S02',
  exitLabel: '➔ ВИХІД НА ВЕРШИНИ (SD_C01)',
  exitTargetId: 'sd-high-peaks',
  exitX: 830,
  exitY: 185,
  berryPositions: [{ id: 'sd-sh2-f1', x: 290, y: 320 }]
});

export const SD_SHELTER_EAST_LOCATION = makeSdShelterLocation({
  id: 'sd-shelter-east',
  name: 'Укриття SD-S03 (Великий льодовик)',
  label: 'УКРИТТЯ SD-S03',
  exitLabel: '➔ ВИХІД НА ЛЬОДОВИК (SD_H02)',
  exitTargetId: 'sd-great-glacier',
  exitX: 3360,
  exitY: 485,
  berryPositions: [{ id: 'sd-sh3-f1', x: 290, y: 320 }]
});

function makeSdLizardDenLocation(cfg: {
  id: string;
  name: string;
  exitLabel: string;
  exitTargetId: string;
  exitX: number;
  exitY: number;
}): CustomLocationData {
  const base = makeLizardDenLocation(cfg);
  return {
    ...base,
    region: 'SD',
    snowSurfaceStyle: true,
    heatSources: [
      { id: `${cfg.id}-lantern`, x: 430, y: 180, mount: 'hanging', radius: 190, heatRate: 4.4 }
    ]
  };
}

export const SD_DEN_1_LOCATION = makeSdLizardDenLocation({
  id: 'sd-den-1',
  name: 'Лігво SD-DEN1 (Крижана нора)',
  exitLabel: '➔ ВИХІД НА РІВНИНИ (SD_H01)',
  exitTargetId: 'sd-plains-west',
  exitX: 2550,
  exitY: 265
});

export const SD_DEN_2_LOCATION = makeSdLizardDenLocation({
  id: 'sd-den-2',
  name: 'Лігво SD-DEN2 (Льодова нора)',
  exitLabel: '➔ ВИХІД НА ЛЬОДОВИК (SD_H02)',
  exitTargetId: 'sd-great-glacier',
  exitX: 2700,
  exitY: 320
});

export const SD_LOCATIONS: CustomLocationData[] = [
  SD_ENTRY_LOCATION,
  SD_PLAINS_WEST_LOCATION,
  SD_FROST_BASIN_LOCATION,
  SD_HIGH_PEAKS_LOCATION,
  SD_HILLS_CENTER_LOCATION,
  SD_GREAT_GLACIER_LOCATION,
  SD_EAST_OVERLOOK_LOCATION,
  SD_SHELTER_WEST_LOCATION,
  SD_SHELTER_HIGH_LOCATION,
  SD_SHELTER_EAST_LOCATION,
  SD_DEN_1_LOCATION,
  SD_DEN_2_LOCATION
];

export const BUILTIN_LOCATIONS: CustomLocationData[] = [
  DEFAULT_OUTSKIRTS_LOCATION,
  DRAINAGE_SYSTEM_LOCATION,
  INDUSTRIAL_COMPLEX_LOCATION,
  GARBAGE_WASTES_LOCATION,
  CHIMNEY_CANOPY_LOCATION,
  SHADED_CITADEL_LOCATION,
  GREAT_HALL_LOCATION,
  OUTSKIRTS_SOUTH_LOCATION,
  OUTSKIRTS_BRIDGE_LOCATION,
  OUTSKIRTS_EAST_GATE_LOCATION,
  SHELTER_OUTSKIRTS_LOCATION,
  SHELTER_DRAINAGE_LOCATION,
  SHELTER_INDUSTRIAL_LOCATION,
  SHELTER_GARBAGE_LOCATION,
  SHELTER_CHIMNEY_LOCATION,
  SHELTER_SHADED_LOCATION,
  LIZARD_DEN_OUTSKIRTS_LOCATION,
  LIZARD_DEN_HALL_LOCATION,
  LIZARD_DEN_EAST_LOCATION,
  GATE_SU_SD_LOCATION,
  ...SD_LOCATIONS
];

export function getLocationById(id: string | undefined | null): CustomLocationData | undefined {
  if (!id) return undefined;
  if (id === NEW_YEAR_ARENA_LOCATION.id) return NEW_YEAR_ARENA_LOCATION;
  return BUILTIN_LOCATIONS.find(l => l.id === id);
}

export function getRegionByLocationId(id: string | undefined | null): 'SU' | 'SD' | 'GATE' | 'NEW_YEAR' {
  if (!id) return 'SU';
  if (id === NEW_YEAR_ARENA_LOCATION.id) return 'NEW_YEAR';
  const loc = getLocationById(id);
  if (loc?.region === 'SD' || id.startsWith('sd-')) return 'SD';
  if (loc?.region === 'GATE' || id.startsWith('gate-')) return 'GATE';
  return 'SU';
}

export function getLocationsForRegion(region: 'SU' | 'SD'): CustomLocationData[] {
  return BUILTIN_LOCATIONS.filter(l => l.region === region);
}

// Shortest-hop BFS across built-in rooms (scoped strictly to the active region) to find which transit pipe leads toward the nearest Lizard Den
export function findNextRoomTowardDen(fromRoomId: string): string | null {
  if (!fromRoomId) return null;
  const startLoc = getLocationById(fromRoomId);
  if (!startLoc || startLoc.isLizardDenRoom || startLoc.isShelterRoom || startLoc.isGateRoom) return null;

  const queue: Array<{ roomId: string; firstHop: string | null }> = [{ roomId: fromRoomId, firstHop: null }];
  const visited = new Set<string>([fromRoomId]);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const loc = getLocationById(cur.roomId);
    if (!loc) continue;

    for (const pipe of loc.transitPipes) {
      if (!pipe.targetLocationId || pipe.isShelterPipe) continue;
      const nextId = pipe.targetLocationId;
      const nextLoc = getLocationById(nextId);
      if (!nextLoc || nextLoc.isShelterRoom || nextLoc.isGateRoom || nextLoc.region !== startLoc.region) continue;

      const hop = cur.firstHop ?? nextId;
      if (nextLoc.isLizardDenRoom) {
        return hop;
      }
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push({ roomId: nextId, firstHop: hop });
      }
    }
  }
  return null;
}

// Shortest-hop BFS across built-in rooms (scoped strictly to the active region) to find which transit pipe leads toward the nearest Shelter
export function findNextRoomTowardShelter(fromRoomId: string): string | null {
  if (!fromRoomId) return null;
  const startLoc = getLocationById(fromRoomId);
  if (!startLoc || startLoc.isShelterRoom || startLoc.isGateRoom) return null;

  const queue: Array<{ roomId: string; firstHop: string | null }> = [{ roomId: fromRoomId, firstHop: null }];
  const visited = new Set<string>([fromRoomId]);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const loc = getLocationById(cur.roomId);
    if (!loc) continue;

    for (const pipe of loc.transitPipes) {
      if (!pipe.targetLocationId || pipe.isDenPipe) continue;
      const nextId = pipe.targetLocationId;
      const nextLoc = getLocationById(nextId);
      if (!nextLoc || nextLoc.isLizardDenRoom || nextLoc.isGateRoom || nextLoc.region !== startLoc.region) continue;

      const hop = cur.firstHop ?? nextId;
      if (nextLoc.isShelterRoom) {
        return hop;
      }
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push({ roomId: nextId, firstHop: hop });
      }
    }
  }
  return null;
}
