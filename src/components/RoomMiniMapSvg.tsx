import React from 'react';
import { CustomLocationData, ItemType, SlugcatCharacterId } from '../types';

export interface RoomMapLizardMarker {
  id: string;
  x: number;
  y: number;
  facingRight?: boolean;
  hunting?: boolean;
  grabbing?: boolean;
  stunned?: boolean;
  dead?: boolean;
}

export interface RoomMapSlugcatMarker {
  id: string;
  name: string;
  characterId: SlugcatCharacterId;
  x: number;
  y: number;
  dead?: boolean;
  stunned?: boolean;
  sleeping?: boolean;
  isPlayer?: boolean;
  isRemotePeer?: boolean;
  heldItem?: ItemType | null;
}

export interface RoomMapItemMarker {
  id: string;
  x: number;
  y: number;
  type: ItemType;
  pearlVariant?: number;
}

interface RoomMiniMapSvgProps {
  location: CustomLocationData;
  lizards?: RoomMapLizardMarker[];
  slugcats?: RoomMapSlugcatMarker[];
  items?: RoomMapItemMarker[];
  cameraBox?: { x: number; y: number; w: number; h: number } | null;
  selectedTargetId?: string | null;
  variant?: 'compact' | 'detailed';
  className?: string;
}

export const RoomMiniMapSvg: React.FC<RoomMiniMapSvgProps> = ({
  location,
  lizards = [],
  slugcats = [],
  items = [],
  cameraBox = null,
  selectedTargetId = null,
  variant = 'compact',
  className = 'w-full h-full',
}) => {
  const w = Math.max(100, location.width || 1000);
  const h = Math.max(100, location.height || 580);
  const scale = Math.max(0.65, Math.max(w, h) / 1000);
  const isDetailed = variant === 'detailed';
  const gridId = `rmm-grid-${location.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${variant}`;

  const poleStroke = (isDetailed ? 2.6 : 5.5) * scale;
  const platStroke = (isDetailed ? 1.5 : 2.8) * scale;
  const itemR = (isDetailed ? 5.5 : 10) * scale;
  const lizR = (isDetailed ? 10 : 20) * scale;
  const slugR = (isDetailed ? 11.5 : 22) * scale;
  const pipeR = (isDetailed ? 7 : 14) * scale;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid meet"
      className={className}
    >
      {isDetailed && (
        <defs>
          <pattern id={gridId} width={45 * scale} height={45 * scale} patternUnits="userSpaceOnUse">
            <path
              d={`M ${45 * scale} 0 L 0 0 0 ${45 * scale}`}
              fill="none"
              stroke="rgba(245, 158, 11, 0.08)"
              strokeWidth={Math.max(1, scale)}
            />
          </pattern>
        </defs>
      )}

      {/* Room backdrop */}
      <rect
        x={0}
        y={0}
        width={w}
        height={h}
        fill={isDetailed ? `url(#${gridId})` : 'rgba(6, 9, 14, 0.92)'}
      />

      {/* Subtle room border */}
      <rect
        x={0}
        y={0}
        width={w}
        height={h}
        fill="none"
        stroke="rgba(148, 163, 184, 0.22)"
        strokeWidth={2 * scale}
      />

      {/* Platforms & Walls */}
      {location.platforms.map((plat) => {
        const isShelter = plat.type === 'shelter';
        const isMetal = plat.type === 'metal';
        const isWall = plat.type === 'wall';
        const isPipe = plat.type === 'pipe';

        const fill = isShelter
          ? isDetailed
            ? 'rgba(34, 211, 238, 0.24)'
            : 'rgba(34, 211, 238, 0.36)'
          : isMetal
          ? isDetailed
            ? 'rgba(56, 189, 248, 0.24)'
            : 'rgba(56, 189, 248, 0.42)'
          : isWall
          ? isDetailed
            ? 'rgba(120, 113, 108, 0.42)'
            : 'rgba(148, 163, 184, 0.5)'
          : isPipe
          ? isDetailed
            ? 'rgba(251, 191, 36, 0.22)'
            : 'rgba(251, 191, 36, 0.38)'
          : isDetailed
          ? 'rgba(245, 158, 11, 0.24)'
          : 'rgba(217, 119, 6, 0.42)';

        const stroke = isShelter
          ? '#22d3ee'
          : isMetal
          ? '#38bdf8'
          : isWall
          ? '#94a3b8'
          : isPipe
          ? '#fbbf24'
          : '#d97706';

        return (
          <rect
            key={plat.id}
            x={plat.x}
            y={plat.y}
            width={plat.w}
            height={plat.h}
            fill={fill}
            stroke={stroke}
            strokeWidth={platStroke}
          />
        );
      })}

      {/* Climbing Poles */}
      {location.poles.map((pole) => (
        <line
          key={pole.id}
          x1={pole.x}
          y1={pole.yMin}
          x2={pole.x}
          y2={pole.yMax}
          stroke="#cbd5e1"
          strokeWidth={poleStroke}
          strokeDasharray={isDetailed ? `${5 * scale} ${3.5 * scale}` : undefined}
          opacity={isDetailed ? 0.85 : 0.72}
        />
      ))}

      {/* Lizard Den Zone */}
      {location.lizardDen && (
        <g>
          <rect
            x={location.lizardDen.x}
            y={location.lizardDen.y}
            width={location.lizardDen.w}
            height={location.lizardDen.h}
            fill="rgba(236, 72, 153, 0.2)"
            stroke="#ec4899"
            strokeWidth={(isDetailed ? 1.8 : 3.2) * scale}
            strokeDasharray={`${5 * scale} ${3 * scale}`}
          />
          {isDetailed && (
            <text
              x={location.lizardDen.x + location.lizardDen.w / 2}
              y={Math.max(14 * scale, location.lizardDen.y - 6 * scale)}
              fill="#f472b6"
              fontSize={11 * scale}
              fontWeight="bold"
              textAnchor="middle"
            >
              ЛІГВО ЯЩЕРІВ
            </text>
          )}
        </g>
      )}

      {/* Transit Pipes & Shortcuts */}
      {location.transitPipes.map((pipe) => {
        const strokeColor = pipe.isShelterPipe
          ? '#22d3ee'
          : pipe.isDenPipe
          ? '#ec4899'
          : pipe.targetLocationId
          ? '#22c55e'
          : '#fbbf24';
        const labelText =
          pipe.label || (pipe.isShelterPipe ? 'УБЕРЖКА' : pipe.targetLocationId ? 'ПЕРЕХІД' : 'ТУНЕЛЬ');
        const clampedLabelX = Math.max(60 * scale, Math.min(w - 60 * scale, pipe.startX));
        const clampedLabelY = Math.max(16 * scale, pipe.startY - 12 * scale);

        return (
          <g key={pipe.id}>
            {(isDetailed || !pipe.targetLocationId) && (
              <line
                x1={pipe.startX}
                y1={pipe.startY}
                x2={pipe.endX}
                y2={pipe.endY}
                stroke={strokeColor}
                strokeWidth={(isDetailed ? 2 : 3) * scale}
                strokeDasharray={`${4 * scale} ${4 * scale}`}
                opacity={isDetailed ? 0.72 : 0.45}
              />
            )}
            <circle
              cx={pipe.startX}
              cy={pipe.startY}
              r={pipeR}
              fill="rgba(0,0,0,0.85)"
              stroke={strokeColor}
              strokeWidth={(isDetailed ? 2 : 3.5) * scale}
            />
            {!pipe.targetLocationId && (
              <circle
                cx={pipe.endX}
                cy={pipe.endY}
                r={pipeR * 0.65}
                fill={strokeColor}
                opacity="0.7"
              />
            )}
            {isDetailed && (
              <text
                x={clampedLabelX}
                y={clampedLabelY}
                fill={strokeColor}
                fontSize={10.5 * scale}
                fontWeight="bold"
                textAnchor="middle"
              >
                {labelText}
              </text>
            )}
          </g>
        );
      })}

      {/* Heat Lanterns (Snow Valley / Gate) */}
      {(location.heatSources || []).map((hs) => (
        <g key={hs.id}>
          <circle
            cx={hs.x}
            cy={hs.y}
            r={(isDetailed ? 28 : 42) * scale}
            fill="rgba(251, 146, 60, 0.14)"
          />
          <circle
            cx={hs.x}
            cy={hs.y}
            r={(isDetailed ? 6 : 11) * scale}
            fill="#fb923c"
            stroke="#fef3c7"
            strokeWidth={(isDetailed ? 1.5 : 2.5) * scale}
          />
        </g>
      ))}

      {/* World Items (Food, Spears, Pearls) */}
      {items.map((item) => {
        const isBerry = item.type === 'berry';
        const isBatfly = item.type === 'batfly';
        const isPearl = item.type === 'pearl';
        const isSpear = item.type === 'spear' || item.type === 'explosive_spear';

        if (!isDetailed && !isBerry && !isBatfly && !isPearl && !isSpear) {
          return null;
        }

        if (isSpear) {
          const spearColor = item.type === 'explosive_spear' ? '#f97316' : '#f59e0b';
          const halfLen = itemR * 1.35;
          return (
            <line
              key={item.id}
              x1={item.x - halfLen}
              y1={item.y + halfLen * 0.35}
              x2={item.x + halfLen}
              y2={item.y - halfLen * 0.35}
              stroke={spearColor}
              strokeWidth={(isDetailed ? 2.4 : 4.2) * scale}
              strokeLinecap="round"
            />
          );
        }

        const fill = isBerry
          ? '#38bdf8'
          : isBatfly
          ? '#a78bfa'
          : isPearl
          ? ['#f8fafc', '#22d3ee', '#f472b6', '#fbbf24'][(item.pearlVariant ?? 0) % 4]
          : item.type === 'cherrybomb'
          ? '#fb7185'
          : '#94a3b8';

        return (
          <circle
            key={item.id}
            cx={item.x}
            cy={item.y}
            r={isPearl ? itemR * 1.15 : itemR * 0.85}
            fill={fill}
            stroke="rgba(0,0,0,0.75)"
            strokeWidth={(isDetailed ? 1 : 2) * scale}
          />
        );
      })}

      {/* Live Camera Viewport Box */}
      {cameraBox && cameraBox.w > 0 && cameraBox.h > 0 && (
        <rect
          x={cameraBox.x}
          y={cameraBox.y}
          width={cameraBox.w}
          height={cameraBox.h}
          fill="rgba(255, 255, 255, 0.04)"
          stroke="rgba(250, 204, 21, 0.55)"
          strokeWidth={(isDetailed ? 2 : 4) * scale}
          strokeDasharray={`${8 * scale} ${5 * scale}`}
        />
      )}

      {/* Live Pink Lizards */}
      {lizards.map((liz) => {
        const isSelected = selectedTargetId === liz.id;
        const fill = liz.dead
          ? '#52525b'
          : liz.grabbing
          ? '#ef4444'
          : liz.hunting
          ? '#f472b6'
          : '#ec4899';
        const stroke = liz.stunned ? '#fbbf24' : isSelected ? '#34d399' : '#ffffff';
        const dir = liz.facingRight === false ? -1 : 1;

        return (
          <g key={liz.id}>
            {!liz.dead && (liz.hunting || liz.grabbing || isSelected) && (
              <circle
                cx={liz.x}
                cy={liz.y}
                r={lizR * 1.75}
                fill="none"
                stroke={liz.grabbing ? '#ef4444' : isSelected ? '#34d399' : '#f472b6'}
                strokeWidth={(isDetailed ? 1.8 : 3.2) * scale}
                opacity="0.8"
              />
            )}
            <circle
              cx={liz.x}
              cy={liz.y}
              r={lizR}
              fill={fill}
              stroke={stroke}
              strokeWidth={(isDetailed ? 2 : 3.5) * scale}
            />
            {!liz.dead && (
              <polygon
                points={`${liz.x + dir * lizR * 1.35},${liz.y} ${liz.x + dir * lizR * 0.45},${liz.y - lizR * 0.55} ${liz.x + dir * lizR * 0.45},${liz.y + lizR * 0.55}`}
                fill={fill}
              />
            )}
            {liz.dead && (
              <g stroke="#e4e4e7" strokeWidth={(isDetailed ? 2 : 3.5) * scale}>
                <line x1={liz.x - lizR * 0.55} y1={liz.y - lizR * 0.55} x2={liz.x + lizR * 0.55} y2={liz.y + lizR * 0.55} />
                <line x1={liz.x + lizR * 0.55} y1={liz.y - lizR * 0.55} x2={liz.x - lizR * 0.55} y2={liz.y + lizR * 0.55} />
              </g>
            )}
            {isDetailed && (
              <text
                x={liz.x}
                y={Math.max(14 * scale, liz.y - lizR * 1.45)}
                fill={liz.dead ? '#a1a1aa' : liz.grabbing ? '#fca5a5' : '#f472b6'}
                fontSize={11 * scale}
                fontWeight="bold"
                textAnchor="middle"
              >
                {liz.dead ? 'ЯЩІР ☠' : liz.stunned ? 'ЯЩІР ⚡' : liz.grabbing ? 'ЯЩІР (!)' : 'ЯЩІР'}
              </text>
            )}
          </g>
        );
      })}

      {/* Live Slugcats (Player, Remote Peers, AI Slugcats) */}
      {slugcats.map((sc) => {
        const isSelected = selectedTargetId === sc.id;
        const fill = sc.dead
          ? '#71717a'
          : sc.sleeping
          ? '#22d3ee'
          : sc.isPlayer
          ? '#facc15'
          : sc.characterId === 'monk'
          ? '#fde047'
          : '#f8fafc';
        const stroke = sc.stunned
          ? '#f59e0b'
          : isSelected
          ? '#34d399'
          : sc.isPlayer
          ? '#ffffff'
          : '#0f172a';

        return (
          <g key={sc.id}>
            {!sc.dead && (sc.isPlayer || isSelected || variant === 'compact') && (
              <circle
                cx={sc.x}
                cy={sc.y}
                r={slugR * 1.7}
                fill="none"
                stroke={isSelected ? '#34d399' : sc.isPlayer ? '#facc15' : sc.characterId === 'monk' ? '#fde047' : '#ffffff'}
                strokeWidth={(isDetailed ? 1.8 : 3.2) * scale}
                opacity="0.72"
              />
            )}
            <circle
              cx={sc.x}
              cy={sc.y}
              r={slugR}
              fill={fill}
              stroke={stroke}
              strokeWidth={(isDetailed ? 2.5 : 3.8) * scale}
            />
            {sc.dead && (
              <g stroke="#ef4444" strokeWidth={(isDetailed ? 2.2 : 3.8) * scale}>
                <line x1={sc.x - slugR * 0.55} y1={sc.y - slugR * 0.55} x2={sc.x + slugR * 0.55} y2={sc.y + slugR * 0.55} />
                <line x1={sc.x + slugR * 0.55} y1={sc.y - slugR * 0.55} x2={sc.x - slugR * 0.55} y2={sc.y + slugR * 0.55} />
              </g>
            )}
            {isDetailed && (
              <text
                x={sc.x}
                y={Math.max(16 * scale, sc.y - slugR * 1.45)}
                fill={sc.dead ? '#a1a1aa' : sc.isPlayer ? '#fde047' : sc.characterId === 'monk' ? '#fef08a' : '#ffffff'}
                fontSize={12 * scale}
                fontWeight="bold"
                textAnchor="middle"
              >
                {sc.isPlayer ? `ВИ (${sc.name})` : sc.name}
                {sc.dead ? ' ☠' : sc.sleeping ? ' 💤' : ''}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
};

export default RoomMiniMapSvg;
