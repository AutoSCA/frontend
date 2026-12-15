import { useEffect, useRef, type RefObject } from 'react';
import { useTheme } from '../context/ThemeContext';

interface HomeWaveCanvasProps {
  active: boolean;
  hostRef: RefObject<HTMLElement | null>;
}

export function HomeWaveCanvas({ active, hostRef }: HomeWaveCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { registerWaveRedraw } = useTheme();
  const stateRef = useRef({
    raf: null as number | null,
    active: false,
    width: 0,
    height: 0,
    startTs: 0,
    lastT: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w <= 0 || h <= 0) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nextW = Math.round(w * dpr);
      const nextH = Math.round(h * dpr);
      if (
        canvas.width === nextW &&
        canvas.height === nextH &&
        stateRef.current.width === w &&
        stateRef.current.height === h
      ) {
        return false;
      }
      stateRef.current.width = w;
      stateRef.current.height = h;
      canvas.width = nextW;
      canvas.height = nextH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    };

    const draw = (t: number) => {
      const { width: W, height: H } = stateRef.current;
      if (W <= 0 || H <= 0) return;
      ctx.clearRect(0, 0, W, H);

      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      const baseR = dark ? 235 : 28;
      const baseG = dark ? 238 : 32;
      const baseB = dark ? 245 : 40;
      const blueR = 78;
      const blueG = 109;
      const blueB = 253;

      const gap = 26;
      const cols = Math.ceil(W / gap) + 1;
      const rows = Math.ceil(H / gap) + 1;
      const cx = W * 0.5;
      const cy = H * 0.46;
      const rx = Math.max(W * 0.52, 1);
      const ry = Math.max(H * 0.52, 1);

      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const x = c * gap;
          const y = r * gap;
          const nx = (x - cx) / rx;
          const ny = (y - cy) / ry;
          const distSq = nx * nx + ny * ny;
          if (distSq > 1.1) continue;
          const fade = Math.max(0, 1 - distSq);

          // 도메인 워프 + 비직교 다중 파동으로 원형 격자 대신 흐르는 물결 띠 형태 생성
          const warp =
            Math.sin(x * 0.0024 - t * 0.34) * 1.3 +
            Math.cos(y * 0.0031 + t * 0.26) * 0.85;
          const primary = Math.sin(x * 0.0041 + y * 0.0066 + warp - t * 0.72);
          const secondary = Math.sin(x * 0.0076 - y * 0.0025 + t * 0.44);
          const tertiary = Math.cos((x - y) * 0.003 - t * 0.3);
          const wave = primary * 0.56 + secondary * 0.26 + tertiary * 0.18;

          const crest = Math.max(0, Math.min(1, (wave + 1) * 0.5));
          const dy = wave * 7;
          const radius = 0.8 + crest * 1.15;

          // 경계선 없이 중립 톤에서 파란색으로 부드럽게 그라데이션 보간
          const rawMix = Math.max(0, Math.min(1, (crest - 0.36) / 0.64));
          const blueBlend = rawMix * rawMix * (3 - 2 * rawMix);

          const cr = Math.round(baseR + (blueR - baseR) * blueBlend);
          const cg = Math.round(baseG + (blueG - baseG) * blueBlend);
          const cb = Math.round(baseB + (blueB - baseB) * blueBlend);
          const alpha =
            fade *
            (0.05 + crest * (dark ? 0.19 : 0.16) + blueBlend * (dark ? 0.15 : 0.13));

          ctx.fillStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, y + dy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const tick = (now: number) => {
      if (!stateRef.current.active) {
        stateRef.current.raf = null;
        return;
      }
      if (!stateRef.current.startTs) stateRef.current.startTs = now;
      const t = (now - stateRef.current.startTs) / 1000;
      stateRef.current.lastT = t;
      draw(t);
      stateRef.current.raf = requestAnimationFrame(tick);
    };

    const setRunning = (on: boolean) => {
      const shouldRun = on && document.visibilityState !== 'hidden';
      if (!shouldRun) {
        stateRef.current.active = false;
        if (stateRef.current.raf !== null) {
          cancelAnimationFrame(stateRef.current.raf);
          stateRef.current.raf = null;
        }
        return;
      }
      if (resize()) {
        draw(stateRef.current.lastT || 0);
      }
      const reducedMotion = Boolean(
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
      if (reducedMotion) {
        stateRef.current.active = false;
        draw(0);
        return;
      }
      stateRef.current.active = true;
      if (stateRef.current.raf === null) {
        stateRef.current.raf = requestAnimationFrame(tick);
      }
    };

    registerWaveRedraw(() => {
      if (!active) return;
      draw(stateRef.current.lastT || 0);
    });

    let observer: ResizeObserver | null = null;
    const onResizeFallback = () => {
      if (!active) return;
      if (resize()) {
        draw(stateRef.current.lastT || 0);
      }
    };
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(() => {
        if (!active) return;
        if (resize()) {
          draw(stateRef.current.lastT || 0);
        }
      });
      observer.observe(host);
    } else {
      window.addEventListener('resize', onResizeFallback);
    }

    const onVisibility = () => setRunning(active);
    document.addEventListener('visibilitychange', onVisibility);

    setRunning(active);

    return () => {
      registerWaveRedraw(null);
      setRunning(false);
      observer?.disconnect();
      window.removeEventListener('resize', onResizeFallback);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [active, hostRef, registerWaveRedraw]);

  return <canvas ref={canvasRef} className="cf-home-wave-canvas" id="homeWaveCanvas" aria-hidden="true" />;
}
