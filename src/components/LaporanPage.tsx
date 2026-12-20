import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  ScanLine,
  Search,
  Settings2,
  Users,
} from 'lucide-react';
import { detectParticipantGender, type AttendanceEvent, type Participant } from '../types/attendance';
import { exportAttendanceToExcel } from '../utils/excel';

interface LaporanPageProps {
  events: AttendanceEvent[];
  activeEvent: AttendanceEvent | null;
  participants: Participant[];
  participantsReady: boolean;
  loading: boolean;
  onSelectEvent: (eventId: string) => void;
  onGoScan: () => void;
  onGoAdmin: () => void;
}

export function LaporanPage({
  events,
  activeEvent,
  participants,
  participantsReady,
  loading,
  onSelectEvent,
  onGoScan,
  onGoAdmin,
}: LaporanPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'ikhwan' | 'akhwat'>('all');
  const [viewMode, setViewMode] = useState<'split' | 'all' | 'present' | 'absent'>('split');
  const [announcement, setAnnouncement] = useState<Participant | null>(null);

  const trackedEventIdRef = useRef<string | null>(null);
  const initializedEventRef = useRef<string | null>(null);
  const seenPresentIdsRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<Participant[]>([]);
  const timerRef = useRef<number | null>(null);

  const showNextAnnouncement = () => {
    if (timerRef.current !== null) return;
    const next = queueRef.current.shift();
    if (!next) {
      setAnnouncement(null);
      return;
    }
    setAnnouncement(next);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      showNextAnnouncement();
    }, 2000);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const eventId = activeEvent?.id ?? null;

    // Reset tracking when switching to a different event
    if (trackedEventIdRef.current !== eventId) {
      trackedEventIdRef.current = eventId;
      initializedEventRef.current = null;
      seenPresentIdsRef.current = new Set();
      queueRef.current = [];
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setAnnouncement(null);
    }

    if (!eventId || loading || !participantsReady) return;

    const currentPresent = participants.filter((p) => p.status === 'present');
    const currentPresentIds = new Set(currentPresent.map((p) => p.id));

    // First snapshot for this event: record already-present students without popping banners
    if (initializedEventRef.current !== eventId) {
      seenPresentIdsRef.current = currentPresentIds;
      initializedEventRef.current = eventId;
      return;
    }

    const newlyCheckedIn = currentPresent
      .filter((p) => !seenPresentIdsRef.current.has(p.id))
      .sort((a, b) => {
        const at = a.checkedInAt ? new Date(a.checkedInAt).getTime() : 0;
        const bt = b.checkedInAt ? new Date(b.checkedInAt).getTime() : 0;
        return at - bt;
      });

    // Keep seen set in sync (so students reset to absent can announce again if re-scanned)
    seenPresentIdsRef.current = currentPresentIds;

    if (newlyCheckedIn.length > 0) {
      queueRef.current.push(...newlyCheckedIn);
      showNextAnnouncement();
    }
  }, [activeEvent?.id, participants, loading, participantsReady]);

  const stats = useMemo(() => {
    const total = participants.length;
    const present = participants.filter((p) => p.status === 'present');
    const absent = participants.filter((p) => p.status === 'absent');
    const pct = total > 0 ? Math.round((present.length / total) * 100) : 0;

    let ikhwanTotal = 0;
    let ikhwanPresent = 0;
    let akhwatTotal = 0;
    let akhwatPresent = 0;
    let unknownTotal = 0;

    participants.forEach((p) => {
      const gender = detectParticipantGender(p);
      if (gender === 'ikhwan') {
        ikhwanTotal += 1;
        if (p.status === 'present') ikhwanPresent += 1;
      } else if (gender === 'akhwat') {
        akhwatTotal += 1;
        if (p.status === 'present') akhwatPresent += 1;
      } else {
        unknownTotal += 1;
      }
    });

    return {
      total,
      presentList: [...present].sort((a, b) => {
        const at = a.checkedInAt ? new Date(a.checkedInAt).getTime() : 0;
        const bt = b.checkedInAt ? new Date(b.checkedInAt).getTime() : 0;
        return bt - at;
      }),
      absentList: absent,
      presentCount: present.length,
      absentCount: absent.length,
      pct,
      ikhwanTotal,
      ikhwanPresent,
      ikhwanAbsent: ikhwanTotal - ikhwanPresent,
      ikhwanPct: ikhwanTotal > 0 ? Math.round((ikhwanPresent / ikhwanTotal) * 100) : 0,
      akhwatTotal,
      akhwatPresent,
      akhwatAbsent: akhwatTotal - akhwatPresent,
      akhwatPct: akhwatTotal > 0 ? Math.round((akhwatPresent / akhwatTotal) * 100) : 0,
      unknownTotal,
    };
  }, [participants]);

  const groups = useMemo(() => {
    const s = new Set<string>();
    participants.forEach((p) => {
      if (p.group.trim()) s.add(p.group.trim());
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'id'));
  }, [participants]);

  const matchesFilter = (p: Participant) => {
    if (groupFilter !== 'all' && p.group !== groupFilter) return false;
    if (genderFilter !== 'all' && detectParticipantGender(p) !== genderFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.group.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q)
    );
  };

  const filteredPresent = useMemo(
    () => stats.presentList.filter(matchesFilter),
    [stats.presentList, searchQuery, groupFilter, genderFilter]
  );

  const filteredAbsent = useMemo(
    () => stats.absentList.filter(matchesFilter),
    [stats.absentList, searchQuery, groupFilter, genderFilter]
  );

  const filteredAll = useMemo(
    () => participants.filter(matchesFilter),
    [participants, searchQuery, groupFilter, genderFilter]
  );

  const formatTime = (p: Participant) => {
    if (!p.checkedInAt) return '—';
    try {
      return new Date(p.checkedInAt).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return '—';
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-44 bg-[#102380]/15 rounded-2xl" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-xl" />
          ))}
        </div>
        <div className="h-96 bg-white border border-slate-200 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Live 2-Second HADIR Check-in Overlay */}
      {announcement && (
        <div
          role="status"
          aria-live="assertive"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1A63]/45 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-2xl rounded-3xl bg-[#102380] border-4 border-[#FDD000] px-8 py-10 sm:px-12 sm:py-12 text-center shadow-2xl">
            <div className="w-20 h-20 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto mb-5 shadow-lg">
              <CheckCircle2 className="w-12 h-12" />
            </div>
            <p className="inline-block px-6 py-1.5 rounded-lg bg-[#FDD000] text-[#102380] font-display text-lg sm:text-2xl font-extrabold tracking-widest uppercase mb-4">
              HADIR
            </p>
            <h2 className="font-display text-3xl sm:text-5xl font-extrabold text-white leading-tight break-words">
              {announcement.name}
            </h2>
            {(announcement.group || announcement.code) && (
              <p className="mt-4 text-base sm:text-lg font-medium text-[#FBF6EA]/90">
                {announcement.group ? `Kelas ${announcement.group}` : ''}
                {announcement.group && announcement.code ? ' · ' : ''}
                <span className="font-mono">{announcement.code}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Attaufiq Navy & Gold Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#102380] text-white p-6 sm:p-8 border border-[#0B1A63]">
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 w-72 h-72 opacity-[0.09]"
          viewBox="0 0 240 240"
          fill="none"
        >
          <circle cx="120" cy="120" r="105" stroke="#FDD000" strokeWidth="1.5" />
          <circle cx="120" cy="120" r="80" stroke="#FDD000" strokeWidth="1.5" />
          <circle cx="120" cy="120" r="55" stroke="#FDD000" strokeWidth="1.5" />
        </svg>

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold text-[#FDD000] tracking-wide">
              {activeEvent ? `${activeEvent.organization} · ${activeEvent.date}${activeEvent.timeLabel ? ` · ${activeEvent.timeLabel}` : ''}` : 'Laporan Kehadiran Real-Time'}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
              {activeEvent ? activeEvent.title : 'Laporan Presensi Siswa Attaufiq'}
            </h1>
            <p className="text-sm text-white/80 leading-relaxed max-w-xl">
              {activeEvent
                ? 'Pantau nama siswa yang sudah menscan QR Code dan yang belum hadir secara real-time. Data otomatis terhubung dari area Scan QR.'
                : 'Belum ada acara aktif yang ditampilkan. Buka halaman Admin untuk membuat acara, menambahkan daftar siswa, dan mengaktifkan papan laporan langsung.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {events.length > 1 && (
              <select
                value={activeEvent?.id || ''}
                onChange={(e) => onSelectEvent(e.target.value)}
                aria-label="Pilih acara"
                className="px-3.5 py-2.5 text-xs font-semibold bg-[#0B1A63] text-white border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FDD000]"
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onGoScan}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-[#102380] bg-[#FDD000] hover:bg-[#f5c400] rounded-lg transition-colors whitespace-nowrap"
            >
              <ScanLine className="w-4 h-4" />
              Scan QR Code
            </button>

            {activeEvent && (
              <button
                type="button"
                onClick={() => exportAttendanceToExcel(activeEvent, participants)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-lg transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Export Excel
              </button>
            )}
          </div>
        </div>
      </section>

      {/* No Active Event State */}
      {!activeEvent ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#FBF6EA] text-[#102380] border border-[#F3ECD9] flex items-center justify-center mx-auto mb-4">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900 mb-2">
            Belum ada acara presensi yang aktif
          </h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto mb-6 leading-relaxed">
            Masuk ke halaman <strong>Admin</strong> untuk membuat acara baru dan memasukkan daftar siswa (atau muat data contoh), lalu laporan kehadiran langsung muncul di sini.
          </p>
          <button
            type="button"
            onClick={onGoAdmin}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#102380] hover:bg-[#0B1A63] rounded-lg transition-colors"
          >
            <Settings2 className="w-4 h-4" />
            Buka Halaman Admin
          </button>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Total Siswa</p>
              <p className="font-mono text-3xl font-semibold text-[#102380] tabular-nums mt-1.5">
                {stats.total}
              </p>
            </div>
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-5">
              <p className="text-xs font-medium text-emerald-800">Sudah Hadir</p>
              <p className="font-mono text-3xl font-semibold text-emerald-700 tabular-nums mt-1.5">
                {stats.presentCount}
              </p>
            </div>
            <div className="bg-[#FBF6EA] border border-[#E9DEC0] rounded-xl p-5">
              <p className="text-xs font-medium text-[#805C19]">Belum Hadir</p>
              <p className="font-mono text-3xl font-semibold text-[#A87C2C] tabular-nums mt-1.5">
                {stats.absentCount}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">Persentase</p>
                <span className="font-mono text-xs font-semibold text-[#102380] tabular-nums">
                  {stats.presentCount}/{stats.total}
                </span>
              </div>
              <p className="font-mono text-3xl font-semibold text-[#102380] tabular-nums mt-1.5">
                {stats.pct}%
              </p>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden mt-3">
                <div
                  className="h-full bg-[#102380] transition-all duration-300"
                  style={{ width: `${stats.pct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Dedicated Ikhwan & Akhwat Breakdown (Separate from Overall Total) */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-5 flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#102380] uppercase tracking-wide">
                      Ikhwan Sudah Hadir
                    </p>
                    <span className="font-mono text-xs font-semibold text-sky-800 tabular-nums">
                      {stats.ikhwanPct}%
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 mt-1.5">
                    <p className="font-mono text-3xl font-semibold text-[#102380] tabular-nums">
                      {stats.ikhwanPresent}
                    </p>
                    <span className="text-xs font-medium text-slate-600 tabular-nums">
                      / {stats.ikhwanTotal} ikhwan · {stats.ikhwanAbsent} belum hadir
                    </span>
                  </div>
                  <div className="h-2 bg-sky-100 rounded-full overflow-hidden mt-3">
                    <div
                      className="h-full bg-[#00A1E9] transition-all duration-300"
                      style={{ width: `${stats.ikhwanPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-5 flex items-center justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-rose-900 uppercase tracking-wide">
                      Akhwat Sudah Hadir
                    </p>
                    <span className="font-mono text-xs font-semibold text-rose-800 tabular-nums">
                      {stats.akhwatPct}%
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 mt-1.5">
                    <p className="font-mono text-3xl font-semibold text-rose-700 tabular-nums">
                      {stats.akhwatPresent}
                    </p>
                    <span className="text-xs font-medium text-slate-600 tabular-nums">
                      / {stats.akhwatTotal} akhwat · {stats.akhwatAbsent} belum hadir
                    </span>
                  </div>
                  <div className="h-2 bg-rose-100 rounded-full overflow-hidden mt-3">
                    <div
                      className="h-full bg-rose-500 transition-all duration-300"
                      style={{ width: `${stats.akhwatPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {stats.unknownTotal > 0 && (
              <p className="text-[11px] text-slate-500 px-1">
                {stats.unknownTotal} peserta belum ditandai Ikhwan/Akhwat. Anda dapat mengaturnya langsung di halaman{' '}
                <button
                  type="button"
                  onClick={onGoAdmin}
                  className="font-semibold text-[#102380] hover:underline"
                >
                  Admin
                </button>{' '}
                atau melalui kolom <strong>Kategori</strong> saat impor Excel.
              </p>
            )}
          </div>

          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'split'
                    ? 'bg-[#102380] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Berdampingan
              </button>
              <button
                type="button"
                onClick={() => setViewMode('present')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'present'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sudah Hadir ({stats.presentCount})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('absent')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'absent'
                    ? 'bg-[#A87C2C] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Belum Hadir ({stats.absentCount})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  viewMode === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua ({stats.total})
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <select
                value={genderFilter}
                onChange={(e) => setGenderFilter(e.target.value as 'all' | 'ikhwan' | 'akhwat')}
                aria-label="Filter kategori Ikhwan atau Akhwat"
                className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#102380]/20"
              >
                <option value="all">Ikhwan & Akhwat</option>
                <option value="ikhwan">Ikhwan ({stats.ikhwanTotal})</option>
                <option value="akhwat">Akhwat ({stats.akhwatTotal})</option>
              </select>

              {groups.length > 0 && (
                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#102380]/20"
                >
                  <option value="all">Semua Kelas</option>
                  {groups.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama siswa, kelas, kode..."
                  className="w-full sm:w-64 pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#102380]/20 focus:border-[#102380]"
                />
              </div>
            </div>
          </div>

          {/* Empty Students Notice */}
          {participants.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <h2 className="font-display text-base font-semibold text-slate-900 mb-1.5">
                Daftar siswa belum tersedia pada acara ini
              </h2>
              <p className="text-sm text-slate-600 mb-5">
                Tambahkan siswa atau impor Excel di halaman Admin agar tabel hadir dan belum hadir terisi otomatis.
              </p>
              <button
                type="button"
                onClick={onGoAdmin}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#102380] hover:bg-[#0B1A63] rounded-lg transition-colors"
              >
                Kelola Data di Admin
              </button>
            </div>
          ) : viewMode === 'split' ? (
            /* Dual Tables Side-by-Side: Sudah Hadir & Belum Hadir */
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* Table 1: Sudah Hadir */}
              <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <h2 className="font-display text-sm font-bold text-emerald-950">
                      Sudah Hadir / Sudah Scan
                    </h2>
                  </div>
                  <span className="font-mono text-xs font-semibold text-emerald-800 tabular-nums">
                    {filteredPresent.length} siswa
                  </span>
                </div>

                <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-white border-b border-slate-200 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="py-2.5 px-4 w-10">No</th>
                        <th className="py-2.5 px-4">Nama Siswa</th>
                        <th className="py-2.5 px-4">Kelas</th>
                        <th className="py-2.5 px-4 text-right">Jam Scan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredPresent.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-10 px-4 text-center text-xs text-slate-500">
                            Belum ada siswa yang tercatat hadir.
                          </td>
                        </tr>
                      ) : (
                        filteredPresent.map((p, idx) => (
                          <tr key={p.id} className="hover:bg-emerald-50/40 transition-colors">
                            <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-4">
                              <p className="font-semibold text-slate-900 leading-snug">{p.name}</p>
                              <p className="font-mono text-[11px] text-slate-500">{p.code}</p>
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                              {p.group || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono text-xs font-medium text-emerald-700 tabular-nums whitespace-nowrap">
                              {formatTime(p)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Table 2: Belum Hadir */}
              <div className="bg-white border border-[#E9DEC0] rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FBF6EA] border-b border-[#E9DEC0] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#A87C2C]" />
                    <h2 className="font-display text-sm font-bold text-[#102380]">
                      Belum Hadir
                    </h2>
                  </div>
                  <span className="font-mono text-xs font-semibold text-[#805C19] tabular-nums">
                    {filteredAbsent.length} siswa
                  </span>
                </div>

                <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 bg-white border-b border-slate-200 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="py-2.5 px-4 w-10">No</th>
                        <th className="py-2.5 px-4">Nama Siswa</th>
                        <th className="py-2.5 px-4">Kelas</th>
                        <th className="py-2.5 px-4 text-right">Kode ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredAbsent.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-10 px-4 text-center text-xs text-emerald-700 font-medium">
                            Seluruh siswa pada filter ini sudah hadir.
                          </td>
                        </tr>
                      ) : (
                        filteredAbsent.map((p, idx) => (
                          <tr key={p.id} className="hover:bg-[#FBF6EA]/60 transition-colors">
                            <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-4 font-medium text-slate-900">
                              {p.name}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                              {p.group || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                              {p.code}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            /* Single Combined/Filtered Table */
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="py-3 px-4 w-12">No</th>
                      <th className="py-3 px-4">Nama Siswa</th>
                      <th className="py-3 px-4">Kelas</th>
                      <th className="py-3 px-4">Kode QR</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Waktu Hadir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {(viewMode === 'present'
                      ? filteredPresent
                      : viewMode === 'absent'
                        ? filteredAbsent
                        : filteredAll
                    ).map((p, idx) => (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900">{p.name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{p.group || '—'}</td>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-600 tabular-nums">
                          {p.code}
                        </td>
                        <td className="py-2.5 px-4">
                          {p.status === 'present' ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Hadir
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A87C2C]">
                              <Clock className="w-3.5 h-3.5" />
                              Belum Hadir
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                          {formatTime(p)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
