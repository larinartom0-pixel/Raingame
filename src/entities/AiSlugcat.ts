// Autonomous AI-Controlled Slugcat (Виживший / Монах) — Exclusive to Safari Mode
// Uses graph navigation, pole climbing, weapon pickup/throwing, foraging, pipe travel & possession controls.
import { findNextGraphWaypoint, doesSegmentCrossAnyWall, NavWaypoint } from '../world/navGraph';
import { findNextRoomTowardShelter } from '../world/locations';
import { SlugcatCharacterId, SLUGCAT_CHARACTERS, ItemType, WeaponItemType, HeatSource, roundToOneDecimal } from '../types';
import type { PinkLizard } from './PinkLizard';

export interface AiSlugcatPipeTransit {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
  duration: number;
  isShelter?: boolean;
  targetLocationId?: string;
  targetSpawnX?: number;
  targetSpawnY?: number;
}

export interface AiSlugcatPossessedControls {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  grab: boolean;
  throwItem: boolean;
  eat: boolean;
}

export interface AiSlugcatItemLike {
  id: string;
  type: ItemType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  isHeld: boolean;
  heldBy?: string;
  isStuck: boolean;
  stuckTarget?: string;
  stuckLizardId?: string;
  stuckOffsetX?: number;
  stuckOffsetY?: number;
  stuckAngle?: number;
  isAirborne: boolean;
  thrownBy?: string;
  sleeping?: boolean;
  explosiveArmed?: boolean;
  fuseTimer?: number;
  cherryPopCount?: number;
  flyAlive?: boolean;
  flyStunTimer?: number;
}

type PlatformInput = { x: number; y: number; w: number; h: number; type: string; id?: string; label?: string };
type PoleInput = { x: number; yMin: number; yMax: number };
type PipeInput = {
  id: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  targetLocationId?: string;
  targetSpawnX?: number;
  targetSpawnY?: number;
  isDenPipe?: boolean;
  isShelterPipe?: boolean;
  label?: string;
};

export class AiSlugcat {
  public id: string;
  public name: string;
  public roomId: string;
  public characterId: SlugcatCharacterId;

  public x: number;
  public y: number;
  public vx: number = 0;
  public vy: number = 0;
  public width: number = 24;
  public height: number = 38;
  public facingRight: boolean = true;
  public crouching: boolean = false;
  public isGrounded: boolean = false;
  public isClimbing: boolean = false;

  public state: 'normal' | 'stunned' | 'dead' | 'sleeping' = 'normal';
  public hp: number;
  public maxHp: number;
  public stunTimer: number = 0;
  public biteGrabImmunity: boolean;
  public attackerStunOnGrabAttempt: number;

  public heldItem: AiSlugcatItemLike | null = null;
  public foodCount: number = 0;
  public maxFood: number;

  // Skeleton fields matching renderSlugcatCharacter / updateSkeleton
  public head: { x: number; y: number; vx: number; vy: number };
  public chest: { x: number; y: number; vx: number; vy: number };
  public hips: { x: number; y: number; vx: number; vy: number };
  public tail: Array<{ x: number; y: number }>;
  public earSway: number = 0;
  public blinkTimer: number = 0;
  public ragdollAngle: number = 0;

  public pipeTransit: AiSlugcatPipeTransit | null = null;
  public pipeCooldown: number = 0;
  public isPossessed: boolean = false;

  // AI timers & pathfinding memory
  private patrolTargetX: number = 400;
  private patrolTargetY: number = 300;
  private patrolPipeId: string | null = null;
  private patrolTimer: number = 0;
  private activeWaypoint: NavWaypoint | null = null;
  private pathRecalcTimer: number = 0;
  private cachedTargetX: number = 0;
  private cachedTargetY: number = 0;
  private throwCooldown: number = 0;
  private eatProgress: number = 0;
  public isEating: boolean = false;
  private stuckTimer: number = 0;
  private poleStallTimer: number = 0;
  private poleDismountCooldown: number = 0;
  private lastPoleX: number | null = null;
  private jumpCooldown: number = 0;
  private lastX: number = 0;
  private lastY: number = 0;
  private pendingAimPos: { x: number; y: number } | null = null;
  private wantsShelterNow: boolean = false;
  private shouldSleepNow: boolean = false;

  // Input edge tracking for possession
  private prevJump: boolean = false;
  private prevGrab: boolean = false;
  private prevThrow: boolean = false;
  private prevEat: boolean = false;

  constructor(
    id: string,
    name: string,
    roomId: string,
    characterId: SlugcatCharacterId,
    startX: number,
    startY: number
  ) {
    const cfg = SLUGCAT_CHARACTERS[characterId] || SLUGCAT_CHARACTERS.survivor;
    this.id = id;
    this.name = name;
    this.roomId = roomId;
    this.characterId = characterId;
    this.x = startX;
    this.y = startY;
    this.hp = cfg.maxHp;
    this.maxHp = cfg.maxHp;
    this.biteGrabImmunity = cfg.biteGrabImmunity;
    this.attackerStunOnGrabAttempt = cfg.attackerStunOnGrabAttempt;
    this.maxFood = cfg.maxFood;
    this.patrolTargetX = startX + 120;
    this.patrolTargetY = startY;
    this.head = { x: startX + 12, y: startY + 6, vx: 0, vy: 0 };
    this.chest = { x: startX + 12, y: startY + 18, vx: 0, vy: 0 };
    this.hips = { x: startX + 12, y: startY + 30, vx: 0, vy: 0 };
    this.tail = Array.from({ length: 9 }, (_, i) => ({ x: startX + 12, y: startY + 30 + i * 4 }));
    this.lastX = startX;
    this.lastY = startY;
  }

  public resetPose(posX: number, posY: number) {
    this.x = posX;
    this.y = posY;
    this.vx = 0;
    this.vy = 0;
    this.isClimbing = false;
    this.isGrounded = false;
    this.activeWaypoint = null;
    this.patrolPipeId = null;
    this.patrolTimer = 0;
    this.stuckTimer = 0;
    this.poleStallTimer = 0;
    this.head = { x: posX + 12, y: posY + 6, vx: 0, vy: 0 };
    this.chest = { x: posX + 12, y: posY + 18, vx: 0, vy: 0 };
    this.hips = { x: posX + 12, y: posY + 30, vx: 0, vy: 0 };
    this.tail = Array.from({ length: 9 }, (_, i) => ({ x: posX + 12, y: posY + 30 + i * 4 }));
  }

  public applyBite(damage: number, grabbed: boolean): boolean {
    if (this.state === 'dead') return false;
    const cfg = SLUGCAT_CHARACTERS[this.characterId] || SLUGCAT_CHARACTERS.survivor;
    const actualDmg = Math.round(damage * cfg.incomingDamageMult * 1000) / 1000;
    this.hp = Math.max(0, this.hp - actualDmg);
    this.isClimbing = false;
    this.isEating = false;
    this.eatProgress = 0;

    if (!grabbed || cfg.biteGrabImmunity) {
      this.vy = -3.0;
      if (this.hp <= 0) {
        this.state = 'dead';
        this.stunTimer = 0;
      }
      return true;
    }

    const actualStun = roundToOneDecimal(20.0 * cfg.incomingStunMult);
    if (this.hp <= 0) {
      this.state = 'dead';
      this.stunTimer = 0;
    } else {
      this.state = 'stunned';
      this.stunTimer = actualStun;
    }
    return true;
  }

  public applyProjectileHit(weapon: WeaponItemType, baseDmg?: number, baseStun?: number) {
    if (this.state === 'dead') return;
    const cfg = SLUGCAT_CHARACTERS[this.characterId] || SLUGCAT_CHARACTERS.survivor;
    const isSpear = weapon === 'spear' || weapon === 'explosive_spear';
    const isSnowball = weapon === 'snowball';
    const rawDmg = baseDmg ?? (isSpear ? 1.0 : isSnowball ? 0.5 : weapon === 'cherrybomb' ? 0.35 : 0.01);
    const rawStun = baseStun ?? (isSpear ? 1.8 : (weapon === 'cherrybomb' || isSnowball) ? 3.0 : 1.2);
    // Snowballs always inflict exact 0.5 dmg and 3.0s stun as specified
    const dmg = isSnowball ? rawDmg : Math.round(rawDmg * cfg.incomingDamageMult * 1000) / 1000;
    const stun = isSnowball ? roundToOneDecimal(rawStun) : roundToOneDecimal(rawStun * cfg.incomingStunMult);

    this.hp = Math.max(0, this.hp - dmg);
    this.isClimbing = false;
    this.isEating = false;
    this.eatProgress = 0;

    if (this.hp <= 0) {
      this.state = 'dead';
      this.stunTimer = 0;
      this.vy = -3.2;
    } else {
      this.state = 'stunned';
      this.stunTimer = Math.max(this.stunTimer, stun);
      this.vy = -2.0;
    }
  }

