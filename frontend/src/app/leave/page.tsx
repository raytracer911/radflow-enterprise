"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import LeaveModule from '@/modules/leave/LeaveModule';

export default function LeavePage() {
  return (
    <AuthenticatedLayout>
      <LeaveModule />
    </AuthenticatedLayout>
  );
}
