import { useCallback } from 'react';
import { create } from 'zustand';

interface AlertAudioState {
  isAlarmActive: boolean;
  setAlarmActive: (active: boolean) => void;
}

export const useAlertAudioStore = create<AlertAudioState>((set) => ({
  isAlarmActive: false,
  setAlarmActive: (active) => set({ isAlarmActive: active }),
}));

let audioCtx: AudioContext | null = null;
let emergencyOscillators: { osc: OscillatorNode; lfo: OscillatorNode; lfoGain: GainNode; gainNode: GainNode }[] = [];
let emergencyVibrationInterval: NodeJS.Timeout | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
}

function triggerVibration(priority: 'emergency' | 'high') {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      // Pattern: vibrate 500ms, pause 200ms, repeat
      navigator.vibrate([500, 200, 500, 200, 500]);
      console.log(`[Vibration Engine] Dispatched tactile feedback for ${priority} alert.`);
    } catch (err) {
      console.warn('[Vibration Engine] Failed to dispatch vibration:', err);
    }
  }
}

function playEmergencySiren() {
  const ctx = getAudioContext();
  if (!ctx) return;

  // Prevent multiple sirens from playing at once
  stopEmergencySiren();

  const dest = ctx.destination;

  // Create nodes
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 2; // 2 Hz sweep speed (warble warble)

  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 150; // Pitch range modulation (750Hz +/- 150Hz = 600Hz - 900Hz)

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = 750; // Center pitch frequency

  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(0.2, ctx.currentTime); // Standard warning volume

  // Connect LFO -> LFO Gain -> Main Osc Frequency
  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);

  // Connect Main Osc -> Gain -> Output
  osc.connect(gainNode);
  gainNode.connect(dest);

  // Start Nodes
  lfo.start();
  osc.start();

  emergencyOscillators.push({ osc, lfo, lfoGain, gainNode });

  // Initial vibration trigger
  triggerVibration('emergency');

  // Set repeating vibration interval to match siren loops
  emergencyVibrationInterval = setInterval(() => {
    triggerVibration('emergency');
  }, 4000);

  // Update global alert state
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
      lfo.stop();
      osc.disconnect();
      lfo.disconnect();
      lfoGain.disconnect();
      gainNode.disconnect();
    } catch (err) {
      console.warn('[Audio Service] Error stopping emergency oscillators:', err);
    }
  });

  emergencyOscillators = [];
  useAlertAudioStore.getState().setAlarmActive(false);
}

function playHospitalChime() {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const dest = ctx.destination;

  // Note 1: Db5 (554.37 Hz)
  const osc1 = ctx.createOscillator();
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(554.37, now);

  const gain1 = ctx.createGain();
  gain1.gain.setValueAtTime(0.2, now);
  gain1.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

  osc1.connect(gain1);
  gain1.connect(dest);
  osc1.start(now);
  osc1.stop(now + 1.2);

  // Note 2: A4 (440.00 Hz) offset slightly for a dual chime chord effect
  const osc2 = ctx.createOscillator();
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(440.00, now + 0.3);

  const gain2 = ctx.createGain();
  gain2.gain.setValueAtTime(0, now);
  gain2.gain.setValueAtTime(0.2, now + 0.3);
  gain2.gain.exponentialRampToValueAtTime(0.001, now + 1.5);

  osc2.connect(gain2);
  gain2.connect(dest);
  osc2.start(now + 0.3);
  osc2.stop(now + 1.5);

  // Trigger high priority vibration pattern
  triggerVibration('high');
}

function playSystemPing() {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const dest = ctx.destination;

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(880, now); // A5 high pitch

  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(0.12, now);
  gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

  osc.connect(gainNode);
  gainNode.connect(dest);
  osc.start(now);
  osc.stop(now + 0.25);
}

export function useAlertAudio() {
  const isAlarmActive = useAlertAudioStore((state) => state.isAlarmActive);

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
    playAlert,
    stopAllAlerts,
  };
}