  public warmth: number = 100;
  public coldImmune: boolean = false;
  private isWarmingAtLantern: boolean = false;
  private activeHeatSourceId: string | null = null;

  public update(
    delta: number,
    env: {
      width: number;
      height: number;
      roomId: string;
      platforms: PlatformInput[];
      poles: PoleInput[];
      transitPipes: PipeInput[];
    },
    lizardsInRoom: PinkLizard[],
    itemsInRoom: AiSlugcatItemLike[],
    callbacks: {
      onChangedRoom: (targetRoomId: string, spawnX?: number, spawnY?: number) => void;
      onThrowItem: (ai: AiSlugcat, item: AiSlugcatItemLike, dirSign: number, aimPos?: { x: number; y: number }) => void;
      onConsumeItem: (ai: AiSlugcat, item: AiSlugcatItemLike) => void;
      onSoundPickup?: () => void;
      onSoundJump?: () => void;
    },
    possessedControls?: AiSlugcatPossessedControls | null,
    cycleContext?: {
      isShelterRoom?: boolean;
      isLizardDenRoom?: boolean;
      cycleRemainingSeconds?: number;
      isRaining?: boolean;
    },
    arenaCombatContext?: {
      allowArenaCombat: boolean;
      opponents: Array<{
        id: string;
        x: number;
        y: number;
        vx?: number;
        vy?: number;
        state: string;
        width?: number;
        height?: number;
      }>;
    },
    sdColdContext?: {
      isSnowValley: boolean;
      ambientChill: number;
      isShelter: boolean;
      heatSources: HeatSource[];
    }
  ) {
    this.isPossessed = !!possessedControls;
    const worldW = env.width || 1000;
    const worldH = env.height || 580;

    if (this.pipeCooldown > 0) {
      this.pipeCooldown = Math.max(0, this.pipeCooldown - delta);
    }
    if (this.throwCooldown > 0) {
      this.throwCooldown = Math.max(0, this.throwCooldown - delta);
    }
    if (this.poleDismountCooldown > 0) {
      this.poleDismountCooldown = Math.max(0, this.poleDismountCooldown - delta);
    }
    if (this.jumpCooldown > 0) {
      this.jumpCooldown = Math.max(0, this.jumpCooldown - delta);
    }

    // Stun countdown
    if (this.state === 'stunned') {
      this.stunTimer -= delta;
      if (this.stunTimer <= 0) {
        this.stunTimer = 0;
        this.state = 'normal';
      }
    }

    // Pipe Conduit Transit
    if (this.pipeTransit) {
      this.pipeTransit.progress += delta / this.pipeTransit.duration;
      const p = Math.min(1, this.pipeTransit.progress);
      const curX = this.pipeTransit.fromX + (this.pipeTransit.toX - this.pipeTransit.fromX) * p;
      const curY = this.pipeTransit.fromY + (this.pipeTransit.toY - this.pipeTransit.fromY) * p;
      this.x = curX - this.width / 2;
      this.y = curY - this.height / 2;
      this.vx = 0;
      this.vy = 0;
      this.isClimbing = false;
      this.isGrounded = false;
      this.syncHeldItemPosition();

      if (p >= 1) {
        const pt = this.pipeTransit;
        this.pipeTransit = null;
        this.pipeCooldown = 4.5;
        if (pt.targetLocationId) {
          callbacks.onChangedRoom(pt.targetLocationId, pt.targetSpawnX, pt.targetSpawnY);
        } else {
          const exitDir = pt.toX > pt.fromX ? 1 : -1;
          this.x = pt.toX - this.width / 2 + exitDir * 8;
          this.y = pt.toY - this.height / 2;
          this.vx = exitDir * 3.2;
          this.vy = -2.2;
          this.patrolPipeId = null;
          this.activeWaypoint = null;
        }
      }
      return;
    }

    // Determine if pinned in a lizard's mouth
    const grabbingLizard = lizardsInRoom.find(
      l => l.state !== 'dead' && l.grabbedTarget === 'peer' && l.grabbedPeerId === this.id
    );
    if (grabbingLizard) {
      // Position is controlled directly by PinkLizard; just keep held item synced
      this.isClimbing = false;
      this.syncHeldItemPosition();
      return;
    }

    // Wake up if possessed by player in Safari mode
    if (
      this.state === 'sleeping' &&
      possessedControls &&
      (possessedControls.left || possessedControls.right || possessedControls.up || possessedControls.jump)
    ) {
      this.state = 'normal';
      this.crouching = false;
    }

    // Snow Valley (SD) Ambient Cold & Warmth Regulation (even inside shelters during late overtime)
    if (this.state !== 'dead' && sdColdContext?.isSnowValley && !this.coldImmune) {
      const myCx = this.x + this.width / 2;
      const myCy = this.y + this.height / 2;
      let heatGain = 0;
      for (const hs of sdColdContext.heatSources) {
        const radius = hs.radius ?? 185;
        const dist = Math.hypot(myCx - hs.x, myCy - hs.y);
        if (dist <= radius) {
          const factor = 1 - (dist / radius) * 0.32;
          heatGain = Math.max(heatGain, (hs.heatRate ?? 7.5) * factor);
        }
      }
      const shelterChillMult = sdColdContext.isShelter ? 0.45 : 1.0;
      const chill = sdColdContext.ambientChill * shelterChillMult;
      this.warmth = Math.max(0, Math.min(100, this.warmth + (heatGain - chill) * delta));
      if (this.warmth <= 0) {
        this.hp = Math.max(0, this.hp - 0.16 * delta);
        if (this.hp <= 0) {
          this.state = 'dead';
          this.stunTimer = 0;
          this.isClimbing = false;
          this.isEating = false;
        }
      }
    }

    // Sleeping inside shelter
    if (this.state === 'sleeping') {
      this.isClimbing = false;
      this.crouching = true;
      this.isEating = false;
      this.eatProgress = 0;
      this.vx *= 0.6;
      this.applyGravityAndPlatforms(env.platforms, worldW, worldH, false);
      this.syncHeldItemPosition();
      return;
    }

    // Dead or Stunned ragdoll physics
    if (this.state !== 'normal') {
      this.isClimbing = false;
      this.crouching = false;
      this.isEating = false;
      this.eatProgress = 0;
      this.applyGravityAndPlatforms(env.platforms, worldW, worldH, false);
      this.syncHeldItemPosition();
      return;
    }

    // Determine input commands: either player-possessed OR AI-driven
    let wantLeft = false;
    let wantRight = false;
    let wantUp = false;
    let wantDown = false;
    let wantJump = false;
    let wantGrab = false;
    let wantThrow = false;
    let wantEat = false;

    if (possessedControls) {
      wantLeft = possessedControls.left;
      wantRight = possessedControls.right;
      wantUp = possessedControls.up;
      wantDown = possessedControls.down;
      wantJump = possessedControls.jump && !this.prevJump;
      wantGrab = possessedControls.grab && !this.prevGrab;
      wantThrow = possessedControls.throwItem && !this.prevThrow;
      wantEat = possessedControls.eat && !this.prevEat;

      this.prevJump = possessedControls.jump;
      this.prevGrab = possessedControls.grab;
      this.prevThrow = possessedControls.throwItem;
      this.prevEat = possessedControls.eat;
    } else {
      this.prevJump = false;
      this.prevGrab = false;
      this.prevThrow = false;
      this.prevEat = false;
      this.pendingAimPos = null;
      this.wantsShelterNow = false;
      this.shouldSleepNow = false;

      const decision = this.computeAiInputs(delta, env, lizardsInRoom, itemsInRoom, cycleContext, arenaCombatContext, sdColdContext);
      wantLeft = decision.left;
      wantRight = decision.right;
      wantUp = decision.up;
      wantDown = decision.down;
      wantJump = decision.jump;
      wantGrab = decision.grab;
      wantThrow = decision.throwItem;
      wantEat = decision.eat;

      if (this.shouldSleepNow && !possessedControls) {
        this.state = 'sleeping';
        this.crouching = true;
        this.isClimbing = false;
        this.isEating = false;
        this.eatProgress = 0;
        this.vx = 0;
        this.applyGravityAndPlatforms(env.platforms, worldW, worldH, false);
        this.syncHeldItemPosition();
        return;
      }
    }

    const canPullStuckItem = (it: AiSlugcatItemLike): boolean => {
      if (!it.isStuck || !it.stuckTarget) return true;
      if (it.stuckTarget !== 'lizard') return false;
      const stuckLiz =
        (it.stuckLizardId ? lizardsInRoom.find(l => l.id === it.stuckLizardId) : undefined) ||
        lizardsInRoom.find(l => Math.hypot(l.x + l.width / 2 - it.x, l.y + l.height / 2 - it.y) < 60);
      return !!stuckLiz && (stuckLiz.state === 'stunned' || stuckLiz.state === 'dead');
    };

    // Handle Grab / Drop item
    if (wantGrab) {
      if (this.heldItem) {
        this.dropHeldItem();
        callbacks.onSoundPickup?.();
      } else {
        const cx = this.x + this.width / 2;
        const cy = this.y + this.height / 2;
        let closest: AiSlugcatItemLike | null = null;
        let bestDist = 48;
        for (const it of itemsInRoom) {
          if (it.isHeld || !canPullStuckItem(it)) continue;
          const d = Math.hypot(cx - it.x, cy - it.y);
          if (d < bestDist) {
            bestDist = d;
            closest = it;
          }
        }
        if (closest) {
          closest.isHeld = true;
          closest.heldBy = this.id;
          closest.isStuck = false;
          closest.stuckTarget = undefined;
          closest.stuckLizardId = undefined;
          closest.stuckOffsetX = undefined;
          closest.stuckOffsetY = undefined;
          closest.stuckAngle = undefined;
          closest.isAirborne = false;
          closest.sleeping = false;
          if (closest.type === 'batfly') closest.flyAlive = false;
          this.heldItem = closest;
          this.syncHeldItemPosition();
          callbacks.onSoundPickup?.();
        }
      }
    }

    // Handle Throw item
    if (wantThrow && this.heldItem && this.throwCooldown <= 0) {
      const thrown = this.heldItem;
      this.heldItem = null;
      this.isEating = false;
      this.eatProgress = 0;
      this.throwCooldown = 0.55;
      const aimToUse = this.pendingAimPos ?? undefined;
      this.pendingAimPos = null;
      callbacks.onThrowItem(this, thrown, this.facingRight ? 1 : -1, aimToUse);
    }

    // Handle Eat edible item
    const isEdible = this.heldItem && (this.heldItem.type === 'berry' || this.heldItem.type === 'batfly');
    if (wantEat && isEdible && !this.isEating) {
      this.isEating = true;
      this.eatProgress = 0;
    }
    if (this.isEating) {
      if (!isEdible || wantLeft || wantRight || wantUp || wantDown || wantJump) {
        this.isEating = false;
        this.eatProgress = 0;
      } else {
        this.crouching = true;
        this.vx *= 0.6;
        this.eatProgress += delta;
        if (this.eatProgress >= 3.2) {
          const eaten = this.heldItem!;
          this.heldItem = null;
          this.isEating = false;
          this.eatProgress = 0;
          this.crouching = false;
          this.foodCount = Math.min(this.maxFood, this.foodCount + 1);
          callbacks.onConsumeItem(this, eaten);
        }
        this.applyGravityAndPlatforms(env.platforms, worldW, worldH, false);
        this.syncHeldItemPosition();
        return;
      }
    }

    // Check pipe entry (either intentional AI pipe target / navGraph pipe waypoint OR possessed walking into/pressing up/down at pipe)
    const cx = this.x + this.width / 2;
    const cy = this.y + this.height / 2;
    if (this.pipeCooldown <= 0 && env.transitPipes.length > 0) {
      const plannedPipeId = !possessedControls ? (this.activeWaypoint?.pipeId ?? this.patrolPipeId) : null;
      const entryRadius = possessedControls ? 32 : 42;
      if (possessedControls || plannedPipeId) {
        for (const pipe of env.transitPipes) {
          if (pipe.isDenPipe) continue;
          if (!possessedControls && pipe.isShelterPipe && !this.wantsShelterNow) continue;
          if (possessedControls && pipe.isShelterPipe && !(wantUp || wantDown)) continue;
          if (!possessedControls && plannedPipeId && pipe.id !== plannedPipeId) continue;
          const dStart = Math.hypot(cx - pipe.startX, cy - pipe.startY);
          const dEnd = Math.hypot(cx - pipe.endX, cy - pipe.endY);
          if (dStart < entryRadius) {
            this.pipeTransit = {
              fromX: pipe.startX,
              fromY: pipe.startY,
              toX: pipe.endX,
              toY: pipe.endY,
              progress: 0,
              duration: 1.05,
              isShelter: !!pipe.isShelterPipe,
              targetLocationId: pipe.targetLocationId,
              targetSpawnX: pipe.targetSpawnX,
              targetSpawnY: pipe.targetSpawnY,
            };
            this.patrolPipeId = null;
            this.activeWaypoint = null;
            this.isClimbing = false;
            this.poleStallTimer = 0;
            this.vx = 0;
            this.vy = 0;
            return;
          } else if (dEnd < entryRadius && !pipe.targetLocationId) {
            this.pipeTransit = {
              fromX: pipe.endX,
              fromY: pipe.endY,
              toX: pipe.startX,
              toY: pipe.startY,
              progress: 0,
              duration: 1.05,
            };
            this.patrolPipeId = null;
            this.activeWaypoint = null;
            this.isClimbing = false;
            this.poleStallTimer = 0;
            this.vx = 0;
            this.vy = 0;
            return;
          }
        }
      }
    }

    // Pole Climbing
    let touchingPole: PoleInput | null = null;
    for (const p of env.poles) {
      if (
        !possessedControls &&
        this.poleDismountCooldown > 0 &&
        this.lastPoleX !== null &&
        Math.abs(p.x - this.lastPoleX) < 14
      ) {
        continue;
      }
      const grabDist = possessedControls ? 22 : 26;
      const topReach = possessedControls ? 14 : 26;
      if (
        Math.abs(cx - p.x) < grabDist &&
        this.y + this.height >= p.yMin - topReach &&
        this.y <= p.yMax + 14
      ) {
        touchingPole = p;
        break;
      }
    }

    if (touchingPole && (wantUp || wantDown)) {
      if (!this.isClimbing) {
        this.isClimbing = true;
        this.x = this.computeSafePoleX(touchingPole.x, env.platforms);
        this.vx = 0;
        this.vy = 0;
      }
    } else if (!touchingPole) {
      this.isClimbing = false;
    }

    if (this.isClimbing && touchingPole) {
      const targetPoleX = this.computeSafePoleX(touchingPole.x, env.platforms);
      this.x += (targetPoleX - this.x) * 0.35;

      // AI Slugcat can climb high enough that its FEET clear platforms placed at pole.yMin
      const maxTopY = possessedControls
        ? touchingPole.yMin
        : Math.max(12, touchingPole.yMin - (this.height - 6));

      if (wantUp) {
        this.y -= 4.5;
        // Stop cleanly if hitting a solid overhead block/ceiling
        for (const plat of env.platforms) {
          const isSolid = plat.type === 'wall' || plat.type === 'shelter' || plat.h >= 45;
          if (!isSolid) continue;
          if (this.x + this.width > plat.x + 2 && this.x < plat.x + plat.w - 2) {
            if (this.y < plat.y + plat.h && this.y + this.height > plat.y + plat.h - 4) {
              this.y = plat.y + plat.h;
            }
          }
        }
        if (this.y < maxTopY) this.y = maxTopY;
      } else if (wantDown) {
        this.y += 4.5;
        if (this.y > touchingPole.yMax - this.height) {
          this.y = touchingPole.yMax - this.height;
          this.isClimbing = false;
          if (!possessedControls) {
            this.poleDismountCooldown = 0.35;
            this.lastPoleX = touchingPole.x;
          }
        }
      }

      if (wantLeft && !wantUp && !wantDown) {
        this.isClimbing = false;
        this.vx = -4.2;
        this.vy = possessedControls ? 0 : -1.2;
        this.facingRight = false;
        if (!possessedControls) {
          this.poleDismountCooldown = 0.42;
          this.lastPoleX = touchingPole.x;
        }
      } else if (wantRight && !wantUp && !wantDown) {
        this.isClimbing = false;
        this.vx = 4.2;
        this.vy = possessedControls ? 0 : -1.2;
        this.facingRight = true;
        if (!possessedControls) {
          this.poleDismountCooldown = 0.42;
          this.lastPoleX = touchingPole.x;
        }
      }

      if (wantJump) {
        this.isClimbing = false;
        this.vy = -8.4;
        this.vx = wantLeft ? -5.8 : wantRight ? 5.8 : (this.facingRight ? 4.4 : -4.4);
        this.jumpCooldown = 0.3;
        if (!possessedControls) {
          this.poleDismountCooldown = 0.45;
          this.lastPoleX = touchingPole.x;
        }
        callbacks.onSoundJump?.();
      }
    } else {
      const accel = 0.52;
      const maxSpeed = this.crouching ? 2.2 : 4.7;
      const friction = this.isGrounded ? 0.82 : 0.98;

      if (wantDown && this.isGrounded && possessedControls) {
        this.crouching = true;
      } else if (!wantDown) {
        this.crouching = false;
      }

      if (wantLeft) {
        this.vx -= accel;
        this.facingRight = false;
      } else if (wantRight) {
        this.vx += accel;
        this.facingRight = true;
      } else {
        this.vx *= friction;
      }

      if (this.vx > maxSpeed) this.vx = maxSpeed;
      if (this.vx < -maxSpeed) this.vx = -maxSpeed;

      if (wantJump && this.isGrounded && this.jumpCooldown <= 0) {
        this.vy = -8.4;
        this.isGrounded = false;
        this.crouching = false;
        this.jumpCooldown = 0.25;
        callbacks.onSoundJump?.();
      }

      this.applyGravityAndPlatforms(env.platforms, worldW, worldH, wantDown);
    }

    // Clamp to room horizontally
    if (this.x < 10) {
      this.x = 10;
      this.vx = 0;
    } else if (this.x > worldW - this.width - 10) {
      this.x = worldW - this.width - 10;
      this.vx = 0;
    }

    this.syncHeldItemPosition();
  }

