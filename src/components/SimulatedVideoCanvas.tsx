import React, { useEffect, useRef } from 'react';
import {
  CAMERA_POSELIFT_CLIP_MAP,
  POSELIFT_TEST_CLIPS,
  PoseLiftTestClip,
} from '../data/poseliftTestClips';

interface SimulatedVideoCanvasProps {
  cameraId: string;
  poseliftClipId?: string;
  mode: 'live' | 'clip';
  isOnline?: boolean;
  hasAlert?: boolean;
  scrubSec?: number;
  durationSec?: number;
  mlScore?: number;
  showCoordinates?: boolean;
  className?: string;
}

const COCO17_BONES: readonly [number, number][] = [
  [0, 1],
  [0, 2],
  [1, 3],
  [2, 4],
  [5, 6],
  [5, 7],
  [7, 9],
  [6, 8],
  [8, 10],
  [5, 11],
  [6, 12],
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
];

const CAMERA_BACKGROUNDS = [
  '/backgrounds/image_bb7d6f7c.png', // 0: Store entrance
  '/backgrounds/image_b4a5bd82.png', // 1: Main retail aisle
  '/backgrounds/image_248e8f26.png', // 2: Checkout counter lanes
  '/backgrounds/image_ae2f7311.png', // 3: High-angle store overview
  '/backgrounds/image_1cc64545.png', // 4: Grocery canned aisle
  '/backgrounds/image_6856d3d0.png', // 5: Beverage & snack aisle
  '/backgrounds/image_d5eb4147.png', // 6: Stationery & toy aisle
  '/backgrounds/image_03a37ac6.png', // 7: Condiments & bottle shelf
  '/backgrounds/image_a8e1f43d.png', // 8: Produce & refrigerated section
] as const;

const CLIP_BACKDROP_MAP: Record<string, string> = {
  '03_0267': CAMERA_BACKGROUNDS[1],
  '01_0242': CAMERA_BACKGROUNDS[4],
  '04_0213': CAMERA_BACKGROUNDS[5],
  '05_0228': CAMERA_BACKGROUNDS[7],
  '03_0260': CAMERA_BACKGROUNDS[6],
  '04_0302': CAMERA_BACKGROUNDS[8],
  '01_0245': CAMERA_BACKGROUNDS[0],
  '03_0247': CAMERA_BACKGROUNDS[2],
  '04_0237': CAMERA_BACKGROUNDS[3],
  '03_0248': CAMERA_BACKGROUNDS[3],
  '06_0279': CAMERA_BACKGROUNDS[4],
};

function getZoneBackdrop(cameraId: string, poseliftClipId?: string): string {
  if (poseliftClipId && CLIP_BACKDROP_MAP[poseliftClipId]) {
    return CLIP_BACKDROP_MAP[poseliftClipId];
  }
  if (cameraId === 'CAM-01') return CAMERA_BACKGROUNDS[0];
  if (cameraId === 'CAM-02') return CAMERA_BACKGROUNDS[1];
  if (cameraId === 'CAM-03') return CAMERA_BACKGROUNDS[2];
  if (cameraId === 'CAM-04') return CAMERA_BACKGROUNDS[3];
  let hash = 0;
  for (let i = 0; i < cameraId.length; i++) {
    hash = (hash * 31 + cameraId.charCodeAt(i)) >>> 0;
  }
  return CAMERA_BACKGROUNDS[hash % CAMERA_BACKGROUNDS.length];
}

function resolvePoseLiftClip(cameraId: string, poseliftClipId?: string): PoseLiftTestClip {
  if (poseliftClipId && POSELIFT_TEST_CLIPS[poseliftClipId]) {
    return POSELIFT_TEST_CLIPS[poseliftClipId];
  }
  const mappedId = CAMERA_POSELIFT_CLIP_MAP[cameraId] || '03_0267';
  return POSELIFT_TEST_CLIPS[mappedId] || Object.values(POSELIFT_TEST_CLIPS)[0];
}

