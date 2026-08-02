"use client";

import React, { useState, useEffect } from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { useAuthStore } from '@/store/authStore';

export default function ProfilePage() {
  const { user, accessToken } = useAuthStore();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setSoundEnabled(user.soundEnabled !== false && user.sound_enabled !== false);
      setVibrationEnabled(user.vibrationEnabled !== false && user.vibration_enabled !== false);
    }
  }, [user]);

  const handleToggleSound = async () => {
    const newVal = !soundEnabled;
    setSoundEnabled(newVal);
    await savePreferences(newVal, vibrationEnabled);
  };

  const handleToggleVibration = async () => {
    const newVal = !vibrationEnabled;
    setVibrationEnabled(newVal);
    await savePreferences(soundEnabled, newVal);
  };

  const savePreferences = async (sound: boolean, vibration: boolean) => {
    setSaving(true);
    setMessage(null);
    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      const response = await fetch(`${API_URL}/notifications/preferences`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sound_enabled: sound,
          vibration_enabled: vibration,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to save preferences');
      }

      const rawResponse = await response.json();
      const updatedData = rawResponse.data || rawResponse;
      
      // Update local state store
      if (user) {
        const updatedUser = {
          ...user,
          soundEnabled: updatedData.soundEnabled ?? updatedData.sound_enabled ?? sound,
          vibrationEnabled: updatedData.vibrationEnabled ?? updatedData.vibration_enabled ?? vibration,
          sound_enabled: updatedData.sound_enabled ?? sound,
          vibration_enabled: updatedData.vibration_enabled ?? vibration,
        };
        
        useAuthStore.setState({ user: updatedUser });
        localStorage.setItem('user_profile', JSON.stringify(updatedUser));
      }

      setMessage('Notification preferences updated successfully.');
      setTimeout(() => setMessage(null), 3000);
    } catch (err) {
      console.error(err);
      setMessage('Failed to update preferences on server.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthenticatedLayout>
      <div className="clay-card p-8 relative overflow-hidden backdrop-blur-md max-w-2xl mx-auto shadow-xl">
        <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-hospital-blue/15 blur-3xl" />
        
        <h2 className="text-xl font-extrabold text-[var(--foreground)] mb-6 uppercase tracking-wider">
          Enterprise Profile Card
        </h2>

        {user && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 clay-input p-5 text-sm font-medium">
              <span className="text-[var(--foreground)] opacity-70 font-semibold">Username:</span>
              <strong className="text-[var(--foreground)]">@{user.username}</strong>
              
              <span className="text-[var(--foreground)] opacity-70 font-semibold">Security Group:</span>
              <strong className="text-[var(--foreground)]">{user.role}</strong>
              
              <span className="text-[var(--foreground)] opacity-70 font-semibold">Active Roles:</span>
              <strong className="text-[var(--foreground)]">{user.roles.join(', ')}</strong>

              <span className="text-[var(--foreground)] opacity-70 font-semibold">Account ID:</span>
              <span className="text-[var(--foreground)] font-mono text-xs truncate">{user.id}</span>
            </div>

            <div className="clay-input p-5 space-y-4">
              <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider mb-2">
                Notification Preferences (Informational Alerts)
              </h3>
              
              <p className="text-xs text-[var(--foreground)] opacity-70 leading-relaxed mb-4">
                Configure sound and haptic vibration feedback for standard informational notifications.
              </p>

              <div className="flex items-center justify-between py-2 border-b border-[var(--glass-border)]">
                <div>
                  <span className="text-xs font-bold text-[var(--foreground)] block">Audible Sound Alerts</span>
                  <span className="text-[10px] text-[var(--foreground)] opacity-60">Play ping sounds for standard events</span>
                </div>
                <button
                  onClick={handleToggleSound}
                  disabled={saving}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${soundEnabled ? 'bg-hospital-blue' : 'bg-slate-500'}`}
                >
                  <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${soundEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
                </button>
              </div>

              <div className="flex items-center justify-between py-2">
                <div>
                  <span className="text-xs font-bold text-[var(--foreground)] block">Haptic Vibration</span>
                  <span className="text-[10px] text-[var(--foreground)] opacity-60">Trigger hardware vibration pulses</span>
                </div>
                <button
                  onClick={handleToggleVibration}
                  disabled={saving}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${vibrationEnabled ? 'bg-hospital-blue' : 'bg-slate-500'}`}
                >
                  <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${vibrationEnabled ? 'translate-x-4' : 'translate-x-0'}`} />
                </button>
              </div>

              {message && (
                <div className={`mt-3 text-xs text-center font-medium ${message.includes('successfully') ? 'text-emerald-500 font-bold' : 'text-rose-500 font-bold'}`}>
                  {message}
                </div>
              )}
            </div>

            <div className="bg-rose-500/10 border border-rose-500/20 p-4 rounded-xl">
              <span className="text-rose-500 font-bold block text-xs uppercase mb-1">
                ⚠️ Strict Alert Override Guard
              </span>
              <p className="text-[10px] text-[var(--foreground)] opacity-80 leading-relaxed">
                Critical and high-priority alerts (<strong>EMERGENCY</strong>, <strong>ASSIGNMENT</strong>, <strong>THEATRE</strong>, and <strong>C-ARM</strong>) bypass these preferences. Sound and vibration dispatches for these events cannot be disabled under any conditions to comply with patient safety protocols.
              </p>
            </div>
          </div>
        )}
      </div>
    </AuthenticatedLayout>
  );
}