  public dropHeldItem() {
    if (!this.heldItem) return;
    const it = this.heldItem;
    it.isHeld = false;
    it.heldBy = undefined;
    it.isStuck = false;
    it.stuckTarget = undefined;
    it.stuckLizardId = undefined;
    it.stuckOffsetX = undefined;
    it.stuckOffsetY = undefined;
    it.stuckAngle = undefined;
    it.isAirborne = false;
    it.sleeping = false;
    it.vx = this.vx * 0.4 + (this.facingRight ? 1.4 : -1.4);
    it.vy = -1.8;
    if (it.type === 'batfly') it.flyAlive = false;
    this.heldItem = null;
  }

  private computeSafePoleX(poleX: number, platforms: PlatformInput[]): number {
    let desiredX = poleX - this.width / 2;
    for (const plat of platforms) {
      const isSolid = plat.type === 'wall' || plat.type === 'shelter' || plat.h >= 45;
      if (!isSolid) continue;
      if (this.y + this.height > plat.y + 6 && this.y < plat.y + plat.h - 6) {
        if (desiredX + this.width > plat.x && desiredX < plat.x + plat.w) {
          const distL = Math.abs(poleX - plat.x);
          const distR = Math.abs(poleX - (plat.x + plat.w));
          desiredX = distL <= distR ? plat.x - this.width - 1 : plat.x + plat.w + 1;
        }
      }
    }
    return desiredX;
  }

