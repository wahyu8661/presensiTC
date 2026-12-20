import { isMissingTableError, supabase } from '../lib/supabase';
import {
  DEMO_STUDENTS,
  formatTodayISO,
  generateDocId,
  generateUniqueCode,
  sanitizeIdSegment,
  VALIDATION_LIMITS,
  type AttendanceEvent,
  type EventStatus,
  type Participant,
} from '../types/attendance';

interface EventRow {
  id: string;
  title: string;
  organization: string;
  date: string;
  time_label: string;
  location: string;
  description: string;
  status: EventStatus;
  created_at: string | null;
  updated_at: string | null;
}

interface ParticipantRow {
  id: string;
  event_id: string;
  code: string;
  name: string;
  group_name: string;
  role_label: string;
  order_number: number;
  status: 'present' | 'absent';
  checked_in_at: string | null;
  checked_in_method: 'qr' | 'manual' | 'none';
  note: string;
  created_at: string | null;
  updated_at: string | null;
}

function mapEvent(row: EventRow): AttendanceEvent {
  return {
    id: row.id,
    title: row.title,
    organization: row.organization,
    date: row.date,
    timeLabel: row.time_label || '',
    location: row.location || '',
    description: row.description || '',
    ownerId: 'public',
    isPublicBoard: true,
    status: row.status === 'archived' ? 'archived' : 'active',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapParticipant(row: ParticipantRow): Participant {
  return {
    id: row.id,
    eventId: row.event_id,
    ownerId: 'public',
    code: row.code,
    name: row.name,
    group: row.group_name || '',
    roleLabel: row.role_label || 'SISWA',
    orderNumber: Number(row.order_number) || 1,
    status: row.status === 'present' ? 'present' : 'absent',
    checkedInAt: row.checked_in_at,
    checkedInBy: null,
    checkedInMethod: row.checked_in_method || 'none',
    note: row.note || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function clampString(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function sanitizeCode(raw: string, fallbackPrefix = 'ATQ'): string {
  const cleaned = sanitizeIdSegment(raw).toUpperCase().slice(0, VALIDATION_LIMITS.codeMax);
  if (cleaned.length >= VALIDATION_LIMITS.codeMin && VALIDATION_LIMITS.codePattern.test(cleaned)) {
    return cleaned;
  }
  return generateUniqueCode(fallbackPrefix);
}

function sanitizeDate(raw: string): string {
  const trimmed = raw.trim();
  if (VALIDATION_LIMITS.datePattern.test(trimmed)) return trimmed;
  return formatTodayISO();
}

export interface AddParticipantInput {
  name: string;
  group: string;
  roleLabel: string;
  code?: string;
  note?: string;
  orderNumber?: number;
}

export interface CreateEventInput {
  title: string;
  organization: string;
  date: string;
  timeLabel: string;
  location: string;
  description: string;
}

export async function fetchEvents(): Promise<{
  events: AttendanceEvent[];
  needsSetup: boolean;
}> {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(50);

  if (error) {
    if (isMissingTableError(error)) {
      return { events: [], needsSetup: true };
    }
    throw new Error(error.message);
  }

  const mapped = ((data || []) as EventRow[]).map(mapEvent);
  mapped.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    const at = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const bt = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    return bt - at;
  });

  return { events: mapped, needsSetup: false };
}

export async function fetchParticipants(eventId: string): Promise<{
  participants: Participant[];
  needsSetup: boolean;
}> {
  const { data, error } = await supabase
    .from('participants')
    .select('*')
    .eq('event_id', eventId)
    .order('order_number', { ascending: true })
    .limit(2000);

  if (error) {
    if (isMissingTableError(error)) {
      return { participants: [], needsSetup: true };
    }
    throw new Error(error.message);
  }

  const mapped = ((data || []) as ParticipantRow[]).map(mapParticipant);
  mapped.sort((a, b) => {
    if (a.orderNumber !== b.orderNumber) return a.orderNumber - b.orderNumber;
    return a.name.localeCompare(b.name, 'id');
  });
  return { participants: mapped, needsSetup: false };
}

export function subscribeEventsRealtime(
  onChange: () => void
): () => void {
  const channel = supabase
    .channel('realtime_events_sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'events' },
      () => onChange()
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function subscribeParticipantsRealtime(
  eventId: string,
  onChange: () => void
): () => void {
  const channel = supabase
    .channel(`realtime_participants_${eventId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'participants',
        filter: `event_id=eq.${eventId}`,
      },
      () => onChange()
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export async function createEvent(input: CreateEventInput): Promise<AttendanceEvent> {
  const title = clampString(input.title, VALIDATION_LIMITS.eventTitleMax);
  const organization = clampString(input.organization, VALIDATION_LIMITS.organizationMax);
  if (!title || !organization) {
    throw new Error('Nama acara dan sekolah/instansi wajib diisi.');
  }

  const id = generateDocId('evt');
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from('events')
    .insert({
      id,
      title,
      organization,
      date: sanitizeDate(input.date),
      time_label: clampString(input.timeLabel, VALIDATION_LIMITS.timeLabelMax),
      location: clampString(input.location, VALIDATION_LIMITS.locationMax),
      description: clampString(input.description, VALIDATION_LIMITS.descriptionMax),
      status: 'active',
      created_at: now,
      updated_at: now,
    })
    .select('*')
    .single();

  if (error) {
    if (isMissingTableError(error)) {
      throw new Error('Tabel Supabase belum dibuat. Jalankan SQL Setup terlebih dahulu.');
    }
    throw new Error(error.message);
  }

  return mapEvent(data as EventRow);
}

export async function updateEventDetails(
  eventId: string,
  input: CreateEventInput
): Promise<void> {
  const title = clampString(input.title, VALIDATION_LIMITS.eventTitleMax);
  const organization = clampString(input.organization, VALIDATION_LIMITS.organizationMax);
  if (!title || !organization) {
    throw new Error('Nama acara dan sekolah/instansi wajib diisi.');
  }

  const { error } = await supabase
    .from('events')
    .update({
      title,
      organization,
      date: sanitizeDate(input.date),
      time_label: clampString(input.timeLabel, VALIDATION_LIMITS.timeLabelMax),
      location: clampString(input.location, VALIDATION_LIMITS.locationMax),
      description: clampString(input.description, VALIDATION_LIMITS.descriptionMax),
      updated_at: new Date().toISOString(),
    })
    .eq('id', eventId);

  if (error) throw new Error(error.message);
}

export async function updateEventStatus(
  eventId: string,
  status: EventStatus
): Promise<void> {
  const { error } = await supabase
    .from('events')
    .update({
      status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', eventId);

  if (error) throw new Error(error.message);
}

export async function deleteEventWithChildren(eventId: string): Promise<void> {
  const { error } = await supabase.from('events').delete().eq('id', eventId);
  if (error) throw new Error(error.message);
}

export async function addParticipant(
  eventId: string,
  input: AddParticipantInput,
  nextOrderNumber: number
): Promise<Participant> {
  const name = clampString(input.name, VALIDATION_LIMITS.participantNameMax);
  if (!name) throw new Error('Nama siswa wajib diisi.');

  const id = generateDocId('pst');
  const code = input.code?.trim()
    ? sanitizeCode(input.code, 'ATQ')
    : generateUniqueCode('ATQ', nextOrderNumber);
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from('participants')
    .insert({
      id,
      event_id: eventId,
      code,
      name,
      group_name: clampString(input.group || '', VALIDATION_LIMITS.groupMax),
      role_label: clampString(input.roleLabel || 'SISWA', VALIDATION_LIMITS.roleLabelMax),
      order_number: Math.max(0, Math.floor(input.orderNumber ?? nextOrderNumber)),
      status: 'absent',
      checked_in_at: null,
      checked_in_method: 'none',
      note: clampString(input.note || '', VALIDATION_LIMITS.noteMax),
      created_at: now,
      updated_at: now,
    })
    .select('*')
    .single();

  if (error) {
    if (error.message.includes('duplicate key')) {
      throw new Error(`Kode QR "${code}" sudah digunakan di acara ini.`);
    }
    throw new Error(error.message);
  }

  return mapParticipant(data as ParticipantRow);
}

export async function bulkAddParticipants(
  eventId: string,
  rows: AddParticipantInput[],
  startingOrder: number,
  existingCodes: Set<string>
): Promise<number> {
  if (rows.length === 0) return 0;

  const used = new Set(Array.from(existingCodes).map((c) => c.toUpperCase()));
  const now = new Date().toISOString();
  let order = startingOrder;

  const records = [];
  for (const row of rows.slice(0, 1000)) {
    const name = clampString(row.name, VALIDATION_LIMITS.participantNameMax);
    if (!name) continue;

    let code = row.code?.trim()
      ? sanitizeCode(row.code, 'ATQ')
      : generateUniqueCode('ATQ', order);
    let tries = 0;
    while (used.has(code.toUpperCase()) && tries < 10) {
      code = generateUniqueCode('ATQ');
      tries += 1;
    }
    used.add(code.toUpperCase());

    records.push({
      id: generateDocId('pst'),
      event_id: eventId,
      code,
      name,
      group_name: clampString(row.group || '', VALIDATION_LIMITS.groupMax),
      role_label: clampString(row.roleLabel || 'SISWA', VALIDATION_LIMITS.roleLabelMax),
      order_number: Math.max(0, order),
      status: 'absent',
      checked_in_at: null,
      checked_in_method: 'none',
      note: clampString(row.note || '', VALIDATION_LIMITS.noteMax),
      created_at: now,
      updated_at: now,
    });
    order += 1;
  }

  for (let i = 0; i < records.length; i += 200) {
    const chunk = records.slice(i, i + 200);
    const { error } = await supabase.from('participants').insert(chunk);
    if (error) throw new Error(error.message);
  }

  return records.length;
}

export async function seedDemoParticipants(
  eventId: string,
  startingOrder: number,
  existingCodes: Set<string>
): Promise<number> {
  const rows: AddParticipantInput[] = DEMO_STUDENTS.map((s, idx) => ({
    name: s.name,
    group: s.group,
    roleLabel: s.roleLabel,
    code: `ATQ-${s.codeSuffix}`,
    note: '',
    orderNumber: startingOrder + idx,
  }));
  return bulkAddParticipants(eventId, rows, startingOrder, existingCodes);
}

export async function updateParticipantProfile(
  participantId: string,
  input: {
    name: string;
    group: string;
    roleLabel: string;
    code: string;
    orderNumber: number;
    note: string;
  }
): Promise<void> {
  const name = clampString(input.name, VALIDATION_LIMITS.participantNameMax);
  if (!name) throw new Error('Nama siswa wajib diisi.');

  const { error } = await supabase
    .from('participants')
    .update({
      code: sanitizeCode(input.code, 'ATQ'),
      name,
      group_name: clampString(input.group, VALIDATION_LIMITS.groupMax),
      role_label: clampString(input.roleLabel || 'SISWA', VALIDATION_LIMITS.roleLabelMax),
      order_number: Math.max(0, Math.floor(input.orderNumber)),
      note: clampString(input.note, VALIDATION_LIMITS.noteMax),
      updated_at: new Date().toISOString(),
    })
    .eq('id', participantId);

  if (error) throw new Error(error.message);
}

export async function markParticipantCheckIn(
  participantId: string,
  method: 'qr' | 'manual'
): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('participants')
    .update({
      status: 'present',
      checked_in_at: now,
      checked_in_method: method,
      updated_at: now,
    })
    .eq('id', participantId);

  if (error) throw new Error(error.message);
}

export async function markParticipantAbsent(participantId: string): Promise<void> {
  const { error } = await supabase
    .from('participants')
    .update({
      status: 'absent',
      checked_in_at: null,
      checked_in_method: 'none',
      updated_at: new Date().toISOString(),
    })
    .eq('id', participantId);

  if (error) throw new Error(error.message);
}

export async function deleteParticipant(participantId: string): Promise<void> {
  const { error } = await supabase
    .from('participants')
    .delete()
    .eq('id', participantId);

  if (error) throw new Error(error.message);
}

export async function resetEventAttendance(eventId: string): Promise<void> {
  const { error } = await supabase
    .from('participants')
    .update({
      status: 'absent',
      checked_in_at: null,
      checked_in_method: 'none',
      updated_at: new Date().toISOString(),
    })
    .eq('event_id', eventId)
    .eq('status', 'present');

  if (error) throw new Error(error.message);
}

export async function bulkUpdateClassCategory(
  eventId: string,
  groupName: string,
  roleLabel: 'IKHWAN' | 'AKHWAT'
): Promise<void> {
  const { error } = await supabase
    .from('participants')
    .update({
      role_label: roleLabel,
      updated_at: new Date().toISOString(),
    })
    .eq('event_id', eventId)
    .eq('group_name', groupName);

  if (error) throw new Error(error.message);
}
