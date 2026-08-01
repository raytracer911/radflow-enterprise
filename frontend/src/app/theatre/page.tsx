"use client";

import React from 'react';
import AuthenticatedLayout from '@/app/components/layouts/AuthenticatedLayout';
import TheatreModule from '@/modules/theatre/TheatreModule';

export default function TheatrePage() {
  return (
    <AuthenticatedLayout>
      <TheatreModule />
    </AuthenticatedLayout>
  );
}
