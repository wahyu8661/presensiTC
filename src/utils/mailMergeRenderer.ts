import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import JSZip from 'jszip';

export type BarcodeType = 'code128' | 'qr';
export type MergeFieldId = 'name' | 'group' | 'barcode';
export type CardPresetId = 'attaufiq_portrait' | 'attaufiq_landscape' | 'attaufiq_ivory' | 'custom';

export interface TextElementLayout {
  visible: boolean;
  x: number; // percentage 0..100 (center/anchor X)
  y: number; // percentage 0..100 (vertical center Y)
  fontSize: number; // relative to canvas height (px at base width)
  color: string;
  bold: boolean;
  align: 'left' | 'center' | 'right';
  prefix: string;
  strokeEnabled?: boolean;
  strokeColor?: string;
  strokeWidth?: number; // outer stroke thickness in px (1..12)
  shadowEnabled?: boolean;
  shadowColor?: string;
  shadowBlur?: number; // shadow blur in px (0..24)
  shadowOffsetX?: number; // horizontal offset in px (-16..16)
  shadowOffsetY?: number; // vertical offset in px (-16..16)
}

export interface BarcodeElementLayout {
  visible: boolean;
  type: BarcodeType;
  x: number; // percentage 0..100 (center X)
  y: number; // percentage 0..100 (center Y)
  widthPct: number; // width % of card width
  heightPct: number; // height % of card height
  showCodeText: boolean;
  showWhiteBox: boolean;
  barColor: string;
  codeTextColor: string;
}

export interface MailMergeLayout {
  presetId: CardPresetId;
  cardWidth: number;
  cardHeight: number;
  headerTitle: string;
  eventSubtitle: string;
  footerText: string;
  bgDataUrl: string | null; // custom uploaded template image (.jpg/.png)
  name: TextElementLayout;
  group: TextElementLayout;
  barcode: BarcodeElementLayout;
}

export interface CardStudentRecord {
  id: string;
  name: string;
  group: string; // kelas
  code: string; // auto-generated ID code
  roleLabel?: string;
}

