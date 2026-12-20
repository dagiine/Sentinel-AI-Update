import { jsPDF } from 'jspdf';
import type { AiIncidentReport } from './aiReport';
import type { Lang } from './i18n';

const PAGE_W = 1240; // A4 width at ~150 DPI
const PAGE_H = 1754; // A4 height at ~150 DPI
const MARGIN_X = 88;
const MARGIN_TOP = 84;
const MARGIN_BOTTOM = 84;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FONT_STACK =
  '"Plus Jakarta Sans", "Noto Sans", "DejaVu Sans", "Segoe UI", -apple-system, BlinkMacSystemFont, Arial, sans-serif';
const MONO_STACK =
  '"JetBrains Mono", "DejaVu Sans Mono", ui-monospace, Menlo, Consolas, monospace';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = String(text || '').split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Handle extremely long unbroken words
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function getRiskPalette(risk: string) {
  const norm = risk.trim().toLowerCase();
  if (norm === 'high' || norm === 'өндөр') {
    return { bg: '#fdecec', border: '#f5c2c0', text: '#b42318' };
  }
  if (norm === 'medium' || norm === 'дунд') {
    return { bg: '#fef7e0', border: '#ecd496', text: '#8a5d0e' };
  }
  return { bg: '#eaf7ef', border: '#b7dec5', text: '#1f6b41' };
}

function formatDateTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace('T', ' ');
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

