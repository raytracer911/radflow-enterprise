"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import AssignmentsModule from '@/modules/assignments/AssignmentsModule';

export default function MyAssignmentsPage() {
  return (
    <AuthenticatedLayout>
      <AssignmentsModule personalOnly={true} />
    </AuthenticatedLayout>
  );
}
