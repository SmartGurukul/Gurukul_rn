import type { StudentBulkImportResponse } from '../api/types';

/**
 * Rows per POST /api/v1/students/bulk call. A whole 300-row register in one request outran the
 * client timeout on a slow connection (and the backend caps a request at 100 rows), so the import
 * goes up in small sequential chunks instead: each one finishes well inside the timeout, progress
 * can be shown, and a failure costs at most one chunk.
 */
export const IMPORT_CHUNK_SIZE = 25;

/** Splits `items` into consecutive slices of at most `size` items. */
export function chunk<T>(items: T[], size: number): T[][] {
  if (size < 1) throw new Error('chunk size must be at least 1');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export const emptyBulkResponse = (): StudentBulkImportResponse => ({ total: 0, succeeded: 0, failed: 0, skipped: 0, results: [] });

/**
 * Adds one chunk's answer onto the running total. The server numbers a chunk's rows from 0, so
 * each row's `index` is shifted by `offset` (where that chunk starts in the full request list),
 * keeping `index` pointing at the same row of the whole import.
 */
export function mergeBulkResponse(
  base: StudentBulkImportResponse,
  part: StudentBulkImportResponse,
  offset: number
): StudentBulkImportResponse {
  return {
    total: base.total + part.total,
    succeeded: base.succeeded + part.succeeded,
    failed: base.failed + part.failed,
    skipped: base.skipped + part.skipped,
    results: [...base.results, ...part.results.map((r) => ({ ...r, index: r.index + offset }))],
  };
}

export interface ChunkedImportOutcome {
  /** Merged answer for every row sent so far, indexed against the full request list. */
  response: StudentBulkImportResponse;
  /** How many requests, from the start of the list, the server has answered. */
  sent: number;
  /** Set when a chunk failed; rows from `sent` onward were not imported and can be retried. */
  error: unknown | null;
}

/**
 * Sends `requests` in sequential chunks, merging the per-row answers. Stops at the first chunk
 * that fails and reports how far it got, so a retry (pass the outcome back as `previous`) sends
 * only the rows that were not answered yet. Never throws.
 */
export async function importInChunks<T>(
  requests: T[],
  send: (rows: T[]) => Promise<StudentBulkImportResponse>,
  options: {
    chunkSize?: number;
    previous?: ChunkedImportOutcome | null;
    onProgress?: (done: number, total: number) => void;
  } = {}
): Promise<ChunkedImportOutcome> {
  const size = options.chunkSize ?? IMPORT_CHUNK_SIZE;
  let sent = options.previous?.sent ?? 0;
  let response = options.previous?.response ?? emptyBulkResponse();
  const total = requests.length;
  options.onProgress?.(sent, total);
  while (sent < total) {
    const rows = requests.slice(sent, sent + size);
    try {
      const part = await send(rows);
      response = mergeBulkResponse(response, part, sent);
    } catch (error) {
      return { response, sent, error };
    }
    sent += rows.length;
    options.onProgress?.(sent, total);
  }
  return { response, sent, error: null };
}
