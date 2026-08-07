"use client";

import React, { useState, useEffect } from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { useAuthStore } from '@/store/authStore';
import Modal from '@/components/Modal';

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

// Defined at module scope so it isn't remounted on every parent render
// (which would drop focus while typing).
function PasswordField({
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  disabled,
  autoFocus,
  onKeyDown,
}: PasswordFieldProps) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div>
      <label className="text-[10px] font-bold text-[var(--foreground)] opacity-70 uppercase tracking-wider block mb-1">
        {label}
      </label>
      <div className="relative">
        <input
          type={isVisible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          autoComplete={autoComplete}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onKeyDown={onKeyDown}
          className="w-full clay-input pl-3 pr-11 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--foreground)]/40"
        />
        <button
          type="button"
          onClick={() => setIsVisible((v) => !v)}
          disabled={disabled}
          aria-label={isVisible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          title={isVisible ? 'Hide password' : 'Show password'}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-[var(--foreground)] opacity-50 hover:opacity-100 hover:text-hospital-blue transition-all cursor-pointer disabled:cursor-not-allowed"
        >
          {isVisible ? (
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
            </svg>
          ) : (
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { user, accessToken } = useAuthStore();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [vibrationEnabled, setVibrationEnabled] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);

  const resetPasswordForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPwMessage(null);
    setPwSuccess(false);
  };

  const openPasswordModal = () => {
    resetPasswordForm();
    setIsPasswordModalOpen(true);
  };

  const closePasswordModal = () => {
    if (pwSaving) return;
    setIsPasswordModalOpen(false);
    resetPasswordForm();
  };

  const PASSWORD_COMPLEXITY =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?~`]).{12,}$/;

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

  const handleChangePassword = async () => {
    setPwMessage(null);
    setPwSuccess(false);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPwMessage('Please fill in all password fields.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMessage('New password and confirmation do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setPwMessage('New password must be different from the current password.');
      return;
    }
    if (!PASSWORD_COMPLEXITY.test(newPassword)) {
      setPwMessage(
        'Password must be at least 12 characters and include an uppercase letter, a lowercase letter, a number, and a special character.',
      );
      return;
    }

    setPwSaving(true);
    try {
      const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';
      const response = await fetch(`${API_URL}/auth/change-password`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          oldPassword: currentPassword,
          newPassword,
        }),
      });

      const raw = await response.json().catch(() => null);

      if (!response.ok) {
        const serverMessage =
          raw?.error?.message || raw?.message || 'Failed to update password.';
        throw new Error(serverMessage);
      }

      setPwSuccess(true);
      setPwMessage('Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      // Let the user see the confirmation, then close the dialog
      setTimeout(() => {
        setIsPasswordModalOpen(false);
        setPwMessage(null);
        setPwSuccess(false);
      }, 1600);
    } catch (err) {
      setPwMessage(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setPwSaving(false);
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

            <div className="clay-input p-5">
              <h3 className="text-sm font-bold text-[var(--foreground)] uppercase tracking-wider mb-2">
                Security
              </h3>

              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <span className="text-xs font-bold text-[var(--foreground)] block">Account Password</span>
                  <span className="text-[10px] text-[var(--foreground)] opacity-60">
                    Change the password used to sign in to your account
                  </span>
                </div>
                <button
                  onClick={openPasswordModal}
                  className="shrink-0 flex items-center gap-2 bg-hospital-blue hover:bg-sky-500 text-white text-xs font-bold px-4 py-2.5 rounded-lg transition-colors cursor-pointer"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                  Change Password
                </button>
              </div>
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

      {/* Change Password Dialog */}
      <Modal
        isOpen={isPasswordModalOpen}
        onClose={closePasswordModal}
        title="Change Password"
      >
        <p className="text-xs text-[var(--foreground)] opacity-70 leading-relaxed mb-4">
          Must be at least 12 characters and include an uppercase letter, a lowercase letter, a number, and a special character.
        </p>

        <div className="space-y-3">
          <PasswordField
            label="Current Password"
            value={currentPassword}
            onChange={setCurrentPassword}
            disabled={pwSaving}
            autoComplete="current-password"
            placeholder="Enter current password"
            autoFocus
          />

          <PasswordField
            label="New Password"
            value={newPassword}
            onChange={setNewPassword}
            disabled={pwSaving}
            autoComplete="new-password"
            placeholder="Enter new password"
          />

          <PasswordField
            label="Confirm New Password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            disabled={pwSaving}
            autoComplete="new-password"
            placeholder="Re-enter new password"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !pwSaving) {
                handleChangePassword();
              }
            }}
          />

          {pwMessage && (
            <div className={`text-xs text-center font-bold ${pwSuccess ? 'text-emerald-500' : 'text-rose-500'}`}>
              {pwMessage}
            </div>
          )}

          <div className="flex gap-3 pt-2 border-t border-[var(--glass-border)] mt-2">
            <button
              onClick={closePasswordModal}
              disabled={pwSaving}
              className="flex-1 clay-btn clay-btn-outline text-xs px-4 py-2.5 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              onClick={handleChangePassword}
              disabled={pwSaving}
              className="flex-1 bg-hospital-blue hover:bg-sky-500 text-white text-xs font-bold px-4 py-2.5 rounded-lg transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {pwSaving ? 'Updating…' : 'Update Password'}
            </button>
          </div>
        </div>
      </Modal>
    </AuthenticatedLayout>
  );
}
