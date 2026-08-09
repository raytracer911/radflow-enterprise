"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { EmergencyBoardContent } from '@/components/EmergencyBoardContent';

export default function EmergencyTriageDashboard() {
  return (
    <AuthenticatedLayout>
      <EmergencyBoardContent />
    </AuthenticatedLayout>
  );
}
