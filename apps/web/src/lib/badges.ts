/**
 * Frontend cache of the public badge catalog. We fetch once per session and
 * memoise the in-flight promise so concurrent <Badge /> renders share a
 * single network request.
 */
import { api } from './api';

export interface BadgeMeta {
  id: string;
  label: string;
  description: string | null;
  emoji: string | null;
  kind: 'classic' | 'plus' | string;
  createdAt: number;
}

let cache: Promise<Record<string, BadgeMeta>> | null = null;

export function loadBadgeCatalog(): Promise<Record<string, BadgeMeta>> {
  if (!cache) {
    cache = api<{ badges: BadgeMeta[] }>('/api/badges')
      .then((r) => Object.fromEntries(r.badges.map((b) => [b.id, b])))
      .catch(() => ({}));
  }
  return cache;
}

export function clearBadgeCatalog(): void {
  cache = null;
}
