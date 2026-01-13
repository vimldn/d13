import { NextRequest, NextResponse } from 'next/server';
import { getDatabase } from '@/lib/database';
import { getDropListFetcher } from '@/lib/droplist-fetcher';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || undefined;
    const limit = parseInt(searchParams.get('limit') || '100');
    const offset = parseInt(searchParams.get('offset') || '0');

    const db = getDatabase();
    const backorders = await db.getAllBackorders(status, limit, offset);

    return NextResponse.json({
      success: true,
      data: {
        backorders,
        count: backorders.length,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[API] Backorders GET error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch backorders',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { domain, priority = 0 } = body;

    if (!domain) {
      return NextResponse.json(
        {
          success: false,
          error: 'Domain is required',
          timestamp: new Date().toISOString(),
        },
        { status: 400 }
      );
    }

    // Get drop info from droplist
    const fetcher = getDropListFetcher();
    await fetcher.fetch();
    const dropInfo = fetcher.getDomain(domain);

    if (!dropInfo) {
      return NextResponse.json(
        {
          success: false,
          error: 'Domain not found in drop list. Make sure the domain is pending deletion.',
          timestamp: new Date().toISOString(),
        },
        { status: 404 }
      );
    }

    // Check if already backordered
    const db = getDatabase();
    const existing = await db.getBackorderByDomain(domain);
    
    if (existing && existing.status === 'pending') {
      return NextResponse.json(
        {
          success: false,
          error: 'Domain already has a pending backorder',
          data: { backorder: existing },
          timestamp: new Date().toISOString(),
        },
        { status: 409 }
      );
    }

    // Create backorder
    const backorder = await db.createBackorder(
      domain,
      dropInfo.dropTime,
      dropInfo.roid,
      priority
    );

    return NextResponse.json({
      success: true,
      data: { backorder },
      message: `Backorder created for ${domain}`,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[API] Backorders POST error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create backorder',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json(
        {
          success: false,
          error: 'Backorder ID is required',
          timestamp: new Date().toISOString(),
        },
        { status: 400 }
      );
    }

    const db = getDatabase();
    const backorder = await db.getBackorder(id);

    if (!backorder) {
      return NextResponse.json(
        {
          success: false,
          error: 'Backorder not found',
          timestamp: new Date().toISOString(),
        },
        { status: 404 }
      );
    }

    // Cancel if pending, otherwise just delete
    if (backorder.status === 'pending' || backorder.status === 'catching') {
      await db.updateBackorderStatus(id, 'cancelled');
    }
    
    await db.deleteBackorder(id);

    return NextResponse.json({
      success: true,
      message: `Backorder ${id} deleted`,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[API] Backorders DELETE error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to delete backorder',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
