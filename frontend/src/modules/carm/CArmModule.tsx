"use client";

import React, { useState, useEffect } from 'react';

interface CArmAsset {
  id: string;
  name: string;
  status: 'Available' | 'Deployed' | 'Maintenance';
  currentLocation?: string;
  batteryLevel: number;
  lastMaintained: string;
}

interface DeploymentRequest {
  id: string;
  theatreRoom: string;
  procedure: string;
  surgeon: string;
  requestedTime: string;
  priority: 'Routine' | 'Urgent' | 'Emergency';
  status: 'Pending' | 'Assigned' | 'In Progress' | 'Completed';
  assignedAssetId?: string;
}

// Mock Data
const MOCK_ASSETS: CArmAsset[] = [
  { id: 'C-ARM-01', name: 'OEC Elite CFD', status: 'Available', batteryLevel: 100, lastMaintained: '2026-05-10' },
  { id: 'C-ARM-02', name: 'Siemens Cios Spin', status: 'Deployed', currentLocation: 'Theatre 4', batteryLevel: 85, lastMaintained: '2026-06-01' },
  { id: 'C-ARM-03', name: 'Philips Zenition 70', status: 'Maintenance', batteryLevel: 15, lastMaintained: '2025-12-15' },
  { id: 'C-ARM-04', name: 'OEC One CFD', status: 'Available', batteryLevel: 92, lastMaintained: '2026-04-20' },
];

const MOCK_REQUESTS: DeploymentRequest[] = [
  { id: 'REQ-C01', theatreRoom: 'Theatre 4', procedure: 'Spinal Fusion L4-L5', surgeon: 'Dr. Al-Farsi', requestedTime: new Date(Date.now() - 45 * 60000).toISOString(), priority: 'Urgent', status: 'In Progress', assignedAssetId: 'C-ARM-02' },
  { id: 'REQ-C02', theatreRoom: 'Theatre 2', procedure: 'Retrograde Pyelogram', surgeon: 'Dr. Smith', requestedTime: new Date(Date.now() - 10 * 60000).toISOString(), priority: 'Routine', status: 'Pending' },
  { id: 'REQ-C03', theatreRoom: 'Trauma Bay 1', procedure: 'Pelvic Fixation', surgeon: 'Dr. Jenkins', requestedTime: new Date().toISOString(), priority: 'Emergency', status: 'Pending' },
];

