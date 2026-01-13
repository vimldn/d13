/**
 * Database Layer
 * libSQL/Turso database for storing backorders, catch attempts, and metrics
 * Edge-compatible for Vercel deployment
 */

import { createClient, Client } from '@libsql/client';
import { randomUUID } from 'crypto';
import type { Backorder, CatchAttempt, DashboardStats } from '@/types';

// Use Turso URL or local file for development
const DB_URL = process.env.TURSO_DATABASE_URL || 'file:./data/dropcatcher.db';
const DB_AUTH_TOKEN = process.env.TURSO_AUTH_TOKEN || undefined;

class DatabaseManager {
  private client: Client;
  private initialized = false;

  constructor() {
    this.client = createClient({
      url: DB_URL,
      authToken: DB_AUTH_TOKEN,
    });
  }

  /**
   * Initialize database schema
   */
  async init(): Promise<void> {
    if (this.initialized) return;

    await this.client.executeMultiple(`
      -- Backorders table
      CREATE TABLE IF NOT EXISTS backorders (
        id TEXT PRIMARY KEY,
        domain TEXT NOT NULL,
        roid TEXT,
        drop_time DATETIME NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        status TEXT DEFAULT 'pending',
        catch_attempts INTEGER DEFAULT 0,
        last_attempt_at DATETIME,
        registered_at DATETIME,
        error TEXT,
        priority INTEGER DEFAULT 0,
        registrant_id TEXT,
        UNIQUE(domain, drop_time)
      );

      -- Catch attempts table
      CREATE TABLE IF NOT EXISTS catch_attempts (
        id TEXT PRIMARY KEY,
        backorder_id TEXT NOT NULL,
        domain TEXT NOT NULL,
        attempted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        response_code TEXT,
        response_message TEXT,
        latency_ms INTEGER,
        success INTEGER DEFAULT 0,
        FOREIGN KEY (backorder_id) REFERENCES backorders(id)
      );

      -- Caught domains table
      CREATE TABLE IF NOT EXISTS caught_domains (
        id TEXT PRIMARY KEY,
        domain TEXT NOT NULL UNIQUE,
        roid TEXT,
        caught_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        backorder_id TEXT,
        registration_cost REAL,
        expiry_date DATETIME,
        FOREIGN KEY (backorder_id) REFERENCES backorders(id)
      );

      -- Domain metrics table
      CREATE TABLE IF NOT EXISTS domain_metrics (
        domain TEXT PRIMARY KEY,
        majestic_tf INTEGER,
        majestic_cf INTEGER,
        backlinks INTEGER,
        referring_domains INTEGER,
        wayback_snapshots INTEGER,
        first_seen DATETIME,
        last_seen DATETIME,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Settings table
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      -- Indexes
      CREATE INDEX IF NOT EXISTS idx_backorders_status ON backorders(status);
      CREATE INDEX IF NOT EXISTS idx_backorders_drop_time ON backorders(drop_time);
      CREATE INDEX IF NOT EXISTS idx_backorders_domain ON backorders(domain);
      CREATE INDEX IF NOT EXISTS idx_catch_attempts_backorder ON catch_attempts(backorder_id);
      CREATE INDEX IF NOT EXISTS idx_catch_attempts_time ON catch_attempts(attempted_at);
    `);

    this.initialized = true;
  }

  // ==================== BACKORDERS ====================

  /**
   * Create a new backorder
   */
  async createBackorder(
    domain: string,
    dropTime: Date,
    roid?: string,
    priority: number = 0,
    registrantId?: string
  ): Promise<Backorder> {
    await this.init();
    const id = randomUUID();
    
    await this.client.execute({
      sql: `INSERT INTO backorders (id, domain, roid, drop_time, priority, registrant_id)
            VALUES (?, ?, ?, ?, ?, ?)`,
      args: [id, domain.toLowerCase(), roid || null, dropTime.toISOString(), priority, registrantId || null]
    });

    return (await this.getBackorder(id))!;
  }

  /**
   * Get backorder by ID
   */
  async getBackorder(id: string): Promise<Backorder | null> {
    await this.init();
    const result = await this.client.execute({
      sql: 'SELECT * FROM backorders WHERE id = ?',
      args: [id]
    });
    
    return result.rows.length > 0 ? this.mapBackorder(result.rows[0]) : null;
  }

