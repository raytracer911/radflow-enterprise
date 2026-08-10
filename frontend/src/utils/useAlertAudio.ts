import { useCallback } from 'react';
import { create } from 'zustand';

interface AlertAudioState {
  isAlarmActive: boolean;
  volumeMultiplier: number; // 1.0 (Normal), 1.4 (Loud), 1.8 (Max Boost)
  setAlarmActive: (active: boolean) => void;
  setVolumeMultiplier: (vol: number) => void;
}

export const useAlertAudioStore = create<AlertAudioState>((set) => ({
  isAlarmActive: false,
  volumeMultiplier: 1.4, // Default to loud & clear
  setAlarmActive: (active) => set({ isAlarmActive: active }),
  setVolumeMultiplier: (vol) => set({ volumeMultiplier: vol }),
}));

let audioCtx: AudioContext | null = null;
let masterCompressor: DynamicsCompressorNode | null = null;
let emergencyOscillators: {
  osc: OscillatorNode;
  lfo?: OscillatorNode;
  lfoGain?: GainNode;
  gainNode: GainNode;
}[] = [];
let emergencyVibrationInterval: NodeJS.Timeout | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function getMasterOutput(ctx: AudioContext): AudioNode {
  if (!masterCompressor) {
    // Professional limiter & compressor to prevent clipping while maximizing perceived loudness
    masterCompressor = ctx.createDynamicsCompressor();
    masterCompressor.threshold.setValueAtTime(-12, ctx.currentTime);
    masterCompressor.knee.setValueAtTime(10, ctx.currentTime);
    masterCompressor.ratio.setValueAtTime(8, ctx.currentTime);
    masterCompressor.attack.setValueAtTime(0.003, ctx.currentTime);
    masterCompressor.release.setValueAtTime(0.25, ctx.currentTime);
    masterCompressor.connect(ctx.destination);
  }
  return masterCompressor;
}

function triggerVibration(priority: 'emergency' | 'high' | 'info') {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      if (priority === 'emergency') {
        // Urgent 5-pulse tactile vibration
        navigator.vibrate([600, 150, 600, 150, 600, 150, 600, 200, 1000]);
      } else if (priority === 'high') {
        // Distinct 3-pulse vibration
        navigator.vibrate([400, 150, 400, 150, 600]);
      } else {
        // Standard notification ping
        navigator.vibrate([250]);
      }
    } catch (err) {
      console.warn('[Vibration Engine] Failed to dispatch vibration:', err);
    }
  }
}

/**
 * High-urgency, loud, continuous hospital emergency alarm / trauma siren.
 * Sweeps between 750Hz and 1100Hz with subharmonic resonance.
 */
function playEmergencySiren() {
  const ctx = getAudioContext();
  if (!ctx) return;

  // Stop any ongoing siren first
  stopEmergencySiren();

  const dest = getMasterOutput(ctx);
  const now = ctx.currentTime;
  const vol = useAlertAudioStore.getState().volumeMultiplier;

  // Primary Siren Oscillator (Sweeping pitch)
  const lfo = ctx.createOscillator();
  lfo.frequency.setValueAtTime(2.5, now); // 2.5 Hz fast urgent warble

  const lfoGain = ctx.createGain();
  lfoGain.gain.setValueAtTime(220, now); // Sweep +/- 220Hz (680Hz to 1120Hz)

  const oscMain = ctx.createOscillator();
  oscMain.type = 'sawtooth'; // Sawtooth for rich, penetrating hospital emergency acoustic presence
  oscMain.frequency.setValueAtTime(900, now);

  const gainMain = ctx.createGain();
  gainMain.gain.setValueAtTime(Math.min(0.85 * vol, 1.0), now); // Louder volume

  lfo.connect(lfoGain);
  lfoGain.connect(oscMain.frequency);
  oscMain.connect(gainMain);
  gainMain.connect(dest);

  // Subharmonic Oscillator (450Hz sine body for deeper acoustic punch)
  const oscSub = ctx.createOscillator();
  oscSub.type = 'sine';
  oscSub.frequency.setValueAtTime(450, now);

  const gainSub = ctx.createGain();
  gainSub.gain.setValueAtTime(Math.min(0.5 * vol, 0.8), now);

  oscSub.connect(gainSub);
  gainSub.connect(dest);

  // Start Oscillators
  lfo.start();
  oscMain.start();
  oscSub.start();

  emergencyOscillators.push(
    { osc: oscMain, lfo, lfoGain, gainNode: gainMain },
    { osc: oscSub, gainNode: gainSub },
  );

  // Vibration
  triggerVibration('emergency');
  emergencyVibrationInterval = setInterval(() => {
    triggerVibration('emergency');
  }, 3500);

  useAlertAudioStore.getState().setAlarmActive(true);
}

