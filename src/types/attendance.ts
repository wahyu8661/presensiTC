// Shared TypeScript models for Supabase Postgres & UI components

export type EventStatus = 'active' | 'archived';
export type AttendanceStatus = 'present' | 'absent';
export type ParticipantGender = 'ikhwan' | 'akhwat' | 'unknown';
export type CheckInMethod = 'qr' | 'manual' | 'none';
export type CardTemplate = 'classic' | 'minimal' | 'formal' | 'geometric';
export type CardOrientation = 'portrait' | 'landscape';

export type WorkspaceTab = 'laporan' | 'scan' | 'kartu' | 'admin';

export interface AttendanceEvent {
  id: string;
  title: string;
  organization: string;
  date: string; // YYYY-MM-DD
  timeLabel: string;
  location: string;
  description: string;
  ownerId: string;
  isPublicBoard: boolean;
  status: EventStatus;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface Participant {
  id: string;
  eventId: string;
  ownerId: string;
  code: string;
  name: string;
  group: string;
  roleLabel: string;
  orderNumber: number;
  status: AttendanceStatus;
  checkedInAt: string | null;
  checkedInBy: string | null;
  checkedInMethod: CheckInMethod;
  note: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface CardConfig {
  eventId: string;
  ownerId: string;
  template: CardTemplate;
  orientation: CardOrientation;
  headerTitle: string;
  eventSubtitle: string;
  footerNote: string;
  primaryColor: string;
  accentColor: string;
  showGroup: boolean;
  showCode: boolean;
  showDate: boolean;
  showLocation: boolean;
  showOrderNumber: boolean;
  showRoleLabel: boolean;
  showSignatureLine: boolean;
  defaultRoleLabel: string;
  updatedAt: string | null;
}

/**
 * Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules.
 */
export const VALIDATION_LIMITS = {
  idMax: 128,
  idPattern: /^[a-zA-Z0-9_-]+$/,
  datePattern: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  hexColorPattern: /^#[0-9a-fA-F]{6}$/,
  codeMin: 3,
  codeMax: 64,
  codePattern: /^[a-zA-Z0-9_-]+$/,
  eventTitleMax: 120,
  organizationMax: 120,
  timeLabelMax: 40,
  locationMax: 160,
  descriptionMax: 400,
  participantNameMax: 120,
  groupMax: 80,
  roleLabelMax: 40,
  noteMax: 200,
  orderNumberMax: 100000,
  headerTitleMax: 80,
  eventSubtitleMax: 100,
  footerNoteMax: 100,
} as const;

export interface CardColorPalette {
  id: string;
  name: string;
  primary: string;
  accent: string;
}

export const CARD_PALETTES: CardColorPalette[] = [
  { id: 'attaufiq', name: 'Attaufiq Navy & Emas', primary: '#102380', accent: '#FDD000' },
  { id: 'royal', name: 'Biru Malam', primary: '#0B1A63', accent: '#00A1E9' },
  { id: 'emerald', name: 'Hijau Islami', primary: '#065F46', accent: '#A87C2C' },
  { id: 'burgundy', name: 'Marun Formal', primary: '#7F1D1D', accent: '#A87C2C' },
  { id: 'slate', name: 'Slate Klasik', primary: '#0F172A', accent: '#00A1E9' },
  { id: 'charcoal', name: 'Grafit Minimal', primary: '#27272A', accent: '#A87C2C' },
];

export function createDefaultCardConfig(event: AttendanceEvent): CardConfig {
  return {
    eventId: event.id,
    ownerId: event.ownerId,
    template: 'classic',
    orientation: 'portrait',
    headerTitle: event.organization.slice(0, VALIDATION_LIMITS.headerTitleMax),
    eventSubtitle: event.title.slice(0, VALIDATION_LIMITS.eventSubtitleMax),
    footerNote: 'Tunjukkan kartu ini di meja presensi',
    primaryColor: '#102380',
    accentColor: '#FDD000',
    showGroup: true,
    showCode: true,
    showDate: true,
    showLocation: false,
    showOrderNumber: true,
    showRoleLabel: true,
    showSignatureLine: false,
    defaultRoleLabel: 'SISWA',
    updatedAt: null,
  };
}

export interface DemoStudentSeed {
  name: string;
  group: string;
  roleLabel: string;
  codeSuffix: string;
}

// 8 sample Indonesian students for explicit one-click demo seeding (<= 10 docs)
export const DEMO_STUDENTS: DemoStudentSeed[] = [
  { name: 'Ahmad Rizky Pratama', group: 'IX-A', roleLabel: 'IKHWAN', codeSuffix: '001' },
  { name: 'Siti Aisyah Rahmawati', group: 'IX-A', roleLabel: 'AKHWAT', codeSuffix: '002' },
  { name: 'Budi Santoso', group: 'IX-B', roleLabel: 'IKHWAN', codeSuffix: '003' },
  { name: 'Nabila Putri Maharani', group: 'IX-B', roleLabel: 'AKHWAT', codeSuffix: '004' },
  { name: 'Dimas Aditya Saputra', group: 'VIII-A', roleLabel: 'IKHWAN', codeSuffix: '005' },
  { name: 'Citra Lestari Handayani', group: 'VIII-A', roleLabel: 'AKHWAT', codeSuffix: '006' },
  { name: 'Fajar Hidayatullah', group: 'VIII-C', roleLabel: 'IKHWAN', codeSuffix: '007' },
  { name: 'Dewi Kusuma Wardhani', group: 'Panitia OSIS', roleLabel: 'AKHWAT', codeSuffix: '008' },
];

const IKHWAN_TOKENS = ['ikhwan', 'laki-laki', 'laki laki', 'laki', 'putra', 'pria', 'male', 'cowok', 'l', 'm', 'ik'];
const AKHWAT_TOKENS = ['akhwat', 'perempuan', 'wanita', 'putri', 'female', 'cewek', 'p', 'f', 'ak', 'w'];

export function normalizeGenderRoleLabel(raw: string): string {
  const cleaned = raw.trim();
  const lower = cleaned.toLowerCase();
  if (!lower) return 'SISWA';
  if (IKHWAN_TOKENS.includes(lower) || /\b(ikhwan|laki[- ]?laki|putra|pria)\b/.test(lower)) {
    return 'IKHWAN';
  }
  if (AKHWAT_TOKENS.includes(lower) || /\b(akhwat|perempuan|putri|wanita)\b/.test(lower)) {
    return 'AKHWAT';
  }
  return cleaned.toUpperCase().slice(0, VALIDATION_LIMITS.roleLabelMax);
}

export function detectParticipantGender(
  p: Pick<Participant, 'roleLabel' | 'group' | 'note'>
): ParticipantGender {
  const role = (p.roleLabel || '').trim().toLowerCase();
  if (IKHWAN_TOKENS.includes(role) || /\b(ikhwan|laki[- ]?laki|putra|pria)\b/.test(role)) {
    return 'ikhwan';
  }
  if (AKHWAT_TOKENS.includes(role) || /\b(akhwat|perempuan|putri|wanita)\b/.test(role)) {
    return 'akhwat';
  }

  const fallback = `${p.group || ''} ${p.note || ''}`.toLowerCase();
  if (/\b(ikhwan|laki[- ]?laki|putra|pria)\b/.test(fallback)) return 'ikhwan';
  if (/\b(akhwat|perempuan|putri|wanita)\b/.test(fallback)) return 'akhwat';

  return 'unknown';
}

export function formatTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sanitizeIdSegment(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function generateUniqueCode(prefix = 'PRS', index?: number): string {
  const cleanPrefix = (sanitizeIdSegment(prefix).toUpperCase().slice(0, 8) || 'PRS');
  if (typeof index === 'number') {
    const num = String(index).padStart(3, '0');
    const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
    return `${cleanPrefix}-${num}-${rand}`;
  }
  const token = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${cleanPrefix}-${token}`;
}

export function generateDocId(prefix = 'id'): string {
  const safePrefix = sanitizeIdSegment(prefix).toLowerCase().slice(0, 12) || 'id';
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${safePrefix}_${ts}_${rand}`.slice(0, VALIDATION_LIMITS.idMax);
}
