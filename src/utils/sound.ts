let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function playScanSound(type: 'success' | 'duplicate' | 'error'): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'success') {
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(880, now);
      oscillator.frequency.setValueAtTime(1174.66, now + 0.08);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      oscillator.start(now);
      oscillator.stop(now + 0.24);
    } else if (type === 'duplicate') {
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(520, now);
      oscillator.frequency.setValueAtTime(440, now + 0.1);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      oscillator.start(now);
      oscillator.stop(now + 0.22);
    } else {
      oscillator.type = 'sawtooth';
      oscillator.frequency.setValueAtTime(220, now);
      oscillator.frequency.setValueAtTime(180, now + 0.14);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      oscillator.start(now);
      oscillator.stop(now + 0.3);
    }
  } catch {
    // Ignore Web Audio errors on restricted devices
  }
}

export function triggerHaptic(type: 'success' | 'warning' | 'error'): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    if (type === 'success') navigator.vibrate(60);
    else if (type === 'warning') navigator.vibrate([50, 40, 50]);
    else navigator.vibrate([120, 60, 120]);
  } catch {
    // Ignore unsupported vibration
  }
}