function stopEmergencySiren() {
  if (emergencyVibrationInterval) {
    clearInterval(emergencyVibrationInterval);
    emergencyVibrationInterval = null;
  }

  emergencyOscillators.forEach(({ osc, lfo, lfoGain, gainNode }) => {
    try {
      osc.stop();
      if (lfo) lfo.stop();
      osc.disconnect();
      if (lfo) lfo.disconnect();
      if (lfoGain) lfoGain.disconnect();
      gainNode.disconnect();
    } catch {
      // Ignore already stopped
    }
  });

  emergencyOscillators = [];
  useAlertAudioStore.getState().setAlarmActive(false);
}

/**
 * Loud, extended 4-chord medical chime with resonant acoustic bell decay.
 * Lasts 4.2 seconds.
 * Notes: F5 (698.46 Hz) -> A5 (880.00 Hz) -> C6 (1046.50 Hz) -> F6 (1396.91 Hz)
 */
function playHospitalChime() {
  const ctx = getAudioContext();
  if (!ctx) return;

  const dest = getMasterOutput(ctx);
  const now = ctx.currentTime;
  const vol = useAlertAudioStore.getState().volumeMultiplier;

  const chords = [
    { freq: 698.46, time: 0.0, dur: 3.2, gain: 0.75 * vol },  // F5
    { freq: 880.00, time: 0.25, dur: 3.5, gain: 0.80 * vol }, // A5
    { freq: 1046.50, time: 0.50, dur: 3.8, gain: 0.85 * vol },// C6
    { freq: 1396.91, time: 0.75, dur: 4.2, gain: 0.90 * vol },// F6
  ];

  chords.forEach(({ freq, time, dur, gain }) => {
    const noteTime = now + time;

    // Primary bell tone (triangle for warm clarity)
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, noteTime);

    // Harmonic shimmer (sine octave harmonic for crystal clear projection)
    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(freq * 2, noteTime);

    const gainNode = ctx.createGain();
    const peakGain = Math.min(gain, 1.0);
    gainNode.gain.setValueAtTime(0.0001, noteTime);
    gainNode.gain.exponentialRampToValueAtTime(peakGain, noteTime + 0.04);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, noteTime + dur);

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.0001, noteTime);
    shimmerGain.gain.exponentialRampToValueAtTime(peakGain * 0.35, noteTime + 0.03);
    shimmerGain.gain.exponentialRampToValueAtTime(0.0001, noteTime + dur * 0.7);

    osc.connect(gainNode);
    gainNode.connect(dest);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(dest);

    osc.start(noteTime);
    shimmer.start(noteTime);
    osc.stop(noteTime + dur);
    shimmer.stop(noteTime + dur);
  });

  triggerVibration('high');
}

/**
 * Loud, distinct double-pulse clinical alert chime.
 * Lasts 2.2 seconds.
 * Notes: E5 (659.25 Hz) -> B5 (987.77 Hz) -> E6 (1318.51 Hz)
 */
function playSystemPing() {
  const ctx = getAudioContext();
  if (!ctx) return;

  const dest = getMasterOutput(ctx);
  const now = ctx.currentTime;
  const vol = useAlertAudioStore.getState().volumeMultiplier;

  const notes = [
    { freq: 659.25, time: 0.0, dur: 1.8, gain: 0.7 * vol },   // E5
    { freq: 987.77, time: 0.18, dur: 2.0, gain: 0.75 * vol }, // B5
    { freq: 1318.51, time: 0.36, dur: 2.2, gain: 0.8 * vol }, // E6
  ];

  notes.forEach(({ freq, time, dur, gain }) => {
    const noteTime = now + time;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, noteTime);

    const gainNode = ctx.createGain();
    const peakGain = Math.min(gain, 1.0);
    gainNode.gain.setValueAtTime(0.0001, noteTime);
    gainNode.gain.exponentialRampToValueAtTime(peakGain, noteTime + 0.03);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, noteTime + dur);

    osc.connect(gainNode);
    gainNode.connect(dest);

    osc.start(noteTime);
    osc.stop(noteTime + dur);
  });

  triggerVibration('info');
}

export function useAlertAudio() {
  const { isAlarmActive, volumeMultiplier, setVolumeMultiplier } = useAlertAudioStore();

  const playAlert = useCallback((priority: 'emergency' | 'high' | 'info') => {
    try {
      if (priority === 'emergency') {
        playEmergencySiren();
      } else if (priority === 'high') {
        playHospitalChime();
      } else {
        playSystemPing();
      }
    } catch (err) {
      console.error('[Audio Service] Failed to play alert sound:', err);
    }
  }, []);

  const stopAllAlerts = useCallback(() => {
    try {
      stopEmergencySiren();
    } catch (err) {
      console.error('[Audio Service] Failed to stop alert sounds:', err);
    }
  }, []);

  return {
    isAlarmActive,
    volumeMultiplier,
    setVolumeMultiplier,
    playAlert,
    stopAllAlerts,
  };
}