  /**
   * Get backorder by domain
   */
  async getBackorderByDomain(domain: string): Promise<Backorder | null> {
    await this.init();
    const result = await this.client.execute({
      sql: 'SELECT * FROM backorders WHERE domain = ? ORDER BY created_at DESC LIMIT 1',
      args: [domain.toLowerCase()]
    });
    
    return result.rows.length > 0 ? this.mapBackorder(result.rows[0]) : null;
  }

  /**
   * Get all backorders
   */
  async getAllBackorders(
    status?: string,
    limit: number = 100,
    offset: number = 0
  ): Promise<Backorder[]> {
    await this.init();
    
    let sql = 'SELECT * FROM backorders';
    const args: any[] = [];

    if (status) {
      sql += ' WHERE status = ?';
      args.push(status);
    }

    sql += ' ORDER BY drop_time ASC LIMIT ? OFFSET ?';
    args.push(limit, offset);

    const result = await this.client.execute({ sql, args });
    return result.rows.map(row => this.mapBackorder(row));
  }

  /**
   * Get upcoming backorders (within next N hours)
   */
  async getUpcomingBackorders(hours: number): Promise<Backorder[]> {
    await this.init();
    const now = new Date();
    const end = new Date(now.getTime() + hours * 60 * 60 * 1000);

    const result = await this.client.execute({
      sql: `SELECT * FROM backorders 
            WHERE status = 'pending' 
              AND drop_time >= ? 
              AND drop_time <= ?
            ORDER BY drop_time ASC`,
      args: [now.toISOString(), end.toISOString()]
    });

    return result.rows.map(row => this.mapBackorder(row));
  }

  /**
   * Update backorder status
   */
  async updateBackorderStatus(
    id: string,
    status: string,
    error?: string
  ): Promise<void> {
    await this.init();
    await this.client.execute({
      sql: `UPDATE backorders 
            SET status = ?, error = ?, last_attempt_at = CURRENT_TIMESTAMP
            WHERE id = ?`,
      args: [status, error || null, id]
    });
  }

  /**
   * Increment catch attempts
   */
  async incrementCatchAttempts(id: string): Promise<void> {
    await this.init();
    await this.client.execute({
      sql: `UPDATE backorders 
            SET catch_attempts = catch_attempts + 1, last_attempt_at = CURRENT_TIMESTAMP
            WHERE id = ?`,
      args: [id]
    });
  }

  /**
   * Mark backorder as caught
   */
  async markAsCaught(id: string): Promise<void> {
    await this.init();
    await this.client.execute({
      sql: `UPDATE backorders 
            SET status = 'caught', registered_at = CURRENT_TIMESTAMP
            WHERE id = ?`,
      args: [id]
    });
  }

  /**
   * Delete backorder
   */
  async deleteBackorder(id: string): Promise<void> {
    await this.init();
    await this.client.execute({
      sql: 'DELETE FROM backorders WHERE id = ?',
      args: [id]
    });
  }

  // ==================== CATCH ATTEMPTS ====================

