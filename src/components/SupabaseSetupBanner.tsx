import React, { useState } from 'react';
import { Check, Copy, Database, RefreshCw } from 'lucide-react';
import { SUPABASE_SETUP_SQL } from '../lib/supabase';

interface SupabaseSetupBannerProps {
  onRetry: () => void;
  checking: boolean;
}

export function SupabaseSetupBanner({ onRetry, checking }: SupabaseSetupBannerProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback: user can select text inside textarea
    }
  };

  return (
    <div className="bg-white border-2 border-[#FDD000] rounded-2xl p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#102380] text-[#FDD000] flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-bold text-[#102380]">
              Aktifkan Tabel Database Supabase (Sekali Saja)
            </h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed max-w-2xl">
              Koneksi ke project Supabase Anda berhasil, namun tabel <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">events</code> dan <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">participants</code> belum dibuat. Salin SQL di bawah ini, lalu jalankan sekali di <strong>Dashboard Supabase → SQL Editor → New Query → Run</strong>.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#102380] bg-[#FDD000] hover:bg-[#f5c400] rounded-lg whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'SQL Disalin' : 'Salin SQL'}
          </button>
          <button
            type="button"
            onClick={onRetry}
            disabled={checking}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#102380] hover:bg-[#0B1A63] disabled:opacity-60 rounded-lg whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            Cek Koneksi
          </button>
        </div>
      </div>

      <pre className="text-[11px] font-mono bg-[#0B1A63] text-[#FBF6EA] p-4 rounded-xl overflow-x-auto max-h-56 leading-relaxed">
        {SUPABASE_SETUP_SQL}
      </pre>
    </div>
  );
}
