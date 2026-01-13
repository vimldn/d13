/**
 * Nominet Drop List Fetcher
 * Downloads and parses the daily drop list from Nominet
 */

import { createGunzip } from 'zlib';
import { Readable } from 'stream';
import type { DroppingDomain, DropListEntry } from '@/types';

const DROP_LIST_URL = 'https://droplists.nominet.uk/current/uk.csv.gz';
const DROP_LIST_CHECKSUM_URL = 'https://droplists.nominet.uk/current/uk.csv.gz.sha256';

export interface DropListStats {
  totalDomains: number;
  todayDrops: number;
  tomorrowDrops: number;
  thisWeekDrops: number;
  byExtension: Record<string, number>;
  fetchedAt: Date;
  lastModified?: Date;
}

export class DropListFetcher {
  private lastFetch: Date | null = null;
  private cachedData: DroppingDomain[] = [];
  private lastModified: string | null = null;

  /**
   * Fetch the drop list from Nominet
   */
  async fetch(force: boolean = false): Promise<DroppingDomain[]> {
    // Check if we should use cached data
    if (!force && this.cachedData.length > 0 && this.lastFetch) {
      const hoursSinceLastFetch = (Date.now() - this.lastFetch.getTime()) / (1000 * 60 * 60);
      if (hoursSinceLastFetch < 6) {
        console.log('[DropList] Using cached data');
        return this.cachedData;
      }
    }

    console.log('[DropList] Fetching drop list from Nominet...');

    try {
      // Check Last-Modified header first
      const headResponse = await fetch(DROP_LIST_URL, { method: 'HEAD' });
      const newLastModified = headResponse.headers.get('last-modified');
      
      if (!force && newLastModified && newLastModified === this.lastModified) {
        console.log('[DropList] No update needed (same Last-Modified)');
        return this.cachedData;
      }

      // Fetch the gzipped CSV
      const response = await fetch(DROP_LIST_URL);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      // Decompress and parse
      const csvData = await this.decompressGzip(buffer);
      const domains = this.parseCSV(csvData);

      this.cachedData = domains;
      this.lastFetch = new Date();
      this.lastModified = newLastModified;

      console.log(`[DropList] Loaded ${domains.length} dropping domains`);
      
      return domains;
    } catch (error) {
      console.error('[DropList] Fetch error:', error);
      throw error;
    }
  }

  /**
   * Decompress gzipped data
   */
  private decompressGzip(buffer: Buffer): Promise<string> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      const gunzip = createGunzip();
      
      gunzip.on('data', (chunk) => chunks.push(chunk));
      gunzip.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      gunzip.on('error', reject);
      
