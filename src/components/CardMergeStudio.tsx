import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FileSpreadsheet,
  ImagePlus,
  Move,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  generateUniqueCode,
  type AttendanceEvent,
  type Participant,
} from '../types/attendance';
import {
  addParticipant,
  bulkAddParticipants,
  deleteParticipant,
  seedDemoParticipants,
} from '../services/supabaseService';
import {
  downloadParticipantTemplate,
  parseParticipantsFile,
  parseParticipantsText,
} from '../utils/excel';
import {
  createDefaultMailMergeLayout,
  downloadMailMergeSingleJpg,
  exportCardsZipByClass,
  renderMailMergeCardCanvas,
  type CardPresetId,
  type CardStudentRecord,
  type MailMergeLayout,
  type MergeFieldId,
} from '../utils/mailMergeRenderer';

interface CardMergeStudioProps {
  activeEvent: AttendanceEvent | null;
  participants: Participant[];
  onDataChanged: () => void;
  onGoAdmin: () => void;
}

const STORAGE_LAYOUT_KEY = 'attaufiq_qr_card_layout_v2';

export function CardMergeStudio({
  activeEvent,
  participants,
  onDataChanged,
  onGoAdmin,
}: CardMergeStudioProps) {
  const [layout, setLayout] = useState<MailMergeLayout>(() =>
    createDefaultMailMergeLayout('attaufiq_portrait')
  );
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [activeField, setActiveField] = useState<MergeFieldId>('barcode');
  const [classExportFilter, setClassExportFilter] = useState('all');

  // Quick database student add/import
  const [newName, setNewName] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [newCategory, setNewCategory] = useState<'IKHWAN' | 'AKHWAT'>('IKHWAN');
  const [newCode, setNewCode] = useState('');
  const [adding, setAdding] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Canvas & drag state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<MergeFieldId | null>(null);
  const [snapX, setSnapX] = useState(false);
  const [snapY, setSnapY] = useState(false);

  // Export state
  const [exportingJpg, setExportingJpg] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ current: number; total: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  };

  // Load saved layout preference (always default to QR Code)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_LAYOUT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<MailMergeLayout>;
        if (parsed.cardWidth && parsed.name && parsed.group && parsed.barcode) {
          setLayout((prev) => ({
            ...prev,
            ...parsed,
            name: { ...prev.name, ...parsed.name },
            group: { ...prev.group, ...parsed.group },
            barcode: { ...prev.barcode, ...parsed.barcode, type: 'qr' },
          }));
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  // Persist layout changes cleanly
  useEffect(() => {
    try {
      const toSave =
        layout.bgDataUrl && layout.bgDataUrl.length > 500_000
          ? { ...layout, bgDataUrl: null }
          : layout;
      window.localStorage.setItem(STORAGE_LAYOUT_KEY, JSON.stringify(toSave));
    } catch {
      // Ignore storage quota
    }
  }, [layout]);

  // Direct 1-to-1 sync with Supabase database participants
  const students: CardStudentRecord[] = useMemo(
    () =>
      participants.map((p) => ({
        id: p.id,
        name: p.name,
        group: p.group || 'Umum',
        code: p.code,
        roleLabel: p.roleLabel,
      })),
    [participants]
  );

  useEffect(() => {
    if (selectedIndex >= students.length && students.length > 0) {
      setSelectedIndex(students.length - 1);
    }
  }, [students.length, selectedIndex]);

  const activeStudent: CardStudentRecord = useMemo(() => {
    if (students.length === 0) {
      return {
        id: 'preview',
        name: 'Ahmad Rizky Pratama',
        group: 'IX-A',
        code: 'ATQ-001',
      };
    }
    const safeIdx = Math.min(Math.max(0, selectedIndex), students.length - 1);
    return students[safeIdx];
  }, [students, selectedIndex]);

  const classes = useMemo(() => {
    const s = new Set<string>();
    students.forEach((st) => {
      s.add(st.group.trim() || 'Umum');
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'id'));
  }, [students]);

  // Render live crisp card canvas with QR Code
  useEffect(() => {
    let cancelled = false;
    const qrLayout: MailMergeLayout = {
      ...layout,
      barcode: { ...layout.barcode, type: 'qr' },
    };
    renderMailMergeCardCanvas(activeStudent, qrLayout).then((rendered) => {
      if (cancelled || !canvasRef.current) return;
      const target = canvasRef.current;
      target.width = rendered.width;
      target.height = rendered.height;
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, target.width, target.height);
        ctx.drawImage(rendered, 0, 0);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeStudent, layout]);

  // Pointer drag handlers
  const handleFieldPointerDown = (
    field: MergeFieldId,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveField(field);
    draggingRef.current = field;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const field = draggingRef.current;
    const stage = stageRef.current;
    if (!field || !stage) return;

    const rect = stage.getBoundingClientRect();
    let pctX = ((e.clientX - rect.left) / rect.width) * 100;
    let pctY = ((e.clientY - rect.top) / rect.height) * 100;

    pctX = Math.min(96, Math.max(4, pctX));
    pctY = Math.min(96, Math.max(4, pctY));

    const nearX = Math.abs(pctX - 50) < 2;
    const nearY = Math.abs(pctY - 50) < 2;
    setSnapX(nearX);
    setSnapY(nearY);
    if (nearX) pctX = 50;
    if (nearY) pctY = 50;

    pctX = Math.round(pctX * 10) / 10;
    pctY = Math.round(pctY * 10) / 10;

    setLayout((prev) => ({
      ...prev,
      [field]: {
        ...prev[field],
        x: pctX,
        y: pctY,
      },
    }));
  };

  const handleStagePointerUp = () => {
    draggingRef.current = null;
    setSnapX(false);
    setSnapY(false);
  };

  const handleSelectPreset = (presetId: CardPresetId) => {
    setLayout(
      createDefaultMailMergeLayout(
        presetId,
        activeEvent?.organization || 'Sekolah Islam Plus Tahfizh Attaufiq',
        activeEvent?.title || 'Kartu Peserta Acara'
      )
    );
  };

  // Step 1: Upload custom card design model
  const handleUploadCardBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      showToast('Ukuran gambar model kartu maksimal 6 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const maxSide = 1100;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(300, Math.round(img.width * scale));
        const h = Math.max(200, Math.round(img.height * scale));
        setLayout((prev) => ({
          ...prev,
          presetId: 'custom',
          cardWidth: w,
          cardHeight: h,
          bgDataUrl: dataUrl,
          barcode: {
            ...prev.barcode,
            type: 'qr',
            widthPct: w >= h ? 28 : 46,
            heightPct: w >= h ? 46 : 30,
          },
        }));
        showToast(`Model kartu berhasil dimuat (${w}×${h} px). Seret Nama, Kelas & QR Code ke posisi yang diinginkan.`);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    if (bgInputRef.current) bgInputRef.current.value = '';
  };

  // Direct Excel import to Supabase database
  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!activeEvent) {
      showToast('Buat satu acara terlebih dahulu di halaman Admin.');
      return;
    }
    try {
      const rows = await parseParticipantsFile(file);
      if (rows.length === 0) {
        showToast('Tidak ada data valid di file. Pastikan ada kolom "Nama" dan "Kelas".');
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
      showToast(`${added} siswa disimpan ke Supabase & siap digenerate menjadi kartu QR.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengimpor file Excel/CSV.');
    } finally {
      if (excelInputRef.current) excelInputRef.current.value = '';
    }
  };

  const handleAddManualStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    if (!activeEvent) {
      showToast('Buat acara terlebih dahulu di halaman Admin.');
      return;
    }
    setAdding(true);
    try {
      const code = newCode.trim()
        ? newCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
        : generateUniqueCode('ATQ', participants.length + 1);
      await addParticipant(
        activeEvent.id,
        {
          name: newName.trim(),
          group: newGroup.trim() || 'Umum',
          code,
          roleLabel: newCategory,
        },
        participants.length + 1
      );
      setNewName('');
      setNewGroup('');
      setNewCode('');
      onDataChanged();
      showToast('Siswa tersimpan ke database & otomatis muncul di Laporan dan Kartu.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan siswa.');
    } finally {
      setAdding(false);
    }
  };

  const handlePasteImport = async () => {
    if (!activeEvent) {
      showToast('Buat acara terlebih dahulu di halaman Admin.');
      return;
    }
    const parsed = parseParticipantsText(pasteText);
    if (parsed.length === 0) return;
    try {
      const existingCodes = new Set(participants.map((p) => p.code));
      const added = await bulkAddParticipants(
        activeEvent.id,
        parsed,
        participants.length + 1,
        existingCodes
      );
      setPasteText('');
      setShowPasteBox(false);
      onDataChanged();
      showToast(`${added} siswa ditambahkan langsung ke Supabase.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan daftar siswa.');
    }
  };

  const handleSeedDemo = async () => {
    if (!activeEvent) {
      showToast('Buat acara terlebih dahulu di halaman Admin.');
      return;
    }
    setSeeding(true);
    try {
      const existingCodes = new Set(participants.map((p) => p.code));
      const added = await seedDemoParticipants(
        activeEvent.id,
        participants.length + 1,
        existingCodes
      );
      onDataChanged();
      showToast(`${added} siswa contoh berhasil dimasukkan ke Supabase.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat siswa contoh.');
    } finally {
      setSeeding(false);
    }
  };

  const handleRemoveStudent = async (id: string) => {
    try {
      await deleteParticipant(id);
      onDataChanged();
      showToast('Siswa dihapus dari database.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus siswa.');
    }
  };

  const handleDownloadSingleJpg = async () => {
    setExportingJpg(true);
    try {
      await downloadMailMergeSingleJpg(activeStudent, {
        ...layout,
        barcode: { ...layout.barcode, type: 'qr' },
      });
      showToast(`JPG kartu QR ${activeStudent.name} berhasil diunduh.`);
    } catch {
      showToast('Gagal mengunduh file JPG.');
    } finally {
      setExportingJpg(false);
    }
  };

  const handleExportZip = async () => {
    if (students.length === 0) {
      showToast('Belum ada data siswa di database.');
      return;
    }
    setExportingZip(true);
    setZipProgress({ current: 0, total: students.length });
    try {
      const res = await exportCardsZipByClass(
        students,
        { ...layout, barcode: { ...layout.barcode, type: 'qr' } },
        (current, total) => setZipProgress({ current, total }),
        classExportFilter
      );
      showToast(
        `Berhasil mengekspor ${res.count} kartu QR JPG dalam ZIP (${res.classes} folder kelas).`
      );
    } catch {
      showToast('Gagal membuat file ZIP kartu.');
    } finally {
      setExportingZip(false);
      setZipProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#A87C2C] mb-1">
            {activeEvent
              ? `Terhubung ke database: ${activeEvent.title} · ${students.length} siswa`
              : 'Generator Kartu QR Code · Tersinkronisasi dengan Database'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#102380] tracking-tight">
            Generate Kartu QR Siswa
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {classes.length > 1 && (
            <select
              value={classExportFilter}
              onChange={(e) => setClassExportFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700"
            >
              <option value="all">ZIP: Semua Kelas ({students.length})</option>
              {classes.map((cls) => (
                <option key={cls} value={cls}>
                  ZIP: Kelas {cls} ({students.filter((s) => (s.group || 'Umum') === cls).length})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleDownloadSingleJpg}
            disabled={exportingJpg}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            {exportingJpg ? 'Membuat...' : 'Unduh JPG'}
          </button>

          <button
            type="button"
            onClick={handleExportZip}
            disabled={exportingZip || students.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-bold text-[#102380] bg-[#FDD000] hover:bg-[#f5c400] disabled:opacity-50 rounded-lg whitespace-nowrap"
          >
            <FileArchive className="w-4 h-4" />
            {exportingZip && zipProgress
              ? `ZIP ${zipProgress.current}/${zipProgress.total}`
              : `Export ZIP per Kelas (${students.length})`}
          </button>
        </div>
      </div>

      {toast && (
        <div className="px-4 py-2.5 bg-[#102380] text-white text-sm rounded-lg">
          {toast}
        </div>
      )}

      {/* Notice if no active event exists yet */}
      {!activeEvent && (
        <div className="bg-[#FBF6EA] border border-[#E9DEC0] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-[#102380]">
            Buat satu acara di halaman <strong>Admin</strong> agar data siswa yang ditambahkan atau diimpor Excel langsung tersinkron ke Laporan dan Scan QR.
          </p>
          <button
            type="button"
            onClick={onGoAdmin}
            className="px-4 py-2 text-xs font-bold text-white bg-[#102380] hover:bg-[#0B1A63] rounded-lg whitespace-nowrap shrink-0"
          >
            Buka Admin
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN */}
        <div className="xl:col-span-5 space-y-5">
          {/* STEP 1: Upload / Choose Card Design Model FIRST */}
          <section className="bg-white border-2 border-[#102380]/15 rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="font-display text-sm font-bold text-[#102380]">
                1. Masukkan Model Kartu yang Sudah Didesain
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Unggah desain kartu JPG/PNG Anda (mis. dari Canva/Photoshop), atau gunakan template Attaufiq di bawah.
              </p>
            </div>

            <input
              ref={bgInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleUploadCardBg}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => bgInputRef.current?.click()}
              className="w-full py-4 px-4 border-2 border-dashed border-[#102380]/30 hover:border-[#102380] bg-[#FBF6EA]/60 hover:bg-[#FBF6EA] rounded-xl flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <ImagePlus className="w-6 h-6 text-[#102380]" />
              <span className="text-xs font-bold text-[#102380]">
                {layout.bgDataUrl ? 'Ganti Model Kartu (JPG / PNG)' : 'Klik untuk Unggah Model Kartu (JPG / PNG)'}
              </span>
              <span className="text-[11px] text-slate-500">
                Ukuran kanvas otomatis mengikuti rasio gambar desain Anda
              </span>
            </button>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['attaufiq_portrait', 'Potret Navy'],
                  ['attaufiq_landscape', 'Lanskap'],
                  ['attaufiq_ivory', 'Krem Emas'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectPreset(id)}
                  className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    layout.presetId === id && !layout.bgDataUrl
                      ? 'bg-[#102380] text-white border-[#102380]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {!layout.bgDataUrl && (
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={layout.headerTitle}
                  onChange={(e) => setLayout((prev) => ({ ...prev, headerTitle: e.target.value }))}
                  placeholder="Nama Sekolah"
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#102380]"
                />
                <input
                  type="text"
                  value={layout.eventSubtitle}
                  onChange={(e) => setLayout((prev) => ({ ...prev, eventSubtitle: e.target.value }))}
                  placeholder="Nama Acara"
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#102380]"
                />
              </div>
            )}

            {layout.bgDataUrl && (
              <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                <span className="text-emerald-800 font-medium">
                  Model kustom aktif ({layout.cardWidth}×{layout.cardHeight} px)
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectPreset('attaufiq_portrait')}
                  className="text-red-700 font-semibold hover:underline"
                >
                  Hapus
                </button>
              </div>
            )}
          </section>

          {/* STEP 2: Place Name, Class & QR Code */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-sm font-bold text-[#102380]">
              2. Atur Posisi Nama, Kelas & QR Code
            </h2>

            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  ['barcode', 'QR Code'],
                  ['name', 'Nama Siswa'],
                  ['group', 'Kelas'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveField(id)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    activeField === id
                      ? 'bg-[#102380] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {activeField === 'barcode' ? (
              <div className="space-y-3 text-xs">
                <label className="flex items-center gap-2 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={layout.barcode.visible}
                    onChange={(e) =>
                      setLayout((p) => ({
                        ...p,
                        barcode: { ...p.barcode, type: 'qr', visible: e.target.checked },
                      }))
                    }
                    className="rounded text-[#102380]"
                  />
                  Tampilkan QR Code Unik Siswa
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-600">
                      <span>Posisi X</span>
                      <span className="font-mono">{layout.barcode.x}%</span>
                    </span>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      step={0.5}
                      value={layout.barcode.x}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          barcode: { ...p.barcode, x: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#102380]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-600">
                      <span>Posisi Y</span>
                      <span className="font-mono">{layout.barcode.y}%</span>
                    </span>
                    <input
                      type="range"
                      min={10}
                      max={90}
                      step={0.5}
                      value={layout.barcode.y}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          barcode: { ...p.barcode, y: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#102380]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-600">
                      <span>Lebar Area</span>
                      <span className="font-mono">{layout.barcode.widthPct}%</span>
                    </span>
                    <input
                      type="range"
                      min={16}
                      max={85}
                      value={layout.barcode.widthPct}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          barcode: { ...p.barcode, widthPct: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#102380]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-600">
                      <span>Tinggi Area</span>
                      <span className="font-mono">{layout.barcode.heightPct}%</span>
                    </span>
                    <input
                      type="range"
                      min={16}
                      max={75}
                      value={layout.barcode.heightPct}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          barcode: { ...p.barcode, heightPct: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#102380]"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="flex items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={layout.barcode.showCodeText}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          barcode: { ...p.barcode, showCodeText: e.target.checked },
                        }))
                      }
                      className="rounded text-[#102380]"
                    />
                    Teks ID di bawah QR
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={layout.barcode.showWhiteBox}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          barcode: { ...p.barcode, showWhiteBox: e.target.checked },
                        }))
                      }
                      className="rounded text-[#102380]"
                    />
                    Kotak Putih
                  </label>
                  <label className="flex items-center gap-1.5 text-slate-700">
                    <span>Warna QR</span>
                    <input
                      type="color"
                      value={layout.barcode.barColor}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          barcode: { ...p.barcode, barColor: e.target.value },
                        }))
                      }
                      className="w-5 h-5 border-0 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={layout[activeField].visible}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          [activeField]: { ...p[activeField], visible: e.target.checked },
                        }))
                      }
                      className="rounded text-[#102380]"
                    />
                    Tampilkan {activeField === 'name' ? 'Nama Siswa' : 'Kelas'}
                  </label>

                  <label className="flex items-center gap-1.5 text-slate-700">
                    <input
                      type="checkbox"
                      checked={layout[activeField].bold}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          [activeField]: { ...p[activeField], bold: e.target.checked },
                        }))
                      }
                      className="rounded text-[#102380]"
                    />
                    Tebal
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-600">
                      <span>Posisi X</span>
                      <span className="font-mono">{layout[activeField].x}%</span>
                    </span>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      step={0.5}
                      value={layout[activeField].x}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          [activeField]: { ...p[activeField], x: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#102380]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-600">
                      <span>Posisi Y</span>
                      <span className="font-mono">{layout[activeField].y}%</span>
                    </span>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      step={0.5}
                      value={layout[activeField].y}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          [activeField]: { ...p[activeField], y: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#102380]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="flex justify-between text-slate-600">
                      <span>Ukuran Huruf</span>
                      <span className="font-mono">{layout[activeField].fontSize}px</span>
                    </span>
                    <input
                      type="range"
                      min={14}
                      max={72}
                      value={layout[activeField].fontSize}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          [activeField]: { ...p[activeField], fontSize: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-[#102380]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600">Warna Teks</span>
                    <div className="flex items-center gap-2 pt-0.5">
                      <input
                        type="color"
                        value={layout[activeField].color}
                        onChange={(e) =>
                          setLayout((p) => ({
                            ...p,
                            [activeField]: { ...p[activeField], color: e.target.value },
                          }))
                        }
                        className="w-7 h-7 border-0 bg-transparent cursor-pointer"
                      />
                      <span className="font-mono text-[11px] text-slate-600">
                        {layout[activeField].color.toUpperCase()}
                      </span>
                    </div>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="block text-slate-600 mb-1">Perataan</span>
                    <div className="flex gap-1 bg-slate-100 p-0.5 rounded-md">
                      {(['left', 'center', 'right'] as const).map((al) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() =>
                            setLayout((p) => ({
                              ...p,
                              [activeField]: { ...p[activeField], align: al },
                            }))
                          }
                          className={`flex-1 py-1 text-[11px] font-semibold rounded ${
                            layout[activeField].align === al
                              ? 'bg-white text-[#102380] shadow-xs'
                              : 'text-slate-500'
                          }`}
                        >
                          {al === 'left' ? 'Kiri' : al === 'center' ? 'Tengah' : 'Kanan'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Awalan (opsional)</label>
                    <input
                      type="text"
                      value={layout[activeField].prefix}
                      onChange={(e) =>
                        setLayout((p) => ({
                          ...p,
                          [activeField]: { ...p[activeField], prefix: e.target.value },
                        }))
                      }
                      placeholder={activeField === 'group' ? 'Kelas ' : ''}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                {/* Text Effects: Stroke & Shadow */}
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#102380]">
                      Efek Teks (untuk background gambar)
                    </span>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setLayout((p) => ({
                            ...p,
                            [activeField]: {
                              ...p[activeField],
                              strokeEnabled: false,
                              shadowEnabled: false,
                            },
                          }))
                        }
                        className="px-2 py-0.5 text-[10px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                      >
                        Polos
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLayout((p) => ({
                            ...p,
                            [activeField]: {
                              ...p[activeField],
                              strokeEnabled: true,
                              strokeColor: '#FFFFFF',
                              strokeWidth: activeField === 'name' ? 4 : 3,
                              shadowEnabled: true,
                              shadowColor: '#000000',
                              shadowBlur: 6,
                              shadowOffsetX: 0,
                              shadowOffsetY: 2,
                            },
                          }))
                        }
                        className="px-2 py-0.5 text-[10px] font-medium bg-[#FBF6EA] hover:bg-[#F3ECD9] text-[#102380] border border-[#E9DEC0] rounded"
                      >
                        Outline Putih
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLayout((p) => ({
                            ...p,
                            [activeField]: {
                              ...p[activeField],
                              strokeEnabled: true,
                              strokeColor: '#0F172A',
                              strokeWidth: activeField === 'name' ? 4 : 3,
                              shadowEnabled: true,
                              shadowColor: '#000000',
                              shadowBlur: 8,
                              shadowOffsetX: 0,
                              shadowOffsetY: 2,
                            },
                          }))
                        }
                        className="px-2 py-0.5 text-[10px] font-medium bg-[#102380]/10 hover:bg-[#102380]/20 text-[#102380] rounded"
                      >
                        Outline Gelap
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLayout((p) => ({
                            ...p,
                            [activeField]: {
                              ...p[activeField],
                              strokeEnabled: false,
                              shadowEnabled: true,
                              shadowColor: '#000000',
                              shadowBlur: 10,
                              shadowOffsetX: 0,
                              shadowOffsetY: 3,
                            },
                          }))
                        }
                        className="px-2 py-0.5 text-[10px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                      >
                        Bayangan
                      </button>
                    </div>
                  </div>

                  {/* Stroke Controls */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                    <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(layout[activeField].strokeEnabled)}
                        onChange={(e) =>
                          setLayout((p) => ({
                            ...p,
                            [activeField]: {
                              ...p[activeField],
                              strokeEnabled: e.target.checked,
                              strokeColor: p[activeField].strokeColor || '#FFFFFF',
                              strokeWidth: p[activeField].strokeWidth ?? 4,
                            },
                          }))
                        }
                        className="rounded text-[#102380]"
                      />
                      Stroke / Garis Tepi (Outline)
                    </label>

                    {layout[activeField].strokeEnabled && (
                      <div className="grid grid-cols-2 gap-3 pt-0.5">
                        <label className="space-y-1">
                          <span className="text-slate-600">Warna Stroke</span>
                          <div className="flex items-center gap-2 pt-0.5">
                            <input
                              type="color"
                              value={layout[activeField].strokeColor || '#FFFFFF'}
                              onChange={(e) =>
                                setLayout((p) => ({
                                  ...p,
                                  [activeField]: {
                                    ...p[activeField],
                                    strokeColor: e.target.value,
                                  },
                                }))
                              }
                              className="w-7 h-7 border-0 bg-transparent cursor-pointer"
                            />
                            <span className="font-mono text-[11px] text-slate-600">
                              {(layout[activeField].strokeColor || '#FFFFFF').toUpperCase()}
                            </span>
                          </div>
                        </label>
                        <label className="space-y-1">
                          <span className="flex justify-between text-slate-600">
                            <span>Ketebalan</span>
                            <span className="font-mono">{layout[activeField].strokeWidth ?? 4}px</span>
                          </span>
                          <input
                            type="range"
                            min={1}
                            max={12}
                            step={0.5}
                            value={layout[activeField].strokeWidth ?? 4}
                            onChange={(e) =>
                              setLayout((p) => ({
                                ...p,
                                [activeField]: {
                                  ...p[activeField],
                                  strokeWidth: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-[#102380]"
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Shadow Controls */}
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                    <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(layout[activeField].shadowEnabled)}
                        onChange={(e) =>
                          setLayout((p) => ({
                            ...p,
                            [activeField]: {
                              ...p[activeField],
                              shadowEnabled: e.target.checked,
                              shadowColor: p[activeField].shadowColor || '#000000',
                              shadowBlur: p[activeField].shadowBlur ?? 8,
                              shadowOffsetX: p[activeField].shadowOffsetX ?? 0,
                              shadowOffsetY: p[activeField].shadowOffsetY ?? 3,
                            },
                          }))
                        }
                        className="rounded text-[#102380]"
                      />
                      Bayangan Teks (Shadow)
                    </label>

                    {layout[activeField].shadowEnabled && (
                      <div className="grid grid-cols-2 gap-3 pt-0.5">
                        <label className="space-y-1">
                          <span className="text-slate-600">Warna Bayangan</span>
                          <div className="flex items-center gap-2 pt-0.5">
                            <input
                              type="color"
                              value={layout[activeField].shadowColor || '#000000'}
                              onChange={(e) =>
                                setLayout((p) => ({
                                  ...p,
                                  [activeField]: {
                                    ...p[activeField],
                                    shadowColor: e.target.value,
                                  },
                                }))
                              }
                              className="w-7 h-7 border-0 bg-transparent cursor-pointer"
                            />
                            <span className="font-mono text-[11px] text-slate-600">
                              {(layout[activeField].shadowColor || '#000000').toUpperCase()}
                            </span>
                          </div>
                        </label>
                        <label className="space-y-1">
                          <span className="flex justify-between text-slate-600">
                            <span>Blur</span>
                            <span className="font-mono">{layout[activeField].shadowBlur ?? 8}px</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={24}
                            step={1}
                            value={layout[activeField].shadowBlur ?? 8}
                            onChange={(e) =>
                              setLayout((p) => ({
                                ...p,
                                [activeField]: {
                                  ...p[activeField],
                                  shadowBlur: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-[#102380]"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="flex justify-between text-slate-600">
                            <span>Geser X</span>
                            <span className="font-mono">{layout[activeField].shadowOffsetX ?? 0}px</span>
                          </span>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={1}
                            value={layout[activeField].shadowOffsetX ?? 0}
                            onChange={(e) =>
                              setLayout((p) => ({
                                ...p,
                                [activeField]: {
                                  ...p[activeField],
                                  shadowOffsetX: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-[#102380]"
                          />
                        </label>
                        <label className="space-y-1">
                          <span className="flex justify-between text-slate-600">
                            <span>Geser Y</span>
                            <span className="font-mono">{layout[activeField].shadowOffsetY ?? 3}px</span>
                          </span>
                          <input
                            type="range"
                            min={-12}
                            max={12}
                            step={1}
                            value={layout[activeField].shadowOffsetY ?? 3}
                            onChange={(e) =>
                              setLayout((p) => ({
                                ...p,
                                [activeField]: {
                                  ...p[activeField],
                                  shadowOffsetY: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-full accent-[#102380]"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* STEP 3: Database-synced Student List */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-[#102380]">
                  3. Data Siswa dari Database ({students.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Otomatis tersinkron ke Laporan & Scan QR.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportExcel}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={!activeEvent}
                  onClick={() => excelInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-md whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Impor Excel
                </button>
                <button
                  type="button"
                  onClick={() => downloadParticipantTemplate()}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                >
                  Template
                </button>
                <button
                  type="button"
                  disabled={!activeEvent}
                  onClick={() => setShowPasteBox((v) => !v)}
                  className="px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-md whitespace-nowrap"
                >
                  Tempel
                </button>
              </div>
            </div>

            {showPasteBox && (
              <div className="space-y-2 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <textarea
                  rows={3}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={'Nama, Kelas, Peran, ID (opsional)\nAhmad Rizky, IX-A\nSiti Aisyah, IX-B'}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => void handlePasteImport()}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#102380] rounded-md"
                >
                  Simpan ke Database
                </button>
              </div>
            )}

            <form onSubmit={handleAddManualStudent} className="space-y-2">
              <div className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  disabled={!activeEvent}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nama siswa"
                  className="col-span-6 px-2.5 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
                <input
                  type="text"
                  disabled={!activeEvent}
                  value={newGroup}
                  onChange={(e) => setNewGroup(e.target.value)}
                  placeholder="Kelas"
                  className="col-span-3 px-2.5 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
                <select
                  disabled={!activeEvent}
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as 'IKHWAN' | 'AKHWAT')}
                  className="col-span-3 px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                >
                  <option value="IKHWAN">Ikhwan</option>
                  <option value="AKHWAT">Akhwat</option>
                </select>
              </div>
              <div className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  disabled={!activeEvent}
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="ID QR (kosongkan untuk otomatis)"
                  className="col-span-9 px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={!activeEvent || adding}
                  className="col-span-3 inline-flex items-center justify-center gap-1 bg-[#102380] hover:bg-[#0B1A63] disabled:opacity-40 text-white text-xs font-semibold rounded-lg"
                  title="Tambah siswa ke database"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </div>
            </form>

            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {students.length === 0 ? (
                <div className="p-5 text-center space-y-2.5">
                  <p className="text-xs text-slate-500">
                    Belum ada data siswa di database acara ini.
                  </p>
                  {activeEvent && (
                    <button
                      type="button"
                      disabled={seeding}
                      onClick={() => void handleSeedDemo()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#102380] hover:bg-[#0B1A63] rounded-md"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {seeding ? 'Memuat...' : 'Muat 8 Siswa Contoh'}
                    </button>
                  )}
                </div>
              ) : (
                students.map((st, idx) => (
                  <div
                    key={st.id}
                    onClick={() => setSelectedIndex(idx)}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer transition-colors ${
                      idx === selectedIndex ? 'bg-[#FBF6EA]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{st.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {st.group} · <span className="font-mono">{st.code}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleRemoveStudent(st.id);
                      }}
                      className="p-1 text-slate-400 hover:text-red-700"
                      title="Hapus dari database"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* RIGHT: Live Mail-Merge Drag-and-Drop Card Stage */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-bold text-[#102380] flex items-center gap-1.5">
                <Move className="w-4 h-4 text-[#A87C2C]" />
                Kanvas Desain Kartu QR (Seret Elemen)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Klik & geser <strong>Nama Siswa</strong>, <strong>Kelas</strong>, atau <strong>QR Code</strong> langsung di atas kartu.
              </p>
            </div>

            {students.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedIndex((i) => Math.max(0, i - 1))}
                  disabled={selectedIndex <= 0}
                  className="p-1.5 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums px-2">
                  {selectedIndex + 1}/{students.length}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIndex((i) => Math.min(students.length - 1, i + 1))}
                  disabled={selectedIndex >= students.length - 1}
                  className="p-1.5 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[#F3F5FA] border border-slate-200 p-4 sm:p-8 flex items-center justify-center overflow-auto">
            <div
              ref={stageRef}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              className="relative shadow-sm select-none touch-none"
              style={{
                width: layout.cardWidth >= layout.cardHeight ? '100%' : 'min(100%, 400px)',
                maxWidth: layout.cardWidth >= layout.cardHeight ? '620px' : '400px',
                aspectRatio: `${layout.cardWidth} / ${layout.cardHeight}`,
              }}
            >
              <canvas
                ref={canvasRef}
                className="w-full h-full block rounded-sm border border-slate-300"
              />

              {snapX && (
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-[#00A1E9]" />
              )}
              {snapY && (
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-[#00A1E9]" />
              )}

              {layout.name.visible && (
                <div
                  onPointerDown={(e) => handleFieldPointerDown('name', e)}
                  style={{
                    left: `${layout.name.x}%`,
                    top: `${layout.name.y}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute cursor-move px-2.5 py-1 rounded border-2 transition-colors ${
                    activeField === 'name'
                      ? 'border-[#00A1E9] bg-[#00A1E9]/10'
                      : 'border-transparent hover:border-[#00A1E9]/60'
                  }`}
                >
                  <div className="min-w-[120px] min-h-[26px] flex items-center justify-center">
                    {activeField === 'name' && (
                      <span className="absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 bg-[#102380] text-white text-[9px] font-bold rounded whitespace-nowrap">
                        Nama
                      </span>
                    )}
                  </div>
                </div>
              )}

              {layout.group.visible && (
                <div
                  onPointerDown={(e) => handleFieldPointerDown('group', e)}
                  style={{
                    left: `${layout.group.x}%`,
                    top: `${layout.group.y}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute cursor-move px-2.5 py-1 rounded border-2 transition-colors ${
                    activeField === 'group'
                      ? 'border-[#A87C2C] bg-[#FDD000]/15'
                      : 'border-transparent hover:border-[#A87C2C]/60'
                  }`}
                >
                  <div className="min-w-[90px] min-h-[22px] flex items-center justify-center">
                    {activeField === 'group' && (
                      <span className="absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 bg-[#A87C2C] text-white text-[9px] font-bold rounded whitespace-nowrap">
                        Kelas
                      </span>
                    )}
                  </div>
                </div>
              )}

              {layout.barcode.visible && (
                <div
                  onPointerDown={(e) => handleFieldPointerDown('barcode', e)}
                  style={{
                    left: `${layout.barcode.x}%`,
                    top: `${layout.barcode.y}%`,
                    width: `${layout.barcode.widthPct}%`,
                    height: `${layout.barcode.heightPct}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={`absolute cursor-move rounded-lg border-2 transition-colors ${
                    activeField === 'barcode'
                      ? 'border-[#102380] bg-[#102380]/5'
                      : 'border-transparent hover:border-[#102380]/50'
                  }`}
                >
                  {activeField === 'barcode' && (
                    <span className="absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 bg-[#102380] text-white text-[9px] font-bold rounded whitespace-nowrap">
                      QR Code
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1">
            <span>
              Pratinjau: <strong className="text-slate-900">{activeStudent.name}</strong> ({activeStudent.group}) · <span className="font-mono">{activeStudent.code}</span>
            </span>
            <span className="font-mono tabular-nums">
              {layout.cardWidth}×{layout.cardHeight} px · QR Code · JPG
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
