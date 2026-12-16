import React, { useEffect, useRef } from 'react';

interface SimulatedVideoCanvasProps {
  cameraId: string;
  mode: 'live' | 'clip';
  isOnline?: boolean;
  hasAlert?: boolean;
  scrubSec?: number;
  durationSec?: number;
  mlScore?: number;
  className?: string;
}

function getZoneBackdrop(cameraId: string): string {
  if (cameraId === 'CAM-01') return '/src/assets/images/zone_entrance_arch_1797433661448.jpg';
  if (cameraId === 'CAM-03') return '/src/assets/images/zone_checkout_desk_1797433660550.jpg';
  if (cameraId === 'CAM-04') return '/src/assets/images/zone_warehouse_cctv_1797434938150.jpg';
  return '/src/assets/images/camera_aisle_preview_1797388133578.jpg';
}

export const SimulatedVideoCanvas: React.FC<SimulatedVideoCanvasProps> = ({
  cameraId,
  mode,
  isOnline = true,
  hasAlert = false,
  scrubSec = 5.0,
  durationSec = 13.0,
  mlScore = 0.89,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const imgReadyRef = useRef(false);

  // Keep dynamic props accessible inside rAF without restarting loop
  const propsRef = useRef({ mode, isOnline, hasAlert, scrubSec, durationSec, mlScore, cameraId });
  propsRef.current = { mode, isOnline, hasAlert, scrubSec, durationSec, mlScore, cameraId };

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    imgReadyRef.current = false;
    img.onload = () => {
      imgRef.current = img;
      imgReadyRef.current = true;
    };
    img.src = getZoneBackdrop(cameraId);
  }, [cameraId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const startTime = performance.now();

    const drawFrame = (now: number) => {
      const {
        mode: curMode,
        isOnline: online,
        hasAlert: alertActive,
        scrubSec: curScrub,
        durationSec: dur,
        mlScore: score,
        cameraId: camId,
      } = propsRef.current;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (!online) {
        ctx.fillStyle = '#0c0c0b';
        ctx.fillRect(0, 0, w, h);
        // Subtle offline static bar
        const scanY = ((now * 0.05) % (h + 40)) - 20;
        const grad = ctx.createLinearGradient(0, scanY - 12, 0, scanY + 12);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.5, 'rgba(255,255,255,0.04)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, scanY - 12, w, 24);
        rafId = requestAnimationFrame(drawFrame);
        return;
      }

      const elapsed = (now - startTime) / 1000;
      // Compute normalized timeline progress (0..1)
      const camSeed = (camId.charCodeAt(camId.length - 1) || 1) * 1.7;
      const tNorm =
        curMode === 'clip'
          ? Math.max(0, Math.min(1, curScrub / Math.max(1, dur)))
          : ((elapsed * 0.11 + camSeed * 0.15) % 1);

      // Draw CCTV background with subtle pan & breathing zoom
      ctx.save();
      const zoom = 1.03 + Math.sin(elapsed * 0.35 + camSeed) * 0.012;
      const panX = Math.sin(elapsed * 0.25 + camSeed) * 6;
      const panY = Math.cos(elapsed * 0.2 + camSeed) * 3;
      if (imgReadyRef.current && imgRef.current) {
        const iw = imgRef.current.width;
        const ih = imgRef.current.height;
        const scale = Math.max(w / iw, h / ih) * zoom;
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(imgRef.current, (w - dw) / 2 + panX, (h - dh) / 2 + panY, dw, dh);
      } else {
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#181816');
        bg.addColorStop(1, '#090908');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();

      // CCTV contrast vignette & grading
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.2, w * 0.5, h * 0.5, w * 0.72);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0.16)');
      vig.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      // Subtle rolling horizontal scanlines
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1);
      }

      // Compute subject motion & PoseLift skeleton coordinates
      const inAnomalyWindow =
        curMode === 'clip'
          ? curScrub >= 4.5 && curScrub <= 8.5
          : alertActive && Math.sin(elapsed * 1.1) > -0.15;

      // Person X trajectory across aisle
      let px = w * (0.24 + tNorm * 0.52);
      let py = h * 0.42;
      let torsoLean = 0;
      let reachExtend = 0;
      let walkSwing = Math.sin(tNorm * Math.PI * 10);

      if (curMode === 'clip') {
        if (curScrub < 5.0) {
          const p = curScrub / 5.0;
          px = w * (0.22 + p * 0.28);
          py = h * (0.45 - p * 0.03);
        } else if (curScrub <= 8.0) {
          const p = (curScrub - 5.0) / 3.0;
          px = w * 0.5 + Math.sin(p * Math.PI) * 10;
          py = h * 0.42;
          torsoLean = Math.sin(p * Math.PI) * 16;
          reachExtend = Math.sin(p * Math.PI) * 28;
          walkSwing = 0.2;
        } else {
          const p = (curScrub - 8.0) / 5.0;
          px = w * (0.5 + p * 0.32);
          py = h * (0.42 + p * 0.04);
        }
      } else {
        px = w * (0.3 + Math.sin(elapsed * 0.45 + camSeed) * 0.18);
        py = h * (0.43 + Math.cos(elapsed * 0.9 + camSeed) * 0.015);
        torsoLean = inAnomalyWindow ? Math.sin(elapsed * 2.6) * 14 : Math.sin(elapsed * 1.2) * 4;
        reachExtend = inAnomalyWindow ? 18 + Math.sin(elapsed * 3.1) * 10 : Math.sin(elapsed * 1.5) * 6;
      }

      const skelColor = inAnomalyWindow ? '#ed5145' : '#a5efd9';
      const boxStroke = inAnomalyWindow ? 'rgba(237, 81, 69, 0.92)' : 'rgba(165, 239, 217, 0.72)';
      const boxFill = inAnomalyWindow ? 'rgba(237, 81, 69, 0.14)' : 'rgba(165, 239, 217, 0.06)';

      // Draw translucent motion trail behind subject
      ctx.save();
      ctx.strokeStyle = inAnomalyWindow ? 'rgba(237, 81, 69, 0.4)' : 'rgba(165, 239, 217, 0.28)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(w * 0.25, h * 0.72);
      ctx.quadraticCurveTo(px - 28, h * 0.7, px, py + 95);
      ctx.stroke();
      ctx.restore();

      // Silhouette body backing
      ctx.save();
      ctx.fillStyle = 'rgba(14, 16, 15, 0.55)';
      ctx.beginPath();
      ctx.ellipse(px, py + 98, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Bounding Box with corner brackets
      const bx = px - 38;
      const by = py - 58;
      const bw = 76;
      const bh = 160;
      ctx.fillStyle = boxFill;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = boxStroke;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.setLineDash([]);

      // Solid corner reticles
      const corner = 11;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(bx, by + corner);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + corner, by);
      // Top-right
      ctx.moveTo(bx + bw - corner, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + corner);
      // Bottom-left
      ctx.moveTo(bx, by + bh - corner);
      ctx.lineTo(bx, by + bh);
      ctx.lineTo(bx + corner, by + bh);
      // Bottom-right
      ctx.moveTo(bx + bw - corner, by + bh);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + bw, by + bh - corner);
      ctx.stroke();

      // Articulated 17-point PoseLift Skeleton
      const head = { x: px + torsoLean * 0.4, y: py - 38 };
      const neck = { x: px + torsoLean * 0.3, y: py - 22 };
      const lShoulder = { x: neck.x - 16, y: neck.y + 4 };
      const rShoulder = { x: neck.x + 16, y: neck.y + 4 };
      const lElbow = { x: lShoulder.x - 9, y: lShoulder.y + 22 - walkSwing * 5 };
      const lHand = { x: lElbow.x - 4 + reachExtend * 0.3, y: lElbow.y + 20 };
      const rElbow = { x: rShoulder.x + 10 + reachExtend * 0.45, y: rShoulder.y + 18 - reachExtend * 0.25 };
      const rHand = { x: rElbow.x + 10 + reachExtend * 0.55, y: rElbow.y - reachExtend * 0.4 };
      const pelvis = { x: px, y: py + 28 };
      const lKnee = { x: pelvis.x - 10 + walkSwing * 8, y: pelvis.y + 32 };
      const rKnee = { x: pelvis.x + 10 - walkSwing * 8, y: pelvis.y + 32 };
      const lFoot = { x: lKnee.x - 2 + walkSwing * 11, y: pelvis.y + 66 };
      const rFoot = { x: rKnee.x + 2 - walkSwing * 11, y: pelvis.y + 66 };

      const bones: [{ x: number; y: number }, { x: number; y: number }][] = [
        [head, neck],
        [lShoulder, rShoulder],
        [neck, pelvis],
        [lShoulder, lElbow],
        [lElbow, lHand],
        [rShoulder, rElbow],
        [rElbow, rHand],
        [pelvis, lKnee],
        [lKnee, lFoot],
        [pelvis, rKnee],
        [rKnee, rFoot],
      ];

      ctx.strokeStyle = skelColor;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      bones.forEach(([a, b]) => {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      });

      const joints = [head, neck, lShoulder, rShoulder, lElbow, lHand, rElbow, rHand, pelvis, lKnee, rKnee, lFoot, rFoot];
      joints.forEach((pt, idx) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, idx === 0 ? 5.5 : 2.8, 0, Math.PI * 2);
        ctx.fillStyle = idx === 7 && inAnomalyWindow ? '#ed5145' : '#efece6';
        ctx.fill();
      });

      // Live tracking label above bounding box
      const livePct = curMode === 'clip'
        ? inAnomalyWindow
          ? Math.round(score * 100)
          : Math.max(24, Math.round(score * 48))
        : alertActive
          ? Math.round(74 + Math.sin(elapsed * 2) * 12)
          : Math.round(22 + Math.sin(elapsed * 1.4) * 8);

      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillStyle = inAnomalyWindow ? '#ed5145' : '#a5efd9';
      ctx.fillText(`ID:01 · ${livePct}%`, bx, by - 7);

      // Subtle corner REC indicator & live millisecond counter
      const ms = String(Math.floor((now % 1000))).padStart(3, '0');
      const d = new Date();
      const ts = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${ms}`;
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(239, 236, 230, 0.8)';
      ctx.fillText(`${curMode === 'clip' ? 'CLIP' : 'LIVE'} ${ts}`, 14, 22);

      // Red recording indicator dot in top-right corner of canvas feed
      if (Math.floor(elapsed * 2) % 2 === 0 || curMode === 'clip') {
        ctx.beginPath();
        ctx.arc(w - 20, 18, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = inAnomalyWindow ? '#ed5145' : '#5fb477';
        ctx.fill();
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={640}
      height={360}
      className={`block w-full h-full object-cover ${className}`}
    />
  );
};
