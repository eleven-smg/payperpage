import { verifierBase } from '@/lib/verifier';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Same-origin proxy for the receipts CSV export served by the verifier. */
export async function GET(): Promise<Response> {
  try {
    const upstream = await fetch(`${verifierBase()}/api/export.csv`, { cache: 'no-store' });
    const csv = await upstream.text();
    return new Response(csv, {
      status: upstream.ok ? 200 : upstream.status,
      headers: {
        'content-type': upstream.headers.get('content-type') ?? 'text/csv; charset=utf-8',
        'content-disposition':
          upstream.headers.get('content-disposition') ?? 'attachment; filename="payperpage-receipts.csv"',
        'cache-control': 'no-store',
      },
    });
  } catch (err) {
    return Response.json(
      { error: 'verifier_unavailable', message: err instanceof Error ? err.message : String(err) },
      { status: 503 },
    );
  }
}
