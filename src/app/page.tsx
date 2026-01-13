'use client';

import { useState, useEffect } from 'react';
import { 
  Clock, 
  Target, 
  CheckCircle2, 
  XCircle, 
  Calendar,
  TrendingUp,
  Search,
  RefreshCw,
  Zap
} from 'lucide-react';
import Sidebar from '@/components/Sidebar';
import StatsCard, { StatsGrid } from '@/components/StatsCard';
import DomainTable, { StatusBadge } from '@/components/DomainTable';
import type { DashboardStats, DroppingDomain, Backorder } from '@/types';
import { format, formatDistanceToNow } from 'date-fns';

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [upcomingDrops, setUpcomingDrops] = useState<DroppingDomain[]>([]);
  const [recentBackorders, setRecentBackorders] = useState<Backorder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async (refresh = false) => {
    if (refresh) setRefreshing(true);
    
    try {
      // Fetch stats
      const statsRes = await fetch('/api/stats?history=true');
      const statsData = await statsRes.json();
      if (statsData.success) {
        setStats(statsData.data.backorders);
      }

      // Fetch upcoming drops
      const dropsRes = await fetch('/api/droplist?hours=24&limit=10');
      const dropsData = await dropsRes.json();
      if (dropsData.success) {
        setUpcomingDrops(dropsData.data.domains.map((d: any) => ({
          ...d,
          dropTime: new Date(d.dropTime),
        })));
      }

      // Fetch recent backorders
      const backordersRes = await fetch('/api/backorders?limit=5');
      const backordersData = await backordersRes.json();
      if (backordersData.success) {
        setRecentBackorders(backordersData.data.backorders.map((b: any) => ({
          ...b,
          dropTime: new Date(b.dropTime),
          createdAt: new Date(b.createdAt),
        })));
      }
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
    
    // Refresh every 30 seconds
    const interval = setInterval(() => fetchData(), 30000);
    return () => clearInterval(interval);
  }, []);

  const handleBackorder = async (domain: DroppingDomain) => {
    try {
      const res = await fetch('/api/backorders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: domain.domain }),
      });
      const data = await res.json();
      
      if (data.success) {
        // Refresh data
        fetchData();
      } else {
        alert(data.error || 'Failed to create backorder');
      }
    } catch (error) {
      console.error('Failed to create backorder:', error);
      alert('Failed to create backorder');
    }
  };

  const statsCards = stats ? [
    {
      title: 'Total Backorders',
      value: stats.totalBackorders,
      icon: Target,
      color: 'primary' as const,
    },
    {
      title: 'Pending Catches',
      value: stats.pendingCatches,
      icon: Clock,
      color: 'warning' as const,
    },
    {
      title: 'Successful Catches',
      value: stats.successfulCatches,
      icon: CheckCircle2,
      color: 'success' as const,
      trend: stats.catchRate > 0 ? { value: stats.catchRate, direction: 'up' as const } : undefined,
    },
    {
      title: 'Failed Catches',
      value: stats.failedCatches,
      icon: XCircle,
      color: 'danger' as const,
    },
  ] : [];

  return (
    <div className="min-h-screen">
      <Sidebar />
      
      <main className="ml-64 p-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-display font-bold text-white mb-2">Dashboard</h1>
            <p className="text-dark-400">Monitor your drop catching operations</p>
          </div>
          
          <button
            onClick={() => fetchData(true)}
            disabled={refreshing}
            className="btn-secondary inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Stats Grid */}
        {loading ? (
          <div className="grid grid-cols-4 gap-6 mb-8">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-36 rounded-xl bg-dark-800/50 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="mb-8">
            <StatsGrid stats={statsCards} />
          </div>
        )}

        {/* Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Upcoming Drops */}
          <div className="rounded-xl border border-dark-800 bg-dark-900/50 overflow-hidden">
            <div className="px-6 py-4 border-b border-dark-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-amber-500/20">
                  <Clock className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h2 className="font-semibold text-white">Upcoming Drops</h2>
                  <p className="text-xs text-dark-400">Next 24 hours</p>
                </div>
              </div>
              <a href="/droplist" className="text-sm text-primary-400 hover:text-primary-300">
                View all →
              </a>
            </div>
            
            <div className="p-4">
              {upcomingDrops.length === 0 ? (
                <div className="text-center py-8 text-dark-400">
                  <Calendar className="w-10 h-10 mx-auto mb-2 text-dark-600" />
                  <p>No drops in the next 24 hours</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {upcomingDrops.slice(0, 5).map((domain) => (
                    <div 
                      key={domain.roid || domain.domain}
                      className="flex items-center justify-between p-3 rounded-lg bg-dark-800/50 hover:bg-dark-800 transition-colors"
                    >
                      <div>
                        <span className="domain-name font-mono">{domain.domain}</span>
                        <p className="text-xs text-dark-400 mt-0.5">
                          {formatDistanceToNow(domain.dropTime, { addSuffix: true })}
                        </p>
                      </div>
                      <button
                        onClick={() => handleBackorder(domain)}
                        className="px-3 py-1.5 rounded-md bg-primary-500/20 text-primary-400 text-sm font-medium hover:bg-primary-500/30 transition-colors"
                      >
                        + Backorder
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Recent Backorders */}
          <div className="rounded-xl border border-dark-800 bg-dark-900/50 overflow-hidden">
            <div className="px-6 py-4 border-b border-dark-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary-500/20">
                  <Zap className="w-5 h-5 text-primary-400" />
                </div>
                <div>
                  <h2 className="font-semibold text-white">Recent Backorders</h2>
                  <p className="text-xs text-dark-400">Latest activity</p>
                </div>
              </div>
              <a href="/backorders" className="text-sm text-primary-400 hover:text-primary-300">
                View all →
              </a>
            </div>
            
            <div className="p-4">
              {recentBackorders.length === 0 ? (
                <div className="text-center py-8 text-dark-400">
                  <Target className="w-10 h-10 mx-auto mb-2 text-dark-600" />
                  <p>No backorders yet</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {recentBackorders.map((backorder) => (
                    <div 
                      key={backorder.id}
                      className="flex items-center justify-between p-3 rounded-lg bg-dark-800/50"
                    >
                      <div>
                        <span className="domain-name font-mono">{backorder.domain}</span>
                        <p className="text-xs text-dark-400 mt-0.5">
                          Drop: {format(backorder.dropTime, 'MMM d, HH:mm')} UTC
                        </p>
                      </div>
                      <StatusBadge status={backorder.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quick Stats Bar */}
        <div className="mt-8 p-6 rounded-xl border border-dark-800 bg-dark-900/50">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-6">
              <div>
                <p className="text-xs text-dark-400 uppercase tracking-wider">Catch Rate</p>
                <p className="text-2xl font-display font-bold text-primary-400">
                  {stats?.catchRate || 0}%
                </p>
              </div>
              <div className="w-px h-12 bg-dark-700" />
              <div>
                <p className="text-xs text-dark-400 uppercase tracking-wider">Today's Drops</p>
                <p className="text-2xl font-display font-bold text-white">
                  {stats?.todayDrops || 0}
                </p>
              </div>
              <div className="w-px h-12 bg-dark-700" />
              <div>
                <p className="text-xs text-dark-400 uppercase tracking-wider">Active Queue</p>
                <p className="text-2xl font-display font-bold text-amber-400">
                  {stats?.pendingCatches || 0}
                </p>
              </div>
            </div>
            
            <div className="flex items-center gap-2 text-sm">
              <div className="w-2 h-2 rounded-full bg-emerald-400 live-indicator" />
              <span className="text-dark-300">System Online</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
