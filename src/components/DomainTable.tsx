'use client';

import { useState } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import { Plus, Clock, AlertCircle, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import type { DroppingDomain, Backorder } from '@/types';

interface DomainTableProps {
  domains: DroppingDomain[];
  showBackorderButton?: boolean;
  onBackorder?: (domain: DroppingDomain) => Promise<void>;
  loading?: boolean;
}

export default function DomainTable({ domains, showBackorderButton = true, onBackorder, loading = false }: DomainTableProps) {
  const [backorderingDomain, setBackorderingDomain] = useState<string | null>(null);

  const handleBackorder = async (domain: DroppingDomain) => {
    if (!onBackorder) return;
    setBackorderingDomain(domain.domain);
    try {
      await onBackorder(domain);
    } finally {
      setBackorderingDomain(null);
    }
  };

  const getDropTimeDisplay = (dropTime: Date) => {
    const now = new Date();
    const diff = dropTime.getTime() - now.getTime();
    
    if (diff < 0) {
      return { text: 'Dropped', color: 'text-dark-500' };
    }
    
    if (diff < 60 * 60 * 1000) { // Less than 1 hour
      return { 
        text: formatDistanceToNow(dropTime, { addSuffix: true }), 
        color: 'text-red-400 font-medium' 
      };
    }
    
    if (diff < 24 * 60 * 60 * 1000) { // Less than 24 hours
      return { 
        text: formatDistanceToNow(dropTime, { addSuffix: true }), 
        color: 'text-amber-400' 
      };
    }
    
    return { 
      text: format(dropTime, 'MMM d, HH:mm'), 
      color: 'text-dark-300' 
    };
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 text-primary-500 animate-spin" />
      </div>
    );
  }

  if (domains.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-dark-400">
        <AlertCircle className="w-12 h-12 mb-4 text-dark-600" />
        <p className="text-lg font-medium">No domains found</p>
        <p className="text-sm">Try adjusting your search or filters</p>
      </div>
    );
  }

  return (
    <div className="table-container">
      <table className="data-table">
        <thead>
          <tr>
            <th>Domain</th>
            <th>Extension</th>
            <th>Drop Time</th>
            <th>Status</th>
            {showBackorderButton && <th className="text-right">Action</th>}
          </tr>
        </thead>
        <tbody>
          {domains.map((domain) => {
            const dropTimeDisplay = getDropTimeDisplay(domain.dropTime);
            const isBackordering = backorderingDomain === domain.domain;
            
            return (
              <tr key={domain.roid || domain.domain}>
                <td>
                  <span className="domain-name">{domain.domain.split('.')[0]}</span>
                  <span className="domain-extension">.{domain.domain.split('.').slice(1).join('.')}</span>
                </td>
                <td>
                  <span className="px-2 py-1 rounded-md bg-dark-800 text-dark-300 text-xs font-medium">
                    {domain.extension}
                  </span>
                </td>
                <td>
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-dark-500" />
                    <span className={`countdown ${dropTimeDisplay.color}`}>
                      {dropTimeDisplay.text}
                    </span>
                  </div>
                  <span className="text-xs text-dark-500 ml-6">
                    {format(domain.dropTime, 'yyyy-MM-dd HH:mm:ss')} UTC
                  </span>
                </td>
                <td>
                  <StatusBadge status={domain.status} />
                </td>
                {showBackorderButton && (
                  <td className="text-right">
                    <button
                      onClick={() => handleBackorder(domain)}
                      disabled={isBackordering || domain.status !== 'pending'}
                      className="btn-primary inline-flex items-center gap-2 text-sm py-2"
                    >
                      {isBackordering ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Plus className="w-4 h-4" />
                      )}
                      Backorder
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const configs: Record<string, { icon: typeof CheckCircle2; className: string }> = {
    pending: { icon: Clock, className: 'status-pending' },
    catching: { icon: Loader2, className: 'status-catching' },
    caught: { icon: CheckCircle2, className: 'status-caught' },
    failed: { icon: XCircle, className: 'status-failed' },
    cancelled: { icon: XCircle, className: 'status-cancelled' },
  };

  const config = configs[status] || configs.pending;
  const Icon = config.icon;

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${config.className}`}>
      <Icon className={`w-3.5 h-3.5 ${status === 'catching' ? 'animate-spin' : ''}`} />
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}
