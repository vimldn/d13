/**
 * Catch Daemon
 * The core service that schedules and executes domain catches at precise times
 */

import * as schedule from 'node-schedule';
import NominetEPPClient, { EPP_CODES } from './epp-client';
import { getDatabase } from './database';
import type { Backorder, EPPConfig, ScheduledCatch } from '@/types';

interface CatchJob {
  job: schedule.Job;
  backorder: Backorder;
  scheduledTime: Date;
}

export class CatchDaemon {
  private eppConfig: EPPConfig;
  private eppClients: NominetEPPClient[] = [];
  private maxClients: number;
  private scheduledCatches: Map<string, CatchJob> = new Map();
  private registrantId: string;
  private preConnectSeconds: number;
  private catchWindowMs: number;
  private retryAttempts: number;
  private isRunning: boolean = false;

  constructor(config: {
    eppConfig: EPPConfig;
    maxClients?: number;
    registrantId: string;
    preConnectSeconds?: number;
    catchWindowMs?: number;
    retryAttempts?: number;
  }) {
    this.eppConfig = config.eppConfig;
    this.maxClients = config.maxClients || 6;
    this.registrantId = config.registrantId;
    this.preConnectSeconds = config.preConnectSeconds || 30;
    this.catchWindowMs = config.catchWindowMs || 5000;
    this.retryAttempts = config.retryAttempts || 10;
  }

  /**
   * Start the catch daemon
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      console.log('[CatchDaemon] Already running');
      return;
    }

    console.log('[CatchDaemon] Starting catch daemon...');
    this.isRunning = true;

    // Schedule pending backorders
    await this.loadAndScheduleBackorders();

    // Check for new backorders every minute
    schedule.scheduleJob('* * * * *', async () => {
      await this.loadAndScheduleBackorders();
    });

    console.log('[CatchDaemon] Daemon started successfully');
  }

  /**
   * Stop the catch daemon
   */
  async stop(): Promise<void> {
    console.log('[CatchDaemon] Stopping catch daemon...');
    
    // Cancel all scheduled jobs
    for (const [id, catchJob] of this.scheduledCatches) {
      catchJob.job.cancel();
    }
    this.scheduledCatches.clear();

    // Disconnect all EPP clients
    for (const client of this.eppClients) {
      await client.disconnect();
    }
    this.eppClients = [];

    this.isRunning = false;
    console.log('[CatchDaemon] Daemon stopped');
  }

  /**
   * Load pending backorders and schedule them
   */
  private async loadAndScheduleBackorders(): Promise<void> {
    const db = getDatabase();
    
    // Get backorders dropping in the next 2 hours
    const upcomingBackorders = await db.getUpcomingBackorders(2);

    for (const backorder of upcomingBackorders) {
      // Skip if already scheduled
      if (this.scheduledCatches.has(backorder.id)) {
        continue;
      }

      // Skip if drop time has passed
      if (backorder.dropTime.getTime() < Date.now()) {
        await db.updateBackorderStatus(backorder.id, 'failed', 'Drop time passed');
        continue;
      }

      await this.scheduleBackorder(backorder);
    }
  }

  /**
   * Schedule a single backorder
   */
  private async scheduleBackorder(backorder: Backorder): Promise<void> {
    const db = getDatabase();

    // Calculate when to start the catch process (preConnect seconds before drop)
    const preConnectTime = new Date(
      backorder.dropTime.getTime() - this.preConnectSeconds * 1000
    );

    // If pre-connect time has passed, start immediately
    const scheduleTime = preConnectTime.getTime() < Date.now() 
      ? new Date(Date.now() + 1000) 
      : preConnectTime;

    console.log(`[CatchDaemon] Scheduling ${backorder.domain} for ${scheduleTime.toISOString()}`);

    const job = schedule.scheduleJob(scheduleTime, async () => {
      await this.executeCatch(backorder);
    });

    this.scheduledCatches.set(backorder.id, {
      job,
      backorder,
      scheduledTime: scheduleTime,
    });

    await db.updateBackorderStatus(backorder.id, 'catching');
  }