export default function CArmModule() {
  const [assets, setAssets] = useState<CArmAsset[]>(MOCK_ASSETS);
  const [requests, setRequests] = useState<DeploymentRequest[]>(MOCK_REQUESTS);
  const [isDeploying, setIsDeploying] = useState<string | null>(null);

  // Auto-refresh timer to trigger re-renders for elapsed time
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick(t => t + 1), 60000); // refresh every minute
    return () => clearInterval(timer);
  }, []);

  const handleDeploy = (reqId: string, assetId: string) => {
    setIsDeploying(reqId);
    setTimeout(() => {
      setAssets(prev => prev.map(a => a.id === assetId ? { ...a, status: 'Deployed', currentLocation: requests.find(r => r.id === reqId)?.theatreRoom } : a));
      setRequests(prev => prev.map(r => r.id === reqId ? { ...r, status: 'In Progress', assignedAssetId: assetId } : r));
      setIsDeploying(null);
    }, 800); // Simulate network latency
  };

  const handleReturn = (assetId: string) => {
    setAssets(prev => prev.map(a => a.id === assetId ? { ...a, status: 'Available', currentLocation: undefined } : a));
    setRequests(prev => prev.map(r => r.assignedAssetId === assetId ? { ...r, status: 'Completed' } : r));
  };

  const getPriorityColor = (priority: string) => {
    switch(priority) {
      case 'Emergency': return 'bg-rose-500 text-white shadow-rose-500/40 animate-pulse border-rose-400';
      case 'Urgent': return 'bg-amber-500/20 text-amber-400 border-amber-500/30';
      default: return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
    }
  };

  const getStatusColor = (status: string) => {
    switch(status) {
      case 'Available': return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
      case 'Deployed': return 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30';
      case 'Maintenance': return 'bg-rose-500/20 text-rose-400 border-rose-500/30';
      default: return 'bg-slate-500/20 text-slate-400 border-slate-500/30';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-black text-white tracking-tight uppercase flex items-center gap-3">
            <span className="relative flex h-4 w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-4 w-4 bg-cyan-500"></span>
            </span>
            Surgical C-Arm Logistics
          </h1>
          <p className="text-slate-400 text-sm mt-1">Live Asset Tracking & Deployment Hub</p>
        </div>
        <div className="text-xs font-bold uppercase tracking-widest text-cyan-400 bg-cyan-950/30 border border-cyan-900/50 px-4 py-2 rounded-xl backdrop-blur-md">
          {assets.filter(a => a.status === 'Available').length} Assets Available
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        
        {/* Left Col: Live Requests */}
        <div className="xl:col-span-2 space-y-4">
          <h2 className="text-lg font-bold text-white uppercase flex items-center gap-2 border-b border-slate-800 pb-2">
            <svg className="w-5 h-5 text-indigo-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            Deployment Requests
          </h2>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {requests.filter(r => r.status !== 'Completed').map(req => {
              const elapsedMins = Math.floor((new Date().getTime() - new Date(req.requestedTime).getTime()) / 60000);
              
              return (
                <div key={req.id} className="p-5 rounded-2xl bg-slate-900/40 border border-slate-800 backdrop-blur-sm transition-all hover:border-slate-700 hover:bg-slate-900/60 shadow-xl group">
                  <div className="flex justify-between items-start mb-4">
                    <div className="flex gap-2 items-center">
                      <span className={`px-2 py-0.5 text-[10px] font-black uppercase rounded border ${getPriorityColor(req.priority)}`}>
                        {req.priority}
                      </span>
                      <span className="text-xs font-mono text-slate-500">{req.id}</span>
                    </div>
                    <span className="text-xl font-black text-white">{req.theatreRoom}</span>
                  </div>
                  
                  <div className="space-y-1 mb-4">
                    <p className="text-sm font-bold text-cyan-100">{req.procedure}</p>
                    <p className="text-xs text-slate-400">Surgeon: <span className="text-slate-300 font-semibold">{req.surgeon}</span></p>
                    <p className="text-[10px] font-mono text-amber-500 mt-2">Requested {elapsedMins} mins ago</p>
                  </div>

                  {req.status === 'Pending' ? (
                    <div className="mt-4 pt-4 border-t border-slate-800/50">
                      <label className="text-[10px] text-slate-500 uppercase font-bold mb-2 block">Assign Asset</label>
                      <div className="flex gap-2">
                        <select 
                          id={`assign-${req.id}`}
                          className="flex-1 bg-slate-950 border border-slate-800 text-xs text-slate-300 rounded-lg px-3 py-2 outline-none focus:border-cyan-500"
                        >
                          <option value="">Select C-Arm...</option>
                          {assets.filter(a => a.status === 'Available').map(a => (
                            <option key={a.id} value={a.id}>{a.id} - {a.name} (Bat: {a.batteryLevel}%)</option>
                          ))}
                        </select>
                        <button 
                          onClick={() => {
                            const selectEl = document.getElementById(`assign-${req.id}`) as HTMLSelectElement;
                            if (selectEl.value) handleDeploy(req.id, selectEl.value);
                          }}
                          disabled={isDeploying === req.id}
                          className="bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs px-4 py-2 rounded-lg transition-colors shadow-lg shadow-cyan-600/20 disabled:opacity-50"
                        >
                          {isDeploying === req.id ? '...' : 'Deploy'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 pt-4 border-t border-slate-800/50 flex justify-between items-center bg-indigo-950/10 p-3 rounded-lg border-indigo-500/10">
                      <div>
                        <p className="text-[10px] text-indigo-400 uppercase font-bold">Assigned Asset</p>
                        <p className="text-sm font-black text-indigo-300">{req.assignedAssetId}</p>
                      </div>
                      <span className="px-2 py-1 text-[10px] font-bold text-indigo-400 bg-indigo-500/20 rounded uppercase border border-indigo-500/30">
                        In Progress
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
            
            {requests.filter(r => r.status !== 'Completed').length === 0 && (
              <div className="col-span-full py-12 text-center text-slate-500 border-2 border-dashed border-slate-800 rounded-2xl">
                No active deployment requests.
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Asset Fleet */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-white uppercase flex items-center gap-2 border-b border-slate-800 pb-2">
            <svg className="w-5 h-5 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 002-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
            Asset Fleet Status
          </h2>
          
          <div className="space-y-3">
            {assets.map(asset => (
              <div key={asset.id} className="p-4 rounded-xl bg-slate-900/40 border border-slate-800 backdrop-blur-sm transition-colors hover:bg-slate-900/80">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <h3 className="font-bold text-white">{asset.id}</h3>
                    <p className="text-xs text-slate-400">{asset.name}</p>
                  </div>
                  <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded border ${getStatusColor(asset.status)}`}>
                    {asset.status}
                  </span>
                </div>
                
                <div className="flex justify-between items-center mt-4 text-xs font-mono">
                  <div className="flex items-center gap-1.5">
                    <svg className={`w-4 h-4 ${asset.batteryLevel > 20 ? 'text-emerald-400' : 'text-rose-500'}`} fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M3 5a2 2 0 00-2 2v6a2 2 0 002 2h11a2 2 0 002-2v-1h2a1 1 0 001-1V9a1 1 0 00-1-1h-2V7a2 2 0 00-2-2H3zm11 8H3V7h11v6z" clipRule="evenodd" />
                      {asset.batteryLevel > 20 && <path d="M5 9h6v2H5V9z" />}
                    </svg>
                    <span className={asset.batteryLevel <= 20 ? 'text-rose-400 font-bold' : 'text-slate-300'}>{asset.batteryLevel}%</span>
                  </div>
                  
                  {asset.status === 'Deployed' && (
                    <div className="text-indigo-400 font-semibold">
                      @ {asset.currentLocation}
                    </div>
                  )}
                </div>

                {asset.status === 'Deployed' && (
                  <button 
                    onClick={() => handleReturn(asset.id)}
                    className="w-full mt-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs py-2 rounded-lg transition-colors border border-slate-700 hover:border-slate-600"
                  >
                    Mark Returned & Cleaned
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}
