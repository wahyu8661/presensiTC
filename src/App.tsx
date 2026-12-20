/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  IdCard,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import type {
  AttendanceEvent,
  Participant,
  WorkspaceTab,
} from './types/attendance';
import {
  fetchEvents,
  fetchParticipants,
  subscribeEventsRealtime,
  subscribeParticipantsRealtime,
} from './services/supabaseService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SupabaseSetupBanner } from './components/SupabaseSetupBanner';
import { LaporanPage } from './components/LaporanPage';
import { ScanBarcodePage } from './components/ScanBarcodePage';
import { CardMergeStudio } from './components/CardMergeStudio';
import { AdminPage } from './components/AdminPage';

const ACTIVE_EVENT_STORAGE_KEY = 'attaufiq_active_event_id';

const NAV_TABS: { id: WorkspaceTab; label: string; shortLabel: string; icon: React.ElementType }[] = [
  { id: 'laporan', label: 'Laporan', shortLabel: 'Laporan', icon: ClipboardList },
  { id: 'scan', label: 'Scan QR', shortLabel: 'Scan QR', icon: QrCode },
  { id: 'kartu', label: 'Generate Kartu', shortLabel: 'Kartu', icon: IdCard },
  { id: 'admin', label: 'Admin', shortLabel: 'Admin', icon: ShieldCheck },
];

