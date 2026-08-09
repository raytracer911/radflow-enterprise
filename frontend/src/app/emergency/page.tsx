"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function EmergencyRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/');
  }, [router]);

  return null;
}