      gunzip.end(buffer);
    });
  }

  /**
   * Parse CSV data into DroppingDomain objects
   */
  private parseCSV(csvData: string): DroppingDomain[] {
    const lines = csvData.trim().split('\n');
    const domains: DroppingDomain[] = [];

    // Skip header if present
    const startIndex = lines[0]?.toLowerCase().includes('roid') ? 1 : 0;

    for (let i = startIndex; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const parts = line.split(',');
      if (parts.length < 3) continue;

      const [roid, domain, dropTimeStr] = parts;
      
      // Parse the domain extension
      const extension = this.getExtension(domain);
      
      // Parse drop time
      const dropTime = new Date(dropTimeStr);
      
      if (isNaN(dropTime.getTime())) {
        console.warn(`[DropList] Invalid drop time for ${domain}: ${dropTimeStr}`);
        continue;
      }

      domains.push({
        roid: roid.trim(),
        domain: domain.trim().toLowerCase(),
        dropTime,
        extension,
        status: 'pending',
      });
    }

    return domains;
  }

  /**
   * Extract extension from domain name
   */
  private getExtension(domain: string): string {
    const parts = domain.toLowerCase().split('.');
    if (parts.length >= 3 && ['co', 'org', 'me', 'net', 'ltd', 'plc', 'sch'].includes(parts[parts.length - 2])) {
      return `.${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
    }
    return `.${parts[parts.length - 1]}`;
  }

  /**
   * Get domains dropping in a specific time window
   */
  getDomainsInWindow(start: Date, end: Date): DroppingDomain[] {
    return this.cachedData.filter(d => 
      d.dropTime >= start && d.dropTime <= end
    );
  }

  /**
   * Get domains dropping today
   */
  getTodayDrops(): DroppingDomain[] {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay = new Date(startOfDay);
    endOfDay.setDate(endOfDay.getDate() + 1);
    
    return this.getDomainsInWindow(startOfDay, endOfDay);
  }

  /**
   * Get domains dropping in next N hours
   */
  getUpcomingDrops(hours: number): DroppingDomain[] {
    const now = new Date();
    const end = new Date(now.getTime() + hours * 60 * 60 * 1000);
    return this.getDomainsInWindow(now, end);
  }

  /**
   * Search domains by keyword
   */
  searchDomains(keyword: string, limit: number = 100): DroppingDomain[] {
    const lowerKeyword = keyword.toLowerCase();
    return this.cachedData
      .filter(d => d.domain.includes(lowerKeyword))
      .slice(0, limit);
  }

  /**
   * Get drop list statistics
   */
  getStats(): DropListStats {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(startOfToday);
    endOfToday.setDate(endOfToday.getDate() + 1);
    
    const startOfTomorrow = endOfToday;
    const endOfTomorrow = new Date(startOfTomorrow);
    endOfTomorrow.setDate(endOfTomorrow.getDate() + 1);
    
    const endOfWeek = new Date(startOfToday);
    endOfWeek.setDate(endOfWeek.getDate() + 7);

    const byExtension: Record<string, number> = {};
    this.cachedData.forEach(d => {
      byExtension[d.extension] = (byExtension[d.extension] || 0) + 1;
    });

    return {
      totalDomains: this.cachedData.length,
      todayDrops: this.getDomainsInWindow(startOfToday, endOfToday).length,
      tomorrowDrops: this.getDomainsInWindow(startOfTomorrow, endOfTomorrow).length,
      thisWeekDrops: this.getDomainsInWindow(startOfToday, endOfWeek).length,
      byExtension,
      fetchedAt: this.lastFetch || new Date(),
      lastModified: this.lastModified ? new Date(this.lastModified) : undefined,
    };
  }

  /**
   * Get all cached domains
   */
  getAllDomains(): DroppingDomain[] {
    return [...this.cachedData];
  }

  /**
   * Get domain by name
   */
  getDomain(domain: string): DroppingDomain | undefined {
    return this.cachedData.find(d => d.domain === domain.toLowerCase());
  }

  /**
   * Get domains by extension
   */
  getDomainsByExtension(extension: string): DroppingDomain[] {
    return this.cachedData.filter(d => d.extension === extension);
  }

  /**
   * Sort domains by various criteria
   */
  sortDomains(
    domains: DroppingDomain[],
    by: 'dropTime' | 'domain' | 'extension' = 'dropTime',
    order: 'asc' | 'desc' = 'asc'
  ): DroppingDomain[] {
    const sorted = [...domains].sort((a, b) => {
      switch (by) {
        case 'dropTime':
          return a.dropTime.getTime() - b.dropTime.getTime();
        case 'domain':
          return a.domain.localeCompare(b.domain);
        case 'extension':
          return a.extension.localeCompare(b.extension);
        default:
          return 0;
      }
    });

    return order === 'desc' ? sorted.reverse() : sorted;
  }

  /**
   * Get cache status
   */
  getCacheStatus(): { lastFetch: Date | null; domainCount: number; lastModified: string | null } {
    return {
      lastFetch: this.lastFetch,
      domainCount: this.cachedData.length,
      lastModified: this.lastModified,
    };
  }
}

// Singleton instance
let dropListFetcher: DropListFetcher | null = null;

export function getDropListFetcher(): DropListFetcher {
  if (!dropListFetcher) {
    dropListFetcher = new DropListFetcher();
  }
  return dropListFetcher;
}

export default DropListFetcher;