export async function exportAiReportToPdf(
  report: AiIncidentReport,
  lang: Lang
): Promise<string> {
  if (typeof document === 'undefined') {
    throw new Error('PDF export requires a browser environment.');
  }

  // Wait briefly for web fonts so Cyrillic renders crisply
  if (document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 600)),
    ]);
  }

  const pages: HTMLCanvasElement[] = [];

  const createPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize canvas for PDF export.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);
    pages.push(canvas);
    return { canvas, ctx };
  };

  let { ctx } = createPage();
  let y = MARGIN_TOP;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > PAGE_H - MARGIN_BOTTOM - 64) {
      ({ ctx } = createPage());
      y = MARGIN_TOP;
    }
  };

  // Top Header Bar
  ctx.fillStyle = '#161616';
  ctx.font = `700 22px ${FONT_STACK}`;
  ctx.fillText('SENTINEL AI', MARGIN_X, y + 20);

  ctx.fillStyle = '#65635e';
  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.textAlign = 'right';
  ctx.fillText(
    lang === 'en' ? 'INCIDENT REPORT' : 'ҮЙЛ ЯВДЛЫН ТОВЧ ТАЙЛАН',
    PAGE_W - MARGIN_X,
    y + 20
  );
  ctx.textAlign = 'left';

  y += 42;
  ctx.fillStyle = '#161616';
  ctx.fillRect(MARGIN_X, y, CONTENT_W, 3);
  y += 38;

  // Main Headline
  ctx.fillStyle = '#161616';
  ctx.font = `700 34px ${FONT_STACK}`;
  const headlineLines = wrapText(ctx, report.event_label, CONTENT_W);
  for (const line of headlineLines) {
    ctx.fillText(line, MARGIN_X, y + 28);
    y += 44;
  }
  y += 10;

  // Status + Risk Badges Row
  let bx = MARGIN_X;
  const drawPill = (text: string, bg: string, border: string, fg: string) => {
    ctx.font = `600 18px ${FONT_STACK}`;
    const tw = ctx.measureText(text).width;
    const pw = tw + 30;
    const ph = 38;
    drawRoundedRect(ctx, bx, y, pw, ph, 8);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.fillText(text, bx + 15, y + 25);
    bx += pw + 12;
  };

  const riskColors = getRiskPalette(report.detection.risk_level);
  drawPill(report.detection.risk_level, riskColors.bg, riskColors.border, riskColors.text);
  drawPill(report.detection.status, '#f7f5f0', '#d7d3ca', '#161616');
  drawPill(report.alert_id, '#f7f5f0', '#e7e4de', '#5e5c57');
  y += 66;

  // Metadata Box (2 rows x 2 cols — clean & readable)
  const metaItems = [
    {
      label: lang === 'en' ? 'Camera' : 'Камер',
      value: report.detection.camera_location
        ? `${report.detection.camera_id} · ${report.detection.camera_location}`
        : report.detection.camera_id,
    },
    {
      label: lang === 'en' ? 'Date & Time' : 'Огноо, цаг',
      value: `${report.detection.date} · ${report.detection.time}`,
      mono: true,
    },
    {
      label: lang === 'en' ? 'Alert Confidence' : 'Сэжигтэй магадлал',
      value: `${Math.round((Number(report.detection.anomaly_score) || 0) * 100)}%`,
      mono: true,
    },
    {
      label: lang === 'en' ? 'Duration' : 'Үргэлжилсэн хугацаа',
      value: `${report.detection.event_duration} ${lang === 'en' ? 'seconds' : 'секунд'}`,
      mono: true,
    },
  ];

  const metaBoxH = 166;
  ensureSpace(metaBoxH + 24);
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, metaBoxH, 16);
  ctx.fillStyle = '#f7f5f0';
  ctx.fill();
  ctx.strokeStyle = '#e7e4de';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const colW = (CONTENT_W - 64) / 2;
  metaItems.forEach((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const ix = MARGIN_X + 32 + col * (colW + 24);
    const iy = y + 36 + row * 68;
    ctx.fillStyle = '#65635e';
    ctx.font = `600 16px ${FONT_STACK}`;
    ctx.fillText(item.label, ix, iy);
    ctx.fillStyle = '#161616';
    ctx.font = `600 22px ${item.mono ? MONO_STACK : FONT_STACK}`;
    const trimmedVal =
      ctx.measureText(item.value).width > colW - 8
        ? item.value.slice(0, 32) + '…'
        : item.value;
    ctx.fillText(trimmedVal, ix, iy + 30);
  });
  y += metaBoxH + 42;

  // Section 1: Summary
  const drawSectionHeading = (title: string) => {
    ensureSpace(48);
    ctx.fillStyle = '#65635e';
    ctx.font = `700 17px ${FONT_STACK}`;
    ctx.fillText(title.toUpperCase(), MARGIN_X, y + 16);
    y += 34;
  };

  drawSectionHeading(lang === 'en' ? 'What Happened' : 'Юу болсон бэ?');
  ctx.fillStyle = '#161616';
  ctx.font = `400 24px ${FONT_STACK}`;
  const summaryLines = wrapText(ctx, report.ai_summary, CONTENT_W);
  for (const line of summaryLines) {
    ensureSpace(38);
    ctx.fillText(line, MARGIN_X, y + 20);
    y += 36;
  }
  y += 28;

  // Section 2: Why Flagged (soft highlighted box)
  if (report.why_flagged) {
    ctx.font = `400 22px ${FONT_STACK}`;
    const whyLines = wrapText(ctx, report.why_flagged, CONTENT_W - 56);
    const boxH = whyLines.length * 34 + 78;
    ensureSpace(boxH + 20);

    drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, boxH, 14);
    ctx.fillStyle = '#faf9f6';
    ctx.fill();
    ctx.strokeStyle = '#e7e4de';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#65635e';
    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillText(
      (lang === 'en' ? 'Why It Was Flagged' : 'Яагаад анхааруулсан бэ?').toUpperCase(),
      MARGIN_X + 28,
      y + 34
    );

    ctx.fillStyle = '#333230';
    ctx.font = `400 22px ${FONT_STACK}`;
    let ly = y + 66;
    for (const line of whyLines) {
      ctx.fillText(line, MARGIN_X + 28, ly);
      ly += 34;
    }
    y += boxH + 36;
  }

  // Section 3: Recommended Actions
  if (report.recommended_actions.length > 0) {
    drawSectionHeading(lang === 'en' ? 'Next Steps for Staff' : 'Дараа нь юу хийх вэ?');
    for (let i = 0; i < report.recommended_actions.length; i++) {
      ctx.font = `400 22px ${FONT_STACK}`;
      const stepLines = wrapText(ctx, report.recommended_actions[i], CONTENT_W - 58);
      const stepH = Math.max(40, stepLines.length * 34 + 12);
      ensureSpace(stepH + 14);

      drawRoundedRect(ctx, MARGIN_X, y + 2, 36, 36, 8);
      ctx.fillStyle = '#161616';
      ctx.fill();
      ctx.fillStyle = '#efece6';
      ctx.font = `700 19px ${MONO_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(i + 1), MARGIN_X + 18, y + 26);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#161616';
      ctx.font = `400 22px ${FONT_STACK}`;
      let sy = y + 26;
      for (const line of stepLines) {
        ctx.fillText(line, MARGIN_X + 54, sy);
        sy += 34;
      }
      y += stepH + 14;
    }
    y += 18;
  }

  // Disclaimer Box
  ctx.font = `400 19px ${FONT_STACK}`;
  const discLines = wrapText(ctx, report.disclaimer, CONTENT_W - 56);
  const discH = discLines.length * 30 + 36;
  ensureSpace(discH + 20);
  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_W, discH, 12);
  ctx.fillStyle = '#fef9ec';
  ctx.fill();
  ctx.strokeStyle = '#ecd496';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#744e0c';
  ctx.font = `500 19px ${FONT_STACK}`;
  let dy = y + 32;
  for (const line of discLines) {
    ctx.fillText(line, MARGIN_X + 28, dy);
    dy += 30;
  }

  // Draw Footer on every page
  const generatedStr = formatDateTime(report.generated_at);
  pages.forEach((canvas, idx) => {
    const pCtx = canvas.getContext('2d');
    if (!pCtx) return;
    const fy = PAGE_H - MARGIN_BOTTOM;
    pCtx.fillStyle = '#e7e4de';
    pCtx.fillRect(MARGIN_X, fy - 38, CONTENT_W, 1.5);
    pCtx.fillStyle = '#65635e';
    pCtx.font = `500 16px ${FONT_STACK}`;
    pCtx.fillText(
      `Generated by Gemini API • Sentinel AI${generatedStr ? ` · ${generatedStr}` : ''}`,
      MARGIN_X,
      fy - 10
    );
    pCtx.textAlign = 'right';
    pCtx.fillText(`${idx + 1} / ${pages.length}`, PAGE_W - MARGIN_X, fy - 10);
    pCtx.textAlign = 'left';
  });

  // Build A4 PDF with jsPDF
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((canvas, idx) => {
    if (idx > 0) pdf.addPage();
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const safeId = report.alert_id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `sentinel-report-${safeId}.pdf`;
  pdf.save(filename);
  return filename;
}