function readEventQueryParam(): string | null {
  try {
    const val = new URLSearchParams(window.location.search).get('event');
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

function PresensiAttaufiqApp() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('laporan');

  const [events, setEvents] = useState<AttendanceEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [checkingSetup, setCheckingSetup] = useState(false);

  const [activeEventId, setActiveEventId] = useState<string | null>(() => {
    const q = readEventQueryParam();
    if (q) return q;
    try {
      return window.localStorage.getItem(ACTIVE_EVENT_STORAGE_KEY);
    } catch {
      return null;
    }
  });
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loadedParticipantsEventId, setLoadedParticipantsEventId] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    try {
      const result = await fetchEvents();
      setNeedsSetup(result.needsSetup);
      setEvents(result.events);
      setConnectionError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setConnectionError(msg || 'Gagal terhubung ke database Supabase.');
    } finally {
      setEventsLoading(false);
    }
  }, []);

  const loadParticipants = useCallback(async (eventId: string | null) => {
    if (!eventId) {
      setParticipants([]);
      setLoadedParticipantsEventId(null);
      return;
    }
    try {
      const result = await fetchParticipants(eventId);
      if (result.needsSetup) {
        setNeedsSetup(true);
        setParticipants([]);
        return;
      }
      setParticipants(result.participants);
      setLoadedParticipantsEventId(eventId);
      setConnectionError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setConnectionError(msg || 'Gagal memuat daftar siswa dari Supabase.');
    }
  }, []);

  const reloadAll = useCallback(async () => {
    setCheckingSetup(true);
    try {
      const result = await fetchEvents();
      setNeedsSetup(result.needsSetup);
      setEvents(result.events);
      setConnectionError(null);
      if (!result.needsSetup) {
        const nextActiveId =
          activeEventId && result.events.some((ev) => ev.id === activeEventId)
            ? activeEventId
            : result.events[0]?.id ?? null;
        await loadParticipants(nextActiveId);
      } else {
        setParticipants([]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setConnectionError(msg || 'Gagal terhubung ke database Supabase.');
    } finally {
      setEventsLoading(false);
      setCheckingSetup(false);
    }
  }, [activeEventId, loadParticipants]);

  // 1. Initial load + realtime subscription for events
  useEffect(() => {
    void loadEvents();
    const unsub = subscribeEventsRealtime(() => {
      void loadEvents();
    });
    return unsub;
  }, [loadEvents]);

  // 2. Keep active event valid when events list changes
  useEffect(() => {
    if (events.length === 0) return;
    const found = activeEventId && events.some((ev) => ev.id === activeEventId);
    if (!found) {
      const nextId = events[0].id;
      setActiveEventId(nextId);
      try {
        window.localStorage.setItem(ACTIVE_EVENT_STORAGE_KEY, nextId);
      } catch {
        // Ignore storage restrictions
      }
    }
  }, [events, activeEventId]);

  const activeEvent = useMemo(
    () => events.find((ev) => ev.id === activeEventId) || events[0] || null,
    [events, activeEventId]
  );

  // 3. Load + realtime subscription for participants in the active event
  const activeId = activeEvent?.id ?? null;
  useEffect(() => {
    if (!activeId || needsSetup) {
      setParticipants([]);
      return;
    }
    void loadParticipants(activeId);
    const unsub = subscribeParticipantsRealtime(activeId, () => {
      void loadParticipants(activeId);
    });
    return unsub;
  }, [activeId, needsSetup, loadParticipants]);

  const reloadParticipants = useCallback(() => {
    void loadParticipants(activeId);
  }, [activeId, loadParticipants]);

  const handleSelectEvent = (eventId: string) => {
    setActiveEventId(eventId);
    try {
      window.localStorage.setItem(ACTIVE_EVENT_STORAGE_KEY, eventId);
    } catch {
      // Ignore storage restrictions
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7FB] text-[#0F172A] flex flex-col">
      {/* Attaufiq Royal Navy Top Navigation Bar (4 Clean Pages) */}
      <header className="no-print sticky top-0 z-40 bg-[#102380] border-b-[3px] border-[#FDD000]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveTab('laporan')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus:outline-none"
          >
            <div className="w-8 h-8 rounded-lg bg-[#FDD000] text-[#102380] flex items-center justify-center font-display font-extrabold text-sm shrink-0">
              A
            </div>
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white">
              Presensi Attaufiq
            </span>
          </button>

          {/* Desktop 4-Page Tabs */}
          <nav className="hidden md:flex items-center gap-1 h-full" aria-label="Navigasi utama">
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-full px-4 flex items-center gap-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#FDD000]'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  {isActive && (
                    <span className="absolute bottom-0 inset-x-3 h-[3px] bg-[#FDD000] rounded-t" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Action: Quick Scan button on desktop */}
          <div className="hidden sm:flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'scan' ? 'laporan' : 'scan')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#102380] bg-[#FDD000] hover:bg-[#f5c400] rounded-lg transition-colors whitespace-nowrap"
            >
              <QrCode className="w-3.5 h-3.5" />
              {activeTab === 'scan' ? 'Lihat Laporan' : 'Mulai Scan'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 md:pb-12 space-y-6">
        {needsSetup && (
          <SupabaseSetupBanner onRetry={reloadAll} checking={checkingSetup} />
        )}

        {connectionError && !needsSetup && (
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-4">
            <span>Gagal memuat data Supabase: {connectionError}</span>
            <button
              type="button"
              onClick={reloadAll}
              disabled={checkingSetup}
              className="px-3 py-1.5 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800 whitespace-nowrap disabled:opacity-60"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {activeTab === 'laporan' && (
          <LaporanPage
            events={events}
            activeEvent={activeEvent}
            participants={participants}
            participantsReady={Boolean(activeId) && loadedParticipantsEventId === activeId}
            loading={eventsLoading && !activeEvent}
            onSelectEvent={handleSelectEvent}
            onGoScan={() => setActiveTab('scan')}
            onGoAdmin={() => setActiveTab('admin')}
          />
        )}

        {activeTab === 'scan' && (
          <ScanBarcodePage
            event={activeEvent}
            participants={participants}
            onCheckedIn={reloadParticipants}
          />
        )}

        {activeTab === 'kartu' && (
          <CardMergeStudio
            activeEvent={activeEvent}
            participants={participants}
            onDataChanged={reloadAll}
            onGoAdmin={() => setActiveTab('admin')}
          />
        )}

        {activeTab === 'admin' && (
          <AdminPage
            events={events}
            activeEvent={activeEvent}
            participants={participants}
            onSelectEvent={handleSelectEvent}
            onDataChanged={reloadAll}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation (4 Pages, compact <=15% viewport height) */}
      <nav
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-[#102380] border-t-2 border-[#FDD000] grid grid-cols-4"
        aria-label="Navigasi bawah"
      >
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                isActive ? 'text-[#FDD000]' : 'text-white/75'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="whitespace-nowrap">{tab.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PresensiAttaufiqApp />
    </ErrorBoundary>
  );
}