  /**
   * Log a catch attempt
   */
  async logCatchAttempt(
    backorderId: string,
    domain: string,
    responseCode: string,
    responseMessage: string,
    latencyMs: number,
    success: boolean
  ): Promise<CatchAttempt> {
    await this.init();
    const id = randomUUID();

    await this.client.execute({
      sql: `INSERT INTO catch_attempts (id, backorder_id, domain, response_code, response_message, latency_ms, success)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [id, backorderId, domain, responseCode, responseMessage, latencyMs, success ? 1 : 0]
    });

    return {
      id,
      backorderId,
      domain,
      attemptedAt: new Date(),
      responseCode,
      responseMessage,
      latencyMs,
      success,
    };
  }

  /**
   * Get catch attempts for a backorder
   */
  async getCatchAttempts(backorderId: string): Promise<CatchAttempt[]> {
    await this.init();
    const result = await this.client.execute({
      sql: 'SELECT * FROM catch_attempts WHERE backorder_id = ? ORDER BY attempted_at DESC',
      args: [backorderId]
    });

    return result.rows.map(row => ({
      id: row.id as string,
      backorderId: row.backorder_id as string,
      domain: row.domain as string,
      attemptedAt: new Date(row.attempted_at as string),
      responseCode: row.response_code as string,
      responseMessage: row.response_message as string,
      latencyMs: row.latency_ms as number,
      success: row.success === 1,
    }));
  }

  /**
   * Get recent catch attempts
   */
  async getRecentAttempts(limit: number = 50): Promise<CatchAttempt[]> {
    await this.init();
    const result = await this.client.execute({
      sql: 'SELECT * FROM catch_attempts ORDER BY attempted_at DESC LIMIT ?',
      args: [limit]
    });

    return result.rows.map(row => ({
      id: row.id as string,
      backorderId: row.backorder_id as string,
      domain: row.domain as string,
      attemptedAt: new Date(row.attempted_at as string),
      responseCode: row.response_code as string,
      responseMessage: row.response_message as string,
      latencyMs: row.latency_ms as number,
      success: row.success === 1,
    }));
  }

  // ==================== STATISTICS ====================

  /**
   * Get dashboard statistics
   */
  async getStats(): Promise<DashboardStats> {
    await this.init();

    const totalResult = await this.client.execute('SELECT COUNT(*) as count FROM backorders');
    const totalBackorders = Number(totalResult.rows[0].count);

    const pendingResult = await this.client.execute("SELECT COUNT(*) as count FROM backorders WHERE status = 'pending'");
    const pendingCatches = Number(pendingResult.rows[0].count);

    const successResult = await this.client.execute("SELECT COUNT(*) as count FROM backorders WHERE status = 'caught'");
    const successfulCatches = Number(successResult.rows[0].count);

    const failedResult = await this.client.execute("SELECT COUNT(*) as count FROM backorders WHERE status = 'failed'");
    const failedCatches = Number(failedResult.rows[0].count);

    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endOfDay = new Date(startOfDay);
    endOfDay.setDate(endOfDay.getDate() + 1);

    const todayResult = await this.client.execute({
      sql: `SELECT COUNT(*) as count FROM backorders 
            WHERE drop_time >= ? AND drop_time < ?`,
      args: [startOfDay.toISOString(), endOfDay.toISOString()]
    });
    const todayDrops = Number(todayResult.rows[0].count);

    const catchRate = totalBackorders > 0 
      ? (successfulCatches / (successfulCatches + failedCatches)) * 100 
      : 0;

    return {
      totalBackorders,
      pendingCatches,
      successfulCatches,
      failedCatches,
      todayDrops,
      catchRate: Math.round(catchRate * 100) / 100,
    };
  }

  /**
   * Get catch history for charts
   */
  async getCatchHistory(days: number = 30): Promise<Array<{ date: string; caught: number; failed: number }>> {
    await this.init();
    const result = await this.client.execute({
      sql: `SELECT 
              DATE(registered_at) as date,
              SUM(CASE WHEN status = 'caught' THEN 1 ELSE 0 END) as caught,
              SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
            FROM backorders
            WHERE registered_at >= DATE('now', '-' || ? || ' days')
            GROUP BY DATE(registered_at)
            ORDER BY date ASC`,
      args: [days]
    });

    return result.rows.map(row => ({
      date: row.date as string,
      caught: Number(row.caught) || 0,
      failed: Number(row.failed) || 0,
    }));
  }

  // ==================== SETTINGS ====================

  /**
   * Get setting
   */
  async getSetting(key: string): Promise<string | null> {
    await this.init();
    const result = await this.client.execute({
      sql: 'SELECT value FROM settings WHERE key = ?',
      args: [key]
    });
    return result.rows.length > 0 ? (result.rows[0].value as string) : null;
  }

  /**
   * Set setting
   */
  async setSetting(key: string, value: string): Promise<void> {
    await this.init();
    await this.client.execute({
      sql: `INSERT INTO settings (key, value, updated_at) 
            VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP`,
      args: [key, value]
    });
  }

  // ==================== HELPERS ====================

  /**
   * Map database row to Backorder object
   */
  private mapBackorder(row: any): Backorder {
    return {
      id: row.id as string,
      domain: row.domain as string,
      roid: row.roid as string | undefined,
      dropTime: new Date(row.drop_time as string),
      createdAt: new Date(row.created_at as string),
      status: row.status as string,
      catchAttempts: Number(row.catch_attempts),
      lastAttemptAt: row.last_attempt_at ? new Date(row.last_attempt_at as string) : undefined,
      registeredAt: row.registered_at ? new Date(row.registered_at as string) : undefined,
      error: row.error as string | undefined,
      priority: Number(row.priority),
    };
  }

  /**
   * Close database connection
   */
  close(): void {
    this.client.close();
  }
}

// Singleton instance
let dbManager: DatabaseManager | null = null;

export function getDatabase(): DatabaseManager {
  if (!dbManager) {
    dbManager = new DatabaseManager();
  }
  return dbManager;
}

export default DatabaseManager;
