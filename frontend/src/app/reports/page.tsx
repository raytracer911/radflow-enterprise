"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import ReportsModule from '@/modules/reports/ReportsModule';

export default function ReportsPage() {
  return (
    <AuthenticatedLayout>
      <ReportsModule view="reports" />
    </AuthenticatedLayout>
  );
}
