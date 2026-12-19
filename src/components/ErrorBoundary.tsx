import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { formatFirebaseQuotaMessage } from '../lib/firebase';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    const quota = formatFirebaseQuotaMessage(error.message);
    if (quota) {
      return { hasError: true, errorMessage: quota };
    }
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed.error && parsed.error.includes('insufficient permissions')) {
        return {
          hasError: true,
          errorMessage: `Akses ditolak saat ${parsed.operationType || 'mengakses data'} (${parsed.path || 'database'}). Pastikan Anda masuk dengan akun Google yang memiliki izin.`,
        };
      }
      return { hasError: true, errorMessage: parsed.error || error.message };
    } catch {
      return { hasError: true, errorMessage: error.message || 'Terjadi kendala tidak terduga.' };
    }
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
            <div className="w-12 h-12 mx-auto rounded-lg bg-red-50 text-red-600 flex items-center justify-center mb-4">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-semibold text-slate-900 mb-2">
              Terjadi Kendala Koneksi Data
            </h1>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
