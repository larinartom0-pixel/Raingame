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
  LIZARD_DEN_EAST_LOCATION
];

export function getLocationById(id: string | undefined | null): CustomLocationData | undefined {
  if (!id) return undefined;
  return BUILTIN_LOCATIONS.find(l => l.id === id);
}

// Shortest-hop BFS across built-in rooms to find which transit pipe leads toward the nearest of the 3 Lizard Dens
export function findNextRoomTowardDen(fromRoomId: string): string | null {
  if (!fromRoomId) return null;
  const startLoc = getLocationById(fromRoomId);
  if (!startLoc || startLoc.isLizardDenRoom || startLoc.isShelterRoom) return null;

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
      if (!nextLoc || nextLoc.isShelterRoom) continue;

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

// Shortest-hop BFS across built-in rooms to find which transit pipe leads toward the nearest Shelter
export function findNextRoomTowardShelter(fromRoomId: string): string | null {
  if (!fromRoomId) return null;
  const startLoc = getLocationById(fromRoomId);
  if (!startLoc || startLoc.isShelterRoom) return null;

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
      if (!nextLoc || nextLoc.isLizardDenRoom) continue;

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
