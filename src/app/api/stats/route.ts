import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/database';
import { getDropListFetcher } from '@/lib/droplist-fetcher';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const includeHistory = searchParams.get('history') === 'true';
    const historyDays = parseInt(searchParams.get('days') || '30');

    const db = getDatabase();
    const stats = await db.getStats();

    // Get droplist stats
    const fetcher = getDropListFetcher();
    await fetcher.fetch();
    const droplistStats = fetcher.getStats();

    const response: any = {
      success: true,
      data: {
        backorders: stats,
        droplist: droplistStats,
      },
      timestamp: new Date().toISOString(),
    };

    // Include history if requested
    if (includeHistory) {
      response.data.history = await db.getCatchHistory(historyDays);
    }

    return NextResponse.json(response);
  } catch (error) {
    console.error('[API] Stats error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch stats',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
