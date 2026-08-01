"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import ShiftsModule from '@/modules/shifts/ShiftsModule';

export default function ShiftsPage() {
  return (
    <AuthenticatedLayout>
      <ShiftsModule personalOnly={false} />
    </AuthenticatedLayout>
  );
}
