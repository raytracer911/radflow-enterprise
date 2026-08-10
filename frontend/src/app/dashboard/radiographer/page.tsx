"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import { RadiographerDashboardContent } from '@/components/RadiographerDashboardContent';

export default function RadiographerDashboardPage() {
  return (
    <AuthenticatedLayout>
      <RadiographerDashboardContent />
    </AuthenticatedLayout>
  );
}
