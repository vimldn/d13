'use client';

import { useState, useEffect } from 'react';
import { 
  Trash2, 
  RefreshCw, 
  Clock, 
  CheckCircle2, 
  XCircle,
  ChevronDown,
  AlertCircle,
  Target
} from 'lucide-react';
import Sidebar from '@/components/Sidebar';
import { StatusBadge } from '@/components/DomainTable';
import type { Backorder, CatchAttempt } from '@/types';
import { format, formatDistanceToNow } from 'date-fns';

const STATUS_FILTERS = [
  { label: 'All', value: '' },
  { label: 'Pending', value: 'pending' },
  { label: 'Catching', value: 'catching' },
  { label: 'Caught', value: 'caught' },
  { label: 'Failed', value: 'failed' },
  { label: 'Cancelled', value: 'cancelled' },
];

export default function BackordersPage() {
  const [backorders, setBackorders] = useState<Backorder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedBackorder, setSelectedBackorder] = useState<Backorder | null>(null);
  const [attempts, setAttempts] = useState<CatchAttempt[]>([]);

  const fetchBackorders = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      
      const res = await fetch(`/api/backorders?${params}`);
      const data = await res.json();
      
      if (data.success) {
        setBackorders(data.data.backorders.map((b: any) => ({
          ...b,
          dropTime: new Date(b.dropTime),
          createdAt: new Date(b.createdAt),
          lastAttemptAt: b.lastAttemptAt ? new Date(b.lastAttemptAt) : undefined,
          registeredAt: b.registeredAt ? new Date(b.registeredAt) : undefined,
        })));
      }
    } catch (error) {
      console.error('Failed to fetch backorders:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchAttempts = async (backorderId: string) => {
    try {
      const res = await fetch(`/api/catch?backorderId=${backorderId}`);
      const data = await res.json();
      
      if (data.success) {
        setAttempts(data.data.attempts.map((a: any) => ({
          ...a,
          attemptedAt: new Date(a.attemptedAt),
        })));
      }
    } catch (error) {
      console.error('Failed to fetch attempts:', error);
    }
  };

  useEffect(() => {
    fetchBackorders();
  }, [statusFilter]);

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this backorder?')) return;
    
    try {
      const res = await fetch(`/api/backorders?id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      
      if (data.success) {
        fetchBackorders();
        if (selectedBackorder?.id === id) {
          setSelectedBackorder(null);
        }
      } else {
        alert(data.error || 'Failed to delete backorder');
      }
    } catch (error) {
      console.error('Failed to delete backorder:', error);
      alert('Failed to delete backorder');
    }
  };

  const handleSelectBackorder = async (backorder: Backorder) => {
    setSelectedBackorder(backorder);
    await fetchAttempts(backorder.id);
  };

  const statusCounts = backorders.reduce((acc, b) => {
    acc[b.status] = (acc[b.status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div className="min-h-screen">
      <Sidebar />
      
      <main className="ml-64 p-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-2">Backorders</h1>
            <p className="text-dark-400">Manage your domain backorder queue</p>
          </div>
          
          <button
            onClick={() => { setRefreshing(true); fetchBackorders().then(() => setRefreshing(false)); }}
            disabled={refreshing}
            className="btn-primary inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Status Summary */}
        <div className="grid grid-cols-5 gap-4 mb-6">
          <div className="p-4 rounded-lg bg-dark-800/50 border border-dark-700">
            <p className="text-xs text-dark-400 mb-1">Total</p>
            <p className="text-xl font-display font-bold text-white">{backorders.length}</p>
          </div>
          <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30">
            <p className="text-xs text-amber-400/70 mb-1">Pending</p>
            <p className="text-xl font-display font-bold text-amber-400">
              {statusCounts['pending'] || 0}
            </p>
          </div>
          <div className="p-4 rounded-lg bg-blue-500/10 border border-blue-500/30">
            <p className="text-xs text-blue-400/70 mb-1">Catching</p>
            <p className="text-xl font-display font-bold text-blue-400">
              {statusCounts['catching'] || 0}
            </p>
          </div>
          <div className="p-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
            <p className="text-xs text-emerald-400/70 mb-1">Caught</p>
            <p className="text-xl font-display font-bold text-emerald-400">
              {statusCounts['caught'] || 0}
            </p>
          </div>
          <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/30">
            <p className="text-xs text-red-400/70 mb-1">Failed</p>
            <p className="text-xl font-display font-bold text-red-400">
              {statusCounts['failed'] || 0}
            </p>
          </div>
        </div>

        {/* Filter */}
        <div className="flex items-center gap-4 mb-6">
          <div className="relative">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-primary pr-10 appearance-none cursor-pointer min-w-[150px]"
            >
              {STATUS_FILTERS.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400 pointer-events-none" />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Backorders List */}
          <div className="lg:col-span-2">
            <div className="rounded-xl border border-dark-800 bg-dark-900/50 overflow-hidden">
              {loading ? (
                <div className="p-8 text-center">
                  <RefreshCw className="w-8 h-8 text-primary-500 animate-spin mx-auto" />
                </div>
              ) : backorders.length === 0 ? (
                <div className="p-8 text-center text-dark-400">
                  <Target className="w-12 h-12 mx-auto mb-4 text-dark-600" />
                  <p className="text-lg font-medium">No backorders found</p>
                  <p className="text-sm">Go to the Drop List to add backorders</p>
                </div>
              ) : (
                <div className="divide-y divide-dark-800">
                  {backorders.map((backorder) => (
                    <div
                      key={backorder.id}
                      onClick={() => handleSelectBackorder(backorder)}
                      className={`p-4 cursor-pointer transition-colors ${
                        selectedBackorder?.id === backorder.id 
                          ? 'bg-primary-500/10' 
                          : 'hover:bg-dark-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            <span className="domain-name font-mono text-lg">{backorder.domain}</span>
                            <StatusBadge status={backorder.status} />
                          </div>
                          <div className="flex items-center gap-4 text-sm text-dark-400">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {format(backorder.dropTime, 'MMM d, HH:mm')} UTC
                            </span>
                            <span>•</span>
                            <span>{backorder.catchAttempts} attempts</span>
                          </div>
                        </div>
                        
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDelete(backorder.id); }}
                          className="p-2 rounded-lg text-dark-400 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {backorder.error && (
                        <div className="mt-2 p-2 rounded-lg bg-red-500/10 border border-red-500/20">
                          <p className="text-xs text-red-400">{backorder.error}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Details Panel */}
          <div className="lg:col-span-1">
            <div className="rounded-xl border border-dark-800 bg-dark-900/50 overflow-hidden sticky top-8">
              <div className="px-4 py-3 border-b border-dark-800">
                <h3 className="font-semibold text-white">Details</h3>
              </div>
              
              {selectedBackorder ? (
                <div className="p-4 space-y-4">
                  <div>
                    <p className="text-xs text-dark-400 mb-1">Domain</p>
                    <p className="font-mono font-medium text-white">{selectedBackorder.domain}</p>
                  </div>
                  
                  <div>
                    <p className="text-xs text-dark-400 mb-1">Status</p>
                    <StatusBadge status={selectedBackorder.status} />
                  </div>
                  
                  <div>
                    <p className="text-xs text-dark-400 mb-1">Drop Time</p>
                    <p className="text-sm text-white">
                      {format(selectedBackorder.dropTime, 'PPpp')} UTC
                    </p>
                    <p className="text-xs text-dark-500">
                      {formatDistanceToNow(selectedBackorder.dropTime, { addSuffix: true })}
                    </p>
                  </div>
                  
                  <div>
                    <p className="text-xs text-dark-400 mb-1">Created</p>
                    <p className="text-sm text-white">
                      {format(selectedBackorder.createdAt, 'PPpp')}
                    </p>
                  </div>
                  
                  <div>
                    <p className="text-xs text-dark-400 mb-1">Catch Attempts</p>
                    <p className="text-lg font-display font-bold text-white">
                      {selectedBackorder.catchAttempts}
                    </p>
                  </div>

                  {/* Attempt Log */}
                  {attempts.length > 0 && (
                    <div>
                      <p className="text-xs text-dark-400 mb-2">Recent Attempts</p>
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {attempts.map((attempt) => (
                          <div
                            key={attempt.id}
                            className="p-2 rounded-lg bg-dark-800/50 text-xs"
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className={attempt.success ? 'text-emerald-400' : 'text-dark-300'}>
                                {attempt.responseCode}
                              </span>
                              <span className="text-dark-500">{attempt.latencyMs}ms</span>
                            </div>
                            <p className="text-dark-400 truncate">{attempt.responseMessage}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-8 text-center text-dark-400">
                  <AlertCircle className="w-8 h-8 mx-auto mb-2 text-dark-600" />
                  <p className="text-sm">Select a backorder to view details</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
