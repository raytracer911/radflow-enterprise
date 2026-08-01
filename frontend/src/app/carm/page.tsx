"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import CArmModule from '@/modules/carm/CArmModule';

export default function CArmPage() {
  return (
    <AuthenticatedLayout>
      <CArmModule />
    </AuthenticatedLayout>
  );
}