export function createDefaultMailMergeLayout(
  presetId: CardPresetId = 'attaufiq_portrait',
  headerTitle = 'Sekolah Islam Plus Tahfizh Attaufiq',
  eventSubtitle = 'Kartu Peserta Acara'
): MailMergeLayout {
  if (presetId === 'attaufiq_landscape') {
    return {
      presetId,
      cardWidth: 1000,
      cardHeight: 630,
      headerTitle,
      eventSubtitle,
      footerText: 'Tunjukkan kartu saat presensi',
      bgDataUrl: null,
      name: {
        visible: true,
        x: 34,
        y: 50,
        fontSize: 42,
        color: '#102380',
        bold: true,
        align: 'center',
        prefix: '',
        strokeEnabled: false,
        strokeColor: '#FFFFFF',
        strokeWidth: 4,
        shadowEnabled: false,
        shadowColor: '#000000',
        shadowBlur: 8,
        shadowOffsetX: 0,
        shadowOffsetY: 3,
      },
      group: {
        visible: true,
        x: 34,
        y: 62,
        fontSize: 26,
        color: '#A87C2C',
        bold: true,
        align: 'center',
        prefix: 'Kelas ',
        strokeEnabled: false,
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        shadowEnabled: false,
        shadowColor: '#000000',
        shadowBlur: 6,
        shadowOffsetX: 0,
        shadowOffsetY: 2,
      },
      barcode: {
        visible: true,
        type: 'qr',
        x: 77,
        y: 56,
        widthPct: 30,
        heightPct: 48,
        showCodeText: true,
        showWhiteBox: true,
        barColor: '#102380',
        codeTextColor: '#102380',
      },
    };
  }

  return {
    presetId,
    cardWidth: 650,
    cardHeight: 1000,
    headerTitle,
    eventSubtitle,
    footerText: 'Tunjukkan kartu saat presensi',
    bgDataUrl: null,
    name: {
      visible: true,
      x: 50,
      y: 36,
      fontSize: 38,
      color: '#102380',
      bold: true,
      align: 'center',
      prefix: '',
      strokeEnabled: false,
      strokeColor: '#FFFFFF',
      strokeWidth: 4,
      shadowEnabled: false,
      shadowColor: '#000000',
      shadowBlur: 8,
      shadowOffsetX: 0,
      shadowOffsetY: 3,
    },
    group: {
      visible: true,
      x: 50,
      y: 44,
      fontSize: 25,
      color: '#A87C2C',
      bold: true,
      align: 'center',
      prefix: 'Kelas ',
      strokeEnabled: false,
      strokeColor: '#FFFFFF',
      strokeWidth: 3,
      shadowEnabled: false,
      shadowColor: '#000000',
      shadowBlur: 6,
      shadowOffsetX: 0,
      shadowOffsetY: 2,
    },
    barcode: {
      visible: true,
      type: 'qr',
      x: 50,
      y: 72,
      widthPct: 48,
      heightPct: 31,
      showCodeText: true,
      showWhiteBox: true,
      barColor: '#102380',
      codeTextColor: '#102380',
    },
  };
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawAttaufiqBackground(
  ctx: CanvasRenderingContext2D,
  layout: MailMergeLayout
) {
  const { cardWidth: W, cardHeight: H, presetId } = layout;

  if (presetId === 'attaufiq_ivory') {
    ctx.fillStyle = '#FBF6EA';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#A87C2C';
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 18, W - 36, H - 36);
    ctx.fillStyle = '#102380';
    ctx.fillRect(0, 0, W, 16);
    ctx.fillStyle = '#FDD000';
    ctx.fillRect(0, 16, W, 6);
    ctx.fillStyle = '#102380';
    ctx.fillRect(0, H - 16, W, 16);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#102380';
    ctx.font = `700 ${Math.round(W * 0.044)}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText(layout.headerTitle || 'Attaufiq', W / 2, H * 0.14);
    ctx.fillStyle = '#A87C2C';
    ctx.font = `600 ${Math.round(W * 0.032)}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText(layout.eventSubtitle || 'Kartu Peserta', W / 2, H * 0.19);
    ctx.fillStyle = '#D8C79B';
    ctx.fillRect(W * 0.28, H * 0.22, W * 0.44, 2);

    ctx.fillStyle = '#64748B';
    ctx.font = `500 ${Math.round(W * 0.025)}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText(layout.footerText || '', W / 2, H * 0.935);
    return;
  }

  if (presetId === 'attaufiq_landscape') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    // Subtle geometric crest arc
    ctx.save();
    ctx.strokeStyle = '#10238012';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W, H, 260, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(W, H, 330, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Header band
    ctx.fillStyle = '#102380';
    ctx.fillRect(0, 0, W, H * 0.24);
    ctx.fillStyle = '#FDD000';
    ctx.fillRect(0, H * 0.24, W, 8);

    // Bottom footer strip
    ctx.fillStyle = '#FBF6EA';
    ctx.fillRect(0, H * 0.89, W, H * 0.11);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.89);
    ctx.lineTo(W, H * 0.89);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(H * 0.052)}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText(layout.headerTitle || 'Attaufiq', 48, H * 0.105);

    ctx.fillStyle = '#FDD000';
    ctx.font = `600 ${Math.round(H * 0.033)}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText(layout.eventSubtitle || 'Kartu Peserta', 48, H * 0.175);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.font = `500 ${Math.round(H * 0.026)}px "Plus Jakarta Sans", Arial, sans-serif`;
    ctx.fillText(layout.footerText || '', W / 2, H * 0.955);

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
    return;
  }

  // Default: attaufiq_portrait
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative arcs
  ctx.save();
  ctx.strokeStyle = '#10238010';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(W, 0, 210, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, H, 190, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Header Royal Navy + Gold Stripe
  ctx.fillStyle = '#102380';
  ctx.fillRect(0, 0, W, H * 0.235);
  ctx.fillStyle = '#FDD000';
  ctx.fillRect(0, H * 0.235, W, 10);

  // Lanyard slot guide
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, W / 2 - 44, 22, 88, 12, 6);
  ctx.fill();

  // Soft ivory bottom area behind barcode
  ctx.fillStyle = '#FBF6EA';
  ctx.fillRect(0, H * 0.6, W, H * 0.31);
  ctx.strokeStyle = '#F3ECD9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, H * 0.6);
  ctx.lineTo(W, H * 0.6);
  ctx.stroke();

  // Navy footer cap
  ctx.fillStyle = '#102380';
  ctx.fillRect(0, H * 0.91, W, H * 0.09);

  // Header typography
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(W * 0.044)}px "Plus Jakarta Sans", Arial, sans-serif`;
  ctx.fillText(layout.headerTitle || 'Attaufiq', W / 2, H * 0.118, W - 70);

  ctx.fillStyle = '#FDD000';
  ctx.font = `600 ${Math.round(W * 0.032)}px "Plus Jakarta Sans", Arial, sans-serif`;
  ctx.fillText(layout.eventSubtitle || 'Kartu Peserta', W / 2, H * 0.175, W - 70);

  // Footer text
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `500 ${Math.round(W * 0.025)}px "Plus Jakarta Sans", Arial, sans-serif`;
  ctx.fillText(layout.footerText || '', W / 2, H * 0.962, W - 60);

  // Border hairline
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, W - 3, H - 3);
}

function drawStyledText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  style: TextElementLayout
) {
  ctx.save();
  const hasStroke = Boolean(style.strokeEnabled) && (style.strokeWidth ?? 0) > 0;
  const hasShadow = Boolean(style.shadowEnabled);

  if (hasShadow) {
    ctx.shadowColor = style.shadowColor || 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = Math.max(0, style.shadowBlur ?? 8);
    ctx.shadowOffsetX = style.shadowOffsetX ?? 0;
    ctx.shadowOffsetY = style.shadowOffsetY ?? 3;
  }

  if (hasStroke) {
    ctx.strokeStyle = style.strokeColor || '#FFFFFF';
    ctx.lineWidth = Math.max(1, style.strokeWidth ?? 4) * 2;
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.strokeText(text, x, y, maxWidth);

    // Disable shadow on fill pass so shadow is cast once cleanly behind the outline
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }

  ctx.fillStyle = style.color || '#102380';
  ctx.fillText(text, x, y, maxWidth);
  ctx.restore();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  style: TextElementLayout,
  maxLines = 2
) {
  const words = text.trim().split(/\s+/);
  if (!words.length || !words[0]) return;
  const lines: string[] = [];
  let line = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i];
      if (lines.length === maxLines - 1) break;
    }
  }
  lines.push(line);
  const finalLines = lines.slice(0, maxLines);
  const totalH = (finalLines.length - 1) * lineHeight;
  finalLines.forEach((ln, idx) => {
    drawStyledText(ctx, ln, x, y - totalH / 2 + idx * lineHeight, maxWidth, style);
  });
}

export async function renderMailMergeCardCanvas(
  student: CardStudentRecord,
  layout: MailMergeLayout
): Promise<HTMLCanvasElement> {
  const W = Math.max(300, Math.round(layout.cardWidth));
  const H = Math.max(200, Math.round(layout.cardHeight));

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // 1. Background image or built-in Attaufiq preset
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  if (layout.bgDataUrl) {
    const img = await loadImg(layout.bgDataUrl);
    if (img) {
      ctx.drawImage(img, 0, 0, W, H);
    } else {
      drawAttaufiqBackground(ctx, layout);
    }
  } else {
    drawAttaufiqBackground(ctx, layout);
  }

  // 2. Barcode / QR Code layer
  if (layout.barcode.visible && student.code.trim()) {
    const bxCenter = (layout.barcode.x / 100) * W;
    const byCenter = (layout.barcode.y / 100) * H;
    const boxW = (layout.barcode.widthPct / 100) * W;
    const boxH = (layout.barcode.heightPct / 100) * H;
    const boxX = bxCenter - boxW / 2;
    const boxY = byCenter - boxH / 2;

    if (layout.barcode.showWhiteBox) {
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      roundRect(ctx, boxX, boxY, boxW, boxH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const padX = Math.max(8, boxW * 0.06);
    const padY = Math.max(8, boxH * 0.08);
    const codeTextReserve = layout.barcode.showCodeText ? Math.max(20, boxH * 0.2) : 0;

    if (layout.barcode.type === 'qr') {
      const qrSize = Math.max(
        40,
        Math.min(boxW - padX * 2, boxH - padY * 2 - codeTextReserve)
      );
      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, student.code, {
        width: Math.round(qrSize * 1.5),
        margin: 1,
        errorCorrectionLevel: 'H',
        color: { dark: layout.barcode.barColor || '#0F172A', light: '#FFFFFF' },
      });
      ctx.drawImage(
        qrCanvas,
        bxCenter - qrSize / 2,
        boxY + (boxH - codeTextReserve - qrSize) / 2,
        qrSize,
        qrSize
      );
    } else {
      const bcCanvas = document.createElement('canvas');
      try {
        JsBarcode(bcCanvas, student.code, {
          format: 'CODE128',
          lineColor: layout.barcode.barColor || '#0F172A',
          background: '#FFFFFF',
          width: 3,
          height: 110,
          displayValue: false,
          margin: 4,
        });
        const innerW = Math.max(40, boxW - padX * 2);
        const innerH = Math.max(28, boxH - padY * 2 - codeTextReserve);
        ctx.drawImage(
          bcCanvas,
          bxCenter - innerW / 2,
          boxY + (boxH - codeTextReserve - innerH) / 2,
          innerW,
          innerH
        );
      } catch {
        // Fallback text if invalid barcode chars
        ctx.textAlign = 'center';
        ctx.fillStyle = '#B91C1C';
        ctx.font = '600 18px "JetBrains Mono", monospace';
        ctx.fillText(student.code, bxCenter, byCenter);
      }
    }

    if (layout.barcode.showCodeText) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = layout.barcode.codeTextColor || '#102380';
      const fontSz = Math.max(12, Math.min(24, Math.round(boxH * 0.13)));
      ctx.font = `600 ${fontSz}px "JetBrains Mono", monospace`;
      ctx.fillText(student.code, bxCenter, boxY + boxH - codeTextReserve * 0.52);
    }
  }

  // 3. Name layer
  if (layout.name.visible && student.name.trim()) {
    const nx = (layout.name.x / 100) * W;
    const ny = (layout.name.y / 100) * H;
    ctx.textAlign = layout.name.align;
    ctx.textBaseline = 'middle';
    ctx.font = `${layout.name.bold ? '700' : '500'} ${layout.name.fontSize}px "Plus Jakarta Sans", Arial, sans-serif`;
    const displayName = `${layout.name.prefix}${student.name}`;
    drawWrappedText(
      ctx,
      displayName,
      nx,
      ny,
      W * 0.86,
      layout.name.fontSize * 1.2,
      layout.name,
      2
    );
  }

  // 4. Class / Group layer
  if (layout.group.visible && student.group.trim()) {
    const gx = (layout.group.x / 100) * W;
    const gy = (layout.group.y / 100) * H;
    ctx.textAlign = layout.group.align;
    ctx.textBaseline = 'middle';
    ctx.font = `${layout.group.bold ? '700' : '500'} ${layout.group.fontSize}px "Plus Jakarta Sans", Arial, sans-serif`;
    const displayGroup = `${layout.group.prefix}${student.group}`;
    drawStyledText(ctx, displayGroup, gx, gy, W * 0.86, layout.group);
  }

  return canvas;
}

function safeFileSegment(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '') || 'Umum'
  );
}

export async function downloadMailMergeSingleJpg(
  student: CardStudentRecord,
  layout: MailMergeLayout
): Promise<void> {
  const canvas = await renderMailMergeCardCanvas(student, layout);
  const url = canvas.toDataURL('image/jpeg', 0.94);
  const link = document.createElement('a');
  link.download = `${safeFileSegment(student.group)}_${safeFileSegment(student.name)}_${safeFileSegment(student.code)}.jpg`;
  link.href = url;
  link.click();
}

export async function exportCardsZipByClass(
  students: CardStudentRecord[],
  layout: MailMergeLayout,
  onProgress?: (current: number, total: number) => void,
  singleClassFilter?: string
): Promise<{ count: number; classes: number }> {
  const list = singleClassFilter && singleClassFilter !== 'all'
    ? students.filter((s) => (s.group || 'Umum') === singleClassFilter)
    : students;

  if (list.length === 0) return { count: 0, classes: 0 };

  const zip = new JSZip();
  const classSet = new Set<string>();

  for (let i = 0; i < list.length; i++) {
    const st = list[i];
    const folderName = safeFileSegment(st.group || 'Tanpa_Kelas');
    classSet.add(folderName);
    const canvas = await renderMailMergeCardCanvas(st, layout);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
    );
    if (blob) {
      const idxLabel = String(i + 1).padStart(3, '0');
      const fileName = `${idxLabel}_${safeFileSegment(st.name)}_${safeFileSegment(st.code)}.jpg`;
      zip.folder(folderName)?.file(fileName, blob);
    }
    onProgress?.(i + 1, list.length);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const link = document.createElement('a');
  const suffix = singleClassFilter && singleClassFilter !== 'all'
    ? safeFileSegment(singleClassFilter)
    : 'semua-kelas';
  link.download = `kartu-barcode-attaufiq-${suffix}.zip`;
  link.href = url;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);

  return { count: list.length, classes: classSet.size };
}
