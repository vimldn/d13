// Domain types
export interface DroppingDomain {
  roid: string;
  domain: string;
  dropTime: Date;
  extension: string;
  status: 'pending' | 'queued' | 'catching' | 'caught' | 'failed';
}

export interface Backorder {
  id: string;
  domain: string;
  roid: string;
  dropTime: Date;
  createdAt: Date;
  status: 'pending' | 'catching' | 'caught' | 'failed' | 'cancelled';
  catchAttempts: number;
  lastAttemptAt?: Date;
  registeredAt?: Date;
  error?: string;
  priority: number;
}

export interface CatchAttempt {
  id: string;
  backorderId: string;
  domain: string;
  attemptedAt: Date;
  responseCode: string;
  responseMessage: string;
  latencyMs: number;
  success: boolean;
}

export interface DomainMetrics {
  domain: string;
  majesticTF?: number;
  majesticCF?: number;
  backlinks?: number;
  referringDomains?: number;
  waybackSnapshots?: number;
  firstSeen?: Date;
  lastSeen?: Date;
}

// EPP types
export interface EPPConfig {
  host: string;
  port: number;
  tag: string;
  password: string;
  testbed: boolean;
}

export interface EPPResponse {
  code: string;
  message: string;
  transactionId?: string;
  data?: Record<string, unknown>;
  raw?: string;
}

export interface EPPSession {
  connected: boolean;
  loggedIn: boolean;
  lastActivity: Date;
}

// Dashboard types
export interface DashboardStats {
  totalBackorders: number;
  pendingCatches: number;
  successfulCatches: number;
  failedCatches: number;
  todayDrops: number;
  catchRate: number;
}

export interface DropListEntry {
  roid: string;
  domain: string;
  drop_time: string;
}

// API Response types
export interface APIResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: string;
}

// Config types
export interface AppConfig {
  epp: EPPConfig;
  catchSettings: {
    maxConcurrentSockets: number;
    preConnectSeconds: number;
    catchWindowMs: number;
    retryAttempts: number;
  };
  dropList: {
    url: string;
    refreshIntervalHours: number;
  };
}

// Schedule types  
export interface ScheduledCatch {
  domain: string;
  roid: string;
  dropTime: Date;
  backorderId: string;
  scheduledAt: Date;
}

export type CatchStatus = 'scheduled' | 'connecting' | 'waiting' | 'catching' | 'success' | 'failed';

export interface CatchProgress {
  domain: string;
  status: CatchStatus;
  progress: number;
  message: string;
  attempts: number;
}
