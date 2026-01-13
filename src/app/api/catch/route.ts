import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/database';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const backorderId = searchParams.get('backorderId');
    const limit = parseInt(searchParams.get('limit') || '50');

    const db = getDatabase();
    
    let attempts;
    if (backorderId) {
      attempts = await db.getCatchAttempts(backorderId);
    } else {
      attempts = await db.getRecentAttempts(limit);
    }

    return NextResponse.json({
      success: true,
      data: {
        attempts,
        count: attempts.length,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[API] Catch attempts error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch catch attempts',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
