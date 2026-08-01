"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import AdminModule from '@/modules/admin/AdminModule';

export default function AdminBackupPage() {
  return (
    <AuthenticatedLayout>
      <AdminModule subView="backup" />
    </AuthenticatedLayout>
  );
}
