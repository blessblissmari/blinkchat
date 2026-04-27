import { useEffect, useState } from 'react';
import { Window } from '@/components/retro/Window';
import { Button } from '@/components/retro/Button';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/components/retro/Toaster';

interface ReportRow {
  id: string;
  reporterId: string;
  targetUserId: string | null;
  targetRoomId: string | null;
  targetMessageId: string | null;
  reason: string;
  status: string;
  createdAt: number;
}

export function Reports() {
  const [rows, setRows] = useState<ReportRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const r = await api<{ reports: ReportRow[] }>('/api/reports/');
      setRows(r.reports);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setError('Only admins can view reports.');
      } else {
        setError('Failed to load.');
      }
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function resolve(id: string) {
    try {
      await api(`/api/reports/${id}/resolve`, { method: 'POST' });
      toast('Resolved');
      void load();
    } catch {
      toast('Failed', 'error');
    }
  }

  return (
    <div className="px-3 sm:px-6 py-5 max-w-4xl mx-auto w-full">
      <Window title="Reports">
        <div className="p-4 space-y-2">
          {error ? (
            <p className="text-sm text-bc-danger">{error}</p>
          ) : !rows ? (
            <p className="text-sm text-bc-text-muted">★ Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-bc-text-muted">No reports.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {rows.map((r) => (
                <li key={r.id} className="bc-card p-3">
                  <div className="text-xs text-bc-text-muted">
                    {new Date(r.createdAt).toLocaleString()} · status: {r.status}
                  </div>
                  <p className="mt-1 whitespace-pre-line">{r.reason}</p>
                  <div className="text-xs text-bc-text-muted mt-1">
                    {r.targetUserId && <>target user: <code>{r.targetUserId}</code></>}{' '}
                    {r.targetRoomId && <>room: <code>{r.targetRoomId}</code></>}{' '}
                    {r.targetMessageId && <>message: <code>{r.targetMessageId}</code></>}
                  </div>
                  {r.status === 'open' && (
                    <div className="mt-2"><Button onClick={() => resolve(r.id)}>Mark resolved</Button></div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Window>
    </div>
  );
}
