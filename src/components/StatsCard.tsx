'use client';

import { ArrowUp, ArrowDown, Minus, LucideIcon } from 'lucide-react';

interface StatsCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  trend?: {
    value: number;
    direction: 'up' | 'down' | 'neutral';
  };
  color?: 'primary' | 'success' | 'warning' | 'danger' | 'info';
}

const colorClasses = {
  primary: 'from-primary-500/20 to-primary-500/5 border-primary-500/30',
  success: 'from-emerald-500/20 to-emerald-500/5 border-emerald-500/30',
  warning: 'from-amber-500/20 to-amber-500/5 border-amber-500/30',
  danger: 'from-red-500/20 to-red-500/5 border-red-500/30',
  info: 'from-blue-500/20 to-blue-500/5 border-blue-500/30',
};

const iconColorClasses = {
  primary: 'bg-primary-500/20 text-primary-400',
  success: 'bg-emerald-500/20 text-emerald-400',
  warning: 'bg-amber-500/20 text-amber-400',
  danger: 'bg-red-500/20 text-red-400',
  info: 'bg-blue-500/20 text-blue-400',
};

export default function StatsCard({ title, value, icon: Icon, trend, color = 'primary' }: StatsCardProps) {
  const TrendIcon = trend?.direction === 'up' ? ArrowUp : trend?.direction === 'down' ? ArrowDown : Minus;
  
  return (
    <div className={`relative overflow-hidden rounded-xl border bg-gradient-to-br ${colorClasses[color]} p-6 card-hover`}>
      {/* Decorative elements */}
      <div className="absolute -right-4 -top-4 w-24 h-24 rounded-full bg-white/5 blur-2xl" />
      
      <div className="relative">
        <div className="flex items-start justify-between mb-4">
          <div className={`p-3 rounded-lg ${iconColorClasses[color]}`}>
            <Icon className="w-5 h-5" />
          </div>
          
          {trend && (
            <div className={`flex items-center gap-1 text-sm ${
              trend.direction === 'up' ? 'text-emerald-400' : 
              trend.direction === 'down' ? 'text-red-400' : 
              'text-dark-400'
            }`}>
              <TrendIcon className="w-4 h-4" />
              <span>{trend.value}%</span>
            </div>
          )}
        </div>

        <div>
          <p className="text-sm text-dark-400 mb-1">{title}</p>
          <p className="text-3xl font-display font-bold text-white">{value}</p>
        </div>
      </div>
    </div>
  );
}

interface StatsGridProps {
  stats: StatsCardProps[];
}

export function StatsGrid({ stats }: StatsGridProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      {stats.map((stat, index) => (
        <StatsCard key={index} {...stat} />
      ))}
    </div>
  );
}
