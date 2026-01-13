import { NextRequest, NextResponse } from 'next/server';
import { getDropListFetcher } from '@/lib/droplist-fetcher';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search');
    const extension = searchParams.get('extension');
    const hours = searchParams.get('hours');
    const today = searchParams.get('today');
    const refresh = searchParams.get('refresh');
    const limit = parseInt(searchParams.get('limit') || '100');

    const fetcher = getDropListFetcher();
    
    // Force refresh if requested
    if (refresh === 'true') {
      await fetcher.fetch(true);
    } else {
      await fetcher.fetch();
    }

    let domains = fetcher.getAllDomains();

    // Apply filters
    if (search) {
      domains = fetcher.searchDomains(search, limit);
    } else if (extension) {
      domains = fetcher.getDomainsByExtension(extension);
    } else if (today === 'true') {
      domains = fetcher.getTodayDrops();
    } else if (hours) {
      domains = fetcher.getUpcomingDrops(parseInt(hours));
    }

    // Apply limit
    domains = domains.slice(0, limit);

    // Get stats
    const stats = fetcher.getStats();

    return NextResponse.json({
      success: true,
      data: {
        domains,
        stats,
        count: domains.length,
        totalAvailable: stats.totalDomains,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[API] Droplist error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch drop list',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