  private syncHeldItemPosition() {
    if (!this.heldItem) return;
    const dir = this.facingRight ? 1 : -1;
    this.heldItem.x = this.chest.x + dir * 9;
    this.heldItem.y = this.chest.y + 3;
    this.heldItem.rotation = this.facingRight ? 0.15 : -0.15;
  }

  private applyGravityAndPlatforms(platforms: PlatformInput[], worldW: number, worldH: number, dropThroughThin: boolean) {
    if (!this.isGrounded) {
      this.vy += 0.38;
      if (this.vy > 12) this.vy = 12;
    }
    this.x += this.vx;
    this.y += this.vy;

    this.isGrounded = false;
    for (const plat of platforms) {
      const isSolid = plat.type === 'wall' || plat.type === 'shelter' || plat.h >= 45;
      if (isSolid) {
        const yOverlap = this.y + this.height > plat.y + 6 && this.y < plat.y + plat.h - 6;
        if (yOverlap) {
          if (this.x + this.width >= plat.x && (this.x + this.width - this.vx) <= plat.x + 10) {
            this.x = plat.x - this.width;
            this.vx = 0;
          } else if (this.x <= plat.x + plat.w && (this.x - this.vx) >= plat.x + plat.w - 10) {
            this.x = plat.x + plat.w;
            this.vx = 0;
          }
        }
      }

      if (dropThroughThin && !isSolid && plat.h <= 25) {
        continue;
      }

      if (this.x + this.width > plat.x && this.x < plat.x + plat.w) {
        const wasAbove = (this.y + this.height - this.vy) <= plat.y + 6;
        const isInside = this.y + this.height >= plat.y && this.y < plat.y + plat.h;
        if (wasAbove && isInside && this.vy >= 0) {
          this.y = plat.y - this.height;
          this.vy = 0;
          this.isGrounded = true;
        }
        const wasBelow = (this.y - this.vy) >= plat.y + plat.h - 4;
        const isInsideCeil = this.y < plat.y + plat.h && this.y + this.height > plat.y;
        if (wasBelow && isInsideCeil && this.vy < 0 && isSolid) {
          this.y = plat.y + plat.h;
          this.vy = 0.1;
        }
      }
    }

    if (this.y < 10) {
      this.y = 10;
      if (this.vy < 0) this.vy = 0;
    }
    if (this.y > worldH - this.height - 6) {
      this.y = worldH - this.height - 6;
      this.vy = 0;
      this.isGrounded = true;
    }
    if (this.x < 10) this.x = 10;
    if (this.x > worldW - this.width - 10) this.x = worldW - this.width - 10;
  }

