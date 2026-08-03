"use client";

import React, { useState, useEffect } from 'react';
import { getApiBaseUrl, getAuthToken } from '@/utils/apiUrl';

interface TheatreRoom {
  id: string;
  name: string;
  currentProcedure: string | null;
  surgeon: string | null;
  status: 'In Use' | 'Available' | 'Cleaning';
  requiresImaging: boolean;
  imagingStatus?: 'None' | 'Requested' | 'In Progress' | 'Completed';
}

export default function TheatreModule() {
  const [theatres, setTheatres] = useState<TheatreRoom[]>([]);
  
  const fetchTheatres = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch(`${getApiBaseUrl()}/theatre`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        const items = data.data || data || [];
        if (Array.isArray(items)) {
          setTheatres(items);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch theatres:', err);
    }
  };

  useEffect(() => {
    fetchTheatres();
  }, []);

  const handleRequestImaging = (id: string) => {
    setTheatres(prev => prev.map(t => 
      t.id === id ? { ...t, requiresImaging: true, imagingStatus: 'Requested' } : t
    ));
  };

  const getStatusColor = (status: string) => {
    switch(status) {
      case 'Available': return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
      case 'In Use': return 'bg-rose-500/20 text-rose-400 border-rose-500/30 animate-pulse';
      case 'Cleaning': return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
      default: return 'bg-slate-500/20 text-[var(--foreground)] opacity-70 border-slate-500/30';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end mb-8">
        <div>
          <h1 className="text-3xl font-black text-[var(--foreground)] tracking-tight uppercase flex items-center gap-3">
            <span className="relative flex h-4 w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-violet-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-4 w-4 bg-violet-500"></span>
            </span>
            Theatre Logistics Board
          </h1>
          <p className="text-[var(--foreground)] opacity-70 text-sm mt-1">Live Operating Room Coordination</p>
        </div>
        <div className="text-xs font-bold uppercase tracking-widest text-violet-400 bg-violet-950/30 border border-violet-900/50 px-4 py-2 rounded-xl backdrop-blur-md">
          {theatres.filter(t => t.status === 'In Use').length} Active Theatres
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {theatres.map(theatre => (
          <div key={theatre.id} className="p-6 rounded-2xl rf-bg-900 border border-[var(--glass-border)] backdrop-blur-sm transition-all hover:border-[var(--glass-border)] shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-start mb-4">
                <h2 className="text-xl font-black text-[var(--foreground)]">{theatre.name}</h2>
                <span className={`px-2.5 py-1 text-[10px] font-black uppercase rounded border ${getStatusColor(theatre.status)}`}>
                  {theatre.status}
                </span>
              </div>
              
              {theatre.status === 'In Use' ? (
                <div className="space-y-2 mb-6 rf-bg-950 p-4 rounded-xl border border-[var(--glass-border)]">
                  <div>
                    <p className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-bold">Procedure</p>
                    <p className="text-sm font-bold text-violet-300">{theatre.currentProcedure}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[var(--foreground)] opacity-60 uppercase font-bold">Surgeon</p>
                    <p className="text-sm font-semibold text-[var(--foreground)] opacity-80">{theatre.surgeon}</p>
                  </div>
                </div>
              ) : (
                <div className="py-8 text-center text-[var(--foreground)] opacity-60 font-medium italic">
                  {theatre.status === 'Available' ? 'Ready for next patient' : 'Currently being sanitized'}
                </div>
              )}
            </div>

            {theatre.status === 'In Use' && (
              <div className="mt-4 pt-4 border-t border-[var(--glass-border)]">
                {theatre.requiresImaging && theatre.imagingStatus !== 'None' ? (
                  <div className={`p-3 rounded-xl border flex items-center justify-between ${
                    theatre.imagingStatus === 'Requested' ? 'bg-amber-500/10 border-amber-500/30 text-amber-400 animate-pulse' :
                    theatre.imagingStatus === 'In Progress' ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' :
                    'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  }`}>
                    <span className="text-xs font-bold uppercase tracking-wider">
                      Imaging: {theatre.imagingStatus}
                    </span>
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      {theatre.imagingStatus === 'Requested' && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />}
                      {theatre.imagingStatus === 'In Progress' && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />}
                      {theatre.imagingStatus === 'Completed' && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />}
                    </svg>
                  </div>
                ) : (
                  <button 
                    onClick={() => handleRequestImaging(theatre.id)}
                    className="w-full bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs uppercase tracking-wider py-3 rounded-xl transition-all shadow-lg shadow-violet-600/20"
                  >
                    Request Intraoperative Imaging
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {theatres.length === 0 && (
          <div className="col-span-full py-12 text-center text-[var(--foreground)] opacity-60 border-2 border-dashed border-[var(--glass-border)] rounded-2xl">
            No active theatre rooms configured in database.
          </div>
        )}
      </div>
    </div>
  );
}
