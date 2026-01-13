'use client';

import { useState, useEffect, useCallback } from 'react';
import { 
  Search, 
  RefreshCw, 
  Filter, 
  Download,
  Clock,
  Calendar,
  ChevronDown
} from 'lucide-react';
import Sidebar from '@/components/Sidebar';
import DomainTable from '@/components/DomainTable';
import type { DroppingDomain, DropListStats } from '@/types';
import { format } from 'date-fns';

const TIME_FILTERS = [
  { label: 'All', value: '' },
  { label: 'Next Hour', value: '1' },
  { label: 'Next 6 Hours', value: '6' },
  { label: 'Next 24 Hours', value: '24' },
  { label: 'Today', value: 'today' },
  { label: 'Next 7 Days', value: '168' },
];

const EXTENSION_FILTERS = [
  { label: 'All Extensions', value: '' },
  { label: '.co.uk', value: '.co.uk' },
  { label: '.uk', value: '.uk' },
  { label: '.org.uk', value: '.org.uk' },
  { label: '.me.uk', value: '.me.uk' },
];

export default function DropListPage() {
  const [domains, setDomains] = useState<DroppingDomain[]>([]);
  const [stats, setStats] = useState<DropListStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  
  // Filters
  const [search, setSearch] = useState('');
  const [timeFilter, setTimeFilter] = useState('24');
  const [extensionFilter, setExtensionFilter] = useState('');
  const [limit, setLimit] = useState(100);

  const fetchDropList = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    setLoading(true);
    
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (timeFilter && timeFilter !== 'today') params.set('hours', timeFilter);
      if (timeFilter === 'today') params.set('today', 'true');
      if (extensionFilter) params.set('extension', extensionFilter);
      if (refresh) params.set('refresh', 'true');
      params.set('limit', limit.toString());

      const res = await fetch(`/api/droplist?${params}`);
      const data = await res.json();

      if (data.success) {
        setDomains(data.data.domains.map((d: any) => ({
          ...d,
          dropTime: new Date(d.dropTime),
        })));
        setStats(data.data.stats);
      }
    } catch (error) {
      console.error('Failed to fetch drop list:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search, timeFilter, extensionFilter, limit]);

  useEffect(() => {
    const debounceTimer = setTimeout(() => {
      fetchDropList();
    }, 300);

    return () => clearTimeout(debounceTimer);
  }, [fetchDropList]);

  const handleBackorder = async (domain: DroppingDomain) => {
    try {
      const res = await fetch('/api/backorders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: domain.domain }),
      });
      const data = await res.json();
      
      if (data.success) {
        alert(`Backorder created for ${domain.domain}`);
      } else {
        alert(data.error || 'Failed to create backorder');
      }
    } catch (error) {
      console.error('Failed to create backorder:', error);
      alert('Failed to create backorder');
    }
  };

  const handleExport = () => {
    const csv = domains.map(d => 
      `${d.domain},${d.extension},${d.dropTime.toISOString()},${d.roid}`
    ).join('\n');
    
    const header = 'domain,extension,drop_time,roid\n';
    const blob = new Blob([header + csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `droplist-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen">
      <Sidebar />
      
      <main className="ml-64 p-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-2">Drop List</h1>
            <p className="text-dark-400">
              Browse and backorder expiring .UK domains
            </p>
          </div>
          
          <div className="flex items-center gap-3">
            <button
              onClick={handleExport}
              className="btn-secondary inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button
              onClick={() => fetchDropList(true)}
              disabled={refreshing}
              className="btn-primary inline-flex items-center gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Stats Banner */}
        {stats && (
          <div className="grid grid-cols-4 gap-4 mb-6">
            <div className="p-4 rounded-lg bg-dark-800/50 border border-dark-700">
              <p className="text-xs text-dark-400 mb-1">Total in List</p>
              <p className="text-xl font-display font-bold text-white">
                {stats.totalDomains.toLocaleString()}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-dark-800/50 border border-dark-700">
              <p className="text-xs text-dark-400 mb-1">Dropping Today</p>
              <p className="text-xl font-display font-bold text-amber-400">
                {stats.todayDrops.toLocaleString()}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-dark-800/50 border border-dark-700">
              <p className="text-xs text-dark-400 mb-1">Tomorrow</p>
              <p className="text-xl font-display font-bold text-white">
                {stats.tomorrowDrops.toLocaleString()}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-dark-800/50 border border-dark-700">
              <p className="text-xs text-dark-400 mb-1">This Week</p>
              <p className="text-xl font-display font-bold text-white">
                {stats.thisWeekDrops.toLocaleString()}
              </p>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="bg-dark-900/50 border border-dark-800 rounded-xl p-4 mb-6">
          <div className="flex flex-wrap items-center gap-4">
            {/* Search */}
            <div className="flex-1 min-w-[300px]">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-dark-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search domains..."
                  className="input-primary pl-10"
                />
              </div>
            </div>

            {/* Time Filter */}
            <div className="relative">
              <select
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value)}
                className="input-primary pr-10 appearance-none cursor-pointer min-w-[160px]"
              >
                {TIME_FILTERS.map((filter) => (
                  <option key={filter.value} value={filter.value}>
                    {filter.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400 pointer-events-none" />
            </div>

            {/* Extension Filter */}
            <div className="relative">
              <select
                value={extensionFilter}
                onChange={(e) => setExtensionFilter(e.target.value)}
                className="input-primary pr-10 appearance-none cursor-pointer min-w-[140px]"
              >
                {EXTENSION_FILTERS.map((filter) => (
                  <option key={filter.value} value={filter.value}>
                    {filter.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400 pointer-events-none" />
            </div>

            {/* Limit */}
            <div className="relative">
              <select
                value={limit}
                onChange={(e) => setLimit(parseInt(e.target.value))}
                className="input-primary pr-10 appearance-none cursor-pointer min-w-[100px]"
              >
                <option value="50">50</option>
                <option value="100">100</option>
                <option value="250">250</option>
                <option value="500">500</option>
              </select>
              <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-dark-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Results info */}
        <div className="flex items-center justify-between mb-4">
          <p className="text-sm text-dark-400">
            Showing {domains.length} domains
            {stats && ` of ${stats.totalDomains.toLocaleString()} total`}
          </p>
          {stats?.fetchedAt && (
            <p className="text-xs text-dark-500">
              Last updated: {format(new Date(stats.fetchedAt), 'MMM d, HH:mm')}
            </p>
          )}
        </div>

        {/* Domain Table */}
        <DomainTable
          domains={domains}
          showBackorderButton={true}
          onBackorder={handleBackorder}
          loading={loading}
        />
      </main>
    </div>
  );
}
