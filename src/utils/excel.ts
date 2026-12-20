import * as XLSX from 'xlsx';
import {
  detectParticipantGender,
  normalizeGenderRoleLabel,
  type AttendanceEvent,
  type Participant,
} from '../types/attendance';
import type { AddParticipantInput } from '../services/supabaseService';

function formatTimestampID(p: Participant): string {
  if (!p.checkedInAt) return '-';
  try {
    const d = new Date(p.checkedInAt);
    return d.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '-';
  }
}

function formatMethodID(method: Participant['checkedInMethod']): string {
  if (method === 'qr') return 'Scan QR';
  if (method === 'manual') return 'Manual';
  return '-';
}

function participantRow(p: Participant, idx: number) {
  const gender = detectParticipantGender(p);
  const categoryLabel =
    gender === 'ikhwan' ? 'Ikhwan' : gender === 'akhwat' ? 'Akhwat' : '-';
  return {
    'No': idx + 1,
    'No. Urut': p.orderNumber,
    'Kode QR': p.code,
    'Nama Peserta': p.name,
    'Kategori': categoryLabel,
    'Kelas / Unit': p.group || '-',
    'Peran': p.roleLabel || 'PESERTA',
    'Status': p.status === 'present' ? 'Hadir' : 'Belum Hadir',
    'Waktu Hadir': formatTimestampID(p),
    'Metode': formatMethodID(p.checkedInMethod),
    'Catatan': p.note || '',
  };
}

function buildColumnWidths() {
  return [
    { wch: 5 },
    { wch: 10 },
    { wch: 18 },
    { wch: 30 },
    { wch: 12 },
    { wch: 18 },
    { wch: 12 },
    { wch: 14 },
    { wch: 24 },
    { wch: 12 },
    { wch: 24 },
  ];
}

export function exportAttendanceToExcel(
  event: AttendanceEvent,
  participants: Participant[]
): void {
  const presentList = participants.filter((p) => p.status === 'present');
  const absentList = participants.filter((p) => p.status === 'absent');
  const total = participants.length;
  const pct = total > 0 ? Math.round((presentList.length / total) * 1000) / 10 : 0;

  const exportedAt = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const ikhwanList = participants.filter((p) => detectParticipantGender(p) === 'ikhwan');
  const akhwatList = participants.filter((p) => detectParticipantGender(p) === 'akhwat');
  const ikhwanPresent = ikhwanList.filter((p) => p.status === 'present').length;
  const akhwatPresent = akhwatList.filter((p) => p.status === 'present').length;

  const summaryRows = [
    ['LAPORAN KEHADIRAN ACARA', ''],
    ['', ''],
    ['Nama Acara', event.title],
    ['Sekolah / Instansi', event.organization],
    ['Tanggal', event.date],
    ['Waktu', event.timeLabel || '-'],
    ['Lokasi', event.location || '-'],
    ['Diekspor Pada', exportedAt],
    ['', ''],
    ['RINGKASAN KEHADIRAN', ''],
    ['Total Peserta', total],
    ['Sudah Hadir', presentList.length],
    ['Belum Hadir', absentList.length],
    ['Persentase Kehadiran', `${pct}%`],
    ['', ''],
    ['RINCIAN IKHWAN & AKHWAT', ''],
    ['Ikhwan Sudah Hadir', `${ikhwanPresent} / ${ikhwanList.length}`],
    ['Akhwat Sudah Hadir', `${akhwatPresent} / ${akhwatList.length}`],
  ];

  const wb = XLSX.utils.book_new();

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 24 }, { wch: 44 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  const allRows = participants.map((p, i) => participantRow(p, i));
  const wsAll = XLSX.utils.json_to_sheet(
    allRows.length > 0
      ? allRows
      : [{ 'No': '', 'No. Urut': '', 'Kode QR': '', 'Nama Peserta': 'Belum ada data peserta', 'Kelas / Unit': '', 'Peran': '', 'Status': '', 'Waktu Hadir': '', 'Metode': '', 'Catatan': '' }]
  );
  wsAll['!cols'] = buildColumnWidths();
  XLSX.utils.book_append_sheet(wb, wsAll, 'Semua Peserta');

  const wsPresent = XLSX.utils.json_to_sheet(
    presentList.length > 0
      ? presentList.map((p, i) => participantRow(p, i))
      : [{ 'No': '', 'No. Urut': '', 'Kode QR': '', 'Nama Peserta': 'Belum ada peserta yang hadir', 'Kelas / Unit': '', 'Peran': '', 'Status': '', 'Waktu Hadir': '', 'Metode': '', 'Catatan': '' }]
  );
  wsPresent['!cols'] = buildColumnWidths();
  XLSX.utils.book_append_sheet(wb, wsPresent, 'Sudah Hadir');

  const wsAbsent = XLSX.utils.json_to_sheet(
    absentList.length > 0
      ? absentList.map((p, i) => participantRow(p, i))
      : [{ 'No': '', 'No. Urut': '', 'Kode QR': '', 'Nama Peserta': 'Seluruh peserta telah hadir', 'Kelas / Unit': '', 'Peran': '', 'Status': '', 'Waktu Hadir': '', 'Metode': '', 'Catatan': '' }]
  );
  wsAbsent['!cols'] = buildColumnWidths();
  XLSX.utils.book_append_sheet(wb, wsAbsent, 'Belum Hadir');

  const safeSlug = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'acara';

  XLSX.writeFile(wb, `laporan-presensi-${safeSlug}-${event.date}.xlsx`);
}