  /**
   * Execute the catch process for a domain
   */
  private async executeCatch(backorder: Backorder): Promise<void> {
    const db = getDatabase();
    
    console.log(`[CatchDaemon] Starting catch for ${backorder.domain}`);
    console.log(`[CatchDaemon] Drop time: ${backorder.dropTime.toISOString()}`);

    // Create EPP client and connect
    const client = new NominetEPPClient(this.eppConfig);
    
    try {
      // Connect to EPP server
      console.log(`[CatchDaemon] Connecting to EPP server...`);
      await client.connect();
      await client.login();

      if (!client.isReady()) {
        throw new Error('Failed to establish EPP session');
      }

      console.log(`[CatchDaemon] EPP session ready`);

      // Wait until drop time
      const now = Date.now();
      const dropTime = backorder.dropTime.getTime();
      const waitTime = dropTime - now;

      if (waitTime > 0) {
        console.log(`[CatchDaemon] Waiting ${waitTime}ms until drop time...`);
        await this.sleep(waitTime);
      }

      // Start catch attempts
      let success = false;
      let lastError = '';

      for (let attempt = 1; attempt <= this.retryAttempts; attempt++) {
        const startTime = Date.now();
        
        console.log(`[CatchDaemon] Attempt ${attempt}/${this.retryAttempts} for ${backorder.domain}`);
        
        try {
          const response = await client.fastCreate(backorder.domain, this.registrantId);
          const latencyMs = Date.now() - startTime;

          // Log the attempt
          await db.logCatchAttempt(
            backorder.id,
            backorder.domain,
            response.code,
            response.message,
            latencyMs,
            EPP_CODES.isSuccess(response.code)
          );
          await db.incrementCatchAttempts(backorder.id);

          if (EPP_CODES.isSuccess(response.code)) {
            console.log(`[CatchDaemon] ✓ CAUGHT: ${backorder.domain}`);
            success = true;
            await db.markAsCaught(backorder.id);
            break;
          }

          // Check if domain is already taken
          if (response.code === EPP_CODES.OBJECT_EXISTS) {
            console.log(`[CatchDaemon] ✗ Domain already registered: ${backorder.domain}`);
            lastError = 'Domain already registered by another party';
            break;
          }

          lastError = response.message;

        } catch (error) {
          lastError = error instanceof Error ? error.message : 'Unknown error';
          console.error(`[CatchDaemon] Attempt ${attempt} error:`, lastError);
        }

        // Small delay between attempts (but not too long)
        if (attempt < this.retryAttempts) {
          await this.sleep(100);
        }

        // Stop if we've exceeded the catch window
        if (Date.now() - dropTime > this.catchWindowMs) {
          console.log(`[CatchDaemon] Catch window exceeded`);
          break;
        }
      }

      if (!success) {
        await db.updateBackorderStatus(backorder.id, 'failed', lastError);
        console.log(`[CatchDaemon] ✗ FAILED: ${backorder.domain} - ${lastError}`);
      }

    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      await db.updateBackorderStatus(backorder.id, 'failed', errorMsg);
      console.error(`[CatchDaemon] Critical error for ${backorder.domain}:`, errorMsg);
    } finally {
      // Cleanup
      await client.disconnect();
      this.scheduledCatches.delete(backorder.id);
    }
  }

  /**
   * Add a manual backorder and schedule it if within window
   */
  async addBackorder(domain: string, dropTime: Date, roid?: string, priority: number = 0): Promise<Backorder> {
    const db = getDatabase();
    const backorder = await db.createBackorder(domain, dropTime, roid, priority, this.registrantId);

    // If dropping within 2 hours, schedule immediately
    const hoursUntilDrop = (dropTime.getTime() - Date.now()) / (1000 * 60 * 60);
    if (hoursUntilDrop <= 2 && hoursUntilDrop > 0 && this.isRunning) {
      await this.scheduleBackorder(backorder);
    }

    return backorder;
  }

  /**
   * Cancel a scheduled backorder
   */
  async cancelBackorder(id: string): Promise<boolean> {
    const catchJob = this.scheduledCatches.get(id);
    if (catchJob) {
      catchJob.job.cancel();
      this.scheduledCatches.delete(id);
      
      const db = getDatabase();
      await db.updateBackorderStatus(id, 'cancelled');
      
      return true;
    }
    return false;
  }

  /**
   * Get scheduled catches
   */
  getScheduledCatches(): ScheduledCatch[] {
    const catches: ScheduledCatch[] = [];
    
    for (const [id, catchJob] of this.scheduledCatches) {
      catches.push({
        domain: catchJob.backorder.domain,
        roid: catchJob.backorder.roid || '',
        dropTime: catchJob.backorder.dropTime,
        backorderId: id,
        scheduledAt: catchJob.scheduledTime,
      });
    }

    return catches.sort((a, b) => a.dropTime.getTime() - b.dropTime.getTime());
  }

  /**
   * Get daemon status
   */
  getStatus(): { running: boolean; scheduledCount: number; activeClients: number } {
    return {
      running: this.isRunning,
      scheduledCount: this.scheduledCatches.size,
      activeClients: this.eppClients.length,
    };
  }

  /**
   * Helper sleep function
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Factory function for creating daemon with config
export function createCatchDaemon(config: {
  tag: string;
  password: string;
  registrantId: string;
  testbed?: boolean;
}): CatchDaemon {
  return new CatchDaemon({
    eppConfig: {
      host: config.testbed ? 'testbed-epp.nominet.org.uk' : 'epp.nominet.org.uk',
      port: 700,
      tag: config.tag,
      password: config.password,
      testbed: config.testbed || false,
    },
    registrantId: config.registrantId,
    maxClients: 6,
    preConnectSeconds: 30,
    catchWindowMs: 5000,
    retryAttempts: 10,
  });
}

export default CatchDaemon;
