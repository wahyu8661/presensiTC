import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatTodayISO,
  generateUniqueCode,
  VALIDATION_LIMITS,
  type AttendanceEvent,
  type Participant,
} from '../types/attendance';
import {
  addParticipant,
  bulkAddParticipants,
  createEvent,
  deleteEventWithChildren,
  deleteParticipant,
  markParticipantAbsent,
  markParticipantCheckIn,
  resetEventAttendance,
  seedDemoParticipants,
  updateEventDetails,
  updateParticipantProfile,
} from '../services/supabaseService';
import {
  downloadParticipantTemplate,
  exportAttendanceToExcel,
  parseParticipantsFile,
} from '../utils/excel';

interface AdminPageProps {
  events: AttendanceEvent[];
  activeEvent: AttendanceEvent | null;
  participants: Participant[];
  onSelectEvent: (eventId: string) => void;
  onDataChanged: () => void;
}

export function AdminPage({
  events,
  activeEvent,
  participants,
  onSelectEvent,
  onDataChanged,
}: AdminPageProps) {
  const [adminTab, setAdminTab] = useState<'students' | 'events'>(
    activeEvent ? 'students' : 'events'
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Event modal
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<AttendanceEvent | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evOrg, setEvOrg] = useState('Sekolah Islam Plus Tahfizh Attaufiq');
  const [evDate, setEvDate] = useState(formatTodayISO());
  const [evTime, setEvTime] = useState('07:30 - 12:00 WIB');
  const [evLoc, setEvLoc] = useState('');
  const [savingEv, setSavingEv] = useState(false);

  // Student modal
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Participant | null>(null);
  const [stName, setStName] = useState('');
  const [stGroup, setStGroup] = useState('');
  const [stCode, setStCode] = useState('');
  const [stNote, setStNote] = useState('');
  const [savingSt, setSavingSt] = useState(false);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3500);
  };

  const openCreateEvent = () => {
    setEditingEvent(null);
    setEvTitle('');
    setEvOrg('Sekolah Islam Plus Tahfizh Attaufiq');
    setEvDate(formatTodayISO());
    setEvTime('07:30 - 12:00 WIB');
    setEvLoc('Aula Utama Attaufiq');
    setShowEventModal(true);
  };

  const openEditEvent = (ev: AttendanceEvent) => {
    setEditingEvent(ev);
    setEvTitle(ev.title);
    setEvOrg(ev.organization);
    setEvDate(ev.date);
    setEvTime(ev.timeLabel);
    setEvLoc(ev.location);
    setShowEventModal(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evOrg.trim()) return;
    setSavingEv(true);
    try {
      if (editingEvent) {
        await updateEventDetails(editingEvent.id, {
          title: evTitle,
          organization: evOrg,
          date: evDate,
          timeLabel: evTime,
          location: evLoc,
          description: editingEvent.description,
        });
        showToast('Perubahan acara disimpan ke Supabase.');
      } else {
        const created = await createEvent({
          title: evTitle,
          organization: evOrg,
          date: evDate,
          timeLabel: evTime,
          location: evLoc,
          description: '',
        });
        onSelectEvent(created.id);
        setAdminTab('students');
        showToast(`Acara "${created.title}" berhasil dibuat.`);
      }
      onDataChanged();
      setShowEventModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan acara.');
    } finally {
      setSavingEv(false);
    }
  };

  const handleDeleteEvent = async (ev: AttendanceEvent) => {
    try {
      await deleteEventWithChildren(ev.id);
      onDataChanged();
      showToast(`Acara "${ev.title}" dihapus.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus acara.');
    }
  };

  const openAddStudent = () => {
    setEditingStudent(null);
    setStName('');
    setStGroup('');
    setStCode(generateUniqueCode('ATQ', participants.length + 1));
    setStNote('');
    setShowStudentModal(true);
  };

  const openEditStudent = (p: Participant) => {
    setEditingStudent(p);
    setStName(p.name);
    setStGroup(p.group);
    setStCode(p.code);
    setStNote(p.note || '');
    setShowStudentModal(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent || !stName.trim()) return;
    setSavingSt(true);
    try {
      if (editingStudent) {
        await updateParticipantProfile(editingStudent.id, {
          name: stName,
          group: stGroup,
          roleLabel: editingStudent.roleLabel || 'SISWA',
          code: stCode || editingStudent.code,
          orderNumber: editingStudent.orderNumber,
          note: stNote,
        });
        showToast(`Data ${stName.trim()} diperbarui.`);
      } else {
        await addParticipant(
          activeEvent.id,
          {
            name: stName,
            group: stGroup,
            roleLabel: 'SISWA',
            code: stCode,
            note: stNote,
          },
          participants.length + 1
        );
        showToast(`${stName.trim()} ditambahkan ke database.`);
      }
      onDataChanged();
      setShowStudentModal(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan siswa.');
    } finally {
      setSavingSt(false);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeEvent) return;
    try {
      const rows = await parseParticipantsFile(file);
      if (rows.length === 0) {
        showToast('Tidak ada baris siswa valid di file Excel/CSV.');
        return;
      }
      const existingCodes = new Set(participants.map((p) => p.code));
      const added = await bulkAddParticipants(
        activeEvent.id,
        rows,
        participants.length + 1,
        existingCodes
      );
      onDataChanged();
      showToast(`${added} siswa diimpor ke Supabase (langsung tersedia di Laporan & Kartu QR).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSeedDemo = async () => {
    if (!activeEvent) return;
    setSeeding(true);
    try {
      const existingCodes = new Set(participants.map((p) => p.code));
      const added = await seedDemoParticipants(
        activeEvent.id,
        participants.length + 1,
        existingCodes
      );
      onDataChanged();
      showToast(`${added} siswa contoh berhasil dimuat ke Supabase.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat siswa contoh.');
    } finally {
      setSeeding(false);
    }
  };

  const handleToggleAttendance = async (p: Participant) => {
    if (!activeEvent) return;
    setBusyId(p.id);
    try {
      if (p.status === 'present') {
        await markParticipantAbsent(p.id);
      } else {
        await markParticipantCheckIn(p.id, 'manual');
      }
      onDataChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResetAll = async () => {
    if (!activeEvent) return;
    try {
      await resetEventAttendance(activeEvent.id);
      onDataChanged();
      showToast('Seluruh status kehadiran direset menjadi belum hadir.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mereset kehadiran.');
    }
  };

  const presentCount = participants.filter((p) => p.status === 'present').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#A87C2C] mb-1">
            Terhubung langsung ke Supabase · Tanpa perlu login
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#102380] tracking-tight">
            Area Admin & Kelola Data
          </h1>
        </div>

        {activeEvent && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportAttendanceToExcel(activeEvent, participants)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => void handleResetAll()}
              disabled={presentCount === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-[#FBF6EA] border border-[#E9DEC0] hover:bg-[#F3ECD9] disabled:opacity-40 rounded-lg whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Hadir
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div className="px-4 py-2.5 bg-[#102380] text-white text-sm rounded-lg">
          {feedback}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setAdminTab('students')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            adminTab === 'students' ? 'bg-[#102380] text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Kelola Siswa ({participants.length})
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('events')}
          className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            adminTab === 'events' ? 'bg-[#102380] text-white' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Daftar Acara ({events.length})
        </button>
      </div>

      {adminTab === 'students' && (
        !activeEvent ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
            <h2 className="font-display text-lg font-bold text-[#102380] mb-2">
              Buat Acara Pertama Anda
            </h2>
            <p className="text-sm text-slate-600 mb-6">
              Sebelum menambahkan siswa, buat satu acara presensi terlebih dahulu.
            </p>
            <button
              type="button"
              onClick={openCreateEvent}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-[#102380] hover:bg-[#0B1A63] rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Buat Acara Baru
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">Acara Aktif</p>
                <p className="font-display text-sm font-bold text-[#102380]">
                  {activeEvent.title} · {presentCount}/{participants.length} Hadir
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportExcel}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => downloadParticipantTemplate()}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  Template
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Impor Excel
                </button>
                <button
                  type="button"
                  onClick={openAddStudent}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#102380] bg-[#FDD000] hover:bg-[#f5c400] rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Siswa
                </button>
              </div>
            </div>

            {participants.length === 0 ? (
              <div className="p-10 text-center space-y-4">
                <p className="text-sm text-slate-600">
                  Belum ada siswa pada acara ini. Tambahkan manual, impor Excel, atau muat 8 siswa contoh.
                </p>
                <button
                  type="button"
                  onClick={() => void handleSeedDemo()}
                  disabled={seeding}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-white bg-[#102380] hover:bg-[#0B1A63] rounded-lg"
                >
                  <Sparkles className="w-4 h-4" />
                  {seeding ? 'Memuat...' : 'Muat 8 Siswa Contoh'}
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="py-3 px-4 w-12">No</th>
                      <th className="py-3 px-4">Nama Siswa</th>
                      <th className="py-3 px-4">Kelas</th>
                      <th className="py-3 px-4">Kode QR</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Ubah / Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {participants.map((p, idx) => (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{p.name}</td>
                        <td className="py-2.5 px-4 text-xs text-slate-700">{p.group || '—'}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{p.code}</td>
                        <td className="py-2.5 px-4">
                          {p.status === 'present' ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Hadir
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#A87C2C]">
                              <Clock className="w-3.5 h-3.5" />
                              Belum
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => void handleToggleAttendance(p)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border ${
                                p.status === 'present'
                                  ? 'border-slate-200 text-slate-600 hover:bg-slate-100'
                                  : 'border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                              }`}
                            >
                              {p.status === 'present' ? (
                                <>
                                  <Undo2 className="w-3 h-3" />
                                  Batal
                                </>
                              ) : (
                                <>
                                  <Check className="w-3 h-3" />
                                  Hadir
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditStudent(p)}
                              className="p-1.5 text-slate-500 hover:text-[#102380] hover:bg-slate-100 rounded-md"
                              title="Edit"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void deleteParticipant(p.id).then(() => {
                                  onDataChanged();
                                  showToast(`${p.name} dihapus.`);
                                });
                              }}
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      )}

      {adminTab === 'events' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openCreateEvent}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-bold text-white bg-[#102380] hover:bg-[#0B1A63] rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Buat Acara Baru
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {events.map((ev) => {
              const isAct = activeEvent?.id === ev.id;
              return (
                <div
                  key={ev.id}
                  className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 ${
                    isAct ? 'border-[#102380]' : 'border-slate-200'
                  }`}
                >
                  <div>
                    <p className="text-xs text-slate-500">{ev.organization} · {ev.date}</p>
                    <h3 className="font-display text-base font-bold text-[#102380] mt-0.5">
                      {ev.title}
                    </h3>
                    {ev.location && (
                      <p className="text-xs text-slate-600 mt-1">{ev.location}</p>
                    )}
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onSelectEvent(ev.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                        isAct
                          ? 'bg-[#FBF6EA] text-[#102380] border border-[#E9DEC0]'
                          : 'bg-[#102380] text-white'
                      }`}
                    >
                      {isAct ? 'Acara Aktif' : 'Pilih Acara'}
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditEvent(ev)}
                        className="p-1.5 text-slate-500 hover:text-[#102380] rounded-md"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteEvent(ev)}
                        className="p-1.5 text-slate-500 hover:text-red-700 rounded-md"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Event Modal */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-[#102380]">
                {editingEvent ? 'Edit Acara' : 'Buat Acara Baru'}
              </h2>
              <button type="button" onClick={() => setShowEventModal(false)} className="p-1 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEvent} className="space-y-3.5">
              <input
                required
                maxLength={VALIDATION_LIMITS.eventTitleMax}
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="Nama Acara (mis. Haflah Akhirussanah 2026)"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                required
                maxLength={VALIDATION_LIMITS.organizationMax}
                value={evOrg}
                onChange={(e) => setEvOrg(e.target.value)}
                placeholder="Nama Sekolah / Instansi"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="date"
                  required
                  value={evDate}
                  onChange={(e) => setEvDate(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <input
                  value={evTime}
                  onChange={(e) => setEvTime(e.target.value)}
                  placeholder="Waktu"
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <input
                value={evLoc}
                onChange={(e) => setEvLoc(e.target.value)}
                placeholder="Lokasi Acara"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEv}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#102380] rounded-lg"
                >
                  {savingEv ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Modal */}
      {showStudentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-bold text-[#102380]">
                {editingStudent ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h2>
              <button type="button" onClick={() => setShowStudentModal(false)} className="p-1 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveStudent} className="space-y-3.5">
              <input
                required
                maxLength={VALIDATION_LIMITS.participantNameMax}
                value={stName}
                onChange={(e) => setStName(e.target.value)}
                placeholder="Nama Lengkap Siswa"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                maxLength={VALIDATION_LIMITS.groupMax}
                value={stGroup}
                onChange={(e) => setStGroup(e.target.value)}
                placeholder="Kelas (mis. IX-A)"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                maxLength={VALIDATION_LIMITS.codeMax}
                value={stCode}
                onChange={(e) => setStCode(e.target.value)}
                placeholder="Kode QR Unik"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
              <input
                maxLength={VALIDATION_LIMITS.noteMax}
                value={stNote}
                onChange={(e) => setStNote(e.target.value)}
                placeholder="Catatan (opsional)"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowStudentModal(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingSt}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#102380] rounded-lg"
                >
                  {savingSt ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
