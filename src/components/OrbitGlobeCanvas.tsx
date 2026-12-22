import { useEffect, useRef } from 'react';

interface OrbitGlobeCanvasProps {
  className?: string;
}

export function OrbitGlobeCanvas({ className = '' }: OrbitGlobeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let animId = 0;
    let width = 0;
    let height = 0;
    let pointerX = 0;
    let pointerY = 0;
    let targetRotX = 0.18;
    let targetRotY = 0;
    let rotY = 0;
    let rotX = 0.18;

    interface Dot3D {
      theta: number;
      phi: number;
      color: string;
      size: number;
    }

    const palette = ['#f5cf7a', '#7ff3e1', '#b25cff'];
    let dots: Dot3D[] = [];

    const buildDots = (count: number) => {
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      dots = Array.from({ length: count }, (_, i) => {
        const y = 1 - (i / Math.max(1, count - 1)) * 2;
        const phi = Math.acos(Math.max(-1, Math.min(1, y)));
        const theta = goldenAngle * i;
        return {
          theta,
          phi,
          color: palette[i % 3],
          size: i % 7 === 0 ? 2.4 : i % 3 === 0 ? 1.8 : 1.35,
        };
      });
    };

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const isMobile = window.innerWidth < 768;
      buildDots(isMobile ? 180 : 420);
    };

    const onMouseMove = (e: MouseEvent) => {
      pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      targetRotY = pointerX * 0.55;
      targetRotX = 0.18 + pointerY * 0.32;
    };

    const project = (x: number, y: number, z: number, cx: number, cy: number, fov: number) => {
      const scale = fov / (fov + z);
      return { px: cx + x * scale, py: cy + y * scale, scale, z };
    };

    const rotatePoint = (x: number, y: number, z: number, rx: number, ry: number) => {
      // Rotate Y
      const cosY = Math.cos(ry);
      const sinY = Math.sin(ry);
      const x1 = x * cosY + z * sinY;
      const z1 = -x * sinY + z * cosY;
      // Rotate X
      const cosX = Math.cos(rx);
      const sinX = Math.sin(rx);
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;
      return { x: x1, y: y2, z: z2 };
    };

    const renderFrame = (timeMs: number) => {
      ctx.clearRect(0, 0, width, height);
      const isMobile = width < 768;
      const cx = isMobile ? width * 0.5 : width * 0.34;
      const cy = isMobile ? height * 0.28 : height * 0.5;
      const radius = Math.min(width, height) * (isMobile ? 0.34 : 0.32);
      const fov = 900;

      const t = timeMs * 0.001;
      if (!prefersReduced) {
        rotY += 0.0032;
        rotX += (targetRotX - rotX) * 0.04;
      }
      const effectiveRotY = rotY + (prefersReduced ? 0 : targetRotY * 0.45);

      // Soft ambient core glow behind the globe
      const grad = ctx.createRadialGradient(cx, cy, radius * 0.1, cx, cy, radius * 1.45);
      grad.addColorStop(0, 'rgba(178, 92, 255, 0.20)');
      grad.addColorStop(0.5, 'rgba(11, 74, 87, 0.10)');
      grad.addColorStop(1, 'rgba(16, 6, 31, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Three tilted gold orbit rings around the globe with travelling glowing dots
      const ringConfigs = [
        { rx: 0.42, rz: -0.38, r: radius * 1.24, speed: 0.72, phase: 0.4 },
        { rx: 1.08, rz: 0.45, r: radius * 1.38, speed: -0.54, phase: 2.1 },
        { rx: -0.62, rz: 0.82, r: radius * 1.5, speed: 0.44, phase: 4.0 },
      ];

      for (const ring of ringConfigs) {
        const steps = 72;
        ctx.beginPath();
        for (let i = 0; i <= steps; i += 1) {
          const a = (i / steps) * Math.PI * 2;
          const x0 = Math.cos(a) * ring.r;
          const y0 = Math.sin(a) * ring.r * 0.92;
          const z0 = 0;
          // Tilt Z then X
          const xz = x0 * Math.cos(ring.rz) - y0 * Math.sin(ring.rz);
          const yz = x0 * Math.sin(ring.rz) + y0 * Math.cos(ring.rz);
          const p3 = rotatePoint(xz, yz, z0, ring.rx + (rotX - 0.18) * 0.35, effectiveRotY * 0.25);
          const p2 = project(p3.x, p3.y, p3.z, cx, cy, fov);
          if (i === 0) ctx.moveTo(p2.px, p2.py);
          else ctx.lineTo(p2.px, p2.py);
        }
        ctx.strokeStyle = 'rgba(245, 207, 122, 0.34)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Glowing traveller dot on each ring
        const ta = (prefersReduced ? 0 : t * ring.speed) + ring.phase;
        const tx0 = Math.cos(ta) * ring.r;
        const ty0 = Math.sin(ta) * ring.r * 0.92;
        const txz = tx0 * Math.cos(ring.rz) - ty0 * Math.sin(ring.rz);
        const tyz = tx0 * Math.sin(ring.rz) + ty0 * Math.cos(ring.rz);
        const tp3 = rotatePoint(txz, tyz, 0, ring.rx + (rotX - 0.18) * 0.35, effectiveRotY * 0.25);
        const tp2 = project(tp3.x, tp3.y, tp3.z, cx, cy, fov);

        const glow = ctx.createRadialGradient(tp2.px, tp2.py, 0.5, tp2.px, tp2.py, 14 * tp2.scale);
        glow.addColorStop(0, 'rgba(255, 248, 234, 1)');
        glow.addColorStop(0.35, 'rgba(245, 207, 122, 0.85)');
        glow.addColorStop(1, 'rgba(245, 207, 122, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(tp2.px, tp2.py, 14 * tp2.scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rotating 3D globe dots (depth-sorted)
      const projected = dots.map((dot) => {
        const x = radius * Math.sin(dot.phi) * Math.cos(dot.theta);
        const y = radius * Math.cos(dot.phi);
        const z = radius * Math.sin(dot.phi) * Math.sin(dot.theta);
        const r3 = rotatePoint(x, y, z, rotX, effectiveRotY);
        const p = project(r3.x, r3.y, r3.z, cx, cy, fov);
        return { ...p, dot };
      });
      projected.sort((a, b) => b.z - a.z);

      for (const item of projected) {
        const depthAlpha = Math.max(0.14, Math.min(0.96, 1 - (item.z + radius) / (radius * 2.15)));
        ctx.globalAlpha = depthAlpha;
        ctx.fillStyle = item.dot.color;
        ctx.beginPath();
        ctx.arc(item.px, item.py, Math.max(0.7, item.dot.size * item.scale), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!prefersReduced) {
        animId = window.requestAnimationFrame(renderFrame);
      }
    };

    resize();
    renderFrame(0);
    window.addEventListener('resize', resize);
    if (!prefersReduced) {
      window.addEventListener('mousemove', onMouseMove, { passive: true });
    }

    return () => {
      window.cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 h-full w-full ${className}`}
    />
  );
}
