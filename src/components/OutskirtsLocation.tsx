import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft, Sparkles, Volume2, VolumeX, Zap, Heart, 
  Skull, RotateCcw, AlertTriangle, Activity, X, 
  Sword, CircleDot, User, PlusCircle, Trash2, Crosshair,
  ZoomIn, ZoomOut, Gamepad2, Eye, EyeOff, Maximize2, Minimize2,
  Map as MapIcon, Compass, Globe, Users, Clock, Wifi, Settings,
  Shield, Home, Lock, Unlock, CloudRain, Layers, Moon, Snowflake, Flame
} from 'lucide-react';
import { soundEngine } from './RainWorldSynth';
import { musicManager } from '../audio/MusicManager';
import { PinkLizard, LizardDen } from '../entities/PinkLizard';
import { AiSlugcat } from '../entities/AiSlugcat';
import { webRTCManager } from '../network/WebRTCManager';
import { distributedSimulation } from '../network/DistributedSimulation';
import { RemotePlayer, NetworkPacket } from '../network/types';
import { 
  CustomLocationData, EditorTransitPipe, PlatformType, 
  PlayerSaveData, DEFAULT_PLAYER_SAVE, BUILTIN_LOCATIONS,
  DEFAULT_OUTSKIRTS_LOCATION, SHELTER_OUTSKIRTS_LOCATION, NEW_YEAR_ARENA_LOCATION,
  GATE_SU_SD_LOCATION,
  getLocationById, getLocationFloorY, resolveSafeSpawn, resolveSafeLizardSpawn,
  findNextRoomTowardDen, getRegionByLocationId, getLocationsForRegion,
  RegionId, HeatSource, GateConfig,
  SlugcatCharacterId, SLUGCAT_CHARACTERS, roundToOneDecimal,
  ItemType, WeaponItemType, NewYearModeType, ShelterPearlSave, MAX_KARMA
} from '../types';
import { APP_VERSION, compareVersions } from '../version';
import SettingsModal from './SettingsModal';
import KarmaSymbol, { getKarmaLabel } from './KarmaSymbol';
import { useGameSettings, formatKeyCode, KeyBindings, GameSettings } from '../settings';
import { t, t as tr } from '../i18n';
import RoomMiniMapSvg, {
  RoomMapItemMarker,
  RoomMapLizardMarker,
  RoomMapSlugcatMarker,
} from './RoomMiniMapSvg';

interface OutskirtsLocationProps {
  onBack: () => void;
  isSoundMuted: boolean;
  toggleSound: () => void;
  customLocation?: CustomLocationData;
  characterId?: SlugcatCharacterId;
  safariMode?: boolean;
  newYearMode?: NewYearModeType;
}

export const getRandomCycleSeconds = (region: RegionId = 'SU'): number => {
  if (region === 'SD') {
    // ~8% chance of very rare 1000 seconds in Snow Valley (SD)
    if (Math.random() < 0.08) {
      return 1000;
    }
    // Randomized between 380s and 620s strictly for Snow Valley (SD)
    return 380 + Math.floor(Math.random() * (620 - 380 + 1));
  }
  // Outskirts (SU): ~8% chance of very rare 12 minutes (720 seconds)
  if (Math.random() < 0.08) {
    return 12 * 60;
  }
  // Otherwise randomized between 3 minutes (180s) and 7 minutes (420s)
  return 180 + Math.floor(Math.random() * (420 - 180 + 1));
};

const CANVAS_WIDTH = 1000;
const CANVAS_HEIGHT = 580;

export type SlugcatState = 'normal' | 'stunned' | 'dead' | 'sleeping';
export type { ItemType };

interface Platform {
  x: number;
  y: number;
  w: number;
  h: number;
  type: PlatformType;
  label?: string;
}

interface ClimbPole {
  x: number;
  yMin: number;
  yMax: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  color: string;
}

interface WormGrass {
  x: number;
  height: number;
  phase: number;
  swaySpeed: number;
}

export interface WorldItem {
  id: string;
  type: ItemType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  isHeld: boolean;
  heldBy?: 'player' | 'npc' | string;
  isStuck: boolean;
  stuckTarget?: 'player' | 'npc' | string;
  stuckOffsetX?: number;
  stuckOffsetY?: number;
  stuckAngle?: number;
  stuckWallNormal?: number; // -1 pointing left out of wall, 1 pointing right out of wall
  isAirborne: boolean; // Thrown and active for collision
  thrownBy?: 'player' | 'npc' | string;
  stuckLizardId?: string;
  sleeping?: boolean; // Resting on floor/platform, physics calculations paused
  pearlVariant?: number; // 0: White, 1: Cyan Data, 2: Pink, 3: Gold
  explosiveArmed?: boolean;
  fuseTimer?: number;
  cherryPopCount?: number;
  flyAlive?: boolean;
  flyStunTimer?: number;
  wingPhase?: number;
  flyTargetVx?: number;
  flyTargetVy?: number;
  flyDecisionTimer?: number;
}

interface SlugcatSkeleton {
  head: { x: number; y: number; vx: number; vy: number };
  chest: { x: number; y: number; vx: number; vy: number };
  hips: { x: number; y: number; vx: number; vy: number };
  tail: Array<{ x: number; y: number }>;
}

interface DebugTelemetry {
  // Player
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
  isGrounded: boolean;
  isClimbing: boolean;
  crouching: boolean;
  facingRight: boolean;
  state: SlugcatState;
  hp: number;
  maxHp: number;
  stunTimer: number;
  heldItem: ItemType | null;

  // NPC
  npcState: SlugcatState;
  npcHp: number;
  npcMaxHp: number;
  npcStunTimer: number;
  npcX: number;
  npcY: number;
  roomLizards: Array<{ id: string; x: number; y: number }>;

  // World Items & Metrics
  spearsCount: number;
  rocksCount: number;
  berriesCount: number;
  pearlsCount: number;
  batfliesCount: number;
  foodCount: number;
  isEating: boolean;
  eatingProgress: number;
  fps: number;
  particles: number;
}

export interface LizardStoreEntry {
  id: string;
  roomId: string;
  lizard: PinkLizard;
}

export default function OutskirtsLocation({
  onBack,
  isSoundMuted,
  toggleSound,
  customLocation,
  characterId = 'survivor',
  safariMode = false,
  newYearMode = 'none'
}: OutskirtsLocationProps) {
  const safariModeRef = useRef<boolean>(safariMode);
  safariModeRef.current = safariMode;
  const newYearModeRef = useRef<NewYearModeType>(newYearMode);
  newYearModeRef.current = newYearMode;
  const isNewYearArena = newYearMode !== 'none';
  const settings = useGameSettings();
  const lang = settings.language;
  const settingsRef = useRef<GameSettings>(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const isSettingsOpenRef = useRef(false);
  const resetControlsActionRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    isSettingsOpenRef.current = showSettingsModal;
    if (showSettingsModal) {
      resetControlsActionRef.current?.();
    }
  }, [showSettingsModal]);

  const charConfig = SLUGCAT_CHARACTERS[characterId] || SLUGCAT_CHARACTERS.survivor;
  const charConfigRef = useRef(charConfig);
  charConfigRef.current = charConfig;
  useEffect(() => {
    charConfigRef.current = charConfig;
    webRTCManager.setLocalCharacter(charConfig.id);
  }, [charConfig]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  
  // Controls state
  const [controls, setControls] = useState({
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
  });

  const controlsRef = useRef({
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
  });

  // Notifications and actions
  const [playerRespawnLeft, setPlayerRespawnLeft] = useState<number | null>(null);
  const [newYearScore, setNewYearScore] = useState<{ kills: number; falls: number }>({ kills: 0, falls: 0 });
  const setLastAction = (_msg: string) => {};

  // Sync music mute state with global sound toggle
  useEffect(() => {
    musicManager.setMuted(isSoundMuted);
  }, [isSoundMuted]);

  const isExitingRef = useRef(false);

  // Start exploration in-game music on location enter (App.tsx handles menu music on exit)
  useEffect(() => {
    isExitingRef.current = false;
    musicManager.playCategory('game');
  }, []);

  // Fullscreen container and state ("Також додай кнопку яка открива гру на повний екран")
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const isFs = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      );
      setIsFullscreen(isFs);
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      const isFs = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement
      );

      if (!isFs) {
        const target = containerRef.current || document.documentElement;
        if (target.requestFullscreen) {
          await target.requestFullscreen();
        } else if ((target as any).webkitRequestFullscreen) {
          await (target as any).webkitRequestFullscreen();
        } else if ((target as any).mozRequestFullScreen) {
          await (target as any).mozRequestFullScreen();
        }
      } else {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        } else if ((document as any).mozCancelFullScreen) {
          await (document as any).mozCancelFullScreen();
        }
      }
    } catch (err) {
      console.warn('Fullscreen request failed:', err);
    }
  };

  const [telemetry, setTelemetry] = useState<DebugTelemetry>({
    x: 200,
    y: 400,
    vx: 0,
    vy: 0,
    speed: 0,
    isGrounded: false,
    isClimbing: false,
    crouching: false,
    facingRight: true,
    state: 'normal',
    hp: charConfig.maxHp,
    maxHp: charConfig.maxHp,
    stunTimer: 0, // Hidden stun timer
    heldItem: null,

    npcState: 'normal',
    npcHp: 3, // Hidden NPC HP (3 HP)
    npcMaxHp: 3,
    npcStunTimer: 0, // Hidden NPC stun timer
    npcX: 620,
    npcY: 520,
    roomLizards: [],

    spearsCount: 1,
    rocksCount: 1,
    berriesCount: 5,
    pearlsCount: 0,
    batfliesCount: 0,
    foodCount: 0,
    isEating: false,
    eatingProgress: 0,
    fps: 60,
    particles: 0,
  });

  // Persistent Player Save Data: "у кожного игрока свій прогрес він сохраняється только після гібернації"
  // "убержки сохраняють і место нахождения такшо після заходу ти появляєся там де сохранился"
  const [playerSave, setPlayerSave] = useState<PlayerSaveData>(() => {
    try {
      const saved = localStorage.getItem('rain_world_player_progress');
      if (saved) {
        const p = JSON.parse(saved);
        return {
          karma: typeof p.karma === 'number' ? Math.min(MAX_KARMA, Math.max(1, p.karma)) : 1,
          maxKarma: MAX_KARMA,
          cycle: typeof p.cycle === 'number' ? Math.max(1, p.cycle) : 1,
          food: typeof p.food === 'number' ? Math.min(7, Math.max(0, p.food)) : 0,
          lastLocationId: p.lastLocationId || 'shelter-outskirts',
          playerSpawnX: typeof p.playerSpawnX === 'number' ? p.playerSpawnX : undefined,
          playerSpawnY: typeof p.playerSpawnY === 'number' ? p.playerSpawnY : undefined,
          hibernated: !!p.hibernated,
          shelterPearls: Array.isArray(p.shelterPearls) ? p.shelterPearls : []
        };
      }
    } catch (e) {
      console.warn('Failed to load player progress:', e);
    }
    return DEFAULT_PLAYER_SAVE;
  });
  const playerSaveRef = useRef<PlayerSaveData>(playerSave);
  useEffect(() => {
    playerSaveRef.current = playerSave;
  }, [playerSave]);

  const isSoundMutedRef = useRef<boolean>(isSoundMuted);
  useEffect(() => {
    isSoundMutedRef.current = isSoundMuted;
  }, [isSoundMuted]);

  // Current active location (supports built-in locations, New Year Arena, and custom editor locations)
  const [currentLocation, setCurrentLocation] = useState<CustomLocationData>(() => {
    if (newYearMode !== 'none') return customLocation || NEW_YEAR_ARENA_LOCATION;
    if (customLocation) return customLocation;
    if (safariMode) return DEFAULT_OUTSKIRTS_LOCATION;
    const targetId = playerSave.lastLocationId || 'shelter-outskirts';
    return getLocationById(targetId) || DEFAULT_OUTSKIRTS_LOCATION;
  });
  const currentLocationRef = useRef<CustomLocationData>(currentLocation);
  const [activeRegion, setActiveRegion] = useState<RegionId>(() => {
    const reg = getRegionByLocationId(currentLocation.id);
    return reg === 'SD' ? 'SD' : 'SU';
  });
  const activeRegionRef = useRef<RegionId>(activeRegion);
  useEffect(() => {
    activeRegionRef.current = activeRegion;
  }, [activeRegion]);
  const [playerWarmth, setPlayerWarmth] = useState<number>(100);
  const transitionToLocationRef = useRef<((
    loc: CustomLocationData,
    spawnX?: number,
    spawnY?: number,
    exitVelocity?: { vx: number; vy: number },
    actionMsg?: string
  ) => void) | null>(null);
  const needsCycleResetRef = useRef<boolean>(false);

  // Safari Mode & Unified World Mini-Map: Observer Target, Possession & Live Room Snapshots
  type SafariTarget = { type: 'lizard' | 'slugcat'; id: string } | null;
  interface SafariRoomSnapshot {
    lizards: RoomMapLizardMarker[];
    slugcats: RoomMapSlugcatMarker[];
    items: RoomMapItemMarker[];
  }
  const aiSlugcatsRef = useRef<Map<string, AiSlugcat>>(new Map());
  const [safariSelected, setSafariSelected] = useState<SafariTarget>(null);
  const safariSelectedRef = useRef<SafariTarget>(null);
  useEffect(() => {
    safariSelectedRef.current = safariSelected;
  }, [safariSelected]);
  const [safariPossessing, setSafariPossessing] = useState<boolean>(false);
  const safariPossessingRef = useRef<boolean>(false);
  useEffect(() => {
    safariPossessingRef.current = safariPossessing;
  }, [safariPossessing]);
  const [showSafariWorldMap, setShowSafariWorldMap] = useState<boolean>(false);
  const showSafariWorldMapRef = useRef<boolean>(false);
  useEffect(() => {
    showSafariWorldMapRef.current = showSafariWorldMap;
  }, [showSafariWorldMap]);
  const [worldMapTab, setWorldMapTab] = useState<'world' | 'room'>('world');
  const [inspectedRoomId, setInspectedRoomId] = useState<string | null>(null);
  const [showHudMiniMap, setShowHudMiniMap] = useState<boolean>(true);
  const showHudMiniMapRef = useRef<boolean>(true);
  useEffect(() => {
    showHudMiniMapRef.current = showHudMiniMap;
  }, [showHudMiniMap]);
  const [hudCameraBox, setHudCameraBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [safariTargetInfo, setSafariTargetInfo] = useState<{
    name: string;
    sublabel: string;
    isDead: boolean;
    heldItem: ItemType | null;
  } | null>(null);
  const [safariWorldSnapshot, setSafariWorldSnapshot] = useState<Record<string, SafariRoomSnapshot>>({});
  const safariActionPulseRef = useRef<{ grab: boolean; throwItem: boolean; eat: boolean }>({
    grab: false,
    throwItem: false,
    eat: false
  });
  const safariActionHoldRef = useRef<{ grab: boolean; throwItem: boolean; eat: boolean }>({
    grab: false,
    throwItem: false,
    eat: false
  });
  const safariCycleTargetRef = useRef<((dir: 1 | -1) => void) | null>(null);
  const safariSelectAtClientPointRef = useRef<((clientX: number, clientY: number) => void) | null>(null);
  const safariSwitchRoomRef = useRef<((loc: CustomLocationData) => void) | null>(null);
  const safariSwitchRegionRef = useRef<((loc: CustomLocationData) => void) | null>(null);
  const safariTogglePossessRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (customLocation) {
      if (transitionToLocationRef.current) {
        transitionToLocationRef.current(customLocation);
      } else {
        currentLocationRef.current = customLocation;
        setCurrentLocation(customLocation);
      }
    }
  }, [customLocation]);

  // Synchronize distributedSimulation.currentRoom with currentLocation.id
  useEffect(() => {
    distributedSimulation.enterRoom(currentLocation.id);
  }, [currentLocation.id]);

  // Food Pips State: Survivor (4+3=7) or Monk (2+4=6)
  const [foodCount, setFoodCount] = useState<number>(() => Math.min(charConfig.maxFood, playerSave.food ?? 0));
  const foodCountRef = useRef<number>(foodCount);
  useEffect(() => {
    foodCountRef.current = foodCount;
  }, [foodCount]);
  const [isEating, setIsEating] = useState<boolean>(false);
  const [eatingProgress, setEatingProgress] = useState<number>(0);
  const [justFilledIndex, setJustFilledIndex] = useState<number | null>(null);

  // Dedicated Shelter Hibernation Chamber state
  const [inShelterChamber, setInShelterChamber] = useState<boolean>(false);
  const inShelterChamberRef = useRef(false);
  useEffect(() => {
    inShelterChamberRef.current = inShelterChamber;
  }, [inShelterChamber]);

  const [isHibernating, setIsHibernating] = useState<boolean>(false);
  const isHibernatingRef = useRef<boolean>(false);
  useEffect(() => {
    isHibernatingRef.current = isHibernating;
  }, [isHibernating]);

  // Cycle items persistence cache across room switches
  const cycleRoomItemsCache = useRef<Map<string, WorldItem[]>>(new Map<string, WorldItem[]>());

  // Cycle world lizards persistence and ambient simulation across rooms
  // "ящери чогось нічого не роблять пока в тій комнаті нема игрока хоча всі комнати должні работать даже єслі нема игрока просто в упрощоном виді"
  const cycleLizardsRef = useRef<Map<string, LizardStoreEntry>>(new Map<string, LizardStoreEntry>());

  // 60-second Combat Music timers: Lizard proximity & PvP throw trajectory
  // "Також єслі ящер рядом то стартує 60 сикундний таймер боя... а з игроками лиге тоді єслі хтото з них кинул придмет в другого єслі гра замітила що по такій траекторії всеодно буде попадания тогда в двох гравців музика боя з таймером 60 сикунд... в разних комнатах в 3 раза бистреє"
  const lizardCombatTimerRef = useRef<number>(0);
  const pvpCombatTimerRef = useRef<number>(0);
  const pvpTargetPeerIdRef = useRef<string | null>(null);
  const rainDangerTimerRef = useRef<number>(0);
  const coldMusicHoldTimerRef = useRef<number>(0);

  // Piggyback carrying mechanic
  // "додай кнопку підйома єслі підійти до ігрока який оглушон або який зажав кнопку вниз..."
  const [carriedPlayerId, setCarriedPlayerId] = useState<string | null>(null);
  const carriedPlayerIdRef = useRef<string | null>(null);
  useEffect(() => {
    carriedPlayerIdRef.current = carriedPlayerId;
  }, [carriedPlayerId]);

  const [nearbyPickupCandidate, setNearbyPickupCandidate] = useState<{ id: string; name: string } | null>(null);
  const triggerPiggybackRef = useRef<(() => void) | null>(null);

  // Sleep indicator and multiplayer Spectator Mode
  const [sleepProgress, setSleepProgress] = useState<number>(0);
  const [isHoldingSleepBtn, setIsHoldingSleepBtn] = useState<boolean>(false);
  const isHoldingSleepBtnRef = useRef<boolean>(false);
  const [isSpectating, setIsSpectating] = useState<boolean>(false);
  const isSpectatingRef = useRef(false);
  useEffect(() => {
    isSpectatingRef.current = isSpectating;
  }, [isSpectating]);

  const [spectatedPeerId, setSpectatedPeerId] = useState<string | null>(null);
  const spectatedPeerIdRef = useRef<string | null>(null);
  useEffect(() => {
    spectatedPeerIdRef.current = spectatedPeerId;
  }, [spectatedPeerId]);

  interface FrozenBodySnapshot {
    roomId: string;
    x: number;
    y: number;
    facingRight: boolean;
    characterId: SlugcatCharacterId;
    state: 'sleeping' | 'dead';
    hp: number;
    maxHp: number;
    stunTimer: number;
    heldItem: ItemType | null;
    head: { x: number; y: number; vx: number; vy: number };
    chest: { x: number; y: number; vx: number; vy: number };
    hips: { x: number; y: number; vx: number; vy: number };
    tail: Array<{ x: number; y: number }>;
  }
  const frozenBodyRef = useRef<FrozenBodySnapshot | null>(null);

  interface PersistedPeerRecord extends RemotePlayer {
    connected: boolean;
    restoreGraceUntil: number;
    foodCount?: number;
  }
  const persistedPeersRef = useRef<Map<string, PersistedPeerRecord>>(new Map());
  const offlineBodiesRef = useRef<Map<string, RemotePlayer>>(new Map());

  interface CycleEndOverlayState {
    outcome: 'hibernation' | 'death';
    oldKarma: number;
    newKarma: number;
    cycleNumber: number;
    foodCount: number;
    requiredFood: number;
    maxFood: number;
    shelterName: string;
    pearls: ShelterPearlSave[];
    survivorNames: string[];
    fallenNames: string[];
    reason?: string;
  }
  const [cycleEndOverlay, setCycleEndOverlay] = useState<CycleEndOverlayState | null>(null);
  const cycleEndOverlayRef = useRef<CycleEndOverlayState | null>(null);
  useEffect(() => {
    cycleEndOverlayRef.current = cycleEndOverlay;
  }, [cycleEndOverlay]);
  const cycleEndTriggeredRef = useRef<boolean>(false);
  const cycleEndResetTimerRef = useRef<number | null>(null);
  const newCycleGraceUntilRef = useRef<number>(0);
  const remoteWatchedRoomsRef = useRef<Map<string, number>>(new Map());

  // GitHub Version Polling & Auto-Restart Screen State (no native browser dialogs)
  const [updateCountdown, setUpdateCountdown] = useState<number | null>(null);
  const [updateDetected, setUpdateDetected] = useState<boolean>(false);
  const [reloadOverlay, setReloadOverlay] = useState<{ title: string; subtitle: string } | null>(null);
  const reloadTriggeredRef = useRef<boolean>(false);
  const clientVersionRef = useRef<string>(APP_VERSION);

  const triggerAutoReload = (title: string, subtitle: string, delayMs: number = 1400) => {
    if (reloadTriggeredRef.current) return;
    reloadTriggeredRef.current = true;
    setReloadOverlay({ title, subtitle });
    window.setTimeout(() => {
      window.location.reload();
    }, delayMs);
  };

  useEffect(() => {
    let isCancelled = false;

    const checkVersion = async () => {
      try {
        const base = (((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL) || './').replace(/\/?$/, '/');
        const res = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const serverVer = data.version ? String(data.version) : null;
        if (!serverVer) return;

        if (compareVersions(serverVer, clientVersionRef.current) > 0) {
          if (!updateDetected && !isCancelled) {
            setUpdateDetected(true);
            setUpdateCountdown(prev => (prev === null ? 300 : prev)); // 5 minutes countdown
          }
        }
      } catch {
        // Silently catch network failures
      }
    };

    checkVersion();
    const interval = setInterval(checkVersion, 20000); // Poll every 20 seconds
    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [updateDetected]);

  // Countdown timer for auto-reload
  useEffect(() => {
    if (updateCountdown === null) return;
    if (updateCountdown <= 0) {
      triggerAutoReload(
        'ПЕРЕЗАВАНТАЖЕННЯ...',
        'Час очікування вийшов. Оновлення гри до нової версії...',
        1200
      );
      return;
    }

    const timer = setInterval(() => {
      setUpdateCountdown(prev => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [updateCountdown]);

  // Shelter save & silent on-screen auto-reload when update is pending and player is inside shelter
  useEffect(() => {
    if (safariMode || newYearMode !== 'none') return;
    if (updateCountdown !== null && updateCountdown > 0 && !reloadTriggeredRef.current) {
      if (currentLocation.isShelterRoom || inShelterChamber) {
        const emergencySave: PlayerSaveData = {
          karma: playerSave.karma,
          maxKarma: MAX_KARMA,
          cycle: playerSave.cycle + 1,
          food: Math.max(charConfig.requiredFood, foodCount),
          lastLocationId: currentLocation.id,
          playerSpawnX: 160,
          playerSpawnY: 280,
          hibernated: true,
          shelterPearls: playerSave.shelterPearls || []
        };
        try {
          localStorage.setItem('rain_world_player_progress', JSON.stringify(emergencySave));
        } catch (e) {
          console.warn('Emergency save error:', e);
        }
        triggerAutoReload(
          'ПЕРЕЗАВАНТАЖЕННЯ...',
          'Ви в укритті — прогрес збережено! Встановлюємо оновлення гри...',
          1500
        );
      }
    }
  }, [safariMode, newYearMode, updateCountdown, currentLocation.isShelterRoom, inShelterChamber, currentLocation.id, foodCount, playerSave, charConfig.requiredFood]);

  // Cycle Duration and Countdown: 10 dots around Karma symbol (Infinite in New Year Arena)
  const [cycleTotalDuration, setCycleTotalDuration] = useState<number>(() =>
    newYearMode !== 'none' ? 999999 : getRandomCycleSeconds(activeRegion)
  );
  const cycleTotalDurationRef = useRef(cycleTotalDuration);
  useEffect(() => {
    cycleTotalDurationRef.current = cycleTotalDuration;
  }, [cycleTotalDuration]);
  const [cycleSecondsLeft, setCycleSecondsLeft] = useState<number>(() => cycleTotalDuration);
  const cycleSecondsLeftRef = useRef(cycleSecondsLeft);
  useEffect(() => {
    cycleSecondsLeftRef.current = cycleSecondsLeft;
  }, [cycleSecondsLeft]);

  // Lethal Downpour state: starts when cycleSecondsLeft <= 0
  const [stormActive, setStormActive] = useState<boolean>(false);
  const [stormSeconds, setStormSeconds] = useState<number>(0);

  // Live item held state for instant UI response (no telemetry lag)
  const [heldItemType, setHeldItemType] = useState<ItemType | null>(null);

  // Holographic Map Overlay state
  const [showMapOverlay, setShowMapOverlay] = useState<boolean>(false);
  const showMapOverlayRef = useRef<boolean>(false);
  useEffect(() => {
    showMapOverlayRef.current = showMapOverlay;
  }, [showMapOverlay]);

  // Death visual state for overlay (player dead)
  const [isDead, setIsDead] = useState(false);

  // Multiplayer & P2P WebRTC mesh state
  const [connectedPeersCount, setConnectedPeersCount] = useState<number>(0);
  const [networkPing, setNetworkPing] = useState<number>(0);
  const [networkStatus, setNetworkStatus] = useState<'disconnected' | 'signaling' | 'connected' | 'error'>('disconnected');

  // Unified multiplayer check across room participation, signaling, connected peers, and host
  // "убери кнопку респавна в мультиплеєрі та остав цю кнопку в синг плеєрі"
  const isMultiplayerActive = Boolean(
    webRTCManager.currentRoomId ||
    networkStatus === 'connected' ||
    networkStatus === 'signaling' ||
    webRTCManager.connectionStatus === 'connected' ||
    connectedPeersCount > 0
  );
  const isMultiplayerActiveRef = useRef<boolean>(isMultiplayerActive);
  useEffect(() => {
    isMultiplayerActiveRef.current = isMultiplayerActive;
  }, [isMultiplayerActive]);

  // Persistent entity & world references (never reset on mute, flash, or room transition)
  const playerPosRef = useRef<{ x: number; y: number }>({ x: 180, y: 450 });

  // Camera Zoom & Dynamic Tracking state
  const [zoomLevel, setZoomLevel] = useState<number>(1.65);
  const zoomRef = useRef<number>(1.65);
  useEffect(() => {
    zoomRef.current = zoomLevel;
  }, [zoomLevel]);

  // Touch control deck visibility and responsive viewport layout
  const [viewportLayout, setViewportLayout] = useState<{ isMobile: boolean; isLandscape: boolean }>(() => {
    if (typeof window === 'undefined') return { isMobile: false, isLandscape: true };
    const w = window.innerWidth;
    const h = window.innerHeight;
    const touchCapable = navigator.maxTouchPoints > 0 || w <= 920;
    return {
      isMobile: touchCapable && (w <= 960 || h <= 540),
      isLandscape: w > h,
    };
  });
  useEffect(() => {
    const syncViewport = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const touchCapable = navigator.maxTouchPoints > 0 || w <= 920;
      setViewportLayout({
        isMobile: touchCapable && (w <= 960 || h <= 540),
        isLandscape: w > h,
      });
    };
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, []);

  const [showTouchControls, setShowTouchControls] = useState<boolean>(true);
  const buttonScale: 'normal' | 'large' = viewportLayout.isMobile ? 'normal' : 'large';

  // Cycle through zoom levels: 1.65x -> 2.0x -> 1.3x -> 1.0x -> 1.65x
  const cycleZoom = () => {
    setZoomLevel(prev => {
      if (prev >= 1.9) return 1.0;
      if (prev <= 1.05) return 1.35;
      if (prev <= 1.4) return 1.65;
      return 2.0;
    });
  };

  // External trigger hooks for debug buttons & item interaction
  const triggerStunRef = useRef<((duration: number) => void) | null>(null);
  const triggerDamageRef = useRef<((amount: number) => void) | null>(null);
  const triggerForceDeathRef = useRef<((reason: string) => void) | null>(null);
  const triggerResetPosRef = useRef<(() => void) | null>(null);

  // NPC Debug triggers
  const triggerResetNpcRef = useRef<(() => void) | null>(null);
  const triggerStunNpcRef = useRef<((duration: number) => void) | null>(null);
  const triggerDamageNpcRef = useRef<((amount: number) => void) | null>(null);

  // Item Debug triggers
  const triggerSpawnSpearRef = useRef<(() => void) | null>(null);
  const triggerSpawnRockRef = useRef<(() => void) | null>(null);
  const triggerSpawnBerryRef = useRef<(() => void) | null>(null);
  const triggerClearItemsRef = useRef<(() => void) | null>(null);

  // Food Debug triggers
  const triggerAddFoodRef = useRef<(() => void) | null>(null);
  const triggerResetFoodRef = useRef<(() => void) | null>(null);

  // Item gameplay actions (Grab, Throw, Eat)
  const triggerGrabRef = useRef<(() => void) | null>(null);
  const triggerThrowRef = useRef<(() => void) | null>(null);
  const triggerEatRef = useRef<(() => void) | null>(null);
  const triggerHibernateRef = useRef<(() => void) | null>(null);
  const enterSleepAnchorRef = useRef<(() => void) | null>(null);
  const triggerCycleEndFlowRef = useRef<((outcome: 'hibernation' | 'death', nextCycleDuration?: number, survivorIds?: string[], deadIds?: string[], reason?: string) => void) | null>(null);
  const triggerChangeLocationRef = useRef<((loc: CustomLocationData) => void) | null>(null);
  const getShelterPearlsSnapshotRef = useRef<(() => ShelterPearlSave[]) | null>(null);

  // Trigger manual lightning for visual ambiance
  const [isFlashing, setIsFlashing] = useState(false);
  const isFlashingRef = useRef<boolean>(false);
  useEffect(() => {
    isFlashingRef.current = isFlashing;
  }, [isFlashing]);

  const handleLightningStrike = () => {
    setIsFlashing(true);
    isFlashingRef.current = true;
    if (!isSoundMutedRef.current) {
      soundEngine.playThunder();
    }
    setLastAction('Гроза вдарила по руїнах!');
    setTimeout(() => {
      setIsFlashing(false);
      isFlashingRef.current = false;
    }, 150 + Math.random() * 150);
  };

  // Main persistent game loop & physics (runs ONCE on mount — never resets player HP or rooms!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true }) || canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let t = 0;
    let lastTime = performance.now();
    let frameCounter = 0;
    let currentFps = 60;
    let telemetryThrottleTimer = 0;
    let eatingUiThrottleTimer = 0;
    let lastBroadcastTime = 0;
    let lastItemsSyncTime = 0;
    let lastLizardsSyncMs = 0;
    let shelterSleepTimer = 0;
    let roomTransitionGraceTimer = 0;
    let singleplayerDeathTimer = 0;
    let sleepMsgCooldown = 0;

    let lastUiStormActive = false;
    let lastUiStormSec = -1;
    let lastUiSleepPct = -1;
    let lastUiPickupId: string | null = null;
    let lastUiWarmth = 100;
    let lastUiDead = false;

    const syncStormUi = (active: boolean, sec: number) => {
      const quantizedSec = active ? Math.floor(sec * 2) / 2 : 0;
      if (lastUiStormActive !== active) {
        lastUiStormActive = active;
        setStormActive(active);
      }
      if (lastUiStormSec !== quantizedSec) {
        lastUiStormSec = quantizedSec;
        setStormSeconds(quantizedSec);
      }
    };
    const syncSleepProgressUi = (raw: number) => {
      const pct = Math.max(0, Math.min(100, Math.round(raw * 100)));
      if (lastUiSleepPct !== pct) {
        lastUiSleepPct = pct;
        setSleepProgress(pct / 100);
      }
    };
    const syncPickupCandidateUi = (cand: { id: string; name: string } | null) => {
      const nextId = cand ? cand.id : null;
      if (lastUiPickupId !== nextId) {
        lastUiPickupId = nextId;
        setNearbyPickupCandidate(cand);
      }
    };
    const syncWarmthUi = (rawWarmth: number) => {
      const rounded = Math.round(rawWarmth);
      if (lastUiWarmth !== rounded) {
        lastUiWarmth = rounded;
        setPlayerWarmth(rounded);
      }
    };
    const syncDeadUi = (deadNow: boolean) => {
      if (lastUiDead !== deadNow) {
        lastUiDead = deadNow;
        setIsDead(deadNow);
      }
    };

    // Room geometry cache helper
    interface RoomEnvCache {
      id: string;
      region?: string;
      width: number;
      height: number;
      floorY: number;
      platforms: Platform[];
      poles: ClimbPole[];
      transitPipes: EditorTransitPipe[];
      denData: LizardDen | null;
      wormGrasses: WormGrass[];
      heatSources: HeatSource[];
      isGateRoom: boolean;
      gateConfig?: GateConfig;
      snowSurfaceStyle: boolean;
    }

    const buildRoomEnv = (loc: CustomLocationData): RoomEnvCache => {
      const rw = loc.width || 1000;
      const rh = loc.height || 580;
      const floorY = getLocationFloorY(loc);
      const grasses: WormGrass[] = [];
      if (!loc.snowSurfaceStyle && loc.region !== 'SD' && newYearModeRef.current === 'none') {
        for (let gx = 10; gx < rw; gx += 15) {
          grasses.push({
            x: gx,
            height: 12 + Math.random() * 20,
            phase: Math.random() * Math.PI * 2,
            swaySpeed: 0.03 + Math.random() * 0.04
          });
        }
      }
      return {
        id: loc.id,
        region: loc.region,
        width: rw,
        height: rh,
        floorY,
        platforms: loc.platforms.map(p => ({ x: p.x, y: p.y, w: p.w, h: p.h, type: p.type, label: p.label })),
        poles: loc.poles.map(p => ({ x: p.x, yMin: p.yMin, yMax: p.yMax })),
        transitPipes: loc.transitPipes || [],
        denData: loc.lizardDen ?? null,
        wormGrasses: grasses,
        heatSources: loc.heatSources || [],
        isGateRoom: !!loc.isGateRoom,
        gateConfig: loc.gateConfig,
        snowSurfaceStyle: !!loc.snowSurfaceStyle,
      };
    };

    const roomEnvCache = new Map<string, RoomEnvCache>();
    const getRoomEnv = (loc: CustomLocationData): RoomEnvCache => {
      let cached = roomEnvCache.get(loc.id);
      if (!cached) {
        cached = buildRoomEnv(loc);
        roomEnvCache.set(loc.id, cached);
      }
      return cached;
    };

    let activeLoc = currentLocationRef.current;
    let activeEnv = getRoomEnv(activeLoc);

    const NEW_YEAR_SPAWN_SPOTS = [
      { x: 240, y: 740 },
      { x: 560, y: 710 },
      { x: 960, y: 720 },
      { x: 1440, y: 720 },
      { x: 1840, y: 710 },
      { x: 2140, y: 740 },
      { x: 640, y: 310 },
      { x: 1200, y: 290 },
      { x: 1760, y: 310 },
    ];
    const pickNewYearSpawn = () => {
      const spot = NEW_YEAR_SPAWN_SPOTS[Math.floor(Math.random() * NEW_YEAR_SPAWN_SPOTS.length)];
      return resolveSafeSpawn(activeLoc, spot.x, spot.y);
    };

    // Dynamic Camera Tracking State
    const initialZoom = zoomRef.current;
    const initialViewW = CANVAS_WIDTH / initialZoom;
    const initialViewH = CANVAS_HEIGHT / initialZoom;
    const savedStartX = (playerSaveRef.current.lastLocationId === activeLoc.id && typeof playerSaveRef.current.playerSpawnX === 'number')
      ? playerSaveRef.current.playerSpawnX
      : activeLoc.playerSpawn?.x;
    const savedStartY = (playerSaveRef.current.lastLocationId === activeLoc.id && typeof playerSaveRef.current.playerSpawnY === 'number')
      ? playerSaveRef.current.playerSpawnY
      : activeLoc.playerSpawn?.y;
    const safeInitialSpawn = newYearModeRef.current !== 'none'
      ? pickNewYearSpawn()
      : resolveSafeSpawn(activeLoc, savedStartX, savedStartY);

    const camera = {
      x: Math.max(0, Math.min(Math.max(0, activeEnv.width - initialViewW), (safeInitialSpawn.x + 12) - initialViewW / 2)),
      y: Math.max(0, Math.min(Math.max(0, activeEnv.height - initialViewH), (safeInitialSpawn.y + 19) - initialViewH / 2)),
    };

    // Persistent Player Physics State (survives all room transitions, sound mutes, and flashes)
    const initCfg = charConfigRef.current;
    const player = {
      x: safeInitialSpawn.x,
      y: safeInitialSpawn.y,
      vx: 0,
      vy: 0,
      width: 24,
      height: 38,
      isGrounded: false,
      isClimbing: false,
      climbPoleX: 0,

      state: 'normal' as SlugcatState,
      hp: initCfg.maxHp,
      maxHp: initCfg.maxHp,
      characterId: initCfg.id,
      biteGrabImmunity: initCfg.biteGrabImmunity,
      attackerStunOnGrabAttempt: initCfg.attackerStunOnGrabAttempt,
      isPipeProtected: false,
      stunTimer: 0,
      heldItem: null as WorldItem | null,

      head: { x: safeInitialSpawn.x + 12, y: safeInitialSpawn.y + 6, vx: 0, vy: 0 },
      chest: { x: safeInitialSpawn.x + 12, y: safeInitialSpawn.y + 18, vx: 0, vy: 0 },
      hips: { x: safeInitialSpawn.x + 12, y: safeInitialSpawn.y + 30, vx: 0, vy: 0 },
      tail: Array.from({ length: 9 }, (_, i) => ({ x: safeInitialSpawn.x + 12, y: safeInitialSpawn.y + 30 + i * 4 })),

      facingRight: true,
      earSway: 0,
      crouching: false,
      blinkTimer: 0,
      ragdollAngle: 0,
      warmth: 100,
    };
    playerPosRef.current = { x: player.x, y: player.y };

    const isColdThreatMusicActive = (): boolean =>
      !safariModeRef.current &&
      newYearModeRef.current === 'none' &&
      player.state !== 'dead' &&
      !isHibernatingRef.current &&
      !cycleEndTriggeredRef.current &&
      !isExitingRef.current &&
      !frozenBodyRef.current &&
      (player.warmth <= 40 || coldMusicHoldTimerRef.current > 0) &&
      musicManager.hasTracksForCategory('cold');

    const isWorldAuthority = (): boolean => !webRTCManager.currentRoomId || webRTCManager.isRoomHost;
    let lizardsInitializedForCycle = false;

    const ensureCycleLizardsInitialized = (targetRegion?: RegionId) => {
      if (newYearModeRef.current !== 'none') return;
      if (!isWorldAuthority() || lizardsInitializedForCycle) return;
      lizardsInitializedForCycle = true;
      if (cycleLizardsRef.current.size > 0) return;

      const region: RegionId = targetRegion ?? (activeRegionRef.current === 'SD' ? 'SD' : 'SU');
      const regionRooms = BUILTIN_LOCATIONS.filter(loc => loc.region === region && !loc.isGateRoom);
      const denRooms = regionRooms.filter(loc => !!loc.isLizardDenRoom);
      const fallbackHabitat = regionRooms.filter(loc => !loc.isShelterRoom && !loc.isLizardDenRoom);
      const spawnPool = denRooms.length > 0 ? denRooms : fallbackHabitat;
      if (spawnPool.length === 0) return;

      const shuffledDens = [...spawnPool];
      for (let i = shuffledDens.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffledDens[i], shuffledDens[j]] = [shuffledDens[j], shuffledDens[i]];
      }

      const targetCount = region === 'SD'
        ? (2 + Math.floor(Math.random() * 4))
        : (2 + Math.floor(Math.random() * 5));
      for (let idx = 0; idx < targetCount; idx++) {
        const denLoc = shuffledDens[idx % shuffledDens.length];
        const baseX = denLoc.npcSpawn?.x ?? 420;
        const baseY = denLoc.npcSpawn?.y ?? 340;
        const offsetX = idx % 2 === 0 ? -16 : 20;
        const safe = resolveSafeLizardSpawn(denLoc, baseX + offsetX, baseY);
        const lizId = `pink-lizard-${region.toLowerCase()}-${idx + 1}-${denLoc.id}`;
        const liz = new PinkLizard(lizId, safe.x, safe.y);
        liz.state = 'leaving_den';
        liz.pipeCooldown = 0.25 + (idx % 3) * 0.55;
        liz.patrolTimer = 8.0;
        const exitPipe = denLoc.transitPipes.find(p => !!p.targetLocationId && !p.isShelterPipe);
        if (exitPipe) {
          liz.patrolTargetX = exitPipe.startX;
          liz.patrolTargetY = exitPipe.startY;
        }
        cycleLizardsRef.current.set(lizId, {
          id: lizId,
          roomId: denLoc.id,
          lizard: liz
        });
      }
    };
    ensureCycleLizardsInitialized();

    const ensureCycleAiSlugcatsInitialized = (forceRespawn: boolean = false, targetRegion?: RegionId) => {
      if (newYearModeRef.current === 'bots') {
        if (!forceRespawn && aiSlugcatsRef.current.size > 0) return;
        aiSlugcatsRef.current.clear();
        const arenaLoc = activeLoc;
        const arenaSpecs: Array<{
          id: string;
          name: string;
          characterId: SlugcatCharacterId;
          preferX: number;
          preferY: number;
        }> = [
          { id: 'ny-bot-1', name: 'Сніговик', characterId: 'survivor', preferX: 250, preferY: 740 },
          { id: 'ny-bot-2', name: 'Морозко', characterId: 'monk', preferX: 640, preferY: 310 },
          { id: 'ny-bot-3', name: 'Хурделиця', characterId: 'survivor', preferX: 1200, preferY: 290 },
          { id: 'ny-bot-4', name: 'Іній', characterId: 'monk', preferX: 1760, preferY: 310 },
          { id: 'ny-bot-5', name: 'Бурулька', characterId: 'survivor', preferX: 2140, preferY: 740 },
        ];
        arenaSpecs.forEach((spec) => {
          const safe = resolveSafeSpawn(arenaLoc, spec.preferX, spec.preferY);
          const bot = new AiSlugcat(spec.id, spec.name, arenaLoc.id, spec.characterId, safe.x, safe.y);
          bot.pipeCooldown = 0.35;
          aiSlugcatsRef.current.set(spec.id, bot);
        });
        return;
      }

      if (!safariModeRef.current) {
        aiSlugcatsRef.current.clear();
        return;
      }
      if (!forceRespawn && aiSlugcatsRef.current.size > 0) return;
      aiSlugcatsRef.current.clear();

      const region: RegionId = targetRegion ?? (activeRegionRef.current === 'SD' ? 'SD' : 'SU');
      const specs: Array<{
        id: string;
        name: string;
        roomId: string;
        characterId: SlugcatCharacterId;
        preferX: number;
        preferY: number;
      }> = region === 'SD'
        ? [
            { id: 'ai-sd-1', name: 'Іній', roomId: 'sd-shelter-west', characterId: 'survivor', preferX: 255, preferY: 310 },
            { id: 'ai-sd-2', name: 'Буран', roomId: 'sd-shelter-high', characterId: 'monk', preferX: 265, preferY: 310 },
            { id: 'ai-sd-3', name: 'Хурделиця', roomId: 'sd-shelter-east', characterId: 'survivor', preferX: 260, preferY: 310 },
          ]
        : [
            { id: 'ai-slug-1', name: 'Блукач', roomId: 'shelter-outskirts', characterId: 'survivor', preferX: 255, preferY: 310 },
            { id: 'ai-slug-2', name: 'Пілігрим', roomId: 'shelter-industrial', characterId: 'monk', preferX: 280, preferY: 310 },
            { id: 'ai-slug-3', name: 'Слідопит', roomId: 'shelter-drainage', characterId: 'survivor', preferX: 270, preferY: 310 },
            { id: 'ai-slug-4', name: 'Мандрівник', roomId: 'shelter-garbage', characterId: 'monk', preferX: 300, preferY: 310 },
          ];

      specs.forEach((spec, idx) => {
        const loc = getLocationById(spec.roomId) || (region === 'SD' ? getLocationById('sd-entry') : SHELTER_OUTSKIRTS_LOCATION) || SHELTER_OUTSKIRTS_LOCATION;
        const safe = resolveSafeSpawn(loc, spec.preferX, spec.preferY);
        const bot = new AiSlugcat(spec.id, spec.name, loc.id, spec.characterId, safe.x, safe.y);
        bot.pipeCooldown = 0.25 + idx * 0.25;
        aiSlugcatsRef.current.set(spec.id, bot);
      });
    };
    ensureCycleAiSlugcatsInitialized();

    let activeRoomLizards: LizardStoreEntry[] = [];
    let currentLizardEntry: LizardStoreEntry | null = null;
    let pinkLizard: PinkLizard | null = null;

    const refreshActiveRoomLizard = () => {
      activeRoomLizards = [];
      for (const entry of cycleLizardsRef.current.values()) {
        if (entry.roomId === activeLoc.id) {
          activeRoomLizards.push(entry);
        }
      }
      currentLizardEntry = activeRoomLizards[0] || null;
      pinkLizard = currentLizardEntry ? currentLizardEntry.lizard : null;
    };
    refreshActiveRoomLizard();

    const getItemLabel = (type: ItemType): string => {
      switch (type) {
        case 'spear': return 'Спис';
        case 'explosive_spear': return 'Вибуховий спис';
        case 'rock': return 'Камінь';
        case 'berry': return 'Ягоду';
        case 'cherrybomb': return 'Бомбу-рослину';
        case 'pearl': return 'Перлину';
        case 'batfly': return 'Муху-кажана';
        case 'snowball': return settingsRef.current.language === 'en' ? 'Snowball' : 'Сніжку';
      }
    };

    const isEdibleItemType = (type?: ItemType | null): boolean =>
      type === 'berry' || type === 'batfly';

    // Persistent Room Items Generator & Cache across room transitions within the same cycle
    let itemIdCounter = 1;
    const getOrInitRoomItems = (loc: CustomLocationData): WorldItem[] => {
      if (cycleRoomItemsCache.current.has(loc.id)) {
        return cycleRoomItemsCache.current.get(loc.id)!.map(it => ({ ...it }));
      }
      const floorY = getLocationFloorY(loc);
      const candidates = loc.items && loc.items.length > 0
        ? loc.items
        : [
            { id: `${loc.id}-spear-def`, type: 'spear' as ItemType, x: 260, y: floorY - 8 },
            { id: `${loc.id}-rock-def`, type: 'rock' as ItemType, x: 380, y: floorY - 6 },
            { id: `${loc.id}-berry-def`, type: 'berry' as ItemType, x: 480, y: floorY - 10 },
          ];
      const spawned: WorldItem[] = [];
      candidates.forEach((cand, idx) => {
        const isSpecialItem =
          cand.type === 'pearl' ||
          cand.type === 'explosive_spear' ||
          cand.type === 'cherrybomb' ||
          cand.type === 'batfly' ||
          cand.type === 'snowball';
        const spawnChance = (loc.isShelterRoom || idx < 3 || isSpecialItem) ? 1.0 : 0.78;
        if (Math.random() <= spawnChance) {
          spawned.push({
            id: cand.id || `${loc.id}-item-${itemIdCounter++}`,
            type: cand.type as ItemType,
            x: cand.x,
            y: cand.y,
            vx: 0,
            vy: 0,
            rotation: (cand.type === 'spear' || cand.type === 'explosive_spear') ? 0.1 : 0,
            isHeld: false,
            isStuck: false,
            isAirborne: false,
            sleeping: cand.type !== 'batfly',
            pearlVariant: cand.type === 'pearl' ? (cand.pearlVariant ?? (idx % 4)) : undefined,
            flyAlive: cand.type === 'batfly' ? true : undefined,
            wingPhase: cand.type === 'batfly' ? Math.random() * 10 : undefined,
            flyDecisionTimer: cand.type === 'batfly' ? 0 : undefined,
          });
        }
      });

      // Restore pearls permanently stored inside this shelter room across cycles/reloads
      if (loc.isShelterRoom && Array.isArray(playerSaveRef.current.shelterPearls)) {
        for (const savedPearl of playerSaveRef.current.shelterPearls) {
          if (savedPearl.roomId === loc.id && !spawned.some(s => s.id === savedPearl.id)) {
            spawned.push({
              id: savedPearl.id,
              type: 'pearl',
              x: savedPearl.x,
              y: savedPearl.y,
              vx: 0,
              vy: 0,
              rotation: 0,
              isHeld: false,
              isStuck: false,
              isAirborne: false,
              sleeping: true,
              pearlVariant: savedPearl.pearlVariant ?? 0,
            });
          }
        }
      }

      cycleRoomItemsCache.current.set(loc.id, spawned.map(it => ({ ...it })));
      return spawned;
    };

    const items: WorldItem[] = [];
    if (isWorldAuthority()) {
      for (const it of getOrInitRoomItems(activeLoc)) {
        items.push(it);
      }
    }

    const syncRoomItemsCache = (roomId: string = activeLoc.id, list: WorldItem[] = items) => {
      cycleRoomItemsCache.current.set(
        roomId,
        list
          .filter(it => !it.isHeld || (it.heldBy !== 'player' && !aiSlugcatsRef.current.has(it.heldBy || '')))
          .map(it => ({ ...it }))
      );
    };

    // Visual Explosions, Ricochet Sparks & Screen Shake FX
    interface SparkParticle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      maxLife: number;
      size: number;
      color: string;
    }
    interface ShockwaveEffect {
      x: number;
      y: number;
      radius: number;
      maxRadius: number;
      life: number;
      maxLife: number;
      color: string;
    }
    const sparks: SparkParticle[] = [];
    const shockwaves: ShockwaveEffect[] = [];
    let cameraShakeTimer = 0;
    let cameraShakeIntensity = 0;

    const spawnSparks = (cx: number, cy: number, count: number, palette: string[], baseSpeed: number = 4.5) => {
      if (!settingsRef.current.graphics.particles) return;
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = baseSpeed * (0.4 + Math.random() * 0.9);
        const life = 0.22 + Math.random() * 0.35;
        sparks.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.8,
          life,
          maxLife: life,
          size: 1.4 + Math.random() * 2.4,
          color: palette[Math.floor(Math.random() * palette.length)]
        });
      }
    };

    // Seamless transition between rooms preserving HP, stun, state, heldItem, and cached world state
    const transitionToLocation = (
      targetLoc: CustomLocationData,
      requestedSpawnX?: number,
      requestedSpawnY?: number,
      exitVelocity?: { vx: number; vy: number },
      actionMsg?: string
    ) => {
      // 1. Save outgoing room's items (excluding local player's held item, which travels with player!)
      syncRoomItemsCache(activeLoc.id, items);

      // 2. Switch active location & environment immediately
      activeLoc = targetLoc;
      activeEnv = getRoomEnv(targetLoc);
      currentLocationRef.current = targetLoc;
      distributedSimulation.enterRoom(targetLoc.id);

      // 3. Load persistent items for destination room & carry player's heldItem across
      const carriedItem = player.heldItem;
      items.length = 0;
      if (isWorldAuthority()) {
        const roomItems = getOrInitRoomItems(targetLoc);
        for (const it of roomItems) {
          if (!carriedItem || it.id !== carriedItem.id) {
            items.push(it);
          }
        }
      }

      // 4. Resolve safe spawn coordinates inside target room
      const safe = resolveSafeSpawn(targetLoc, requestedSpawnX, requestedSpawnY);
      player.x = safe.x;
      player.y = safe.y;
      if (exitVelocity) {
        player.vx = exitVelocity.vx;
        player.vy = exitVelocity.vy;
        if (Math.abs(exitVelocity.vx) > 0.05) {
          player.facingRight = exitVelocity.vx > 0;
        }
      } else {
        player.vx = 0;
        player.vy = 0;
      }
      player.isClimbing = false;
      player.isGrounded = false;
      playerPosRef.current = { x: player.x, y: player.y };

      // Re-anchor skeleton cleanly so tail/limbs do not stretch across the screen
      player.head = { x: player.x + player.width / 2, y: player.y + 6, vx: 0, vy: 0 };
      player.chest = { x: player.x + player.width / 2, y: player.y + 18, vx: 0, vy: 0 };
      player.hips = { x: player.x + player.width / 2, y: player.y + 30, vx: 0, vy: 0 };
      player.tail = Array.from({ length: 9 }, (_, i) => ({ x: player.x + player.width / 2, y: player.y + 30 + i * 4 }));

      if (carriedItem) {
        const dir = player.facingRight ? 1 : -1;
        carriedItem.x = player.chest.x + dir * 9;
        carriedItem.y = player.chest.y + 3;
        carriedItem.isHeld = true;
        carriedItem.heldBy = 'player';
        items.push(carriedItem);
      }

      // 5. Snap camera directly inside new room bounds
      const zw = CANVAS_WIDTH / zoomRef.current;
      const zh = CANVAS_HEIGHT / zoomRef.current;
      camera.x = Math.max(0, Math.min(Math.max(0, activeEnv.width - zw), (player.x + 12) - zw / 2));
      camera.y = Math.max(0, Math.min(Math.max(0, activeEnv.height - zh), (player.y + 19) - zh / 2));

      // 6. Refresh lizard handle & React HUD state
      roomTransitionGraceTimer = 1.6;
      refreshActiveRoomLizard();
      setCurrentLocation(targetLoc);
      setInShelterChamber(!!targetLoc.isShelterRoom);
      inShelterChamberRef.current = !!targetLoc.isShelterRoom;
      if (actionMsg) {
        setLastAction(actionMsg);
      }

      // 7. In multiplayer client mode, request authoritative items & lizards for this new room (never state restore)
      if (!isWorldAuthority() && webRTCManager.connectionStatus === 'connected') {
        webRTCManager.broadcastPacket({
          type: 'REQUEST_ITEMS_SYNC',
          senderId: webRTCManager.localPlayerId,
          senderName: webRTCManager.localPlayerName,
          characterId: charConfigRef.current.id,
          room: targetLoc.id
        });
      }
    };
    transitionToLocationRef.current = transitionToLocation;
    triggerChangeLocationRef.current = (loc: CustomLocationData) => {
      transitionToLocation(loc, undefined, undefined, undefined, `Перехід до локації: ${loc.name}`);
    };

    const switchRegion = (
      targetLoc: CustomLocationData,
      requestedSpawnX?: number,
      requestedSpawnY?: number,
      exitVelocity?: { vx: number; vy: number }
    ) => {
      const targetReg = getRegionByLocationId(targetLoc.id);
      const nextRegion: RegionId = targetReg === 'SD' ? 'SD' : 'SU';
      if (nextRegion === activeRegionRef.current) {
        transitionToLocation(targetLoc, requestedSpawnX, requestedSpawnY, exitVelocity);
        return;
      }

      const wasMpConnected = !safariModeRef.current && isMultiplayerActiveRef.current;

      // 1. Unload outgoing region completely so inactive region never simulates or renders
      activeRegionRef.current = nextRegion;
      setActiveRegion(nextRegion);
      cycleRoomItemsCache.current.clear();
      cycleLizardsRef.current.clear();
      persistedPeersRef.current.clear();
      offlineBodiesRef.current.clear();
      remoteWatchedRoomsRef.current.clear();
      aiSlugcatsRef.current.clear();
      safariSelectedRef.current = null;
      setSafariSelected(null);
      safariPossessingRef.current = false;
      setSafariPossessing(false);
      lizardsInitializedForCycle = false;

      // 2. Start independent cycle timer for the entered region
      const freshDur = getRandomCycleSeconds(nextRegion);
      cycleTotalDurationRef.current = freshDur;
      cycleSecondsLeftRef.current = freshDur;
      setCycleTotalDuration(freshDur);
      setCycleSecondsLeft(freshDur);
      localStormSeconds = 0;
      shelterFloodWarned = false;
      syncStormUi(false, 0);
      soundEngine.setStormVolume(0);

      // 3. Reset warmth & gate state
      player.warmth = 100;
      syncWarmthUi(100);
      gateOpenProgress = 0;
      gateSoundPlayed = false;

      // 4. In multiplayer, migrate off old region host onto a dedicated server for the destination region
      if (wasMpConnected) {
        webRTCManager.disconnect();
        setLastAction(tr(settingsRef.current.language, 'gateMigratingRegion'));
        void webRTCManager.autoMatchmakeAndJoin('normal', nextRegion).then((ok) => {
          if (ok) {
            setLastAction(
              nextRegion === 'SD'
                ? `${tr(settingsRef.current.language, 'regionSdBadge')} — підключено до сервера регіону!`
                : `${tr(settingsRef.current.language, 'regionSuBadge')} — підключено до сервера регіону!`
            );
          }
        });
      }

      // 5. Initialize destination region lizards & Safari bots and enter room
      ensureCycleLizardsInitialized(nextRegion);
      ensureCycleAiSlugcatsInitialized(true, nextRegion);
      transitionToLocation(
        targetLoc,
        requestedSpawnX,
        requestedSpawnY,
        exitVelocity,
        nextRegion === 'SD'
          ? `❄️ Ласкаво просимо до Сніжної долини (${targetLoc.name})!`
          : `🌿 Повернення до Окраїн (${targetLoc.name})`
      );
    };

    // Switch only the rendered/camera room for a sleeping or dead spectator without teleporting their physical body!
    const switchSpectatorViewRoom = (targetLoc: CustomLocationData, focusX?: number, focusY?: number) => {
      if (activeLoc.id === targetLoc.id) return;
      if (isWorldAuthority()) {
        syncRoomItemsCache(activeLoc.id, items);
      }
      activeLoc = targetLoc;
      activeEnv = getRoomEnv(targetLoc);
      currentLocationRef.current = targetLoc;

      items.length = 0;
      if (isWorldAuthority()) {
        const roomItems = getOrInitRoomItems(targetLoc);
        for (const it of roomItems) {
          items.push(it);
        }
      }

      const zw = CANVAS_WIDTH / zoomRef.current;
      const zh = CANVAS_HEIGHT / zoomRef.current;
      const fx = focusX ?? targetLoc.playerSpawn?.x ?? activeEnv.width / 2;
      const fy = focusY ?? targetLoc.playerSpawn?.y ?? activeEnv.height / 2;
      camera.x = Math.max(0, Math.min(Math.max(0, activeEnv.width - zw), fx - zw / 2));
      camera.y = Math.max(0, Math.min(Math.max(0, activeEnv.height - zh), fy - zh / 2));

      refreshActiveRoomLizard();
      setCurrentLocation(targetLoc);
      setInShelterChamber(!!targetLoc.isShelterRoom);
      inShelterChamberRef.current = !!targetLoc.isShelterRoom;

      if (!isWorldAuthority() && webRTCManager.connectionStatus === 'connected') {
        webRTCManager.broadcastPacket({
          type: 'REQUEST_ITEMS_SYNC',
          senderId: webRTCManager.localPlayerId,
          senderName: webRTCManager.localPlayerName,
          room: targetLoc.id
        });
      }
    };

    const freezeLocalPlayerBody = (freezeState: 'sleeping' | 'dead') => {
      if (isEating) {
        isEating = false;
        eatingTimer = 0;
        setIsEating(false);
        setEatingProgress(0);
      }
      resetControlsActionRef.current?.();
      player.state = freezeState;
      player.vx = 0;
      player.vy = 0;
      player.isClimbing = false;
      player.crouching = freezeState === 'sleeping';
      const existingAnchor = frozenBodyRef.current;
      const anchorRoomId = existingAnchor?.roomId || activeLoc.id;
      const anchorX = existingAnchor ? existingAnchor.x : player.x;
      const anchorY = existingAnchor ? existingAnchor.y : player.y;
      frozenBodyRef.current = {
        roomId: anchorRoomId,
        x: anchorX,
        y: anchorY,
        facingRight: existingAnchor ? existingAnchor.facingRight : player.facingRight,
        characterId: charConfigRef.current.id,
        state: freezeState,
        hp: freezeState === 'dead' ? 0 : player.hp,
        maxHp: player.maxHp,
        stunTimer: 0,
        heldItem: player.heldItem ? player.heldItem.type : null,
        head: { ...player.head },
        chest: { ...player.chest },
        hips: { ...player.hips },
        tail: player.tail.map(tp => ({ ...tp }))
      };
    };

    enterSleepAnchorRef.current = () => {
      freezeLocalPlayerBody('sleeping');
    };

    const resetWorldForNewCycle = (nextDurationSeconds: number, savedLoc: CustomLocationData, saveData: PlayerSaveData) => {
      const cfg = charConfigRef.current;
      frozenBodyRef.current = null;
      persistedPeersRef.current.clear();
      offlineBodiesRef.current.clear();
      remoteWatchedRoomsRef.current.clear();
      newCycleGraceUntilRef.current = Date.now() + 2600;
      cycleEndTriggeredRef.current = false;
      cycleEndResetTimerRef.current = null;
      setCycleEndOverlay(null);
      cycleEndOverlayRef.current = null;
      setIsSpectating(false);
      isSpectatingRef.current = false;
      setSpectatedPeerId(null);
      spectatedPeerIdRef.current = null;
      setIsHoldingSleepBtn(false);
      isHoldingSleepBtnRef.current = false;
      syncSleepProgressUi(0);

      pipeTransit = null;
      lastTransitTimestamp = 0;
      localStormSeconds = 0;
      shelterFloodWarned = false;
      pounceChargeTimer = 0;
      prevJumpPressed = false;
      denDamageTimer = 0;
      shelterSleepTimer = 0;
      singleplayerDeathTimer = 0;
      mpAllDeadTimer = 0;
      mpAllSleepTimer = 0;
      isEating = false;
      eatingTimer = 0;
      setIsEating(false);
      setEatingProgress(0);
      carriedPlayerIdRef.current = null;
      setCarriedPlayerId(null);
      syncPickupCandidateUi(null);

      const targetReg = getRegionByLocationId(savedLoc.id);
      const resolvedRegion: RegionId = targetReg === 'SD' ? 'SD' : 'SU';
      const regionChanged = resolvedRegion !== activeRegionRef.current;
      if (regionChanged) {
        activeRegionRef.current = resolvedRegion;
        setActiveRegion(resolvedRegion);
        if (!safariModeRef.current && isMultiplayerActiveRef.current) {
          webRTCManager.disconnect();
          void webRTCManager.autoMatchmakeAndJoin('normal', resolvedRegion);
        }
      }

      player.state = 'normal';
      player.hp = cfg.maxHp;
      player.maxHp = cfg.maxHp;
      player.characterId = cfg.id;
      player.stunTimer = 0;
      player.ragdollAngle = 0;
      player.crouching = false;
      player.isClimbing = false;
      player.isPipeProtected = false;
      player.vx = 0;
      player.vy = 0;
      player.warmth = 100;
      syncWarmthUi(100);
      if (player.heldItem) {
        player.heldItem = null;
        setHeldItemType(null);
      }

      cycleRoomItemsCache.current.clear();
      cycleLizardsRef.current.clear();
      lizardsInitializedForCycle = false;
      ensureCycleLizardsInitialized(resolvedRegion);
      ensureCycleAiSlugcatsInitialized(true, resolvedRegion);
      safariSelectedRef.current = null;
      setSafariSelected(null);
      safariPossessingRef.current = false;
      setSafariPossessing(false);
      lizardCombatTimerRef.current = 0;
      pvpCombatTimerRef.current = 0;
      pvpTargetPeerIdRef.current = null;
      rainDangerTimerRef.current = 0;
      coldMusicHoldTimerRef.current = 0;

      cycleTotalDurationRef.current = nextDurationSeconds;
      cycleSecondsLeftRef.current = nextDurationSeconds;
      setCycleTotalDuration(nextDurationSeconds);
      setCycleSecondsLeft(nextDurationSeconds);
      syncStormUi(false, 0);
      soundEngine.setStormVolume(0);
      soundEngine.resetConcussion();
      syncDeadUi(false);
      setIsHibernating(false);
      isHibernatingRef.current = false;

      transitionToLocation(
        savedLoc,
        saveData.playerSpawnX,
        saveData.playerSpawnY,
        undefined,
        `🔄 Цикл ${saveData.cycle} розпочато • Укриття: ${savedLoc.name} (Карма ${saveData.karma}/${MAX_KARMA})`
      );

      if (webRTCManager.connectionStatus === 'connected') {
        webRTCManager.broadcastPlayerState({
          characterId: charConfigRef.current.id,
          x: player.x,
          y: player.y,
          vx: 0,
          vy: 0,
          facingRight: player.facingRight,
          crouching: false,
          isGrounded: false,
          isClimbing: false,
          state: 'normal',
          hp: player.hp,
          maxHp: player.maxHp,
          stunTimer: 0,
          heldItem: null,
          room: savedLoc.id,
          carriedBy: null,
          carryingPeerId: null,
          head: player.head,
          chest: player.chest,
          hips: player.hips,
          tail: player.tail
        });
      }

      if (isWorldAuthority() && webRTCManager.remotePlayers.size > 0) {
        sendAuthoritativeItemsSync();
        sendAuthoritativeLizardsSync();
        sendOfflinePeersSync();
        webRTCManager.broadcastPacket({
          type: 'CYCLE_SYNC',
          hostId: webRTCManager.localPlayerId,
          cycleRemainingSeconds: nextDurationSeconds,
          isRainFlooding: false
        });
      }
    };

    const runCycleEndFlow = (
      globalOutcome: 'hibernation' | 'death',
      providedNextDuration?: number,
      survivorIds?: string[],
      deadIds?: string[],
      reason?: string
    ) => {
      if (safariModeRef.current) return;
      if (cycleEndTriggeredRef.current) return;
      cycleEndTriggeredRef.current = true;
      persistedPeersRef.current.clear();
      offlineBodiesRef.current.clear();
      resetControlsActionRef.current?.();

      const cfg = charConfigRef.current;
      const save = playerSaveRef.current;
      const oldKarma = save.karma;
      const localWasDead = player.state === 'dead';
      const localSlept = !localWasDead && (globalOutcome === 'hibernation' || player.state === 'sleeping' || isSpectatingRef.current);

      const personalOutcome: 'hibernation' | 'death' = localSlept ? 'hibernation' : 'death';
      const newKarma = personalOutcome === 'hibernation'
        ? Math.min(MAX_KARMA, oldKarma + 1)
        : Math.max(1, oldKarma - 1);
      const nextCycle = personalOutcome === 'hibernation' ? save.cycle + 1 : save.cycle;

      let nextFood = Math.min(cfg.maxFood, foodCountRef.current);
      let nextLocId = save.lastLocationId;
      let nextSpawnX = save.playerSpawnX;
      let nextSpawnY = save.playerSpawnY;
      let nextPearls = save.shelterPearls || [];

      if (personalOutcome === 'hibernation') {
        const physRoomId = frozenBodyRef.current?.roomId || activeLoc.id;
        const physLoc = getLocationById(physRoomId);
        if (physLoc?.isShelterRoom) {
          nextLocId = physLoc.id;
          nextSpawnX = Math.round(frozenBodyRef.current?.x ?? player.x);
          nextSpawnY = Math.round(frozenBodyRef.current?.y ?? player.y);
          const otherPearls = (save.shelterPearls || []).filter(p => p.roomId !== physLoc.id);
          const roomItemsList = physLoc.id === activeLoc.id ? items : getOrInitRoomItems(physLoc);
          const curShelterPearls = roomItemsList
            .filter(it => it.type === 'pearl' && (!it.isHeld || it.heldBy === 'player'))
            .map((it, idx) => ({
              id: it.id,
              pearlVariant: it.pearlVariant ?? (idx % 4),
              roomId: physLoc.id,
              x: Math.round(it.isHeld ? nextSpawnX + 12 : it.x),
              y: Math.round(it.isHeld ? nextSpawnY + 24 : it.y),
            }));
          nextPearls = [...otherPearls, ...curShelterPearls];
        }
        nextFood = Math.max(0, foodCountRef.current - cfg.requiredFood);
      } else {
        nextFood = Math.min(cfg.maxFood, save.food ?? 0);
      }

      const savedLoc = getLocationById(nextLocId) || SHELTER_OUTSKIRTS_LOCATION;
      const updatedSave: PlayerSaveData = {
        karma: newKarma,
        maxKarma: MAX_KARMA,
        cycle: nextCycle,
        food: nextFood,
        lastLocationId: savedLoc.id,
        playerSpawnX: nextSpawnX,
        playerSpawnY: nextSpawnY,
        hibernated: personalOutcome === 'hibernation',
        shelterPearls: nextPearls
      };

      playerSaveRef.current = updatedSave;
      setPlayerSave(updatedSave);
      foodCountRef.current = nextFood;
      setFoodCount(nextFood);
      try {
        localStorage.setItem('rain_world_player_progress', JSON.stringify(updatedSave));
      } catch (e) {
        console.warn('Failed to save cycle progress:', e);
      }

      if (personalOutcome === 'hibernation') {
        soundEngine.playKarmaAscend();
      } else {
        if (!isSoundMutedRef.current) soundEngine.playThunder();
      }

      const resolveNames = (ids?: string[]) => {
        if (!ids || ids.length === 0) return [];
        return ids.map((id) => {
          if (id === webRTCManager.localPlayerId) return webRTCManager.localPlayerName;
          return webRTCManager.remotePlayers.get(id)?.name || persistedPeersRef.current.get(id)?.name || id;
        });
      };

      const overlayState: CycleEndOverlayState = {
        outcome: personalOutcome,
        oldKarma,
        newKarma,
        cycleNumber: nextCycle,
        foodCount: foodCountRef.current,
        requiredFood: cfg.requiredFood,
        maxFood: cfg.maxFood,
        shelterName: savedLoc.name,
        pearls: nextPearls,
        survivorNames: resolveNames(survivorIds),
        fallenNames: resolveNames(deadIds),
        reason,
      };
      setCycleEndOverlay(overlayState);
      cycleEndOverlayRef.current = overlayState;

      const savedRegion: RegionId = getRegionByLocationId(savedLoc.id) === 'SD' ? 'SD' : 'SU';
      const freshDur = providedNextDuration ?? getRandomCycleSeconds(savedRegion);
      if (cycleEndResetTimerRef.current !== null) {
        window.clearTimeout(cycleEndResetTimerRef.current);
      }
      cycleEndResetTimerRef.current = window.setTimeout(() => {
        resetWorldForNewCycle(freshDur, savedLoc, updatedSave);
      }, 3400);
    };
    triggerCycleEndFlowRef.current = runCycleEndFlow;

    // Helper to spawn item
    const spawnItem = (type: ItemType, spawnX?: number, spawnY?: number) => {
      const sx = spawnX ?? (player.x + (player.facingRight ? 35 : -35));
      const sy = spawnY ?? (player.y - 10);
      const newItem: WorldItem = {
        id: `${activeLoc.id}-item-${itemIdCounter++}-${Date.now().toString(36)}`,
        type,
        x: Math.max(20, Math.min(activeEnv.width - 20, sx)),
        y: Math.max(30, Math.min(activeEnv.floorY - 6, sy)),
        vx: (Math.random() - 0.5) * 2,
        vy: -2,
        rotation: Math.random() * 0.4 - 0.2,
        isHeld: false,
        isStuck: false,
        isAirborne: false,
        sleeping: false,
        pearlVariant: type === 'pearl' ? Math.floor(Math.random() * 4) : undefined,
        flyAlive: type === 'batfly' ? true : undefined,
        wingPhase: type === 'batfly' ? Math.random() * 10 : undefined,
        flyDecisionTimer: type === 'batfly' ? 0 : undefined,
      };
      items.push(newItem);
      syncRoomItemsCache();
      soundEngine.playPickup();
      setLastAction(`Заспавнено: ${getItemLabel(type)} на (${Math.round(sx)}, ${Math.round(sy)})`);
      if (isWorldAuthority() && webRTCManager.remotePlayers.size > 0) {
        sendAuthoritativeItemsSync();
      }
    };

    const triggerCombatMusic = (kind: 'lizard' | 'pvp' = 'lizard', targetPeerId?: string) => {
      if (kind === 'pvp') {
        pvpCombatTimerRef.current = 60.0;
        if (targetPeerId) {
          pvpTargetPeerIdRef.current = targetPeerId;
        }
      } else {
        lizardCombatTimerRef.current = 60.0;
      }
      if (!isExitingRef.current && !isHibernatingRef.current && !cycleEndTriggeredRef.current && !isColdThreatMusicActive()) {
        musicManager.playCategory('battle');
      }
    };

    // Damage & Stun application function with Monk damage/stun resistance & exact Snowball stats (0.5 dmg, 3.0s stun)
    const applyHit = (
      target: typeof player,
      weapon: WeaponItemType,
      overrideBaseDamage?: number,
      overrideBaseInitStun?: number,
      overrideBaseAddStun?: number
    ) => {
      if (target.state === 'dead') return;
      const cfg = charConfigRef.current;

      const isSnowball = weapon === 'snowball';
      const isSpearWeapon = weapon === 'spear' || weapon === 'explosive_spear';
      const baseDmg = isSnowball ? 0.5 : (overrideBaseDamage ?? (isSpearWeapon ? 1.0 : weapon === 'cherrybomb' ? 0.35 : 0.01));
      const baseInitStun = isSnowball ? 3.0 : (overrideBaseInitStun ?? (isSpearWeapon ? 1.8 : weapon === 'cherrybomb' ? 3.0 : 1.2));
      const baseAddStun = isSnowball ? 3.0 : (overrideBaseAddStun ?? (isSpearWeapon ? 0.8 : 0.5));

      const damage = isSnowball ? 0.5 : Math.round(baseDmg * cfg.incomingDamageMult * 1000) / 1000;
      const initialStun = isSnowball ? 3.0 : roundToOneDecimal(baseInitStun * cfg.incomingStunMult);
      const addedStun = isSnowball ? 3.0 : roundToOneDecimal(baseAddStun * cfg.incomingStunMult);

      const wasAlreadyStunned = target.state === 'stunned' || target.stunTimer > 0;

      // Apply HP damage
      target.hp = Math.max(0, target.hp - damage);
      if (target === player && damage > 0) {
        triggerCombatMusic('pvp');
      }

      const wLabel =
        isSnowball
          ? 'сніжки'
          : weapon === 'explosive_spear'
          ? 'вибухового списа'
          : weapon === 'cherrybomb'
          ? 'бомби-рослини'
          : weapon === 'spear'
          ? 'списа'
          : 'каменя';

      if (target.hp <= 0) {
        target.state = 'dead';
        target.stunTimer = 0;
        target.vy = -3.5;
        player.isClimbing = false;
        setIsDead(true);
        if (isSpearWeapon) {
          soundEngine.triggerConcussionMuffle();
        }
        soundEngine.playHit(weapon);
        if (!isSnowball) soundEngine.playThunder();
        setLastAction(`Слимакокіт загинув від ${wLabel}!`);
      } else {
        if (wasAlreadyStunned) {
          target.stunTimer = roundToOneDecimal(target.stunTimer + addedStun);
          setLastAction(`Удар (${wLabel}) додав +${addedStun.toFixed(1)}с стану гравцю!`);
        } else {
          target.state = 'stunned';
          target.stunTimer = initialStun;
          setLastAction(`Слимакокіт оглушений (${initialStun.toFixed(1)}с)!`);
        }
        target.vy = -2.0;
        player.isClimbing = false;
        soundEngine.playHit(weapon);
      }
    };

    const detonateExplosion = (
      cx: number,
      cy: number,
      radius: number,
      maxDmg: number,
      maxStun: number,
      mode: 'explosive_spear' | 'cherrybomb',
      thrownBy?: string
    ) => {
      if (mode === 'explosive_spear') {
        soundEngine.playExplosion();
        shockwaves.push({ x: cx, y: cy, radius: 10, maxRadius: radius, life: 0.34, maxLife: 0.34, color: '#fb923c' });
        shockwaves.push({ x: cx, y: cy, radius: 4, maxRadius: radius * 0.65, life: 0.24, maxLife: 0.24, color: '#fef08a' });
        spawnSparks(cx, cy, 26, ['#fef08a', '#fb923c', '#ef4444', '#ffffff'], 7.5);
        cameraShakeTimer = 0.38;
        cameraShakeIntensity = 8.5;
      } else {
        soundEngine.playCherryPop();
        setTimeout(() => soundEngine.playCherryPop(), 75);
        setTimeout(() => soundEngine.playCherryPop(), 150);
        shockwaves.push({ x: cx, y: cy, radius: 8, maxRadius: radius, life: 0.28, maxLife: 0.28, color: '#f87171' });
        spawnSparks(cx, cy, 22, ['#fca5a5', '#ef4444', '#fef08a', '#ffffff'], 6.2);
        cameraShakeTimer = 0.24;
        cameraShakeIntensity = 5.5;
      }

      const cfg = charConfigRef.current;
      const aiAttacker = thrownBy ? aiSlugcatsRef.current.get(thrownBy) : undefined;
      const attackerCfg = aiAttacker ? SLUGCAT_CHARACTERS[aiAttacker.characterId] : cfg;
      const useAttackerMult = thrownBy === 'player' || !!aiAttacker;
      const dmgMult = useAttackerMult ? attackerCfg.outgoingDamageMult : 1.0;
      const stunMult = useAttackerMult ? attackerCfg.outgoingStunMult : 1.0;

      // Damage, stun & knockback lizards within blast radius using sectional hitboxes
      let hitLizCount = 0;
      for (const lizEntry of activeRoomLizards) {
        const liz = lizEntry.lizard;
        if (liz.state === 'dead' || liz.pipeTransit) continue;
        const blast = liz.hitTestBlast(cx, cy, radius);
        if (blast.hit) {
          hitLizCount++;
          const falloff = Math.max(0.45, 1 - (blast.dist / radius) * 0.55);
          const dmg = Math.round(maxDmg * falloff * dmgMult * blast.damageMult * 100) / 100;
          const stun = roundToOneDecimal(maxStun * falloff * stunMult * blast.stunMult);
          const pushDirX = blast.dist > 1 ? (blast.closestX - cx) / Math.max(1, Math.hypot(blast.closestX - cx, blast.closestY - cy)) : (liz.facingRight ? -1 : 1);
          const kbVx = pushDirX * (mode === 'explosive_spear' ? 11.5 : 8.5) * falloff;
          const kbVy = -(mode === 'explosive_spear' ? 6.2 : 4.8) * falloff;

          if (isWorldAuthority()) {
            const freedTarget = liz.grabbedTarget;
            const freedPeerId = liz.grabbedPeerId;
            liz.takeDamage(dmg, stun);
            liz.vx += kbVx;
            liz.vy += kbVy;
            if (freedTarget === 'player' && player.hp > 0 && player.state !== 'dead') {
              player.stunTimer = 0;
              player.state = 'normal';
              player.vy = -3.0;
            } else if (freedTarget === 'peer' && freedPeerId) {
              const freedAi = aiSlugcatsRef.current.get(freedPeerId);
              if (freedAi && freedAi.hp > 0 && freedAi.state !== 'dead') {
                freedAi.stunTimer = 0;
                freedAi.state = 'normal';
                freedAi.vy = -3.0;
              }
            }
            sendAuthoritativeLizardsSync();
          } else {
            webRTCManager.broadcastPacket({
              type: 'LIZARD_HIT',
              senderId: webRTCManager.localPlayerId,
              lizardId: liz.id,
              room: activeLoc.id,
              weaponType: mode,
              damage: dmg,
              stunDuration: stun,
              knockbackVx: kbVx,
              knockbackVy: kbVy
            });
          }
        }
      }

      // Blast knockback / self-damage if player stands right next to blast (never kill a grabbed player during rescue!)
      const isPlayerGrabbed = activeRoomLizards.some(e => e.lizard.grabbedTarget === 'player');
      if (!safariModeRef.current && !isPlayerGrabbed) {
        const pCx = player.x + player.width / 2;
        const pCy = player.y + player.height / 2;
        const pDist = Math.hypot(pCx - cx, pCy - cy);
        if (pDist <= radius * 0.72 && player.state !== 'dead') {
          const falloff = Math.max(0.3, 1 - (pDist / (radius * 0.72)) * 0.7);
          const pushDirX = pDist > 1 ? (pCx - cx) / pDist : 1;
          player.vx += pushDirX * (mode === 'explosive_spear' ? 8.5 : 6.0) * falloff;
          player.vy = -4.5 * falloff;
          player.isGrounded = false;
          player.isClimbing = false;
          if (pDist < radius * 0.45) {
            applyHit(player, mode, mode === 'explosive_spear' ? 0.55 : 0.08, mode === 'explosive_spear' ? 2.0 : 1.4, 0.8);
          }
        }
      }

      // AI Slugcat blast damage / knockback in Safari Mode & New Year Bots Mode
      let hitAiCount = 0;
      if (safariModeRef.current || newYearModeRef.current === 'bots') {
        for (const ai of aiSlugcatsRef.current.values()) {
          if (ai.roomId !== activeLoc.id || ai.state === 'dead' || ai.pipeTransit) continue;
          const isAiGrabbed = activeRoomLizards.some(e => e.lizard.grabbedTarget === 'peer' && e.lizard.grabbedPeerId === ai.id);
          if (isAiGrabbed) continue;
          const aDist = Math.hypot((ai.x + ai.width / 2) - cx, (ai.y + ai.height / 2) - cy);
          if (aDist <= radius * 0.72) {
            const falloff = Math.max(0.3, 1 - (aDist / (radius * 0.72)) * 0.7);
            const pushDirX = aDist > 1 ? ((ai.x + ai.width / 2) - cx) / aDist : 1;
            ai.vx += pushDirX * (mode === 'explosive_spear' ? 8.5 : 6.0) * falloff;
            ai.vy = -4.5 * falloff;
            ai.isGrounded = false;
            ai.isClimbing = false;
            if (aDist < radius * 0.45) {
              hitAiCount++;
              ai.applyProjectileHit(
                mode,
                mode === 'explosive_spear' ? 0.55 * dmgMult : 0.08 * dmgMult,
                (mode === 'explosive_spear' ? 2.0 : 1.4) * stunMult
              );
            }
          }
        }
      }

      // Remote peer blast hit sync
      let hitPeerId: string | undefined;
      if (thrownBy === 'player') {
        for (const rp of webRTCManager.remotePlayers.values()) {
          if (rp.room !== activeLoc.id || rp.state === 'dead') continue;
          const rDist = Math.hypot((rp.x + 12) - cx, (rp.y + 19) - cy);
          if (rDist <= radius * 0.85) {
            hitPeerId = rp.id;
            distributedSimulation.registerClientSideHit(
              rp.id,
              mode,
              cx,
              cy,
              cfg.outgoingDamageMult,
              cfg.outgoingStunMult
            );
          }
        }
        if (hitPeerId) {
          triggerCombatMusic('pvp', hitPeerId);
        } else if (hitLizCount > 0 || hitAiCount > 0) {
          triggerCombatMusic(hitAiCount > 0 ? 'pvp' : 'lizard');
        }
      }

      // Knock nearby loose items and stun nearby batflies
      for (const other of items) {
        if (other.isHeld || other.isStuck) continue;
        const oDist = Math.hypot(other.x - cx, other.y - cy);
        if (oDist <= radius && oDist > 1) {
          const push = (1 - oDist / radius) * 7.5;
          other.sleeping = false;
          other.vx += ((other.x - cx) / oDist) * push;
          other.vy -= 2.5 + push * 0.4;
          if (other.type === 'batfly') {
            other.flyStunTimer = 5.0;
          }
        }
      }

      if (hitLizCount > 0) {
        setLastAction(
          mode === 'explosive_spear'
            ? `💥 Вибуховий спис підірвав ящера (стан до ${maxStun.toFixed(1)}с)!`
            : `🍒💥 Бомба-рослина оглушила ящера (${maxStun.toFixed(1)}с) і відкинула його!`
        );
      } else {
        setLastAction(mode === 'explosive_spear' ? '💥 Потужний вибух списа!' : '🍒💥 Гучний хлопок бомби-рослини!');
      }
    };

    // Grab / Pick up item handler (including pulling stuck spears out of bodies/walls & catching batflies)
    let lastGrabTimestamp = 0;
    const handleGrab = () => {
      if (safariModeRef.current) {
        if (safariPossessingRef.current && safariSelectedRef.current) {
          safariActionPulseRef.current.grab = true;
        }
        return;
      }
      if (player.state !== 'normal' || isSpectatingRef.current || cycleEndOverlayRef.current) return;

      const now = performance.now();
      if (now - lastGrabTimestamp < 170) {
        return; // Prevent accidental double-trigger on tap release
      }
      lastGrabTimestamp = now;

      // Cancel eating if currently eating
      if (isEating) {
        isEating = false;
        eatingTimer = 0;
        setIsEating(false);
        setEatingProgress(0);
        if (!controlsRef.current.down) {
          player.crouching = false;
        }
      }

      // If already holding an item, drop it
      if (player.heldItem) {
        const item = player.heldItem;
        item.isHeld = false;
        item.heldBy = undefined;
        item.isStuck = false;
        item.stuckTarget = undefined;
        item.stuckWallNormal = undefined;
        item.x = player.x + (player.facingRight ? 18 : -18);
        item.y = player.y + 12;
        item.vx = player.facingRight ? 1.8 : -1.8;
        item.vy = 0.5;
        item.isAirborne = false;
        item.sleeping = false;
        if (item.type === 'batfly' && item.flyAlive !== false) {
          item.flyStunTimer = 0.45; // Brief flutter release delay
        }
        player.heldItem = null;
        setHeldItemType(null);
        if (item.type === 'pearl') soundEngine.playPearlChime();
        else soundEngine.playPickup();
        setLastAction(`Покладено: ${getItemLabel(item.type)}`);

        // Broadcast drop across WebRTC
        webRTCManager.broadcastPacket({
          type: 'ITEM_DROP',
          senderId: webRTCManager.localPlayerId,
          itemId: item.id,
          itemType: item.type,
          x: item.x,
          y: item.y,
          vx: item.vx,
          vy: item.vy,
          room: activeLoc.id
        });
        syncRoomItemsCache();
        if (isWorldAuthority() && webRTCManager.remotePlayers.size > 0) {
          sendAuthoritativeItemsSync();
        }
        return;
      }

      // Find closest item within reach (generous reach for running, jumping, and mid-air batfly catching)
      let closestItem: WorldItem | null = null;
      let closestDist = 92;

      const px = player.x + player.width / 2;
      const py = player.y + player.height / 2;
      const forwardDir = player.facingRight ? 1 : -1;
      const reachFrontX = px + forwardDir * 18;

      for (const item of items) {
        if (item.isHeld || item.explosiveArmed) continue;

        let effItemX = item.x;
        if ((item.type === 'spear' || item.type === 'explosive_spear') && !item.isStuck) {
          effItemX = Math.max(item.x - 18, Math.min(item.x + 18, reachFrontX));
        }

        const dx = Math.abs(effItemX - reachFrontX);
        const dy = Math.abs(item.y - py);
        const reachX = item.type === 'batfly' ? 92 : 85;
        const reachY = item.type === 'batfly' ? 74 : 60;

        if (dx <= reachX && dy <= reachY) {
          const dist = Math.hypot(dx, dy);
          if (dist < closestDist) {
            closestDist = dist;
            closestItem = item;
          }
        }
      }

      if (closestItem) {
        const wasStuckInCreature = closestItem.isStuck && closestItem.stuckTarget;
        const wasStuckInWall = closestItem.isStuck && !closestItem.stuckTarget;

        closestItem.isHeld = true;
        closestItem.heldBy = 'player';
        closestItem.isStuck = false;
        closestItem.stuckTarget = undefined;
        closestItem.stuckWallNormal = undefined;
        closestItem.isAirborne = false;
        closestItem.sleeping = false;
        closestItem.vx = 0;
        closestItem.vy = 0;
        player.heldItem = closestItem;
        setHeldItemType(closestItem.type);
        if (closestItem.type === 'pearl') soundEngine.playPearlChime();
        else soundEngine.playPickup();

        webRTCManager.broadcastPacket({
          type: 'ITEM_PICKUP',
          senderId: webRTCManager.localPlayerId,
          itemId: closestItem.id,
          itemType: closestItem.type,
          x: closestItem.x,
          y: closestItem.y,
          room: activeLoc.id
        });
        syncRoomItemsCache();
        if (isWorldAuthority() && webRTCManager.remotePlayers.size > 0) {
          sendAuthoritativeItemsSync();
        }

        const typeLabel = getItemLabel(closestItem.type);

        if (wasStuckInCreature) {
          setLastAction(`Витягнуто ${typeLabel.toLowerCase()} з тіла!`);
        } else if (wasStuckInWall) {
          setLastAction(`Витягнуто ${typeLabel.toLowerCase()} зі стіни!`);
        } else if (closestItem.type === 'berry') {
          setLastAction(`Підібрано Ягоду! Натисніть кнопку «ЇСТИ» щоб поповнити їжу.`);
        } else if (closestItem.type === 'batfly') {
          setLastAction(`🦇 Спіймано Муху-кажана! Натисніть «ЇСТИ» (+1 їжі).`);
        } else if (closestItem.type === 'pearl') {
          setLastAction(`🦪 Знайдено Перлину! Віднесіть в укриття, щоб зберегти між циклами.`);
        } else if (closestItem.type === 'explosive_spear') {
          setLastAction(`🧨 Взято Вибуховий спис! Кидок [X] підірве ціль!`);
        } else if (closestItem.type === 'cherrybomb') {
          setLastAction(`🍒 Взято Бомбу-рослину! Кидок [X] оглушить ящера!`);
        } else {
          setLastAction(`Підібрано: ${typeLabel} (Клавіша X або кнопка КИД)`);
        }
      }
    };

    // Throw held item handler
    let lastThrowTimestamp = 0;
    const handleThrow = () => {
      if (safariModeRef.current) {
        if (safariPossessingRef.current && safariSelectedRef.current) {
          if (safariSelectedRef.current.type === 'slugcat') {
            safariActionPulseRef.current.throwItem = true;
          } else {
            safariActionPulseRef.current.grab = true;
          }
        }
        return;
      }
      if (player.state !== 'normal' || isSpectatingRef.current || cycleEndOverlayRef.current || !player.heldItem) return;

      const now = performance.now();
      if (now - lastThrowTimestamp < 170) return;
      lastThrowTimestamp = now;

      if (isEating) {
        isEating = false;
        eatingTimer = 0;
        setIsEating(false);
        setEatingProgress(0);
        if (!controlsRef.current.down) {
          player.crouching = false;
        }
      }

      const item = player.heldItem;
      const dir = player.facingRight ? 1 : -1;

      item.isHeld = false;
      item.heldBy = undefined;
      item.isStuck = false;
      item.stuckTarget = undefined;
      item.stuckWallNormal = undefined;
      item.x = player.chest.x + (dir * 16);
      item.y = player.chest.y + 1;
      item.isAirborne = item.type !== 'batfly';
      item.sleeping = false;
      item.thrownBy = 'player';

      if (item.type === 'spear' || item.type === 'explosive_spear') {
        item.vx = dir * 26.5;
        item.vy = 0.55;
        item.rotation = Math.atan2(item.vy, item.vx);
      } else if (item.type === 'cherrybomb') {
        item.vx = dir * 16.5;
        item.vy = -1.6;
        item.rotation = 0;
        item.explosiveArmed = true;
        item.fuseTimer = 0.55;
        item.cherryPopCount = 2;
        soundEngine.playCherryPop();
      } else if (item.type === 'rock') {
        item.vx = dir * 18.5;
        item.vy = 0.75;
        item.rotation = 0;
      } else if (item.type === 'snowball') {
        item.vx = dir * 19.5;
        item.vy = -0.65;
        item.rotation = 0;
      } else if (item.type === 'batfly') {
        item.vx = dir * 5.2;
        item.vy = -2.2;
        item.rotation = 0;
        item.flyStunTimer = item.flyAlive === false ? 0 : 0.5;
      } else {
        item.vx = dir * 14.5;
        item.vy = 0.65;
        item.rotation = 0;
      }

      if (item.type === 'spear' || item.type === 'explosive_spear' || item.type === 'rock' || item.type === 'cherrybomb' || item.type === 'snowball') {
        const speed = Math.hypot(item.vx, item.vy);
        if (speed > 1) {
          const dirX = item.vx / speed;
          const dirY = item.vy / speed;

          for (const rp of webRTCManager.remotePlayers.values()) {
            if (rp.state === 'dead' || rp.room !== activeLoc.id) continue;
            const tx = rp.x + 12;
            const ty = rp.y + 19;
            const dx = tx - item.x;
            const dy = ty - item.y;
            const proj = dx * dirX + dy * dirY;
            if (proj > 10 && proj < 750) {
              const closestX = item.x + dirX * proj;
              const closestY = item.y + dirY * proj;
              const perpDist = Math.hypot(tx - closestX, ty - closestY);
              if (perpDist < 38) {
                pvpCombatTimerRef.current = 60.0;
                pvpTargetPeerIdRef.current = rp.id;
                webRTCManager.broadcastPacket({
                  type: 'PVP_COMBAT_TRIGGER',
                  senderId: webRTCManager.localPlayerId,
                  targetId: rp.id,
                  room: activeLoc.id
                });
                break;
              }
            }
          }
        }
      }

      player.heldItem = null;
      setHeldItemType(null);
      syncRoomItemsCache();
      soundEngine.playThrow();
      setLastAction(`Кинуто: ${getItemLabel(item.type)}!`);

      webRTCManager.broadcastPacket({
        type: 'THROW_ITEM',
        senderId: webRTCManager.localPlayerId,
        itemId: item.id,
        itemType: item.type,
        x: item.x,
        y: item.y,
        vx: item.vx,
        vy: item.vy,
        rotation: item.rotation,
        room: activeLoc.id
      });
      if (isWorldAuthority() && webRTCManager.remotePlayers.size > 0) {
        sendAuthoritativeItemsSync();
      }
    };

    // Eating food handler (Berries & Batflies)
    let isEating = false;
    let eatingTimer = 0;
    let nibbleTimer = 0;
    let eatingSlowdownTimer = 0;

    const handleToggleEat = () => {
      if (safariModeRef.current) {
        if (safariPossessingRef.current && safariSelectedRef.current?.type === 'slugcat') {
          safariActionPulseRef.current.eat = true;
        }
        return;
      }
      if (player.state !== 'normal' || isSpectatingRef.current || cycleEndOverlayRef.current) return;

      if (!player.heldItem || !isEdibleItemType(player.heldItem.type)) {
        setLastAction("Щоб їсти, візьміть ягоду або муху-кажана в лапи!");
        return;
      }

      const cfg = charConfigRef.current;
      if (foodCountRef.current >= cfg.maxFood) {
        setLastAction(`Шлунок вже повний! (${cfg.maxFood} / ${cfg.maxFood} ячейок: ${cfg.requiredFood} обов'язкові + ${cfg.extraFood} додаткові)`);
        return;
      }

      if (isEating) {
        isEating = false;
        eatingTimer = 0;
        setIsEating(false);
        setEatingProgress(0);
        if (!controlsRef.current.down) {
          player.crouching = false;
        }
        setLastAction("Поїдання перервано.");
      } else {
        isEating = true;
        eatingTimer = 0;
        nibbleTimer = 0;
        setIsEating(true);
        setEatingProgress(0);
        setLastAction(
          player.heldItem.type === 'batfly'
            ? "Поїдання мухи-кажана... Не рухайтесь!"
            : "Початок поїдання ягоди... Не рухайтесь під час їжі!"
        );
        if (!isSoundMutedRef.current) soundEngine.playEatNibble();
      }
    };

    triggerGrabRef.current = handleGrab;
    triggerThrowRef.current = handleThrow;
    triggerEatRef.current = handleToggleEat;
    getShelterPearlsSnapshotRef.current = () => {
      const shelterId = activeLoc.id;
      return items
        .filter((it) => it.type === 'pearl' && (!it.isHeld || it.heldBy === 'player'))
        .map((it, idx) => ({
          id: it.id,
          pearlVariant: it.pearlVariant ?? (idx % 4),
          roomId: shelterId,
          x: Math.round(it.isHeld ? Math.max(80, Math.min(activeEnv.width - 80, player.x + 12)) : it.x),
          y: Math.round(it.isHeld ? Math.min(activeEnv.floorY - 8, player.y + 24) : it.y),
        }));
    };

    // Piggyback carrying mechanic:
    // "додай кнопку підйома єслі підійти до ігрока який оглушон або який зажав кнопку вниз то його можна взять на спину..."
    const handleTogglePiggyback = () => {
      if (player.state !== 'normal' || isSpectatingRef.current || cycleEndOverlayRef.current) return;
      if (carriedPlayerIdRef.current) {
        carriedPlayerIdRef.current = null;
        setCarriedPlayerId(null);
        soundEngine.playPickup();
        setLastAction('Ви скинули гравця зі спини.');
        return;
      }

      // Check nearby eligible peer (crouching or stunned, within 44px in same room)
      const cand = Array.from(webRTCManager.remotePlayers.values()).find(rp => 
        rp.room === activeLoc.id &&
        (rp.stunTimer > 0 || rp.crouching) &&
        Math.hypot((player.x + 12) - (rp.x + 12), (player.y + 19) - (rp.y + 19)) < 44
      );

      if (cand) {
        carriedPlayerIdRef.current = cand.id;
        setCarriedPlayerId(cand.id);
        soundEngine.playPickup();
        setLastAction(`Ви взяли гравця ${cand.name} на спину! (-10% швидкості та стрибка)`);
      }
    };

    triggerPiggybackRef.current = handleTogglePiggyback;

    // Debug trigger assignments
    triggerSpawnSpearRef.current = () => spawnItem('spear');
    triggerSpawnRockRef.current = () => spawnItem('rock');
    triggerSpawnBerryRef.current = () => spawnItem('berry');
    triggerClearItemsRef.current = () => {
      items.length = 0;
      player.heldItem = null;
      setHeldItemType(null);
      if (isEating) {
        isEating = false;
        eatingTimer = 0;
        setIsEating(false);
        setEatingProgress(0);
        if (!controlsRef.current.down) {
          player.crouching = false;
        }
      }
      syncRoomItemsCache();
      setLastAction('Всі предмети очищено з карти');
    };

    triggerAddFoodRef.current = () => {
      const cfg = charConfigRef.current;
      const nextFood = Math.min(cfg.maxFood, foodCountRef.current + 1);
      foodCountRef.current = nextFood;
      setFoodCount(nextFood);
      setJustFilledIndex(nextFood - 1);
      setTimeout(() => setJustFilledIndex(null), 800);
      if (!isSoundMutedRef.current) soundEngine.playEatComplete();
      setLastAction(`Додано +1 ячейку їжі (${nextFood} / ${cfg.maxFood}: ${Math.min(cfg.requiredFood, nextFood)} обов'язк. + ${Math.max(0, nextFood - cfg.requiredFood)} додатк.)`);
    };

    triggerResetFoodRef.current = () => {
      const cfg = charConfigRef.current;
      foodCountRef.current = 0;
      setFoodCount(0);
      setLastAction(`Їжу скинуто до 0 / ${cfg.maxFood}`);
    };

    triggerResetNpcRef.current = () => {
      if (pinkLizard) {
        pinkLizard.hp = 3.5;
        pinkLizard.state = 'patrol';
        pinkLizard.stunTimer = 0;
        const safe = resolveSafeLizardSpawn(
          activeLoc,
          activeEnv.denData?.spawnX ?? activeLoc.npcSpawn?.x,
          activeEnv.denData?.spawnY ?? activeLoc.npcSpawn?.y
        );
        pinkLizard.x = safe.x;
        pinkLizard.y = safe.y;
        pinkLizard.resetProceduralPose(safe.x, safe.y);
        setLastAction('Ящера відновлено (3.5 HP)!');
      }
    };

    triggerStunNpcRef.current = (duration: number) => {
      if (pinkLizard) {
        pinkLizard.stunTimer = Math.max(pinkLizard.stunTimer, duration);
        pinkLizard.state = 'stunned';
        setLastAction(`Ящер оглушений на ${duration.toFixed(1)}с!`);
      }
    };

    triggerDamageNpcRef.current = (amount: number) => {
      if (pinkLizard) {
        pinkLizard.takeDamage(amount, 1.5);
        setLastAction(`Завдано ${amount} шкоди ящеру. HP: ${pinkLizard.hp.toFixed(1)} / 3.5`);
      }
    };

    triggerStunRef.current = (duration: number) => {
      if (player.state === 'dead') return;
      if (player.state === 'stunned') {
        player.stunTimer += duration;
      } else {
        player.state = 'stunned';
        player.stunTimer = duration;
      }
      player.isClimbing = false;
      player.vy = -2.5;
      setLastAction(`Слимакокіт оглушений на ${duration.toFixed(1)}с!`);
    };

    triggerDamageRef.current = (amount: number) => {
      player.hp = Math.max(0, player.hp - amount);
      if (player.hp <= 0) {
        player.state = 'dead';
        player.isClimbing = false;
        player.vy = -3.5;
        setLastAction('Слимакокіт загинув! (Втрачено 1 HP)');
        if (!isSoundMutedRef.current) soundEngine.playThunder();
      }
    };

    triggerForceDeathRef.current = (reason: string) => {
      if (player.state === 'dead') return;
      player.hp = 0;
      player.state = 'dead';
      player.stunTimer = 0;
      player.isClimbing = false;
      player.vy = -2.8;
      setIsDead(true);
      setLastAction(reason);
      if (!isSoundMutedRef.current) soundEngine.playThunder();
    };

    triggerResetPosRef.current = () => {
      const cfg = charConfigRef.current;
      const safe = resolveSafeSpawn(activeLoc);
      player.x = safe.x;
      player.y = safe.y;
      player.vx = 0;
      player.vy = 0;
      player.state = 'normal';
      player.hp = cfg.maxHp;
      player.maxHp = cfg.maxHp;
      player.stunTimer = 0;
      player.ragdollAngle = 0;
      playerPosRef.current = { x: player.x, y: player.y };
      setIsDead(false);
      soundEngine.resetConcussion();
      const vw = CANVAS_WIDTH / zoomRef.current;
      const vh = CANVAS_HEIGHT / zoomRef.current;
      camera.x = Math.max(0, Math.min(Math.max(0, activeEnv.width - vw), (player.x + 12) - vw / 2));
      camera.y = Math.max(0, Math.min(Math.max(0, activeEnv.height - vh), (player.y + 19) - vh / 2));
      setLastAction('Позицію скинуто на старт.');
    };

    // ---------------- WebRTC Authoritative World & Item Synchronizers ----------------
    const sendAuthoritativeItemsSync = (targetPeerId?: string, requestedRoomId?: string) => {
      const targetRoomId = requestedRoomId || activeLoc.id;
      let roomItemList: WorldItem[];
      if (targetRoomId === activeLoc.id) {
        roomItemList = items;
      } else {
        const destLoc = getLocationById(targetRoomId);
        if (!destLoc) return;
        roomItemList = getOrInitRoomItems(destLoc);
      }

      const syncPacket: NetworkPacket = {
        type: 'ITEMS_SYNC',
        senderId: webRTCManager.localPlayerId,
        room: targetRoomId,
        items: roomItemList.map(it => ({
          id: it.id,
          type: it.type,
          x: Math.round(it.x * 10) / 10,
          y: Math.round(it.y * 10) / 10,
          vx: Math.round(it.vx * 100) / 100,
          vy: Math.round(it.vy * 100) / 100,
          rotation: it.rotation,
          isHeld: !!it.isHeld,
          heldBy: it.heldBy,
          isStuck: !!it.isStuck,
          stuckTarget: it.stuckTarget,
          stuckWallNormal: it.stuckWallNormal,
          stuckAngle: it.stuckAngle,
          isAirborne: !!it.isAirborne,
          pearlVariant: it.pearlVariant,
          flyAlive: it.flyAlive
        }))
      };
      if (targetPeerId) {
        webRTCManager.sendPacketToPeer(targetPeerId, syncPacket);
      } else {
        webRTCManager.broadcastPacket(syncPacket);
      }
    };

    const sendAuthoritativeLizardsSync = (targetPeerId?: string) => {
      if (!isWorldAuthority()) return;
      const syncPacket: NetworkPacket = {
        type: 'LIZARDS_SYNC',
        senderId: webRTCManager.localPlayerId,
        timestamp: Date.now(),
        lizards: Array.from<LizardStoreEntry>(cycleLizardsRef.current.values()).map((e) => e.lizard.toNetworkSnapshot(e.roomId))
      };
      if (targetPeerId) {
        webRTCManager.sendPacketToPeer(targetPeerId, syncPacket);
      } else {
        webRTCManager.broadcastPacket(syncPacket);
      }
    };

    const sendOfflinePeersSync = (targetPeerId?: string) => {
      if (!isWorldAuthority()) return;
      const bodies: RemotePlayer[] = [];
      for (const rec of persistedPeersRef.current.values()) {
        if (!rec.connected && !webRTCManager.remotePlayers.has(rec.id)) {
          bodies.push({
            ...rec,
            offline: true,
          });
        }
      }
      const pkt: NetworkPacket = {
        type: 'OFFLINE_PEERS_SYNC',
        senderId: webRTCManager.localPlayerId,
        bodies,
      };
      if (targetPeerId) {
        webRTCManager.sendPacketToPeer(targetPeerId, pkt);
      } else {
        webRTCManager.broadcastPacket(pkt);
      }
    };

    // ---------------- WebRTC Multiplayer & Simulation Listeners ----------------
    const unregisterPeerList = webRTCManager.onPeerListChange((peers) => {
      setConnectedPeersCount(peers.length);
      setNetworkPing(webRTCManager.getAveragePing());

      if (isWorldAuthority()) {
        const connectedIds = new Set(peers.map(p => p.id));
        let changedDisconnect = false;
        for (const rec of persistedPeersRef.current.values()) {
          if (rec.connected && !connectedIds.has(rec.id)) {
            rec.connected = false;
            changedDisconnect = true;
          }
        }
        sendAuthoritativeItemsSync();
        sendAuthoritativeLizardsSync();
        if (changedDisconnect) {
          sendOfflinePeersSync();
        }
      } else if (webRTCManager.connectionStatus === 'connected') {
        webRTCManager.broadcastPacket({
          type: 'REQUEST_WORLD_SYNC',
          senderId: webRTCManager.localPlayerId,
          senderName: webRTCManager.localPlayerName,
          characterId: charConfigRef.current.id,
          room: activeLoc.id
        });
      }
    });

    const unregisterStatus = webRTCManager.onStatusChange((status) => {
      setNetworkStatus(status);
      setConnectedPeersCount(webRTCManager.getConnectedPeerCount());
      setNetworkPing(webRTCManager.getAveragePing());
      if (status === 'error' && webRTCManager.lastError) {
        setLastAction(`❌ ${webRTCManager.lastError}`);
      } else if (status === 'connected') {
        if (!isWorldAuthority()) {
          items.length = 0;
          if (player.heldItem) items.push(player.heldItem);
          webRTCManager.broadcastPacket({
            type: 'REQUEST_WORLD_SYNC',
            senderId: webRTCManager.localPlayerId,
            senderName: webRTCManager.localPlayerName,
            characterId: charConfigRef.current.id,
            room: activeLoc.id
          });
        } else {
          sendAuthoritativeItemsSync();
          sendAuthoritativeLizardsSync();
          sendOfflinePeersSync();
        }
      }
    });

    // Client-Side Hit Registration listener
    const unregisterHit = distributedSimulation.onHitReceived((hit) => {
      if (player.state === 'dead' || player.state === 'sleeping') return;
      applyHit(player, hit.weaponType, hit.damage, hit.stunDuration, roundToOneDecimal(hit.stunDuration * 0.45));
      pvpCombatTimerRef.current = 60.0;
      pvpTargetPeerIdRef.current = hit.attackerId;
      if (!isColdThreatMusicActive()) {
        musicManager.playCategory('battle');
      }
    });

    // P2P DataChannel packet dispatcher
    const unregisterPackets = webRTCManager.onPacket((packet) => {
      if (packet.type === 'REQUEST_ITEMS_SYNC') {
        if (isWorldAuthority()) {
          if (packet.room) {
            remoteWatchedRoomsRef.current.set(packet.room, Date.now() + 8000);
          }
          sendAuthoritativeItemsSync(packet.senderId, packet.room);
          sendAuthoritativeLizardsSync(packet.senderId);
        }
      } else if (packet.type === 'REQUEST_WORLD_SYNC') {
        if (isWorldAuthority()) {
          if (packet.room) {
            remoteWatchedRoomsRef.current.set(packet.room, Date.now() + 8000);
          }
          // Restore disconnected/dead peer state ONLY during normal active cycle (never during cycle transition)
          let savedRecord =
            (!cycleEndTriggeredRef.current && Date.now() >= newCycleGraceUntilRef.current)
              ? persistedPeersRef.current.get(packet.senderId)
              : undefined;
          if (!savedRecord && packet.senderName && !cycleEndTriggeredRef.current && Date.now() >= newCycleGraceUntilRef.current) {
            const norm = packet.senderName.trim().toLowerCase();
            if (norm && norm !== 'slugcat' && norm !== 'слимакокіт') {
              for (const rec of persistedPeersRef.current.values()) {
                if (!rec.connected && rec.name.trim().toLowerCase() === norm) {
                  savedRecord = rec;
                  persistedPeersRef.current.delete(rec.id);
                  savedRecord.id = packet.senderId;
                  persistedPeersRef.current.set(packet.senderId, savedRecord);
                  break;
                }
              }
            }
          }

          if (savedRecord) {
            savedRecord.connected = true;
            savedRecord.restoreGraceUntil = Date.now() + 1800;
            webRTCManager.sendPacketToPeer(packet.senderId, {
              type: 'PEER_STATE_RESTORE',
              senderId: webRTCManager.localPlayerId,
              targetId: packet.senderId,
              room: savedRecord.room,
              x: savedRecord.x,
              y: savedRecord.y,
              facingRight: savedRecord.facingRight,
              state: savedRecord.state,
              hp: savedRecord.hp,
              maxHp: savedRecord.maxHp,
              stunTimer: savedRecord.stunTimer,
              heldItem: savedRecord.heldItem,
              foodCount: savedRecord.foodCount,
            });
            sendAuthoritativeItemsSync(packet.senderId, savedRecord.room);
            sendOfflinePeersSync();
          } else {
            sendAuthoritativeItemsSync(packet.senderId, packet.room);
            sendOfflinePeersSync(packet.senderId);
          }

          sendAuthoritativeLizardsSync(packet.senderId);
          webRTCManager.sendPacketToPeer(packet.senderId, {
            type: 'CYCLE_SYNC',
            hostId: webRTCManager.localPlayerId,
            cycleRemainingSeconds: cycleSecondsLeftRef.current,
            isRainFlooding: cycleSecondsLeftRef.current <= 0
          });
        }
      } else if (packet.type === 'PEER_STATE_RESTORE') {
        if (packet.targetId === webRTCManager.localPlayerId && !cycleEndTriggeredRef.current && Date.now() >= newCycleGraceUntilRef.current) {
          frozenBodyRef.current = null;
          const destLoc = getLocationById(packet.room) || activeLoc;
          player.facingRight = packet.facingRight;
          player.hp = packet.hp;
          player.maxHp = packet.maxHp;
          player.stunTimer = packet.stunTimer;
          player.state = packet.state;
          if (typeof packet.foodCount === 'number') {
            foodCountRef.current = packet.foodCount;
            setFoodCount(packet.foodCount);
          }

          if (packet.room !== activeLoc.id) {
            transitionToLocation(destLoc, packet.x, packet.y);
          } else {
            player.x = packet.x;
            player.y = packet.y;
            player.vx = 0;
            player.vy = 0;
          }

          if (packet.state === 'dead') {
            freezeLocalPlayerBody('dead');
            setIsDead(true);
            setIsSpectating(false);
            setLastAction('💀 Ви вже загинули в цьому циклі — очікуйте завершення циклу!');
          } else if (packet.state === 'sleeping') {
            freezeLocalPlayerBody('sleeping');
            setIsDead(false);
            setIsSpectating(true);
            const living = Array.from(webRTCManager.remotePlayers.values()).filter(p => p.state !== 'dead' && p.state !== 'sleeping');
            if (living.length > 0) setSpectatedPeerId(living[0].id);
            setLastAction('😴 Ваш слимакокіт уже спить в укритті цього циклу!');
          } else {
            setIsDead(false);
            setIsSpectating(false);
            setLastAction('🔄 Відновлено ваше місце та стан у поточному циклі!');
          }
        }
      } else if (packet.type === 'OFFLINE_PEERS_SYNC') {
        offlineBodiesRef.current.clear();
        for (const body of packet.bodies) {
          if (body.id !== webRTCManager.localPlayerId) {
            offlineBodiesRef.current.set(body.id, { ...body, offline: true });
          }
        }
      } else if (packet.type === 'CYCLE_ENDED') {
        triggerCycleEndFlowRef.current?.(
          packet.outcome,
          packet.nextCycleDuration,
          packet.survivorIds,
          packet.deadIds,
          packet.reason
        );
      } else if (packet.type === 'THROW_ITEM') {
        if (packet.room === activeLoc.id) {
          const isSpearNet = packet.itemType === 'spear' || packet.itemType === 'explosive_spear';
          const isCherryNet = packet.itemType === 'cherrybomb';
          let existing = items.find(it => (packet.itemId && it.id === packet.itemId) || it.heldBy === packet.senderId);
          if (existing) {
            existing.isHeld = false;
            existing.heldBy = undefined;
            existing.isStuck = false;
            existing.stuckTarget = undefined;
            existing.stuckWallNormal = undefined;
            existing.isAirborne = packet.itemType !== 'batfly';
            existing.sleeping = false;
            existing.thrownBy = 'npc';
            existing.x = packet.x;
            existing.y = packet.y;
            existing.vx = packet.vx;
            existing.vy = packet.vy;
            existing.rotation = packet.rotation ?? (isSpearNet ? Math.atan2(packet.vy, packet.vx) : 0);
            if (isCherryNet) {
              existing.explosiveArmed = true;
              existing.fuseTimer = 0.55;
              existing.cherryPopCount = 2;
            }
          } else {
            items.push({
              id: packet.itemId || `net-throw-${Date.now()}-${Math.random()}`,
              type: packet.itemType,
              x: packet.x,
              y: packet.y,
              vx: packet.vx,
              vy: packet.vy,
              rotation: packet.rotation ?? (isSpearNet ? Math.atan2(packet.vy, packet.vx) : 0),
              isHeld: false,
              isStuck: false,
              isAirborne: packet.itemType !== 'batfly',
              sleeping: false,
              thrownBy: 'npc',
              explosiveArmed: isCherryNet ? true : undefined,
              fuseTimer: isCherryNet ? 0.55 : undefined,
              cherryPopCount: isCherryNet ? 2 : undefined,
              flyAlive: packet.itemType === 'batfly' ? true : undefined,
            });
          }

          const speed = Math.hypot(packet.vx, packet.vy);
          if (speed > 1 && player.state !== 'dead') {
            const dirX = packet.vx / speed;
            const dirY = packet.vy / speed;
            const tx = player.x + 12;
            const ty = player.y + 19;
            const dx = tx - packet.x;
            const dy = ty - packet.y;
            const proj = dx * dirX + dy * dirY;
            if (proj > 10 && proj < 750) {
              const closestX = packet.x + dirX * proj;
              const closestY = packet.y + dirY * proj;
              const perpDist = Math.hypot(tx - closestX, ty - closestY);
              if (perpDist < 38) {
                pvpCombatTimerRef.current = 60.0;
                pvpTargetPeerIdRef.current = packet.senderId;
              }
            }
          }

          const rp = webRTCManager.remotePlayers.get(packet.senderId);
          if (rp) rp.heldItem = null;
          syncRoomItemsCache();
          soundEngine.playThrow();
          setLastAction(`Гравець кинув ${getItemLabel(packet.itemType).toLowerCase()}!`);
        } else if (isWorldAuthority()) {
          const roomLoc = getLocationById(packet.room);
          if (roomLoc) {
            const roomItems = getOrInitRoomItems(roomLoc);
            const target = roomItems.find(it => (packet.itemId && it.id === packet.itemId) || it.heldBy === packet.senderId);
            if (target) {
              target.isHeld = false;
              target.heldBy = undefined;
              target.isAirborne = false;
              target.sleeping = true;
              target.x = packet.x;
              target.y = packet.y;
              target.vx = packet.vx;
              target.vy = packet.vy;
              if (packet.rotation !== undefined) target.rotation = packet.rotation;
            } else {
              roomItems.push({
                id: packet.itemId || `net-throw-${Date.now()}-${Math.random()}`,
                type: packet.itemType,
                x: packet.x,
                y: packet.y,
                vx: packet.vx,
                vy: packet.vy,
                rotation: packet.rotation ?? 0,
                isHeld: false,
                isStuck: false,
                isAirborne: false,
                sleeping: true,
                flyAlive: packet.itemType === 'batfly' ? true : undefined,
              });
            }
            const rp = webRTCManager.remotePlayers.get(packet.senderId);
            if (rp) rp.heldItem = null;
            syncRoomItemsCache(packet.room, roomItems);
          }
        }
      } else if (packet.type === 'ITEM_PICKUP') {
        if (packet.room === activeLoc.id) {
          let target = items.find(it => it.id === packet.itemId);
          if (!target) {
            target = items.find(it => !it.isHeld && it.type === packet.itemType && Math.hypot(it.x - packet.x, it.y - packet.y) < 65);
          }
          if (target) {
            target.isHeld = true;
            target.heldBy = packet.senderId;
            target.isStuck = false;
            target.stuckTarget = undefined;
            target.isAirborne = false;
            target.sleeping = false;
            target.vx = 0;
            target.vy = 0;
          }
          const rp = webRTCManager.remotePlayers.get(packet.senderId);
          if (rp) rp.heldItem = packet.itemType;
          syncRoomItemsCache();
          soundEngine.playPickup();
        } else if (isWorldAuthority()) {
          const roomLoc = getLocationById(packet.room);
          if (roomLoc) {
            const roomItems = getOrInitRoomItems(roomLoc);
            const target = roomItems.find(it => it.id === packet.itemId || (!it.isHeld && it.type === packet.itemType && Math.hypot(it.x - packet.x, it.y - packet.y) < 65));
            if (target) {
              target.isHeld = true;
              target.heldBy = packet.senderId;
            }
            syncRoomItemsCache(packet.room, roomItems);
          }
        }
      } else if (packet.type === 'ITEM_DROP') {
        if (packet.room === activeLoc.id) {
          let target = items.find(it => it.id === packet.itemId || it.heldBy === packet.senderId);
          if (target) {
            target.isHeld = false;
            target.heldBy = undefined;
            target.isStuck = false;
            target.stuckTarget = undefined;
            target.isAirborne = false;
            target.sleeping = false;
            target.x = packet.x;
            target.y = packet.y;
            target.vx = packet.vx;
            target.vy = packet.vy;
          } else {
            items.push({
              id: packet.itemId,
              type: packet.itemType,
              x: packet.x,
              y: packet.y,
              vx: packet.vx,
              vy: packet.vy,
              rotation: 0,
              isHeld: false,
              isStuck: false,
              isAirborne: false,
              sleeping: false,
            });
          }
          const rp = webRTCManager.remotePlayers.get(packet.senderId);
          if (rp) rp.heldItem = null;
          syncRoomItemsCache();
          soundEngine.playPickup();
        } else if (isWorldAuthority()) {
          const roomLoc = getLocationById(packet.room);
          if (roomLoc) {
            const roomItems = getOrInitRoomItems(roomLoc);
            const target = roomItems.find(it => it.id === packet.itemId || it.heldBy === packet.senderId);
            if (target) {
              target.isHeld = false;
              target.heldBy = undefined;
              target.x = packet.x;
              target.y = packet.y;
            } else {
              roomItems.push({
                id: packet.itemId,
                type: packet.itemType,
                x: packet.x,
                y: packet.y,
                vx: packet.vx,
                vy: packet.vy,
                rotation: 0,
                isHeld: false,
                isStuck: false,
                isAirborne: false,
                sleeping: false,
              });
            }
            syncRoomItemsCache(packet.room, roomItems);
          }
        }
      } else if (packet.type === 'ITEM_CONSUMED') {
        if (packet.room === activeLoc.id) {
          const idx = items.findIndex(it => it.id === packet.itemId || (it.heldBy === packet.senderId && isEdibleItemType(it.type)));
          if (idx >= 0) items.splice(idx, 1);
          const rp = webRTCManager.remotePlayers.get(packet.senderId);
          if (rp) rp.heldItem = null;
          syncRoomItemsCache();
        } else if (isWorldAuthority()) {
          const roomLoc = getLocationById(packet.room);
          if (roomLoc) {
            const roomItems = getOrInitRoomItems(roomLoc);
            const idx = roomItems.findIndex(it => it.id === packet.itemId || (it.heldBy === packet.senderId && isEdibleItemType(it.type)));
            if (idx >= 0) roomItems.splice(idx, 1);
            syncRoomItemsCache(packet.room, roomItems);
          }
        }
      } else if (packet.type === 'PVP_COMBAT_TRIGGER') {
        if (packet.targetId === webRTCManager.localPlayerId || packet.senderId === pvpTargetPeerIdRef.current) {
          pvpCombatTimerRef.current = 60.0;
          pvpTargetPeerIdRef.current = packet.senderId;
        }
      } else if (packet.type === 'ITEMS_SYNC') {
        if (packet.room === activeLoc.id && !isWorldAuthority()) {
          const localHeldId = player.heldItem ? player.heldItem.id : null;
          const hostItemMap = new Map(packet.items.map(it => [it.id, it]));

          for (let i = items.length - 1; i >= 0; i--) {
            const it = items[i];
            if (it.id !== localHeldId && !hostItemMap.has(it.id)) {
              items.splice(i, 1);
            }
          }

          for (const sItem of packet.items) {
            if (sItem.id === localHeldId) continue;
            let localItem = items.find(it => it.id === sItem.id);
            const isFlyAlive = sItem.type === 'batfly' && sItem.flyAlive !== false;
            if (localItem) {
              localItem.type = sItem.type;
              localItem.x = sItem.x;
              localItem.y = sItem.y;
              localItem.vx = sItem.vx;
              localItem.vy = sItem.vy;
              if (sItem.rotation !== undefined) localItem.rotation = sItem.rotation;
              if (sItem.pearlVariant !== undefined) localItem.pearlVariant = sItem.pearlVariant;
              if (sItem.flyAlive !== undefined) localItem.flyAlive = sItem.flyAlive;
              localItem.isHeld = sItem.isHeld;
              localItem.heldBy = sItem.heldBy;
              localItem.isStuck = sItem.isStuck;
              localItem.stuckTarget = sItem.stuckTarget;
              localItem.stuckWallNormal = sItem.stuckWallNormal;
              localItem.stuckAngle = sItem.stuckAngle;
              localItem.isAirborne = sItem.isAirborne;
              localItem.sleeping = !isFlyAlive && !sItem.isAirborne && !sItem.isHeld && Math.abs(sItem.vx) < 0.1 && Math.abs(sItem.vy) < 0.1;
            } else {
              items.push({
                id: sItem.id,
                type: sItem.type,
                x: sItem.x,
                y: sItem.y,
                vx: sItem.vx,
                vy: sItem.vy,
                rotation: sItem.rotation ?? 0,
                isHeld: sItem.isHeld,
                heldBy: sItem.heldBy,
                isStuck: sItem.isStuck,
                stuckTarget: sItem.stuckTarget,
                stuckWallNormal: sItem.stuckWallNormal,
                stuckAngle: sItem.stuckAngle,
                isAirborne: sItem.isAirborne,
                sleeping: !isFlyAlive && !sItem.isAirborne && !sItem.isHeld,
                pearlVariant: sItem.pearlVariant,
                flyAlive: sItem.flyAlive ?? (sItem.type === 'batfly' ? true : undefined),
                wingPhase: sItem.type === 'batfly' ? Math.random() * 10 : undefined,
              });
            }
          }
        }
      } else if (packet.type === 'LIZARDS_SYNC') {
        if (!isWorldAuthority()) {
          const seenIds = new Set<string>();
          for (const snap of packet.lizards) {
            seenIds.add(snap.id);
            let entry = cycleLizardsRef.current.get(snap.id);
            const prevRoom = entry?.roomId;
            if (!entry) {
              const liz = new PinkLizard(snap.id, snap.x, snap.y);
              entry = { id: snap.id, roomId: snap.roomId, lizard: liz };
              cycleLizardsRef.current.set(snap.id, entry);
            }
            const roomChanged = prevRoom !== undefined && prevRoom !== snap.roomId;
            entry.roomId = snap.roomId;
            entry.lizard.applyNetworkSnapshot(snap as any, roomChanged);

            // If this lizard grabbed US and pulled us through a pipe into another room, follow automatically!
            if (
              !cycleEndTriggeredRef.current &&
              Date.now() >= newCycleGraceUntilRef.current &&
              player.state !== 'dead' &&
              snap.grabbedTarget === 'peer' &&
              snap.grabbedPeerId === webRTCManager.localPlayerId &&
              snap.roomId !== activeLoc.id
            ) {
              const destLoc = getLocationById(snap.roomId);
              if (destLoc) {
                transitionToLocation(destLoc, snap.x, snap.y, undefined, `Ящер затягнув вас у кімнату: ${destLoc.name}!`);
              }
            }
          }
          for (const key of Array.from<string>(cycleLizardsRef.current.keys())) {
            if (!seenIds.has(key)) {
              cycleLizardsRef.current.delete(key);
            }
          }
          refreshActiveRoomLizard();
        }
      } else if (packet.type === 'LIZARD_HIT') {
        if (isWorldAuthority()) {
          const entry = cycleLizardsRef.current.get(packet.lizardId);
          if (entry && entry.lizard.state !== 'dead') {
            const freedTarget = entry.lizard.grabbedTarget;
            const freedPeerId = entry.lizard.grabbedPeerId;
            entry.lizard.takeDamage(packet.damage, packet.stunDuration);
            entry.lizard.vx += packet.knockbackVx;
            entry.lizard.vy += packet.knockbackVy;
            if (freedTarget === 'player' && player.hp > 0 && player.state !== 'dead') {
              player.stunTimer = 0;
              player.state = 'normal';
              player.vy = -3.0;
            } else if (freedTarget === 'peer' && freedPeerId) {
              const freedAi = aiSlugcatsRef.current.get(freedPeerId);
              if (freedAi && freedAi.hp > 0 && freedAi.state !== 'dead') {
                freedAi.stunTimer = 0;
                freedAi.state = 'normal';
                freedAi.vy = -3.0;
              }
            }
            soundEngine.playHit(packet.weaponType);
            sendAuthoritativeLizardsSync();
          }
        }
      } else if (packet.type === 'LIZARD_BITE_PEER') {
        if (packet.targetId === webRTCManager.localPlayerId && player.state !== 'dead' && player.state !== 'sleeping') {
          const cfg = charConfigRef.current;
          const actualDmg = Math.round(packet.damage * cfg.incomingDamageMult * 1000) / 1000;
          soundEngine.playCreatureHurt();
          player.hp = Math.max(0, player.hp - actualDmg);
          player.isClimbing = false;
          if (actualDmg > 0) {
            triggerCombatMusic('lizard');
          }

          if (!packet.grabbed || cfg.biteGrabImmunity) {
            if (packet.grabbed && cfg.biteGrabImmunity) {
              webRTCManager.broadcastPacket({
                type: 'LIZARD_HIT',
                senderId: webRTCManager.localPlayerId,
                lizardId: packet.lizardId,
                room: packet.room,
                weaponType: 'rock',
                damage: 0,
                stunDuration: cfg.attackerStunOnGrabAttempt,
                knockbackVx: 0,
                knockbackVy: -3.0,
              });
            }
            player.vy = -3.0;
            if (player.hp <= 0) {
              player.state = 'dead';
              setIsDead(true);
              setLastAction(`Розовий ящер завдав смертельного удару (${actualDmg.toFixed(2)} HP)!`);
            } else {
              setLastAction(`🛡️ Імунітет Монаха до укусу! Ящер відкинутий і оглушений на ${cfg.attackerStunOnGrabAttempt.toFixed(1)}с! (-${actualDmg.toFixed(2)} HP)`);
            }
          } else {
            const actualStun = roundToOneDecimal(packet.stunDuration * cfg.incomingStunMult);
            player.state = player.hp <= 0 ? 'dead' : 'stunned';
            player.stunTimer = player.hp <= 0 ? 0 : actualStun;
            if (player.hp <= 0) {
              setIsDead(true);
              setLastAction(`Розовий ящер вкусив на смерть (${actualDmg.toFixed(2)} урону)!`);
            } else {
              setLastAction(`Розовий ящер вкусив (${actualDmg.toFixed(2)} урону) і схопив у пащу! Стан ${actualStun.toFixed(1)}с!`);
            }
          }
        }
      } else if (packet.type === 'CYCLE_SYNC') {
        if (newYearModeRef.current === 'none') {
          cycleSecondsLeftRef.current = packet.cycleRemainingSeconds;
          setCycleSecondsLeft(packet.cycleRemainingSeconds);
        }
      }
    });

    // Hidden Room Cycle Timer (Represented as 10 dots around Karma symbol)
    // Infinite in New Year Arena mode!
    const cycleInterval = setInterval(() => {
      if (newYearModeRef.current !== 'none') return;
      setCycleSecondsLeft((prev) => {
        if (prev <= 1) {
          return 0; // Stays at 0 while lethal storm/blizzard rages until player hibernates or dies
        }
        return prev - 1;
      });
    }, 1000);

    // Transit pipe traversal state (1.2s delayed sliding travel through pipe conduit)
    // "Труби зроби більш похожими на оригінальні з гри і щоб воно не моментально телепортировало"
    interface PipeTransitState {
      startX: number;
      startY: number;
      endX: number;
      endY: number;
      progress: number;
      duration: number;
      isShelter: boolean;
      targetLocationId?: string;
      targetSpawnX?: number;
      targetSpawnY?: number;
    }
    let pipeTransit: PipeTransitState | null = null;
    let lastTransitTimestamp = 0;
    let localStormSeconds = 0;
    let shelterFloodWarned = false;
    let pounceChargeTimer = 0;
    let prevJumpPressed = false;
    let denDamageTimer = 0;
    let gateOpenProgress = 0;
    let gateSoundPlayed = false;
    let gateWarnCooldown = 0;

    const computeSdColdFactor = () => {
      const dur = Math.max(1, cycleTotalDurationRef.current);
      const cycElapsedFrac = Math.min(1, Math.max(0, (dur - cycleSecondsLeftRef.current) / dur));
      const overtimeBoost = cycleSecondsLeftRef.current <= 0 ? (1.1 + localStormSeconds * 0.085) : 0;
      const ambientChill = 0.65 + cycElapsedFrac * 1.75 + overtimeBoost;
      return { cycElapsedFrac, ambientChill };
    };

    // Ensure no lingering lobby input/button holds keyboard focus when entering world
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
    containerRef.current?.focus({ preventScroll: true });

    // Layout-independent Key handlers (supports EN, UKR, RU keyboard layouts + prevents button focus trap)
    const isTypingTarget = (target: EventTarget | null): boolean =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable);

    const setControlFlag = (btn: 'left' | 'right' | 'up' | 'down' | 'jump', pressed: boolean) => {
      if (controlsRef.current[btn] === pressed) return;
      controlsRef.current[btn] = pressed;
      setControls(prev => (prev[btn] === pressed ? prev : { ...prev, [btn]: pressed }));
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target) || isSettingsOpenRef.current) return;

      // Prevent focused UI buttons from stealing Space / Enter / WASD
      if (document.activeElement instanceof HTMLButtonElement || document.activeElement instanceof HTMLAnchorElement) {
        document.activeElement.blur();
      }

      const code = e.code;
      const kb: KeyBindings = settingsRef.current.keybinds;
      const usedCodes = new Set<string>(Object.values(kb));

      const isLeft = code === kb.moveLeft || (!usedCodes.has('ArrowLeft') && code === 'ArrowLeft');
      const isRight = code === kb.moveRight || (!usedCodes.has('ArrowRight') && code === 'ArrowRight');
      const isUp = code === kb.moveUp || (!usedCodes.has('ArrowUp') && code === 'ArrowUp');
      const isDown = code === kb.moveDown || (!usedCodes.has('ArrowDown') && code === 'ArrowDown');
      const isJump = code === kb.jump;
      const isMap = code === kb.toggleMap || (!usedCodes.has('Tab') && code === 'Tab');
      const isEat = code === kb.eatBerry;
      const isGrab =
        code === kb.grab ||
        (!usedCodes.has('KeyC') && code === 'KeyC') ||
        (!usedCodes.has('KeyF') && code === 'KeyF') ||
        (kb.eatBerry === 'KeyE' && code === 'KeyE');
      const isThrow = code === kb.throwItem || (!usedCodes.has('KeyQ') && code === 'KeyQ');
      const isCarry = code === kb.carryPeer;

      if (isMap) {
        e.preventDefault();
        if (!e.repeat && safariModeRef.current) {
          setShowMapOverlay(false);
          setShowSafariWorldMap(prev => {
            const next = !prev;
            if (next) {
              setInspectedRoomId(currentLocationRef.current.id);
              setWorldMapTab(customLocation ? 'room' : 'world');
            }
            return next;
          });
        }
        return;
      }

      if (safariModeRef.current) {
        if (code === 'Escape' && safariPossessingRef.current) {
          e.preventDefault();
          safariPossessingRef.current = false;
          setSafariPossessing(false);
          setLastAction('Повернення до вільної камери / спостереження.');
          return;
        }
        if (
          ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code) ||
          ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)
        ) {
          e.preventDefault();
        }
        if (isLeft) setControlFlag('left', true);
        if (isRight) setControlFlag('right', true);
        if (isUp) setControlFlag('up', true);
        if (isDown) setControlFlag('down', true);
        if (isJump) setControlFlag('jump', true);
        if (isGrab && !e.repeat) {
          safariActionHoldRef.current.grab = true;
          safariActionPulseRef.current.grab = true;
        }
        if (isThrow && !e.repeat) {
          safariActionHoldRef.current.throwItem = true;
          safariActionPulseRef.current.throwItem = true;
        }
        if (isEat && !e.repeat) {
          safariActionHoldRef.current.eat = true;
          safariActionPulseRef.current.eat = true;
        }
        return;
      }

      // Lock all movement/gameplay inputs while sleeping, spectating, dead, or during Cycle End screen
      if (player.state === 'sleeping' || player.state === 'dead' || isSpectatingRef.current || cycleEndOverlayRef.current) {
        return;
      }

      if (isEat && isEdibleItemType(player.heldItem?.type)) {
        e.preventDefault();
        if (!e.repeat) triggerEatRef.current?.();
        return;
      }

      if (isGrab) {
        const isJumpOverlap = code === kb.jump;
        if (!e.repeat && (!isJumpOverlap || (player.isGrounded && controlsRef.current.down))) {
          triggerGrabRef.current?.();
        }
      }

      if (isThrow) {
        e.preventDefault();
        if (!e.repeat) triggerThrowRef.current?.();
        return;
      }

      if (isCarry) {
        e.preventDefault();
        if (!e.repeat) triggerPiggybackRef.current?.();
        return;
      }

      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code) ||
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)
      ) {
        e.preventDefault();
      }

      if (isLeft) setControlFlag('left', true);
      if (isRight) setControlFlag('right', true);
      if (isUp) setControlFlag('up', true);
      if (isDown) setControlFlag('down', true);
      if (isJump) setControlFlag('jump', true);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      const kb: KeyBindings = settingsRef.current.keybinds;
      const usedCodes = new Set<string>(Object.values(kb));

      if (code === kb.moveLeft || (!usedCodes.has('ArrowLeft') && code === 'ArrowLeft')) {
        setControlFlag('left', false);
      }
      if (code === kb.moveRight || (!usedCodes.has('ArrowRight') && code === 'ArrowRight')) {
        setControlFlag('right', false);
      }
      if (code === kb.moveUp || (!usedCodes.has('ArrowUp') && code === 'ArrowUp')) {
        setControlFlag('up', false);
      }
      if (code === kb.moveDown || (!usedCodes.has('ArrowDown') && code === 'ArrowDown')) {
        setControlFlag('down', false);
      }
      if (code === kb.jump) {
        setControlFlag('jump', false);
      }
      if (code === kb.grab || (!usedCodes.has('KeyC') && code === 'KeyC') || (!usedCodes.has('KeyF') && code === 'KeyF')) {
        safariActionHoldRef.current.grab = false;
      }
      if (code === kb.throwItem || (!usedCodes.has('KeyQ') && code === 'KeyQ')) {
        safariActionHoldRef.current.throwItem = false;
      }
      if (code === kb.eatBerry) {
        safariActionHoldRef.current.eat = false;
      }
    };

    const resetAllControls = () => {
      controlsRef.current.left = false;
      controlsRef.current.right = false;
      controlsRef.current.up = false;
      controlsRef.current.down = false;
      controlsRef.current.jump = false;
      safariActionHoldRef.current.grab = false;
      safariActionHoldRef.current.throwItem = false;
      safariActionHoldRef.current.eat = false;
      safariActionPulseRef.current.grab = false;
      safariActionPulseRef.current.throwItem = false;
      safariActionPulseRef.current.eat = false;
      setControls({ left: false, right: false, up: false, down: false, jump: false });
    };
    resetControlsActionRef.current = resetAllControls;

    // Safari interactive callbacks (selecting creatures on canvas, cycling targets, switching rooms, toggling possession)
    const getSafariRoomEntities = () => {
      const list: Array<{ type: 'lizard' | 'slugcat'; id: string; label: string; isDead: boolean }> = [];
      for (const entry of activeRoomLizards) {
        list.push({
          type: 'lizard',
          id: entry.id,
          label: `Рожевий ящер`,
          isDead: entry.lizard.state === 'dead'
        });
      }
      for (const ai of aiSlugcatsRef.current.values()) {
        if (ai.roomId === activeLoc.id) {
          list.push({
            type: 'slugcat',
            id: ai.id,
            label: ai.name,
            isDead: ai.state === 'dead'
          });
        }
      }
      return list;
    };

    safariCycleTargetRef.current = (dir: 1 | -1) => {
      if (!safariModeRef.current) return;
      const list = getSafariRoomEntities();
      if (list.length === 0) {
        safariSelectedRef.current = null;
        setSafariSelected(null);
        safariPossessingRef.current = false;
        setSafariPossessing(false);
        return;
      }
      const cur = safariSelectedRef.current;
      const curIdx = cur ? list.findIndex(e => e.type === cur.type && e.id === cur.id) : -1;
      const nextIdx = curIdx < 0
        ? (dir > 0 ? 0 : list.length - 1)
        : (curIdx + dir + list.length) % list.length;
      const picked = list[nextIdx];
      const nextTarget = { type: picked.type, id: picked.id };
      safariSelectedRef.current = nextTarget;
      setSafariSelected(nextTarget);
      if (picked.isDead && safariPossessingRef.current) {
        safariPossessingRef.current = false;
        setSafariPossessing(false);
      }
      setLastAction(`Обрано для спостереження: ${picked.label}`);
    };

    safariSelectAtClientPointRef.current = (clientX: number, clientY: number) => {
      if (!safariModeRef.current) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const canvasX = ((clientX - rect.left) / rect.width) * CANVAS_WIDTH;
      const canvasY = ((clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
      const z = zoomRef.current;
      const worldX = camera.x + canvasX / z;
      const worldY = camera.y + canvasY / z;

      let bestTarget: SafariTarget = null;
      let bestDist = 42;

      for (const entry of activeRoomLizards) {
        const liz = entry.lizard;
        if (liz.pipeTransit) continue;
        const hit = liz.hitTestPoint(worldX, worldY, 26);
        if (hit.hit) {
          const d = Math.hypot(hit.hitX - worldX, hit.hitY - worldY);
          if (d < bestDist) {
            bestDist = d;
            bestTarget = { type: 'lizard', id: entry.id };
          }
        }
      }

      for (const ai of aiSlugcatsRef.current.values()) {
        if (ai.roomId !== activeLoc.id || ai.pipeTransit) continue;
        const d = Math.hypot((ai.x + ai.width / 2) - worldX, (ai.y + ai.height / 2) - worldY);
        if (d < 34 && d <= bestDist) {
          bestDist = d;
          bestTarget = { type: 'slugcat', id: ai.id };
        }
      }

      if (bestTarget) {
        safariSelectedRef.current = bestTarget;
        setSafariSelected(bestTarget);
        if (safariPossessingRef.current) {
          const isDeadTarget = bestTarget.type === 'lizard'
            ? cycleLizardsRef.current.get(bestTarget.id)?.lizard.state === 'dead'
            : aiSlugcatsRef.current.get(bestTarget.id)?.state === 'dead';
          if (isDeadTarget) {
            safariPossessingRef.current = false;
            setSafariPossessing(false);
          }
        }
      } else if (!safariPossessingRef.current) {
        safariSelectedRef.current = null;
        setSafariSelected(null);
      }
    };

    safariSwitchRoomRef.current = (loc: CustomLocationData) => {
      if (!safariModeRef.current) return;
      safariPossessingRef.current = false;
      setSafariPossessing(false);
      safariSelectedRef.current = null;
      setSafariSelected(null);
      const destReg = getRegionByLocationId(loc.id);
      if ((destReg === 'SU' || destReg === 'SD') && destReg !== activeRegionRef.current) {
        switchRegion(loc);
      } else {
        switchSpectatorViewRoom(loc);
      }
      setShowSafariWorldMap(false);
      setLastAction(`Камера Сафарі: ${loc.name}`);
    };

    safariSwitchRegionRef.current = (loc: CustomLocationData) => {
      if (!safariModeRef.current) return;
      switchRegion(loc);
      setShowSafariWorldMap(false);
    };

    safariTogglePossessRef.current = () => {
      if (!safariModeRef.current) return;
      if (safariPossessingRef.current) {
        safariPossessingRef.current = false;
        setSafariPossessing(false);
        setLastAction('Контроль відпущено — режим спостерігача.');
        return;
      }
      let target = safariSelectedRef.current;
      if (!target) {
        const list = getSafariRoomEntities().filter(e => !e.isDead);
        if (list.length > 0) {
          target = { type: list[0].type, id: list[0].id };
          safariSelectedRef.current = target;
          setSafariSelected(target);
        }
      }
      if (!target) return;
      const isDeadTarget = target.type === 'lizard'
        ? cycleLizardsRef.current.get(target.id)?.lizard.state === 'dead'
        : aiSlugcatsRef.current.get(target.id)?.state === 'dead';
      if (isDeadTarget) {
        setLastAction('Неможливо взяти під контроль мертву істоту.');
        return;
      }
      safariPossessingRef.current = true;
      setSafariPossessing(true);
      setLastAction('Прямий контроль активовано! [ESC] щоб відпустити.');
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        resetAllControls();
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    window.addEventListener('blur', resetAllControls);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    let musicCheckTimer = 0;
    let mpAllSleepTimer = 0;
    let mpAllDeadTimer = 0;
    let offlineSyncTickTimer = 0;
    let nyPlayerRespawnTimer = 0;
    let nyUiRespawnThrottle = 0;
    const nyBotRespawnTimers = new Map<string, number>();
    let nySnowballReplenishTimer = 0;
    const nyPendingPeerHit = new Map<string, number>();

    // Main animation loop locked at 60 FPS so high-refresh monitors (120/144/240Hz) run at normal game speed
    const TARGET_FRAME_MS = 1000 / 60;
    let lastFrameTime = performance.now();
    const tick = (now: number = performance.now()) => {
      animId = requestAnimationFrame(tick);
      const elapsedMs = now - lastFrameTime;
      if (elapsedMs < TARGET_FRAME_MS - 1.0) {
        return;
      }
      lastFrameTime = now - Math.min(elapsedMs % TARGET_FRAME_MS, TARGET_FRAME_MS);
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      t += 0.05;

      frameCounter++;
      if (frameCounter % 30 === 0) {
        currentFps = Math.round(1 / Math.max(0.001, delta));
      }

      if (needsCycleResetRef.current) {
        needsCycleResetRef.current = false;
        lizardsInitializedForCycle = false;
        ensureCycleLizardsInitialized();
        const keptItem = player.heldItem;
        items.length = 0;
        if (isWorldAuthority()) {
          for (const it of getOrInitRoomItems(activeLoc)) {
            if (!keptItem || it.id !== keptItem.id) {
              items.push(it);
            }
          }
        }
        if (keptItem) items.push(keptItem);
        if (isWorldAuthority() && webRTCManager.remotePlayers.size > 0) {
          sendAuthoritativeItemsSync();
          sendAuthoritativeLizardsSync();
        }
      }

      refreshActiveRoomLizard();
      const ctrl = controlsRef.current;

      if (roomTransitionGraceTimer > 0) {
        roomTransitionGraceTimer = Math.max(0, roomTransitionGraceTimer - delta);
      }
      if (sleepMsgCooldown > 0) {
        sleepMsgCooldown = Math.max(0, sleepMsgCooldown - delta);
      }

      // ---------------- Player State Updates ----------------
      if (!safariModeRef.current) {
        if (player.state === 'stunned') {
          player.stunTimer -= delta;
          if (player.stunTimer <= 0) {
            player.stunTimer = 0;
            player.state = 'normal';
            setLastAction('Слимакокіт прийшов до тями!');
          }
        }

        if (player.hp <= 0 && player.state !== 'dead') {
          player.state = 'dead';
          player.isClimbing = false;
          if (player.heldItem) {
            player.heldItem.isHeld = false;
            player.heldItem.heldBy = undefined;
            player.heldItem.sleeping = false;
            player.heldItem.vx = (Math.random() - 0.5) * 2.5;
            player.heldItem.vy = -2.2;
            player.heldItem = null;
            setHeldItemType(null);
          }
          setIsDead(true);
          if (newYearModeRef.current !== 'none') {
            nyPlayerRespawnTimer = 2.5;
            nyUiRespawnThrottle = 0;
            setPlayerRespawnLeft(2.5);
            setNewYearScore((prev) => ({ ...prev, falls: prev.falls + 1 }));
            setLastAction('❄️ Снігова поразка! Відродження через 2.5с...');
          } else {
            setLastAction('Слимакокіт загинув!');
            if (isMultiplayerActiveRef.current) {
              freezeLocalPlayerBody('dead');
            }
          }
        }

        // New Year Arena infinite player respawn countdown & reset
        if (newYearModeRef.current !== 'none' && player.state === 'dead') {
          nyPlayerRespawnTimer = Math.max(0, nyPlayerRespawnTimer - delta);
          nyUiRespawnThrottle += delta;
          if (nyUiRespawnThrottle >= 0.08) {
            nyUiRespawnThrottle = 0;
            setPlayerRespawnLeft(Number(nyPlayerRespawnTimer.toFixed(1)));
          }
          if (nyPlayerRespawnTimer <= 0) {
            const safe = pickNewYearSpawn();
            player.x = safe.x;
            player.y = safe.y;
            player.vx = 0;
            player.vy = 0;
            player.hp = charConfigRef.current.maxHp;
            player.maxHp = charConfigRef.current.maxHp;
            player.state = 'normal';
            player.stunTimer = 0;
            player.ragdollAngle = 0;
            player.isClimbing = false;
            player.crouching = false;
            player.isPipeProtected = false;
            if (player.heldItem) {
              player.heldItem = null;
              setHeldItemType(null);
            }
            frozenBodyRef.current = null;
            player.head = { x: safe.x + player.width / 2, y: safe.y + 6, vx: 0, vy: 0 };
            player.chest = { x: safe.x + player.width / 2, y: safe.y + 18, vx: 0, vy: 0 };
            player.hips = { x: safe.x + player.width / 2, y: safe.y + 30, vx: 0, vy: 0 };
            player.tail = Array.from({ length: 9 }, (_, i) => ({ x: safe.x + player.width / 2, y: safe.y + 30 + i * 4 }));
            setIsDead(false);
            setPlayerRespawnLeft(null);
            spawnSparks(safe.x + 12, safe.y + 18, 12, ['#ffffff', '#bae6fd', '#7dd3fc'], 4.2);
            soundEngine.playPickup();
            setLastAction('❄️ Слимакокіт повернувся в сніжний бій!');
          }
        }

        // Credit local player KO when a recently snowball-hit peer reaches 'dead' in New Year MP
        if (newYearModeRef.current === 'multiplayer' && nyPendingPeerHit.size > 0) {
          const nowMs = performance.now();
          for (const [peerId, hitAtMs] of Array.from(nyPendingPeerHit.entries())) {
            if (nowMs - hitAtMs > 4000) {
              nyPendingPeerHit.delete(peerId);
              continue;
            }
            const rp = webRTCManager.remotePlayers.get(peerId);
            if (rp && rp.state === 'dead') {
              nyPendingPeerHit.delete(peerId);
              setNewYearScore((prev) => ({ ...prev, kills: prev.kills + 1 }));
            }
          }
        }
      }

      // Host tracks every peer's live state for disconnect/death persistence in current cycle
      if (!safariModeRef.current && newYearModeRef.current === 'none' && isWorldAuthority() && isMultiplayerActiveRef.current && !cycleEndTriggeredRef.current && Date.now() >= newCycleGraceUntilRef.current) {
        const nowMs = Date.now();
        for (const rp of webRTCManager.remotePlayers.values()) {
          const existing = persistedPeersRef.current.get(rp.id);
          if (existing && nowMs < existing.restoreGraceUntil) {
            continue;
          }
          persistedPeersRef.current.set(rp.id, {
            ...rp,
            head: { ...rp.head },
            chest: { ...rp.chest },
            hips: { ...rp.hips },
            tail: rp.tail.map(tp => ({ ...tp })),
            connected: true,
            restoreGraceUntil: existing?.restoreGraceUntil ?? 0,
            foodCount: existing?.foodCount,
          });
        }
        offlineSyncTickTimer += delta;
        if (offlineSyncTickTimer >= 1.5) {
          offlineSyncTickTimer = 0;
          let hasOffline = false;
          for (const r of persistedPeersRef.current.values()) {
            if (!r.connected) {
              hasOffline = true;
              break;
            }
          }
          if (hasOffline) {
            sendOfflinePeersSync();
          }
        }
      }

      // Singleplayer death -> show Cycle End (Death) screen before returning to shelter
      if (!safariModeRef.current && newYearModeRef.current === 'none' && player.state === 'dead' && !isMultiplayerActiveRef.current && !cycleEndTriggeredRef.current) {
        singleplayerDeathTimer += delta;
        if (singleplayerDeathTimer >= 1.4) {
          singleplayerDeathTimer = 0;
          runCycleEndFlow('death', undefined, [], [webRTCManager.localPlayerId], 'Слимакокіт загинув у цьому циклі.');
        }
      } else {
        singleplayerDeathTimer = 0;
      }

      // Multiplayer Fast Cycle End (when all alive connected players sleep OR all players are dead)
      if (!safariModeRef.current && newYearModeRef.current === 'none' && isWorldAuthority() && isMultiplayerActiveRef.current && !cycleEndTriggeredRef.current) {
        const localStatus: 'normal' | 'stunned' | 'dead' | 'sleeping' =
          player.state === 'dead'
            ? 'dead'
            : (isSpectatingRef.current || player.state === 'sleeping')
            ? 'sleeping'
            : 'normal';

        const peersList = Array.from(webRTCManager.remotePlayers.values());
        const participants: Array<{ id: string; state: string }> = [
          { id: webRTCManager.localPlayerId, state: localStatus },
          ...peersList.map(p => ({ id: p.id, state: p.state || 'normal' })),
        ];

        const aliveOnes = participants.filter(p => p.state !== 'dead');
        const sleepingOnes = aliveOnes.filter(p => p.state === 'sleeping');
        const deadIds = participants.filter(p => p.state === 'dead').map(p => p.id);
        const survivorIds = sleepingOnes.map(p => p.id);

        if (aliveOnes.length === 0) {
          mpAllSleepTimer = 0;
          mpAllDeadTimer += delta;
          if (mpAllDeadTimer >= 1.5) {
            mpAllDeadTimer = 0;
            const nextDur = getRandomCycleSeconds(activeRegionRef.current === 'SD' ? 'SD' : 'SU');
            webRTCManager.broadcastPacket({
              type: 'CYCLE_ENDED',
              hostId: webRTCManager.localPlayerId,
              outcome: 'death',
              reason: 'Усі гравці загинули в цьому циклі.',
              nextCycleDuration: nextDur,
              survivorIds,
              deadIds,
            });
            runCycleEndFlow('death', nextDur, survivorIds, deadIds, 'Усі гравці загинули в цьому циклі.');
          }
        } else if (sleepingOnes.length === aliveOnes.length) {
          mpAllDeadTimer = 0;
          mpAllSleepTimer += delta;
          if (mpAllSleepTimer >= 0.7) {
            mpAllSleepTimer = 0;
            const nextDur = getRandomCycleSeconds(activeRegionRef.current === 'SD' ? 'SD' : 'SU');
            webRTCManager.broadcastPacket({
              type: 'CYCLE_ENDED',
              hostId: webRTCManager.localPlayerId,
              outcome: 'hibernation',
              nextCycleDuration: nextDur,
              survivorIds,
              deadIds,
            });
            runCycleEndFlow('hibernation', nextDur, survivorIds, deadIds);
          }
        } else {
          mpAllDeadTimer = 0;
          mpAllSleepTimer = 0;
        }
      }

      // Auto-select living peer when spectating if current target vanished
      if (!safariModeRef.current && newYearModeRef.current === 'none' && (isSpectatingRef.current || (player.state === 'dead' && isMultiplayerActiveRef.current))) {
        const remoteList = Array.from(webRTCManager.remotePlayers.values());
        const currentSpec = spectatedPeerIdRef.current ? webRTCManager.remotePlayers.get(spectatedPeerIdRef.current) : null;
        if (!currentSpec || currentSpec.state === 'dead') {
          const nextLiving = remoteList.find(p => p.state !== 'dead' && p.state !== 'sleeping') || remoteList.find(p => p.state !== 'dead');
          if (nextLiving && nextLiving.id !== spectatedPeerIdRef.current) {
            spectatedPeerIdRef.current = nextLiving.id;
            setSpectatedPeerId(nextLiving.id);
          } else if (!nextLiving && spectatedPeerIdRef.current !== null) {
            spectatedPeerIdRef.current = null;
            setSpectatedPeerId(null);
          }
        }
      }

      // ---------------- Authoritative Pink Lizard & AI Slugcat Simulation ----------------
      if (isWorldAuthority()) {
        const roomPeers = new Map<string, Array<{
          id: string;
          name: string;
          x: number;
          y: number;
          vx?: number;
          vy?: number;
          hp: number;
          state: string;
          room: string;
          stunTimer?: number;
          biteGrabImmunity?: boolean;
          attackerStunOnGrabAttempt?: number;
          setPosition?: (x: number, y: number, vx: number, vy: number) => void;
        }>>();
        for (const p of webRTCManager.remotePlayers.values()) {
          const rId = p.room || activeLoc.id;
          let list = roomPeers.get(rId);
          if (!list) {
            list = [];
            roomPeers.set(rId, list);
          }
          const peerCharCfg = SLUGCAT_CHARACTERS[p.characterId === 'monk' ? 'monk' : 'survivor'];
          list.push({
            id: p.id,
            name: p.name || 'Слимакокіт',
            x: p.x,
            y: p.y,
            vx: p.vx,
            vy: p.vy,
            hp: p.hp ?? peerCharCfg.maxHp,
            state: p.state || 'normal',
            room: rId,
            stunTimer: p.stunTimer,
            biteGrabImmunity: peerCharCfg.biteGrabImmunity,
            attackerStunOnGrabAttempt: peerCharCfg.attackerStunOnGrabAttempt,
          });
        }

        if (safariModeRef.current) {
          for (const ai of aiSlugcatsRef.current.values()) {
            if (ai.pipeTransit) continue;
            let list = roomPeers.get(ai.roomId);
            if (!list) {
              list = [];
              roomPeers.set(ai.roomId, list);
            }
            list.push({
              id: ai.id,
              name: ai.name,
              x: ai.x,
              y: ai.y,
              vx: ai.vx,
              vy: ai.vy,
              hp: ai.hp,
              state: ai.state,
              room: ai.roomId,
              stunTimer: ai.stunTimer,
              biteGrabImmunity: ai.biteGrabImmunity,
              attackerStunOnGrabAttempt: ai.attackerStunOnGrabAttempt,
              setPosition: (nx: number, ny: number, nvx: number, nvy: number) => {
                ai.x = nx;
                ai.y = ny;
                ai.vx = nvx;
                ai.vy = nvy;
              },
            });
          }
        }

        const physicalHostRoomId = frozenBodyRef.current ? frozenBodyRef.current.roomId : activeLoc.id;
        const activeRooms = new Set<string>([
          ...(safariModeRef.current ? [activeLoc.id] : [physicalHostRoomId, activeLoc.id]),
          ...roomPeers.keys(),
        ]);
        const localCfg = charConfigRef.current;
        player.characterId = localCfg.id;
        player.biteGrabImmunity = localCfg.biteGrabImmunity;
        player.attackerStunOnGrabAttempt = localCfg.attackerStunOnGrabAttempt;
        player.isPipeProtected = safariModeRef.current || !!pipeTransit || roomTransitionGraceTimer > 0 || player.state === 'sleeping' || isSpectatingRef.current;

        cycleLizardsRef.current.forEach((entry: LizardStoreEntry) => {
          const liz = entry.lizard;
          const roomLoc = getLocationById(entry.roomId) || activeLoc;
          const rEnv = getRoomEnv(roomLoc);

          const isThisLizPossessed =
            safariModeRef.current &&
            safariPossessingRef.current &&
            safariSelectedRef.current?.type === 'lizard' &&
            safariSelectedRef.current?.id === entry.id;

          if (isThisLizPossessed && liz.state === 'dead') {
            safariPossessingRef.current = false;
            setSafariPossessing(false);
          }

          if (activeRooms.has(entry.roomId) || isThisLizPossessed) {
            const isLocalRoom = !safariModeRef.current && entry.roomId === physicalHostRoomId;
            const peersHere = roomPeers.get(entry.roomId) || [];

            const lizPossessedControls = (isThisLizPossessed && liz.state !== 'dead')
              ? {
                  left: ctrl.left,
                  right: ctrl.right,
                  up: ctrl.up,
                  down: ctrl.down,
                  jump: ctrl.jump,
                  bite:
                    safariActionPulseRef.current.grab ||
                    safariActionHoldRef.current.grab ||
                    safariActionPulseRef.current.throwItem ||
                    safariActionHoldRef.current.throwItem,
                }
              : null;

            liz.update(
              delta,
              isLocalRoom ? (frozenBodyRef.current ? null : player) : null,
              peersHere,
              rEnv.platforms,
              rEnv.poles,
              rEnv.denData,
              (damage: number, grabbed: boolean) => {
                soundEngine.playCreatureHurt();
                const cfg = charConfigRef.current;
                const actualDmg = Math.round(damage * cfg.incomingDamageMult * 1000) / 1000;
                player.hp = Math.max(0, player.hp - actualDmg);
                player.isClimbing = false;
                if (actualDmg > 0) {
                  triggerCombatMusic('lizard');
                }

                if (!grabbed) {
                  player.vx = (player.x < liz.x ? -1 : 1) * 4.5;
                  player.vy = -3.0;
                  if (player.hp <= 0) {
                    player.state = 'dead';
                    setIsDead(true);
                    setLastAction(`Розовий ящер завдав смертельного удару (${actualDmg.toFixed(2)} HP)!`);
                  } else {
                    setLastAction(`🛡️ Імунітет Монаха до укусу! Ящер відкинутий і оглушений на ${cfg.attackerStunOnGrabAttempt.toFixed(1)}с! (-${actualDmg.toFixed(2)} HP)`);
                  }
                } else {
                  const actualStun = roundToOneDecimal(20.0 * cfg.incomingStunMult);
                  player.state = player.hp <= 0 ? 'dead' : 'stunned';
                  player.stunTimer = player.hp <= 0 ? 0 : actualStun;
                  if (player.hp <= 0) {
                    setIsDead(true);
                    setLastAction(`Розовий ящер вкусив на смерть (${actualDmg.toFixed(2)} урону)!`);
                  } else {
                    setLastAction(`Розовий ящер вкусив (${actualDmg.toFixed(2)} урону) і схопив у пащу! Стан ${actualStun.toFixed(1)}с!`);
                  }
                }
                if (webRTCManager.remotePlayers.size > 0) {
                  sendAuthoritativeLizardsSync();
                }
              },
              () => {
                if (entry.roomId === activeLoc.id) {
                  soundEngine.playCreatureHurt();
                }
              },
              (peerId: string, damage: number, grabbed: boolean) => {
                if (entry.roomId === activeLoc.id) {
                  soundEngine.playCreatureHurt();
                }
                const aiTarget = aiSlugcatsRef.current.get(peerId);
                if (aiTarget) {
                  aiTarget.applyBite(damage, grabbed);
                  if (entry.roomId === activeLoc.id) {
                    if (!grabbed && aiTarget.biteGrabImmunity && aiTarget.hp > 0) {
                      setLastAction(`🛡️ ${aiTarget.name} відштовхнув ящера і оглушив його!`);
                    } else if (aiTarget.state === 'dead') {
                      setLastAction(`💀 Розовий ящер убив ${aiTarget.name}!`);
                    } else if (grabbed) {
                      setLastAction(`🦎 Розовий ящер схопив ${aiTarget.name} у пащу!`);
                    }
                  }
                  return;
                }
                webRTCManager.sendPacketToPeer(peerId, {
                  type: 'LIZARD_BITE_PEER',
                  senderId: webRTCManager.localPlayerId,
                  targetId: peerId,
                  lizardId: entry.id,
                  room: entry.roomId,
                  damage,
                  stunDuration: grabbed ? 20.0 : 0,
                  grabbed
                });
                if (webRTCManager.remotePlayers.size > 0) {
                  sendAuthoritativeLizardsSync();
                }
              },
              rEnv.transitPipes,
              (targetRoomId: string, spawnX?: number, spawnY?: number) => {
                const destLoc = getLocationById(targetRoomId);
                if (!destLoc) return;
                const prevRoomId = entry.roomId;
                const retPipe = destLoc.transitPipes.find(p => p.targetLocationId === prevRoomId);
                const destSafe = resolveSafeLizardSpawn(
                  destLoc,
                  spawnX ?? retPipe?.startX,
                  spawnY ?? retPipe?.startY
                );
                entry.roomId = targetRoomId;
                if (retPipe) {
                  liz.startPipeEmergence(
                    retPipe.endX,
                    retPipe.endY,
                    destSafe.x + liz.width / 2,
                    destSafe.y + liz.height / 2,
                    0.85
                  );
                } else {
                  liz.x = destSafe.x;
                  liz.y = destSafe.y;
                  liz.resetProceduralPose(destSafe.x, destSafe.y);
                }

                const carriedAi = (liz.grabbedTarget === 'peer' && liz.grabbedPeerId)
                  ? aiSlugcatsRef.current.get(liz.grabbedPeerId)
                  : undefined;
                if (carriedAi) {
                  carriedAi.roomId = targetRoomId;
                  carriedAi.resetPose(destSafe.x, destSafe.y);
                }

                if (liz.grabbedTarget === 'player' && !safariModeRef.current) {
                  transitionToLocation(
                    destLoc,
                    destSafe.x,
                    destSafe.y,
                    undefined,
                    `Ящер затягнув вас через трубу у кімнату: ${destLoc.name}!`
                  );
                } else if (
                  safariModeRef.current &&
                  (
                    (safariSelectedRef.current?.type === 'lizard' && safariSelectedRef.current.id === entry.id) ||
                    (carriedAi && safariSelectedRef.current?.type === 'slugcat' && safariSelectedRef.current.id === carriedAi.id)
                  )
                ) {
                  switchSpectatorViewRoom(destLoc, destSafe.x, destSafe.y);
                } else if (prevRoomId === activeLoc.id || targetRoomId === activeLoc.id) {
                  setLastAction(`Ящер проліз через трубу у кімнату: ${destLoc.name}!`);
                }
                refreshActiveRoomLizard();
                if (webRTCManager.remotePlayers.size > 0) {
                  sendAuthoritativeLizardsSync();
                }
              },
              () => {
                if (entry.roomId === activeLoc.id) {
                  setLastAction('Ящер заліз у лігво, залишив здобич, виліз назовні та пішов далі полювати!');
                }
              },
              { width: rEnv.width, height: rEnv.height, roomId: roomLoc.id },
              lizPossessedControls,
              roomLoc.region === 'SD'
                ? {
                    isSnowValley: true,
                    ambientChill: computeSdColdFactor().ambientChill,
                    isShelter: !!roomLoc.isShelterRoom,
                    heatSources: rEnv.heatSources,
                  }
                : undefined
            );
          } else {
            // Simplified simulation for empty rooms with natural pipe & den emergence
            const moveBgLizardToRoom = (chosenPipe: EditorTransitPipe) => {
              if (!chosenPipe.targetLocationId) return false;
              const destRoom = getLocationById(chosenPipe.targetLocationId);
              if (!destRoom || destRoom.isShelterRoom) return false;
              const prevRoomId = entry.roomId;
              const retPipe = destRoom.transitPipes.find(p => p.targetLocationId === prevRoomId);
              const destSafe = resolveSafeLizardSpawn(
                destRoom,
                chosenPipe.targetSpawnX ?? retPipe?.startX,
                chosenPipe.targetSpawnY ?? retPipe?.startY
              );
              entry.roomId = destRoom.id;
              liz.pipeCooldown = 6.0;
              if (liz.state === 'leaving_den') {
                liz.state = 'patrol';
                liz.patrolTimer = 6.0;
                liz.patrolTargetX = destSafe.x > destRoom.width * 0.5 ? destSafe.x - 220 : destSafe.x + 220;
                liz.patrolTargetY = destSafe.y;
              }
              if (retPipe) {
                liz.startPipeEmergence(
                  retPipe.endX,
                  retPipe.endY,
                  destSafe.x + liz.width / 2,
                  destSafe.y + liz.height / 2,
                  0.85
                );
              } else {
                liz.x = destSafe.x;
                liz.y = destSafe.y;
                liz.vx = 0;
                liz.vy = 0;
                liz.resetProceduralPose(destSafe.x, destSafe.y);
              }
              const carriedAi = (liz.grabbedTarget === 'peer' && liz.grabbedPeerId)
                ? aiSlugcatsRef.current.get(liz.grabbedPeerId)
                : undefined;
              if (carriedAi) {
                carriedAi.roomId = destRoom.id;
                carriedAi.resetPose(destSafe.x, destSafe.y);
              }
              refreshActiveRoomLizard();
              if (destRoom.id === activeLoc.id) {
                setLastAction(`Ящер виліз із труби у кімнату: ${destRoom.name}!`);
              }
              return true;
            };

            if (liz.pipeTransit) {
              liz.pipeTransit.progress += delta / liz.pipeTransit.duration;
              const p = Math.min(1, liz.pipeTransit.progress);
              liz.x = liz.pipeTransit.fromX + (liz.pipeTransit.toX - liz.pipeTransit.fromX) * p - liz.width / 2;
              liz.y = liz.pipeTransit.fromY + (liz.pipeTransit.toY - liz.pipeTransit.fromY) * p - liz.height / 2;
              const carriedAi = (liz.grabbedTarget === 'peer' && liz.grabbedPeerId)
                ? aiSlugcatsRef.current.get(liz.grabbedPeerId)
                : undefined;
              if (carriedAi) {
                carriedAi.x = liz.pipeTransit.fromX + (liz.pipeTransit.toX - liz.pipeTransit.fromX) * p - 12;
                carriedAi.y = liz.pipeTransit.fromY + (liz.pipeTransit.toY - liz.pipeTransit.fromY) * p - 19;
              }
              if (p >= 1) {
                if (liz.pipeTransit.targetLocationId) {
                  const destRoom = getLocationById(liz.pipeTransit.targetLocationId);
                  if (destRoom) {
                    const prevRoomId = entry.roomId;
                    const retPipe = destRoom.transitPipes.find(tp => tp.targetLocationId === prevRoomId);
                    const destSafe = resolveSafeLizardSpawn(
                      destRoom,
                      liz.pipeTransit.targetSpawnX ?? retPipe?.startX,
                      liz.pipeTransit.targetSpawnY ?? retPipe?.startY
                    );
                    entry.roomId = destRoom.id;
                    if (liz.state === 'leaving_den') liz.state = 'patrol';
                    liz.pipeTransit = null;
                    liz.pipeCooldown = 6.0;
                    if (retPipe) {
                      liz.startPipeEmergence(retPipe.endX, retPipe.endY, destSafe.x + liz.width / 2, destSafe.y + liz.height / 2, 0.85);
                    } else {
                      liz.x = destSafe.x;
                      liz.y = destSafe.y;
                      liz.resetProceduralPose(destSafe.x, destSafe.y);
                    }
                    if (carriedAi) {
                      carriedAi.roomId = destRoom.id;
                      carriedAi.resetPose(destSafe.x, destSafe.y);
                    }
                    refreshActiveRoomLizard();
                    return;
                  }
                }
                liz.pipeTransit = null;
                liz.pipeCooldown = 6.0;
              }
              liz.updateProceduralBody();
              return;
            }

            if (liz.state === 'dead') return;
            if (liz.stunTimer > 0) {
              liz.stunTimer = Math.max(0, liz.stunTimer - delta);
              if (liz.stunTimer === 0 && liz.state === 'stunned') {
                liz.state = 'patrol';
              }
              return;
            }
            if (liz.pipeCooldown > 0) {
              liz.pipeCooldown = Math.max(0, liz.pipeCooldown - delta);
            }

            // Keep grabbed AI prey synced to lizard jaws in background rooms
            const bgGrabbedAi = (liz.grabbedTarget === 'peer' && liz.grabbedPeerId)
              ? aiSlugcatsRef.current.get(liz.grabbedPeerId)
              : undefined;
            if (bgGrabbedAi) {
              const mouthOffsetX = liz.facingRight ? liz.width - 2 : -10;
              bgGrabbedAi.x = liz.x + mouthOffsetX;
              bgGrabbedAi.y = liz.y + 4;
            }

            // Background lizard emerging from one of the 3 Lizard Dens at cycle start / post-deposit
            if (roomLoc.isLizardDenRoom && liz.state === 'leaving_den') {
              const exitPipe = rEnv.transitPipes.find(p => !!p.targetLocationId && !p.isShelterPipe);
              if (exitPipe) {
                const lxMid = liz.x + liz.width / 2;
                const lyMid = liz.y + liz.height / 2;
                const dxP = exitPipe.startX - lxMid;
                const dyP = exitPipe.startY - lyMid;
                const distP = Math.hypot(dxP, dyP);
                if (distP > 12) {
                  liz.facingRight = dxP >= 0;
                  liz.x += (dxP / distP) * (delta * 150);
                  liz.y += (dyP / distP) * (delta * 150);
                }
                liz.updateProceduralBody();
                if (liz.pipeCooldown <= 0 && distP < 65) {
                  moveBgLizardToRoom(exitPipe);
                }
                return;
              }
            }

            // Background lizard dragging grabbed prey home to its den
            if (liz.grabbedTarget === 'peer' && bgGrabbedAi) {
              if (roomLoc.isLizardDenRoom) {
                const nestX = rEnv.denData ? rEnv.denData.x + rEnv.denData.w / 2 : 430;
                const nestY = rEnv.denData ? rEnv.denData.y + rEnv.denData.h / 2 : 345;
                const lxMid = liz.x + liz.width / 2;
                const lyMid = liz.y + liz.height / 2;
                const dNest = Math.hypot(nestX - lxMid, nestY - lyMid);
                if (dNest > 18) {
                  liz.facingRight = nestX >= lxMid;
                  liz.x += ((nestX - lxMid) / dNest) * (delta * 140);
                  liz.y += ((nestY - lyMid) / dNest) * (delta * 140);
                }
                bgGrabbedAi.x = liz.x + (liz.facingRight ? liz.width - 2 : -10);
                bgGrabbedAi.y = liz.y + 4;
                liz.updateProceduralBody();
                if (dNest < 50) {
                  liz.grabbedTarget = null;
                  liz.grabbedPeerId = null;
                  bgGrabbedAi.x = nestX - 12;
                  bgGrabbedAi.y = nestY - 19;
                  liz.state = 'leaving_den';
                  liz.pipeCooldown = 0.8;
                }
                return;
              } else {
                const denPipe = rEnv.transitPipes.find(p => !!p.isDenPipe && !!p.targetLocationId?.startsWith('lizard-den-'));
                const nextHop = !denPipe ? findNextRoomTowardDen(entry.roomId) : null;
                const routePipe = denPipe || (nextHop ? rEnv.transitPipes.find(p => p.targetLocationId === nextHop && !p.isShelterPipe) : undefined);
                if (routePipe) {
                  const lxMid = liz.x + liz.width / 2;
                  const lyMid = liz.y + liz.height / 2;
                  const dxP = routePipe.startX - lxMid;
                  const dyP = routePipe.startY - lyMid;
                  const distP = Math.hypot(dxP, dyP);
                  if (distP > 12) {
                    liz.facingRight = dxP >= 0;
                    liz.x += (dxP / distP) * (delta * 140);
                    liz.y += (dyP / distP) * (delta * 140);
                  }
                  bgGrabbedAi.x = liz.x + (liz.facingRight ? liz.width - 2 : -10);
                  bgGrabbedAi.y = liz.y + 4;
                  liz.updateProceduralBody();
                  if (liz.pipeCooldown <= 0 && distP < 70) {
                    moveBgLizardToRoom(routePipe);
                  }
                  return;
                }
              }
            }

            // Persistent chase memory: if player escaped through an inter-room pipe, follow them!
            if (liz.pipePursuitMemory && liz.pipePursuitMemory.timer > 0) {
              liz.pipePursuitMemory.timer -= delta;
              liz.pipePursuitMemory.reactDelay = Math.max(0, liz.pipePursuitMemory.reactDelay - delta);
              const lxMid = liz.x + liz.width / 2;
              const distToPipeX = liz.pipePursuitMemory.entryX - lxMid;
              if (Math.abs(distToPipeX) > 10) {
                liz.facingRight = distToPipeX > 0;
                liz.x += Math.sign(distToPipeX) * (delta * 155);
              }
              liz.y = Math.max(60, Math.min(rEnv.floorY - liz.height, liz.pipePursuitMemory.entryY - liz.height / 2));
              liz.updateProceduralBody();

              if (
                liz.pipePursuitMemory.targetRoomId &&
                liz.pipePursuitMemory.reactDelay <= 0 &&
                liz.pipeCooldown <= 0 &&
                Math.abs(distToPipeX) < 80
              ) {
                const destRoom = getLocationById(liz.pipePursuitMemory.targetRoomId);
                if (destRoom && !destRoom.isShelterRoom) {
                  const retPipe = destRoom.transitPipes.find(p => p.targetLocationId === entry.roomId);
                  const destSafe = resolveSafeLizardSpawn(
                    destRoom,
                    liz.pipePursuitMemory.spawnX ?? retPipe?.startX,
                    liz.pipePursuitMemory.spawnY ?? retPipe?.startY
                  );
                  entry.roomId = destRoom.id;
                  liz.pipePursuitMemory = null;
                  liz.state = 'hunt';
                  liz.lostPlayerTimer = 15.0;
                  liz.lastKnownPreyX = destSafe.x;
                  liz.lastKnownPreyY = destSafe.y;
                  liz.pipeCooldown = 5.0;
                  if (retPipe) {
                    liz.startPipeEmergence(
                      retPipe.endX,
                      retPipe.endY,
                      destSafe.x + liz.width / 2,
                      destSafe.y + liz.height / 2,
                      0.85
                    );
                  } else {
                    liz.x = destSafe.x;
                    liz.y = destSafe.y;
                    liz.vx = 0;
                    liz.vy = 0;
                    liz.resetProceduralPose(destSafe.x, destSafe.y);
                  }
                  refreshActiveRoomLizard();
                  if (destRoom.id === activeLoc.id) {
                    setLastAction(`Ящер вистежив вас і проліз у кімнату: ${destRoom.name}!`);
                  }
                  if (webRTCManager.remotePlayers.size > 0) {
                    sendAuthoritativeLizardsSync();
                  }
                  return;
                }
              }

              if (liz.pipePursuitMemory && liz.pipePursuitMemory.timer <= 0) {
                liz.pipePursuitMemory = null;
                liz.state = 'patrol';
              }
              return;
            }

            liz.x += (liz.facingRight ? 1 : -1) * (delta * 85);
            liz.y = Math.max(60, Math.min(rEnv.floorY - liz.height, liz.y));
            if (liz.x < 60) {
              liz.x = 60;
              liz.facingRight = true;
            } else if (liz.x > rEnv.width - 80) {
              liz.x = rEnv.width - 80;
              liz.facingRight = false;
            }
            liz.updateProceduralBody();

            if (liz.pipeCooldown <= 0 && rEnv.transitPipes.length > 0) {
              const interPipes = rEnv.transitPipes.filter(p => !!p.targetLocationId && !p.isShelterPipe && !(p.isDenPipe && !roomLoc.isLizardDenRoom));
              if (interPipes.length > 0 && Math.random() < 0.0022) {
                const chosenPipe = interPipes[Math.floor(Math.random() * interPipes.length)];
                if (chosenPipe.targetLocationId) {
                  moveBgLizardToRoom(chosenPipe);
                }
              }
            }
          }
        });

        // AI-Controlled Slugcats Simulation (Safari Mode & New Year Bots Mode)
        if ((safariModeRef.current || newYearModeRef.current === 'bots') && aiSlugcatsRef.current.size > 0) {
          const isNewYearBotMode = newYearModeRef.current === 'bots';
          const simulatedBgItemRooms = new Set<string>();
          for (const ai of aiSlugcatsRef.current.values()) {
            // Infinite respawn for defeated New Year bots
            if (isNewYearBotMode && ai.state === 'dead') {
              if (ai.heldItem) {
                const heldWorld = ai.heldItem as WorldItem;
                heldWorld.isHeld = false;
                heldWorld.heldBy = undefined;
                heldWorld.sleeping = false;
                heldWorld.vx = (Math.random() - 0.5) * 2;
                heldWorld.vy = -1.8;
                ai.heldItem = null;
              }
              const prevTimer = nyBotRespawnTimers.get(ai.id) ?? 2.6;
              const nextTimer = prevTimer - delta;
              if (nextTimer <= 0) {
                nyBotRespawnTimers.delete(ai.id);
                const safe = pickNewYearSpawn();
                ai.hp = ai.maxHp;
                ai.state = 'normal';
                ai.stunTimer = 0;
                ai.resetPose(safe.x, safe.y);
                spawnSparks(safe.x + 12, safe.y + 18, 10, ['#ffffff', '#bae6fd'], 3.5);
              } else {
                nyBotRespawnTimers.set(ai.id, nextTimer);
              }
              continue;
            }

            const aiRoomLoc = getLocationById(ai.roomId) || activeLoc;
            const aiEnv = getRoomEnv(aiRoomLoc);
            const isInActiveRoom = ai.roomId === activeLoc.id;
            const aiRoomItems = isInActiveRoom ? items : getOrInitRoomItems(aiRoomLoc);
            const roomLizards: PinkLizard[] = [];
            cycleLizardsRef.current.forEach((lEntry) => {
              if (lEntry.roomId === ai.roomId) roomLizards.push(lEntry.lizard);
            });

            const isThisAiPossessed =
              safariModeRef.current &&
              safariPossessingRef.current &&
              safariSelectedRef.current?.type === 'slugcat' &&
              safariSelectedRef.current?.id === ai.id;

            if (isThisAiPossessed && ai.state === 'dead') {
              safariPossessingRef.current = false;
              setSafariPossessing(false);
            }

            const aiPossessedCtrl = (isThisAiPossessed && ai.state !== 'dead')
              ? {
                  left: ctrl.left,
                  right: ctrl.right,
                  up: ctrl.up,
                  down: ctrl.down,
                  jump: ctrl.jump,
                  grab: safariActionPulseRef.current.grab || safariActionHoldRef.current.grab,
                  throwItem: safariActionPulseRef.current.throwItem || safariActionHoldRef.current.throwItem,
                  eat: safariActionPulseRef.current.eat || safariActionHoldRef.current.eat,
                }
              : null;

            const opponents: Array<{ id: string; x: number; y: number; vx: number; vy: number; width: number; height: number; state: SlugcatState }> = [];
            if (isNewYearBotMode) {
              if (!safariModeRef.current && player.state !== 'dead') {
                opponents.push({
                  id: 'player',
                  x: player.x,
                  y: player.y,
                  vx: player.vx,
                  vy: player.vy,
                  width: player.width,
                  height: player.height,
                  state: player.state,
                });
              }
              for (const other of aiSlugcatsRef.current.values()) {
                if (other.id !== ai.id && other.roomId === ai.roomId && other.state !== 'dead') {
                  opponents.push({
                    id: other.id,
                    x: other.x,
                    y: other.y,
                    vx: other.vx,
                    vy: other.vy,
                    width: other.width,
                    height: other.height,
                    state: other.state,
                  });
                }
              }
            }

            const prevItemCount = aiRoomItems.length;
            let bgItemsMutated = false;
            ai.update(
              delta,
              {
                width: aiEnv.width,
                height: aiEnv.height,
                roomId: aiRoomLoc.id,
                platforms: aiEnv.platforms,
                poles: aiEnv.poles,
                transitPipes: aiEnv.transitPipes,
              },
              roomLizards,
              aiRoomItems,
              {
                onChangedRoom: (targetRoomId, spawnX, spawnY) => {
                  const destLoc = getLocationById(targetRoomId);
                  if (!destLoc) return;
                  const oldRoomId = ai.roomId;
                  const carried = ai.heldItem as WorldItem | null;
                  if (carried) {
                    const oldIdx = aiRoomItems.indexOf(carried);
                    if (oldIdx >= 0) aiRoomItems.splice(oldIdx, 1);
                  }
                  if (oldRoomId !== activeLoc.id) {
                    syncRoomItemsCache(oldRoomId, aiRoomItems);
                  }

                  const safe = resolveSafeSpawn(destLoc, spawnX, spawnY);
                  ai.roomId = destLoc.id;
                  ai.resetPose(safe.x, safe.y);

                  if (carried) {
                    if (destLoc.id === activeLoc.id) {
                      items.push(carried);
                    } else {
                      const destItems = getOrInitRoomItems(destLoc);
                      destItems.push(carried);
                      syncRoomItemsCache(destLoc.id, destItems);
                    }
                  }

                  if (
                    safariSelectedRef.current?.type === 'slugcat' &&
                    safariSelectedRef.current?.id === ai.id
                  ) {
                    switchSpectatorViewRoom(destLoc, safe.x, safe.y);
                  }
                },
                onThrowItem: (thrower, thrown, dirSign, aimPos) => {
                  const wItem = thrown as WorldItem;
                  wItem.isHeld = false;
                  wItem.heldBy = undefined;
                  wItem.thrownBy = thrower.id;
                  wItem.sleeping = false;
                  wItem.x = thrower.chest.x + dirSign * 14;
                  wItem.y = thrower.chest.y - 2;
                  const isSp = wItem.type === 'spear' || wItem.type === 'explosive_spear';
                  const isSnowball = wItem.type === 'snowball';
                  if (aimPos && !isSnowball) {
                    const dx = aimPos.x - wItem.x;
                    const dy = aimPos.y - wItem.y;
                    const speed = isSp ? 16 : (wItem.type === 'rock' || wItem.type === 'cherrybomb' ? 12.5 : 11);
                    const g = isSp ? 0.08 : 0.22;
                    const dist = Math.max(24, Math.hypot(dx, dy));
                    const tFrames = dist / speed;
                    const rawVx = dx / tFrames;
                    const rawVy = (dy - 0.5 * g * tFrames * tFrames) / tFrames;
                    const mag = Math.hypot(rawVx, rawVy) || 1;
                    wItem.vx = (rawVx / mag) * speed;
                    wItem.vy = (rawVy / mag) * speed;
                  } else {
                    wItem.vx = dirSign * (isSp ? 16 : isSnowball ? 19.5 : 11);
                    wItem.vy = isSp ? -0.9 : isSnowball ? -0.65 : -3.4;
                  }
                  wItem.isAirborne = true;
                  bgItemsMutated = true;
                  if (wItem.type === 'cherrybomb') {
                    wItem.explosiveArmed = true;
                    wItem.fuseTimer = 0.65;
                    wItem.cherryPopCount = 2;
                  }
                  if (isSp) {
                    wItem.rotation = Math.atan2(wItem.vy, wItem.vx);
                  }
                  if (thrower.roomId === activeLoc.id) {
                    soundEngine.playThrow();
                  }
                },
                onConsumeItem: (consumer, consumed) => {
                  const idx = aiRoomItems.indexOf(consumed);
                  if (idx >= 0) aiRoomItems.splice(idx, 1);
                  bgItemsMutated = true;
                  if (consumer.roomId === activeLoc.id) {
                    soundEngine.playEatComplete();
                  } else {
                    syncRoomItemsCache(consumer.roomId, aiRoomItems);
                  }
                },
                onSoundPickup: () => {
                  bgItemsMutated = true;
                  if (ai.roomId === activeLoc.id) soundEngine.playPickup();
                },
              },
              aiPossessedCtrl,
              {
                isShelterRoom: !!aiRoomLoc.isShelterRoom,
                isLizardDenRoom: !!aiRoomLoc.isLizardDenRoom,
                cycleRemainingSeconds: cycleSecondsLeftRef.current,
                isRaining: !isNewYearBotMode && aiRoomLoc.region !== 'SD' && cycleSecondsLeftRef.current <= 0,
              },
              {
                allowArenaCombat: isNewYearBotMode,
                opponents,
              },
              aiRoomLoc.region === 'SD'
                ? {
                    isSnowValley: true,
                    ambientChill: computeSdColdFactor().ambientChill,
                    isShelter: !!aiRoomLoc.isShelterRoom,
                    heatSources: aiEnv.heatSources,
                  }
                : undefined
            );

            // Lightweight projectile & stuck-spear simulation for background rooms so offscreen AI combat resolves properly
            if (!isInActiveRoom && ai.roomId === aiRoomLoc.id && !simulatedBgItemRooms.has(aiRoomLoc.id)) {
              simulatedBgItemRooms.add(aiRoomLoc.id);
              for (let bgIdx = aiRoomItems.length - 1; bgIdx >= 0; bgIdx--) {
                const bgItem = aiRoomItems[bgIdx];
                if (bgItem.isHeld) continue;
                if (bgItem.isStuck && bgItem.stuckTarget === 'lizard') {
                  const stuckLiz = bgItem.stuckLizardId
                    ? roomLizards.find(l => l.id === bgItem.stuckLizardId)
                    : roomLizards[0];
                  if (stuckLiz) {
                    bgItem.x = stuckLiz.x + stuckLiz.width / 2 + (bgItem.stuckOffsetX ?? 0);
                    bgItem.y = stuckLiz.y + stuckLiz.height / 2 + (bgItem.stuckOffsetY ?? 0);
                    bgItemsMutated = true;
                  }
                  continue;
                }
                if (!bgItem.isAirborne) continue;
                bgItemsMutated = true;
                const isSp = bgItem.type === 'spear' || bgItem.type === 'explosive_spear';
                bgItem.vy += isSp ? 0.08 : 0.22;
                bgItem.vx *= isSp ? 0.998 : 0.995;
                bgItem.x += bgItem.vx;
                bgItem.y += bgItem.vy;
                if (isSp) bgItem.rotation = Math.atan2(bgItem.vy, bgItem.vx);

                let hitLizBg = false;
                for (const targetLiz of roomLizards) {
                  if (targetLiz.state === 'dead' || targetLiz.pipeTransit) continue;
                  const lizHit = targetLiz.hitTestPoint(bgItem.x, bgItem.y, isSp ? 10 : 7);
                  if (lizHit.hit) {
                    hitLizBg = true;
                    const aiAttacker = bgItem.thrownBy ? aiSlugcatsRef.current.get(bgItem.thrownBy) : undefined;
                    const cfg = aiAttacker ? SLUGCAT_CHARACTERS[aiAttacker.characterId] : SLUGCAT_CHARACTERS.survivor;
                    const dmg = isSp
                      ? Math.round((bgItem.type === 'explosive_spear' ? 0.85 : 1.0) * cfg.outgoingDamageMult * lizHit.damageMult * 100) / 100
                      : Math.round(0.2 * cfg.outgoingDamageMult * lizHit.damageMult * 100) / 100;
                    const stun = roundToOneDecimal((isSp ? 2.5 : 1.8) * cfg.outgoingStunMult * lizHit.stunMult);
                    targetLiz.takeDamage(dmg, stun);
                    targetLiz.vx += bgItem.vx * 0.12;
                    targetLiz.vy += -2.0;
                    bgItem.isAirborne = false;
                    if (isSp) {
                      bgItem.isStuck = true;
                      bgItem.stuckTarget = 'lizard';
                      bgItem.stuckLizardId = targetLiz.id;
                      bgItem.stuckOffsetX = lizHit.offsetX;
                      bgItem.stuckOffsetY = lizHit.offsetY;
                      bgItem.stuckAngle = bgItem.rotation;
                      bgItem.vx = 0;
                      bgItem.vy = 0;
                    } else {
                      bgItem.vx = -bgItem.vx * 0.3;
                      bgItem.vy = -1.6;
                    }
                    break;
                  }
                }
                if (hitLizBg) continue;

                // Stop airborne items hitting walls/floor in background room
                let hitWallBg = false;
                for (const plat of aiEnv.platforms) {
                  if (plat.type === 'wall' || plat.type === 'shelter' || plat.h >= 30) {
                    if (bgItem.x >= plat.x && bgItem.x <= plat.x + plat.w && bgItem.y >= plat.y && bgItem.y <= plat.y + plat.h) {
                      hitWallBg = true;
                      bgItem.isAirborne = false;
                      bgItem.vx = -bgItem.vx * 0.25;
                      bgItem.vy = -1.2;
                      break;
                    }
                  }
                }
                if (!hitWallBg && (bgItem.y >= aiEnv.floorY - 6 || bgItem.x < 14 || bgItem.x > aiEnv.width - 14)) {
                  bgItem.y = Math.min(aiEnv.floorY - 6, bgItem.y);
                  bgItem.isAirborne = false;
                  bgItem.vx = 0;
                  bgItem.vy = 0;
                }
              }
            }

            // Den hazard for ungrabbed AI Slugcats in background or active rooms
            if (!aiEnv.denData || aiRoomLoc.isLizardDenRoom) {
              const inDen = Boolean(
                aiRoomLoc.isLizardDenRoom ||
                (!aiRoomLoc.isShelterRoom && aiEnv.denData &&
                  ai.x + 12 >= aiEnv.denData.x &&
                  ai.x + 12 <= aiEnv.denData.x + aiEnv.denData.w &&
                  ai.y + 19 >= aiEnv.denData.y &&
                  ai.y + 19 <= aiEnv.denData.y + aiEnv.denData.h + 24)
              );
              const isAiGrabbed = roomLizards.some(l => l.grabbedTarget === 'peer' && l.grabbedPeerId === ai.id);
              if (inDen && !isAiGrabbed && ai.state !== 'dead') {
                if (ai.stunTimer > 0) ai.stunTimer += delta;
                ai.hp = Math.max(0, ai.hp - 0.0033 * delta);
                if (ai.hp <= 0) {
                  ai.state = 'dead';
                  ai.stunTimer = 0;
                }
              }
            }

            // Heavy rain downpour hazard for unsheltered AI Slugcats in Outskirts (after 18s build-up; Snow Valley uses cold/blizzard)
            if (
              aiRoomLoc.region !== 'SD' &&
              cycleSecondsLeftRef.current <= 0 &&
              localStormSeconds >= 18.0 &&
              !aiRoomLoc.isShelterRoom &&
              !aiRoomLoc.isLizardDenRoom &&
              ai.state !== 'dead' &&
              ai.state !== 'sleeping'
            ) {
              ai.hp = Math.max(0, ai.hp - (1.0 / 12.0) * delta);
              if (ai.hp <= 0) {
                ai.state = 'dead';
                ai.stunTimer = 0;
              }
            }

            if (!isInActiveRoom && ai.roomId === aiRoomLoc.id && (bgItemsMutated || aiRoomItems.length !== prevItemCount)) {
              syncRoomItemsCache(aiRoomLoc.id, aiRoomItems);
            }
          }
        }

        // 20 Hz Authoritative Lizards Sync Broadcast to clients
        if (!safariModeRef.current && webRTCManager.remotePlayers.size > 0 && now - lastLizardsSyncMs >= 50) {
          lastLizardsSyncMs = now;
          sendAuthoritativeLizardsSync();
        }
      } else {
        // Non-host client: smooth interpolation toward host lizard snapshots
        cycleLizardsRef.current.forEach((entry: LizardStoreEntry) => {
          entry.lizard.interpolateClient(delta);
        });
        if (pinkLizard && pinkLizard.grabbedTarget === 'peer' && pinkLizard.grabbedPeerId === webRTCManager.localPlayerId && player.state !== 'dead') {
          const mouthOffsetX = pinkLizard.facingRight ? pinkLizard.width - 2 : -10;
          player.x = pinkLizard.x + mouthOffsetX;
          player.y = pinkLizard.y + 4;
          player.vx = pinkLizard.vx;
          player.vy = pinkLizard.vy;
        }
      }

      // ---------------- Visible Lizard Den Mechanics ----------------
      const isPlayerGrabbedNow = !safariModeRef.current && activeRoomLizards.some(
        entry => entry.lizard.grabbedTarget === 'player'
      );
      const isInsideLizardDen = !safariModeRef.current && Boolean(
        activeLoc.isLizardDenRoom ||
        (!activeLoc.isShelterRoom && activeEnv.denData && (
          player.x + 12 >= activeEnv.denData.x &&
          player.x + 12 <= activeEnv.denData.x + activeEnv.denData.w &&
          player.y + 19 >= activeEnv.denData.y &&
          player.y + 19 <= activeEnv.denData.y + activeEnv.denData.h + 24
        ))
      );

      // IMPORTANT: Only pause stun / apply slow den acid AFTER the lizard drops prey inside the den (never while actively held in jaws!)
      if (!safariModeRef.current && isInsideLizardDen && !isPlayerGrabbedNow && player.state !== 'dead') {
        if (player.stunTimer > 0) {
          player.stunTimer += delta;
        }

        denDamageTimer += delta;
        if (denDamageTimer >= 3.0) {
          denDamageTimer = 0;
          player.hp = Math.max(0, player.hp - 0.01);
          soundEngine.playCreatureHurt();
          triggerCombatMusic('lizard');
          setLastAction("Лігво ящера повільно роз'їдає слимакокота (-0.01 HP / 3с, стан на паузі)");
          if (player.hp <= 0) {
            player.state = 'dead';
            setIsDead(true);
          }
        }
      } else {
        denDamageTimer = 0;
      }

      // Dynamic Health Filter for Music:
      if (safariModeRef.current) {
        musicManager.setHealthFilter(1.0);
      } else {
        musicManager.setHealthFilter(player.hp / player.maxHp);
      }

      // ---------------- Dynamic Music Category Switching with Exact 60s Timers ----------------
      for (const entry of activeRoomLizards) {
        const liz = entry.lizard;
        if (liz.state === 'dead') continue;
        if (safariModeRef.current) {
          if (liz.state === 'hunt' || liz.state === 'drag_prey') {
            lizardCombatTimerRef.current = 60.0;
            break;
          }
          for (const ai of aiSlugcatsRef.current.values()) {
            if (ai.roomId !== activeLoc.id || ai.state === 'dead') continue;
            const d = Math.hypot((ai.x + 12) - (liz.x + 26), (ai.y + 19) - (liz.y + 12));
            if (d < 420) {
              lizardCombatTimerRef.current = 60.0;
              break;
            }
          }
          if (lizardCombatTimerRef.current === 60.0) break;
        } else {
          const distToLizard = Math.hypot((player.x + 12) - (liz.x + 26), (player.y + 19) - (liz.y + 12));
          if (distToLizard < 480 || liz.grabbedTarget === 'player' || liz.state === 'hunt') {
            lizardCombatTimerRef.current = 60.0;
            break;
          }
        }
      }

      if (lizardCombatTimerRef.current > 0) {
        lizardCombatTimerRef.current = Math.max(0, lizardCombatTimerRef.current - delta);
      }

      if (pvpCombatTimerRef.current > 0) {
        const targetPeer = pvpTargetPeerIdRef.current ? webRTCManager.remotePlayers.get(pvpTargetPeerIdRef.current) : null;
        const inSameRoom = targetPeer && targetPeer.room === activeLoc.id;
        const drainRate = inSameRoom ? 1.0 : 3.0;
        pvpCombatTimerRef.current = Math.max(0, pvpCombatTimerRef.current - delta * drainRate);
      }

      const physicalRoomLoc = frozenBodyRef.current
        ? (getLocationById(frozenBodyRef.current.roomId) || activeLoc)
        : activeLoc;
      const isPhysicallySafeInShelter =
        Boolean(physicalRoomLoc.isShelterRoom) || (!frozenBodyRef.current && inShelterChamberRef.current);
      const isPhysicallyInDen = Boolean(physicalRoomLoc.isLizardDenRoom);
      const shelterFlooded =
        newYearModeRef.current === 'none' &&
        cycleSecondsLeftRef.current <= 0 &&
        activeRegionRef.current !== 'SD' &&
        localStormSeconds >= 60.0;

      if (rainDangerTimerRef.current > 0) {
        const rainDecayRate = isPhysicallySafeInShelter && !shelterFlooded ? 3.0 : 1.0;
        rainDangerTimerRef.current = Math.max(0, rainDangerTimerRef.current - delta * rainDecayRate);
      }

      musicCheckTimer += delta;
      if (musicCheckTimer > 0.3 && !isExitingRef.current) {
        musicCheckTimer = 0;
        if (isColdThreatMusicActive()) {
          musicManager.playCategory('cold');
        } else {
          const inCombat = (lizardCombatTimerRef.current > 0) || (pvpCombatTimerRef.current > 0) || (rainDangerTimerRef.current > 0);
          musicManager.playCategory(inCombat ? 'battle' : 'game');
        }
      }

      // ---------------- Player Physics Updates ----------------
      const canControl = !safariModeRef.current && player.state === 'normal' && !isSpectatingRef.current && !cycleEndOverlayRef.current;

      // Snow Valley (SD) Player Cold & Lantern Warmth Regulation (even shelters freeze in deep overtime!)
      if (!safariModeRef.current && newYearModeRef.current === 'none') {
        if (activeLoc.region === 'SD' && player.state !== 'dead' && !frozenBodyRef.current) {
          const { ambientChill } = computeSdColdFactor();
          const shelterMult = isPhysicallySafeInShelter ? 0.45 : 1.0;
          const chill = ambientChill * shelterMult;
          const pcx = player.x + player.width / 2;
          const pcy = player.y + player.height / 2;
          let heatGain = 0;
          for (const hs of activeEnv.heatSources) {
            const radius = hs.radius ?? 185;
            const dist = Math.hypot(pcx - hs.x, pcy - hs.y);
            if (dist <= radius) {
              const factor = 1 - (dist / radius) * 0.32;
              heatGain = Math.max(heatGain, (hs.heatRate ?? 7.5) * factor);
            }
          }
          player.warmth = Math.max(0, Math.min(100, player.warmth + (heatGain - chill) * delta));
          if (player.warmth <= 0) {
            player.hp = Math.max(0, player.hp - 0.16 * delta);
            triggerCombatMusic('lizard');
            if (player.hp <= 0) {
              player.state = 'dead';
              player.vy = -2.0;
              setIsDead(true);
              if (isMultiplayerActiveRef.current) freezeLocalPlayerBody('dead');
              setLastAction(tr(settingsRef.current.language, 'freezeDeathReason'));
              if (!isSoundMutedRef.current) soundEngine.playThunder();
            }
          }
        } else {
          player.warmth = Math.min(100, player.warmth + 14 * delta);
        }

        // Cold threat music (Music/new/im_cold_help): starts at <= 40% warmth and keeps overriding all songs for 30s once > 40%
        if (
          player.state !== 'dead' &&
          !isHibernatingRef.current &&
          !cycleEndTriggeredRef.current &&
          !frozenBodyRef.current
        ) {
          if (player.warmth <= 40) {
            coldMusicHoldTimerRef.current = 30.0;
          } else if (coldMusicHoldTimerRef.current > 0) {
            coldMusicHoldTimerRef.current = Math.max(0, coldMusicHoldTimerRef.current - delta);
          }
        } else {
          coldMusicHoldTimerRef.current = 0;
        }

        if (isColdThreatMusicActive() && musicManager.getCurrentCategory() !== 'cold') {
          musicManager.playCategory('cold');
        }
      } else {
        coldMusicHoldTimerRef.current = 0;
      }

      // Lethal Downpour (Outskirts SU) OR Freezing Blizzard Overtime (Snow Valley SD) upon cycle expiry
      if (newYearModeRef.current === 'none' && cycleSecondsLeftRef.current <= 0) {
        localStormSeconds += delta;
        syncStormUi(true, localStormSeconds);
        const stormIntensity = Math.min(1.0, localStormSeconds / 25.0);
        if (activeRegionRef.current === 'SD') {
          soundEngine.setStormVolume(stormIntensity * 0.45);
        } else {
          soundEngine.setStormVolume(stormIntensity * 0.85);
        }

        if (safariModeRef.current) {
          if (localStormSeconds >= 32.0) {
            localStormSeconds = 0;
            const nextDur = getRandomCycleSeconds(activeRegionRef.current === 'SD' ? 'SD' : 'SU');
            cycleTotalDurationRef.current = nextDur;
            cycleSecondsLeftRef.current = nextDur;
            setCycleTotalDuration(nextDur);
            setCycleSecondsLeft(nextDur);
            syncStormUi(false, 0);
            soundEngine.setStormVolume(0);
            cycleRoomItemsCache.current.clear();
            cycleLizardsRef.current.clear();
            lizardsInitializedForCycle = false;
            ensureCycleLizardsInitialized(activeRegionRef.current);
            ensureCycleAiSlugcatsInitialized(true, activeRegionRef.current);
            refreshActiveRoomLizard();
            setLastAction(
              activeRegionRef.current === 'SD'
                ? '❄️ Новий цикл Сніжної долини розпочався!'
                : '🌧️ Новий цикл екосистеми Сафарі розпочався!'
            );
          }
        } else if (
          activeRegionRef.current !== 'SD' &&
          (!(isPhysicallySafeInShelter || isPhysicallyInDen) || shelterFlooded) &&
          player.state !== 'dead' &&
          player.state !== 'sleeping' &&
          !isHibernatingRef.current &&
          !isSpectatingRef.current &&
          !frozenBodyRef.current
        ) {
          const inBreachedShelter = isPhysicallySafeInShelter || isPhysicallyInDen;
          if (inBreachedShelter && shelterFlooded && !shelterFloodWarned) {
            shelterFloodWarned = true;
            setLastAction(tr(settingsRef.current.language, 'shelterFloodWarning'));
          }
          const dps = inBreachedShelter ? (1.0 / 18.0) : (1.0 / 60.0);
          player.hp = Math.max(0, player.hp - dps * delta);
          if (rainDangerTimerRef.current < 10 && !isColdThreatMusicActive()) {
            musicManager.playCategory('battle');
          }
          rainDangerTimerRef.current = 60.0;
          if (player.hp <= 0) {
            player.state = 'dead';
            player.vy = -2.5;
            setIsDead(true);
            if (isMultiplayerActiveRef.current) freezeLocalPlayerBody('dead');
            setLastAction(
              inBreachedShelter
                ? tr(settingsRef.current.language, 'shelterFloodDeathReason')
                : 'Нищівна злива змила слимакокота! Цикл закінчено трагічно.'
            );
            if (!isSoundMutedRef.current) soundEngine.playThunder();
          }
        }
      } else {
        if (localStormSeconds > 0 || lastUiStormActive || shelterFloodWarned) {
          localStormSeconds = 0;
          shelterFloodWarned = false;
          syncStormUi(false, 0);
          soundEngine.setStormVolume(0);
        }
      }

      if (!safariModeRef.current) {
      // Pipe Conduit Transit: 1.1s delayed sliding travel through pipe (no telemetry/state resets!)
      if (pipeTransit) {
        pipeTransit.progress += delta / pipeTransit.duration;
        const p = Math.min(1, pipeTransit.progress);
        const curX = pipeTransit.startX + (pipeTransit.endX - pipeTransit.startX) * p;
        const curY = pipeTransit.startY + (pipeTransit.endY - pipeTransit.startY) * p;
        player.x = curX - player.width / 2;
        player.y = curY - player.height / 2;
        player.vx = 0;
        player.vy = 0;
        player.isClimbing = false;
        player.isGrounded = false;

        if (p >= 1) {
          if (pipeTransit.targetLocationId) {
            const targetLoc = getLocationById(pipeTransit.targetLocationId);
            if (targetLoc) {
              const reqX = pipeTransit.targetSpawnX;
              const reqY = pipeTransit.targetSpawnY;
              const exitDir = (reqX ?? targetLoc.playerSpawn.x) < (targetLoc.width / 2) ? 1 : -1;
              const destRegion = getRegionByLocationId(targetLoc.id);
              pipeTransit = null;
              lastTransitTimestamp = performance.now();
              soundEngine.playPickup();
              if ((destRegion === 'SU' || destRegion === 'SD') && destRegion !== activeRegionRef.current) {
                switchRegion(targetLoc, reqX, reqY, { vx: exitDir * 2.5, vy: -1.6 });
              } else {
                transitionToLocation(
                  targetLoc,
                  reqX,
                  reqY,
                  { vx: exitDir * 2.5, vy: -1.6 },
                  targetLoc.isShelterRoom
                    ? 'Ви залізли у безпечне укриття для гібернації!'
                    : `Ви перейшли у локацію: ${targetLoc.name}!`
                );
              }
            } else {
              pipeTransit = null;
              lastTransitTimestamp = performance.now();
            }
          } else if (pipeTransit.isShelter) {
            setInShelterChamber(true);
            inShelterChamberRef.current = true;
            pipeTransit = null;
            setLastAction('Заліз у шлюз укриття для гібернації!');
          } else {
            const exitDir = pipeTransit.endX > pipeTransit.startX ? 1 : -1;
            player.x = pipeTransit.endX - player.width / 2 + exitDir * 8;
            player.y = pipeTransit.endY - player.height / 2;
            player.vx = exitDir * 3.2;
            player.vy = -2.2;
            roomTransitionGraceTimer = 1.6;
            soundEngine.playPickup();
            pipeTransit = null;
            lastTransitTimestamp = performance.now();
            setLastAction('Виліз із труби-переходу!');
          }
        }
      }

      // Update temporary slowdown from interrupted eating
      if (eatingSlowdownTimer > 0) {
        eatingSlowdownTimer -= delta;
        if (eatingSlowdownTimer < 0) eatingSlowdownTimer = 0;
      }

      // Check eating interruption if player attempts to move
      // "І щоб нельзя було двигаться коли їсиш (єслі двинулся то персонаж перестає їсти і чучуть времено замедляється) ягоду"
      if (isEating && canControl) {
        const wantsToMove = ctrl.left || ctrl.right || ctrl.up || ctrl.down || ctrl.jump;
        if (wantsToMove) {
          isEating = false;
          eatingTimer = 0;
          setIsEating(false);
          setEatingProgress(0);
          player.crouching = false;
          eatingSlowdownTimer = 1.0; // 1 second of slowdown penalty
          player.vx *= 0.2; // sudden stumble / momentum loss
          setLastAction("Рух перервав їжу! Слимакокіт спіткнувся.");
        }
      }

      // Pole Grabbing logic (only if normal and alive and not eating)
      let touchingPole: ClimbPole | null = null;
      if (canControl && !isEating) {
        for (const p of activeEnv.poles) {
          const horizontalDist = Math.abs((player.x + player.width / 2) - p.x);
          if (horizontalDist < 24 && player.y + player.height >= p.yMin - 15 && player.y <= p.yMax + 15) {
            touchingPole = p;
            break;
          }
        }

        if (touchingPole) {
          if (ctrl.up || ctrl.down) {
            if (!player.isClimbing) {
              player.isClimbing = true;
              player.x = touchingPole.x - player.width / 2;
              player.vx = 0;
              player.vy = 0;
              setLastAction('Карабкається по жердині');
            }
          }
        } else {
          player.isClimbing = false;
        }
      } else {
        player.isClimbing = false;
      }

      // Locomotion (climbing or ground/airborne/eating)
      if (player.isClimbing && touchingPole && canControl) {
        player.x += ((touchingPole.x - player.width / 2) - player.x) * 0.35;

        if (ctrl.up) {
          player.y -= 4.4;
          player.facingRight = true;
          if (player.y < touchingPole.yMin) player.y = touchingPole.yMin;
        } else if (ctrl.down) {
          player.y += 4.4;
          if (player.y > touchingPole.yMax - player.height) {
            player.y = touchingPole.yMax - player.height;
            player.isClimbing = false;
          }
        }

        if (ctrl.left && !ctrl.up && !ctrl.down) {
          player.isClimbing = false;
          player.vx = -3.2;
          player.facingRight = false;
        } else if (ctrl.right && !ctrl.up && !ctrl.down) {
          player.isClimbing = false;
          player.vx = 3.2;
          player.facingRight = true;
        }

        if (ctrl.jump) {
          player.isClimbing = false;
          player.vy = -8.5;
          if (ctrl.left) {
            player.vx = -6.0;
            player.facingRight = false;
          } else if (ctrl.right) {
            player.vx = 6.0;
            player.facingRight = true;
          } else {
            player.vx = player.facingRight ? 3.5 : -3.5;
          }
          setLastAction('Стрибок з жердини!');
          if (!isSoundMutedRef.current) {
            soundEngine.playThunder();
          }
        }
      } else {
        if (isEating) {
          player.isClimbing = false;
          player.crouching = true;
          player.vx *= 0.6;
          if (Math.abs(player.vx) < 0.05) player.vx = 0;
        } else if (canControl) {
          const isCarrying = !!carriedPlayerIdRef.current;
          const carryDebuff = isCarrying ? 0.90 : 1.0;
          const isSlowed = eatingSlowdownTimer > 0;
          const accel = (isSlowed ? 0.22 : 0.55) * carryDebuff;
          const baseWalkSpeed = (player.crouching ? 2.2 : 4.8) * carryDebuff;
          const maxWalkSpeed = (isSlowed ? Math.min(baseWalkSpeed, 2.0) : baseWalkSpeed);
          const friction = player.isGrounded ? (isSlowed ? 0.74 : 0.82) : 0.98;

          if (ctrl.down && player.isGrounded) {
            player.crouching = true;
          }

          if (ctrl.up && player.crouching) {
            player.crouching = false;
            pounceChargeTimer = 0;
          }

          if (!player.isGrounded) {
            pounceChargeTimer = 0;
          }

          const isChargingPounce = player.crouching && player.isGrounded && ctrl.jump;

          if (isChargingPounce) {
            player.vx *= 0.55;
            if (Math.abs(player.vx) < 0.05) player.vx = 0;
            pounceChargeTimer += delta;

            if (pounceChargeTimer >= 2.0) {
              const dir = player.facingRight ? 1 : -1;
              player.vx = dir * 11.5 * carryDebuff;
              player.vy = -7.6 * carryDebuff;
              player.isGrounded = false;
              player.crouching = false;
              pounceChargeTimer = 0;
              if (!isSoundMutedRef.current) soundEngine.playThunder();
              setLastAction('Високий ривок Слимакокота (Pounce)!');
            }
          } else {
            if (pounceChargeTimer >= 1.8) {
              const dir = player.facingRight ? 1 : -1;
              player.vx = dir * 11.5 * carryDebuff;
              player.vy = -7.6 * carryDebuff;
              player.isGrounded = false;
              player.crouching = false;
              pounceChargeTimer = 0;
              if (!isSoundMutedRef.current) soundEngine.playThunder();
              setLastAction('Високий ривок Слимакокота (Pounce)!');
            } else if (pounceChargeTimer > 0 && pounceChargeTimer < 1.8 && !ctrl.jump && prevJumpPressed) {
              player.vy = (isSlowed ? -6.8 : -8.5) * carryDebuff;
              player.isGrounded = false;
              player.crouching = false;
              pounceChargeTimer = 0;
              if (!isSoundMutedRef.current) soundEngine.playThunder();
              setLastAction('Стрибок з положення лежачи!');
            } else {
              pounceChargeTimer = 0;

              if (ctrl.left) {
                player.vx -= accel;
                player.facingRight = false;
              } else if (ctrl.right) {
                player.vx += accel;
                player.facingRight = true;
              } else {
                player.vx *= friction;
              }

              if (ctrl.jump && !prevJumpPressed && player.isGrounded) {
                player.vy = (isSlowed ? -6.8 : -8.5) * carryDebuff;
                player.isGrounded = false;
                player.crouching = false;
                setLastAction(isSlowed ? 'Важкий стрибок...' : (isCarrying ? 'Стрибок із гравцем на спині (-10%)' : 'Класичний стрибок Слимакокота!'));
                if (!isSoundMutedRef.current) {
                  soundEngine.playThunder();
                }
              }
            }
          }

          if (player.vx > maxWalkSpeed) player.vx = maxWalkSpeed;
          if (player.vx < -maxWalkSpeed) player.vx = -maxWalkSpeed;

          if (carriedPlayerIdRef.current) {
            const carriedPeer = webRTCManager.remotePlayers.get(carriedPlayerIdRef.current);
            if (carriedPeer) {
              carriedPeer.x = player.x + (player.facingRight ? -4 : 4);
              carriedPeer.y = player.y - 14;
            }
          }

          const carrier = Array.from(webRTCManager.remotePlayers.values()).find(rp => rp.carryingPeerId === webRTCManager.localPlayerId);
          if (carrier) {
            if (ctrl.jump && !prevJumpPressed) {
              player.vy = -7.5;
              player.vx = player.facingRight ? 4.5 : -4.5;
              player.isGrounded = false;
              if (!isSoundMutedRef.current) soundEngine.playThunder();
              setLastAction('Ви зістрибнули зі спини гравця!');
            } else {
              player.x = carrier.x + (carrier.facingRight ? -4 : 4);
              player.y = carrier.y - 14;
            }
          }

          const pickupCand = Array.from(webRTCManager.remotePlayers.values()).find(rp =>
            rp.room === activeLoc.id &&
            (rp.stunTimer > 0 || rp.crouching) &&
            Math.hypot((player.x + 12) - (rp.x + 12), (player.y + 19) - (rp.y + 19)) < 44
          );
          syncPickupCandidateUi(pickupCand ? { id: pickupCand.id, name: pickupCand.name } : null);

          prevJumpPressed = ctrl.jump;
        } else if (player.state === 'sleeping' || isSpectatingRef.current) {
          // Curled fast asleep inside the shelter: locked completely in place
          player.vx = 0;
          player.vy = 0;
          player.crouching = true;
          player.isClimbing = false;
          pounceChargeTimer = 0;
          prevJumpPressed = false;
        } else {
          const friction = player.isGrounded ? 0.92 : 0.98;
          player.vx *= friction;
          player.crouching = false;
          pounceChargeTimer = 0;
          prevJumpPressed = false;
        }

        if (player.state !== 'sleeping' && !isSpectatingRef.current) {
          // Gravity
          if (!player.isGrounded) {
            player.vy += 0.38;
            if (player.vy > 12) player.vy = 12;
          }

          // Apply movement
          player.x += player.vx;
          player.y += player.vy;
        }

        // Platform & Wall collisions
        player.isGrounded = false;
        for (const plat of activeEnv.platforms) {
          const isSolidWall = plat.type === 'wall' || plat.type === 'shelter';

          if (isSolidWall || plat.h >= 45) {
            const yOverlap = player.y + player.height > plat.y + 6 && player.y < plat.y + plat.h - 6;
            if (yOverlap) {
              if (player.x + player.width >= plat.x && (player.x + player.width - player.vx) <= plat.x + 8) {
                player.x = plat.x - player.width;
                player.vx = 0;
              } else if (player.x <= plat.x + plat.w && (player.x - player.vx) >= plat.x + plat.w - 8) {
                player.x = plat.x + plat.w;
                player.vx = 0;
              }
            }
          }

          const xIntersect = player.x + player.width > plat.x && player.x < plat.x + plat.w;
          if (xIntersect) {
            const wasAbove = (player.y + player.height - player.vy) <= plat.y + 4;
            const isInside = player.y + player.height >= plat.y && player.y < plat.y + plat.h;

            if (wasAbove && isInside && player.vy >= 0) {
              player.y = plat.y - player.height;
              player.vy = 0;
              player.isGrounded = true;
            }

            const wasBelow = (player.y - player.vy) >= plat.y + plat.h - 4;
            const isInsideCeil = player.y < plat.y + plat.h && player.y + player.height > plat.y;
            if (wasBelow && isInsideCeil && player.vy < 0) {
              player.y = plat.y + plat.h;
              player.vy = 0.1;
            }
          }
        }

        // Wall-stuck horizontal spears act as climbable/standable horizontal rungs!
        if (!ctrl.down && player.vy >= 0) {
          for (const stuckSpear of items) {
            if (
              (stuckSpear.type !== 'spear' && stuckSpear.type !== 'explosive_spear') ||
              !stuckSpear.isStuck ||
              stuckSpear.stuckTarget ||
              Math.abs(Math.cos(stuckSpear.rotation)) <= 0.75
            ) {
              continue;
            }
            const spearLeft = stuckSpear.x - 24;
            const spearRight = stuckSpear.x + 24;
            const barY = stuckSpear.y - 2;
            if (player.x + player.width > spearLeft && player.x < spearRight) {
              const wasAbove = (player.y + player.height - player.vy) <= barY + 6;
              const isAtBar = player.y + player.height >= barY && player.y + player.height <= barY + 14;
              if (wasAbove && isAtBar) {
                player.y = barY - player.height;
                player.vy = 0;
                player.isGrounded = true;
              }
            }
          }
        }

        // Karma-5 Region Gate blast door barrier & hydraulic opening animation
        if (gateWarnCooldown > 0) {
          gateWarnCooldown = Math.max(0, gateWarnCooldown - delta);
        }
        if (activeEnv.isGateRoom && activeEnv.gateConfig) {
          const gc = activeEnv.gateConfig;
          const pxCenter = player.x + player.width / 2;
          const approachingFromWest = pxCenter < gc.gateX;
          const reqKarma = approachingFromWest ? gc.requiredKarmaEast : gc.requiredKarmaWest;
          const hasKarma = safariModeRef.current || playerSaveRef.current.karma >= reqKarma;

          if (Math.abs(pxCenter - gc.gateX) < 165) {
            if (hasKarma) {
              gateOpenProgress = Math.min(1, gateOpenProgress + delta * 0.75);
              if (!gateSoundPlayed && gateOpenProgress > 0.12) {
                gateSoundPlayed = true;
                if (!isSoundMutedRef.current) soundEngine.playShelterDoor();
                setLastAction(tr(settingsRef.current.language, 'gateKarmaUnlocked'));
              }
            } else {
              gateOpenProgress = Math.max(0, gateOpenProgress - delta * 1.4);
              if (Math.abs(pxCenter - gc.gateX) < 95 && gateWarnCooldown <= 0) {
                gateWarnCooldown = 2.0;
                setLastAction(tr(settingsRef.current.language, 'gateKarmaBlocked'));
              }
            }
          } else if (Math.abs(pxCenter - gc.gateX) > 220) {
            gateOpenProgress = Math.max(0, gateOpenProgress - delta * 0.65);
            if (gateOpenProgress === 0) gateSoundPlayed = false;
          }

          if (gateOpenProgress < 0.72) {
            const halfGateW = (gc.gateWidth ?? 34) / 2;
            const dLeft = gc.gateX - halfGateW;
            const dRight = gc.gateX + halfGateW;
            const gapBottom = 480 - gateOpenProgress * 287;
            if (player.y + player.height > 193 && player.y < gapBottom) {
              if (player.x + player.width >= dLeft && (player.x + player.width - player.vx) <= dLeft + 10) {
                player.x = dLeft - player.width;
                player.vx = 0;
              } else if (player.x <= dRight && (player.x - player.vx) >= dRight - 10) {
                player.x = dRight;
                player.vx = 0;
              } else if (player.x + player.width > dLeft && player.x < dRight) {
                player.x = approachingFromWest ? dLeft - player.width : dRight;
                player.vx = 0;
              }
            }
          }
        } else {
          gateOpenProgress = 0;
          gateSoundPlayed = false;
        }

        // Screen boundary collisions across dynamic room width & floor/ceiling
        if (player.x < 10) {
          player.x = 10;
          player.vx = 0;
        }
        if (player.x > activeEnv.width - player.width - 10) {
          player.x = activeEnv.width - player.width - 10;
          player.vx = 0;
        }
        if (player.y < 10) {
          player.y = 10;
          player.vy = 0.1;
        }

        // Dedicated Shelter Room physical hibernation with food & rain rules:
        // - Cannot sleep if required food pips aren't filled (unless raining -> kills player!)
        if ((activeLoc.isShelterRoom || inShelterChamberRef.current) && canControl && !isHibernatingRef.current && !pipeTransit) {
          const isHoldingSleep = ctrl.jump || ctrl.down || player.crouching || isHoldingSleepBtnRef.current;
          const reqFood = charConfigRef.current.requiredFood;
          const hasReqFood = foodCountRef.current >= reqFood;
          const isRainingNow = cycleSecondsLeftRef.current <= 0;

          if (isHoldingSleep && player.isGrounded) {
            if (!hasReqFood && !isRainingNow) {
              shelterSleepTimer = 0;
              syncSleepProgressUi(0);
              if (sleepMsgCooldown <= 0) {
                sleepMsgCooldown = 1.5;
                setLastAction(`❌ Не можна спати! Заповніть обов'язкові ячейки їжі (${foodCountRef.current} / ${reqFood}).`);
              }
            } else {
              player.vx *= 0.5;
              const chargeSpeed = !hasReqFood && isRainingNow ? 3.2 : 1.0;
              shelterSleepTimer += delta * chargeSpeed;
              syncSleepProgressUi(Math.min(1, shelterSleepTimer / 1.5));
              if (shelterSleepTimer >= 1.5) {
                shelterSleepTimer = 0;
                syncSleepProgressUi(0);
                isHoldingSleepBtnRef.current = false;
                setIsHoldingSleepBtn(false);
                triggerHibernateRef.current?.();
              }
            }
          } else {
            shelterSleepTimer = Math.max(0, shelterSleepTimer - delta * 2.5);
            syncSleepProgressUi(Math.min(1, shelterSleepTimer / 1.5));
          }
        } else {
          shelterSleepTimer = 0;
          syncSleepProgressUi(0);
        }

        // Rain World shortcut transit pipes check
        if (canControl && !isEating && !pipeTransit && activeEnv.transitPipes.length > 0) {
          const pipeNow = performance.now();
          if (pipeNow - lastTransitTimestamp > 1200) {
            const px = player.x + player.width / 2;
            const py = player.y + player.height / 2;
            for (const pipe of activeEnv.transitPipes) {
              const distA = Math.hypot(px - pipe.startX, py - pipe.startY);
              const distB = Math.hypot(px - pipe.endX, py - pipe.endY);
              if (distA < 30) {
                lastTransitTimestamp = pipeNow;
                pipeTransit = {
                  startX: pipe.startX,
                  startY: pipe.startY,
                  endX: pipe.endX,
                  endY: pipe.endY,
                  progress: 0,
                  duration: 0.95,
                  isShelter: !!pipe.isShelterPipe,
                  targetLocationId: pipe.targetLocationId,
                  targetSpawnX: pipe.targetSpawnX,
                  targetSpawnY: pipe.targetSpawnY
                };
                if (isWorldAuthority() && !pipe.isShelterPipe && !pipe.isDenPipe) {
                  for (const entry of activeRoomLizards) {
                    const liz = entry.lizard;
                    if (liz.state === 'dead' || liz.state === 'stunned') continue;
                    const distToLiz = Math.hypot(px - (liz.x + liz.width / 2), py - (liz.y + liz.height / 2));
                    if (liz.state === 'hunt' || liz.lostPlayerTimer > 0 || distToLiz < 760) {
                      liz.rememberPreyPipeEntry({
                        pipeId: pipe.id,
                        fromRoomId: activeLoc.id,
                        targetRoomId: pipe.targetLocationId,
                        entryX: pipe.startX,
                        entryY: pipe.startY,
                        spawnX: pipe.targetSpawnX,
                        spawnY: pipe.targetSpawnY
                      });
                    }
                  }
                }
                soundEngine.playPipeTravel();
                setLastAction(pipe.isShelterPipe
                  ? 'Залізає у герметичний шлюз укриття...'
                  : pipe.targetLocationId
                    ? `Залізає у перехід: ${pipe.label || 'на іншу карту'}...`
                    : 'Залізає у трубу-перехід...');
                break;
              } else if (distB < 28 && !pipe.isShelterPipe && !pipe.targetLocationId) {
                lastTransitTimestamp = pipeNow;
                pipeTransit = {
                  startX: pipe.endX,
                  startY: pipe.endY,
                  endX: pipe.startX,
                  endY: pipe.startY,
                  progress: 0,
                  duration: 0.95,
                  isShelter: false
                };
                if (isWorldAuthority()) {
                  for (const entry of activeRoomLizards) {
                    const liz = entry.lizard;
                    if (liz.state === 'dead' || liz.state === 'stunned') continue;
                    const distToLiz = Math.hypot(px - (liz.x + liz.width / 2), py - (liz.y + liz.height / 2));
                    if (liz.state === 'hunt' || liz.lostPlayerTimer > 0 || distToLiz < 760) {
                      liz.rememberPreyPipeEntry({
                        pipeId: pipe.id,
                        fromRoomId: activeLoc.id,
                        entryX: pipe.endX,
                        entryY: pipe.endY
                      });
                    }
                  }
                }
                soundEngine.playPipeTravel();
                setLastAction('Залізає у трубу-перехід...');
                break;
              }
            }
          }
        }
      }
      }

      playerPosRef.current = { x: player.x, y: player.y };

      // ---------------- Update Explosions, Sparks, Shockwaves & Camera Shake ----------------
      if (cameraShakeTimer > 0) {
        cameraShakeTimer = Math.max(0, cameraShakeTimer - delta);
      }
      for (let si = shockwaves.length - 1; si >= 0; si--) {
        const sw = shockwaves[si];
        sw.life -= delta;
        const progress = 1 - Math.max(0, sw.life / sw.maxLife);
        sw.radius = 6 + (sw.maxRadius - 6) * (1 - Math.pow(1 - progress, 2));
        if (sw.life <= 0) {
          shockwaves.splice(si, 1);
        }
      }
      for (let pi = sparks.length - 1; pi >= 0; pi--) {
        const sp = sparks[pi];
        sp.life -= delta;
        sp.vy += 0.14;
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vx *= 0.96;
        if (sp.life <= 0) {
          sparks.splice(pi, 1);
        }
      }

      // ---------------- Update World Items Physics & Collisions ----------------
      const itemsToRemove = new Set<string>();
      for (const item of items) {
        if (item.isHeld) {
          item.sleeping = false;
          // Attached to carrier paws
          if (item.heldBy === 'player') {
            const dir = player.facingRight ? 1 : -1;
            item.x = player.chest.x + (dir * 9);
            item.y = player.chest.y + 3;
            item.rotation = dir > 0 ? 0.3 : -0.3;
          } else if (item.heldBy) {
            const rp = webRTCManager.remotePlayers.get(item.heldBy);
            if (rp) {
              const dir = rp.facingRight ? 1 : -1;
              const rcx = Number.isFinite(rp.chest?.x) ? rp.chest.x : rp.x + 12;
              const rcy = Number.isFinite(rp.chest?.y) ? rp.chest.y : rp.y + 18;
              item.x = rcx + (dir * 9);
              item.y = rcy + 3;
              item.rotation = dir > 0 ? 0.3 : -0.3;
            }
          }
          continue;
        }

        // Countdown armed fuse for explosive_spear and cherrybomb
        if (item.explosiveArmed) {
          item.fuseTimer = (item.fuseTimer ?? 0.35) - delta;
          if (Math.random() < 0.65) {
            spawnSparks(item.x, item.y, 2, ['#fef08a', '#fb923c', '#ef4444'], 2.4);
          }
          if (item.type === 'cherrybomb' && (item.cherryPopCount ?? 0) > 0 && item.fuseTimer < 0.32) {
            item.cherryPopCount = 0;
            soundEngine.playCherryPop();
          }
          if (item.fuseTimer <= 0) {
            detonateExplosion(
              item.x,
              item.y,
              item.type === 'explosive_spear' ? 145 : 130,
              item.type === 'explosive_spear' ? 2.4 : 0.45,
              item.type === 'explosive_spear' ? 4.2 : 4.5,
              item.type === 'explosive_spear' ? 'explosive_spear' : 'cherrybomb',
              item.thrownBy
            );
            itemsToRemove.add(item.id);
            continue;
          }
        }

        if (item.isStuck) {
          item.sleeping = true;
          // Attached to stuck target (Lizard, Player, or AI Slugcat)
          if (item.stuckTarget === 'lizard') {
            const stuckLiz = (item.stuckLizardId
              ? activeRoomLizards.find(e => e.id === item.stuckLizardId)?.lizard
              : null) || pinkLizard;
            if (stuckLiz) {
              item.x = (stuckLiz.x + stuckLiz.width / 2) + (item.stuckOffsetX ?? 0);
              item.y = (stuckLiz.y + stuckLiz.height / 2) + (item.stuckOffsetY ?? 0);
              item.rotation = item.stuckAngle ?? 0;
            }
          } else if (item.stuckTarget === 'player') {
            item.x = player.chest.x + (item.stuckOffsetX ?? 0);
            item.y = player.chest.y + (item.stuckOffsetY ?? 0);
            item.rotation = (item.stuckAngle ?? 0) + (player.ragdollAngle ?? 0);
          } else if (item.stuckTarget) {
            const stuckAi = aiSlugcatsRef.current.get(item.stuckTarget);
            if (stuckAi && stuckAi.roomId === activeLoc.id) {
              item.x = stuckAi.chest.x + (item.stuckOffsetX ?? 0);
              item.y = stuckAi.chest.y + (item.stuckOffsetY ?? 0);
              item.rotation = (item.stuckAngle ?? 0) + (stuckAi.ragdollAngle ?? 0);
            } else if (stuckAi) {
              item.stuckTarget = undefined;
              item.isStuck = false;
              item.sleeping = false;
            }
          }
          // Firmly stuck (in creature or wall/floor), static until picked up or detonated
          continue;
        }

        // Living Batfly autonomous flight / knocked-down stun behavior
        if (item.type === 'batfly' && item.flyAlive !== false) {
          item.sleeping = false;
          if ((item.flyStunTimer ?? 0) > 0) {
            item.flyStunTimer = Math.max(0, (item.flyStunTimer ?? 0) - delta);
            item.vy += 0.34;
            if (item.vy > 9) item.vy = 9;
            item.vx *= 0.90;
            item.x += item.vx;
            item.y += item.vy;
            item.rotation = Math.sin(t * 6) * 0.35;
          } else {
            item.wingPhase = (item.wingPhase ?? 0) + delta * 26;
            item.flyDecisionTimer = (item.flyDecisionTimer ?? 0) - delta;

            let nearestSlugDist = 9999;
            let nearestSlugX = 0;
            let nearestSlugY = 0;
            if (!safariModeRef.current) {
              nearestSlugX = player.x + player.width / 2;
              nearestSlugY = player.y + player.height / 2;
              nearestSlugDist = Math.hypot(item.x - nearestSlugX, item.y - nearestSlugY);
            } else {
              for (const ai of aiSlugcatsRef.current.values()) {
                if (ai.roomId !== activeLoc.id || ai.state === 'dead') continue;
                const d = Math.hypot(item.x - (ai.x + ai.width / 2), item.y - (ai.y + ai.height / 2));
                if (d < nearestSlugDist) {
                  nearestSlugDist = d;
                  nearestSlugX = ai.x + ai.width / 2;
                  nearestSlugY = ai.y + ai.height / 2;
                }
              }
            }

            let nearestLizDist = 9999;
            let nearestLizX = 0;
            let nearestLizY = 0;
            for (const lizEntry of activeRoomLizards) {
              const l = lizEntry.lizard;
              if (l.state === 'dead') continue;
              const d = Math.hypot(item.x - (l.x + l.width / 2), item.y - (l.y + l.height / 2));
              if (d < nearestLizDist) {
                nearestLizDist = d;
                nearestLizX = l.x + l.width / 2;
                nearestLizY = l.y + l.height / 2;
              }
            }

            if (nearestSlugDist < 82) {
              const awayAng = Math.atan2(item.y - nearestSlugY, item.x - nearestSlugX);
              item.flyTargetVx = Math.cos(awayAng) * 3.1;
              item.flyTargetVy = Math.sin(awayAng) * 2.4 - 0.6;
              item.flyDecisionTimer = 0.35;
            } else if (nearestLizDist < 105) {
              const awayAng = Math.atan2(item.y - nearestLizY, item.x - nearestLizX);
              item.flyTargetVx = Math.cos(awayAng) * 3.4;
              item.flyTargetVy = Math.sin(awayAng) * 2.6 - 0.6;
              item.flyDecisionTimer = 0.45;
            } else if ((item.flyDecisionTimer ?? 0) <= 0) {
              item.flyDecisionTimer = 0.65 + Math.random() * 1.1;
              const randAng = Math.random() * Math.PI * 2;
              item.flyTargetVx = Math.cos(randAng) * (1.4 + Math.random() * 1.5);
              item.flyTargetVy = Math.sin(randAng) * 1.3;
            }

            if (item.x < 65) item.flyTargetVx = Math.abs(item.flyTargetVx ?? 1.8) + 0.8;
            if (item.x > activeEnv.width - 65) item.flyTargetVx = -Math.abs(item.flyTargetVx ?? 1.8) - 0.8;
            if (item.y < 55) item.flyTargetVy = Math.abs(item.flyTargetVy ?? 1.0) + 0.5;
            if (item.y > activeEnv.floorY - 42) item.flyTargetVy = -Math.abs(item.flyTargetVy ?? 1.2) - 0.8;

            item.vx += ((item.flyTargetVx ?? 0) - item.vx) * 0.12;
            item.vy += ((item.flyTargetVy ?? 0) - item.vy) * 0.12 + Math.sin(item.wingPhase * 0.5) * 0.16;
            item.x += item.vx;
            item.y += item.vy;
            item.rotation = item.vx * 0.12;

            // Keep batfly out of solid blocks
            for (const plat of activeEnv.platforms) {
              if (plat.type === 'wall' || plat.type === 'shelter' || plat.h >= 30) {
                if (item.x > plat.x - 8 && item.x < plat.x + plat.w + 8 && item.y > plat.y - 8 && item.y < plat.y + plat.h + 8) {
                  if (item.y < plat.y + 12) {
                    item.y = plat.y - 10;
                    item.vy = -1.6;
                    item.flyTargetVy = -1.4;
                  } else {
                    const centerPlatX = plat.x + plat.w / 2;
                    item.vx = item.x < centerPlatX ? -2.2 : 2.2;
                    item.flyTargetVx = item.vx;
                    item.x += item.vx * 2;
                  }
                }
              }
            }
          }

          if (item.x < 18) { item.x = 18; item.vx = Math.abs(item.vx); }
          if (item.x > activeEnv.width - 18) { item.x = activeEnv.width - 18; item.vx = -Math.abs(item.vx); }
          if (item.y < 24) { item.y = 24; item.vy = Math.abs(item.vy); }
          if (item.y >= activeEnv.floorY - 5) {
            item.y = activeEnv.floorY - 5;
            item.vy = (item.flyStunTimer ?? 0) > 0 ? 0 : -1.5;
            item.vx *= 0.8;
          }
          continue;
        }

        // Performance optimization: resting items skip expensive physics calculations
        if (item.sleeping) {
          continue;
        }

        const isSpearItem = item.type === 'spear' || item.type === 'explosive_spear';

        // Aerodynamics and gravity during flight
        if (item.isAirborne) {
          if (isSpearItem) {
            item.vy += 0.08;
            item.vx *= 0.998;
            item.rotation = Math.atan2(item.vy, item.vx);
          } else if (item.type === 'snowball') {
            item.vy += 0.18;
            item.vx *= 0.996;
            item.rotation += item.vx * 0.06;
          } else if (item.type === 'rock' || item.type === 'cherrybomb' || item.type === 'pearl') {
            item.vy += 0.22;
            item.vx *= 0.995;
            item.rotation += item.vx * 0.08;
          } else {
            item.vy += 0.20;
            item.vx *= 0.992;
            item.rotation += item.vx * 0.05;
          }
        } else {
          item.vy += 0.38;
          if (item.vy > 12) item.vy = 12;
          item.vx *= 0.88;
        }

        item.x += item.vx;
        item.y += item.vy;

        // Airborne weapon hit test against Batflies, Lizards, Players, and Walls
        if (item.isAirborne) {
          // 0. Check collision with Batflies in flight (Rock stuns, Spear knocks/kills, Cherrybomb detonates)
          let hitBatfly = false;
          if (item.type === 'rock' || isSpearItem || item.type === 'cherrybomb') {
            for (const other of items) {
              if (other === item || other.type !== 'batfly' || other.isHeld) continue;
              const bDist = Math.hypot(item.x - other.x, item.y - other.y);
              if (bDist < 28) {
                hitBatfly = true;
                if (item.type === 'cherrybomb') {
                  detonateExplosion(item.x, item.y, 130, 0.45, 4.5, 'cherrybomb', item.thrownBy);
                  itemsToRemove.add(item.id);
                } else if (item.type === 'rock') {
                  other.flyStunTimer = 5.0;
                  other.vx = item.vx * 0.18;
                  other.vy = 1.8;
                  item.isAirborne = false;
                  item.vx = -item.vx * 0.35;
                  item.vy = -1.6;
                  soundEngine.playHit('rock');
                  spawnSparks(other.x, other.y, 6, ['#e2e8f0', '#94a3b8'], 3.0);
                  setLastAction('🪨 Ви збили Муху-кажана каменем! Підбирайте [Z/E]!');
                } else {
                  other.flyAlive = false;
                  other.flyStunTimer = 0;
                  other.sleeping = false;
                  other.vx = item.vx * 0.25;
                  other.vy = 2.0;
                  soundEngine.playHit(item.type === 'explosive_spear' ? 'explosive_spear' : 'spear');
                  if (item.type === 'explosive_spear') {
                    item.explosiveArmed = true;
                    item.fuseTimer = 0.25;
                  }
                  setLastAction('🦇 Спис збив Муху-кажана!');
                }
                break;
              }
            }
          }
          if (hitBatfly && itemsToRemove.has(item.id)) continue;

          // 1. Check collision with ALL Pink Lizards currently in this room (Sectional Head / Body / Tail Hitboxes)
          let hitAnyLizard = false;
          for (const lizEntry of activeRoomLizards) {
            const targetLiz = lizEntry.lizard;
            if (targetLiz.state === 'dead' || targetLiz.pipeTransit) continue;
            const lizHit = targetLiz.hitTestPoint(item.x, item.y, isSpearItem ? 10 : 7);
            if (lizHit.hit) {
              hitAnyLizard = true;
              if (item.type === 'berry' || item.type === 'pearl') {
                item.isAirborne = false;
                item.vx = -item.vx * 0.28;
                item.vy = -1.6;
                if (item.type === 'pearl') soundEngine.playPearlChime();
                else soundEngine.playPickup();
                break;
              }
              if (item.type === 'cherrybomb') {
                detonateExplosion(item.x, item.y, 130, 0.45, 4.5, 'cherrybomb', item.thrownBy);
                itemsToRemove.add(item.id);
                break;
              }
              const aiAttacker = item.thrownBy ? aiSlugcatsRef.current.get(item.thrownBy) : undefined;
              const cfg = aiAttacker ? SLUGCAT_CHARACTERS[aiAttacker.characterId] : charConfigRef.current;
              const kbVx = item.vx * 0.14;
              const kbVy = -2.2;
              const zoneLabel = lizHit.zone === 'head' ? 'у голову' : (lizHit.zone === 'tail' ? 'у хвіст' : 'у тіло');
              if (isSpearItem) {
                const isExpl = item.type === 'explosive_spear';
                const dmg = Math.round((isExpl ? 0.85 : 1.0) * cfg.outgoingDamageMult * lizHit.damageMult * 100) / 100;
                const stun = roundToOneDecimal((isExpl ? 2.0 : 2.5) * cfg.outgoingStunMult * lizHit.stunMult);
                soundEngine.playHit(isExpl ? 'explosive_spear' : 'spear');
                if (item.thrownBy === 'player') {
                  triggerCombatMusic('lizard');
                }
                if (isWorldAuthority()) {
                  const freedTarget = targetLiz.grabbedTarget;
                  const freedPeerId = targetLiz.grabbedPeerId;
                  targetLiz.takeDamage(dmg, stun);
                  targetLiz.vx += kbVx;
                  targetLiz.vy += kbVy;
                  if (freedTarget === 'player' && player.hp > 0 && player.state !== 'dead') {
                    player.stunTimer = 0;
                    player.state = 'normal';
                    player.vy = -3.0;
                  } else if (freedTarget === 'peer' && freedPeerId) {
                    const freedAi = aiSlugcatsRef.current.get(freedPeerId);
                    if (freedAi && freedAi.hp > 0 && freedAi.state !== 'dead') {
                      freedAi.stunTimer = 0;
                      freedAi.state = 'normal';
                      freedAi.vy = -3.0;
                    }
                  }
                  sendAuthoritativeLizardsSync();
                } else {
                  webRTCManager.broadcastPacket({
                    type: 'LIZARD_HIT',
                    senderId: webRTCManager.localPlayerId,
                    lizardId: targetLiz.id,
                    room: activeLoc.id,
                    weaponType: isExpl ? 'explosive_spear' : 'spear',
                    damage: dmg,
                    stunDuration: stun,
                    knockbackVx: kbVx,
                    knockbackVy: kbVy
                  });
                }
                item.isAirborne = false;
                item.isStuck = true;
                item.stuckTarget = 'lizard';
                item.stuckLizardId = targetLiz.id;
                item.stuckOffsetX = lizHit.offsetX;
                item.stuckOffsetY = lizHit.offsetY;
                item.stuckAngle = item.rotation;
                item.vx = 0;
                item.vy = 0;
                if (isExpl) {
                  item.explosiveArmed = true;
                  item.fuseTimer = 0.28;
                  setLastAction(`🧨 Вибуховий спис упʼявся ${zoneLabel} ящера — детонація!`);
                } else {
                  setLastAction(`Спис влучив ${zoneLabel} ящера (-${dmg.toFixed(2)} HP, стан ${stun.toFixed(1)}с)!`);
                }
              } else {
                const dmg = Math.round(0.2 * cfg.outgoingDamageMult * lizHit.damageMult * 100) / 100;
                const stun = roundToOneDecimal(1.8 * cfg.outgoingStunMult * lizHit.stunMult);
                soundEngine.playHit('rock');
                if (item.thrownBy === 'player') {
                  triggerCombatMusic('lizard');
                }
                if (isWorldAuthority()) {
                  const freedTarget = targetLiz.grabbedTarget;
                  const freedPeerId = targetLiz.grabbedPeerId;
                  targetLiz.takeDamage(dmg, stun);
                  targetLiz.vx += kbVx * 0.6;
                  targetLiz.vy += kbVy * 0.6;
                  if (freedTarget === 'player' && player.hp > 0 && player.state !== 'dead') {
                    player.stunTimer = 0;
                    player.state = 'normal';
                    player.vy = -3.0;
                  } else if (freedTarget === 'peer' && freedPeerId) {
                    const freedAi = aiSlugcatsRef.current.get(freedPeerId);
                    if (freedAi && freedAi.hp > 0 && freedAi.state !== 'dead') {
                      freedAi.stunTimer = 0;
                      freedAi.state = 'normal';
                      freedAi.vy = -3.0;
                    }
                  }
                  sendAuthoritativeLizardsSync();
                } else {
                  webRTCManager.broadcastPacket({
                    type: 'LIZARD_HIT',
                    senderId: webRTCManager.localPlayerId,
                    lizardId: targetLiz.id,
                    room: activeLoc.id,
                    weaponType: 'rock',
                    damage: dmg,
                    stunDuration: stun,
                    knockbackVx: kbVx * 0.6,
                    knockbackVy: kbVy * 0.6
                  });
                }
                item.isAirborne = false;
                item.vx = -item.vx * 0.35;
                item.vy = -1.8;
                setLastAction(`Камінь влучив ${zoneLabel} ящера! Стан ${stun.toFixed(1)}с (-${dmg.toFixed(2)} HP)`);
              }
              break;
            }
          }
          if (hitAnyLizard) continue;

          // 2. Check collision with Player (skip in Safari Mode or while grabbed by a lizard)
          const isPlayerGrabbedProjectile = activeRoomLizards.some(e => e.lizard.grabbedTarget === 'player');
          const playerDist = Math.hypot(item.x - (player.x + player.width / 2), item.y - (player.y + player.height / 2));
          if (!safariModeRef.current && !isPlayerGrabbedProjectile && playerDist < 26 && item.thrownBy !== 'player') {
            if (item.type === 'berry' || item.type === 'pearl') {
              item.isAirborne = false;
              item.vx = -item.vx * 0.28;
              item.vy = -1.6;
              if (item.type === 'pearl') soundEngine.playPearlChime();
              else soundEngine.playPickup();
              continue;
            }
            if (item.type === 'cherrybomb') {
              detonateExplosion(item.x, item.y, 130, 0.45, 4.5, 'cherrybomb', item.thrownBy);
              itemsToRemove.add(item.id);
              continue;
            }
            if (item.type === 'snowball') {
              applyHit(player, 'snowball', 0.5, 3.0, 3.0);
              spawnSparks(item.x, item.y, 14, ['#ffffff', '#e0f2fe', '#7dd3fc'], 4.2);
              itemsToRemove.add(item.id);
              continue;
            }
            applyHit(player, item.type as WeaponItemType);
            if (isSpearItem) {
              item.isAirborne = false;
              item.isStuck = true;
              item.stuckTarget = 'player';
              const hitDir = item.vx >= 0 ? 1 : -1;
              item.stuckOffsetX = hitDir * 7;
              item.stuckOffsetY = (Math.random() - 0.5) * 6;
              item.stuckAngle = item.rotation;
              item.vx = 0;
              item.vy = 0;
              player.vx += hitDir * 2.8;
              player.vy = -2.0;
              if (item.type === 'explosive_spear') {
                item.explosiveArmed = true;
                item.fuseTimer = 0.28;
              }
            } else {
              item.isAirborne = false;
              item.vx = -item.vx * 0.35;
              item.vy = -1.8;
            }
            continue;
          }

          // 2.5 Check collision with AI-Controlled Slugcats (Safari Mode & New Year Bots Mode)
          if (safariModeRef.current || newYearModeRef.current === 'bots') {
            let hitAiSlugcat = false;
            for (const ai of aiSlugcatsRef.current.values()) {
              if (ai.roomId !== activeLoc.id || ai.state === 'dead' || ai.pipeTransit || item.thrownBy === ai.id) continue;
              const isAiGrabbed = activeRoomLizards.some(e => e.lizard.grabbedTarget === 'peer' && e.lizard.grabbedPeerId === ai.id);
              if (isAiGrabbed) continue;
              const aiDist = Math.hypot(item.x - (ai.x + ai.width / 2), item.y - (ai.y + ai.height / 2));
              if (aiDist < 26) {
                hitAiSlugcat = true;
                if (item.type === 'berry' || item.type === 'pearl') {
                  item.isAirborne = false;
                  item.vx = -item.vx * 0.28;
                  item.vy = -1.6;
                  if (item.type === 'pearl') soundEngine.playPearlChime();
                  else soundEngine.playPickup();
                  break;
                }
                if (item.type === 'cherrybomb') {
                  detonateExplosion(item.x, item.y, 130, 0.45, 4.5, 'cherrybomb', item.thrownBy);
                  itemsToRemove.add(item.id);
                  break;
                }
                if (item.type === 'snowball') {
                  ai.applyProjectileHit('snowball', 0.5, 3.0);
                  soundEngine.playHit('snowball');
                  if (item.thrownBy === 'player') {
                    triggerCombatMusic('pvp');
                  }
                  ai.vx += item.vx * 0.14;
                  ai.vy = -2.2;
                  spawnSparks(item.x, item.y, 14, ['#ffffff', '#e0f2fe', '#7dd3fc'], 4.2);
                  itemsToRemove.add(item.id);
                  if (item.thrownBy === 'player' && ai.state === 'dead') {
                    setNewYearScore((prev) => ({ ...prev, kills: prev.kills + 1 }));
                    setLastAction(`❄️ Ви нокаутували ${ai.name} сніжкою!`);
                  } else {
                    setLastAction(`❄️ Сніжка влучила у ${ai.name} (-0.5 HP, стан 3.0с)!`);
                  }
                  break;
                }
                const aiAttacker = item.thrownBy ? aiSlugcatsRef.current.get(item.thrownBy) : undefined;
                const aCfg = aiAttacker ? SLUGCAT_CHARACTERS[aiAttacker.characterId] : charConfigRef.current;
                const baseDmg = isSpearItem ? 1.0 : 0.01;
                const baseStun = isSpearItem ? 1.8 : 1.2;
                ai.applyProjectileHit(item.type as WeaponItemType, baseDmg * aCfg.outgoingDamageMult, baseStun * aCfg.outgoingStunMult);
                soundEngine.playHit(item.type as WeaponItemType);
                if (item.thrownBy === 'player') {
                  triggerCombatMusic('pvp');
                }
                if (isSpearItem) {
                  item.isAirborne = false;
                  item.isStuck = true;
                  item.stuckTarget = ai.id;
                  const hitDir = item.vx >= 0 ? 1 : -1;
                  item.stuckOffsetX = hitDir * 7;
                  item.stuckOffsetY = (Math.random() - 0.5) * 6;
                  item.stuckAngle = item.rotation;
                  item.vx = 0;
                  item.vy = 0;
                  ai.vx += hitDir * 2.8;
                  ai.vy = -2.0;
                  if (item.type === 'explosive_spear') {
                    item.explosiveArmed = true;
                    item.fuseTimer = 0.28;
                  }
                } else {
                  item.isAirborne = false;
                  item.vx = -item.vx * 0.35;
                  item.vy = -1.8;
                }
                setLastAction(`🎯 ${getItemLabel(item.type)} вразив ${ai.name}!`);
                break;
              }
            }
            if (hitAiSlugcat) continue;
          }

          // 3. Check collision with Remote Players
          if (item.isAirborne && item.thrownBy === 'player') {
            for (const rp of webRTCManager.remotePlayers.values()) {
              if (rp.room !== activeLoc.id || rp.state === 'dead') continue;
              const remoteDist = Math.hypot(item.x - (rp.x + 12), item.y - (rp.y + 19));
              if (remoteDist < 26) {
                if (item.type === 'berry' || item.type === 'pearl') {
                  item.isAirborne = false;
                  item.vx = -item.vx * 0.28;
                  item.vy = -1.6;
                  if (item.type === 'pearl') soundEngine.playPearlChime();
                  else soundEngine.playPickup();
                  continue;
                }
                if (item.type === 'cherrybomb') {
                  detonateExplosion(item.x, item.y, 130, 0.45, 4.5, 'cherrybomb', item.thrownBy);
                  itemsToRemove.add(item.id);
                  break;
                }
                const cfg = charConfigRef.current;
                distributedSimulation.registerClientSideHit(
                  rp.id,
                  item.type as WeaponItemType,
                  item.x,
                  item.y,
                  cfg.outgoingDamageMult,
                  cfg.outgoingStunMult
                );
                pvpCombatTimerRef.current = 60.0;
                pvpTargetPeerIdRef.current = rp.id;
                if (!isColdThreatMusicActive()) {
                  musicManager.playCategory('battle');
                }
                if (item.type === 'snowball') {
                  soundEngine.playHit('snowball');
                  nyPendingPeerHit.set(rp.id, performance.now());
                  spawnSparks(item.x, item.y, 14, ['#ffffff', '#e0f2fe', '#7dd3fc'], 4.2);
                  itemsToRemove.add(item.id);
                  setLastAction(`❄️ Сніжка влучила у ${rp.name} (-0.5 HP, стан 3.0с)!`);
                  break;
                }
                if (isSpearItem) {
                  item.isAirborne = false;
                  item.isStuck = true;
                  item.vx = 0;
                  item.vy = 0;
                  if (item.type === 'explosive_spear') {
                    item.explosiveArmed = true;
                    item.fuseTimer = 0.28;
                  }
                } else {
                  item.isAirborne = false;
                  item.vx = -item.vx * 0.35;
                  item.vy = -1.8;
                }
                setLastAction(`ВЛУЧАННЯ! Ваш ${getItemLabel(item.type).toLowerCase()} вразив гравця ${rp.name}!`);
                break;
              }
            }
            if (itemsToRemove.has(item.id)) continue;
          }

          // 4. Airborne solid wall/monolith/metal collision (Ricochet & Wall-Stuck Spear Ledges!)
          let hitSolidWall = false;
          for (const plat of activeEnv.platforms) {
            if (plat.type === 'wall' || plat.type === 'shelter' || plat.type === 'metal' || plat.h >= 30) {
              if (item.x >= plat.x && item.x <= plat.x + plat.w && item.y >= plat.y && item.y <= plat.y + plat.h) {
                if (item.type === 'cherrybomb') {
                  detonateExplosion(item.x, item.y, 130, 0.45, 4.5, 'cherrybomb', item.thrownBy);
                  itemsToRemove.add(item.id);
                  hitSolidWall = true;
                  break;
                }
                if (item.type === 'snowball') {
                  soundEngine.playHit('snowball');
                  spawnSparks(item.x, item.y, 10, ['#ffffff', '#e0f2fe', '#7dd3fc'], 3.5);
                  itemsToRemove.add(item.id);
                  hitSolidWall = true;
                  break;
                }
                if (isSpearItem) {
                  if (plat.type === 'metal') {
                    // Metal deflects spears with bright sparks & metallic clang!
                    const prevVx = item.vx;
                    item.vx = -prevVx * 0.58;
                    item.vy = -2.8;
                    item.isAirborne = false;
                    item.rotation = Math.atan2(item.vy, item.vx);
                    item.x = prevVx >= 0 ? plat.x - 4 : plat.x + plat.w + 4;
                    soundEngine.playRicochet();
                    spawnSparks(item.x, item.y, 12, ['#fde68a', '#fbbf24', '#ffffff'], 4.5);
                    if (item.type === 'explosive_spear') {
                      item.explosiveArmed = true;
                      item.fuseTimer = 0.35;
                    } else {
                      setLastAction('⚡ Спис зрикошетив від металу з іскрами!');
                    }
                  } else {
                    // Concrete/Wall/Shelter embeds horizontally so Slugcat can climb onto it!
                    const hitFromLeft = item.vx >= 0;
                    item.isStuck = true;
                    item.isAirborne = false;
                    item.sleeping = true;
                    item.stuckWallNormal = hitFromLeft ? -1 : 1;
                    item.x = hitFromLeft ? plat.x - 14 : plat.x + plat.w + 14;
                    item.rotation = hitFromLeft ? 0 : Math.PI;
                    item.vx = 0;
                    item.vy = 0;
                    soundEngine.playHit(item.type === 'explosive_spear' ? 'explosive_spear' : 'spear');
                    if (item.type === 'explosive_spear') {
                      item.explosiveArmed = true;
                      item.fuseTimer = 0.35;
                      setLastAction('🧨 Вибуховий спис встромився у стіну — вибух!');
                    } else {
                      setLastAction('🪜 Спис застряг у стіні — на нього можна залізти!');
                    }
                  }
                } else {
                  item.isAirborne = false;
                  item.vx = -item.vx * 0.38;
                  item.vy = -1.6;
                  item.x = item.vx <= 0 ? plat.x - 2 : plat.x + plat.w + 2;
                  if (item.type === 'rock') soundEngine.playHit('rock');
                  else if (item.type === 'pearl') soundEngine.playPearlChime();
                }
                hitSolidWall = true;
                break;
              }
            }
          }
          if (hitSolidWall) continue;
        }

        // Dynamic room boundary collisions:
        if (item.type === 'cherrybomb' && item.isAirborne && (item.x <= 20 || item.x >= activeEnv.width - 20)) {
          detonateExplosion(item.x, item.y, 130, 0.45, 4.5, 'cherrybomb', item.thrownBy);
          itemsToRemove.add(item.id);
          continue;
        }
        if (item.type === 'snowball' && item.isAirborne && (item.x <= 20 || item.x >= activeEnv.width - 20)) {
          soundEngine.playHit('snowball');
          spawnSparks(item.x, item.y, 10, ['#ffffff', '#e0f2fe', '#7dd3fc'], 3.4);
          itemsToRemove.add(item.id);
          continue;
        }
        if (isSpearItem && item.isAirborne) {
          if (item.x <= 20 && item.vx < 0) {
            item.isStuck = true;
            item.isAirborne = false;
            item.sleeping = true;
            item.stuckWallNormal = 1;
            item.x = 24;
            item.vx = 0;
            item.vy = 0;
            item.rotation = Math.PI;
            soundEngine.playHit(item.type === 'explosive_spear' ? 'explosive_spear' : 'spear');
            if (item.type === 'explosive_spear') {
              item.explosiveArmed = true;
              item.fuseTimer = 0.35;
            } else {
              setLastAction('🪜 Спис застряг у стіні — на нього можна залізти!');
            }
            continue;
          }
          if (item.x >= activeEnv.width - 20 && item.vx > 0) {
            item.isStuck = true;
            item.isAirborne = false;
            item.sleeping = true;
            item.stuckWallNormal = -1;
            item.x = activeEnv.width - 24;
            item.vx = 0;
            item.vy = 0;
            item.rotation = 0;
            soundEngine.playHit(item.type === 'explosive_spear' ? 'explosive_spear' : 'spear');
            if (item.type === 'explosive_spear') {
              item.explosiveArmed = true;
              item.fuseTimer = 0.35;
            } else {
              setLastAction('🪜 Спис застряг у стіні — на нього можна залізти!');
            }
            continue;
          }
        }

        if (item.x < 15) { item.x = 15; item.vx = -item.vx * 0.4; }
        if (item.x > activeEnv.width - 15) { item.x = activeEnv.width - 15; item.vx = -item.vx * 0.4; }

        // Dynamic room floor collision
        const itemFloorY = activeEnv.floorY - 2;
        if (item.y >= itemFloorY) {
          item.y = itemFloorY;
          if (item.type === 'cherrybomb' && item.isAirborne) {
            detonateExplosion(item.x, item.y, 130, 0.45, 4.5, 'cherrybomb', item.thrownBy);
            itemsToRemove.add(item.id);
            continue;
          }
          if (item.type === 'snowball' && item.isAirborne) {
            soundEngine.playHit('snowball');
            spawnSparks(item.x, item.y, 10, ['#ffffff', '#e0f2fe', '#7dd3fc'], 3.2);
            itemsToRemove.add(item.id);
            continue;
          }
          if (isSpearItem && item.isAirborne && item.vy > 4.5) {
            item.isStuck = true;
            item.isAirborne = false;
            item.sleeping = true;
            item.vx = 0;
            item.vy = 0;
            item.rotation = Math.PI / 3;
            soundEngine.playHit(item.type === 'explosive_spear' ? 'explosive_spear' : 'spear');
            if (item.type === 'explosive_spear') {
              item.explosiveArmed = true;
              item.fuseTimer = 0.35;
            }
          } else {
            if (item.type === 'pearl' && Math.abs(item.vy) > 1.8) {
              soundEngine.playPearlChime();
            }
            item.vy = 0;
            item.vx *= 0.8;
            item.isAirborne = false;
            if (Math.abs(item.vx) < 0.1) {
              item.vx = 0;
              item.sleeping = true;
            }
          }
        }

        // Platform top landing
        if (!item.isAirborne || isSpearItem) {
          for (const plat of activeEnv.platforms) {
            if (item.x >= plat.x && item.x <= plat.x + plat.w) {
              const wasAbove = (item.y - item.vy) <= plat.y + 4;
              const isAtTop = item.y >= plat.y && item.y <= plat.y + 8;
              if (wasAbove && isAtTop && item.vy >= 0) {
                item.y = plat.y - 2;
                if (item.type === 'cherrybomb' && item.isAirborne) {
                  detonateExplosion(item.x, item.y, 130, 0.45, 4.5, 'cherrybomb', item.thrownBy);
                  itemsToRemove.add(item.id);
                  break;
                }
                if (item.type === 'snowball' && item.isAirborne) {
                  soundEngine.playHit('snowball');
                  spawnSparks(item.x, item.y, 10, ['#ffffff', '#e0f2fe', '#7dd3fc'], 3.2);
                  itemsToRemove.add(item.id);
                  break;
                }
                if (isSpearItem && plat.type === 'metal' && (item.isAirborne || Math.abs(item.vy) > 1.6)) {
                  item.vy = -Math.max(2.2, Math.abs(item.vy) * 0.5);
                  item.vx *= 0.82;
                  item.isAirborne = false;
                  soundEngine.playRicochet();
                  spawnSparks(item.x, item.y, 6, ['#fde68a', '#fbbf24', '#ffffff'], 3.2);
                  break;
                }
                if ((item.type === 'rock' || item.type === 'berry' || item.type === 'pearl') && Math.abs(item.vy) > 2) {
                  item.vy = -item.vy * (item.type === 'pearl' ? 0.52 : item.type === 'berry' ? 0.25 : 0.4);
                  item.vx *= 0.65;
                  if (item.type === 'rock') soundEngine.playHit('rock');
                  else if (item.type === 'pearl') soundEngine.playPearlChime();
                } else {
                  item.vy = 0;
                  item.vx *= 0.8;
                  item.isAirborne = false;
                  if (Math.abs(item.vx) < 0.1) {
                    item.vx = 0;
                    item.sleeping = true;
                  }
                }
              }
            }
          }
        }
      }

      if (itemsToRemove.size > 0) {
        for (let idx = items.length - 1; idx >= 0; idx--) {
          if (itemsToRemove.has(items[idx].id)) {
            items.splice(idx, 1);
          }
        }
        syncRoomItemsCache();
        if (isWorldAuthority() && webRTCManager.remotePlayers.size > 0) {
          sendAuthoritativeItemsSync();
        }
      }

      // New Year Arena: Auto-replenish scattered snowballs over time
      if (newYearModeRef.current !== 'none' && isWorldAuthority()) {
        nySnowballReplenishTimer += delta;
        if (nySnowballReplenishTimer >= 2.8) {
          nySnowballReplenishTimer = 0;
          const templateSnowballs = (NEW_YEAR_ARENA_LOCATION.items || []).filter(it => it.type === 'snowball');
          let addedCount = 0;
          for (const cand of templateSnowballs) {
            if (!items.some(it => it.id === cand.id)) {
              items.push({
                id: cand.id,
                type: 'snowball',
                x: cand.x,
                y: cand.y,
                vx: 0,
                vy: 0,
                rotation: 0,
                isHeld: false,
                isStuck: false,
                isAirborne: false,
                sleeping: true,
              });
              spawnSparks(cand.x, cand.y, 5, ['#ffffff', '#bae6fd'], 1.8);
              addedCount++;
              if (addedCount >= 4) break;
            }
          }
          if (addedCount > 0) {
            syncRoomItemsCache();
            if (webRTCManager.remotePlayers.size > 0) {
              sendAuthoritativeItemsSync();
            }
          }
        }
      }

      // ---------------- Update Food Eating Logic (Berries & Batflies, 3.5s) ----------------
      if (isEating) {
        if (player.state !== 'normal' || !player.heldItem || !isEdibleItemType(player.heldItem.type)) {
          isEating = false;
          eatingTimer = 0;
          setIsEating(false);
          setEatingProgress(0);
          if (!ctrl.down) {
            player.crouching = false;
          }
        } else {
          eatingTimer += delta;
          nibbleTimer += delta;
          if (nibbleTimer >= 0.45) {
            nibbleTimer = 0;
            if (!isSoundMutedRef.current) soundEngine.playEatNibble();
          }

          eatingUiThrottleTimer += delta;
          if (eatingUiThrottleTimer >= 0.12) {
            eatingUiThrottleTimer = 0;
            const progressPct = Math.min(100, (eatingTimer / 3.5) * 100);
            setEatingProgress(progressPct);
          }

          player.head.y += Math.sin(t * 14) * 0.5;
          player.earSway += Math.sin(t * 12) * 0.6;

          if (eatingTimer >= 3.5) {
            isEating = false;
            eatingTimer = 0;
            setIsEating(false);
            setEatingProgress(0);
            player.crouching = false;

            const consumedItem = player.heldItem;
            const wasBatfly = consumedItem?.type === 'batfly';
            player.heldItem = null;
            setHeldItemType(null);
            const bIdx = items.indexOf(consumedItem);
            if (bIdx >= 0) {
              items.splice(bIdx, 1);
            }
            syncRoomItemsCache();

            if (consumedItem) {
              webRTCManager.broadcastPacket({
                type: 'ITEM_CONSUMED',
                senderId: webRTCManager.localPlayerId,
                itemId: consumedItem.id,
                room: activeLoc.id
              });
            }

            const cfg = charConfigRef.current;
            const nextFood = Math.min(cfg.maxFood, foodCountRef.current + 1);
            foodCountRef.current = nextFood;
            setFoodCount(nextFood);
            setJustFilledIndex(nextFood - 1);
            setTimeout(() => setJustFilledIndex(null), 800);

            if (!isSoundMutedRef.current) soundEngine.playEatComplete();
            setLastAction(
              `${wasBatfly ? "🦇 Муху-кажана з'їдено!" : "Ягоду з'їдено!"} +1 ячейка їжі (${nextFood} / ${cfg.maxFood}: ${Math.min(cfg.requiredFood, nextFood)} обов'язк. + ${Math.max(0, nextFood - cfg.requiredFood)} додатк.)`
            );
          }
        }
      }

      // ---------------- Procedural Skeleton Physics (Player / Frozen Anchor / AI Slugcats) ----------------
      if (!safariModeRef.current) {
        if (frozenBodyRef.current) {
          updateSkeleton(frozenBodyRef.current, t, delta);
        } else {
          updateSkeleton(player, t, delta);
        }
      }

      if (safariModeRef.current || newYearModeRef.current === 'bots') {
        for (const ai of aiSlugcatsRef.current.values()) {
          if (ai.roomId === activeLoc.id) {
            updateSkeleton(ai, t, delta);
          }
        }
      }

      // ---------------- Procedural Skeleton Physics (Remote & Offline Peers) ----------------
      for (const rp of webRTCManager.remotePlayers.values()) {
        if (rp.room === activeLoc.id) {
          updateSkeleton(rp, t, delta);
        }
      }
      for (const ob of offlineBodiesRef.current.values()) {
        if (ob.room === activeLoc.id && !webRTCManager.remotePlayers.has(ob.id)) {
          updateSkeleton(ob, t, delta);
        }
      }

      // Consume one-frame Safari action pulses right after lizards/AI slugcats have processed them
      if (safariModeRef.current) {
        safariActionPulseRef.current.grab = false;
        safariActionPulseRef.current.throwItem = false;
        safariActionPulseRef.current.eat = false;
      }

      // Throttled WebRTC P2P Player State Broadcast (25 Hz)
      if (!safariModeRef.current && webRTCManager.connectionStatus === 'connected' && t - lastBroadcastTime > 0.04) {
        lastBroadcastTime = t;
        const anchor = frozenBodyRef.current;
        if (anchor) {
          webRTCManager.broadcastPlayerState({
            characterId: anchor.characterId,
            x: anchor.x,
            y: anchor.y,
            vx: 0,
            vy: 0,
            facingRight: anchor.facingRight,
            crouching: anchor.state === 'sleeping',
            isGrounded: true,
            isClimbing: false,
            state: anchor.state,
            hp: anchor.hp,
            maxHp: anchor.maxHp,
            stunTimer: 0,
            heldItem: anchor.heldItem,
            room: anchor.roomId,
            carriedBy: null,
            carryingPeerId: null,
            head: anchor.head,
            chest: anchor.chest,
            hips: anchor.hips,
            tail: anchor.tail
          });
        } else {
          webRTCManager.broadcastPlayerState({
            characterId: charConfigRef.current.id,
            x: player.x,
            y: player.y,
            vx: player.vx,
            vy: player.vy,
            facingRight: player.facingRight,
            crouching: player.crouching,
            isGrounded: player.isGrounded,
            isClimbing: player.isClimbing,
            state: player.state,
            hp: player.hp,
            maxHp: player.maxHp,
            stunTimer: player.stunTimer,
            heldItem: player.heldItem ? player.heldItem.type : null,
            room: activeLoc.id,
            carriedBy: null,
            carryingPeerId: carriedPlayerIdRef.current,
            head: player.head,
            chest: player.chest,
            hips: player.hips,
            tail: player.tail
          });
        }
      }

      // Authoritative item synchronization from room host to peers (all occupied/spectated rooms every 0.45s)
      if (!safariModeRef.current && isWorldAuthority() && webRTCManager.remotePlayers.size > 0 && t - lastItemsSyncTime > 0.45) {
        lastItemsSyncTime = t;
        const roomsToSync = new Set<string>([activeLoc.id]);
        for (const rp of webRTCManager.remotePlayers.values()) {
          if (rp.room) roomsToSync.add(rp.room);
        }
        const nowMs = Date.now();
        for (const [wRoom, exp] of remoteWatchedRoomsRef.current.entries()) {
          if (nowMs < exp) {
            roomsToSync.add(wRoom);
          } else {
            remoteWatchedRoomsRef.current.delete(wRoom);
          }
        }

        // Keep batflies in other occupied/spectated rooms gently flying in cache too
        for (const roomId of roomsToSync) {
          if (roomId !== activeLoc.id) {
            const loc = getLocationById(roomId);
            if (loc) {
              const rEnv = getRoomEnv(loc);
              const cached = getOrInitRoomItems(loc);
              let touched = false;
              for (const it of cached) {
                if (it.type === 'batfly' && !it.isHeld && it.flyAlive !== false) {
                  it.wingPhase = (it.wingPhase ?? 0) + 0.35;
                  it.flyDecisionTimer = (it.flyDecisionTimer ?? 0) - 0.45;
                  if ((it.flyDecisionTimer ?? 0) <= 0) {
                    it.flyDecisionTimer = 0.8 + Math.random();
                    const ang = Math.random() * Math.PI * 2;
                    it.vx = Math.cos(ang) * 2.1;
                    it.vy = Math.sin(ang) * 1.4;
                  }
                  it.x = Math.max(24, Math.min(rEnv.width - 24, it.x + it.vx * 3.5));
                  it.y = Math.max(36, Math.min(rEnv.floorY - 26, it.y + it.vy * 3.5));
                  touched = true;
                }
              }
              if (touched) {
                syncRoomItemsCache(roomId, cached);
              }
            }
          }
          sendAuthoritativeItemsSync(undefined, roomId);
        }
      } else if (!safariModeRef.current && !isWorldAuthority() && (isSpectatingRef.current || player.state === 'dead') && webRTCManager.connectionStatus === 'connected' && t - lastItemsSyncTime > 1.0) {
        lastItemsSyncTime = t;
        webRTCManager.broadcastPacket({
          type: 'REQUEST_ITEMS_SYNC',
          senderId: webRTCManager.localPlayerId,
          senderName: webRTCManager.localPlayerName,
          room: activeLoc.id
        });
      }

      // Sync state for React HUD telemetry + Safari Live Mini-Map & World Snapshot periodically
      const isCompactViewport = window.innerWidth <= 920 || (navigator.maxTouchPoints > 0 && window.innerWidth <= 1100);
      telemetryThrottleTimer += delta;
      const throttleTarget = safariModeRef.current ? (isCompactViewport ? 0.36 : 0.25) : (isCompactViewport ? 0.65 : 0.5);
      if (telemetryThrottleTimer > throttleTarget) {
        telemetryThrottleTimer = 0;

        if (safariModeRef.current) {
          if (showSafariWorldMapRef.current || showHudMiniMapRef.current || showMapOverlayRef.current) {
          // Build unified live world snapshot (platforms + lizards + slugcats + items) across all rooms
          const snap: Record<string, SafariRoomSnapshot> = {};
          const ensureRoomSnap = (roomId: string): SafariRoomSnapshot => {
            if (!snap[roomId]) snap[roomId] = { lizards: [], slugcats: [], items: [] };
            return snap[roomId];
          };

          cycleLizardsRef.current.forEach((le) => {
            ensureRoomSnap(le.roomId).lizards.push({
              id: le.id,
              x: Math.round(le.lizard.x + le.lizard.width / 2),
              y: Math.round(le.lizard.y + le.lizard.height / 2),
              facingRight: le.lizard.facingRight,
              hunting: le.lizard.state === 'hunt' || le.lizard.state === 'drag_prey',
              grabbing: !!le.lizard.grabbedTarget,
              stunned: le.lizard.state === 'stunned',
              dead: le.lizard.state === 'dead',
            });
          });

          aiSlugcatsRef.current.forEach((ai) => {
            ensureRoomSnap(ai.roomId).slugcats.push({
              id: ai.id,
              name: ai.name,
              characterId: ai.characterId,
              x: Math.round(ai.x + ai.width / 2),
              y: Math.round(ai.y + ai.height / 2),
              dead: ai.state === 'dead',
              stunned: ai.state === 'stunned',
              sleeping: ai.state === 'sleeping',
              heldItem: ai.heldItem ? ai.heldItem.type : null,
            });
          });

          // Current room live items
          const activeSnap = ensureRoomSnap(activeLoc.id);
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            if (it.isHeld) continue;
            activeSnap.items.push({
              id: it.id,
              x: Math.round(it.x),
              y: Math.round(it.y),
              type: it.type,
              pearlVariant: it.pearlVariant,
            });
          }

          // Background rooms cached or baseline items (strictly scoped to active region)
          const regionRoomsForSnap = getLocationsForRegion(activeRegionRef.current);
          const snapLocations = activeLoc.isGateRoom ? [activeLoc, ...regionRoomsForSnap] : regionRoomsForSnap;
          for (let i = 0; i < snapLocations.length; i++) {
            const bLoc = snapLocations[i];
            if (bLoc.id === activeLoc.id) continue;
            const roomSnap = ensureRoomSnap(bLoc.id);
            const cached = cycleRoomItemsCache.current.get(bLoc.id);
            if (cached) {
              for (let j = 0; j < cached.length; j++) {
                const it = cached[j];
                if (it.isHeld) continue;
                roomSnap.items.push({
                  id: it.id,
                  x: Math.round(it.x),
                  y: Math.round(it.y),
                  type: it.type,
                  pearlVariant: it.pearlVariant,
                });
              }
            } else {
              for (let j = 0; j < bLoc.items.length; j++) {
                const it = bLoc.items[j];
                roomSnap.items.push({
                  id: it.id,
                  x: Math.round(it.x),
                  y: Math.round(it.y),
                  type: it.type,
                  pearlVariant: it.pearlVariant,
                });
              }
            }
          }

          setSafariWorldSnapshot(snap);

          const camZoom = zoomRef.current;
          setHudCameraBox({
            x: Math.round(camera.x),
            y: Math.round(camera.y),
            w: Math.round(Math.min(activeEnv.width, CANVAS_WIDTH / camZoom)),
            h: Math.round(Math.min(activeEnv.height, CANVAS_HEIGHT / camZoom)),
          });
          }

          const sel = safariSelectedRef.current;
          if (!sel) {
            setSafariTargetInfo(null);
          } else if (sel.type === 'lizard') {
            const le = cycleLizardsRef.current.get(sel.id);
            if (!le) {
              setSafariTargetInfo(null);
            } else {
              if (le.roomId !== activeLoc.id) {
                const dest = getLocationById(le.roomId);
                if (dest) switchSpectatorViewRoom(dest, le.lizard.x, le.lizard.y);
              }
              setSafariTargetInfo({
                name: 'Рожевий ящер',
                sublabel: `${getLocationById(le.roomId)?.name.split(' (')[0] || le.roomId}`,
                isDead: le.lizard.state === 'dead',
                heldItem: null,
              });
            }
          } else {
            const ai = aiSlugcatsRef.current.get(sel.id);
            if (!ai) {
              setSafariTargetInfo(null);
            } else {
              if (ai.roomId !== activeLoc.id) {
                const dest = getLocationById(ai.roomId);
                if (dest) switchSpectatorViewRoom(dest, ai.x, ai.y);
              }
              const reqFood = SLUGCAT_CHARACTERS[ai.characterId].requiredFood;
              const statusNote = ai.state === 'sleeping' ? ' • Спить в укритті' : '';
              setSafariTargetInfo({
                name: ai.name,
                sublabel: `${ai.characterId === 'monk' ? 'Монах' : 'Виживший'} • ${ai.foodCount}/${reqFood} їжі • ${getLocationById(ai.roomId)?.name.split(' (')[0] || ai.roomId}${statusNote}`,
                isDead: ai.state === 'dead',
                heldItem: ai.heldItem ? ai.heldItem.type : null,
              });
            }
          }
        } else {
          const speed = Math.sqrt(player.vx * player.vx + player.vy * player.vy);

          let spears = 0;
          let rocks = 0;
          let berries = 0;
          let pearls = 0;
          let batflies = 0;
          for (let i = 0; i < items.length; i++) {
            const it = items[i].type;
            if (it === 'spear' || it === 'explosive_spear') spears++;
            else if (it === 'rock' || it === 'cherrybomb') rocks++;
            else if (it === 'berry') berries++;
            else if (it === 'pearl') pearls++;
            else if (it === 'batfly') batflies++;
          }

          setTelemetry({
            x: Math.round(player.x * 10) / 10,
            y: Math.round(player.y * 10) / 10,
            vx: Math.round(player.vx * 100) / 100,
            vy: Math.round(player.vy * 100) / 100,
            speed: Math.round(speed * 100) / 100,
            isGrounded: player.isGrounded,
            isClimbing: player.isClimbing,
            crouching: player.crouching,
            facingRight: player.facingRight,
            state: player.state,
            hp: Math.round(player.hp * 100) / 100,
            maxHp: player.maxHp,
            stunTimer: Math.max(0, Math.round(player.stunTimer * 100) / 100),
            heldItem: player.heldItem ? player.heldItem.type : null,

            npcState: pinkLizard ? (pinkLizard.state as SlugcatState) : 'normal',
            npcHp: pinkLizard ? Math.round(pinkLizard.hp * 100) / 100 : 0,
            npcMaxHp: 3.5,
            npcStunTimer: pinkLizard ? Math.max(0, Math.round(pinkLizard.stunTimer * 100) / 100) : 0,
            npcX: pinkLizard ? Math.round(pinkLizard.x) : 0,
            npcY: pinkLizard ? Math.round(pinkLizard.y) : 0,
            roomLizards: activeRoomLizards.map(e => ({
              id: e.id,
              x: Math.round(e.lizard.x + e.lizard.width / 2),
              y: Math.round(e.lizard.y + e.lizard.height / 2)
            })),

            spearsCount: spears,
            rocksCount: rocks,
            berriesCount: berries,
            pearlsCount: pearls,
            batfliesCount: batflies,
            foodCount: foodCountRef.current,
            isEating,
            eatingProgress: Math.min(100, Math.round((eatingTimer / 3.5) * 100)),
            fps: currentFps,
            particles: sparks.length,
          });

          syncWarmthUi(player.warmth);
          syncDeadUi(player.state === 'dead');
        }
      }

      // ---------------- Dynamic Camera Tracking & Zoom (including Safari Free-Cam & Target Follow) ----------------
      const currentZoom = zoomRef.current;
      const viewW = CANVAS_WIDTH / currentZoom;
      const viewH = CANVAS_HEIGHT / currentZoom;
      const maxCamX = Math.max(0, activeEnv.width - viewW);
      const maxCamY = Math.max(0, activeEnv.height - viewH);

      if (safariModeRef.current) {
        const sel = safariSelectedRef.current;
        let followedEntity = false;
        if (sel) {
          if (sel.type === 'lizard') {
            const le = cycleLizardsRef.current.get(sel.id);
            if (le) {
              if (le.roomId !== activeLoc.id) {
                const dest = getLocationById(le.roomId);
                if (dest) switchSpectatorViewRoom(dest, le.lizard.x, le.lizard.y);
              }
              const fx = le.lizard.x + le.lizard.width / 2 + (le.lizard.facingRight ? 36 : -36);
              const fy = le.lizard.y + le.lizard.height / 2;
              const clampedX = Math.max(0, Math.min(maxCamX, fx - viewW / 2));
              const clampedY = Math.max(0, Math.min(maxCamY, fy - viewH / 2));
              camera.x += (clampedX - camera.x) * 0.14;
              camera.y += (clampedY - camera.y) * 0.14;
              followedEntity = true;
            }
          } else {
            const ai = aiSlugcatsRef.current.get(sel.id);
            if (ai) {
              if (ai.roomId !== activeLoc.id) {
                const dest = getLocationById(ai.roomId);
                if (dest) switchSpectatorViewRoom(dest, ai.x, ai.y);
              }
              const fx = ai.x + ai.width / 2 + (ai.facingRight ? 32 : -32);
              const fy = ai.y + ai.height / 2;
              const clampedX = Math.max(0, Math.min(maxCamX, fx - viewW / 2));
              const clampedY = Math.max(0, Math.min(maxCamY, fy - viewH / 2));
              camera.x += (clampedX - camera.x) * 0.14;
              camera.y += (clampedY - camera.y) * 0.14;
              followedEntity = true;
            }
          }
        }
        if (!followedEntity && !safariPossessingRef.current) {
          const panSpeed = 480 * delta;
          if (ctrl.left) camera.x -= panSpeed;
          if (ctrl.right) camera.x += panSpeed;
          if (ctrl.up) camera.y -= panSpeed;
          if (ctrl.down) camera.y += panSpeed;
          camera.x = Math.max(0, Math.min(maxCamX, camera.x));
          camera.y = Math.max(0, Math.min(maxCamY, camera.y));
        }
      } else {
        let focusX = player.x + player.width / 2;
        let focusY = player.y + player.height / 2;
        let leadX = (player.state === 'normal' && !isSpectatingRef.current && (ctrl.left || ctrl.right))
          ? (player.facingRight ? 40 : -40)
          : 0;

        if ((isSpectatingRef.current || (player.state === 'dead' && isMultiplayerActiveRef.current)) && spectatedPeerIdRef.current) {
          const specPeer = webRTCManager.remotePlayers.get(spectatedPeerIdRef.current);
          if (specPeer) {
            focusX = specPeer.x + 12;
            focusY = specPeer.y + 19;
            leadX = specPeer.facingRight ? 30 : -30;
            if (specPeer.room && specPeer.room !== activeLoc.id) {
              const loc = getLocationById(specPeer.room);
              if (loc) {
                // Switches spectator viewport room ONLY — never teleports local slugcat!
                switchSpectatorViewRoom(loc, specPeer.x, specPeer.y);
              }
            }
          }
        }

        const targetCamX = (focusX + leadX) - viewW / 2;
        const targetCamY = focusY - viewH / 2;

        const clampedCamX = Math.max(0, Math.min(maxCamX, targetCamX));
        const clampedCamY = Math.max(0, Math.min(maxCamY, targetCamY));

        camera.x += (clampedCamX - camera.x) * 0.12;
        camera.y += (clampedCamY - camera.y) * 0.12;
      }

      const shakeDecay = cameraShakeTimer > 0 ? Math.min(1, cameraShakeTimer / 0.35) : 0;
      const shakeOffsetX = shakeDecay > 0 ? (Math.random() - 0.5) * 2 * cameraShakeIntensity * shakeDecay : 0;
      const shakeOffsetY = shakeDecay > 0 ? (Math.random() - 0.5) * 2 * cameraShakeIntensity * shakeDecay : 0;

      // ---------------- Drawing & Rendering ----------------
      const gfx = settingsRef.current.graphics;
      const rawScale = gfx.resolutionScale || 1;
      const resScale = isCompactViewport ? Math.min(rawScale, 0.85) : rawScale;
      const targetCanvasW = Math.round(CANVAS_WIDTH * resScale);
      const targetCanvasH = Math.round(CANVAS_HEIGHT * resScale);
      if (canvas.width !== targetCanvasW || canvas.height !== targetCanvasH) {
        canvas.width = targetCanvasW;
        canvas.height = targetCanvasH;
      }
      ctx.setTransform(resScale, 0, 0, resScale, 0, 0);

      ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      // Deep dark void background
      ctx.fillStyle = '#120f18';
      ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

      // Apply Camera Zoom & Translation
      ctx.save();
      ctx.scale(currentZoom, currentZoom);
      ctx.translate(-camera.x + shakeOffsetX, -camera.y + shakeOffsetY);

      const viewMinX = camera.x - 140;
      const viewMaxX = camera.x + viewW + 140;
      const viewMinY = camera.y - 140;
      const viewMaxY = camera.y + viewH + 140;

      // 1. Storm sky background and depth fog gradients (Winter Night Aurora for New Year Arena, or Alpine Snow Valley)
      const isSnowVisualEnv = (activeEnv.snowSurfaceStyle || activeRegionRef.current === 'SD') && newYearModeRef.current === 'none';
      if (newYearModeRef.current !== 'none') {
        const skyGrad = ctx.createLinearGradient(0, 0, 0, activeEnv.height);
        skyGrad.addColorStop(0, '#071024');
        skyGrad.addColorStop(0.5, '#10203d');
        skyGrad.addColorStop(1, '#1a2f4d');
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, activeEnv.width, activeEnv.height);

        // Soft aurora borealis ribbon
        const auroraGrad = ctx.createLinearGradient(0, 40, activeEnv.width, 280);
        auroraGrad.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
        auroraGrad.addColorStop(0.5, 'rgba(52, 211, 153, 0.14)');
        auroraGrad.addColorStop(1, 'rgba(125, 211, 252, 0.08)');
        ctx.fillStyle = auroraGrad;
        ctx.beginPath();
        ctx.moveTo(0, 120);
        for (let ax = 0; ax <= activeEnv.width; ax += 200) {
          ctx.lineTo(ax, 125 + Math.sin(t * 0.4 + ax * 0.004) * 32);
        }
        ctx.lineTo(activeEnv.width, 260);
        ctx.lineTo(0, 260);
        ctx.closePath();
        ctx.fill();

        // Crisp winter stars (batched + culled to viewport)
        ctx.fillStyle = 'rgba(224, 242, 254, 0.72)';
        ctx.beginPath();
        for (let st = 0; st < 48; st++) {
          const sx = (st * 211) % activeEnv.width;
          const sy = 24 + ((st * 137) % 340);
          if (sx < viewMinX || sx > viewMaxX || sy < viewMinY || sy > viewMaxY) continue;
          const sz = Math.max(1.2, (0.8 + Math.sin(t * 1.8 + st) * 0.5) * 1.8);
          ctx.rect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
        }
        ctx.fill();
      } else if (isSnowVisualEnv) {
        const sdSkyGrad = ctx.createLinearGradient(0, 0, 0, activeEnv.height);
        sdSkyGrad.addColorStop(0, '#0b1424');
        sdSkyGrad.addColorStop(0.45, '#15243b');
        sdSkyGrad.addColorStop(1, '#223650');
        ctx.fillStyle = sdSkyGrad;
        ctx.fillRect(0, 0, activeEnv.width, activeEnv.height);

        // Distant layered alpine peaks & snowy hills silhouette
        ctx.fillStyle = 'rgba(15, 28, 48, 0.78)';
        ctx.beginPath();
        ctx.moveTo(0, activeEnv.height);
        for (let mx = 0; mx <= activeEnv.width + 180; mx += 180) {
          const peakOffset = Math.sin(mx * 0.0038) * 95 + Math.cos(mx * 0.009) * 42;
          ctx.lineTo(mx, activeEnv.height * 0.56 - peakOffset);
        }
        ctx.lineTo(activeEnv.width, activeEnv.height);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(24, 41, 66, 0.55)';
        ctx.beginPath();
        ctx.moveTo(0, activeEnv.height);
        for (let hx = 0; hx <= activeEnv.width + 140; hx += 140) {
          const hillOffset = Math.cos(hx * 0.0045 + 1.2) * 58;
          ctx.lineTo(hx, activeEnv.height * 0.7 - hillOffset);
        }
        ctx.lineTo(activeEnv.width, activeEnv.height);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = '#1c1822';
        ctx.fillRect(0, 0, activeEnv.width, activeEnv.height);
      }

      // Distant horizontal drooping wires (+ festive colored bulbs in New Year Arena)
      ctx.strokeStyle = newYearModeRef.current !== 'none' ? '#334155' : (isSnowVisualEnv ? '#263449' : '#2b2434');
      ctx.lineWidth = 1.0;
      const bulbColors = ['#ef4444', '#22c55e', '#fbbf24', '#38bdf8', '#ec4899'];
      for (let yLevel = 60; yLevel < activeEnv.height - 120; yLevel += 90) {
        if (yLevel + 55 < viewMinY || yLevel - 25 > viewMaxY) continue;
        ctx.beginPath();
        ctx.moveTo(0, yLevel);
        ctx.quadraticCurveTo(activeEnv.width / 2, yLevel + 45, activeEnv.width, yLevel - 15);
        ctx.stroke();

        if (newYearModeRef.current !== 'none') {
          for (let bx = 90; bx < activeEnv.width - 90; bx += 110) {
            if (bx < viewMinX || bx > viewMaxX) continue;
            const u = bx / activeEnv.width;
            const by = (1 - u) * (1 - u) * yLevel + 2 * (1 - u) * u * (yLevel + 45) + u * u * (yLevel - 15);
            const cIdx = (Math.floor(bx / 110) + Math.floor(yLevel / 90)) % bulbColors.length;
            const pulse = 0.65 + 0.35 * Math.sin(t * 2.5 + bx * 0.03 + yLevel);
            ctx.fillStyle = bulbColors[cIdx];
            ctx.globalAlpha = pulse;
            ctx.beginPath();
            ctx.arc(bx, by + 3, 2.8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      }

      // Distant industrial girders silhouetted across full room span
      ctx.fillStyle = newYearModeRef.current !== 'none' ? '#13233f' : (isSnowVisualEnv ? '#142136' : '#221d2a');
      for (let gx = 100; gx < activeEnv.width - 90; gx += 540) {
        const gw = (Math.floor(gx / 540) % 2 === 0) ? 50 : 62;
        if (gx + gw < viewMinX || gx > viewMaxX) continue;
        const topY = (Math.floor(gx / 540) % 2 === 0) ? 70 : 35;
        ctx.fillRect(gx, topY, gw, activeEnv.height - topY);
      }

      // Faint background masonry block silhouettes
      for (let bx = 340; bx < activeEnv.width - 260; bx += 680) {
        if (bx + 280 < viewMinX || bx > viewMaxX) continue;
        const startY = activeEnv.height > 900 ? 220 : 180;
        for (let by = startY; by < activeEnv.height - 260; by += 440) {
          if (by + 100 < viewMinY || by > viewMaxY) continue;
          ctx.fillStyle = newYearModeRef.current !== 'none' ? '#162947' : (isSnowVisualEnv ? '#192942' : '#262030');
          ctx.fillRect(bx, by, 280, 100);
          ctx.strokeStyle = newYearModeRef.current !== 'none' ? '#243e63' : (isSnowVisualEnv ? '#294061' : '#32293e');
          ctx.lineWidth = 4;
          ctx.strokeRect(bx, by, 280, 100);
        }
      }

      // Central Decorated New Year Pine Tree on Arena Plaza (x = 1200, base y = 760)
      if (newYearModeRef.current !== 'none') {
        ctx.save();
        const tx = 1200;
        const ty = 760;
        // Trunk
        ctx.fillStyle = '#451a03';
        ctx.fillRect(tx - 10, ty - 28, 20, 28);
        // Pine tiers
        const tiers = [
          { w: 72, top: ty - 86, bot: ty - 24, col: '#065f46' },
          { w: 56, top: ty - 126, bot: ty - 68, col: '#047857' },
          { w: 40, top: ty - 160, bot: ty - 108, col: '#059669' },
        ];
        tiers.forEach((tr) => {
          ctx.fillStyle = tr.col;
          ctx.beginPath();
          ctx.moveTo(tx, tr.top);
          ctx.lineTo(tx - tr.w, tr.bot);
          ctx.lineTo(tx + tr.w, tr.bot);
          ctx.closePath();
          ctx.fill();
          // Snow edge
          ctx.strokeStyle = 'rgba(224, 242, 254, 0.72)';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        });
        // Glowing star on top
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(tx, ty - 165, 7 + Math.sin(t * 3.5) * 1.2, 0, Math.PI * 2);
        ctx.fill();
        // Tree baubles
        const ornaments = [
          { x: tx - 26, y: ty - 42, c: '#ef4444' },
          { x: tx + 24, y: ty - 45, c: '#38bdf8' },
          { x: tx - 14, y: ty - 82, c: '#fbbf24' },
          { x: tx + 18, y: ty - 88, c: '#ec4899' },
          { x: tx, y: ty - 122, c: '#f87171' },
        ];
        ornaments.forEach((o, oi) => {
          ctx.fillStyle = o.c;
          ctx.globalAlpha = 0.78 + 0.22 * Math.sin(t * 3 + oi);
          ctx.beginPath();
          ctx.arc(o.x, o.y, 4.2, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.globalAlpha = 1;
        // Gift boxes under the tree
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(tx - 44, ty - 18, 22, 18);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(tx - 35, ty - 18, 4, 18);
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(tx + 22, ty - 16, 20, 16);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(tx + 30, ty - 16, 4, 16);
        ctx.restore();
      }

      // 2. Render Climbing Poles (viewport culled)
      for (let pi = 0; pi < activeEnv.poles.length; pi++) {
        const pole = activeEnv.poles[pi];
        if (pole.x < viewMinX || pole.x > viewMaxX || pole.yMax < viewMinY || pole.yMin > viewMaxY) continue;
        ctx.strokeStyle = '#0e0b12';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(pole.x, pole.yMin);
        ctx.lineTo(pole.x, pole.yMax);
        ctx.stroke();

        ctx.strokeStyle = '#4e3a30';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pole.x, pole.yMin);
        ctx.lineTo(pole.x, pole.yMax);
        ctx.stroke();

        ctx.strokeStyle = '#1a141b';
        ctx.lineWidth = 3;
        const rungStart = Math.max(pole.yMin + 20, Math.floor((viewMinY - pole.yMin) / 35) * 35 + pole.yMin + 20);
        const rungEnd = Math.min(pole.yMax, viewMaxY);
        ctx.beginPath();
        for (let py = rungStart; py < rungEnd; py += 35) {
          ctx.moveTo(pole.x - 5, py);
          ctx.lineTo(pole.x + 5, py);
        }
        ctx.stroke();
      }

      // 3. Draw Visible Geometric Platforms & Ancient Monoliths (viewport culled)
      for (let pli = 0; pli < activeEnv.platforms.length; pli++) {
        const plat = activeEnv.platforms[pli];
        if (plat.x + plat.w < viewMinX || plat.x > viewMaxX || plat.y + plat.h < viewMinY || plat.y > viewMaxY) {
          continue;
        }
        if (plat.type === 'concrete') {
          ctx.fillStyle = '#14111a';
          ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

          ctx.strokeStyle = '#34292d';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);

          if (plat.label) {
            ctx.fillStyle = 'rgba(245, 245, 255, 0.75)';
            ctx.font = 'bold 36px font-sans';
            ctx.textAlign = 'center';
            ctx.fillText(plat.label, plat.x + plat.w / 2, plat.y + 60);
          }

          ctx.strokeStyle = '#2d2228';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(plat.x, plat.y);
          ctx.quadraticCurveTo(plat.x + plat.w / 2, plat.y + 20, plat.x + plat.w, plat.y);
          ctx.stroke();
        } else if (plat.type === 'metal') {
          ctx.fillStyle = '#22120e';
          ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

          ctx.strokeStyle = '#44251f';
          ctx.lineWidth = 3;
          ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);

          ctx.strokeStyle = '#120704';
          ctx.lineWidth = 1.5;
          for (let step = plat.x + 10; step < plat.x + plat.w; step += 20) {
            ctx.beginPath();
            ctx.moveTo(step, plat.y);
            ctx.lineTo(step + 10, plat.y + plat.h);
            ctx.stroke();
          }
        } else if (plat.type === 'pipe') {
          ctx.fillStyle = '#1c1514';
          ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
          ctx.strokeStyle = '#3a2b29';
          ctx.lineWidth = 2;
          ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);

          ctx.fillStyle = '#2e201e';
          for (let rx = plat.x + 30; rx < plat.x + plat.w; rx += 80) {
            ctx.fillRect(rx, plat.y - 2, 8, plat.h + 4);
          }
        } else if (plat.type === 'wall') {
          ctx.fillStyle = '#17141f';
          ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

          ctx.strokeStyle = '#2e2536';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);

          ctx.fillStyle = '#2d1c17';
          for (let py = plat.y + 12; py < plat.y + plat.h - 10; py += 36) {
            ctx.fillRect(plat.x + 3, py, Math.max(8, plat.w - 6), 18);
          }

          ctx.fillStyle = '#4a2c22';
          for (let ry = plat.y + 8; ry < plat.y + plat.h; ry += 24) {
            ctx.beginPath();
            ctx.arc(plat.x + 5, ry, 2, 0, Math.PI * 2);
            ctx.arc(plat.x + plat.w - 5, ry, 2, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.strokeStyle = '#120d18';
          ctx.lineWidth = 1;
          for (let cy = plat.y + 20; cy < plat.y + plat.h; cy += 45) {
            ctx.beginPath();
            ctx.moveTo(plat.x + 2, cy);
            ctx.lineTo(plat.x + plat.w - 2, cy + 4);
            ctx.stroke();
          }

          if (plat.label) {
            ctx.fillStyle = 'rgba(214, 211, 209, 0.55)';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(plat.label, plat.x + plat.w / 2, plat.y + Math.min(plat.h / 2 + 4, 30));
          }
        } else if (plat.type === 'shelter') {
          ctx.fillStyle = '#14111d';
          ctx.fillRect(plat.x, plat.y, plat.w, plat.h);

          ctx.strokeStyle = '#382a3c';
          ctx.lineWidth = 3;
          ctx.strokeRect(plat.x, plat.y, plat.w, plat.h);

          ctx.fillStyle = '#1d1726';
          ctx.fillRect(plat.x + 6, plat.y + 6, plat.w - 12, plat.h - 12);

          ctx.fillStyle = '#2e1c24';
          ctx.fillRect(plat.x + 8, plat.y + 8, 14, plat.h - 16);
          ctx.fillRect(plat.x + plat.w - 22, plat.y + 8, 14, plat.h - 16);

          ctx.fillStyle = 'rgba(240, 240, 255, 0.75)';
          ctx.font = 'bold 22px monospace';
          ctx.textAlign = 'center';
          ctx.fillText('⛊', plat.x + plat.w / 2, plat.y + plat.h / 2 + 7);

          if (plat.label) {
            ctx.fillStyle = 'rgba(203, 213, 225, 0.6)';
            ctx.font = 'bold 9px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(plat.label, plat.x + plat.w / 2, plat.y + plat.h - 8);
          }
        }
        if ((newYearModeRef.current !== 'none' || isSnowVisualEnv) && (plat.type === 'concrete' || plat.type === 'metal' || plat.type === 'pipe')) {
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(plat.x, plat.y - 3, plat.w, 4);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.fillRect(plat.x + 2, plat.y - 4, Math.max(0, plat.w - 4), 2);
        }
      }

      // 3.1 Draw Transit Shortcut Pipes (Unified clean portals & conduits, viewport culled)
      for (let idx = 0; idx < activeEnv.transitPipes.length; idx++) {
        const pipe = activeEnv.transitPipes[idx];
        const pMinX = Math.min(pipe.startX, pipe.endX) - 60;
        const pMaxX = Math.max(pipe.startX, pipe.endX) + 60;
        const pMinY = Math.min(pipe.startY, pipe.endY) - 60;
        const pMaxY = Math.max(pipe.startY, pipe.endY) + 60;
        if (pMaxX < viewMinX || pMinX > viewMaxX || pMaxY < viewMinY || pMinY > viewMaxY) continue;
        ctx.save();
        const isInterRoom = !!pipe.targetLocationId;
        const isShelter = !!pipe.isShelterPipe;
        const isDen = !!pipe.isDenPipe;

        const drawPipePortal = (x: number, y: number, shelter: boolean, targetX: number, targetY: number, den?: boolean) => {
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.arc(x, y, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = shelter ? '#0284c7' : (den ? '#ec4899' : '#047857');
          ctx.lineWidth = 2.5;
          ctx.stroke();

          ctx.fillStyle = '#030712';
          ctx.beginPath();
          ctx.arc(x, y, 9, 0, Math.PI * 2);
          ctx.fill();

          if (shelter) {
            ctx.fillStyle = '#38bdf8';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('⛊', x, y + 3.5);
          } else if (den) {
            ctx.fillStyle = '#f472b6';
            ctx.font = 'bold 11px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('▼', x, y + 3.5);
          } else {
            const angle = Math.atan2(targetY - y, targetX - x);
            const alpha = 0.5 + Math.sin(t * 5 + idx) * 0.45;
            ctx.fillStyle = `rgba(52, 211, 153, ${alpha})`;
            ctx.beginPath();
            ctx.arc(x + Math.cos(angle) * 3, y + Math.sin(angle) * 3, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        };

        if (!isInterRoom) {
          ctx.strokeStyle = isDen ? '#831843' : '#064e3b';
          ctx.lineWidth = 14;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pipe.startX, pipe.startY);
          ctx.lineTo(pipe.endX, pipe.endY);
          ctx.stroke();

          ctx.strokeStyle = isDen ? '#500724' : '#022c22';
          ctx.lineWidth = 8;
          ctx.stroke();

          const pulseRatio = (t * 1.5 + idx * 0.4) % 1;
          const pulseX = pipe.startX + (pipe.endX - pipe.startX) * pulseRatio;
          const pulseY = pipe.startY + (pipe.endY - pipe.startY) * pulseRatio;
          ctx.fillStyle = isDen ? '#f472b6' : '#34d399';
          ctx.beginPath();
          ctx.arc(pulseX, pulseY, 2.5, 0, Math.PI * 2);
          ctx.fill();

          drawPipePortal(pipe.startX, pipe.startY, false, pipe.endX, pipe.endY, isDen);
          drawPipePortal(pipe.endX, pipe.endY, false, pipe.startX, pipe.startY, isDen);
        } else {
          ctx.strokeStyle = isShelter ? '#0c4a6e' : (isDen ? '#831843' : '#064e3b');
          ctx.lineWidth = 16;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pipe.startX, pipe.startY);
          ctx.lineTo(pipe.endX, pipe.endY);
          ctx.stroke();

          ctx.strokeStyle = isShelter ? '#0284c7' : (isDen ? '#ec4899' : '#047857');
          ctx.lineWidth = 8;
          ctx.stroke();

          drawPipePortal(pipe.startX, pipe.startY, isShelter, pipe.endX, pipe.endY, isDen);

          const px = player.x + player.width / 2;
          const py = player.y + player.height / 2;
          const dist = Math.hypot(px - pipe.startX, py - pipe.startY);
          const isNearby = dist < 85;

          const signText = pipe.label || (isShelter ? '⛊ УКРИТТЯ' : (isDen ? '▼ ЛІГВО ЯЩЕРА' : '➔ ПЕРЕХІД'));
          ctx.font = 'bold 9px monospace';
          const metrics = ctx.measureText(signText);
          const padX = 7;
          const signW = metrics.width + padX * 2;
          const signH = 15;
          const signX = Math.max(10, Math.min(activeEnv.width - signW - 10, pipe.startX - signW / 2));
          const signY = Math.max(12, pipe.startY - 26);

          ctx.fillStyle = isNearby
            ? (isShelter ? 'rgba(8, 47, 73, 0.95)' : (isDen ? 'rgba(80, 7, 36, 0.95)' : 'rgba(6, 78, 59, 0.95)'))
            : 'rgba(3, 7, 18, 0.85)';
          ctx.strokeStyle = isNearby
            ? (isShelter ? '#38bdf8' : (isDen ? '#f472b6' : '#34d399'))
            : (isShelter ? '#0284c7' : (isDen ? '#ec4899' : '#059669'));
          ctx.lineWidth = isNearby ? 1.6 : 1.0;
          ctx.beginPath();
          ctx.roundRect(signX, signY, signW, signH, 3);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = isNearby
            ? '#ffffff'
            : (isShelter ? '#7dd3fc' : (isDen ? '#fbcfe8' : '#a7f3d0'));
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(signText, signX + signW / 2, signY + signH / 2);
        }

        ctx.restore();
      }

      // 3.2 Draw Rain World-style Iron-Caged Lanterns (Warmth Sources, viewport culled)
      if (activeEnv.heatSources.length > 0) {
        const lateCycleChillDim =
          activeRegionRef.current === 'SD'
            ? (localStormSeconds > 0 ? 0.55 : Math.max(0.7, 1 - Math.max(0, 1 - cycleSecondsLeftRef.current / Math.max(1, cycleTotalDurationRef.current)) * 0.25))
            : 1;
        for (const hs of activeEnv.heatSources) {
          if (hs.x + hs.radius < viewMinX || hs.x - hs.radius > viewMaxX || hs.y + hs.radius < viewMinY || hs.y - hs.radius > viewMaxY) {
            continue;
          }
          ctx.save();
          const pulse = Math.sin(t * 5.2 + hs.x * 0.05) * 3.5;

          // Warm orange radial light halo
          if (gfx.glowEffects) {
            const haloR = hs.radius * 0.72 * lateCycleChillDim + pulse;
            const haloGrad = ctx.createRadialGradient(hs.x, hs.y, 4, hs.x, hs.y, Math.max(24, haloR));
            haloGrad.addColorStop(0, `rgba(251, 146, 60, ${0.42 * lateCycleChillDim})`);
            haloGrad.addColorStop(0.42, `rgba(249, 115, 22, ${0.18 * lateCycleChillDim})`);
            haloGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
            ctx.fillStyle = haloGrad;
            ctx.beginPath();
            ctx.arc(hs.x, hs.y, Math.max(24, haloR), 0, Math.PI * 2);
            ctx.fill();
          }

          if (hs.mount === 'hanging') {
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(hs.x, hs.y - 82);
            ctx.lineTo(hs.x, hs.y - 16);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            // Iron lamp post standing in snow
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.moveTo(hs.x, hs.y + 49);
            ctx.lineTo(hs.x, hs.y - 20);
            ctx.stroke();

            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(hs.x - 8, hs.y + 49);
            ctx.lineTo(hs.x + 8, hs.y + 49);
            ctx.stroke();
          }

          // Top suspension ring
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hs.x, hs.y - 15, 3.2, 0, Math.PI * 2);
          ctx.stroke();

          // Glowing amber Rain World flame core
          const coreGrad = ctx.createRadialGradient(hs.x, hs.y, 1, hs.x, hs.y, 11);
          coreGrad.addColorStop(0, '#fffbeb');
          coreGrad.addColorStop(0.45, '#fde047');
          coreGrad.addColorStop(0.85, '#f97316');
          coreGrad.addColorStop(1, 'rgba(234, 88, 12, 0)');
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.arc(hs.x, hs.y, 11 + pulse * 0.25, 0, Math.PI * 2);
          ctx.fill();

          // Octagonal iron cage housing & vertical ribs
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(hs.x - 7, hs.y - 11);
          ctx.lineTo(hs.x + 7, hs.y - 11);
          ctx.lineTo(hs.x + 11, hs.y - 3);
          ctx.lineTo(hs.x + 9, hs.y + 9);
          ctx.lineTo(hs.x, hs.y + 15);
          ctx.lineTo(hs.x - 9, hs.y + 9);
          ctx.lineTo(hs.x - 11, hs.y - 3);
          ctx.closePath();
          ctx.stroke();

          // Inner cage ribs & cap
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(hs.x - 4, hs.y - 11);
          ctx.lineTo(hs.x - 3, hs.y + 11);
          ctx.moveTo(hs.x + 4, hs.y - 11);
          ctx.lineTo(hs.x + 3, hs.y + 11);
          ctx.moveTo(hs.x - 10, hs.y + 1);
          ctx.lineTo(hs.x + 10, hs.y + 1);
          ctx.stroke();

          ctx.fillStyle = '#0f172a';
          ctx.fillRect(hs.x - 8, hs.y - 13, 16, 4);

          // Rising heat shimmer sparks
          if (gfx.particles) {
            ctx.fillStyle = 'rgba(253, 186, 116, 0.75)';
            for (let m = 0; m < 3; m++) {
              const mp = ((t * 0.8 + m * 0.33 + hs.x * 0.01) % 1);
              const mx = hs.x + Math.sin(t * 4 + m * 2.1) * 5;
              const my = hs.y - 14 - mp * 18;
              ctx.globalAlpha = 1 - mp;
              ctx.beginPath();
              ctx.arc(mx, my, 1.3, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }
      }

      // 3.3 Draw Karma-5 Region Gate Blast Door & Karma V Indicator
      if (activeEnv.isGateRoom && activeEnv.gateConfig) {
        const gc = activeEnv.gateConfig;
        const gateW = gc.gateWidth ?? 34;
        const dLeft = gc.gateX - gateW / 2;
        const doorBottom = 480 - gateOpenProgress * 287;
        const doorH = Math.max(10, doorBottom - 193);
        const karmaUnlocked = safariModeRef.current || playerSaveRef.current.karma >= gc.requiredKarmaEast;

        ctx.save();
        // Vertical frame rails
        ctx.fillStyle = '#090d16';
        ctx.fillRect(dLeft - 6, 193, 6, 287);
        ctx.fillRect(dLeft + gateW, 193, 6, 287);

        // Moving steel blast gate leaf
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(dLeft, 193, gateW, doorH);
        ctx.strokeStyle = karmaUnlocked ? '#38bdf8' : '#475569';
        ctx.lineWidth = 2;
        ctx.strokeRect(dLeft, 193, gateW, doorH);

        // Heavy segmented hydraulic bars on blast door
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        for (let sy = 215; sy < doorBottom - 10; sy += 28) {
          ctx.beginPath();
          ctx.moveTo(dLeft + 2, sy);
          ctx.lineTo(dLeft + gateW - 2, sy);
          ctx.stroke();
        }

        // Glow line along bottom seal
        ctx.fillStyle = gateOpenProgress > 0.72 ? '#34d399' : (karmaUnlocked ? '#38bdf8' : '#ef4444');
        ctx.fillRect(dLeft + 2, doorBottom - 4, gateW - 4, 4);

        // Karma V Medallion mounted on gate header
        const emblemY = 148;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = karmaUnlocked ? '#38bdf8' : '#f87171';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(gc.gateX, emblemY, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = karmaUnlocked ? '#e0f2fe' : '#fca5a5';
        ctx.font = 'bold 18px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('V', gc.gateX, emblemY + 1);
        ctx.restore();
      }

      // 4. Glow Grass (Worm Grass, viewport culled)
      if (gfx.particles && activeEnv.wormGrasses.length > 0) {
        const groundFloorY = activeEnv.floorY;
        if (groundFloorY >= viewMinY - 40 && groundFloorY - 40 <= viewMaxY) {
          ctx.strokeStyle = '#12411e';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          for (let i = 0; i < activeEnv.wormGrasses.length; i++) {
            const grass = activeEnv.wormGrasses[i];
            if (grass.x < viewMinX || grass.x > viewMaxX) continue;
            const sway = Math.sin(t * grass.swaySpeed + grass.phase) * 6;
            ctx.moveTo(grass.x, groundFloorY);
            ctx.quadraticCurveTo(
              grass.x + sway * 0.4,
              groundFloorY - grass.height * 0.5,
              grass.x + sway,
              groundFloorY - grass.height
            );
          }
          ctx.stroke();

          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          for (let i = 0; i < activeEnv.wormGrasses.length; i++) {
            const grass = activeEnv.wormGrasses[i];
            if (grass.x < viewMinX || grass.x > viewMaxX) continue;
            const sway = Math.sin(t * grass.swaySpeed + grass.phase) * 6;
            ctx.moveTo(grass.x + sway + 2.5, groundFloorY - grass.height);
            ctx.arc(grass.x + sway, groundFloorY - grass.height, 2.5, 0, Math.PI * 2);
          }
          ctx.fill();
        }
      }

      // 5. Draw World Items (Spears, Stones, Berries) with Frustum / Viewport Culling
      const cullMinX = camera.x - 40;
      const cullMaxX = camera.x + viewW + 40;
      const cullMinY = camera.y - 40;
      const cullMaxY = camera.y + viewH + 40;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.isHeld || item.stuckTarget) continue;
        if (item.x < cullMinX || item.x > cullMaxX || item.y < cullMinY || item.y > cullMaxY) {
          continue;
        }
        drawWorldItem(ctx, item);
      }

      // 6. Draw Visible Lizard Den and Pink Lizard
      if (activeEnv.denData && !activeLoc.isShelterRoom) {
        const dData = activeEnv.denData;
        ctx.save();
        ctx.fillStyle = '#0f0514';
        ctx.beginPath();
        ctx.roundRect(dData.x, dData.y, dData.w, dData.h, 14);
        ctx.fill();

        ctx.fillStyle = '#2d0a35';
        for (let i = 0; i < 5; i++) {
          const toothX = dData.x + 8 + i * (dData.w / 5);
          ctx.beginPath();
          ctx.moveTo(toothX - 6, dData.y);
          ctx.lineTo(toothX, dData.y + 16);
          ctx.lineTo(toothX + 6, dData.y);
          ctx.closePath();
          ctx.fill();
        }

        ctx.strokeStyle = '#ec4899';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        if (gfx.glowEffects) {
          const glowRad = 22 + Math.sin(t * 3) * 5;
          const glowGrad = ctx.createRadialGradient(
            dData.x + dData.w / 2, dData.y + dData.h / 2, 4,
            dData.x + dData.w / 2, dData.y + dData.h / 2, glowRad
          );
          glowGrad.addColorStop(0, 'rgba(236, 72, 153, 0.45)');
          glowGrad.addColorStop(1, 'rgba(236, 72, 153, 0)');
          ctx.fillStyle = glowGrad;
          ctx.beginPath();
          ctx.arc(dData.x + dData.w / 2, dData.y + dData.h / 2, glowRad, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.font = 'bold 8px monospace';
        ctx.fillStyle = '#f472b6';
        ctx.textAlign = 'center';
        ctx.fillText('⛊ ЛІГВО ЯЩЕРА', dData.x + dData.w / 2, dData.y - 6);
        ctx.restore();
      }

      for (const entry of activeRoomLizards) {
        entry.lizard.render(ctx, t);
      }

      // 7. Draw Player (skipped cleanly in Safari Mode)
      if (!safariModeRef.current) {
        const anchorBody = frozenBodyRef.current;
        if (anchorBody) {
          if (anchorBody.roomId === activeLoc.id) {
            renderSlugcatCharacter(ctx, anchorBody, t, true, webRTCManager.localPlayerName);
          }
        } else if (pipeTransit) {
          const p = Math.min(1, pipeTransit.progress);
          const curX = pipeTransit.startX + (pipeTransit.endX - pipeTransit.startX) * p;
          const curY = pipeTransit.startY + (pipeTransit.endY - pipeTransit.startY) * p;
          const transitAngle = Math.atan2(pipeTransit.endY - pipeTransit.startY, pipeTransit.endX - pipeTransit.startX);

          ctx.save();
          if (gfx.glowEffects) {
            ctx.globalAlpha = 0.28;
            ctx.fillStyle = pipeTransit.isShelter ? '#38bdf8' : '#34d399';
            ctx.beginPath();
            ctx.ellipse(curX, curY, 15, 11, transitAngle, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          ctx.fillStyle = charConfigRef.current.bodyColorTop;
          ctx.beginPath();
          ctx.ellipse(curX, curY, 11, 7, transitAngle, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          renderSlugcatCharacter(ctx, player, t, true, webRTCManager.localPlayerName);
        }

        // 7.05 Draw Shelter Hibernation Sleep Meter and In-World Prompts
        if ((activeLoc.isShelterRoom || inShelterChamberRef.current) && !pipeTransit && !isHibernatingRef.current && !isSpectatingRef.current && player.state === 'normal') {
          ctx.save();
          const px = player.x + player.width / 2;
          const py = player.y - 18;

          if (shelterSleepTimer > 0) {
            const sleepP = Math.min(1, shelterSleepTimer / 1.5);
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(px, py - 4, 11, -Math.PI / 2, -Math.PI / 2 + sleepP * Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = '#38bdf8';
            ctx.font = 'bold 9px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`СНУ: ${Math.round(sleepP * 100)}%`, px, py - 18);
          } else {
            const pulseAlpha = 0.5 + Math.sin(t * 3.5) * 0.35;
            ctx.fillStyle = `rgba(56, 189, 248, ${pulseAlpha})`;
            ctx.font = 'bold 8px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('⛊ ЗАТИСНІТЬ [ПРИЖОК] АБО [ВНИЗ] ДЛЯ СНУ', px, py - 8);
          }
          ctx.restore();
        }
      }

      // 7.08 Draw AI-Controlled Slugcats & Safari Selection/Possession Reticle
      if (safariModeRef.current || newYearModeRef.current === 'bots') {
        for (const ai of aiSlugcatsRef.current.values()) {
          if (ai.roomId !== activeLoc.id) continue;
          if (ai.pipeTransit) {
            const p = Math.min(1, ai.pipeTransit.progress);
            const curX = ai.pipeTransit.fromX + (ai.pipeTransit.toX - ai.pipeTransit.fromX) * p;
            const curY = ai.pipeTransit.fromY + (ai.pipeTransit.toY - ai.pipeTransit.fromY) * p;
            const cfg = SLUGCAT_CHARACTERS[ai.characterId];
            ctx.save();
            ctx.fillStyle = cfg.bodyColorTop;
            ctx.beginPath();
            ctx.ellipse(curX, curY, 10, 6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          } else {
            renderSlugcatCharacter(ctx, ai, t, false, ai.name);
          }
        }

        const sel = safariModeRef.current ? safariSelectedRef.current : null;
        if (sel) {
          let rx = 0;
          let ry = 0;
          let rr = 26;
          let foundSel = false;
          if (sel.type === 'lizard') {
            const le = cycleLizardsRef.current.get(sel.id);
            if (le && le.roomId === activeLoc.id && !le.lizard.pipeTransit) {
              rx = le.lizard.x + le.lizard.width / 2;
              ry = le.lizard.y + le.lizard.height / 2;
              rr = 34;
              foundSel = true;
            }
          } else {
            const ai = aiSlugcatsRef.current.get(sel.id);
            if (ai && ai.roomId === activeLoc.id && !ai.pipeTransit) {
              rx = ai.x + ai.width / 2;
              ry = ai.y + ai.height / 2;
              rr = 26;
              foundSel = true;
            }
          }
          if (foundSel) {
            const isPoss = safariPossessingRef.current;
            ctx.save();
            ctx.strokeStyle = isPoss ? '#10b981' : '#f59e0b';
            ctx.lineWidth = isPoss ? 2.4 : 1.6;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.arc(rx, ry, rr + Math.sin(t * 4) * 2.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = isPoss ? '#34d399' : '#fbbf24';
            ctx.font = 'bold 9px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(isPoss ? '▼ ПІД КОНТРОЛЕМ' : '▼ ОБРАНО', rx, ry - rr - 6);
            ctx.restore();
          }
        }
      }

      // 7.1 Draw Remote P2P Players & Offline/Disconnected Slugcat Bodies strictly in current location room
      for (const rp of webRTCManager.remotePlayers.values()) {
        if (rp.room === activeLoc.id) {
          renderSlugcatCharacter(ctx, rp, t, false, rp.name);
        }
      }
      for (const ob of offlineBodiesRef.current.values()) {
        if (ob.room === activeLoc.id && !webRTCManager.remotePlayers.has(ob.id)) {
          renderSlugcatCharacter(ctx, ob, t, false, ob.name);
        }
      }

      // 8. Draw spears stuck directly through creatures
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.isStuck && item.stuckTarget) {
          if (item.x >= cullMinX && item.x <= cullMaxX && item.y >= cullMinY && item.y <= cullMaxY) {
            drawWorldItem(ctx, item);
          }
        }
      }

      // 8.1 Draw explosion shockwaves and metallic ricochet/explosion sparks
      if (shockwaves.length > 0 || sparks.length > 0) {
        ctx.save();
        for (const sw of shockwaves) {
          const alpha = Math.max(0, sw.life / sw.maxLife);
          ctx.strokeStyle = sw.color;
          ctx.globalAlpha = alpha * 0.85;
          ctx.lineWidth = 3.5 * alpha + 1;
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = sw.color;
          ctx.globalAlpha = alpha * 0.18;
          ctx.beginPath();
          ctx.arc(sw.x, sw.y, sw.radius * 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
        for (const sp of sparks) {
          const alpha = Math.max(0, sp.life / sp.maxLife);
          ctx.globalAlpha = alpha;
          ctx.fillStyle = sp.color;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Festive Snowfall in New Year Arena (batched for smooth 60 FPS on mobile)
      if (newYearModeRef.current !== 'none' && gfx.particles) {
        const flakeCount = isCompactViewport ? 38 : 68;
        ctx.fillStyle = 'rgba(186, 230, 253, 0.78)';
        ctx.beginPath();
        for (let s = 0; s < flakeCount; s += 3) {
          const drift = Math.sin(t * 0.9 + s * 1.3) * 14;
          const fx = camera.x + ((s * 67 + t * (12 + (s % 4) * 4) + drift + viewW * 4) % viewW);
          const fy = camera.y + ((s * 43 + t * (26 + (s % 5) * 6)) % viewH);
          const sz = 2.6 + (s % 3) * 1.2;
          ctx.rect(fx - sz * 0.5, fy - sz * 0.5, sz, sz);
        }
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        for (let s = 0; s < flakeCount; s++) {
          if (s % 3 === 0) continue;
          const drift = Math.sin(t * 0.9 + s * 1.3) * 14;
          const fx = camera.x + ((s * 67 + t * (12 + (s % 4) * 4) + drift + viewW * 4) % viewW);
          const fy = camera.y + ((s * 43 + t * (26 + (s % 5) * 6)) % viewH);
          const sz = 2.6 + (s % 3) * 1.2;
          ctx.rect(fx - sz * 0.5, fy - sz * 0.5, sz, sz);
        }
        ctx.fill();
      }

      // Continuous Snowfall & Late-Cycle Blizzard Overtime in Snow Valley (and Gate Room)
      if (newYearModeRef.current === 'none' && (activeEnv.region === 'SD' || activeEnv.isGateRoom)) {
        const cycleProg = Math.max(0, Math.min(1, 1 - cycleSecondsLeftRef.current / Math.max(1, cycleTotalDurationRef.current)));
        const blizzardOvertime = activeRegionRef.current === 'SD' && localStormSeconds > 0
          ? Math.min(1, 0.45 + localStormSeconds / 22)
          : 0;

        ctx.save();
        // Cold sky mist thickening as cycle deepens or blizzard hits
        const chillFogAlpha = blizzardOvertime > 0
          ? 0.24 + blizzardOvertime * 0.48
          : 0.04 + cycleProg * 0.14;
        ctx.fillStyle = blizzardOvertime > 0
          ? `rgba(12, 24, 46, ${chillFogAlpha})`
          : `rgba(186, 230, 253, ${chillFogAlpha * 0.45})`;
        ctx.fillRect(camera.x - 20, camera.y - 20, viewW + 40, viewH + 40);

        if (gfx.particles) {
          const baseFlakes = activeEnv.isGateRoom ? 32 : 52;
          const rawTotalFlakes = Math.floor(baseFlakes + cycleProg * 48 + blizzardOvertime * 105);
          const totalFlakes = isCompactViewport ? Math.ceil(rawTotalFlakes * 0.55) : rawTotalFlakes;
          const windX = 22 + cycleProg * 42 + blizzardOvertime * 140;
          const fallY = 34 + cycleProg * 28 + blizzardOvertime * 68;

          ctx.fillStyle = 'rgba(186, 230, 253, 0.8)';
          ctx.beginPath();
          for (let s = 0; s < totalFlakes; s += 4) {
            const sway = Math.sin(t * 1.4 + s * 1.1) * 10;
            const fx = camera.x + ((s * 61 + viewW * 8 - t * (windX + (s % 5) * 9) + sway) % (viewW + 40)) - 20;
            const fy = camera.y + ((s * 37 + t * (fallY + (s % 4) * 8)) % (viewH + 20)) - 10;
            const sz = 2.4 + (s % 3) * 1.2;
            ctx.rect(fx - sz * 0.5, fy - sz * 0.5, sz, sz);
          }
          ctx.fill();

          ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.beginPath();
          for (let s = 0; s < totalFlakes; s++) {
            if (s % 4 === 0) continue;
            const sway = Math.sin(t * 1.4 + s * 1.1) * 10;
            const fx = camera.x + ((s * 61 + viewW * 8 - t * (windX + (s % 5) * 9) + sway) % (viewW + 40)) - 20;
            const fy = camera.y + ((s * 37 + t * (fallY + (s % 4) * 8)) % (viewH + 20)) - 10;
            const sz = 2.4 + (s % 3) * 1.2;
            ctx.rect(fx - sz * 0.5, fy - sz * 0.5, sz, sz);
          }
          ctx.fill();

          if (blizzardOvertime > 0.15) {
            ctx.strokeStyle = `rgba(224, 242, 254, ${0.14 + blizzardOvertime * 0.34})`;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            const rawGustCount = Math.floor(32 + blizzardOvertime * 68);
            const gustCount = isCompactViewport ? Math.ceil(rawGustCount * 0.55) : rawGustCount;
            for (let g = 0; g < gustCount; g++) {
              const gx = camera.x + ((g * 83 + viewW * 12 - t * 340) % (viewW + 120)) - 60;
              const gy = camera.y + ((g * 53 + t * 95) % viewH);
              ctx.moveTo(gx, gy);
              ctx.lineTo(gx - 28 - blizzardOvertime * 24, gy + 12);
            }
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Lethal Downpour storm visual rendering on canvas (Outskirts SU only)
      if (localStormSeconds > 0 && newYearModeRef.current === 'none' && activeRegionRef.current !== 'SD') {
        const intensity = Math.min(1.0, localStormSeconds / 25.0);
        ctx.save();
        ctx.fillStyle = `rgba(3, 7, 18, ${Math.min(0.82, 0.15 + intensity * 0.67)})`;
        ctx.fillRect(camera.x - 20, camera.y - 20, viewW + 40, viewH + 40);

        if (gfx.rainEffects) {
          const streakCount = Math.floor(40 + intensity * 240);
          ctx.strokeStyle = `rgba(186, 230, 253, ${0.25 + intensity * 0.6})`;
          ctx.lineWidth = 1.2 + intensity * 1.5;
          ctx.beginPath();
          const speed = 26 + intensity * 35;
          const slant = 10 + intensity * 12;
          for (let s = 0; s < streakCount; s++) {
            const rx = camera.x + ((s * 41 + t * speed * 22) % (viewW + 100)) - 50;
            const ry = camera.y + ((s * 23 + t * speed * 38) % viewH);
            const len = 18 + intensity * 35;
            ctx.moveTo(rx, ry);
            ctx.lineTo(rx - slant, ry + len);
          }
          ctx.stroke();

          if (gfx.particles) {
            ctx.fillStyle = `rgba(224, 242, 254, ${0.15 + intensity * 0.45})`;
            for (let s = 0; s < 30; s++) {
              const sx = camera.x + ((s * 47 + t * 45) % viewW);
              const sy = activeEnv.floorY + 2 + Math.sin(t * 8 + s) * 6;
              ctx.beginPath();
              ctx.arc(sx, sy, 1.2 + (s % 3) * 0.6, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        if (localStormSeconds >= 60.0 && (activeLoc.isShelterRoom || inShelterChamberRef.current)) {
          const floodFrac = Math.min(1, (localStormSeconds - 60.0) / 18.0);
          const waterH = Math.max(24, floodFrac * viewH * 0.72);
          const waterTop = camera.y + viewH - waterH;
          ctx.fillStyle = `rgba(14, 116, 144, ${(0.28 + floodFrac * 0.34).toFixed(3)})`;
          ctx.fillRect(camera.x - 20, waterTop, viewW + 40, waterH + 20);
          ctx.fillStyle = 'rgba(125, 211, 252, 0.45)';
          ctx.fillRect(camera.x - 20, waterTop, viewW + 40, 2);
        }
        ctx.restore();
      }

      // Restore camera zoom & position
      ctx.restore();

      // Screen-space icy frost vignette when Slugcat is freezing in Snow Valley
      if (!safariModeRef.current && activeRegionRef.current === 'SD' && newYearModeRef.current === 'none' && player.warmth < 58) {
        const frostStrength = Math.min(1, (58 - player.warmth) / 58);
        const frostGrad = ctx.createRadialGradient(
          CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2, Math.min(CANVAS_WIDTH, CANVAS_HEIGHT) * 0.25,
          CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2, Math.max(CANVAS_WIDTH, CANVAS_HEIGHT) * 0.7
        );
        frostGrad.addColorStop(0, 'rgba(186, 230, 253, 0)');
        frostGrad.addColorStop(1, `rgba(125, 211, 252, ${(frostStrength * 0.45).toFixed(3)})`);
        ctx.fillStyle = frostGrad;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      }

      // Full screen-space flash overlay for lightning storm
      if (isFlashingRef.current && gfx.rainEffects) {
        ctx.fillStyle = 'rgba(235, 240, 255, 0.45)';
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      }

    };

    animId = requestAnimationFrame(tick);

    return () => {
      syncRoomItemsCache();
      cancelAnimationFrame(animId);
      resetControlsActionRef.current = null;
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('blur', resetAllControls);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (cycleEndResetTimerRef.current !== null) {
        window.clearTimeout(cycleEndResetTimerRef.current);
        cycleEndResetTimerRef.current = null;
      }
      unregisterPeerList();
      unregisterStatus();
      unregisterHit();
      unregisterPackets();
      clearInterval(cycleInterval);
    };
  }, []);

  // Procedural Skeleton updater for both Player and NPC
  // Procedural Skeleton updater for both Player, NPC, and Remote Peers
  function updateSkeleton(entity: any, t: number, delta: number) {
    if (!entity) return;
    const width = Number.isFinite(entity.width) ? entity.width : 24;
    const height = Number.isFinite(entity.height) ? entity.height : 38;
    const ex = Number.isFinite(entity.x) ? entity.x : 200;
    const ey = Number.isFinite(entity.y) ? entity.y : 450;
    const evx = Number.isFinite(entity.vx) ? entity.vx : 0;
    const evy = Number.isFinite(entity.vy) ? entity.vy : 0;

    if (!entity.head || !Number.isFinite(entity.head.x) || !Number.isFinite(entity.head.y)) {
      entity.head = { x: ex + width / 2, y: ey + 6 };
    }
    if (!entity.chest || !Number.isFinite(entity.chest.x) || !Number.isFinite(entity.chest.y)) {
      entity.chest = { x: entity.head.x, y: entity.head.y + 12 };
    }
    if (!entity.hips || !Number.isFinite(entity.hips.x) || !Number.isFinite(entity.hips.y)) {
      entity.hips = { x: entity.chest.x, y: entity.chest.y + 14 };
    }
    if (!Array.isArray(entity.tail) || entity.tail.length === 0) {
      entity.tail = Array.from({ length: 9 }, (_, i) => ({ x: entity.hips.x, y: entity.hips.y + i * 5 }));
    } else {
      for (let i = 0; i < entity.tail.length; i++) {
        if (!entity.tail[i] || !Number.isFinite(entity.tail[i].x) || !Number.isFinite(entity.tail[i].y)) {
          entity.tail[i] = { x: entity.hips.x, y: entity.hips.y + i * 5 };
        }
      }
    }

    if (entity.state === 'dead') {
      // Flat limp ragdoll lying horizontally on the floor
      const targetHeadX = ex + (entity.facingRight ? 18 : 6);
      const targetHeadY = ey + 24;
      entity.head.x += (targetHeadX - entity.head.x) * 0.25;
      entity.head.y += (targetHeadY - entity.head.y) * 0.25;

      const targetChestX = ex + 12;
      const targetChestY = ey + 26;
      entity.chest.x += (targetChestX - entity.chest.x) * 0.25;
      entity.chest.y += (targetChestY - entity.chest.y) * 0.25;

      const targetHipsX = ex + (entity.facingRight ? 2 : 22);
      const targetHipsY = ey + 28;
      entity.hips.x += (targetHipsX - entity.hips.x) * 0.25;
      entity.hips.y += (targetHipsY - entity.hips.y) * 0.25;

      entity.ragdollAngle = entity.facingRight ? Math.PI / 2 : -Math.PI / 2;
      entity.earSway = 0.5;

    } else if (entity.state === 'stunned') {
      // Dazed, slumped, wobbling with dizziness
      const dazeWobble = Math.sin(t * 3.5) * 2;
      const targetHeadX = ex + width / 2 + dazeWobble;
      const targetHeadY = ey + 14;
      entity.head.x += (targetHeadX - entity.head.x) * 0.3;
      entity.head.y += (targetHeadY - entity.head.y) * 0.3;

      const targetChestX = ex + width / 2;
      const targetChestY = ey + 22;
      entity.chest.x += (targetChestX - entity.chest.x) * 0.3;
      entity.chest.y += (targetChestY - entity.chest.y) * 0.3;

      const targetHipsX = ex + (entity.facingRight ? 4 : 20);
      const targetHipsY = ey + 28;
      entity.hips.x += (targetHipsX - entity.hips.x) * 0.3;
      entity.hips.y += (targetHipsY - entity.hips.y) * 0.3;

      entity.earSway = Math.sin(t * 2.5) * 4.0;
      entity.ragdollAngle = Math.sin(t * 2.0) * 0.15;

    } else if (entity.state === 'sleeping') {
      // Cozy curled-up sleeping posture on the shelter floor with gentle breathing
      const breath = Math.sin(t * 0.7) * 0.75;
      const dir = entity.facingRight ? 1 : -1;
      const targetHeadX = ex + width / 2 + dir * 3;
      const targetHeadY = ey + 21 + breath;
      entity.head.x += (targetHeadX - entity.head.x) * 0.28;
      entity.head.y += (targetHeadY - entity.head.y) * 0.28;

      const targetChestX = ex + width / 2 - dir * 3;
      const targetChestY = ey + 24 + breath * 0.7;
      entity.chest.x += (targetChestX - entity.chest.x) * 0.28;
      entity.chest.y += (targetChestY - entity.chest.y) * 0.28;

      const targetHipsX = ex + width / 2 - dir * 9;
      const targetHipsY = ey + 27;
      entity.hips.x += (targetHipsX - entity.hips.x) * 0.28;
      entity.hips.y += (targetHipsY - entity.hips.y) * 0.28;

      entity.ragdollAngle = 0;
      entity.earSway = Math.sin(t * 0.7) * 0.8;

    } else {
      // Normal alive and responsive posture
      entity.ragdollAngle = 0;
      const walkWobbleX = entity.isGrounded && Math.abs(evx) > 0.4 ? Math.sin(t * 1.8) * 4.2 : 0;
      const walkWobbleY = entity.isGrounded && Math.abs(evx) > 0.4 ? Math.abs(Math.cos(t * 1.8)) * 2 : 0;

      // Breathing idle bobbing
      const idleBob = Math.sin(t * 1.1) * 1.2;

      const targetHeadX = ex + width / 2 + (evx * 1.5);
      const targetHeadY = ey + 6 + (evy * 0.4) + (entity.crouching ? 8 : 0) + idleBob;

      entity.head.x += (targetHeadX - entity.head.x) * 0.45;
      entity.head.y += (targetHeadY - entity.head.y) * 0.45;
      
      const targetChestX = entity.head.x - (entity.facingRight ? 4 : -4) + walkWobbleX;
      const targetChestY = entity.head.y + 12 + (entity.crouching ? 4 : 0) + walkWobbleY + idleBob * 0.6;
      entity.chest.x += (targetChestX - entity.chest.x) * 0.35;
      entity.chest.y += (targetChestY - entity.chest.y) * 0.35;

      const targetHipsX = entity.chest.x - (entity.facingRight ? 8 : -8) + (entity.isClimbing ? Math.sin(t * 1.5) * 3 : 0);
      const targetHipsY = entity.chest.y + 14 + (entity.crouching ? -2 : 0);
      entity.hips.x += (targetHipsX - entity.hips.x) * 0.3;
      entity.hips.y += (targetHipsY - entity.hips.y) * 0.3;

      entity.earSway = Math.sin(t * 1.5) * 2.5 + (evx * -0.7);
    }

    // Blink animation timer
    entity.blinkTimer = (Number.isFinite(entity.blinkTimer) ? entity.blinkTimer : 0) + delta;
    if (entity.blinkTimer > 3.8) {
      if (entity.blinkTimer > 4.0) {
        entity.blinkTimer = 0;
      }
    }

    // Procedural tail chain physics
    entity.tail[0] = { x: entity.hips.x, y: entity.hips.y };
    for (let i = 1; i < entity.tail.length; i++) {
      const prev = entity.tail[i - 1];
      const curr = entity.tail[i];
      if (!prev || !curr) continue;
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      
      const speedFactor = Math.min(Math.sqrt(evx*evx + evy*evy), 8);
      const segmentLength = entity.state === 'dead' ? 4.5 : (5.0 + (speedFactor * 0.15)); 
      
      if (dist > segmentLength && dist > 0.001) {
        const ratio = segmentLength / dist;
        curr.x = prev.x + dx * ratio;
        curr.y = prev.y + dy * ratio + (entity.state === 'dead' ? 0.6 : 0.4);
      }

      if (entity.state === 'normal' && entity.isGrounded && Math.abs(evx) > 0.4) {
        curr.x += Math.sin(t * 1.2 - i * 0.6) * 0.7 * (i * 0.35);
      }
    }
  }

  // Draw Items (Spears, Explosive Spears, Rocks, Cherrybombs, Pearls, Berries, Batflies)
  function drawWorldItem(ctx: CanvasRenderingContext2D, item: WorldItem) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);

    if (item.type === 'spear' || item.type === 'explosive_spear') {
      const isExplosive = item.type === 'explosive_spear';
      const isWallClimbingRung = item.isStuck && !item.stuckTarget && Math.abs(Math.cos(item.rotation)) > 0.75;

      // Subtle climbable ledge cue for wall-stuck horizontal spears
      if (isWallClimbingRung) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.32)';
        ctx.lineWidth = 7.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-22, 0);
        ctx.lineTo(22, 0);
        ctx.stroke();
      }

      // Shadow
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.moveTo(-22, 2);
      ctx.lineTo(22, 2);
      ctx.stroke();

      // Main metal shaft
      ctx.strokeStyle = isExplosive ? '#475569' : '#64748b';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(22, 0);
      ctx.stroke();

      // Sharp piercing blade tip
      ctx.fillStyle = isExplosive ? '#fca5a5' : '#cbd5e1';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(22, -3.2);
      ctx.lineTo(28, 0);
      ctx.lineTo(22, 3.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Handle wrap
      ctx.strokeStyle = isExplosive ? '#991b1b' : '#b45309';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(5, 0);
      ctx.stroke();

      if (isExplosive) {
        // Red explosive cloth charge tied near spearhead
        ctx.fillStyle = item.explosiveArmed && Math.floor(performance.now() / 60) % 2 === 0 ? '#fef08a' : '#dc2626';
        ctx.strokeStyle = '#7f1d1d';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(10, -4.2, 10, 8.4, 2.5);
        ctx.fill();
        ctx.stroke();

        // Sparking tip glow
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(15, 0, item.explosiveArmed ? 3.2 : 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Tiny metallic glint
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(16, -1, 4, 1.2);
      }

    } else if (item.type === 'rock') {
      // Natural textured rubble stone / pebble
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 7, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-6, -2);
      ctx.lineTo(-4, -6);
      ctx.lineTo(3, -5);
      ctx.lineTo(7, -1);
      ctx.lineTo(6, 4);
      ctx.lineTo(-2, 6);
      ctx.lineTo(-6, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-4, -5);
      ctx.lineTo(2, -4);
      ctx.stroke();

    } else if (item.type === 'cherrybomb') {
      // Rain World Cherrybomb cluster (3 crimson spheres on branching stems)
      const isFlickering = item.explosiveArmed && Math.floor(performance.now() / 55) % 2 === 0;
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(-4, 1);
      ctx.moveTo(0, -8);
      ctx.lineTo(4, 1);
      ctx.moveTo(0, -8);
      ctx.lineTo(0, 4);
      ctx.stroke();

      const pods = [
        { x: -4.2, y: 1.5, r: 4.0 },
        { x: 4.2, y: 1.5, r: 4.0 },
        { x: 0, y: 4.5, r: 4.2 },
      ];
      for (const pod of pods) {
        ctx.fillStyle = isFlickering ? '#fef08a' : '#ef4444';
        ctx.strokeStyle = '#450a0a';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(pod.x, pod.y, pod.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fecaca';
        ctx.beginPath();
        ctx.arc(pod.x - 1.2, pod.y - 1.2, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }

    } else if (item.type === 'pearl') {
      // Iridescent collectible Data Pearl (4 variants)
      const palettes = [
        { hi: '#ffffff', mid: '#f8fafc', rim: '#cbd5e1', glow: 'rgba(248, 250, 252, 0.35)' },
        { hi: '#fce7f3', mid: '#f472b6', rim: '#9d174d', glow: 'rgba(244, 114, 182, 0.38)' },
        { hi: '#cffafe', mid: '#22d3ee', rim: '#0e7490', glow: 'rgba(34, 211, 238, 0.38)' },
        { hi: '#fef3c7', mid: '#fbbf24', rim: '#b45309', glow: 'rgba(251, 191, 36, 0.38)' },
      ];
      const pal = palettes[(item.pearlVariant ?? 0) % palettes.length];

      ctx.fillStyle = pal.glow;
      ctx.beginPath();
      ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
      ctx.fill();

      const pGrad = ctx.createRadialGradient(-2.2, -2.5, 1, 0, 0, 6.5);
      pGrad.addColorStop(0, pal.hi);
      pGrad.addColorStop(0.55, pal.mid);
      pGrad.addColorStop(1, pal.rim);

      ctx.fillStyle = pGrad;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-2.0, -2.2, 1.7, 0, Math.PI * 2);
      ctx.fill();

    } else if (item.type === 'batfly') {
      // Rain World Batfly: tiny dark body + flapping translucent wings
      const isKnocked = item.flyAlive === false || (item.flyStunTimer ?? 0) > 0;
      const flap = isKnocked ? -0.35 : Math.sin(item.wingPhase ?? (performance.now() * 0.025)) * 0.85;

      // Left & right wings
      ctx.fillStyle = isKnocked ? 'rgba(148, 163, 184, 0.45)' : 'rgba(226, 232, 240, 0.72)';
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.0;

      ctx.save();
      ctx.rotate(-0.4 + flap);
      ctx.beginPath();
      ctx.ellipse(-6, -3, 6.5, 2.8, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.rotate(0.4 - flap);
      ctx.beginPath();
      ctx.ellipse(6, -3, 6.5, 2.8, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Body
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#020617';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.2, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny ears
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(-2.5, -4);
      ctx.lineTo(-4, -8);
      ctx.lineTo(-0.5, -5);
      ctx.moveTo(2.5, -4);
      ctx.lineTo(4, -8);
      ctx.lineTo(0.5, -5);
      ctx.fill();

      // Glowing eyes (dim if dead/stunned)
      ctx.fillStyle = isKnocked ? '#64748b' : '#f8fafc';
      ctx.beginPath();
      ctx.arc(-1.5, -1.5, 1.0, 0, Math.PI * 2);
      ctx.arc(1.5, -1.5, 1.0, 0, Math.PI * 2);
      ctx.fill();

    } else if (item.type === 'berry') {
      // Rain World Blue Fruit / Danglefruit (1 berry = 1 food pip, 3.5s eat time)
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 5, 8, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.quadraticCurveTo(2, -9, 3.5, -11.5);
      ctx.stroke();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.ellipse(1, -6, 2.5, 1.4, -0.4, 0, Math.PI * 2);
      ctx.fill();

      const berryGrad = ctx.createRadialGradient(-2, -1, 1, 0, 1, 8.5);
      berryGrad.addColorStop(0, '#7dd3fc');
      berryGrad.addColorStop(0.35, '#38bdf8');
      berryGrad.addColorStop(0.7, '#2563eb');
      berryGrad.addColorStop(1, '#1e1b4b');

      ctx.fillStyle = berryGrad;
      ctx.strokeStyle = '#1e1b4b';
      ctx.lineWidth = 1.2;

      ctx.beginPath();
      ctx.arc(0, 0, 6.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(-2.8, 2, 3.4, 0, Math.PI * 2);
      ctx.arc(2.8, 2, 3.4, 0, Math.PI * 2);
      ctx.arc(0, -1.8, 3.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-1.6, -2.4, 1.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.type === 'snowball') {
      // Packed Snowball (0.5 DMG, 3.0s stun, shatters on impact)
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 6, 7.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      const snowGrad = ctx.createRadialGradient(-2.2, -2.2, 1, 0, 0, 8.5);
      snowGrad.addColorStop(0, '#ffffff');
      snowGrad.addColorStop(0.65, '#e0f2fe');
      snowGrad.addColorStop(1, '#7dd3fc');
      ctx.fillStyle = snowGrad;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-2.5, -2.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // Unified Slugcat Character Renderer (Classic Rain World Slugcat)
  function renderSlugcatCharacter(
    ctx: CanvasRenderingContext2D, 
    entity: any, 
    t: number, 
    isPlayer: boolean,
    displayName?: string
  ) {
    if (!entity) return;
    ctx.save();
    const dirSign = entity.facingRight ? 1 : -1;
    const ex = Number.isFinite(entity.x) ? entity.x : 200;
    const ey = Number.isFinite(entity.y) ? entity.y : 450;
    const headX = (entity.head && Number.isFinite(entity.head.x)) ? entity.head.x : ex + 12;
    const headY = (entity.head && Number.isFinite(entity.head.y)) ? entity.head.y : ey + 6;
    const chestX = (entity.chest && Number.isFinite(entity.chest.x)) ? entity.chest.x : headX;
    const chestY = (entity.chest && Number.isFinite(entity.chest.y)) ? entity.chest.y : headY + 12;
    const hipsX = (entity.hips && Number.isFinite(entity.hips.x)) ? entity.hips.x : chestX;
    const hipsY = (entity.hips && Number.isFinite(entity.hips.y)) ? entity.hips.y : chestY + 14;

    const charColors = SLUGCAT_CHARACTERS[entity.characterId === 'monk' ? 'monk' : 'survivor'];

    // 1. Procedural Tail Chain (Optimized single-pass stroke without gradient allocations)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (Array.isArray(entity.tail) && entity.tail.length > 1) {
      const tailColor = entity.state === 'dead'
        ? (entity.characterId === 'monk' ? '#d4c36a' : '#cbd5e1')
        : charColors.bodyColorMid;
      const tailOutline = entity.state === 'dead' ? 'rgba(51, 65, 85, 0.4)' : '#0f172a';

      for (let i = 1; i < entity.tail.length; i++) {
        const seg = entity.tail[i];
        const prev = entity.tail[i - 1];
        if (!seg || !prev) continue;
        const px = Number.isFinite(prev.x) ? prev.x : hipsX;
        const py = Number.isFinite(prev.y) ? prev.y : hipsY;
        const sx = Number.isFinite(seg.x) ? seg.x : hipsX;
        const sy = Number.isFinite(seg.y) ? seg.y : hipsY;

        const thickness = 13.5 - (i * 1.3); 
        ctx.strokeStyle = tailColor;
        ctx.lineWidth = Math.max(thickness, 1.5);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.stroke();

        ctx.strokeStyle = tailOutline;
        ctx.lineWidth = Math.max(thickness + 1.2, 2.2);
        ctx.stroke();
      }
    }

    // 2. Warm organic skin gradient
    let slugGrad: CanvasGradient | string;
    try {
      const grad = ctx.createLinearGradient(
        headX, headY - 10,
        hipsX, hipsY + 12
      );
      if (entity.state === 'dead') {
        grad.addColorStop(0, entity.characterId === 'monk' ? '#e5d478' : '#cbd5e1');
        grad.addColorStop(0.5, entity.characterId === 'monk' ? '#b39f49' : '#94a3b8');
        grad.addColorStop(1, entity.characterId === 'monk' ? '#7c6d2c' : '#64748b');
      } else {
        grad.addColorStop(0, charColors.bodyColorTop);
        grad.addColorStop(0.4, charColors.bodyColorMid);
        grad.addColorStop(1, charColors.bodyColorBottom);
      }
      slugGrad = grad;
    } catch {
      slugGrad = entity.state === 'dead' ? '#94a3b8' : charColors.bodyColorMid;
    }

    ctx.fillStyle = slugGrad;
    ctx.strokeStyle = entity.state === 'dead' ? '#334155' : '#0f172a';
    ctx.lineWidth = 1.3;

    // 3. Feet / Paws
    if (entity.isGrounded && entity.state !== 'dead') {
      const feetY = hipsY + (entity.crouching ? 8 : 11.5);
      ctx.fillStyle = charColors.bodyColorTop;
      ctx.strokeStyle = charColors.contourColor;
      ctx.lineWidth = 1.2;

      ctx.beginPath();
      ctx.ellipse(hipsX - 7, feetY, 4.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(hipsX + 7, feetY, 4.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 4. Arms / Hands / Held item
    if (entity.isClimbing) {
      ctx.strokeStyle = charColors.bodyColorTop;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(chestX - 5, chestY - 4);
      ctx.quadraticCurveTo(chestX + (dirSign * 14), chestY - 9, chestX + (dirSign * 8), chestY + 1);
      ctx.stroke();

      ctx.strokeStyle = charColors.contourColor;
      ctx.lineWidth = 1.0;
      ctx.stroke();

      // Render Held Item while climbing
      if (entity.heldItem) {
        const itemType = (typeof entity.heldItem === 'string'
          ? entity.heldItem
          : entity.heldItem?.type) as ItemType | undefined;

        if (itemType) {
          drawWorldItem(ctx, {
            id: 'held-climb-display',
            type: itemType,
            x: chestX + (dirSign * 8),
            y: chestY - 1,
            rotation: dirSign > 0 ? -0.4 : 0.4,
            vx: 0,
            vy: 0,
            isHeld: true,
            isStuck: false,
            isAirborne: false,
            pearlVariant: typeof entity.heldItem === 'object' ? entity.heldItem?.pearlVariant : 0,
            flyAlive: typeof entity.heldItem === 'object' ? entity.heldItem?.flyAlive : true,
          });
        }
      }

    } else if (entity.state === 'normal') {
      const evx = Number.isFinite(entity.vx) ? entity.vx : 0;
      const evy = Number.isFinite(entity.vy) ? entity.vy : 0;
      const armSwing = Math.abs(evx) > 0.4 ? Math.sin(t * 2.0) * 4 : 0;
      ctx.strokeStyle = charColors.bodyColorTop;
      ctx.lineWidth = 3.0;
      ctx.lineCap = 'round';

      ctx.beginPath();
      ctx.moveTo(chestX - 4, chestY + 1);
      ctx.lineTo(chestX - 9 + armSwing, chestY + 7 + (evy * 0.4));
      ctx.moveTo(chestX + 4, chestY + 1);
      ctx.lineTo(chestX + 9 - armSwing, chestY + 7 + (evy * 0.4));
      ctx.stroke();

      // Render Held Item in front paw (Works for both local WorldItem object and remote string packet)
      if (entity.heldItem) {
        const itemType = (typeof entity.heldItem === 'string'
          ? entity.heldItem
          : entity.heldItem?.type) as ItemType | undefined;

        if (itemType) {
          drawWorldItem(ctx, {
            id: 'held-display',
            type: itemType,
            x: chestX + (dirSign * 10),
            y: chestY + 4,
            rotation: dirSign > 0 ? -0.2 : 0.2,
            vx: 0,
            vy: 0,
            isHeld: true,
            isStuck: false,
            isAirborne: false,
            pearlVariant: typeof entity.heldItem === 'object' ? entity.heldItem?.pearlVariant : 0,
            flyAlive: typeof entity.heldItem === 'object' ? entity.heldItem?.flyAlive : true,
          });
        }
      }

    } else if (entity.state === 'stunned') {
      ctx.strokeStyle = charColors.bodyColorTop;
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      const dazeArm = Math.sin(t * 4) * 3;
      ctx.beginPath();
      ctx.moveTo(chestX - 5, chestY);
      ctx.lineTo(chestX - 11, chestY + 5 + dazeArm);
      ctx.moveTo(chestX + 5, chestY);
      ctx.lineTo(chestX + 11, chestY + 5 - dazeArm);
      ctx.stroke();

    } else if (entity.state === 'sleeping') {
      // Cozy tucked sleeping arms
      ctx.strokeStyle = charColors.bodyColorTop;
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(chestX + (dirSign * 2), chestY + 1);
      ctx.quadraticCurveTo(headX + (dirSign * 6), headY + 7, headX + (dirSign * 2), headY + 9);
      ctx.stroke();

      // Soft sleeping halo glow on shelter floor
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.beginPath();
      ctx.ellipse(chestX, hipsY + 4, 20, 9, 0, 0, Math.PI * 2);
      ctx.fill();

    } else if (entity.state === 'dead') {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(chestX - 4, chestY);
      ctx.lineTo(chestX - 12, chestY + 3);
      ctx.moveTo(chestX + 4, chestY);
      ctx.lineTo(chestX + 10, chestY + 4);
      ctx.stroke();
    }

    // 5. Organically Connected Soft Body Blobs (Hips, Chest, Head)
    const headRad = entity.state === 'dead' ? 9.0 : 10.0;
    const chestRad = entity.state === 'dead' ? 10.5 : (entity.crouching || entity.state === 'sleeping' ? 12.5 : 11.6);
    const hipsRad = entity.state === 'dead' ? 11.5 : (entity.crouching || entity.state === 'sleeping' ? 13.5 : 12.8);

    ctx.fillStyle = slugGrad;
    ctx.beginPath();
    ctx.arc(hipsX, hipsY, hipsRad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(chestX, chestY, chestRad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(headX, headY, headRad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Hulls
    ctx.beginPath();
    ctx.moveTo(headX - headRad, headY);
    ctx.lineTo(chestX - chestRad, chestY);
    ctx.lineTo(hipsX - hipsRad, hipsY);
    ctx.lineTo(hipsX + hipsRad, hipsY);
    ctx.lineTo(chestX + chestRad, chestY);
    ctx.lineTo(headX + headRad, headY);
    ctx.closePath();
    ctx.fillStyle = slugGrad;
    ctx.fill();

    // Smooth outer contour lines
    ctx.strokeStyle = entity.state === 'dead' ? '#334155' : charColors.contourColor;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(headX - headRad, headY);
    ctx.lineTo(chestX - chestRad, chestY);
    ctx.lineTo(hipsX - hipsRad, hipsY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(headX + headRad, headY);
    ctx.lineTo(chestX + chestRad, chestY);
    ctx.lineTo(hipsX + hipsRad, hipsY);
    ctx.stroke();

    // 6. Pearlescent belly patch
    if (entity.state !== 'dead') {
      try {
        const bellyGrad = ctx.createRadialGradient(
          chestX + (dirSign * 2), chestY + 4, 1,
          chestX + (dirSign * 2), chestY + 6, 12
        );
        bellyGrad.addColorStop(0, entity.characterId === 'monk' ? 'rgba(254, 249, 195, 0.7)' : 'rgba(255, 255, 255, 0.7)');
        bellyGrad.addColorStop(0.7, 'rgba(254, 243, 199, 0.35)');
        bellyGrad.addColorStop(1, 'rgba(254, 243, 199, 0)');

        ctx.fillStyle = bellyGrad;
        ctx.beginPath();
        ctx.ellipse(
          chestX + (dirSign * 2), 
          chestY + 5, 
          6.5, 
          entity.crouching ? 5 : 9, 
          0, 0, Math.PI * 2
        );
        ctx.fill();
      } catch {
        // Safe skip
      }
    }

    // 7. Long Floppy Rounded Ears
    const earLeftX = headX - 4.8;
    const earLeftY = headY - 7;
    const earRightX = headX + 4.8;
    const earRightY = headY - 7;
    const earSway = Number.isFinite(entity.earSway) ? entity.earSway : 0;

    ctx.fillStyle = entity.state === 'dead' ? '#94a3b8' : charColors.earColor;
    ctx.strokeStyle = entity.state === 'dead' ? '#334155' : charColors.contourColor;
    ctx.lineWidth = 1.3;

    // Left Ear
    ctx.save();
    ctx.translate(earLeftX, earLeftY);
    const earAngLeft = entity.state === 'dead'
      ? -0.8
      : entity.state === 'sleeping'
      ? -0.58 + (earSway * 0.03)
      : (entity.state === 'stunned' ? -0.45 + (earSway * 0.08) : -0.15 + (earSway * 0.05));
    ctx.beginPath();
    ctx.ellipse(0, -9, 4.4, 11.5, earAngLeft, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (entity.state !== 'dead') {
      ctx.fillStyle = charColors.earInnerColor;
      ctx.beginPath();
      ctx.ellipse(0, -9, 2.0, 7.5, earAngLeft, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Right Ear
    ctx.save();
    ctx.translate(earRightX, earRightY);
    const earAngRight = entity.state === 'dead'
      ? 0.8
      : entity.state === 'sleeping'
      ? 0.58 + (earSway * 0.03)
      : (entity.state === 'stunned' ? 0.45 + (earSway * 0.08) : 0.15 + (earSway * 0.05));
    ctx.fillStyle = entity.state === 'dead' ? '#94a3b8' : charColors.earColor;
    ctx.beginPath();
    ctx.ellipse(0, -9, 4.4, 11.5, earAngRight, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (entity.state !== 'dead') {
      ctx.fillStyle = charColors.earInnerColor;
      ctx.beginPath();
      ctx.ellipse(0, -9, 2.0, 7.5, earAngRight, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 8. Face Features: Eyes & Expressions
    const faceX = headX + (dirSign * 4.5);
    const faceY = headY - 1.2;

    if (entity.state === 'dead') {
      // Crossed '× ×' eyes
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';

      const leX = faceX - 3.5;
      const leY = faceY;
      ctx.beginPath();
      ctx.moveTo(leX - 3, leY - 3);
      ctx.lineTo(leX + 3, leY + 3);
      ctx.moveTo(leX + 3, leY - 3);
      ctx.lineTo(leX - 3, leY + 3);
      ctx.stroke();

      const reX = faceX + 3.5;
      const reY = faceY;
      ctx.beginPath();
      ctx.moveTo(reX - 3, reY - 3);
      ctx.lineTo(reX + 3, reY + 3);
      ctx.moveTo(reX + 3, reY - 3);
      ctx.lineTo(reX - 3, reY + 3);
      ctx.stroke();

    } else if (entity.state === 'stunned') {
      // Dazed Squint '> <' and spinning dizzy stars over head
      ctx.strokeStyle = '#0f0b12';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';

      ctx.beginPath();
      ctx.moveTo(faceX - 5.5, faceY - 2.5);
      ctx.lineTo(faceX - 2.5, faceY);
      ctx.lineTo(faceX - 5.5, faceY + 2.5);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(faceX + 5.5, faceY - 2.5);
      ctx.lineTo(faceX + 2.5, faceY);
      ctx.lineTo(faceX + 5.5, faceY + 2.5);
      ctx.stroke();

      // Tiny dazed open mouth
      ctx.fillStyle = '#0f0b12';
      ctx.beginPath();
      ctx.ellipse(faceX, faceY + 4.5, 1.8, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Spinning Dizzy Stars orbiting head
      const starCount = 3;
      for (let s = 0; s < starCount; s++) {
        const starAngle = (t * 4.0) + (s * (Math.PI * 2 / starCount));
        const sx = headX + Math.cos(starAngle) * 14;
        const sy = headY - 18 + Math.sin(starAngle) * 5;

        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

    } else if (entity.state === 'sleeping') {
      // Peaceful sleeping curved eyes '‿ ‿' & clearly visible rising Zzz bubbles
      ctx.strokeStyle = '#0f0b12';
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(faceX - 3.5, faceY - 0.5, 2.8, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(faceX + 3.5, faceY - 0.5, 2.8, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.stroke();

      // Clearly animated floating z Z z bubbles
      const zPhase = (t * 0.9) % 3;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(125, 211, 252, 0.95)';
      ctx.font = 'bold 9px monospace';
      ctx.fillText('z', headX + 8 + Math.sin(t * 1.4) * 2, headY - 11 - zPhase * 3.5);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('Z', headX + 14 + Math.cos(t * 1.2) * 2, headY - 19 - zPhase * 4.5);
      ctx.restore();

    } else {
      // Normal beady vertical eyes with blinking
      const blinkTimer = Number.isFinite(entity.blinkTimer) ? entity.blinkTimer : 0;
      const isBlinking = blinkTimer > 3.8;
      ctx.fillStyle = '#0f0b12';

      if (isBlinking) {
        ctx.strokeStyle = '#0f0b12';
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(faceX - 5.5, faceY);
        ctx.lineTo(faceX - 1.0, faceY);
        ctx.moveTo(faceX + 1.0, faceY);
        ctx.lineTo(faceX + 5.5, faceY);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.ellipse(faceX - 3.2, faceY, 2.5, 4.8, 0.05 * dirSign, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(faceX + 3.2, faceY, 2.5, 4.8, -0.05 * dirSign, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(faceX - 2.8, faceY - 2.0, 0.9, 0, Math.PI * 2);
        ctx.arc(faceX + 3.6, faceY - 2.0, 0.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tiny cute horizontal dash nose
      ctx.strokeStyle = '#0f0b12';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(faceX - 0.8, faceY + 4.2);
      ctx.lineTo(faceX + 0.8, faceY + 4.2);
      ctx.stroke();
    }

    // 9. Eating Indicator & Munching Sparkles (if Player is currently eating berry)
    if (isPlayer && isEating) {
      // Chewing particles around mouth
      const mouthX = headX + (dirSign * 6);
      const mouthY = headY + 4;
      for (let cp = 0; cp < 2; cp++) {
        const crumbOffset = Math.sin(t * 15 + cp * 2) * 4;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(mouthX + crumbOffset, mouthY + Math.abs(crumbOffset) * 0.8, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3.5s Eating Progress Circle above head
      const bubbleY = headY - 24;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      ctx.arc(headX, bubbleY, 8.5, 0, Math.PI * 2);
      ctx.fill();

      // Background ring
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(headX, bubbleY, 7.5, 0, Math.PI * 2);
      ctx.stroke();

      // Progress radial fill
      const progressAng = (eatingProgress / 100) * (Math.PI * 2);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(headX, bubbleY, 7.5, -Math.PI / 2, -Math.PI / 2 + progressAng);
      ctx.stroke();
    }

    // 10. Player Name Tag & Status Badge (Sleeping / Dead / Offline)
    if (displayName) {
      ctx.save();
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      const statusBadge = entity.offline
        ? (entity.state === 'dead' ? ' 💀 [OFF]' : ' [OFF]')
        : entity.state === 'sleeping'
        ? ` 💤`
        : entity.state === 'dead'
        ? ' 💀'
        : '';
      const fullLabel = `${displayName}${statusBadge}`;
      const textWidth = ctx.measureText(fullLabel).width;
      const tagX = headX;
      const tagY = headY - (isPlayer ? 24 : 18);

      ctx.fillStyle = entity.offline ? 'rgba(15, 23, 42, 0.78)' : 'rgba(0, 0, 0, 0.75)';
      ctx.fillRect(tagX - textWidth / 2 - 4, tagY - 9, textWidth + 8, 12);
      ctx.strokeStyle = entity.state === 'sleeping'
        ? '#38bdf8'
        : entity.state === 'dead'
        ? '#ef4444'
        : entity.offline
        ? '#64748b'
        : isPlayer ? '#38bdf8' : '#34d399';
      ctx.lineWidth = 1;
      ctx.strokeRect(tagX - textWidth / 2 - 4, tagY - 9, textWidth + 8, 12);

      ctx.fillStyle = entity.state === 'sleeping' ? '#bae6fd' : (isPlayer ? '#e0f2fe' : '#ecfdf5');
      ctx.fillText(fullLabel, tagX, tagY);
      ctx.restore();
    }

    ctx.restore();
  }

  // Guard against mobile browser synthetic mouse events (ghost mousedown/click on touch release)
  const lastTouchTimestampRef = useRef<number>(0);

  // Touch action button handlers with instant controlsRef update
  const handlePress = (btn: 'left' | 'right' | 'up' | 'down' | 'jump', isPressed: boolean) => {
    if (controlsRef.current[btn] === isPressed) return;
    controlsRef.current[btn] = isPressed;
    setControls(prev => (prev[btn] === isPressed ? prev : { ...prev, [btn]: isPressed }));
  };

  // Touch & Mouse handlers that support simultaneous multi-touch without gesture conflicts
  const getContinuousTouchHandlers = (btn: 'left' | 'right' | 'up' | 'down' | 'jump') => ({
    onTouchStart: (e: React.TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      handlePress(btn, true);
    },
    onTouchEnd: (e: React.TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      handlePress(btn, false);
    },
    onTouchCancel: (e: React.TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      handlePress(btn, false);
    },
    onMouseDown: (e: React.MouseEvent) => {
      if (e.button === 0) {
        e.preventDefault();
        e.stopPropagation();
        handlePress(btn, true);
      }
    },
    onMouseUp: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      handlePress(btn, false);
    },
    onMouseLeave: (e: React.MouseEvent) => {
      handlePress(btn, false);
    },
    onClick: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    }
  });

  const getActionTouchHandlers = (actionRef: React.MutableRefObject<(() => void) | null>) => {
    let lastActionFired = 0;
    const trigger = (e: React.SyntheticEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const now = performance.now();
      if (now - lastActionFired < 170) return;
      lastActionFired = now;
      actionRef.current?.();
    };

    return {
      onTouchStart: trigger,
      onMouseDown: (e: React.MouseEvent) => {
        if (e.button === 0) trigger(e);
      },
      onClick: trigger,
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
      }
    };
  };

  // Hibernation & Progress Persistence handler:
  // "пофікси сон я зажимаю кнопку прижка а слизне кот не спить... а для мультиплеєра це буде як типа він спить то його ранить нельзя і нічого більше тоєсть він сохранился а той игрок який ліг спать він до конца цикла наблюдатель..."
  const handleHibernate = () => {
    const liveFood = foodCountRef.current;
    const reqFood = charConfigRef.current.requiredFood;
    const hasRequiredFood = liveFood >= reqFood;
    const isRainingNow = cycleSecondsLeftRef.current <= 0;

    if (!hasRequiredFood) {
      if (isRainingNow) {
        triggerForceDeathRef.current?.('❌ Ви спробували заснути під час зливи з порожнім шлунком і загинули!');
        return;
      }
      setLastAction(`❌ Не можна спати! Заповніть обов'язкові ячейки їжі (${liveFood} / ${reqFood}).`);
      return;
    }

    const liveSave = playerSaveRef.current;
    const saveX = Math.round(playerPosRef.current.x);
    const saveY = Math.round(playerPosRef.current.y);
    const curRoomId = currentLocationRef.current.id;
    const existingOtherPearls = (liveSave.shelterPearls || []).filter(p => p.roomId !== curRoomId);
    const currentShelterPearls = getShelterPearlsSnapshotRef.current?.() || [];
    const mergedShelterPearls = [...existingOtherPearls, ...currentShelterPearls];

    // In multiplayer: player falls asleep in-place inside shelter, becomes invulnerable & locked, and enters spectator mode
    if (isMultiplayerActiveRef.current) {
      enterSleepAnchorRef.current?.();
      soundEngine.playKarmaAscend();

      const existingOtherPearls = (liveSave.shelterPearls || []).filter(p => p.roomId !== curRoomId);
      const mergedPearls = [...existingOtherPearls, ...currentShelterPearls];
      const provisionalSave: PlayerSaveData = {
        ...liveSave,
        lastLocationId: curRoomId,
        playerSpawnX: saveX,
        playerSpawnY: saveY,
        hibernated: true,
        shelterPearls: mergedPearls
      };
      playerSaveRef.current = provisionalSave;
      setPlayerSave(provisionalSave);
      try {
        localStorage.setItem('rain_world_player_progress', JSON.stringify(provisionalSave));
      } catch (e) {
        console.warn('Failed to save multiplayer sleep progress:', e);
      }

      setIsSpectating(true);
      isSpectatingRef.current = true;
      const living = Array.from(webRTCManager.remotePlayers.values()).filter(p => p.state !== 'dead' && p.state !== 'sleeping');
      if (living.length > 0) {
        setSpectatedPeerId(living[0].id);
        spectatedPeerIdRef.current = living[0].id;
      } else {
        setSpectatedPeerId(null);
        spectatedPeerIdRef.current = null;
      }
      setLastAction(
        currentShelterPearls.length > 0
          ? `😴 Ви заснули в укритті! Перлин збережено: ${currentShelterPearls.length}. Очікування інших гравців...`
          : '😴 Ви заснули в укритті! Прогрес збережено. Очікування завершення циклу...'
      );
      return;
    }

    // Single-player hibernation (shows upgraded Cycle End overlay, then advances cycle)
    soundEngine.playShelterDoor();
    triggerCycleEndFlowRef.current?.(
      'hibernation',
      undefined,
      [webRTCManager.localPlayerId],
      []
    );
  };

  triggerHibernateRef.current = handleHibernate;

  const SAFARI_MAP_NODES_SU: Record<string, { x: number; y: number; code: string; kind: 'region' | 'shelter' | 'den'; isHuge?: boolean }> = {
    'chimney-canopy': { x: 560, y: 90, code: 'SU_C01', kind: 'region' },
    'shelter-chimney': { x: 740, y: 52, code: 'S05', kind: 'shelter' },
    'industrial-complex': { x: 280, y: 130, code: 'SU_B01', kind: 'region' },
    'shelter-industrial': { x: 90, y: 62, code: 'S03', kind: 'shelter' },
    'shaded-citadel': { x: 835, y: 165, code: 'SU_C02', kind: 'region' },
    'shelter-shaded': { x: 1015, y: 92, code: 'S06', kind: 'shelter' },

    'outskirts-default': { x: 265, y: 305, code: 'SU_A01', kind: 'region' },
    'shelter-outskirts': { x: 86, y: 225, code: 'S01', kind: 'shelter' },
    'lizard-den-outskirts': { x: 86, y: 365, code: 'DEN1', kind: 'den' },

    'outskirts-great-hall': { x: 550, y: 305, code: 'SU_H01', kind: 'region', isHuge: true },
    'lizard-den-hall': { x: 550, y: 445, code: 'DEN2', kind: 'den' },

    'outskirts-bridge': { x: 825, y: 320, code: 'SU_D02', kind: 'region' },
    'outskirts-east-gate': { x: 985, y: 320, code: 'SU_E01', kind: 'region' },
    'lizard-den-east': { x: 985, y: 455, code: 'DEN3', kind: 'den' },
    'gate-su-sd': { x: 1112, y: 320, code: 'GATE', kind: 'region' },

    'drainage-system': { x: 265, y: 480, code: 'SU_A02', kind: 'region' },
    'shelter-drainage': { x: 86, y: 515, code: 'S02', kind: 'shelter' },
    'garbage-wastes': { x: 435, y: 585, code: 'SU_B02', kind: 'region' },
    'shelter-garbage': { x: 235, y: 615, code: 'S04', kind: 'shelter' },
    'outskirts-south': { x: 765, y: 575, code: 'SU_D01', kind: 'region' },
  };

  const SAFARI_MAP_NODES_SD: Record<string, { x: number; y: number; code: string; kind: 'region' | 'shelter' | 'den'; isHuge?: boolean }> = {
    'gate-su-sd': { x: 74, y: 345, code: 'GATE', kind: 'region' },
    'sd-entry': { x: 230, y: 345, code: 'SD_A01', kind: 'region' },
    'sd-shelter-west': { x: 230, y: 170, code: 'SD-S01', kind: 'shelter' },
    'sd-frost-basin': { x: 425, y: 205, code: 'SD_B01', kind: 'region' },
    'sd-plains-west': { x: 435, y: 465, code: 'SD_H01', kind: 'region', isHuge: true },
    'sd-den-1': { x: 435, y: 605, code: 'DEN1', kind: 'den' },
    'sd-high-peaks': { x: 665, y: 215, code: 'SD_C01', kind: 'region', isHuge: true },
    'sd-shelter-high': { x: 665, y: 62, code: 'SD-S02', kind: 'shelter' },
    'sd-hills-center': { x: 690, y: 500, code: 'SD_D01', kind: 'region' },
    'sd-east-overlook': { x: 930, y: 185, code: 'SD_E01', kind: 'region' },
    'sd-great-glacier': { x: 920, y: 445, code: 'SD_H02', kind: 'region', isHuge: true },
    'sd-den-2': { x: 920, y: 595, code: 'DEN2', kind: 'den' },
    'sd-shelter-east': { x: 1088, y: 295, code: 'SD-S03', kind: 'shelter' },
  };

  const activeSafariMapNodes = activeRegion === 'SD' ? SAFARI_MAP_NODES_SD : SAFARI_MAP_NODES_SU;

  const safariMapEdges = React.useMemo(() => {
    const nodeMap = activeRegion === 'SD' ? SAFARI_MAP_NODES_SD : SAFARI_MAP_NODES_SU;
    const seen = new Set<string>();
    const edges: Array<{ from: string; to: string; key: string }> = [];
    for (const loc of BUILTIN_LOCATIONS) {
      if (!nodeMap[loc.id]) continue;
      for (const p of loc.transitPipes) {
        if (!p.targetLocationId || !nodeMap[p.targetLocationId]) continue;
        const pair = [loc.id, p.targetLocationId].sort().join('__');
        if (seen.has(pair)) continue;
        seen.add(pair);
        edges.push({ from: loc.id, to: p.targetLocationId, key: pair });
      }
    }
    return edges;
  }, [activeRegion]);

  return (
    <div 
      ref={containerRef}
      tabIndex={-1}
      style={{ touchAction: 'none' }}
      className="absolute inset-0 bg-[#0c0a10] z-40 flex flex-col items-center justify-between font-sans text-slate-100 overflow-hidden select-none touch-none outline-none"
    >
      
      {/* GitHub Update Notification Banner */}
      {/* "додай щоб гра на клієнті кожні 20 сикунд провіряла версіЮ фАйла на гит хабі єслі там новіша чим та що на клієнті то воно зверху показувало зверху сопщения що через 5 минут буде примусовий перезапуск сторінки..." */}
      <AnimatePresence>
        {updateCountdown !== null && (
          <motion.div
            initial={{ opacity: 0, y: -25 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -25 }}
            className="w-full z-[60] bg-gradient-to-r from-red-950 via-amber-950 to-red-950 border-b-2 border-amber-500/80 text-white px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shadow-2xl font-mono text-[11px] sm:text-xs select-none"
          >
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping inline-block" />
              <span className="font-bold text-amber-400 tracking-wider">⚠️ ОНОВЛЕННЯ НА GITHUB!</span>
              <span className="text-zinc-200">
                Перезапуск через: <strong className="text-amber-300 font-mono text-sm font-black">{Math.floor(updateCountdown / 60)}:{String(updateCountdown % 60).padStart(2, '0')}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-amber-200/90">
              <span className="hidden sm:inline font-sans">Дійдіть до укриття (убержки) для екстреного збереження!</span>
              <button
                onClick={() => triggerAutoReload('ПЕРЕЗАВАНТАЖЕННЯ...', 'Застосування нової версії гри...', 900)}
                className="px-2.5 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold uppercase cursor-pointer text-[9px] active:scale-95 shadow-sm"
              >
                Оновити зараз
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Silent On-Screen Auto-Reload Overlay (No browser alert dialog) */}
      <AnimatePresence>
        {reloadOverlay && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[200] bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center select-none"
          >
            <div className="max-w-md w-full space-y-4 border border-amber-500/40 bg-zinc-950/90 rounded-2xl p-6 shadow-2xl">
              <div className="w-10 h-10 mx-auto rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
              <div className="font-mono text-xl sm:text-2xl font-black tracking-[0.2em] text-amber-400 uppercase">
                {reloadOverlay.title}
              </div>
              <p className="text-xs sm:text-sm font-mono text-zinc-300 leading-relaxed">
                {reloadOverlay.subtitle}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Ambient Control Bar */}
      <div className="w-full flex items-center justify-between gap-1.5 sm:gap-2 px-2 py-1 sm:px-4 sm:py-2.5 z-50 bg-gradient-to-b from-black/85 to-transparent shrink-0">
        <div className="flex items-center gap-1 sm:gap-2.5 min-w-0 shrink overflow-hidden">
          <button
            onClick={() => {
              isExitingRef.current = true;
              coldMusicHoldTimerRef.current = 0;
              musicManager.playCategory('menu');
              webRTCManager.disconnect();
              onBack();
            }}
            className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border border-zinc-800 bg-zinc-950/80 hover:bg-zinc-900 text-zinc-400 hover:text-white transition-all cursor-pointer flex items-center gap-1.5 text-xs font-mono tracking-wider shadow-sm active:scale-95 whitespace-nowrap shrink-0"
            title={t(lang, 'backToMenu')}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden md:inline font-bold">{t(lang, 'backToMenu')}</span>
          </button>

          {/* Multiplayer Room indicator if connected */}
          {networkStatus === 'connected' && (
            <div 
              className="px-1.5 sm:px-2 py-1 rounded-lg border border-emerald-500/50 bg-emerald-950/70 text-emerald-300 font-mono text-[10px] flex items-center gap-1 shadow-sm whitespace-nowrap shrink-0"
              title={`${webRTCManager.currentRoomId}`}
            >
              <Globe className="w-3 h-3 text-emerald-400" />
              <span className="font-bold tabular-nums">{connectedPeersCount + 1}/12</span>
              {networkPing > 0 && <span className="text-zinc-500 hidden md:inline">({networkPing}ms)</span>}
            </div>
          )}

          {/* Region Badge */}
          {!isNewYearArena && !customLocation && (
            <div
              className={`px-1.5 sm:px-2 py-1 sm:py-1.5 rounded-lg border font-mono text-[10px] font-bold tracking-wider flex items-center gap-1 shadow-sm whitespace-nowrap shrink-0 ${
                activeRegion === 'SD'
                  ? 'border-sky-500/50 bg-sky-950/75 text-sky-200'
                  : 'border-amber-500/40 bg-amber-950/60 text-amber-200'
              }`}
              title={activeRegion === 'SD' ? t(lang, 'snowValleyRegionTitle') : t(lang, 'regionSuBadge')}
            >
              {activeRegion === 'SD' && <Snowflake className="w-3 h-3 text-sky-300 shrink-0" />}
              <span className="hidden lg:inline">{t(lang, activeRegion === 'SD' ? 'regionSdBadge' : 'regionSuBadge')}</span>
              <span className="lg:hidden">{activeRegion}</span>
            </div>
          )}

          {/* Current Room Badge (Non-teleport indicator) */}
          <div
            className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg border border-zinc-800 bg-zinc-950/80 text-amber-300/90 flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-mono tracking-wider shadow-sm min-w-0"
            title={currentLocation.name}
          >
            <MapIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-400 shrink-0" />
            <span className="font-bold truncate max-w-[95px] sm:max-w-[160px] lg:max-w-[200px]">{currentLocation.name.split(' (')[0]}</span>
          </div>

          {/* Safari World & Room Mini-Map Button (Safari Mode Only) */}
          {safariMode && (
            <button
              type="button"
              onClick={() => {
                setShowMapOverlay(false);
                setInspectedRoomId(currentLocation.id);
                setWorldMapTab(customLocation ? 'room' : 'world');
                setShowSafariWorldMap(true);
              }}
              className="px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg border border-emerald-500/70 bg-emerald-950/60 hover:bg-emerald-900/75 text-emerald-200 hover:text-white transition-all cursor-pointer flex items-center gap-1 text-[11px] sm:text-xs font-mono tracking-wider shadow-[0_0_12px_rgba(16,185,129,0.25)] active:scale-95 whitespace-nowrap shrink-0"
              title={t(lang, 'safariWorldMapTitle')}
            >
              <Compass className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="hidden sm:inline font-bold">{t(lang, 'safariWorldMapBtn')}</span>
            </button>
          )}
        </div>

        {/* Right side compact controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Fullscreen Button */}
          <button
            onClick={toggleFullscreen}
            className="p-1.5 lg:px-2.5 lg:py-1.5 rounded-lg border border-zinc-800 bg-zinc-950/80 hover:bg-zinc-900 text-zinc-300 hover:text-white transition-all cursor-pointer flex items-center gap-1.5 text-xs font-mono active:scale-95 shadow-sm whitespace-nowrap shrink-0"
            title={isFullscreen ? t(lang, 'fullscreenExit') : t(lang, 'fullscreenEnter')}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5 text-amber-400" /> : <Maximize2 className="w-3.5 h-3.5 text-amber-400" />}
            <span className="hidden lg:inline font-bold">{isFullscreen ? t(lang, 'fullscreenExit') : t(lang, 'fullscreenEnter')}</span>
          </button>

          {/* Settings Button */}
          <button
            onClick={() => setShowSettingsModal(true)}
            className="p-1.5 lg:px-2.5 lg:py-1.5 rounded-lg border border-zinc-800 bg-zinc-950/80 hover:bg-zinc-900 text-zinc-300 hover:text-amber-300 transition-all cursor-pointer flex items-center gap-1.5 text-xs font-mono active:scale-95 shadow-sm whitespace-nowrap shrink-0"
            title={t(lang, 'settings')}
          >
            <Settings className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden lg:inline font-bold">{t(lang, 'settings')}</span>
          </button>

          {/* Zoom Level Cycle Button */}
          <button
            onClick={cycleZoom}
            className="px-1.5 sm:px-2 py-1.5 rounded-lg border border-amber-800/60 bg-amber-950/40 hover:bg-amber-900/60 text-amber-300 font-mono text-[11px] sm:text-xs flex items-center gap-1 cursor-pointer transition-all active:scale-95 shadow-sm whitespace-nowrap shrink-0"
            title="Zoom (1.0x, 1.35x, 1.65x, 2.0x)"
          >
            <ZoomIn className="w-3 h-3 text-amber-400" />
            <span className="font-bold tabular-nums">{zoomLevel}x</span>
          </button>

          {/* Touch Controls Toggle Button */}
          <button
            onClick={() => setShowTouchControls(prev => !prev)}
            className={`p-1.5 rounded-lg border transition-all cursor-pointer flex items-center justify-center active:scale-95 shrink-0 ${
              showTouchControls
                ? 'border-amber-700/80 bg-amber-950/40 text-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
                : 'border-zinc-800 bg-zinc-950/60 text-zinc-500 hover:text-zinc-300'
            }`}
            title="Touch Controls"
          >
            <Gamepad2 className="w-3.5 h-3.5" />
          </button>

          {/* Mute toggle */}
          <button
            onClick={toggleSound}
            className="p-1.5 rounded-lg border border-zinc-800 bg-zinc-950/80 hover:bg-zinc-900 text-zinc-400 hover:text-white transition-all cursor-pointer active:scale-95 shrink-0"
            title={isSoundMuted ? t(lang, 'soundOff') : t(lang, 'soundOn')}
          >
            {isSoundMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 text-amber-500" />}
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div className="relative flex-1 min-h-0 w-full max-w-5xl flex items-center justify-center px-1 py-0.5 sm:p-4">
        
        {/* Soft vignette */}
        {settings.graphics.vignette && (
          <div className="absolute inset-0 pointer-events-none border border-zinc-900/10 rounded-2xl z-20 shadow-[inset_0_0_80px_rgba(0,0,0,0.85)]" />
        )}
        
        {/* Canvas stage */}
        <div className="relative max-w-full max-h-full aspect-[1000/580] bg-black rounded-lg sm:rounded-2xl overflow-hidden border border-zinc-800/30 shadow-2xl flex items-center justify-center">
          <canvas
            ref={canvasRef}
            width={CANVAS_WIDTH}
            height={CANVAS_HEIGHT}
            onClick={(e) => {
              if (safariMode) {
                safariSelectAtClientPointRef.current?.(e.clientX, e.clientY);
              }
            }}
            className={`w-full h-full block object-contain ${safariMode ? 'cursor-crosshair' : ''}`}
          />

          {/* SAFARI MODE OBSERVER & POSSESSION HUD */}
          {safariMode && (
            <div className="absolute top-2.5 left-2.5 z-30 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-6.5rem)] pointer-events-auto select-none">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/90 border border-emerald-500/45 shadow-lg font-mono text-[10px]">
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold tracking-wider">
                  <Eye className="w-3 h-3" />
                  {t(lang, 'safariBadge')}
                </span>
                <span className={`font-bold ${
                  safariPossessing
                    ? 'text-amber-300'
                    : safariTargetInfo
                    ? 'text-cyan-300'
                    : 'text-zinc-400'
                }`}>
                  {safariPossessing
                    ? t(lang, 'safariPossessing')
                    : safariTargetInfo
                    ? t(lang, 'safariFollowing')
                    : t(lang, 'safariFreeCam')}
                </span>
              </div>

              <div className="flex items-center gap-1 px-2 py-1 rounded-xl bg-black/90 border border-zinc-700/80 shadow-lg font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => safariCycleTargetRef.current?.(-1)}
                  className="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold cursor-pointer active:scale-95"
                  title="Prev"
                >
                  ←
                </button>
                <div className="px-1.5 min-w-0 max-w-[165px] sm:max-w-[220px] truncate">
                  {safariTargetInfo ? (
                    <span className="text-zinc-100 font-bold">
                      {safariTargetInfo.name}
                      <span className="text-zinc-400 font-normal ml-1">• {safariTargetInfo.sublabel}</span>
                      {safariTargetInfo.isDead && (
                        <span className="text-red-400 ml-1">☠</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-zinc-400">{t(lang, 'safariSelectHint')}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => safariCycleTargetRef.current?.(1)}
                  className="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-bold cursor-pointer active:scale-95"
                  title="Next"
                >
                  →
                </button>
              </div>

              {safariTargetInfo && (
                <button
                  type="button"
                  disabled={safariTargetInfo.isDead}
                  onClick={() => safariTogglePossessRef.current?.()}
                  className={`px-2.5 py-1 rounded-xl border font-mono text-[10px] font-bold transition-all shadow-lg flex items-center gap-1 ${
                    safariTargetInfo.isDead
                      ? 'bg-zinc-900/80 border-zinc-800 text-zinc-500 cursor-not-allowed'
                      : safariPossessing
                      ? 'bg-amber-500 hover:bg-amber-400 border-amber-300 text-black cursor-pointer active:scale-95'
                      : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-black cursor-pointer active:scale-95'
                  }`}
                >
                  <Gamepad2 className="w-3 h-3" />
                  <span>
                    {safariTargetInfo.isDead
                      ? t(lang, 'safariDeadNoControl')
                      : safariPossessing
                      ? t(lang, 'safariReleaseControl')
                      : t(lang, 'safariTakeControl')}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* ON-CANVAS QUICK CONTROLS (SAFARI COMPACT LIVE ROOM MINI-MAP) */}
          {safariMode && (
          <div className="absolute top-2.5 right-2.5 z-30 flex flex-col items-end gap-1.5 pointer-events-none select-none">
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={() => setShowHudMiniMap(prev => !prev)}
                className={`px-2 py-1.5 rounded-lg border transition-all cursor-pointer active:scale-95 flex items-center gap-1 text-[10px] font-mono shadow-lg ${
                  showHudMiniMap
                    ? 'bg-emerald-950/90 border-emerald-500/60 text-emerald-200'
                    : 'bg-black/80 hover:bg-black/95 border-white/20 text-zinc-300'
                }`}
                title={showHudMiniMap ? t(lang, 'hudMiniMapHide') : t(lang, 'hudMiniMapShow')}
              >
                <MapIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline font-bold">
                  {activeSafariMapNodes[currentLocation.id]?.code || 'MAP'}
                </span>
              </button>
            </div>

            {safariMode && showHudMiniMap && (() => {
              const curSnap = safariWorldSnapshot[currentLocation.id];
              const curLizards = curSnap?.lizards || [];
              const curSlugcats = curSnap?.slugcats || [];
              const curItems = curSnap?.items || [];
              const roomCode = activeSafariMapNodes[currentLocation.id]?.code || currentLocation.name.split(' (')[0];
              const liveLizCount = curLizards.filter(l => !l.dead).length;
              const liveSlugCount = curSlugcats.filter(s => !s.dead).length;
              return (
                <div className="pointer-events-auto rounded-xl bg-black/90 border border-emerald-500/50 shadow-2xl overflow-hidden transition-all w-[132px] sm:w-[176px]">
                  <div className="px-2 py-0.5 bg-zinc-950/90 border-b border-zinc-800/80 flex items-center justify-between gap-1 font-mono text-[9px]">
                    <span className="font-bold truncate text-emerald-300">
                      {roomCode}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {liveSlugCount > 0 && (
                        <span className="flex items-center gap-0.5 text-yellow-300 font-bold" title={t(lang, 'safariLegendSlugcat')}>
                          <span className="w-1.5 h-1.5 rounded-full bg-yellow-300 inline-block" />
                          {liveSlugCount}
                        </span>
                      )}
                      {liveLizCount > 0 && (
                        <span className="flex items-center gap-0.5 text-pink-400 font-bold" title={t(lang, 'safariLegendLizard')}>
                          <span className="w-1.5 h-1.5 rounded-full bg-pink-500 inline-block" />
                          {liveLizCount}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMapOverlay(false);
                      setInspectedRoomId(currentLocation.id);
                      setWorldMapTab(customLocation ? 'room' : 'world');
                      setShowSafariWorldMap(true);
                    }}
                    className="block w-full p-1 cursor-pointer hover:bg-zinc-900/60 transition-colors"
                    title={t(lang, 'safariWorldMapTitle')}
                  >
                    <div
                      className="w-full max-h-[86px] sm:max-h-[108px] flex items-center justify-center"
                      style={{
                        aspectRatio: `${currentLocation.width || 1000} / ${currentLocation.height || 580}`,
                      }}
                    >
                      <RoomMiniMapSvg
                        location={currentLocation}
                        lizards={curLizards}
                        slugcats={curSlugcats}
                        items={curItems}
                        cameraBox={hudCameraBox}
                        selectedTargetId={safariSelected?.id ?? null}
                        variant="compact"
                        className="w-full h-full rounded"
                      />
                    </div>
                  </button>
                </div>
              );
            })()}
          </div>
          )}

          {/* GAME SCREEN HUD OVERLAY: top-left compact when mobile/touch controls active, classic bottom-left on desktop */}
          {isNewYearArena && (
          <div className={`absolute z-30 flex items-center gap-2 pointer-events-none select-none font-mono filter drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] ${
            viewportLayout.isMobile || showTouchControls
              ? 'top-2 left-2'
              : 'bottom-4 left-4 gap-3'
          }`}>
            <div className={`flex items-center gap-1.5 bg-slate-950/65 border border-sky-500/40 rounded-lg text-sky-100 ${
              viewportLayout.isMobile || showTouchControls ? 'px-2 py-1' : 'px-2.5 py-1.5 gap-2'
            }`}>
              <Snowflake className="w-3.5 h-3.5 text-sky-300 shrink-0" />
              <span className="text-xs sm:text-sm font-black text-white leading-none">∞</span>
              <span className="hidden sm:inline text-[10px] uppercase tracking-wider text-sky-300 font-bold">
                {t(lang, 'infiniteCycleBadge')}
              </span>
            </div>
            <div className={`flex items-center gap-2 bg-slate-950/65 border border-slate-700/70 rounded-lg text-slate-200 tabular-nums ${
              viewportLayout.isMobile || showTouchControls ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px] gap-2.5'
            }`}>
              <span className="font-bold text-emerald-300">
                {t(lang, 'killsLabel')}: {newYearScore.kills}
              </span>
              <span className="text-slate-600">·</span>
              <span className="font-bold text-rose-300">
                {t(lang, 'deathsLabel')}: {newYearScore.falls}
              </span>
            </div>
          </div>
          )}

          {!safariMode && !isNewYearArena && (() => {
            const compactHud = viewportLayout.isMobile || showTouchControls;
            return (
              <div className={`absolute z-30 flex items-center pointer-events-none select-none ${
                compactHud
                  ? 'top-2 left-2 gap-2 px-2 py-1 rounded-xl bg-black/45 border border-white/10'
                  : 'bottom-4 left-4 gap-3.5'
              }`}>
                <div
                  className={`relative flex items-center justify-center filter drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] ${
                    compactHud ? 'w-9 h-9' : 'w-14 h-14'
                  }`}
                  title={`${getKarmaLabel(playerSave.karma, lang)} (${playerSave.karma}/${MAX_KARMA}) • ${Math.floor(cycleSecondsLeft / 60)}m ${cycleSecondsLeft % 60}s`}
                >
                  <svg className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 60 60" fill="none">
                    <circle cx="30" cy="30" r="28" fill="rgba(0,0,0,0.62)" />

                    {/* 10 Clockwise Cycle Dots around Karma */}
                    {Array.from({ length: 10 }).map((_, i) => {
                      const fraction = Math.max(0, cycleSecondsLeft / cycleTotalDuration);
                      const activePips = fraction * 10;

                      let dotRadius = 0;
                      let dotOpacity = 0;
                      if (activePips >= i + 1) {
                        dotRadius = 2.3;
                        dotOpacity = 0.95;
                      } else if (activePips > i && activePips < i + 1) {
                        const portion = activePips - i;
                        dotRadius = 2.3 * portion;
                        dotOpacity = portion;
                      }

                      if (dotRadius <= 0.2) return null;

                      const angle = -Math.PI / 2 + (i / 10) * (2 * Math.PI);
                      const R = 24.5;
                      const dotX = 30 + R * Math.cos(angle);
                      const dotY = 30 + R * Math.sin(angle);

                      return (
                        <circle
                          key={i}
                          cx={dotX}
                          cy={dotY}
                          r={dotRadius}
                          fill="#ffffff"
                          opacity={dotOpacity}
                        />
                      );
                    })}

                    {cycleSecondsLeft <= 0 && (
                      <circle cx="30" cy="30" r="28" stroke="#ef4444" strokeWidth="1.8" className="animate-pulse" />
                    )}
                  </svg>

                  <KarmaSymbol
                    karma={playerSave.karma}
                    size={compactHud ? 22 : 34}
                    isDanger={cycleSecondsLeft <= 0}
                    className="relative z-10"
                  />
                </div>

                {/* Rain World Food Pips: Required + Divider + Extra */}
                <div className={`flex items-center filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] ${compactHud ? 'gap-1' : 'gap-1.5'}`}>
                  {/* Required Food Pips */}
                  <div className={`flex items-center ${compactHud ? 'gap-1' : 'gap-1.5'}`}>
                    {Array.from({ length: charConfig.requiredFood }).map((_, i) => {
                      const isFilled = i < foodCount;
                      const isJustFilled = i === justFilledIndex;

                      return (
                        <div
                          key={`req-${i}`}
                          className={`relative flex items-center justify-center ${compactHud ? 'w-3 h-3' : 'w-5 h-5'}`}
                          title={`Обов'язкова ячейка їжі ${i + 1} / ${charConfig.requiredFood} (потрібна для виживання)`}
                        >
                          {isFilled ? (
                            <motion.div 
                              initial={isJustFilled ? { scale: 0.3 } : false}
                              animate={{ scale: 1 }}
                              transition={{ type: 'spring', stiffness: 350, damping: 15 }}
                              className={`${compactHud ? 'w-3 h-3' : 'w-4.5 h-4.5'} rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)]`} 
                            />
                          ) : (
                            <div className={`${compactHud ? 'w-3 h-3 border-[1.5px]' : 'w-4.5 h-4.5 border-2'} rounded-full border-white/80 bg-black/40`} />
                          )}

                          {isJustFilled && (
                            <>
                              <motion.div
                                initial={{ scale: 1, opacity: 1 }}
                                animate={{ scale: 3.0, opacity: 0 }}
                                transition={{ duration: 0.65, ease: "easeOut" }}
                                className="absolute inset-0 rounded-full border-2 border-white pointer-events-none"
                              />
                              <motion.div
                                initial={{ scale: 0.8, opacity: 0.85 }}
                                animate={{ scale: 2.0, opacity: 0 }}
                                transition={{ duration: 0.5, ease: "easeOut" }}
                                className="absolute inset-0 rounded-full bg-white/50 pointer-events-none"
                              />
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Pip Divider Bar */}
                  <div className={`w-[2px] bg-white/40 rounded-full mx-0.5 ${compactHud ? 'h-3' : 'h-5'}`} />

                  {/* Extra Surplus Food Pips */}
                  <div className={`flex items-center ${compactHud ? 'gap-1' : 'gap-1.5'}`}>
                    {Array.from({ length: charConfig.extraFood }).map((_, idx) => {
                      const pipIndex = charConfig.requiredFood + idx;
                      const isFilled = pipIndex < foodCount;
                      const isJustFilled = pipIndex === justFilledIndex;

                      return (
                        <div
                          key={`extra-${pipIndex}`}
                          className={`relative flex items-center justify-center ${compactHud ? 'w-2.5 h-2.5' : 'w-4 h-4'}`}
                          title={`Додаткова ячейка їжі ${idx + 1} / ${charConfig.extraFood} (зберігається на наступний цикл)`}
                        >
                          {isFilled ? (
                            <motion.div 
                              initial={isJustFilled ? { scale: 0.3 } : false}
                              animate={{ scale: 1 }}
                              transition={{ type: 'spring', stiffness: 350, damping: 15 }}
                              className={`${compactHud ? 'w-2.5 h-2.5' : 'w-4 h-4'} rounded-full bg-sky-300 shadow-[0_0_10px_rgba(56,189,248,0.95)]`} 
                            />
                          ) : (
                            <div className={`${compactHud ? 'w-2.5 h-2.5 border-[1.5px]' : 'w-4 h-4 border-2'} rounded-full border-sky-400/60 bg-sky-950/30`} />
                          )}

                          {isJustFilled && (
                            <motion.div
                              initial={{ scale: 1, opacity: 1 }}
                              animate={{ scale: 3.0, opacity: 0 }}
                              transition={{ duration: 0.65, ease: "easeOut" }}
                              className="absolute inset-0 rounded-full border-2 border-sky-300 pointer-events-none"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Snow Valley Cold / Warmth Indicator */}
                {activeRegion === 'SD' && (
                  <div
                    className={`flex items-center gap-1 rounded-lg border font-mono filter drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
                      compactHud ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 gap-1.5 text-[11px]'
                    } ${
                      playerWarmth <= 25
                        ? 'border-cyan-400/80 bg-cyan-950/85 text-cyan-200 animate-pulse'
                        : playerWarmth < 55
                        ? 'border-sky-500/50 bg-slate-950/85 text-sky-200'
                        : 'border-amber-500/45 bg-zinc-950/80 text-amber-200'
                    }`}
                    title={`${t(lang, 'warmthLabel')}: ${playerWarmth}%`}
                  >
                    {playerWarmth >= 55 ? (
                      <Flame className="w-3 h-3 text-orange-400 shrink-0" />
                    ) : (
                      <Snowflake className="w-3 h-3 text-cyan-300 shrink-0" />
                    )}
                    <div className={`${compactHud ? 'w-8' : 'w-14'} h-1.5 rounded-full bg-zinc-900 overflow-hidden border border-white/10`}>
                      <div
                        className={`h-full transition-all duration-200 ${
                          playerWarmth <= 25
                            ? 'bg-cyan-400'
                            : playerWarmth < 55
                            ? 'bg-sky-400'
                            : 'bg-gradient-to-r from-orange-500 to-amber-300'
                        }`}
                        style={{ width: `${Math.max(0, Math.min(100, playerWarmth))}%` }}
                      />
                    </div>
                    <span className="font-bold tabular-nums">{playerWarmth}%</span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* HOLOGRAPHIC ROOM MAP OVERLAY */}
          <AnimatePresence>
            {showMapOverlay && (() => {
              const curSnap = safariWorldSnapshot[currentLocation.id];
              const curLizards = curSnap?.lizards || telemetry.roomLizards.map(l => ({ id: l.id, x: l.x, y: l.y }));
              const curSlugcats = curSnap?.slugcats || [{
                id: 'local',
                name: charConfig.name,
                characterId,
                x: telemetry.x,
                y: telemetry.y,
                isPlayer: true,
              }];
              const curItems = curSnap?.items || [];
              return (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-2 sm:inset-4 z-40 bg-black/94 backdrop-blur-md rounded-2xl border-2 border-amber-600/60 p-3 sm:p-5 flex flex-col justify-between shadow-2xl font-mono select-none"
                >
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full border border-amber-400 bg-amber-950/50 flex items-center justify-center">
                        <Compass className="w-3.5 h-3.5 text-amber-400" />
                      </div>
                      <div>
                        <h3 className="text-xs sm:text-sm font-bold text-amber-400 tracking-wider">
                          {currentLocation.name.toUpperCase()} // {currentLocation.region}
                        </h3>
                        <p className="text-[9px] text-zinc-400">
                          Платформи, шести, труби, слимакокоти, ящери та предмети
                        </p>
                      </div>
                    </div>

                    <button
                      onClick={() => setShowMapOverlay(false)}
                      className="p-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="relative flex-1 w-full my-2 bg-zinc-950/80 rounded-xl border border-zinc-800 overflow-hidden flex items-center justify-center p-2">
                    <RoomMiniMapSvg
                      location={currentLocation}
                      lizards={curLizards}
                      slugcats={curSlugcats}
                      items={curItems}
                      cameraBox={hudCameraBox}
                      selectedTargetId={safariSelected?.id ?? null}
                      variant="detailed"
                      className="w-full h-full object-contain"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800 text-[10px] text-zinc-400">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="flex items-center gap-1 text-amber-300">
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                        Слимакокотів: {curSlugcats.length}
                      </span>
                      <span className="flex items-center gap-1 text-pink-300">
                        <span className="w-2.5 h-2.5 rounded-full bg-pink-500 inline-block" />
                        Ящерів: {curLizards.length}
                      </span>
                      <span className="flex items-center gap-1 text-sky-300">
                        <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block shadow-sm" />
                        Ягід: {curItems.filter(i => i.type === 'berry').length}
                      </span>
                    </div>

                    <button
                      onClick={() => setShowMapOverlay(false)}
                      className="px-3 py-1 rounded bg-amber-600 hover:bg-amber-500 text-black font-bold text-[9px] cursor-pointer"
                    >
                      ЗАКРИТИ [X]
                    </button>
                  </div>
                </motion.div>
              );
            })()}
          </AnimatePresence>

          {/* NEW YEAR ARENA RESPAWN COUNTDOWN */}
          <AnimatePresence>
            {isNewYearArena && playerRespawnLeft !== null && (
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.15 }}
                className="absolute top-3 left-1/2 -translate-x-1/2 z-40 bg-slate-950/90 border border-sky-500/60 text-sky-100 px-3.5 py-1.5 rounded-xl shadow-2xl flex items-center gap-2 font-mono text-[11px] sm:text-xs"
              >
                <Snowflake className="w-3.5 h-3.5 text-sky-300 animate-spin shrink-0" />
                <span className="font-bold tracking-wider uppercase text-sky-200 whitespace-nowrap">
                  {t(lang, 'respawningIn')} {playerRespawnLeft.toFixed(1)}s
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* DEAD STATE NOTIFICATION BAR */}
          <AnimatePresence>
            {isDead && !isNewYearArena && (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 16 }}
                transition={{ duration: 0.2 }}
                className={`absolute inset-x-3 sm:max-w-xl sm:mx-auto z-40 bg-black/90 border border-zinc-800 text-zinc-300 px-3.5 py-2 rounded-xl shadow-2xl flex items-center justify-between gap-2 font-mono text-xs ${
                  showTouchControls && viewportLayout.isMobile ? 'bottom-32' : 'bottom-3 sm:bottom-4'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Skull className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  <span className="truncate text-zinc-300 text-[11px] sm:text-xs">
                    {isMultiplayerActive 
                      ? t(lang, 'deadMulti')
                      : t(lang, 'deadSingle')}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* SPECTATOR MODE HUD - For sleeping/hibernated or fallen multiplayer observer */}
          <AnimatePresence>
            {(isSpectating || (isDead && isMultiplayerActive && !isNewYearArena)) && !cycleEndOverlay && (
              <motion.div
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="absolute top-3 inset-x-3 sm:max-w-xl sm:mx-auto z-40 bg-black/95 border border-sky-800 text-zinc-200 px-4 py-2.5 rounded-2xl shadow-2xl flex items-center justify-between gap-3 font-mono text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`w-2.5 h-2.5 rounded-full animate-ping shrink-0 ${isDead ? 'bg-red-400' : 'bg-sky-400'}`} />
                  <div className="truncate text-left">
                    <span className={`text-[10px] uppercase tracking-widest block font-bold ${isDead ? 'text-red-400' : 'text-sky-400'}`}>
                      {t(lang, 'spectatorTitle')}
                    </span>
                    <span className="text-[11px] text-zinc-300 font-semibold truncate block">
                      {spectatedPeerId && webRTCManager.remotePlayers.get(spectatedPeerId)
                        ? `${webRTCManager.remotePlayers.get(spectatedPeerId)?.name} (${webRTCManager.remotePlayers.get(spectatedPeerId)?.room})`
                        : t(lang, 'spectatorSleepingAll')}
                    </span>
                  </div>
                </div>

                {/* Player cycle buttons */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => {
                      const living = Array.from(webRTCManager.remotePlayers.values()).filter(p => p.state !== 'dead');
                      if (living.length === 0) return;
                      const curIdx = living.findIndex(p => p.id === spectatedPeerId);
                      const prevIdx = (curIdx - 1 + living.length) % living.length;
                      setSpectatedPeerId(living[prevIdx].id);
                    }}
                    className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-sky-300 font-bold text-[10px] cursor-pointer"
                    title="Попередній гравець"
                  >
                    ←
                  </button>
                  <button
                    onClick={() => {
                      const living = Array.from(webRTCManager.remotePlayers.values()).filter(p => p.state !== 'dead');
                      if (living.length === 0) return;
                      const curIdx = living.findIndex(p => p.id === spectatedPeerId);
                      const nextIdx = (curIdx + 1) % living.length;
                      setSpectatedPeerId(living[nextIdx].id);
                    }}
                    className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-sky-300 font-bold text-[10px] cursor-pointer"
                    title="Наступний гравець"
                  >
                    →
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>


        </div>
      </div>

      {/* ERGONOMIC DUAL-PAD SCREEN CONTROLS OVERLAY (RAISED OFF BOTTOM EDGE, TRANSLUCENT FOR FULL WORLD VISIBILITY) */}
      <AnimatePresence>
        {showTouchControls && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.15 }}
            style={{
              touchAction: 'none',
              bottom: viewportLayout.isMobile
                ? !viewportLayout.isLandscape
                  ? 'max(2.75rem, calc(env(safe-area-inset-bottom, 0px) + 2rem))'
                  : 'max(1.1rem, calc(env(safe-area-inset-bottom, 0px) + 0.85rem))'
                : '1rem',
            }}
            className="absolute inset-x-0 w-full max-w-6xl mx-auto flex items-end justify-between gap-2 sm:gap-4 px-3 sm:px-6 z-40 select-none pointer-events-none touch-none"
          >
            {/* LEFT COMPARTMENT: THUMB HORIZONTAL PAD */}
            <div 
              style={{ touchAction: 'none' }}
              className="flex items-center gap-2 sm:gap-2.5 shrink-0 pointer-events-auto touch-none select-none"
            >
              {/* MOVE LEFT BUTTON */}
              <button
                id="touch-ctrl-left"
                type="button"
                style={{ touchAction: 'none' }}
                {...getContinuousTouchHandlers('left')}
                className={`${
                  buttonScale === 'large' 
                    ? 'w-[70px] h-[64px] sm:w-[78px] sm:h-[72px]' 
                    : 'w-[54px] h-[50px]'
                } rounded-2xl border flex flex-col items-center justify-center text-white select-none shadow-lg cursor-pointer transition-all duration-75 touch-none backdrop-blur-[2px] ${
                  controls.left
                    ? 'bg-amber-500/45 border-amber-300 scale-95 shadow-[0_0_18px_rgba(245,158,11,0.5)]'
                    : 'bg-zinc-950/42 hover:bg-zinc-900/55 border-white/25 hover:border-amber-400/75'
                } ${!safariMode && telemetry.state !== 'normal' ? 'opacity-40' : ''}`}
                title="Рух вліво (A / ←)"
              >
                <span className={`${buttonScale === 'large' ? 'text-3xl' : 'text-2xl'} font-black leading-none`}>←</span>
                <span className="text-[8px] font-mono font-bold text-zinc-200/85 mt-0.5">ВЛІВО</span>
              </button>

              {/* MOVE RIGHT BUTTON */}
              <button
                id="touch-ctrl-right"
                type="button"
                style={{ touchAction: 'none' }}
                {...getContinuousTouchHandlers('right')}
                className={`${
                  buttonScale === 'large' 
                    ? 'w-[70px] h-[64px] sm:w-[78px] sm:h-[72px]' 
                    : 'w-[54px] h-[50px]'
                } rounded-2xl border flex flex-col items-center justify-center text-white select-none shadow-lg cursor-pointer transition-all duration-75 touch-none backdrop-blur-[2px] ${
                  controls.right
                    ? 'bg-amber-500/45 border-amber-300 scale-95 shadow-[0_0_18px_rgba(245,158,11,0.5)]'
                    : 'bg-zinc-950/42 hover:bg-zinc-900/55 border-white/25 hover:border-amber-400/75'
                } ${!safariMode && telemetry.state !== 'normal' ? 'opacity-40' : ''}`}
                title="Рух вправо (D / →)"
              >
                <span className={`${buttonScale === 'large' ? 'text-3xl' : 'text-2xl'} font-black leading-none`}>→</span>
                <span className="text-[8px] font-mono font-bold text-zinc-200/85 mt-0.5">ВПРАВО</span>
              </button>
            </div>

            {/* RIGHT COMPARTMENT: CONTEXTUAL STRIP + COMPACT 2-TIER ACTION PAD */}
            <div className="relative flex flex-col items-end gap-1.5 min-w-0 shrink-0 pointer-events-none">
              {/* CONTEXTUAL ROW (EAT / PIGGYBACK) */}
              {((!safariMode && (heldItemType === 'berry' || heldItemType === 'batfly' || telemetry.heldItem === 'berry' || telemetry.heldItem === 'batfly' || carriedPlayerId || nearbyPickupCandidate)) ||
                (safariMode && safariPossessing && safariSelected?.type === 'slugcat' && (safariTargetInfo?.heldItem === 'berry' || safariTargetInfo?.heldItem === 'batfly'))) && (
                <div
                  style={{ touchAction: 'none' }}
                  className="flex items-center justify-end gap-1.5 pointer-events-auto touch-none"
                >
                  {((!safariMode && (heldItemType === 'berry' || heldItemType === 'batfly' || telemetry.heldItem === 'berry' || telemetry.heldItem === 'batfly')) ||
                    (safariMode && safariPossessing && safariSelected?.type === 'slugcat' && (safariTargetInfo?.heldItem === 'berry' || safariTargetInfo?.heldItem === 'batfly'))) && (
                    <button
                      id="touch-ctrl-eat"
                      type="button"
                      style={{ touchAction: 'none' }}
                      {...getActionTouchHandlers(triggerEatRef)}
                      className={`h-9 sm:h-11 px-2.5 sm:px-3.5 rounded-xl border flex items-center gap-1.5 font-mono font-bold active:scale-90 select-none shadow-lg cursor-pointer transition-all touch-none backdrop-blur-[2px] ${
                        isEating 
                          ? 'bg-amber-400/90 text-black border-amber-200 animate-pulse shadow-[0_0_16px_rgba(245,158,11,0.8)]' 
                          : 'bg-sky-950/75 hover:bg-sky-900/85 border-sky-400/80 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.35)]'
                      } ${!safariMode && telemetry.state !== 'normal' ? 'opacity-40' : ''}`}
                      title="З'їсти ягоду або муху-кажана (заповнює 1 ячейку їжі)"
                    >
                      <div className="w-3 h-3 rounded-full border-2 border-current flex items-center justify-center shrink-0">
                        <div className="w-1 h-1 rounded-full bg-current" />
                      </div>
                      <span className="text-[10px] sm:text-xs tracking-tight whitespace-nowrap">
                        {isEating ? 'ЇСТЬ...' : 'ЇСТИ'}
                      </span>
                    </button>
                  )}

                  {!safariMode && (carriedPlayerId || nearbyPickupCandidate) && (
                    <button
                      id="touch-ctrl-piggyback"
                      type="button"
                      style={{ touchAction: 'none' }}
                      {...getActionTouchHandlers(triggerPiggybackRef)}
                      className={`h-9 sm:h-11 px-2.5 sm:px-3.5 rounded-xl border flex items-center gap-1.5 font-mono font-bold active:scale-90 select-none shadow-lg cursor-pointer transition-all touch-none backdrop-blur-[2px] ${
                        carriedPlayerId
                          ? 'bg-purple-950/80 border-purple-400 text-purple-100 animate-pulse shadow-[0_0_14px_rgba(168,85,247,0.4)]'
                          : 'bg-indigo-950/75 hover:bg-indigo-900/85 border-indigo-400/80 text-indigo-100 shadow-[0_0_12px_rgba(129,140,248,0.3)]'
                      }`}
                      title={carriedPlayerId ? 'Скинути гравця зі спини (G)' : 'Взяти гравця на спину (G)'}
                    >
                      <User className="w-3.5 h-3.5 shrink-0" />
                      <span className="text-[10px] sm:text-xs tracking-tight whitespace-nowrap">
                        {carriedPlayerId ? 'СКИНУТИ' : 'НА СПИНУ'}
                      </span>
                    </button>
                  )}
                </div>
              )}

              {/* CORE 2-TIER ACTION CLUSTER (NO OPAQUE TRAY BOX) */}
              <div 
                style={{ touchAction: 'none' }}
                className="flex flex-col items-end gap-1.5 sm:gap-2 pointer-events-auto touch-none select-none"
              >
                {/* UPPER TIER: GRAB/BITE, THROW, CLIMB UP */}
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {/* ITEM GRAB / DROP / BITE BUTTON */}
                  <button
                    id="touch-ctrl-grab"
                    type="button"
                    style={{ touchAction: 'none' }}
                    {...getActionTouchHandlers(triggerGrabRef)}
                    className={`${
                      buttonScale === 'large'
                        ? 'w-[62px] h-[56px] sm:w-[68px] sm:h-[60px]'
                        : 'w-[46px] h-[44px]'
                    } rounded-xl sm:rounded-2xl border flex flex-col items-center justify-center font-mono font-bold active:scale-90 select-none shadow-lg cursor-pointer transition-all touch-none backdrop-blur-[2px] ${
                      safariMode && safariPossessing && safariSelected?.type === 'lizard'
                        ? 'bg-pink-950/70 border-pink-400 text-pink-100 shadow-[0_0_12px_rgba(236,72,153,0.4)]'
                        : ((!safariMode && (heldItemType || telemetry.heldItem)) || (safariMode && safariPossessing && safariTargetInfo?.heldItem))
                        ? 'bg-amber-950/65 border-amber-400/85 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.3)]' 
                        : 'bg-zinc-950/42 hover:bg-zinc-900/55 border-cyan-400/55 text-cyan-200'
                    } ${!safariMode && telemetry.state !== 'normal' ? 'opacity-40' : ''}`}
                    title={safariMode && safariPossessing && safariSelected?.type === 'lizard' ? t(lang, 'safariBiteHint') : 'Підібрати / Покласти (Z або E)'}
                  >
                    <CircleDot className="w-3.5 h-3.5 sm:w-4 sm:h-4 mb-0.5" />
                    <span className="text-[7px] sm:text-[9px] tracking-tight leading-none">
                      {safariMode && safariPossessing && safariSelected?.type === 'lizard'
                        ? 'УКУС'
                        : ((!safariMode && (heldItemType || telemetry.heldItem)) || (safariMode && safariPossessing && safariTargetInfo?.heldItem))
                        ? 'ПОКЛАСТ'
                        : 'ВЗЯТИ'}
                    </span>
                  </button>

                  {/* ITEM THROW BUTTON */}
                  <button
                    id="touch-ctrl-throw"
                    type="button"
                    style={{ touchAction: 'none' }}
                    {...getActionTouchHandlers(triggerThrowRef)}
                    className={`${
                      buttonScale === 'large'
                        ? 'w-[62px] h-[56px] sm:w-[68px] sm:h-[60px]'
                        : 'w-[46px] h-[44px]'
                    } rounded-xl sm:rounded-2xl border flex flex-col items-center justify-center font-mono font-bold active:scale-90 select-none shadow-lg cursor-pointer transition-all touch-none backdrop-blur-[2px] ${
                      ((!safariMode && (heldItemType || telemetry.heldItem)) || (safariMode && safariPossessing && safariTargetInfo?.heldItem))
                        ? 'bg-red-950/70 border-red-400 text-red-200 animate-pulse shadow-[0_0_14px_rgba(239,68,68,0.5)]' 
                        : 'bg-zinc-950/30 border-white/15 text-zinc-400 opacity-50'
                    }`}
                    title="Кинути предмет (X або Q)"
                  >
                    <Crosshair className="w-3.5 h-3.5 sm:w-4 sm:h-4 mb-0.5 text-red-400" />
                    <span className="text-[7px] sm:text-[9px] tracking-wider text-red-200 leading-none">КИД</span>
                  </button>

                  {/* CLIMB UP BUTTON */}
                  <button
                    id="touch-ctrl-up"
                    type="button"
                    style={{ touchAction: 'none' }}
                    {...getContinuousTouchHandlers('up')}
                    className={`${
                      buttonScale === 'large'
                        ? 'w-[62px] h-[56px] sm:w-[68px] sm:h-[60px]'
                        : 'w-[46px] h-[44px]'
                    } rounded-xl sm:rounded-2xl border flex flex-col items-center justify-center text-white select-none shadow-lg cursor-pointer transition-all duration-75 touch-none backdrop-blur-[2px] ${
                      controls.up
                        ? 'bg-amber-500/45 border-amber-300 scale-95 shadow-[0_0_15px_rgba(245,158,11,0.5)]'
                        : 'bg-zinc-950/42 hover:bg-zinc-900/55 border-white/25 hover:border-amber-400/75'
                    } ${!safariMode && telemetry.state !== 'normal' ? 'opacity-40' : ''}`}
                    title="Піднятися вгору / Схопитися за шест (W / ↑)"
                  >
                    <span className={`${buttonScale === 'large' ? 'text-2xl' : 'text-lg'} font-black leading-none`}>↑</span>
                    <span className="text-[7px] sm:text-[9px] font-mono font-bold text-zinc-200/85">ВГОРУ</span>
                  </button>
                </div>

                {/* LOWER TIER: CLIMB DOWN / CROUCH + JUMP PAD */}
                <div className="flex items-center gap-1.5 sm:gap-2 w-full">
                  {/* CLIMB DOWN / CROUCH BUTTON */}
                  <button
                    id="touch-ctrl-down"
                    type="button"
                    style={{ touchAction: 'none' }}
                    {...getContinuousTouchHandlers('down')}
                    className={`${
                      buttonScale === 'large'
                        ? 'w-[62px] h-[56px] sm:w-[68px] sm:h-[60px]'
                        : 'w-[46px] h-[44px]'
                    } shrink-0 rounded-xl sm:rounded-2xl border flex flex-col items-center justify-center text-white select-none shadow-lg cursor-pointer transition-all duration-75 touch-none backdrop-blur-[2px] ${
                      controls.down
                        ? 'bg-amber-500/45 border-amber-300 scale-95 shadow-[0_0_15px_rgba(245,158,11,0.5)]'
                        : 'bg-zinc-950/42 hover:bg-zinc-900/55 border-white/25 hover:border-amber-400/75'
                    } ${!safariMode && telemetry.state !== 'normal' ? 'opacity-40' : ''}`}
                    title="Спуститися вниз / Присісти (S / ↓)"
                  >
                    <span className={`${buttonScale === 'large' ? 'text-2xl' : 'text-lg'} font-black leading-none`}>↓</span>
                    <span className="text-[7px] sm:text-[9px] font-mono font-bold text-zinc-200/85">ВНИЗ</span>
                  </button>

                  {/* PRIMARY JUMP ACTION BUTTON */}
                  <button
                    id="touch-ctrl-jump"
                    type="button"
                    style={{ touchAction: 'none' }}
                    {...getContinuousTouchHandlers('jump')}
                    className={`flex-1 ${
                      buttonScale === 'large'
                        ? 'h-[56px] sm:h-[60px] min-w-[8.25rem] sm:min-w-[9.25rem]'
                        : 'h-[44px] min-w-[6.1rem]'
                    } rounded-xl sm:rounded-2xl border flex items-center justify-center gap-1.5 select-none cursor-pointer transition-all duration-75 font-mono tracking-wider text-[11px] sm:text-sm font-bold touch-none backdrop-blur-[2px] ${
                      controls.jump
                        ? 'bg-amber-400/90 text-black border-amber-200 scale-95 shadow-[0_0_22px_rgba(245,158,11,0.8)]'
                        : 'bg-amber-950/55 hover:bg-amber-900/70 border-amber-400/75 text-amber-200 shadow-[0_0_14px_rgba(245,158,11,0.28)]'
                    } ${!safariMode && telemetry.state !== 'normal' ? 'opacity-40' : ''}`}
                    title="Стрибок (Пробіл або Z)"
                  >
                    <span className="text-sm sm:text-base leading-none">▲</span>
                    <span>ПРИЖОК</span>
                  </button>
                </div>
              </div>
            </div>

          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- DEDICATED SHELTER SLEEP BUTTON (TOUCH & DESKTOP) ---------------- */}
      <AnimatePresence>
        {!safariMode && (currentLocation.isShelterRoom || inShelterChamber) && !isHibernating && !isDead && !isSpectating && (() => {
          const hasReqFood = foodCount >= charConfig.requiredFood;
          const isRainingNow = cycleSecondsLeft <= 0 || stormActive;
          const isDangerSleep = !hasReqFood && isRainingNow;
          const isBlockedDry = !hasReqFood && !isRainingNow;
          return (
            <motion.div
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2 }}
              className={`absolute left-1/2 -translate-x-1/2 z-40 pointer-events-auto ${
                viewportLayout.isMobile ? 'top-11' : 'top-14 sm:top-16'
              }`}
            >
              <button
                type="button"
                style={{ touchAction: 'none' }}
                onMouseDown={() => { isHoldingSleepBtnRef.current = true; setIsHoldingSleepBtn(true); }}
                onMouseUp={() => { isHoldingSleepBtnRef.current = false; setIsHoldingSleepBtn(false); }}
                onMouseLeave={() => { isHoldingSleepBtnRef.current = false; setIsHoldingSleepBtn(false); }}
                onTouchStart={(e) => { e.preventDefault(); isHoldingSleepBtnRef.current = true; setIsHoldingSleepBtn(true); }}
                onTouchEnd={(e) => { e.preventDefault(); isHoldingSleepBtnRef.current = false; setIsHoldingSleepBtn(false); }}
                onTouchCancel={(e) => { e.preventDefault(); isHoldingSleepBtnRef.current = false; setIsHoldingSleepBtn(false); }}
                className={`relative group overflow-hidden px-3 py-1.5 sm:px-5 sm:py-2.5 rounded-xl sm:rounded-2xl border-2 flex items-center gap-2 sm:gap-3 font-mono font-bold shadow-2xl transition-all cursor-pointer select-none active:scale-95 ${
                  isDangerSleep
                    ? 'bg-red-950/90 border-red-500 text-red-100 shadow-[0_0_20px_rgba(239,68,68,0.5)]'
                    : isBlockedDry
                    ? 'bg-zinc-950/85 border-amber-600/70 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                    : (isHoldingSleepBtn || sleepProgress > 0)
                    ? 'bg-cyan-950/90 border-cyan-300 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.55)] scale-105'
                    : 'bg-zinc-950/85 hover:bg-zinc-900 border-cyan-500/80 text-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                }`}
                title={isDangerSleep ? 'Злива! Спроба заснути голодним убʼє слимакокота!' : isBlockedDry ? `Потрібно ${charConfig.requiredFood} обовʼязкових ячеєк їжі` : 'Затисніть кнопку для засинання та гібернації'}
              >
                {/* Progress background fill */}
                <div 
                  className={`absolute inset-0 bg-gradient-to-r transition-all pointer-events-none ${
                    isDangerSleep
                      ? 'from-red-700/50 via-red-500/60 to-red-400/70'
                      : 'from-cyan-600/40 via-cyan-400/50 to-cyan-300/60'
                  }`}
                  style={{ width: `${Math.round(sleepProgress * 100)}%` }} 
                />
                <span className="text-lg sm:text-2xl relative z-10">
                  {isDangerSleep ? '⚠️' : isBlockedDry ? '🔒' : (isHoldingSleepBtn || sleepProgress > 0 ? '💤' : '🛏️')}
                </span>
                <div className="flex flex-col text-left relative z-10">
                  <div className="flex items-center gap-1.5">
                    <span className={`text-[11px] sm:text-sm tracking-wider sm:tracking-widest font-black uppercase ${
                      isDangerSleep ? 'text-red-200' : isBlockedDry ? 'text-amber-300' : 'text-cyan-200'
                    }`}>
                      {isBlockedDry
                        ? `${t(lang, 'sleepNotEnoughFood')} (${foodCount}/${charConfig.requiredFood})`
                        : isDangerSleep
                        ? (sleepProgress > 0 ? `${t(lang, 'sleepDeathHunger')} ${Math.round(sleepProgress * 100)}%` : t(lang, 'sleepDangerStorm'))
                        : (sleepProgress > 0 ? `${t(lang, 'sleepSleeping')} ${Math.round(sleepProgress * 100)}%` : t(lang, 'sleepHoldPrompt'))}
                    </span>
                  </div>
                  <span className={`hidden sm:inline text-[9px] font-normal ${isDangerSleep ? 'text-red-300/90' : isBlockedDry ? 'text-amber-400/80' : 'text-cyan-300/80'}`}>
                    {isBlockedDry
                      ? `${foodCount} / ${charConfig.requiredFood}`
                      : isDangerSleep
                      ? t(lang, 'sleepDeathHunger')
                      : `[${formatKeyCode(settings.keybinds.jump, lang)} / ${formatKeyCode(settings.keybinds.moveDown, lang)}]`}
                  </span>
                </div>
              </button>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* ---------------- UPGRADED CYCLE END CINEMATIC OVERLAY (HIBERNATION OR DEATH) ---------------- */}
      <AnimatePresence>
        {cycleEndOverlay && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65 }}
            className="fixed inset-0 z-50 bg-[#050408]/95 backdrop-blur-md flex flex-col items-center justify-center p-5 text-center select-none overflow-hidden"
          >
            {/* Atmospheric radial chamber glow */}
            <div
              className={`absolute inset-0 pointer-events-none ${
                cycleEndOverlay.outcome === 'hibernation'
                  ? 'bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.16)_0%,rgba(14,165,233,0.08)_40%,black_80%)]'
                  : 'bg-[radial-gradient(circle_at_center,rgba(220,38,38,0.18)_0%,rgba(24,24,27,0.25)_45%,black_85%)]'
              }`}
            />

            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
              className={`relative z-10 max-w-md w-full rounded-3xl border p-6 sm:p-8 shadow-2xl flex flex-col items-center gap-5 ${
                cycleEndOverlay.outcome === 'hibernation'
                  ? 'border-amber-500/45 bg-zinc-950/90 shadow-[0_0_60px_rgba(245,158,11,0.18)]'
                  : 'border-red-700/50 bg-zinc-950/90 shadow-[0_0_60px_rgba(220,38,38,0.2)]'
              }`}
            >
              {/* Header badge */}
              <div className="space-y-1 font-mono">
                <div
                  className={`text-[10px] font-bold tracking-[0.28em] uppercase ${
                    cycleEndOverlay.outcome === 'hibernation' ? 'text-amber-400' : 'text-red-400'
                  }`}
                >
                  {cycleEndOverlay.outcome === 'hibernation'
                    ? `${t(lang, 'cycleCompleteTitle')} • #${cycleEndOverlay.cycleNumber}`
                    : `${t(lang, 'cycleFailedTitle')} • #${cycleEndOverlay.cycleNumber}`}
                </div>
                <h2 className="text-xl sm:text-2xl font-black tracking-wider text-white">
                  {getKarmaLabel(cycleEndOverlay.newKarma, lang)}
                </h2>
              </div>

              {/* Animated Karma Ladder + Central Emblem */}
              <div className="flex flex-col items-center gap-3 w-full">
                <motion.div
                  initial={{ scale: 0.72, rotate: -18 }}
                  animate={{ scale: [0.72, 1.1, 1], rotate: 0 }}
                  transition={{ duration: 1.0, ease: 'easeOut' }}
                  className={`relative w-32 h-32 sm:w-36 sm:h-36 rounded-full border-2 flex items-center justify-center ${
                    cycleEndOverlay.outcome === 'hibernation'
                      ? 'border-amber-300/90 bg-black/80 shadow-[0_0_45px_rgba(251,191,36,0.35)]'
                      : 'border-red-400/80 bg-black/80 shadow-[0_0_40px_rgba(248,113,113,0.3)]'
                  }`}
                >
                  <KarmaSymbol
                    karma={cycleEndOverlay.newKarma}
                    size={96}
                    isDanger={cycleEndOverlay.outcome === 'death'}
                    accentColor={cycleEndOverlay.outcome === 'hibernation' ? '#fde68a' : '#fca5a5'}
                  />
                </motion.div>

                {/* 1..10 Karma progression grid (2 rows of 5) */}
                <div className="grid grid-cols-5 gap-1.5 sm:gap-2 pt-1">
                  {Array.from({ length: MAX_KARMA }, (_, i) => i + 1).map((lvl) => {
                    const isCurrent = lvl === cycleEndOverlay.newKarma;
                    const isPrev = lvl === cycleEndOverlay.oldKarma && cycleEndOverlay.oldKarma !== cycleEndOverlay.newKarma;
                    const isHigherTier = lvl >= 6;
                    return (
                      <div
                        key={lvl}
                        className={`p-1.5 rounded-xl border flex items-center justify-center transition-all ${
                          isCurrent
                            ? cycleEndOverlay.outcome === 'hibernation'
                              ? 'border-amber-400 bg-amber-950/60 scale-110 shadow-md shadow-amber-500/20'
                              : 'border-red-400 bg-red-950/60 scale-110 shadow-md shadow-red-500/20'
                            : isPrev
                            ? 'border-zinc-600 bg-zinc-900/70 opacity-65'
                            : isHigherTier
                            ? 'border-amber-900/50 bg-black/50 opacity-45'
                            : 'border-zinc-800/70 bg-black/50 opacity-35'
                        }`}
                      >
                        <KarmaSymbol
                          karma={lvl}
                          size={22}
                          accentColor={
                            isCurrent
                              ? cycleEndOverlay.outcome === 'hibernation'
                                ? '#fbbf24'
                                : '#f87171'
                              : isHigherTier
                              ? '#fcd34d'
                              : '#a1a1aa'
                          }
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Karma delta pill */}
                <div
                  className={`text-xs font-mono font-bold tracking-wider px-3 py-1 rounded-full border ${
                    cycleEndOverlay.outcome === 'hibernation'
                      ? 'bg-amber-950/60 border-amber-500/50 text-amber-300'
                      : 'bg-red-950/60 border-red-500/50 text-red-300'
                  }`}
                >
                  {cycleEndOverlay.outcome === 'hibernation'
                    ? cycleEndOverlay.newKarma > cycleEndOverlay.oldKarma
                      ? `${t(lang, 'karmaUpgraded')} (${cycleEndOverlay.oldKarma} → ${cycleEndOverlay.newKarma})`
                      : `${t(lang, 'karmaMaxed')} (${MAX_KARMA} / ${MAX_KARMA})`
                    : cycleEndOverlay.newKarma < cycleEndOverlay.oldKarma
                    ? `${t(lang, 'karmaReduced')} (${cycleEndOverlay.oldKarma} → ${cycleEndOverlay.newKarma})`
                    : `${t(lang, 'karmaMinimal')} (1 / ${MAX_KARMA})`}
                </div>
              </div>

              {/* Cycle Details Grid */}
              <div className="w-full rounded-2xl border border-zinc-800/90 bg-black/60 p-3.5 space-y-2.5 text-xs font-mono text-left">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">{t(lang, 'shelterSavedLabel')}</span>
                  <span className="text-cyan-300 font-bold truncate">{cycleEndOverlay.shelterName}</span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">{t(lang, 'foodSummaryLabel')}</span>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: cycleEndOverlay.maxFood }).map((_, idx) => (
                      <span
                        key={idx}
                        className={`w-2.5 h-2.5 rounded-full border ${
                          idx < cycleEndOverlay.foodCount
                            ? 'bg-white border-white shadow-[0_0_5px_rgba(255,255,255,0.8)]'
                            : idx < cycleEndOverlay.requiredFood
                            ? 'border-zinc-400 bg-transparent'
                            : 'border-zinc-700 bg-transparent'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-400">{t(lang, 'pearlsStoredLabel')}</span>
                  <span className="text-pink-300 font-bold flex items-center gap-1.5">
                    {cycleEndOverlay.pearls.length > 0 ? (
                      <>
                        {cycleEndOverlay.pearls.slice(0, 6).map((p, idx) => {
                          const colors = ['#f8fafc', '#f472b6', '#22d3ee', '#fbbf24'];
                          return (
                            <span
                              key={p.id || idx}
                              className="inline-block w-2.5 h-2.5 rounded-full border border-white/40"
                              style={{ backgroundColor: colors[(p.pearlVariant ?? 0) % colors.length] }}
                            />
                          );
                        })}
                        <span>{cycleEndOverlay.pearls.length}</span>
                      </>
                    ) : (
                      <span className="text-zinc-500">0</span>
                    )}
                  </span>
                </div>

                {cycleEndOverlay.survivorNames.length > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-800/80">
                    <span className="text-emerald-400">{t(lang, 'survivorsLabel')}</span>
                    <span className="text-zinc-200 truncate">{cycleEndOverlay.survivorNames.join(', ')}</span>
                  </div>
                )}
                {cycleEndOverlay.fallenNames.length > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-red-400">{t(lang, 'fallenLabel')}</span>
                    <span className="text-zinc-400 truncate">{cycleEndOverlay.fallenNames.join(', ')}</span>
                  </div>
                )}
              </div>

              {/* Footer pulse */}
              <div className="flex items-center gap-2 text-[11px] font-mono text-zinc-400">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                <span>{t(lang, 'startingNewCycle')}</span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- SAFARI WORLD & ROOM MINI-MAP MODAL ---------------- */}
      <AnimatePresence>
        {safariMode && showSafariWorldMap && (() => {
          const targetRoomId = inspectedRoomId || currentLocation.id;
          const activeDetailLoc =
            targetRoomId === currentLocation.id
              ? currentLocation
              : getLocationById(targetRoomId) || currentLocation;
          const detailSnap = safariWorldSnapshot[activeDetailLoc.id];
          const detailLizards = detailSnap?.lizards || [];
          const detailSlugcats = detailSnap?.slugcats || [];
          const detailItems = detailSnap?.items || [];

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSafariWorldMap(false)}
              className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-5 select-none"
            >
              <motion.div
                initial={{ scale: 0.95, y: 12 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.95, y: 12 }}
                onClick={(e) => e.stopPropagation()}
                className={`w-full max-w-5xl bg-[#07090d] rounded-2xl p-3 sm:p-5 shadow-2xl flex flex-col gap-3 font-mono text-left max-h-[92vh] overflow-hidden border ${
                  safariMode ? 'border-emerald-500/45' : 'border-amber-500/45'
                }`}
              >
                {/* Header + View Switcher */}
                <div className="flex flex-wrap items-center justify-between border-b border-zinc-800/80 pb-2.5 gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                      safariMode ? 'bg-emerald-950/70 border-emerald-500/50' : 'bg-amber-950/70 border-amber-500/50'
                    }`}>
                      <Compass className={`w-4 h-4 ${safariMode ? 'text-emerald-400' : 'text-amber-400'}`} />
                    </div>
                    <div className="min-w-0">
                      <h2 className={`text-xs sm:text-sm font-bold tracking-wider truncate ${
                        safariMode ? 'text-emerald-300' : 'text-amber-300'
                      }`}>
                        {activeRegion === 'SD' ? t(lang, 'safariWorldMapTitleSd') : t(lang, 'safariWorldMapTitle')}
                      </h2>
                      <p className="text-[10px] text-zinc-400 font-sans truncate">
                        {safariMode ? t(lang, 'safariWorldMapDesc') : t(lang, 'worldMapNormalHint')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {safariMode && !customLocation && (() => {
                      const targetRegLocId = activeRegion === 'SD' ? 'outskirts-east-gate' : 'sd-entry';
                      const targetRegLoc = getLocationById(targetRegLocId);
                      if (!targetRegLoc) return null;
                      return (
                        <button
                          type="button"
                          onClick={() => safariSwitchRegionRef.current?.(targetRegLoc)}
                          className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-all flex items-center gap-1 ${
                            activeRegion === 'SD'
                              ? 'bg-amber-950/70 border-amber-500/60 text-amber-200 hover:bg-amber-900/80'
                              : 'bg-sky-950/70 border-sky-500/60 text-sky-200 hover:bg-sky-900/80'
                          }`}
                        >
                          {activeRegion === 'SU' && <Snowflake className="w-3 h-3" />}
                          <span>{activeRegion === 'SD' ? `← ${t(lang, 'regionSuBadge')}` : `${t(lang, 'regionSdBadge')} →`}</span>
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => setWorldMapTab('world')}
                      className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-all ${
                        worldMapTab === 'world'
                          ? safariMode
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {t(lang, 'worldMapTabWorld')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!inspectedRoomId) setInspectedRoomId(currentLocation.id);
                        setWorldMapTab('room');
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer transition-all ${
                        worldMapTab === 'room'
                          ? safariMode
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {t(lang, 'worldMapTabRoom')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSafariWorldMap(false)}
                      className="p-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {worldMapTab === 'world' ? (
                  <>
                    {/* Full World Graph with Miniature Room Platforms & Live Positions */}
                    <div className="relative flex-1 min-h-0 overflow-auto bg-[#040508] border border-zinc-800/80 rounded-xl">
                      <div className="relative w-full min-w-[780px] aspect-[1160/680]">
                        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 1160 680" preserveAspectRatio="none">
                          <defs>
                            <pattern id="safari-mini-grid" width="58" height="58" patternUnits="userSpaceOnUse">
                              <path d="M 58 0 L 0 0 0 58" fill="none" stroke="rgba(255,255,255,0.03)" strokeWidth="1" />
                            </pattern>
                          </defs>
                          <rect width="1160" height="680" fill="url(#safari-mini-grid)" />

                          {/* Room pipe connections */}
                          {safariMapEdges.map((edge) => {
                            const a = activeSafariMapNodes[edge.from];
                            const b = activeSafariMapNodes[edge.to];
                            if (!a || !b) return null;
                            const touchesCurrent = edge.from === currentLocation.id || edge.to === currentLocation.id;
                            return (
                              <line
                                key={edge.key}
                                x1={a.x}
                                y1={a.y}
                                x2={b.x}
                                y2={b.y}
                                stroke={
                                  touchesCurrent
                                    ? safariMode
                                      ? 'rgba(52,211,153,0.75)'
                                      : 'rgba(251,191,36,0.75)'
                                    : 'rgba(113,113,122,0.45)'
                                }
                                strokeWidth={touchesCurrent ? 2.5 : 1.5}
                                strokeDasharray={a.kind !== 'region' || b.kind !== 'region' ? '4 4' : undefined}
                              />
                            );
                          })}
                        </svg>

                        {/* Room Nodes Rendering Miniature Geometry & Live Entity Locations (Strictly Active Region) */}
                        {BUILTIN_LOCATIONS.map((loc) => {
                          const pos = activeSafariMapNodes[loc.id];
                          if (!pos) return null;
                          const isCurrent = loc.id === currentLocation.id;
                          const isInspected = loc.id === activeDetailLoc.id;
                          const snap = safariWorldSnapshot[loc.id];
                          const lizards = snap?.lizards || [];
                          const slugcats = snap?.slugcats || [];
                          const roomItems = snap?.items || [];
                          const hasCombat = lizards.some((l) => !l.dead && (l.hunting || l.grabbing));
                          const isSmall = pos.kind !== 'region';

                          return (
                            <button
                              key={loc.id}
                              type="button"
                              onClick={() => {
                                if (safariMode) {
                                  safariSwitchRoomRef.current?.(loc);
                                  setShowSafariWorldMap(false);
                                } else {
                                  setInspectedRoomId(loc.id);
                                  if (isInspected) {
                                    setWorldMapTab('room');
                                  }
                                }
                              }}
                              style={{
                                left: `${(pos.x / 1160) * 100}%`,
                                top: `${(pos.y / 680) * 100}%`,
                              }}
                              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-lg border transition-all cursor-pointer flex flex-col items-stretch p-1 gap-0.5 active:scale-95 ${
                                isSmall
                                  ? 'w-[74px] sm:w-[82px]'
                                  : pos.isHuge
                                  ? 'w-[164px] sm:w-[196px] ring-1 ring-amber-400/35'
                                  : 'w-[106px] sm:w-[122px]'
                              } ${
                                isCurrent
                                  ? safariMode
                                    ? 'bg-emerald-950/90 border-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.45)] z-20'
                                    : 'bg-amber-950/90 border-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.45)] z-20'
                                  : !safariMode && isInspected
                                  ? 'bg-zinc-900/95 border-sky-400 shadow-[0_0_14px_rgba(56,189,248,0.35)] z-20'
                                  : hasCombat
                                  ? 'bg-pink-950/60 border-pink-500/75 hover:border-pink-400 z-10'
                                  : pos.kind === 'shelter'
                                  ? 'bg-zinc-950/95 border-cyan-800/60 hover:border-cyan-400/80'
                                  : pos.kind === 'den'
                                  ? 'bg-zinc-950/95 border-pink-900/60 hover:border-pink-500/80'
                                  : pos.isHuge
                                  ? 'bg-zinc-900/95 border-amber-500/60 hover:border-amber-400 z-10'
                                  : 'bg-zinc-950/95 border-zinc-700/85 hover:border-zinc-400'
                              }`}
                              title={loc.name}
                            >
                              {/* Node Title Bar */}
                              <div className="flex items-center justify-between gap-1 px-0.5 leading-none">
                                <span className={`text-[8px] font-bold tracking-wider truncate ${
                                  isCurrent
                                    ? safariMode ? 'text-emerald-300' : 'text-amber-300'
                                    : pos.kind === 'shelter'
                                    ? 'text-cyan-300'
                                    : pos.kind === 'den'
                                    ? 'text-pink-300'
                                    : pos.isHuge
                                    ? 'text-amber-300'
                                    : 'text-zinc-200'
                                }`}>
                                  {pos.code}
                                </span>
                                <div className="flex items-center gap-1 shrink-0 text-[8px]">
                                  {slugcats.some(s => !s.dead) && (
                                    <span className="text-yellow-300 font-bold">
                                      ●{slugcats.filter(s => !s.dead).length}
                                    </span>
                                  )}
                                  {lizards.some(l => !l.dead) && (
                                    <span className="text-pink-400 font-bold">
                                      ◆{lizards.filter(l => !l.dead).length}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Miniature Room Platforms & Live Positions */}
                              <div className={`w-full rounded overflow-hidden bg-black/75 border border-zinc-800/70 ${
                                isSmall ? 'h-[36px] sm:h-[40px]' : pos.isHuge ? 'h-[58px] sm:h-[68px]' : 'h-[48px] sm:h-[54px]'
                              }`}>
                                <RoomMiniMapSvg
                                  location={loc}
                                  lizards={lizards}
                                  slugcats={slugcats}
                                  items={roomItems}
                                  cameraBox={isCurrent ? hudCameraBox : null}
                                  selectedTargetId={safariSelected?.id ?? null}
                                  variant="compact"
                                  className="w-full h-full"
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Inspected Room Quick Summary Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-zinc-950/90 border border-zinc-800/80 text-[10px]">
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span className="font-bold text-zinc-100 truncate">
                          {activeDetailLoc.name}
                        </span>
                        <span className="text-yellow-300">
                          Слимакокотів: {detailSlugcats.filter(s => !s.dead).length}
                        </span>
                        <span className="text-pink-400">
                          Ящерів: {detailLizards.filter(l => !l.dead).length}
                        </span>
                        <span className="text-sky-300">
                          Ягід: {detailItems.filter(i => i.type === 'berry').length}
                        </span>
                        <span className="text-amber-400">
                          Списів: {detailItems.filter(i => i.type === 'spear' || i.type === 'explosive_spear').length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setWorldMapTab('room')}
                        className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 font-bold cursor-pointer shrink-0"
                      >
                        {t(lang, 'worldMapTabRoom')} →
                      </button>
                    </div>
                  </>
                ) : (
                  /* Detailed Single Room Radar View */
                  <div className="relative flex-1 min-h-0 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-amber-300">{activeDetailLoc.name}</span>
                        <span className="text-zinc-500">({activeDetailLoc.width}×{activeDetailLoc.height})</span>
                        {activeDetailLoc.id === currentLocation.id && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 text-[9px] font-bold">
                            {t(lang, 'safariLegendActive')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {safariMode && activeDetailLoc.id !== currentLocation.id && (
                          <button
                            type="button"
                            onClick={() => {
                              safariSwitchRoomRef.current?.(activeDetailLoc);
                              setShowSafariWorldMap(false);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-black font-bold text-[10px] cursor-pointer"
                          >
                            Перейти камерою сюди
                          </button>
                        )}
                        {!customLocation && (
                          <button
                            type="button"
                            onClick={() => setWorldMapTab('world')}
                            className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-[10px] cursor-pointer"
                          >
                            ← {t(lang, 'mapInspectBack')}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="relative flex-1 min-h-[260px] bg-[#040508] border border-zinc-800 rounded-xl overflow-hidden p-2 flex items-center justify-center">
                      <RoomMiniMapSvg
                        location={activeDetailLoc}
                        lizards={detailLizards}
                        slugcats={detailSlugcats}
                        items={detailItems}
                        cameraBox={activeDetailLoc.id === currentLocation.id ? hudCameraBox : null}
                        selectedTargetId={safariSelected?.id ?? null}
                        variant="detailed"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  </div>
                )}

                {/* Legend Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-400 pt-1 border-t border-zinc-800/80">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-yellow-300 inline-block ring-1 ring-white/60" />
                      {t(lang, 'safariLegendSlugcat')}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-pink-500 inline-block" />
                      {t(lang, 'safariLegendLizard')}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-pink-400 ring-2 ring-pink-400/70 inline-block" />
                      {t(lang, 'safariLegendHunt')}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" />
                      Ягода
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-amber-500 inline-block" />
                      Спис
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className={`w-3 h-2.5 rounded border inline-block ${
                        safariMode ? 'border-emerald-400 bg-emerald-950' : 'border-amber-400 bg-amber-950'
                      }`} />
                      {t(lang, 'safariLegendActive')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSafariWorldMap(false)}
                    className="px-3 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 cursor-pointer"
                  >
                    {t(lang, 'closeBtn')}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* IN-GAME SETTINGS MODAL */}
      <SettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        isSoundMuted={isSoundMuted}
        toggleSound={toggleSound}
        resumeMusicCategory="game"
      />

      {/* Persistent keyboard controls tips banner */}
      <div className="hidden md:flex items-center gap-3 text-[9px] font-mono text-zinc-500 uppercase tracking-widest pb-4 select-none">
        <span>
          {formatKeyCode(settings.keybinds.moveUp, lang)}/{formatKeyCode(settings.keybinds.moveLeft, lang)}/{formatKeyCode(settings.keybinds.moveDown, lang)}/{formatKeyCode(settings.keybinds.moveRight, lang)} — {t(lang, 'moveHintWord')}
        </span>
        <span>•</span>
        <span>
          {formatKeyCode(settings.keybinds.jump, lang)} — {t(lang, 'jumpHintWord')}
        </span>
        <span>•</span>
        <span className="text-amber-400 font-bold">
          {formatKeyCode(settings.keybinds.grab, lang)} — {t(lang, 'grabHintWord')}
        </span>
        <span>•</span>
        <span className="text-red-400 font-bold">
          {formatKeyCode(settings.keybinds.throwItem, lang)} — {t(lang, 'throwHintWord')}
        </span>
      </div>

    </div>
  );
}