  private computeAiInputs(
    delta: number,
    env: {
      width: number;
      height: number;
      roomId: string;
      platforms: PlatformInput[];
      poles: PoleInput[];
      transitPipes: PipeInput[];
    },
    lizardsInRoom: PinkLizard[],
    itemsInRoom: AiSlugcatItemLike[],
    cycleContext?: {
      isShelterRoom?: boolean;
      isLizardDenRoom?: boolean;
      cycleRemainingSeconds?: number;
      isRaining?: boolean;
    },
    arenaCombatContext?: {
      allowArenaCombat: boolean;
      opponents: Array<{
        id: string;
        x: number;
        y: number;
        vx?: number;
        vy?: number;
        state: string;
        width?: number;
        height?: number;
      }>;
    },
    sdColdContext?: {
      isSnowValley: boolean;
      ambientChill: number;
      isShelter: boolean;
      heatSources: HeatSource[];
    }
  ) {
    const cx = this.x + this.width / 2;
    const cy = this.y + this.height / 2;
    const feetY = this.y + this.height;
    let targetX = this.patrolTargetX;
    let targetY = this.patrolTargetY;
    let grab = false;
    let throwItem = false;
    let forceVaultJump = false;

    const wallBlockers = env.platforms
      .filter(p => p.type === 'wall' || p.type === 'shelter' || p.h >= 45)
      .map(p => ({
        x: p.x + 2,
        y: p.y + 2,
        w: Math.max(2, p.w - 4),
        h: Math.max(2, p.h - 4),
      }));

    const cfg = SLUGCAT_CHARACTERS[this.characterId] || SLUGCAT_CHARACTERS.survivor;
    const isArenaCombat = !!arenaCombatContext?.allowArenaCombat;
    const requiredFood = cfg.requiredFood;
    const cycleLeft = cycleContext?.cycleRemainingSeconds ?? 999;
    const isRaining = !!cycleContext?.isRaining;
    const isFull = this.foodCount >= requiredFood;
    const urgentShelter = !isArenaCombat && (isRaining || cycleLeft <= 50);
    const wantsShelter = !isArenaCombat && (isFull || urgentShelter);
    this.wantsShelterNow = wantsShelter;

    const livingLizards = lizardsInRoom
      .filter(l => l.state !== 'dead' && !l.pipeTransit)
      .map(l => ({
        liz: l,
        dist: Math.hypot(cx - (l.x + l.width / 2), cy - (l.y + l.height / 2)),
      }))
      .sort((a, b) => a.dist - b.dist);

    const nearestLiz = livingLizards[0];
    const hasWeapon =
      !!this.heldItem &&
      (this.heldItem.type === 'spear' ||
        this.heldItem.type === 'explosive_spear' ||
        this.heldItem.type === 'rock' ||
        this.heldItem.type === 'snowball' ||
        this.heldItem.type === 'cherrybomb');
    const hasEdible =
      !!this.heldItem && (this.heldItem.type === 'berry' || this.heldItem.type === 'batfly');

    const isStuckInExtractableLizard = (it: AiSlugcatItemLike): PinkLizard | undefined => {
      if (!it.isStuck || it.stuckTarget !== 'lizard') return undefined;
      const liz =
        (it.stuckLizardId ? lizardsInRoom.find(l => l.id === it.stuckLizardId) : undefined) ||
        lizardsInRoom.find(l => Math.hypot(l.x + l.width / 2 - it.x, l.y + l.height / 2 - it.y) < 60);
      if (liz && (liz.state === 'stunned' || liz.state === 'dead')) return liz;
      return undefined;
    };

    const isWeaponGrabbable = (it: AiSlugcatItemLike): boolean => {
      if (it.isHeld) return false;
      if (it.isStuck && it.stuckTarget && !isStuckInExtractableLizard(it)) return false;
      return (
        it.type === 'spear' ||
        it.type === 'explosive_spear' ||
        it.type === 'rock' ||
        it.type === 'snowball' ||
        it.type === 'cherrybomb'
      );
    };

    const isEdibleGrabbable = (it: AiSlugcatItemLike): boolean =>
      !it.isHeld &&
      !(it.isStuck && it.stuckTarget) &&
      (it.type === 'berry' || (it.type === 'batfly' && (it.flyAlive === false || (it.flyStunTimer ?? 0) > 0)));

    const measureClearance = (dirSign: number): number => {
      let limit = dirSign < 0 ? cx - 45 : env.width - 45 - cx;
      for (const wb of wallBlockers) {
        if (this.y + this.height > wb.y + 8 && this.y < wb.y + wb.h - 8) {
          if (dirSign < 0 && wb.x + wb.w <= cx + 4) {
            limit = Math.min(limit, cx - (wb.x + wb.w));
          } else if (dirSign > 0 && wb.x >= cx - 4) {
            limit = Math.min(limit, wb.x - cx);
          }
        }
      }
      return Math.max(0, limit);
    };

    // Continue eating smoothly without movement keys cancelling it
    if (this.isEating && hasEdible && (!nearestLiz || nearestLiz.dist > 280)) {
      return { left: false, right: false, up: false, down: false, jump: false, grab: false, throwItem: false, eat: true };
    }

    // Priority 0: Eat held berry/batfly immediately when grounded, safe, and still below maxFood
    if (
      hasEdible &&
      this.foodCount < this.maxFood &&
      this.isGrounded &&
      !this.isClimbing &&
      (!nearestLiz || nearestLiz.dist > 310)
    ) {
      return { left: false, right: false, up: false, down: false, jump: false, grab: false, throwItem: false, eat: true };
    }

    // Priority 1: Combat, Finishing Stunned Lizards (with spear pulling!), or Corner-Safe Retreat
    if (nearestLiz && nearestLiz.dist < 420) {
      const liz = nearestLiz.liz;
      const lCx = liz.x + liz.width / 2;
      const lCy = liz.y + liz.height / 2;
      const isLizStunned = liz.state === 'stunned';
      const isSpearHeld = this.heldItem?.type === 'spear' || this.heldItem?.type === 'explosive_spear';
      const maxThrowYDiff = isSpearHeld ? 68 : 90;
      const hasClearShot = !doesSegmentCrossAnyWall(cx, cy, lCx, lCy, wallBlockers);

      if (hasWeapon) {
        // Predictive lead on lizard velocity + accurate center aim
        const leadFrames = Math.min(10, nearestLiz.dist / 26);
        const aimX = lCx + (liz.vx ?? 0) * leadFrames;
        const aimY = lCy - 2;

        if (
          hasClearShot &&
          Math.abs(lCy - cy) < maxThrowYDiff &&
          nearestLiz.dist < 385 &&
          nearestLiz.dist > 34 &&
          this.throwCooldown <= 0
        ) {
          this.facingRight = aimX >= cx;
          this.pendingAimPos = { x: aimX, y: aimY };
          throwItem = true;
        }

        if (isLizStunned) {
          // Stunned lizard: move into clean firing lane (~115-190px away, same Y) and finish it!
          if (nearestLiz.dist < 95) {
            const awayDir = cx < lCx ? -1 : 1;
            const clearBehind = measureClearance(awayDir);
            if (clearBehind >= 95) {
              targetX = cx + awayDir * 150;
              targetY = lCy;
            } else {
              targetX = Math.max(70, Math.min(env.width - 70, lCx - awayDir * 160));
              targetY = lCy;
            }
          } else {
            const idealDir = cx < lCx ? -1 : 1;
            targetX = Math.max(70, Math.min(env.width - 70, lCx + idealDir * 145));
            targetY = lCy;
          }
        } else if (nearestLiz.dist < 155) {
          // Awake lizard close: back away if room exists, else climb pole or vault OVER it (never freeze in corner!)
          const awayDir = cx < lCx ? -1 : 1;
          const clearBehind = measureClearance(awayDir);
          const climbPole = env.poles.find(
            p => Math.abs(p.x - cx) < 130 && p.yMin < cy - 55 && p.yMax >= feetY - 25
          );
          if (clearBehind >= 120) {
            targetX = cx + awayDir * 220;
            targetY = cy;
          } else if (climbPole) {
            targetX = climbPole.x;
            targetY = Math.max(climbPole.yMin + 24, cy - 150);
          } else {
            // Cornered: vault over the lizard toward open space!
            targetX = Math.max(80, Math.min(env.width - 80, lCx - awayDir * 250));
            targetY = Math.max(70, cy - 110);
            if (nearestLiz.dist < 135 && this.isGrounded && this.jumpCooldown <= 0) {
              forceVaultJump = true;
            }
          }
        } else {
          // Move into clear line-of-sight / elevation of the lizard
          targetX = lCx;
          targetY = lCy;
        }
      } else {
        // Unarmed near lizard!
        // 1) Priority: Spear stuck in the stunned (or dead) lizard -> rush in, pull it out, throw again!
        const stuckOnStunned = itemsInRoom
          .filter(it => !it.isHeld && (it.type === 'spear' || it.type === 'explosive_spear'))
          .map(it => ({ it, stuckLiz: isStuckInExtractableLizard(it), d: Math.hypot(cx - it.x, cy - it.y) }))
          .filter(x => !!x.stuckLiz && x.d < 420)
          .sort((a, b) => a.d - b.d)[0];

        // 2) Any loose safe weapon nearby (if lizard is stunned, allow grabbing weapons even right next to it!)
        const looseWeapon = itemsInRoom
          .filter(it => {
            if (!isWeaponGrabbable(it)) return false;
            if (isLizStunned) return true;
            const dFromLiz = Math.hypot(it.x - lCx, it.y - lCy);
            const dFromMe = Math.hypot(it.x - cx, it.y - cy);
            return dFromLiz > 85 || nearestLiz.dist > 140 || dFromMe < dFromLiz * 0.78;
          })
          .map(it => ({ it, d: Math.hypot(cx - it.x, cy - it.y) }))
          .sort((a, b) => a.d - b.d)[0];

        if (stuckOnStunned) {
          targetX = stuckOnStunned.it.x;
          targetY = stuckOnStunned.it.y;
          if (stuckOnStunned.d < 48) grab = true;
        } else if (looseWeapon && looseWeapon.d < (isLizStunned ? 380 : 280) && (isLizStunned || nearestLiz.dist > 78)) {
          targetX = looseWeapon.it.x;
          targetY = looseWeapon.it.y;
          if (looseWeapon.d < 44) grab = true;
        } else if (isLizStunned) {
          // Stunned lizard nearby and zero weapons around: give a small safety buffer and resume lifecycle
          const awayDir = cx < lCx ? -1 : 1;
          targetX = measureClearance(awayDir) >= 100 ? cx + awayDir * 140 : lCx - awayDir * 160;
          targetY = cy;
        } else {
          // Flee from awake lizard! Prefer escape pipe, sprint clear, climb pole, or vault over lizard if cornered
          const escapeCandidates: Array<{ id: string; x: number; y: number; dist: number; lizDist: number }> = [];
          for (const p of env.transitPipes) {
            if (p.isDenPipe) continue;
            if (p.isShelterPipe && !wantsShelter) continue;
            escapeCandidates.push({
              id: p.id,
              x: p.startX,
              y: p.startY,
              dist: Math.hypot(cx - p.startX, cy - p.startY),
              lizDist: Math.hypot(lCx - p.startX, lCy - p.startY),
            });
            if (!p.targetLocationId) {
              escapeCandidates.push({
                id: p.id,
                x: p.endX,
                y: p.endY,
                dist: Math.hypot(cx - p.endX, cy - p.endY),
                lizDist: Math.hypot(lCx - p.endX, lCy - p.endY),
              });
            }
          }
          const bestEscape = escapeCandidates
            .filter(c => c.lizDist > 75 && (c.dist < c.lizDist || Math.sign(c.x - cx) !== Math.sign(lCx - cx)))
            .sort((a, b) => a.dist - b.dist)[0];

          if (bestEscape && this.pipeCooldown <= 0 && nearestLiz.dist < 320 && bestEscape.dist < 360) {
            targetX = bestEscape.x;
            targetY = bestEscape.y;
            this.patrolPipeId = bestEscape.id;
            this.patrolTargetX = bestEscape.x;
            this.patrolTargetY = bestEscape.y;
            this.patrolTimer = Math.max(this.patrolTimer, 8.0);
          } else {
            const awayDir = cx < lCx ? -1 : 1;
            const clearBehind = measureClearance(awayDir);
            const climbPole = env.poles.find(
              p => Math.abs(p.x - cx) < 160 && p.yMin < cy - 60 && p.yMax >= feetY - 25
            );
            if (clearBehind >= 135) {
              targetX = cx + awayDir * 280;
              targetY = Math.max(70, cy - 30);
            } else if (climbPole) {
              targetX = climbPole.x;
              targetY = Math.max(climbPole.yMin + 24, cy - 170);
            } else {
              targetX = Math.max(80, Math.min(env.width - 80, lCx - awayDir * 270));
              targetY = Math.max(70, cy - 120);
              if (nearestLiz.dist < 145 && this.isGrounded && this.jumpCooldown <= 0) {
                forceVaultJump = true;
              }
            }
          }
        }
      }
    } else if (cycleContext?.isShelterRoom) {
      // Inside a Shelter Room!
      if (wantsShelter) {
        // Fed or urgent rain/low time: settle down and sleep in shelter!
        const bedX = 290;
        const bedY = 320;
        targetX = bedX;
        targetY = bedY;
        this.patrolPipeId = null;
        if (Math.abs(cx - bedX) < 55 && Math.abs(cy - bedY) < 60 && this.isGrounded && !this.isClimbing) {
          this.shouldSleepNow = true;
          return { left: false, right: false, up: false, down: false, jump: false, grab: false, throwItem: false, eat: false };
        }
      } else {
        // Hungry at start of cycle: eat any berry in shelter if close, otherwise immediately crawl out into Outskirts!
        const shelterFood = itemsInRoom
          .filter(isEdibleGrabbable)
          .map(it => ({ it, d: Math.hypot(cx - it.x, cy - it.y) }))
          .sort((a, b) => a.d - b.d)[0];

        if (shelterFood && shelterFood.d < 170) {
          targetX = shelterFood.it.x;
          targetY = shelterFood.it.y;
          if (shelterFood.d < 44) grab = true;
        } else {
          const exitPipe = env.transitPipes.find(p => !p.isDenPipe);
          if (exitPipe) {
            targetX = exitPipe.startX;
            targetY = exitPipe.startY;
            this.patrolPipeId = exitPipe.id;
            this.patrolTargetX = exitPipe.startX;
            this.patrolTargetY = exitPipe.startY;
            this.patrolTimer = 10.0;
          }
        }
      }
    } else if (isArenaCombat) {
      // New Year Snowball Arena Free-for-All Combat AI (Player vs Bots & Bots vs Bots)
      const livingOpponents = (arenaCombatContext?.opponents || [])
        .filter(o => o.id !== this.id && o.state !== 'dead' && Number.isFinite(o.x) && Number.isFinite(o.y))
        .map(o => {
          const ow = Number.isFinite(o.width) ? (o.width as number) : 24;
          const oh = Number.isFinite(o.height) ? (o.height as number) : 38;
          const ox = o.x + ow / 2;
          const oy = o.y + oh / 2;
          return {
            opp: o,
            ox,
            oy,
            dist: Math.hypot(cx - ox, cy - oy),
          };
        })
        .sort((a, b) => a.dist - b.dist);

      const nearestOpp = livingOpponents[0];
      const availableWeapons = itemsInRoom
        .filter(it => !it.isAirborne && isWeaponGrabbable(it))
        .map(it => ({ it, d: Math.hypot(cx - it.x, cy - it.y) }))
        .sort((a, b) => a.d - b.d);

      if (!hasWeapon) {
        const nearestSnowball = availableWeapons[0];
        if (nearestOpp && nearestOpp.dist < 105 && (!nearestSnowball || nearestSnowball.d > 110)) {
          // Evade opponent while unarmed
          const awayDir = cx < nearestOpp.ox ? -1 : 1;
          const clearBehind = measureClearance(awayDir);
          if (clearBehind >= 110) {
            targetX = cx + awayDir * 240;
            targetY = Math.max(120, cy - 40);
          } else {
            targetX = Math.max(90, Math.min(env.width - 90, nearestOpp.ox - awayDir * 240));
            targetY = Math.max(120, cy - 120);
            if (this.isGrounded && this.jumpCooldown <= 0) forceVaultJump = true;
          }
        } else if (nearestSnowball) {
          this.patrolPipeId = null;
          targetX = nearestSnowball.it.x;
          targetY = nearestSnowball.it.y;
          if (nearestSnowball.d < 48) grab = true;
        } else {
          // Roam arena platforms until snowballs respawn
          this.patrolTimer -= delta;
          if (this.patrolTimer <= 0 || Math.hypot(cx - this.patrolTargetX, cy - this.patrolTargetY) < 42) {
            const plats = env.platforms.filter(p => p.type !== 'wall' && p.w >= 90 && p.y > 120);
            if (plats.length > 0) {
              const plat = plats[Math.floor(Math.random() * plats.length)];
              this.patrolTargetX = plat.x + 30 + Math.random() * Math.max(10, plat.w - 60);
              this.patrolTargetY = plat.y - 20;
              this.patrolTimer = 3.2 + Math.random() * 2.5;
            }
          }
          targetX = this.patrolTargetX;
          targetY = this.patrolTargetY;
        }
      } else if (nearestOpp) {
        const isSnowballHeld = this.heldItem?.type === 'snowball';
        const hasClearShot = !doesSegmentCrossAnyWall(cx, cy, nearestOpp.ox, nearestOpp.oy, wallBlockers);
        const yDiff = Math.abs(nearestOpp.oy - cy);

        if (isSnowballHeld) {
          // Bots throw snowballs purely left or right like the player — wait for horizontal alignment
          if (
            hasClearShot &&
            yDiff < 34 &&
            nearestOpp.dist < 460 &&
            nearestOpp.dist > 24 &&
            this.throwCooldown <= 0
          ) {
            this.facingRight = nearestOpp.ox >= cx;
            this.pendingAimPos = null;
            throwItem = true;
          }
        } else {
          const leadFrames = Math.min(12, nearestOpp.dist / 16);
          const aimX = nearestOpp.ox + (nearestOpp.opp.vx ?? 0) * leadFrames;
          const aimY = nearestOpp.oy - 4;
          if (
            hasClearShot &&
            yDiff < 175 &&
            nearestOpp.dist < 460 &&
            nearestOpp.dist > 24 &&
            this.throwCooldown <= 0
          ) {
            this.facingRight = aimX >= cx;
            this.pendingAimPos = { x: aimX, y: aimY };
            throwItem = true;
          }
        }

        if (nearestOpp.opp.state === 'stunned') {
          // Close into clean finish-off distance (~110-180px)
          const idealDir = cx < nearestOpp.ox ? -1 : 1;
          targetX = Math.max(90, Math.min(env.width - 90, nearestOpp.ox + idealDir * 140));
          targetY = nearestOpp.oy;
        } else if (nearestOpp.dist < 105) {
          const awayDir = cx < nearestOpp.ox ? -1 : 1;
          const clearBehind = measureClearance(awayDir);
          targetX = clearBehind >= 100 ? cx + awayDir * 170 : Math.max(90, Math.min(env.width - 90, nearestOpp.ox - awayDir * 180));
          targetY = Math.max(120, cy - 30);
        } else if (nearestOpp.dist > 280) {
          // Approach directly to opponent's platform position so graph pathfinding finds a valid platform node
          targetX = nearestOpp.ox;
          targetY = nearestOpp.oy;
        } else {
          const approachDir = cx < nearestOpp.ox ? -1 : 1;
          targetX = Math.max(90, Math.min(env.width - 90, nearestOpp.ox + approachDir * 185));
          targetY = nearestOpp.oy;
        }
      } else {
        // No living opponents right now — stay mobile on arena
        this.patrolTimer -= delta;
        if (this.patrolTimer <= 0 || Math.hypot(cx - this.patrolTargetX, cy - this.patrolTargetY) < 42) {
          const plats = env.platforms.filter(p => p.type !== 'wall' && p.w >= 90 && p.y > 120);
          if (plats.length > 0) {
            const plat = plats[Math.floor(Math.random() * plats.length)];
            this.patrolTargetX = plat.x + 30 + Math.random() * Math.max(10, plat.w - 60);
            this.patrolTargetY = plat.y - 20;
            this.patrolTimer = 3.5 + Math.random() * 2.5;
          }
        }
        targetX = this.patrolTargetX;
        targetY = this.patrolTargetY;
      }
    } else {
      // Hysteresis for lantern warming: start warming below 42% and keep warming until 92% (don't ping-pong!)
      if (!sdColdContext?.isSnowValley || this.coldImmune || sdColdContext.heatSources.length === 0 || this.warmth >= 92) {
        this.isWarmingAtLantern = false;
        this.activeHeatSourceId = null;
      } else if (this.warmth < 42) {
        this.isWarmingAtLantern = true;
      }

      if (
        this.isWarmingAtLantern &&
        sdColdContext?.isSnowValley &&
        sdColdContext.heatSources.length > 0 &&
        (!nearestLiz || nearestLiz.dist > 220)
      ) {
        // Prefer staying on current lantern until warm >= 92%
        const lockedHeat = this.activeHeatSourceId
          ? sdColdContext.heatSources.find(hs => hs.id === this.activeHeatSourceId)
          : undefined;
        const chosenHeat = lockedHeat
          ? { hs: lockedHeat, d: Math.hypot(cx - lockedHeat.x, cy - lockedHeat.y) }
          : sdColdContext.heatSources
              .map(hs => ({ hs, d: Math.hypot(cx - hs.x, cy - hs.y) }))
              .sort((a, b) => a.d - b.d)[0];

        if (chosenHeat) {
          this.activeHeatSourceId = chosenHeat.hs.id;
          this.patrolPipeId = null;
          const cozyDist = Math.min(72, (chosenHeat.hs.radius ?? 185) * 0.42);
          if (this.isGrounded && chosenHeat.d <= cozyDist && Math.abs(cx - chosenHeat.hs.x) <= 58) {
            // Already standing comfortably inside the lantern's warm core — hold steady and warm up!
            this.activeWaypoint = null;
            return { left: false, right: false, up: false, down: false, jump: false, grab: false, throwItem: false, eat: false };
          }
          targetX = chosenHeat.hs.x;
          targetY = chosenHeat.hs.y + 18;
        }
      } else if (wantsShelter) {
      // Priority 2 (when fed or cycle ending/raining): Return room-by-room to nearest Shelter!
      const shelterPipeInRoom = env.transitPipes.find(
        p => (p.isShelterPipe || p.targetLocationId?.startsWith('shelter-')) && !p.isDenPipe
      );
      if (shelterPipeInRoom) {
        targetX = shelterPipeInRoom.startX;
        targetY = shelterPipeInRoom.startY;
        this.patrolPipeId = shelterPipeInRoom.id;
        this.patrolTargetX = shelterPipeInRoom.startX;
        this.patrolTargetY = shelterPipeInRoom.startY;
        this.patrolTimer = 14.0;
      } else {
        const nextRoomId = findNextRoomTowardShelter(env.roomId);
        const routePipe = nextRoomId
          ? env.transitPipes.find(p => p.targetLocationId === nextRoomId && !p.isDenPipe)
          : undefined;
        if (routePipe) {
          targetX = routePipe.startX;
          targetY = routePipe.startY;
          this.patrolPipeId = routePipe.id;
          this.patrolTargetX = routePipe.startX;
          this.patrolTargetY = routePipe.startY;
          this.patrolTimer = 14.0;
        }
      }
    } else {
      // Priority 3: Hungry & Safe -> Forage food across the whole room, pick up weapons, or travel to new rooms
      const committedNearPipe =
        !!this.patrolPipeId && Math.hypot(cx - this.patrolTargetX, cy - this.patrolTargetY) < 160;

      const bestFood = itemsInRoom
        .filter(isEdibleGrabbable)
        .map(it => ({ it, d: Math.hypot(cx - it.x, cy - it.y) }))
        .sort((a, b) => a.d - b.d)[0];

      const bestWeapon = itemsInRoom
        .filter(isWeaponGrabbable)
        .map(it => ({ it, d: Math.hypot(cx - it.x, cy - it.y) }))
        .sort((a, b) => a.d - b.d)[0];

      if (!committedNearPipe && bestFood && (!this.heldItem || (hasWeapon && bestFood.d < 290))) {
        // Seek berries/batflies across the room; if holding a weapon, walk close and swap for the food!
        this.patrolPipeId = null;
        targetX = bestFood.it.x;
        targetY = bestFood.it.y;
        if (bestFood.d < 46) grab = true;
      } else if (!this.heldItem && !committedNearPipe && bestWeapon && bestWeapon.d < 280) {
        this.patrolPipeId = null;
        targetX = bestWeapon.it.x;
        targetY = bestWeapon.it.y;
        if (bestWeapon.d < 46) grab = true;
      } else {
        this.patrolTimer -= delta;
        const reachedSpot = !this.patrolPipeId && Math.hypot(cx - this.patrolTargetX, cy - this.patrolTargetY) < 38;
        const hasFoodLeft = !!bestFood;
        const wantChangeRoom = !hasFoodLeft && this.pipeCooldown <= 0 && (this.patrolTimer <= 0 || reachedSpot || Math.random() < 0.015);

        if (this.patrolTimer <= 0 || reachedSpot || wantChangeRoom) {
          this.patrolPipeId = null;
          const interPipes = env.transitPipes.filter(p => !!p.targetLocationId && !p.isShelterPipe && !p.isDenPipe);
          const allNavPipes = env.transitPipes.filter(p => !p.isShelterPipe && !p.isDenPipe);
          const leaveRoomProb = !hasFoodLeft ? 0.85 : 0.35;

          if (allNavPipes.length > 0 && this.pipeCooldown <= 0 && Math.random() < leaveRoomProb) {
            const pool = (!hasFoodLeft && interPipes.length > 0) ? interPipes : allNavPipes;
            const p = pool[Math.floor(Math.random() * pool.length)];
            const useEndMouth = !p.targetLocationId && Math.random() < 0.5;
            this.patrolTargetX = useEndMouth ? p.endX : p.startX;
            this.patrolTargetY = useEndMouth ? p.endY : p.startY;
            this.patrolPipeId = p.id;
            this.patrolTimer = 14.0;
          } else {
            const plats = env.platforms.filter(p => p.type !== 'wall' && p.w >= 70 && p.y > 40);
            if (plats.length > 0) {
              const plat = plats[Math.floor(Math.random() * plats.length)];
              this.patrolTargetX = plat.x + 25 + Math.random() * Math.max(10, plat.w - 50);
              this.patrolTargetY = plat.y - 20;
              this.patrolTimer = 4.5 + Math.random() * 3.5;
            } else {
              this.patrolTargetX = 80 + Math.random() * Math.max(100, env.width - 160);
              this.patrolTargetY = cy;
              this.patrolTimer = 4.0;
            }
          }
        }
        targetX = this.patrolTargetX;
        targetY = this.patrolTargetY;
      }
      }
    }

    if (!Number.isFinite(targetX)) targetX = cx;
    if (!Number.isFinite(targetY)) targetY = cy;

    // Resolve graph waypoint
    this.pathRecalcTimer -= delta;
    const directDist = Math.hypot(targetX - cx, targetY - cy);
    const currentPole = this.isClimbing
      ? env.poles.find(
          p =>
            Math.abs(cx - p.x) < 28 &&
            feetY >= p.yMin - 26 &&
            this.y <= p.yMax + 14
        ) ?? null
      : null;

    // Only advance past an upward pole waypoint once Slugcat's FEET have actually climbed high enough!
    const waypointReached = (() => {
      if (!this.activeWaypoint) return false;
      const wp = this.activeWaypoint;
      const distWp = Math.hypot(cx - wp.x, cy - wp.y);
      if (wp.kind === 'pipe' && wp.pipeId && this.pipeCooldown <= 0) {
        return false;
      }
      if (wp.kind === 'pole') {
        if (Math.abs(cx - wp.x) > 20) return false;
        const targetFloorY = wp.y + 16;
        if (wp.y < cy - 6 || targetY < cy - 12) {
          return feetY <= targetFloorY - 2;
        }
        return Math.abs(feetY - targetFloorY) < 16 || Math.abs(cy - wp.y) < 18;
      }
      return distWp < 22;
    })();

    const midX = (cx + targetX) * 0.5;
    const hasDirectFloor =
      Math.abs(targetX - cx) <= 55 ||
      env.platforms.some(
        p =>
          p.type !== 'wall' &&
          p.type !== 'shelter' &&
          midX >= p.x - 4 &&
          midX <= p.x + p.w + 4 &&
          Math.abs(p.y - feetY) <= 32
      );
    const hasClearDirectPath =
      directDist < 120 &&
      Math.abs(targetY - cy) < 30 &&
      !this.patrolPipeId &&
      !this.activeWaypoint?.pipeId &&
      !this.isClimbing &&
      hasDirectFloor &&
      !doesSegmentCrossAnyWall(cx, cy, targetX, targetY, wallBlockers);

    if (hasClearDirectPath) {
      this.activeWaypoint = null;
    } else if (
      this.pathRecalcTimer <= 0 ||
      !this.activeWaypoint ||
      Math.hypot(targetX - this.cachedTargetX, targetY - this.cachedTargetY) > 65 ||
      waypointReached
    ) {
      this.pathRecalcTimer = 0.22;
      this.cachedTargetX = targetX;
      this.cachedTargetY = targetY;
      this.activeWaypoint = findNextGraphWaypoint(
        env.roomId,
        cx,
        cy,
        targetX,
        targetY,
        env.platforms,
        env.poles,
        env.transitPipes,
        { allowShortcutPipes: this.pipeCooldown <= 0 }
      );
    }

    const steerX = this.activeWaypoint ? this.activeWaypoint.x : targetX;
    const steerY = this.activeWaypoint ? this.activeWaypoint.y : targetY;
    const dx = steerX - cx;
    const dy = steerY - cy;

    if (Math.abs(this.x - this.lastX) < 0.6 && Math.abs(this.y - this.lastY) < 0.6 && Math.hypot(dx, dy) > 14) {
      this.stuckTimer += delta;
    } else {
      this.stuckTimer = 0;
    }
    this.lastX = this.x;
    this.lastY = this.y;

    let left = dx < -10;
    let right = dx > 10;
    let up = false;
    let down = false;
    let jump = forceVaultJump;

    if (this.isClimbing && currentPole) {
      const onWaypointPole =
        !!this.activeWaypoint?.poleX && Math.abs(this.activeWaypoint.poleX - currentPole.x) < 22;
      const climbGoalY = (this.activeWaypoint ? steerY : targetY) + 16;
      const poleMaxTopReached = this.y <= currentPole.yMin - (this.height - 8);
      const poleBottomReached = feetY >= currentPole.yMax - 4;
      const goingUp = this.activeWaypoint ? steerY < cy - 10 : targetY < feetY - 22;
      const goingDown =
        !goingUp &&
        (this.activeWaypoint ? steerY > cy + 14 : targetY > feetY + 14 || (onWaypointPole && targetY > cy + 18));

      if (goingUp && !poleMaxTopReached && feetY > climbGoalY - 2) {
        up = true;
        left = false;
        right = false;
        if (onWaypointPole && Math.abs(steerY - cy) <= 22) {
          this.pathRecalcTimer = 0;
        }
      } else if (goingDown && !poleBottomReached && feetY < climbGoalY - 2) {
        down = true;
        left = false;
        right = false;
        if (onWaypointPole && Math.abs(steerY - cy) <= 22) {
          this.pathRecalcTimer = 0;
        }
      } else if (onWaypointPole && targetY > feetY + 24 && !poleBottomReached) {
        // Still heading down this same pole toward lower target — keep climbing down and refresh waypoint
        down = true;
        left = false;
        right = false;
        this.pathRecalcTimer = 0;
      } else if (onWaypointPole && targetY < cy - 28 && !poleMaxTopReached) {
        // Still heading up this same pole toward higher target — keep climbing up and refresh waypoint
        up = true;
        left = false;
        right = false;
        this.pathRecalcTimer = 0;
      } else {
        const horizDiff = Math.abs(dx) > 12 ? dx : (targetX - cx);
        const dirSign = horizDiff >= 0 ? 1 : -1;
        left = dirSign < 0;
        right = dirSign > 0;
        this.facingRight = dirSign > 0;

        const dismountX = cx + dirSign * 22;
        const hasFloorUnder = env.platforms.some(
          p =>
            p.type !== 'wall' &&
            p.type !== 'shelter' &&
            dismountX >= p.x - 10 &&
            dismountX <= p.x + p.w + 10 &&
            p.y >= feetY - 12 &&
            p.y <= feetY + 46
        );
        const needsVaultJump =
          (poleMaxTopReached && targetY < feetY - 12) ||
          targetY < feetY - 26 ||
          !hasFloorUnder ||
          this.poleStallTimer > 0.35;
        if (needsVaultJump) {
          jump = true;
        }
      }

      if (!up && !down && !left && !right && !jump) {
        this.poleStallTimer += delta;
        if (this.poleStallTimer > 0.25) {
          jump = true;
          left = targetX < cx;
          right = !left;
          this.poleStallTimer = 0;
        }
      } else {
        this.poleStallTimer = 0;
      }
    } else {
      this.poleStallTimer = 0;
      const waypointAllowsPoleGrab = !this.activeWaypoint || this.activeWaypoint.kind === 'pole';
      up = waypointAllowsPoleGrab && (this.activeWaypoint?.kind === 'pole' || Math.abs(dy) > 36) && dy < -14;
      down = waypointAllowsPoleGrab && (this.activeWaypoint?.kind === 'pole' || Math.abs(dy) > 36) && dy > 22;

      let obstacleOrGapJump = false;
      if (this.isGrounded && this.jumpCooldown <= 0) {
        const dir = right ? 1 : left ? -1 : 0;
        if (dir !== 0) {
          const probeX = cx + dir * 24;
          const hasFloorAhead = env.platforms.some(
            p => probeX >= p.x && probeX <= p.x + p.w && Math.abs(p.y - feetY) <= 28
          );
          const hasStepUpAhead = env.platforms.some(
            p =>
              p.type !== 'wall' &&
              p.type !== 'shelter' &&
              probeX >= p.x - 6 &&
              probeX <= p.x + p.w + 6 &&
              p.y < feetY - 8 &&
              feetY - p.y <= 92
          );
          if ((!hasFloorAhead && dy <= 24) || hasStepUpAhead) {
            obstacleOrGapJump = true;
          }
        }
      }

      const nearPlannedPipeSameLevel =
        !!this.patrolPipeId &&
        Math.hypot(cx - this.patrolTargetX, cy - this.patrolTargetY) < 90 &&
        Math.abs(this.patrolTargetY - cy) < 42;

      jump =
        forceVaultJump ||
        (!nearPlannedPipeSameLevel &&
          this.isGrounded &&
          this.jumpCooldown <= 0 &&
          (this.stuckTimer > 0.32 ||
            obstacleOrGapJump ||
            (this.activeWaypoint?.kind === 'jump' && dy < -10) ||
            (dy < -28 && !up)));
    }

    if (this.stuckTimer > 1.05) {
      this.stuckTimer = 0;
      this.poleStallTimer = 0;
      this.activeWaypoint = null;
      this.pathRecalcTimer = 0;
      this.patrolPipeId = null;
      if (this.isClimbing) {
        this.isClimbing = false;
        this.poleDismountCooldown = 0.5;
        this.lastPoleX = currentPole?.x ?? cx;
        this.vy = -7.6;
        this.vx = (targetX >= cx ? 1 : -1) * 4.8;
      } else {
        const plats = env.platforms.filter(p => p.type !== 'wall' && p.type !== 'shelter' && p.w >= 70 && p.y > 55);
        if (plats.length > 0) {
          const plat = plats[Math.floor(Math.random() * plats.length)];
          this.patrolTargetX = plat.x + 25 + Math.random() * Math.max(10, plat.w - 50);
          this.patrolTargetY = plat.y - 20;
          this.patrolTimer = 4.5;
        } else {
          this.patrolTargetX = Math.max(60, Math.min(env.width - 60, cx + (Math.random() < 0.5 ? -260 : 260)));
        }
      }
    }

    return { left, right, up, down, jump, grab, throwItem, eat: false };
  }
}
