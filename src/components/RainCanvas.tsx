import React, { useEffect, useRef } from 'react';
import { soundEngine } from './RainWorldSynth';
import { WeatherState, SlugcatCharacterId, SLUGCAT_CHARACTERS } from '../types';
import { GraphicsSettings, GRAPHICS_PRESETS } from '../settings';

interface RainCanvasProps {
  weather: WeatherState;
  setWeather: React.Dispatch<React.SetStateAction<WeatherState>>;
  isSoundMuted: boolean;
  graphics?: GraphicsSettings;
  characterId?: SlugcatCharacterId;
  isWinterMode?: boolean;
}

export default function RainCanvas({
  weather,
  setWeather,
  isSoundMuted,
  graphics = GRAPHICS_PRESETS.high,
  characterId = 'survivor',
  isWinterMode = false,
}: RainCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: 0, y: 0 });
  const timeRef = useRef(0);
  const lightningTimerRef = useRef<any>(null);
  const graphicsRef = useRef<GraphicsSettings>(graphics);
  useEffect(() => {
    graphicsRef.current = graphics;
  }, [graphics]);
  const characterIdRef = useRef<SlugcatCharacterId>(characterId);
  useEffect(() => {
    characterIdRef.current = characterId;
  }, [characterId]);
  const isWinterModeRef = useRef<boolean>(isWinterMode);
  useEffect(() => {
    isWinterModeRef.current = isWinterMode;
  }, [isWinterMode]);

  // Rain dropping pool
  const rainDropsRef = useRef<Array<{
    x: number;
    y: number;
    vy: number;
    vx: number;
    length: number;
    alpha: number;
  }>>([]);

  // Snowflakes pool (for winter mode)
  const snowFlakesRef = useRef<Array<{
    x: number;
    y: number;
    vy: number;
    vx: number;
    radius: number;
    alpha: number;
    phase: number;
    swayAmp: number;
  }>>([]);

  // Winter stars cache
  const starsRef = useRef<Array<{ xRatio: number; yRatio: number; size: number; phase: number }>>([]);

  // Splash particle pool
  const splashesRef = useRef<Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
    maxLife: number;
    color: string;
  }>>([]);

  // Dust specks floating around
  const dustRef = useRef<Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    alpha: number;
  }>>([]);

  // Handle cursor hover tracking
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      mouseRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, []);

  // Set up procedural lightning strikes (disabled in winter mode)
  useEffect(() => {
    if (isWinterMode) {
      setWeather(prev => (prev.lightningFlash ? { ...prev, lightningFlash: false } : prev));
      return;
    }

    const triggerLightning = () => {
      if (!graphicsRef.current.rainEffects || isWinterModeRef.current) {
        scheduleNextLightning();
        return;
      }
      setWeather(prev => ({ ...prev, lightningFlash: true }));

      if (!isSoundMuted) {
        soundEngine.playThunder();
      }

      setTimeout(() => {
        setWeather(prev => ({ ...prev, lightningFlash: false }));

        if (Math.random() > 0.4) {
          setTimeout(() => {
            setWeather(prev => ({ ...prev, lightningFlash: true }));
            setTimeout(() => {
              setWeather(prev => ({ ...prev, lightningFlash: false }));
            }, 60 + Math.random() * 80);
          }, 150 + Math.random() * 100);
        }
      }, 100 + Math.random() * 100);

      scheduleNextLightning();
    };

    const scheduleNextLightning = () => {
      const wait = 15000 + Math.random() * 25000;
      lightningTimerRef.current = setTimeout(triggerLightning, wait);
    };

    scheduleNextLightning();

    return () => {
      if (lightningTimerRef.current) {
        clearTimeout(lightningTimerRef.current);
      }
    };
  }, [isSoundMuted, setWeather, isWinterMode]);

  // Adjust ambient rain audio synthesis (quieter/softer wind bed during winter snow)
  useEffect(() => {
    soundEngine.setRainIntensity(isWinterMode ? 0.14 : weather.intensity);
  }, [weather.intensity, isWinterMode]);

  // Initialise structures and run loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let logicalWidth = containerRef.current?.clientWidth || window.innerWidth;
    let logicalHeight = containerRef.current?.clientHeight || window.innerHeight;
    let appliedScale = graphicsRef.current.resolutionScale || 1;

    if (starsRef.current.length === 0) {
      starsRef.current = Array.from({ length: 58 }, () => ({
        xRatio: Math.random(),
        yRatio: Math.random() * 0.55,
        size: Math.random() * 1.6 + 0.6,
        phase: Math.random() * Math.PI * 2,
      }));
    }

    const handleResize = () => {
      if (!containerRef.current || !canvas) return;
      const scale = Math.max(0.5, Math.min(2, graphicsRef.current.resolutionScale || 1));
      appliedScale = scale;
      logicalWidth = Math.max(1, containerRef.current.clientWidth);
      logicalHeight = Math.max(1, containerRef.current.clientHeight);
      canvas.width = Math.round(logicalWidth * scale);
      canvas.height = Math.round(logicalHeight * scale);

      if (dustRef.current.length === 0) {
        dustRef.current = Array.from({ length: 60 }, () => ({
          x: Math.random() * logicalWidth,
          y: Math.random() * logicalHeight,
          vx: Math.random() * 0.4 - 0.2,
          vy: -(Math.random() * 0.3 + 0.1),
          size: Math.random() * 2.5 + 0.5,
          alpha: Math.random() * 0.4 + 0.1,
        }));
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      handleResize();
    });
    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    handleResize();

    let animationId: number;
    const TARGET_FRAME_MS = 1000 / 60;
    let lastFrameTime = performance.now();

    const slugcat = {
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      breathFactor: 0,
      tailWag: 0,
    };

    const holidayBulbPalette = ['#ef4444', '#fbbf24', '#34d399', '#38bdf8', '#f472b6'];

    const render = (now: number = performance.now()) => {
      animationId = requestAnimationFrame(render);
      const elapsedMs = now - lastFrameTime;
      if (elapsedMs < TARGET_FRAME_MS - 1.0) {
        return;
      }
      lastFrameTime = now - Math.min(elapsedMs % TARGET_FRAME_MS, TARGET_FRAME_MS);

      const gfx = graphicsRef.current;
      const winter = isWinterModeRef.current;
      const isCompactScreen = logicalWidth < 768;
      const rawScale = gfx.resolutionScale || 1;
      const desiredScale = Math.max(0.5, Math.min(2, isCompactScreen ? Math.min(rawScale, 0.85) : rawScale));
      if (Math.abs(desiredScale - appliedScale) > 0.01) {
        appliedScale = desiredScale;
        canvas.width = Math.round(logicalWidth * desiredScale);
        canvas.height = Math.round(logicalHeight * desiredScale);
      }
      ctx.setTransform(appliedScale, 0, 0, appliedScale, 0, 0);

      timeRef.current += 0.05;
      const t = timeRef.current;
      const width = logicalWidth;
      const height = logicalHeight;

      // Sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
      if (winter) {
        skyGrad.addColorStop(0, '#040916');
        skyGrad.addColorStop(0.42, '#0b1830');
        skyGrad.addColorStop(0.78, '#10243d');
        skyGrad.addColorStop(1, '#08111f');
      } else if (weather.lightningFlash && gfx.rainEffects) {
        skyGrad.addColorStop(0, '#585973');
        skyGrad.addColorStop(0.5, '#2e3047');
        skyGrad.addColorStop(1, '#1b1d28');
      } else {
        skyGrad.addColorStop(0, '#090812');
        skyGrad.addColorStop(0.4, '#151324');
        skyGrad.addColorStop(0.75, '#1e1620');
        skyGrad.addColorStop(1, '#0c0a0f');
      }
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, height);

      // Winter stars & soft northern aurora
      if (winter) {
        ctx.save();
        for (const st of starsRef.current) {
          const twinkle = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.45 + st.phase));
          ctx.fillStyle = `rgba(220, 240, 255, ${twinkle.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(st.xRatio * width, st.yRatio * height, st.size, 0, Math.PI * 2);
          ctx.fill();
        }
        const auroraGrad = ctx.createLinearGradient(width * 0.1, 0, width * 0.85, height * 0.35);
        auroraGrad.addColorStop(0, 'rgba(34, 211, 238, 0.0)');
        auroraGrad.addColorStop(0.35, 'rgba(52, 211, 153, 0.12)');
        auroraGrad.addColorStop(0.7, 'rgba(56, 189, 248, 0.10)');
        auroraGrad.addColorStop(1, 'rgba(167, 139, 250, 0.0)');
        ctx.fillStyle = auroraGrad;
        ctx.beginPath();
        ctx.moveTo(0, height * 0.12);
        for (let ax = 0; ax <= width; ax += Math.max(40, width / 14)) {
          const ay = height * (0.14 + Math.sin(ax * 0.004 + t * 0.15) * 0.04);
          ctx.lineTo(ax, ay);
        }
        ctx.lineTo(width, height * 0.34);
        ctx.lineTo(0, height * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const windForce = weather.intensity * 4 + weather.windX;

      // 1. FAR BACKGROUND ELEMENTS (Cooling Tower + Girders)
      ctx.save();
      ctx.fillStyle = winter
        ? '#0a1324'
        : weather.lightningFlash
        ? '#251e2b'
        : '#0a0810';

      ctx.beginPath();
      ctx.moveTo(width * 0.1, height);
      ctx.quadraticCurveTo(width * 0.15, height * 0.4, width * 0.2, height * 0.1);
      ctx.lineTo(width * 0.28, height * 0.1);
      ctx.quadraticCurveTo(width * 0.33, height * 0.4, width * 0.38, height);
      ctx.closePath();
      ctx.fill();

      // Snow rim on cooling tower
      if (winter) {
        ctx.strokeStyle = 'rgba(226, 242, 255, 0.55)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(width * 0.198, height * 0.1);
        ctx.lineTo(width * 0.282, height * 0.1);
        ctx.stroke();
      }

      // Industrial girders
      ctx.fillStyle = winter
        ? '#0f1b2e'
        : weather.lightningFlash
        ? '#2a2235'
        : '#100c19';
      ctx.fillRect(width * 0.55, height * 0.3, 40, height * 0.7);
      ctx.fillRect(width * 0.5, height * 0.45, width * 0.4, 15);

      // Snow cap on horizontal girder
      if (winter) {
        ctx.fillStyle = 'rgba(224, 242, 254, 0.6)';
        ctx.fillRect(width * 0.5, height * 0.45 - 3, width * 0.4, 4);
      }

      // Truss crossing lines
      ctx.strokeStyle = winter
        ? '#182b47'
        : weather.lightningFlash
        ? '#3d304f'
        : '#150f24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let gy = height * 0.45; gy < height; gy += 60) {
        ctx.moveTo(width * 0.55, gy);
        ctx.lineTo(width * 0.55 + 40, gy + 30);
        ctx.moveTo(width * 0.55 + 40, gy);
        ctx.lineTo(width * 0.55, gy + 30);
      }
      ctx.stroke();
      ctx.restore();

      // Background atmospheric mist/fog
      ctx.fillStyle = winter
        ? 'rgba(18, 36, 62, 0.34)'
        : `rgba(14, 12, 18, ${0.45 * weather.intensity})`;
      ctx.fillRect(0, height * 0.5, width, height * 0.5);

      // 2. FLOATING PARTICLES (Warm embers in rain mode / icy frost motes in winter mode)
      if (gfx.particles) {
        ctx.save();
        dustRef.current.forEach((dust) => {
          dust.y += dust.vy + Math.sin(t + dust.x) * 0.05;
          dust.x += dust.vx + Math.sin(t + dust.y) * 0.1;

          if (dust.y < -10) dust.y = height + 10;
          if (dust.x < -10) dust.x = width + 10;
          if (dust.x > width + 10) dust.x = -10;

          if (winter) {
            ctx.fillStyle = `rgba(186, 230, 253, ${dust.alpha * 1.1})`;
          } else {
            ctx.fillStyle = `rgba(250, 160, 90, ${dust.alpha * (weather.lightningFlash && gfx.rainEffects ? 2.5 : 1.0)})`;
          }
          ctx.fillRect(dust.x - dust.size, dust.y - dust.size, dust.size * 2, dust.size * 2);
        });
        ctx.restore();
      }

      // 3. MIDGROUND CABLES (+ Holiday String Lights in winter mode)
      ctx.save();
      ctx.strokeStyle = winter
        ? '#1a2840'
        : weather.lightningFlash
        ? '#342948'
        : '#171124';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, height * 0.3);
      ctx.quadraticCurveTo(width * 0.4, height * 0.65, width, height * 0.4);
      ctx.moveTo(0, height * 0.38);
      ctx.quadraticCurveTo(width * 0.6, height * 0.75, width, height * 0.25);
      ctx.stroke();

      if (winter) {
        const drawCableLights = (
          x0: number,
          y0: number,
          cx: number,
          cy: number,
          x1: number,
          y1: number,
          count: number,
          phaseSeed: number
        ) => {
          for (let i = 1; i < count; i++) {
            const u = i / count;
            const omt = 1 - u;
            const lx = omt * omt * x0 + 2 * omt * u * cx + u * u * x1;
            const ly = omt * omt * y0 + 2 * omt * u * cy + u * u * y1 + 3;
            const color = holidayBulbPalette[(i + phaseSeed) % holidayBulbPalette.length];
            const pulse = 0.55 + 0.45 * Math.sin(t * 0.9 + i * 0.85 + phaseSeed);
            ctx.globalAlpha = pulse;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(lx, ly, 3.1, 0, Math.PI * 2);
            ctx.fill();
            if (gfx.glowEffects && !isCompactScreen) {
              ctx.globalAlpha = pulse * 0.25;
              ctx.beginPath();
              ctx.arc(lx, ly, 6.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.globalAlpha = 1;
        };
        drawCableLights(0, height * 0.3, width * 0.4, height * 0.65, width, height * 0.4, 16, 0);
        drawCableLights(0, height * 0.38, width * 0.6, height * 0.75, width, height * 0.25, 14, 2);
      }
      ctx.restore();

      // 4. FOREGROUND PIPE & CONCRETE BLOCK
      const isMobile = width < 768;
      const pipeY = isMobile ? height * 0.44 : height * 0.65;
      const pipeLeft = isMobile ? width * 0.38 : width * 0.2;
      const pipeRight = width * 0.85;

      // Winter holiday spruce beside concrete block
      if (winter) {
        const treeX = pipeLeft - 72;
        const treeBaseY = height;
        const treeTopY = Math.max(height * 0.28, pipeY - 120);
        const treeH = treeBaseY - treeTopY;

        ctx.save();
        ctx.fillStyle = '#0e2420';
        const tiers = 4;
        for (let tier = 0; tier < tiers; tier++) {
          const tTop = treeTopY + (treeH * tier * 0.17);
          const tBot = treeTopY + (treeH * (tier * 0.19 + 0.34));
          const halfW = 22 + tier * 15;
          ctx.beginPath();
          ctx.moveTo(treeX, tTop);
          ctx.lineTo(treeX - halfW, tBot);
          ctx.lineTo(treeX + halfW, tBot);
          ctx.closePath();
          ctx.fill();

          // Snow dusting on pine branches
          ctx.strokeStyle = 'rgba(226, 244, 255, 0.55)';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(treeX - halfW * 0.65, tTop + (tBot - tTop) * 0.55);
          ctx.lineTo(treeX, tTop + 2);
          ctx.lineTo(treeX + halfW * 0.65, tTop + (tBot - tTop) * 0.55);
          ctx.stroke();
        }

        // Top star on pine
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(treeX, treeTopY - 3, 4.5, 0, Math.PI * 2);
        ctx.fill();
        if (gfx.glowEffects) {
          ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
          ctx.beginPath();
          ctx.arc(treeX, treeTopY - 3, 10, 0, Math.PI * 2);
          ctx.fill();
        }

        // Ornaments on pine
        for (let o = 0; o < 7; o++) {
          const oy = treeTopY + 26 + o * (treeH * 0.085);
          const ox = treeX + ((o % 2 === 0 ? -1 : 1) * (10 + (o % 3) * 8));
          const col = holidayBulbPalette[o % holidayBulbPalette.length];
          ctx.fillStyle = col;
          ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t + o);
          ctx.beginPath();
          ctx.arc(ox, oy, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.restore();
      }

      ctx.save();
      const fgGlowGrad = ctx.createLinearGradient(0, pipeY, 0, height);
      if (winter) {
        fgGlowGrad.addColorStop(0, '#162238');
        fgGlowGrad.addColorStop(1, '#080e1a');
      } else {
        fgGlowGrad.addColorStop(0, '#12111d');
        fgGlowGrad.addColorStop(1, '#06050b');
      }
      ctx.fillStyle = fgGlowGrad;

      // Main concrete block
      ctx.fillRect(pipeLeft - 50, pipeY, 120, height - pipeY + 100);

      // Supporting pipe
      ctx.strokeStyle = winter ? '#24344d' : '#29201a';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pipeLeft, pipeY);
      ctx.lineTo(pipeRight, pipeY + 20);
      ctx.stroke();

      // Pipe highlight / snow layer on top of pipe
      if (winter) {
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(pipeLeft + 2, pipeY - 6);
        ctx.lineTo(pipeRight - 2, pipeY + 14);
        ctx.stroke();

        // Snow cap on concrete block
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.roundRect(pipeLeft - 52, pipeY - 5, 124, 9, 4);
        ctx.fill();

        // Hanging icicles underneath the pipe
        ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
        const pipeLen = pipeRight - pipeLeft;
        for (let ix = pipeLeft + 52; ix < pipeRight - 20; ix += 34) {
          const frac = (ix - pipeLeft) / Math.max(1, pipeLen);
          const baseY = pipeY + frac * 20 + 6;
          const icicleH = 8 + ((ix * 13) % 14);
          ctx.beginPath();
          ctx.moveTo(ix - 3, baseY);
          ctx.lineTo(ix + 3, baseY);
          ctx.lineTo(ix, baseY + icicleH);
          ctx.closePath();
          ctx.fill();
        }

        // Festive garland lights along the pipe
        const garlandLights = 10;
        for (let li = 1; li <= garlandLights; li++) {
          const frac = 0.14 + (li / (garlandLights + 1)) * 0.82;
          const lx = pipeLeft + frac * pipeLen;
          const ly = pipeY + frac * 20 + 7 + Math.sin(li * 1.4) * 3;
          const col = holidayBulbPalette[li % holidayBulbPalette.length];
          ctx.fillStyle = col;
          ctx.globalAlpha = 0.58 + 0.42 * Math.sin(t * 1.1 + li);
          ctx.beginPath();
          ctx.arc(lx, ly, 2.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else {
        ctx.strokeStyle = weather.lightningFlash ? '#aa9080' : '#45352b';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(pipeLeft, pipeY - 4);
        ctx.lineTo(pipeRight, pipeY + 16);
        ctx.stroke();
      }

      // Concrete outline
      ctx.lineWidth = 2;
      ctx.strokeStyle = winter ? '#2e4566' : '#272635';
      ctx.strokeRect(pipeLeft - 50, pipeY, 120, height - pipeY + 100);
      ctx.restore();

      // 5. PROTAGONIST ON PIPE: SNOWMAN IN WINTER MODE, SLUGCAT OTHERWISE
      const charCfg = SLUGCAT_CHARACTERS[characterIdRef.current] || SLUGCAT_CHARACTERS.survivor;
      const isMonk = charCfg.id === 'monk';
      const scX = pipeLeft + 10;
      const scY = pipeY;

      slugcat.breathFactor = Math.sin(t * 0.7) * 1.4;
      slugcat.tailWag = Math.cos(t * 0.3) * 6;

      if (winter) {
        // --- INTERACTIVE WINTER SNOWMAN ---
        const sway = Math.sin(t * 0.45) * 1.2;
        const bounce = slugcat.breathFactor * 0.45;
        const scarfPrimary = isMonk ? '#eab308' : '#dc2626';
        const scarfAccent = isMonk ? '#fef08a' : '#fef3c7';

        ctx.save();

        // Helper for shaded snow sphere
        const drawSnowSphere = (cx: number, cy: number, r: number) => {
          const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.32, r * 0.15, cx, cy, r);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.68, '#eef7ff');
          grad.addColorStop(1, '#b8d4ec');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(148, 197, 235, 0.55)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        };

        // Twig arms behind torso
        ctx.strokeStyle = '#5c3a21';
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        // Left twig arm
        ctx.beginPath();
        ctx.moveTo(scX - 13 + sway * 0.5, scY - 34 + bounce);
        ctx.lineTo(scX - 33 + sway, scY - 46 + Math.sin(t * 0.6) * 2);
        ctx.lineTo(scX - 38 + sway, scY - 52 + Math.sin(t * 0.6) * 2);
        ctx.moveTo(scX - 30 + sway, scY - 44 + Math.sin(t * 0.6) * 2);
        ctx.lineTo(scX - 37 + sway, scY - 40 + Math.sin(t * 0.6) * 2);
        ctx.stroke();
        // Right twig arm
        ctx.beginPath();
        ctx.moveTo(scX + 13 + sway * 0.5, scY - 34 + bounce);
        ctx.lineTo(scX + 33 + sway, scY - 44 + Math.cos(t * 0.55) * 2);
        ctx.lineTo(scX + 39 + sway, scY - 50 + Math.cos(t * 0.55) * 2);
        ctx.moveTo(scX + 29 + sway, scY - 42 + Math.cos(t * 0.55) * 2);
        ctx.lineTo(scX + 37 + sway, scY - 38 + Math.cos(t * 0.55) * 2);
        ctx.stroke();

        // Bottom base snowball
        drawSnowSphere(scX, scY - 11, 21);

        // Middle torso snowball
        drawSnowSphere(scX + sway * 0.45, scY - 35 + bounce * 0.6, 15.5);

        // Coal buttons on torso
        ctx.fillStyle = '#18181b';
        for (const dy of [-39, -33, -27]) {
          ctx.beginPath();
          ctx.arc(scX + sway * 0.45, scY + dy + bounce * 0.6, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Festive Scarf around neck + swaying tail
        const neckX = scX + sway * 0.7;
        const neckY = scY - 47 + bounce * 0.8;
        ctx.fillStyle = scarfPrimary;
        ctx.beginPath();
        ctx.roundRect(neckX - 13, neckY - 3, 26, 7, 3.5);
        ctx.fill();
        // Scarf stripe
        ctx.fillStyle = scarfAccent;
        ctx.fillRect(neckX - 7, neckY - 3, 4, 7);
        // Trailing scarf ribbon fluttering in winter breeze
        ctx.strokeStyle = scarfPrimary;
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(neckX + 8, neckY + 1);
        ctx.quadraticCurveTo(
          neckX + 18 + Math.sin(t * 0.9) * 3,
          neckY + 10,
          neckX + 14 + Math.cos(t * 0.75) * 4,
          neckY + 21
        );
        ctx.stroke();

        // Top head snowball
        const headX = scX + sway * 0.85;
        const headY = scY - 59 + bounce;
        drawSnowSphere(headX, headY, 12.5);

        // Snowman Coal Eyes tracking cursor!
        const eyeL_X = headX - 4.8;
        const eyeR_X = headX + 4.8;
        const eyeY = headY - 2.5;
        const dx = mouseRef.current.x - headX;
        const dy = mouseRef.current.y - eyeY;
        const angle = Math.atan2(dy, dx);
        const maxEyeOffset = 1.6;
        const eyeOffX = Math.cos(angle) * maxEyeOffset;
        const eyeOffY = Math.sin(angle) * maxEyeOffset;

        ctx.fillStyle = '#111015';
        ctx.beginPath();
        ctx.arc(eyeL_X + eyeOffX, eyeY + eyeOffY, 2.5, 0, Math.PI * 2);
        ctx.arc(eyeR_X + eyeOffX, eyeY + eyeOffY, 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Crisp eye glints
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(eyeL_X + eyeOffX - 0.7, eyeY + eyeOffY - 0.7, 0.8, 0, Math.PI * 2);
        ctx.arc(eyeR_X + eyeOffX - 0.7, eyeY + eyeOffY - 0.7, 0.8, 0, Math.PI * 2);
        ctx.fill();

        // Carrot nose tilting subtly toward cursor horizontal side
        const noseDir = dx >= -8 ? 1 : -1;
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.moveTo(headX, headY + 0.5);
        ctx.lineTo(headX + noseDir * 11.5, headY + 2.5);
        ctx.lineTo(headX, headY + 4.4);
        ctx.closePath();
        ctx.fill();

        // Coal pebbles smile
        ctx.fillStyle = '#18181b';
        for (let si = -2; si <= 2; si++) {
          const sx = headX + si * 2.5;
          const sy = headY + 7.2 - Math.abs(si) * 0.45;
          ctx.beginPath();
          ctx.arc(sx, sy, 1.05, 0, Math.PI * 2);
          ctx.fill();
        }

        // Snowman Top Hat (with ribbon & frost dusting)
        ctx.save();
        ctx.translate(headX, headY - 10.5);
        ctx.rotate(-0.08 + sway * 0.012);
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.roundRect(-14, -2, 28, 4.5, 2);
        ctx.fill();
        ctx.fillStyle = '#111115';
        ctx.beginPath();
        ctx.roundRect(-9.5, -18, 19, 17, 2.5);
        ctx.fill();
        // Hat ribbon
        ctx.fillStyle = scarfPrimary;
        ctx.fillRect(-9.5, -5.5, 19, 3.2);
        // Dusting of snow on top of the hat
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.roundRect(-9.5, -19, 19, 3, 1.5);
        ctx.fill();
        ctx.restore();

        ctx.restore();
      } else {
        // --- ORIGINAL SLUGCAT SILHOUETTE ---
        const bodyColor = isMonk ? charCfg.bodyColorMid : '#fdfdf6';
        const headColor = isMonk ? charCfg.bodyColorTop : '#fdfdf6';
        const tailColor = isMonk ? charCfg.bodyColorBottom : '#f1eedb';
        const contourStroke = isMonk ? 'rgba(161, 98, 7, 0.55)' : 'rgba(133, 81, 64, 0.22)';

        ctx.save();

        ctx.beginPath();
        ctx.strokeStyle = tailColor;
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.moveTo(scX, scY + 30);
        ctx.quadraticCurveTo(
          scX - 25 + slugcat.tailWag,
          scY + 45 + slugcat.breathFactor,
          scX - 45 + slugcat.tailWag * 1.4,
          scY + 35
        );
        ctx.stroke();

        ctx.fillStyle = bodyColor;
        ctx.strokeStyle = contourStroke;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const rx = 18 + slugcat.breathFactor * 0.3;
        const ry = 28 + slugcat.breathFactor;
        ctx.ellipse(scX, scY - 12 + slugcat.breathFactor * 0.5, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        if (isMonk) ctx.stroke();

        ctx.fillStyle = headColor;
        ctx.beginPath();
        ctx.arc(scX, scY - 33 + slugcat.breathFactor * 0.8, 15, 0, Math.PI * 2);
        ctx.fill();
        if (isMonk) ctx.stroke();

        const earBreath = slugcat.breathFactor * 0.4;
        ctx.fillStyle = headColor;
        ctx.beginPath();
        ctx.moveTo(scX - 12, scY - 42);
        ctx.quadraticCurveTo(scX - 13, scY - 62 + earBreath, scX - 3, scY - 45);
        ctx.closePath();
        ctx.fill();
        if (isMonk) ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(scX + 3, scY - 45);
        ctx.quadraticCurveTo(scX + 11, scY - 62 + earBreath, scX + 12, scY - 42);
        ctx.closePath();
        ctx.fill();
        if (isMonk) ctx.stroke();

        ctx.fillStyle = bodyColor;
        ctx.beginPath();
        ctx.ellipse(scX - 10, scY + 10, 6, 8, Math.PI / 4, 0, Math.PI * 2);
        ctx.ellipse(scX + 10, scY + 10, 6, 8, -Math.PI / 4, 0, Math.PI * 2);
        ctx.fill();

        const eyeL_X = scX - 7;
        const eyeR_X = scX + 7;
        const eyeY = scY - 33 + slugcat.breathFactor * 0.8;

        const dx = mouseRef.current.x - scX;
        const dy = mouseRef.current.y - eyeY;
        const angle = Math.atan2(dy, dx);
        const maxEyeOffset = 2.5;
        const eyeOffX = Math.cos(angle) * maxEyeOffset;
        const eyeOffY = Math.sin(angle) * maxEyeOffset;

        ctx.fillStyle = '#111015';
        ctx.beginPath();
        ctx.arc(eyeL_X + eyeOffX, eyeY + eyeOffY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(eyeR_X + eyeOffX, eyeY + eyeOffY, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(eyeL_X + eyeOffX - 1, eyeY + eyeOffY - 1, 1.2, 0, Math.PI * 2);
        ctx.arc(eyeR_X + eyeOffX - 1, eyeY + eyeOffY - 1, 1.2, 0, Math.PI * 2);
        ctx.fill();

        if (weather.lightningFlash && gfx.rainEffects) {
          ctx.strokeStyle = isMonk ? 'rgba(254,240,138,0.55)' : 'rgba(255,255,255,0.4)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        ctx.restore();
      }

      // 6. WEATHER PRECIPITATION: SNOWFALL (Winter) vs RAIN (Default)
      if (gfx.rainEffects) {
        if (winter) {
          rainDropsRef.current.length = 0;
          const targetSnowCount = Math.round((weather.intensity * (isCompactScreen ? 55 : 110)) + (isCompactScreen ? 35 : 65));
          if (snowFlakesRef.current.length > targetSnowCount) {
            snowFlakesRef.current.length = targetSnowCount;
          }
          while (snowFlakesRef.current.length < targetSnowCount) {
            snowFlakesRef.current.push({
              x: Math.random() * width,
              y: Math.random() * height,
              vy: Math.random() * 1.65 + 0.75,
              vx: weather.windX * 0.35 + (Math.random() * 0.6 - 0.3),
              radius: Math.random() * 2.5 + 1.2,
              alpha: Math.random() * 0.58 + 0.28,
              phase: Math.random() * Math.PI * 2,
              swayAmp: Math.random() * 0.65 + 0.25,
            });
          }

          ctx.save();
          ctx.fillStyle = 'rgba(232, 245, 255, 0.8)';
          ctx.beginPath();
          snowFlakesRef.current.forEach((flake) => {
            flake.y += flake.vy;
            flake.x += flake.vx + Math.sin(t * 0.35 + flake.phase) * flake.swayAmp;

            const sz = flake.radius * 1.75;
            ctx.rect(flake.x - flake.radius, flake.y - flake.radius, sz, sz);

            const hitPipe =
              flake.y >= pipeY - 4 &&
              flake.y - flake.vy <= pipeY &&
              flake.x >= pipeLeft &&
              flake.x <= pipeRight;
            const hitFloor = flake.y >= height;

            if (hitPipe || hitFloor) {
              if (!isCompactScreen && Math.random() > 0.7) {
                splashesRef.current.push({
                  x: flake.x,
                  y: (hitPipe ? pipeY - 4 : height - 2),
                  vx: Math.random() * 1.4 - 0.7,
                  vy: -(Math.random() * 0.9 + 0.3),
                  life: 0,
                  maxLife: Math.random() * 14 + 8,
                  color: `rgba(224, 242, 254, ${(flake.alpha * 0.9).toFixed(2)})`,
                });
              }
              flake.y = Math.random() * -50 - 5;
              flake.x = Math.random() * (width + 80) - 40;
            } else if (flake.x < -50 || flake.x > width + 50) {
              flake.x = flake.x < -50 ? width + 30 : -30;
            }
          });
          ctx.fill();
          ctx.restore();
        } else {
          snowFlakesRef.current.length = 0;
          const targetCount = weather.intensity * 120 + 30;
          while (rainDropsRef.current.length < targetCount) {
            rainDropsRef.current.push({
              x: Math.random() * width,
              y: Math.random() * -200,
              vy: Math.random() * 22 + 18,
              vx: windForce + (Math.random() * 2 - 1),
              length: Math.random() * 25 + 15,
              alpha: Math.random() * 0.45 + 0.15,
            });
          }

          ctx.save();
          rainDropsRef.current.forEach((drop) => {
            drop.y += drop.vy;
            drop.x += drop.vx;

            ctx.strokeStyle = `rgba(165, 180, 252, ${drop.alpha})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(drop.x, drop.y);
            ctx.lineTo(drop.x - drop.vx * 0.4, drop.y - drop.length);
            ctx.stroke();

            const hitPipe =
              drop.y >= pipeY &&
              drop.y - drop.vy <= pipeY &&
              drop.x >= pipeLeft &&
              drop.x <= pipeRight;
            const hitFloor = drop.y >= height;

            if (hitPipe || hitFloor) {
              const impactX = drop.x;
              const impactY = hitPipe ? pipeY : height;

              const splashCount = Math.floor(Math.random() * 3) + 2;
              for (let s = 0; s < splashCount; s++) {
                splashesRef.current.push({
                  x: impactX,
                  y: impactY - 2,
                  vx: Math.random() * 4 - 2 + drop.vx * 0.2,
                  vy: -(Math.random() * 3 + 1),
                  life: 0,
                  maxLife: Math.random() * 12 + 6,
                  color: `rgba(190, 218, 255, ${drop.alpha * 1.5})`,
                });
              }

              drop.y = Math.random() * -100;
              drop.x = Math.random() * (width + 300) - 150;
              drop.vx = windForce + (Math.random() * 2 - 1);
            }
          });

          rainDropsRef.current = rainDropsRef.current.map((drop) => {
            if (drop.x < -300 || drop.x > width + 300) {
              return {
                x: Math.random() * width,
                y: Math.random() * -100,
                vy: Math.random() * 22 + 18,
                vx: windForce + (Math.random() * 2 - 1),
                length: Math.random() * 25 + 15,
                alpha: Math.random() * 0.45 + 0.15,
              };
            }
            return drop;
          });
          ctx.restore();
        }
      } else {
        rainDropsRef.current.length = 0;
        snowFlakesRef.current.length = 0;
      }

      // 7. SPLASHES / FROST PUFFS & BREATH MIST
      if (gfx.particles || gfx.rainEffects) {
        ctx.save();
        splashesRef.current.forEach((sp) => {
          sp.y += sp.vy;
          sp.x += sp.vx;
          sp.vy += winter ? 0.06 : 0.22;
          sp.life++;

          ctx.fillStyle = sp.color;
          ctx.fillRect(sp.x, sp.y, winter ? 2.2 : 1.8, winter ? 2.2 : 1.8);
        });

        splashesRef.current = splashesRef.current.filter((sp) => sp.life < sp.maxLife);
        ctx.restore();

        if (!winter && gfx.rainEffects && t % 12 < 0.1 && Math.random() > 0.4) {
          splashesRef.current.push({
            x: pipeLeft + 60,
            y: pipeY + 9,
            vx: 0,
            vy: 2.2,
            life: 0,
            maxLife: 80,
            color: 'rgba(255,255,255,0.45)',
          });
        }

        if (gfx.particles && Math.sin(t * 0.7) > 0.95 && Math.random() > 0.6) {
          const mistX = scX + 4;
          const mistY = winter ? scY - 54 : scY - 26;
          for (let m = 0; m < 5; m++) {
            splashesRef.current.push({
              x: mistX,
              y: mistY,
              vx: Math.random() * 0.6 + 0.2,
              vy: -(Math.random() * 0.4 + 0.1),
              life: 0,
              maxLife: Math.random() * 20 + 15,
              color: `rgba(224, 242, 254, ${Math.random() * 0.15 + 0.06})`,
            });
          }
        }
      } else {
        splashesRef.current.length = 0;
      }

      // Soft bottom snowdrift strip in winter mode
      if (winter) {
        ctx.save();
        const driftGrad = ctx.createLinearGradient(0, height - 18, 0, height);
        driftGrad.addColorStop(0, 'rgba(224, 242, 254, 0.22)');
        driftGrad.addColorStop(1, 'rgba(186, 230, 253, 0.38)');
        ctx.fillStyle = driftGrad;
        ctx.beginPath();
        ctx.moveTo(0, height);
        ctx.lineTo(0, height - 10);
        ctx.quadraticCurveTo(width * 0.25, height - 18, width * 0.5, height - 10);
        ctx.quadraticCurveTo(width * 0.78, height - 4, width, height - 13);
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else {
        // Conduit electric sparks only in rain mode
        const conduitX = width * 0.7;
        const conduitY = height * 0.45;
        if (gfx.particles && Math.random() > 0.92) {
          ctx.save();
          ctx.fillStyle = '#06b6d2';
          ctx.beginPath();
          ctx.arc(conduitX, conduitY, Math.random() * 3.5 + 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    animationId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationId);
      resizeObserver.disconnect();
    };
  }, [weather.intensity, weather.windX, weather.lightningFlash]);

  return (
    <div id="rain-canvas-ambient-wrapper" ref={containerRef} className="absolute inset-0 w-full h-full pointer-events-none z-0">
      <canvas id="ambient-rain-rendering-canvas" ref={canvasRef} className="w-full h-full block" />
    </div>
  );
}
