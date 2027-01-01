import { useEffect, useRef } from "react";
import { useMotionPreference } from "./MotionPreference.js";

interface GraphNode {
  orbitRadiusX: number;
  orbitRadiusY: number;
  angle: number;
  speed: number;
  size: number;
  isLime: boolean;
  x: number;
  y: number;
}

interface FormulaMarker {
  text: string;
  rx: number;
  ry: number;
  phase: number;
}

const FORMULAS: FormulaMarker[] = [
  { text: "O(n log n)", rx: 0.16, ry: 0.24, phase: 0.0 },
  { text: "∑ f(x) dx", rx: 0.82, ry: 0.22, phase: 1.4 },
  { text: "e^(iπ) + 1 = 0", rx: 0.18, ry: 0.78, phase: 2.7 },
  { text: "∇ · ψ = 0", rx: 0.8, ry: 0.76, phase: 4.1 },
  { text: "λx. (x → x)", rx: 0.5, ry: 0.16, phase: 5.2 },
];

export function DigitalEnvironment() {
  const { reduced: reducedMotion } = useMotionPreference();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId: number | null = null;
    let isHidden = document.hidden;

    const pointer = {
      tx: 0.5,
      ty: 0.5,
      x: 0.5,
      y: 0.5,
    };

    const nodes: GraphNode[] = Array.from({ length: 28 }, (_, i) => ({
      orbitRadiusX: 0.12 + (i % 7) * 0.055,
      orbitRadiusY: 0.1 + (i % 5) * 0.065,
      angle: (i * Math.PI * 2) / 28,
      speed: (i % 2 === 0 ? 1 : -1) * (0.00025 + (i % 4) * 0.00012),
      size: i % 6 === 0 ? 2.2 : 1.4,
      isLime: i % 7 === 0,
      x: 0,
      y: 0,
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width || window.innerWidth;
      height = rect.height || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const renderFrame = (time: number) => {
      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      const px = pointer.x * width;
      const py = pointer.y * height;
      const nx = pointer.x * 2 - 1;
      const ny = pointer.y * 2 - 1;

      const cx = width * 0.5 - nx * 14;
      const cy = height * 0.5 - ny * 14;

      // 1. Deep black base
      ctx.fillStyle = "#070709";
      ctx.fillRect(0, 0, width, height);

      // 2. Subtle cursor-reactive atmospheric pool
      const glow = ctx.createRadialGradient(
        px,
        py,
        0,
        px,
        py,
        Math.max(width, height) * 0.42,
      );
      glow.addColorStop(0, "rgba(190, 242, 100, 0.04)");
      glow.addColorStop(0.5, "rgba(190, 242, 100, 0.01)");
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // 3. Coordinate axes & technical crosshair grid (enhanced definition)
      ctx.strokeStyle = "rgba(255, 255, 255, 0.065)";
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(0, cy);
      ctx.lineTo(width, cy);
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, height);
      ctx.stroke();

      const gridStep = 72;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.075)";
      ctx.lineWidth = 0.75;
      for (let gx = (cx % gridStep) - gridStep; gx < width; gx += gridStep) {
        for (let gy = (cy % gridStep) - gridStep; gy < height; gy += gridStep) {
          ctx.beginPath();
          ctx.moveTo(gx - 3.5, gy);
          ctx.lineTo(gx + 3.5, gy);
          ctx.moveTo(gx, gy - 3.5);
          ctx.lineTo(gx, gy + 3.5);
          ctx.stroke();
        }
      }

      // 4. Concentric orbital rings with varying thickness & travelling highlights
      const minDim = Math.min(width, height);
      const rings = [
        {
          ratio: 0.22,
          width: 0.75,
          dashed: false,
          lime: false,
          speed: 0.00004,
        },
        { ratio: 0.36, width: 1.2, dashed: true, lime: true, speed: -0.000035 },
        {
          ratio: 0.5,
          width: 0.65,
          dashed: false,
          lime: false,
          speed: 0.000025,
        },
      ];
      rings.forEach((ring, idx) => {
        const r = minDim * ring.ratio;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(time * ring.speed);
        ctx.lineWidth = ring.width;
        ctx.strokeStyle = ring.lime
          ? "rgba(190, 242, 100, 0.11)"
          : "rgba(255, 255, 255, 0.075)";
        ctx.setLineDash(ring.dashed ? [5, 9] : []);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        // Subtle travelling highlight arc along the orbital path
        if (idx < 2) {
          const arcStart = time * (idx === 0 ? 0.00025 : -0.00018);
          ctx.setLineDash([]);
          ctx.lineWidth = ring.width + 0.6;
          ctx.strokeStyle = ring.lime
            ? "rgba(190, 242, 100, 0.28)"
            : "rgba(228, 228, 231, 0.2)";
          ctx.beginPath();
          ctx.arc(0, 0, r, arcStart, arcStart + 0.32);
          ctx.stroke();
        }
        ctx.restore();
      });

      // 4b. Interconnected geometric construction hexagon + diagonal chords
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(time * 0.00003 + nx * 0.03);
      const hexR = minDim * 0.42;
      ctx.lineWidth = 0.7;
      ctx.strokeStyle = "rgba(228, 228, 231, 0.065)";
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const hx = Math.cos(a) * hexR;
        const hy = Math.sin(a) * hexR;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.stroke();

      // Diagonal construction chords
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
      for (let i = 0; i < 3; i++) {
        const a1 = (i * Math.PI) / 3;
        const a2 = a1 + Math.PI;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a1) * hexR, Math.sin(a1) * hexR);
        ctx.lineTo(Math.cos(a2) * hexR, Math.sin(a2) * hexR);
        ctx.stroke();

        // Gentle vertex illumination
        ctx.fillStyle = "rgba(190, 242, 100, 0.35)";
        ctx.beginPath();
        ctx.arc(Math.cos(a1) * hexR, Math.sin(a1) * hexR, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 5. Continuously redrawing harmonic mathematical curves
      ctx.setLineDash([]);
      for (let c = 0; c < 2; c++) {
        ctx.strokeStyle =
          c === 0 ? "rgba(228, 228, 231, 0.055)" : "rgba(190, 242, 100, 0.045)";
        ctx.beginPath();
        const amp = height * (0.06 + c * 0.03);
        const freq = 0.0045 + c * 0.002;
        const phase = time * (0.00035 - c * 0.00015) + nx * 0.4;
        for (let x = 0; x <= width; x += 8) {
          const y =
            cy +
            Math.sin(x * freq + phase) *
              amp *
              Math.cos(x * 0.0015 - phase * 0.5);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // 6. Interconnected orbital graph nodes
      for (const n of nodes) {
        if (!reducedMotion) {
          n.angle += n.speed;
        }
        n.x = cx + Math.cos(n.angle) * (width * n.orbitRadiusX);
        n.y = cy + Math.sin(n.angle) * (height * n.orbitRadiusY);

        // Subtle cursor influence on nearby nodes
        const dx = n.x - px;
        const dy = n.y - py;
        const dist = Math.hypot(dx, dy);
        if (dist < 150 && dist > 1) {
          const pull = (1 - dist / 150) * 10;
          n.x += (dx / dist) * pull;
          n.y += (dy / dist) * pull;
        }
      }

      // Connect nearby nodes
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const d = Math.hypot(dx, dy);
          if (d < 140) {
            const alpha = (1 - d / 140) * 0.1;
            ctx.strokeStyle =
              nodes[i].isLime || nodes[j].isLime
                ? `rgba(190, 242, 100, ${(alpha * 1.1).toFixed(3)})`
                : `rgba(228, 228, 231, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }

      // Draw nodes
      for (const n of nodes) {
        ctx.fillStyle = n.isLime
          ? "rgba(190, 242, 100, 0.45)"
          : "rgba(228, 228, 231, 0.25)";
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7. Subtle fading mathematical notation
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      for (const f of FORMULAS) {
        const fx = f.rx * width - nx * 8;
        const fy = f.ry * height - ny * 8;
        const alpha = 0.08 + 0.07 * Math.sin(time * 0.0007 + f.phase);
        ctx.fillStyle = `rgba(212, 212, 216, ${alpha.toFixed(3)})`;
        ctx.fillText(f.text, fx, fy);
      }
    };

    const loop = (time: number) => {
      if (isHidden) {
        rafId = null;
        return;
      }
      renderFrame(time);
      if (!reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pointer.tx = Math.min(
        1,
        Math.max(0, (e.clientX - rect.left) / rect.width),
      );
      pointer.ty = Math.min(
        1,
        Math.max(0, (e.clientY - rect.top) / rect.height),
      );
    };

    const onVisibilityChange = () => {
      isHidden = document.hidden;
      if (!isHidden && !reducedMotion && rafId === null) {
        rafId = requestAnimationFrame(loop);
      }
    };

    resize();
    renderFrame(0);
    if (!reducedMotion) {
      rafId = requestAnimationFrame(loop);
    }

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
