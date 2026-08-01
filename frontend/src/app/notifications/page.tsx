"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';

export default function NotificationsPage() {
  return (
    <AuthenticatedLayout>
      <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-8 relative overflow-hidden backdrop-blur-md">
        <div className="absolute top-0 right-0 -z-10 h-32 w-32 rounded-full bg-hospital-blue/15 blur-3xl" />
        <h2 className="text-xl font-extrabold text-white mb-4 uppercase tracking-wider">
          Notifications Archive
        </h2>
        <p className="text-slate-400 text-sm mb-6 max-w-xl">
          Review past trauma broadcasts, dispatcher assign updates, and clinical schedule announcements.
        </p>
        <div className="text-slate-500 italic text-sm">
          No archived notifications found.
        </div>
      </div>
    </AuthenticatedLayout>
  );
}