export const SimulatedVideoCanvas: React.FC<SimulatedVideoCanvasProps> = ({
  cameraId,
  poseliftClipId,
  mode,
  isOnline = true,
  hasAlert = false,
  scrubSec = 5.0,
  durationSec = 13.0,
  mlScore = 0.89,
  showCoordinates = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const imgReadyRef = useRef(false);

  const propsRef = useRef({
    mode,
    isOnline,
    hasAlert,
    scrubSec,
    durationSec,
    mlScore,
    showCoordinates,
    cameraId,
    poseliftClipId,
  });
  propsRef.current = {
    mode,
    isOnline,
    hasAlert,
    scrubSec,
    durationSec,
    mlScore,
    showCoordinates,
    cameraId,
    poseliftClipId,
  };

  useEffect(() => {
    const img = new Image();
    imgReadyRef.current = false;
    img.onload = () => {
      imgRef.current = img;
      imgReadyRef.current = true;
    };
    img.src = getZoneBackdrop(cameraId, poseliftClipId);
  }, [cameraId, poseliftClipId]);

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
        showCoordinates: drawJointCoords,
        cameraId: camId,
        poseliftClipId: clipOverrideId,
      } = propsRef.current;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (!online) {
        ctx.fillStyle = '#0c0c0b';
        ctx.fillRect(0, 0, w, h);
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

      const clip = resolvePoseLiftClip(camId, clipOverrideId);
      const totalFrames = Math.max(1, clip.frames.length);
      const elapsed = (now - startTime) / 1000;
      const camSeed = (camId.charCodeAt(camId.length - 1) || 1) * 7;

      // Map either scrubber progress (clip mode) or continuous playback from frame 0 -> end (live mode)
      const maxCursor = Math.max(1, totalFrames - 1);
      const tNorm =
        curMode === 'clip'
          ? Math.max(0, Math.min(1, curScrub / Math.max(0.5, dur)))
          : ((elapsed * 9) % maxCursor) / maxCursor;

      const fCursor = tNorm * Math.max(0, totalFrames - 1);
      const idxA = Math.min(totalFrames - 1, Math.max(0, Math.floor(fCursor)));
      const idxB = Math.min(totalFrames - 1, idxA + 1);
      const alpha = fCursor - idxA;

      const frameIdA = clip.frames[idxA];
      const frameIdB = clip.frames[idxB];
      const isGtAnomaly = (clip.gt[idxA] ?? 0) > 0;
      const inAnomalyWindow = isGtAnomaly && (curMode === 'clip' || alertActive || clip.anomalyCount > 0);

      // Draw store CCTV zone backdrop with subtle optical stabilization drift
      ctx.save();
      const zoom = 1.03 + Math.sin(elapsed * 0.25 + camSeed) * 0.008;
      const panX = Math.sin(elapsed * 0.18 + camSeed) * 4;
      const panY = Math.cos(elapsed * 0.14 + camSeed) * 2;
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

      // CCTV vignette & subtle contrast grading so skeletons read cleanly
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.2, w * 0.5, h * 0.5, w * 0.72);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0.22)');
      vig.addColorStop(1, 'rgba(0, 0, 0, 0.76)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
      for (let y = 0; y < h; y += 4) {
        ctx.fillRect(0, y, w, 1);
      }

      const skelColor = inAnomalyWindow ? '#ed5145' : '#a5efd9';
      const boxStroke = inAnomalyWindow ? 'rgba(237, 81, 69, 0.92)' : 'rgba(165, 239, 217, 0.74)';
      const boxFill = inAnomalyWindow ? 'rgba(237, 81, 69, 0.14)' : 'rgba(165, 239, 217, 0.06)';

      // Render every tracked PoseLift person present at the current test frame
      const trackEntries = Object.entries(clip.tracks);
      let drawnPersons = 0;

      trackEntries.forEach(([pid, frameMap], personOrder) => {
        const jointsA = frameMap[String(frameIdA)];
        if (!jointsA) return;
        const jointsB = frameMap[String(frameIdB)];

        // Interpolate PoseLift COCO-17 keypoints into canvas pixel space
        const pts: { x: number; y: number; conf: number }[] = jointsA.map((ja, jIdx) => {
          const jb = jointsB?.[jIdx];
          const useInterp = jb && ja[2] >= 0.12 && jb[2] >= 0.12;
          const nx = useInterp ? ja[0] + (jb[0] - ja[0]) * alpha : ja[0];
          const ny = useInterp ? ja[1] + (jb[1] - ja[1]) * alpha : ja[1];
          const conf = ja[2];
          return {
            x: nx * w,
            y: ny * h,
            conf,
          };
        });

        const validPts = pts.filter((pt) => pt.conf >= 0.14);
        if (validPts.length < 4) return;
        drawnPersons++;

        let minX = w;
        let maxX = 0;
        let minY = h;
        let maxY = 0;
        validPts.forEach((pt) => {
          if (pt.x < minX) minX = pt.x;
          if (pt.x > maxX) maxX = pt.x;
          if (pt.y < minY) minY = pt.y;
          if (pt.y > maxY) maxY = pt.y;
        });

        const primaryTrack = clip.primaryPid ? pid === clip.primaryPid : personOrder === 0;

        // Subtle trajectory trail across past 8 PoseLift frames for this subject
        ctx.save();
        ctx.strokeStyle =
          primaryTrack && inAnomalyWindow ? 'rgba(237, 81, 69, 0.42)' : 'rgba(165, 239, 217, 0.30)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        let trailStarted = false;
        for (let back = 10; back >= 0; back -= 2) {
          const histIdx = Math.max(0, idxA - back);
          const histFid = clip.frames[histIdx];
          const hJoints = frameMap[String(histFid)];
          if (!hJoints) continue;
          const lHip = hJoints[11];
          const rHip = hJoints[12];
          if (!lHip || !rHip || (lHip[2] < 0.12 && rHip[2] < 0.12)) continue;
          const hx = ((lHip[0] + rHip[0]) * 0.5) * w;
          const hy = ((lHip[1] + rHip[1]) * 0.5) * h + 18;
          if (!trailStarted) {
            ctx.moveTo(hx, hy);
            trailStarted = true;
          } else {
            ctx.lineTo(hx, hy);
          }
        }
        if (trailStarted) ctx.stroke();
        ctx.restore();

        // Tight dynamic bounding box around detected keypoints
        const bx = Math.max(8, minX - 18);
        const by = Math.max(24, minY - 20);
        const bw = Math.min(w - bx - 8, Math.max(44, maxX - minX + 36));
        const bh = Math.min(h - by - 8, Math.max(64, maxY - minY + 34));

        ctx.fillStyle = primaryTrack ? boxFill : 'rgba(165, 239, 217, 0.04)';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = primaryTrack ? boxStroke : 'rgba(165, 239, 217, 0.58)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.setLineDash([]);

        // Solid corner reticles
        const corner = 10;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(bx, by + corner);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx + corner, by);
        ctx.moveTo(bx + bw - corner, by);
        ctx.lineTo(bx + bw, by);
        ctx.lineTo(bx + bw, by + corner);
        ctx.moveTo(bx, by + bh - corner);
        ctx.lineTo(bx, by + bh);
        ctx.lineTo(bx + corner, by + bh);
        ctx.moveTo(bx + bw - corner, by + bh);
        ctx.lineTo(bx + bw, by + bh);
        ctx.lineTo(bx + bw, by + bh - corner);
        ctx.stroke();

        // Draw anatomical COCO-17 bones from real PoseLift coordinates
        ctx.strokeStyle = primaryTrack ? skelColor : '#a5efd9';
        ctx.lineWidth = 2.1;
        ctx.lineCap = 'round';
        COCO17_BONES.forEach(([aIdx, bIdx]) => {
          const pa = pts[aIdx];
          const pb = pts[bIdx];
          if (!pa || !pb || pa.conf < 0.14 || pb.conf < 0.14) return;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        });

        // Connect nose (0) to virtual neck midpoint(5, 6) for clear head-torso anchor
        const nose = pts[0];
        const ls = pts[5];
        const rs = pts[6];
        if (nose && ls && rs && nose.conf >= 0.14 && ls.conf >= 0.14 && rs.conf >= 0.14) {
          ctx.beginPath();
          ctx.moveTo(nose.x, nose.y);
          ctx.lineTo((ls.x + rs.x) * 0.5, (ls.y + rs.y) * 0.5);
          ctx.stroke();
        }

        // Draw PoseLift joints (wrists highlight coral red when GT anomaly is active)
        pts.forEach((pt, jIdx) => {
          if (pt.conf < 0.14) return;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, jIdx === 0 ? 4.8 : jIdx === 9 || jIdx === 10 ? 3.5 : 2.6, 0, Math.PI * 2);
          ctx.fillStyle =
            (jIdx === 9 || jIdx === 10) && isGtAnomaly && primaryTrack ? '#ed5145' : '#efece6';
          ctx.fill();
        });

        const trackPct =
          primaryTrack && isGtAnomaly
            ? Math.round(Math.max(0.76, score) * 100)
            : clip.anomalyCount === 0
              ? 21
              : Math.max(22, Math.round(score * 32));

        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        ctx.fillStyle = primaryTrack && isGtAnomaly ? '#ed5145' : '#a5efd9';
        ctx.fillText(`TRK:${pid} · ${trackPct}%`, bx, Math.max(16, by - 6));

        if ((drawJointCoords || curMode === 'clip') && primaryTrack) {
          ctx.font = '500 9px "JetBrains Mono", monospace';
          [
            { idx: 0, tag: 'N' },
            { idx: 9, tag: 'LW' },
            { idx: 10, tag: 'RW' },
          ].forEach(({ idx, tag }) => {
            const pt = pts[idx];
            if (!pt || pt.conf < 0.16) return;
            const nx = (pt.x / w).toFixed(2);
            const ny = (pt.y / h).toFixed(2);
            const label = `${tag}[${nx},${ny}]`;
            const lw = ctx.measureText(label).width + 6;
            const lx = Math.min(w - lw - 4, pt.x + 6);
            const ly = Math.max(12, Math.min(h - 6, pt.y - 4));
            ctx.fillStyle = 'rgba(4, 5, 3, 0.72)';
            ctx.fillRect(lx, ly - 9, lw, 11);
            ctx.fillStyle = idx === 9 || idx === 10 ? '#ebdb78' : '#efece6';
            ctx.fillText(label, lx + 3, ly - 1);
          });
        }
      });

      // Top-left PoseLift Test frame & clip identifier
      const lastFrame = clip.frames[clip.frames.length - 1] ?? totalFrames;
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(239, 236, 230, 0.88)';
      ctx.fillText(
        `POSELIFT TEST ${clip.clipId} · F${String(frameIdA).padStart(3, '0')}/${String(lastFrame).padStart(3, '0')}${drawnPersons > 1 ? ` · ${drawnPersons}P` : ''}`,
        14,
        21
      );

      // Top-right GT / anomaly status indicator dot
      if (Math.floor(elapsed * 2) % 2 === 0 || curMode === 'clip') {
        ctx.beginPath();
        ctx.arc(w - 18, 17, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = isGtAnomaly ? '#ed5145' : '#5fb477';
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