export function downloadParticipantTemplate(): void {
  const sampleRows = [
    {
      'Nama': 'Ahmad Rizky Pratama',
      'Kelas': 'IX-A',
      'Kategori': 'IKHWAN',
      'Kode QR': 'ATQ-001',
      'Catatan': '',
    },
    {
      'Nama': 'Siti Aisyah Rahmawati',
      'Kelas': 'IX-A',
      'Kategori': 'AKHWAT',
      'Kode QR': 'ATQ-002',
      'Catatan': '',
    },
    {
      'Nama': 'Budi Santoso',
      'Kelas': 'IX-B',
      'Kategori': 'IKHWAN',
      'Kode QR': '',
      'Catatan': 'Kosongkan Kode QR untuk otomatis dibuat',
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Template Peserta');
  XLSX.writeFile(wb, 'template-import-peserta-presenscan.xlsx');
}

function pickField(record: Record<string, unknown>, keys: string[]): string {
  for (const key of Object.keys(record)) {
    const normalized = key.trim().toLowerCase();
    if (keys.includes(normalized)) {
      const value = record[key];
      return value == null ? '' : String(value).trim();
    }
  }
  return '';
}

export async function parseParticipantsFile(file: File): Promise<AddParticipantInput[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const sheet = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  const results: AddParticipantInput[] = [];
  for (const row of rawRows) {
    const name = pickField(row, [
      'nama',
      'nama lengkap',
      'nama peserta',
      'nama siswa',
      'name',
      'full name',
      'peserta',
      'siswa',
    ]);
    if (!name) continue;
    const group = pickField(row, [
      'kelas',
      'kelas / unit',
      'kelas/unit',
      'rombel',
      'unit',
      'divisi',
      'group',
      'class',
      'instansi',
    ]);
    const rawRole = pickField(row, [
      'kategori',
      'ikhwan/akhwat',
      'ikhwan / akhwat',
      'jenis kelamin',
      'kelamin',
      'gender',
      'jk',
      'l/p',
      'peran',
      'role',
      'jabatan',
      'status peserta',
    ]);
    const roleLabel = normalizeGenderRoleLabel(rawRole);
    const code = pickField(row, ['kode', 'kode qr', 'qr', 'code', 'nis', 'nisn', 'id']);
    const note = pickField(row, ['catatan', 'keterangan', 'note']);

    results.push({ name, group, roleLabel, code, note });
  }
  return results;
}

export function parseParticipantsText(text: string): AddParticipantInput[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: AddParticipantInput[] = [];
  for (const line of lines) {
    const parts = line.includes('\t')
      ? line.split('\t')
      : line.includes(';')
        ? line.split(';')
        : line.split(',');

    const name = (parts[0] || '').trim();
    if (!name) continue;
    const lowerName = name.toLowerCase();
    if (lowerName === 'nama' || lowerName === 'nama peserta' || lowerName === 'name') {
      continue;
    }
    const group = (parts[1] || '').trim();
    const roleLabel = normalizeGenderRoleLabel((parts[2] || '').trim());
    const code = (parts[3] || '').trim();

    results.push({ name, group, roleLabel, code, note: '' });
  }
  return results;
}
