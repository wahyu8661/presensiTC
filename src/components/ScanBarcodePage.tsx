import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AttendanceEvent, Participant } from '../types/attendance';
import { markParticipantCheckIn } from '../services/supabaseService';
import { playScanSound, triggerHaptic } from '../utils/sound';

interface ScanBarcodePageProps {
  event: AttendanceEvent | null;
  participants: Participant[];
  onCheckedIn?: () => void;
}

interface ScanFeedback {
  type: 'success' | 'duplicate' | 'not_found' | 'error';
  studentName: string;
  studentClass: string;
  code: string;
  message: string;
  timestamp: string;
}

const READER_ELEMENT_ID = 'presenscan-reader';

export function ScanBarcodePage({
  event,
  participants,
  onCheckedIn,
}: ScanBarcodePageProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const participantsRef = useRef(participants);
  participantsRef.current = participants;
  const eventRef = useRef(event);
  eventRef.current = event;
  const onCheckedInRef = useRef(onCheckedIn);
  onCheckedInRef.current = onCheckedIn;

  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const [manualCode, setManualCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [overlayResult, setOverlayResult] = useState<ScanFeedback | null>(null);
  const [history, setHistory] = useState<ScanFeedback[]>([]);
  const overlayTimerRef = useRef<number | null>(null);

  const showOverlay = useCallback((feedback: ScanFeedback) => {
    setOverlayResult(feedback);
    setHistory((prev) => [feedback, ...prev].slice(0, 15));
    if (overlayTimerRef.current) {
      window.clearTimeout(overlayTimerRef.current);
    }
    overlayTimerRef.current = window.setTimeout(() => {
      setOverlayResult(null);
    }, 3400);
  }, []);

  const processCode = useCallback(
    async (rawCode: string, method: 'qr' | 'manual') => {
      const code = rawCode.trim();
      if (!code) return;

      const now = Date.now();
      if (
        method === 'qr' &&
        lastScanRef.current.code.toUpperCase() === code.toUpperCase() &&
        now - lastScanRef.current.time < 2600
      ) {
        return;
      }
      lastScanRef.current = { code, time: now };

      const timeStr = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      const currentEvent = eventRef.current;
      const match = participantsRef.current.find(
        (p) => p.code.toUpperCase() === code.toUpperCase()
      );

      if (!currentEvent) {
        if (soundRef.current) playScanSound('error');
        showOverlay({
          type: 'error',
          studentName: 'Acara Belum Aktif',
          studentClass: '—',
          code,
          message: 'Buat acara terlebih dahulu di halaman Admin.',
          timestamp: timeStr,
        });
        return;
      }

      if (!match) {
        if (soundRef.current) playScanSound('error');
        triggerHaptic('error');
        showOverlay({
          type: 'not_found',
          studentName: 'QR Code Tidak Dikenali',
          studentClass: '—',
          code,
          message: `ID "${code}" belum terdaftar pada ${currentEvent.title}.`,
          timestamp: timeStr,
        });
        return;
      }

      if (match.status === 'present') {
        if (soundRef.current) playScanSound('duplicate');
        triggerHaptic('warning');
        const prevTime = match.checkedInAt
          ? new Date(match.checkedInAt).toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : 'sebelumnya';
        showOverlay({
          type: 'duplicate',
          studentName: match.name,
          studentClass: match.group || match.roleLabel || 'Siswa',
          code: match.code,
          message: `Sudah tercatat HADIR pukul ${prevTime}.`,
          timestamp: timeStr,
        });
        return;
      }

      if (currentEvent.status === 'archived') {
        if (soundRef.current) playScanSound('error');
        showOverlay({
          type: 'error',
          studentName: match.name,
          studentClass: match.group || 'Siswa',
          code: match.code,
          message: 'Acara sudah diarsipkan dan dikunci.',
          timestamp: timeStr,
        });
        return;
      }

      try {
        await markParticipantCheckIn(match.id, method);
        if (soundRef.current) playScanSound('success');
        triggerHaptic('success');
        onCheckedInRef.current?.();
        showOverlay({
          type: 'success',
          studentName: match.name,
          studentClass: match.group || match.roleLabel || 'Siswa',
          code: match.code,
          message: 'Tersimpan otomatis ke Supabase & tampil di Laporan.',
          timestamp: timeStr,
        });
      } catch (err) {
        if (soundRef.current) playScanSound('error');
        triggerHaptic('error');
        showOverlay({
          type: 'error',
          studentName: match.name,
          studentClass: match.group || 'Siswa',
          code: match.code,
          message: err instanceof Error ? err.message : 'Gagal mengirim ke database.',
          timestamp: timeStr,
        });
      }
    },
    [showOverlay]
  );

  const stopCamera = useCallback(async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Ignore cleanup errors
      }
    }
    setScanning(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      setCameraError(null);
      setStarting(true);
      await stopCamera();

      try {
        const html5QrCode = new Html5Qrcode(READER_ELEMENT_ID, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
          ],
          verbose: false,
        });
        scannerRef.current = html5QrCode;

        await html5QrCode.start(
          { facingMode: mode },
          {
            fps: 12,
            qrbox: (viewW, viewH) => {
              const size = Math.min(Math.floor(Math.min(viewW, viewH) * 0.72), 260);
              return { width: Math.max(180, size), height: Math.max(180, size) };
            },
          },
          (decodedText) => {
            void processCode(decodedText, 'qr');
          },
          () => {
            // Frame without code
          }
        );

        setScanning(true);
      } catch (err) {
        scannerRef.current = null;
        setScanning(false);
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
          setCameraError(
            'Akses kamera belum diizinkan. Izinkan akses kamera pada browser Anda agar scan QR otomatis berjalan, atau ketik kode di kolom manual.'
          );
        } else if (msg.toLowerCase().includes('not found') || msg.toLowerCase().includes('device')) {
          setCameraError(
            'Kamera tidak ditemukan pada perangkat ini. Anda tetap dapat memasukkan kode QR secara manual.'
          );
        } else {
          setCameraError(
            'Gagal mengaktifkan kamera. Pastikan halaman dibuka lewat HTTPS dan kamera tidak digunakan aplikasi lain.'
          );
        }
      } finally {
        setStarting(false);
      }
    },
    [processCode, stopCamera]
  );

  // Auto-request camera permission immediately upon opening Page 2
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void startCamera('environment');
    }, 150);

    return () => {
      window.clearTimeout(timer);
      if (overlayTimerRef.current) window.clearTimeout(overlayTimerRef.current);
      void stopCamera();
    };
  }, [startCamera, stopCamera]);

  const handleFlipCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    void startCamera(next);
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    setSubmitting(true);
    try {
      await processCode(manualCode, 'manual');
      setManualCode('');
    } finally {
      setSubmitting(false);
    }
  };

  const presentCount = participants.filter((p) => p.status === 'present').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#A87C2C] mb-1">
            {event ? `${event.title} · Hadir ${presentCount}/${participants.length}` : 'Area Pemindaian QR Code'}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#102380] tracking-tight">
            Scan QR Code Siswa
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled((prev) => !prev)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors w-fit whitespace-nowrap"
        >
          {soundEnabled ? (
            <>
              <Volume2 className="w-4 h-4 text-emerald-700" />
              Suara Aktif
            </>
          ) : (
            <>
              <VolumeX className="w-4 h-4 text-slate-500" />
              Suara Mati
            </>
          )}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="relative w-full aspect-square max-w-[460px] mx-auto bg-[#0B1A63] rounded-xl overflow-hidden flex items-center justify-center">
            <div id={READER_ELEMENT_ID} className="w-full h-full" />

            {scanning && !overlayResult && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative w-[68%] max-w-[260px] aspect-square border-2 border-[#FDD000]/90 rounded-2xl overflow-hidden">
                  <div className="scan-beam-line w-full h-0.5 bg-[#FDD000] shadow-[0_0_8px_#FDD000]" />
                </div>
                <p className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 bg-[#0B1A63]/85 text-white text-xs font-medium rounded-lg whitespace-nowrap">
                  Arahkan ke QR Code kartu siswa
                </p>
              </div>
            )}

            {overlayResult && (
              <div
                className={`absolute inset-0 flex flex-col items-center justify-center p-6 text-center transition-all ${
                  overlayResult.type === 'success'
                    ? 'bg-emerald-900/94 text-white'
                    : overlayResult.type === 'duplicate'
                      ? 'bg-[#102380]/94 text-white'
                      : 'bg-red-900/94 text-white'
                }`}
              >
                {overlayResult.type === 'success' ? (
                  <CheckCircle2 className="w-16 h-16 text-[#FDD000] mb-3" />
                ) : (
                  <AlertCircle className="w-14 h-14 text-[#FDD000] mb-3" />
                )}

                <p className="text-xs font-bold tracking-widest uppercase text-[#FDD000] mb-1">
                  {overlayResult.type === 'success'
                    ? 'HADIR'
                    : overlayResult.type === 'duplicate'
                      ? 'SUDAH HADIR'
                      : 'PERHATIAN'}
                </p>

                <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight mb-1">
                  {overlayResult.studentName}
                </h2>

                <p className="text-sm font-medium text-white/90 mb-2">
                  {overlayResult.studentClass} · <span className="font-mono">{overlayResult.code}</span>
                </p>

                <p className="text-xs text-white/80 max-w-xs">
                  {overlayResult.message}
                </p>
              </div>
            )}

            {!scanning && !starting && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-[#0B1A63] text-white">
                <Camera className="w-10 h-10 text-[#FDD000] mb-3" />
                <p className="font-display text-base font-bold mb-1">
                  Aktifkan Kamera Scanner
                </p>
                <p className="text-xs text-white/80 max-w-xs mb-5 leading-relaxed">
                  {cameraError || 'Izinkan akses kamera pada browser untuk memindai QR Code siswa secara otomatis.'}
                </p>
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-[#102380] bg-[#FDD000] hover:bg-[#f5c400] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Camera className="w-4 h-4" />
                  Izinkan & Buka Kamera
                </button>
              </div>
            )}

            {starting && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#0B1A63]/90 text-white text-sm font-medium">
                Meminta akses kamera...
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => (scanning ? void stopCamera() : void startCamera(facingMode))}
              disabled={starting}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                scanning
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-[#102380] text-white hover:bg-[#0B1A63]'
              }`}
            >
              {scanning ? (
                <>
                  <CameraOff className="w-4 h-4" />
                  Hentikan Kamera
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" />
                  Mulai Kamera
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleFlipCamera}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              {facingMode === 'environment' ? 'Kamera Depan' : 'Kamera Belakang'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex items-center gap-2 mb-1">
              <Keyboard className="w-4 h-4 text-[#102380]" />
              <h2 className="font-display text-sm font-bold text-[#102380]">
                Input Kode Manual / Scanner USB
              </h2>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Ketik ID QR Code siswa lalu tekan Enter untuk mencatat hadir langsung ke Supabase.
            </p>
            <form onSubmit={handleManualSubmit} className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Mis. ATQ-001"
                autoComplete="off"
                className="flex-1 px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#102380]/20 focus:border-[#102380]"
              />
              <button
                type="submit"
                disabled={submitting || !manualCode.trim()}
                className="px-4 py-2.5 text-sm font-bold text-white bg-[#102380] hover:bg-[#0B1A63] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Hadir
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h2 className="font-display text-sm font-bold text-[#102380] mb-1">
              Hasil Scan Terbaru
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Siswa yang baru saja tercatat dari perangkat ini.
            </p>

            {history.length === 0 ? (
              <div className="py-8 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                Arahkan QR Code siswa ke kamera untuk mulai mencatat kehadiran.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {history.map((item, idx) => (
                  <li key={`${item.code}-${idx}`} className="py-3 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.studentName}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {item.studentClass} · <span className="font-mono">{item.code}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p
                        className={`text-xs font-bold ${
                          item.type === 'success'
                            ? 'text-emerald-700'
                            : item.type === 'duplicate'
                              ? 'text-[#A87C2C]'
                              : 'text-red-700'
                        }`}
                      >
                        {item.type === 'success' ? 'HADIR' : item.type === 'duplicate' ? 'SUDAH' : 'GAGAL'}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {item.timestamp}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
