import type { StudentBulkImportResponse } from '../api/types';
import { IMPORT_CHUNK_SIZE, chunk, emptyBulkResponse, importInChunks, mergeBulkResponse } from '../utils/chunkedImport';

/** What the server answers for a chunk: every row succeeds except the names listed in `fail`/`skip`. */
const answer = (rows: string[], fail: string[] = [], skip: string[] = []): StudentBulkImportResponse => {
  const results = rows.map((name, index) => ({
    index,
    name,
    success: !fail.includes(name) && !skip.includes(name),
    skipped: skip.includes(name),
    studentId: fail.includes(name) ? null : `id-${name}`,
    error: fail.includes(name) ? 'bad row' : null,
  }));
  return {
    total: rows.length,
    succeeded: results.filter((r) => r.success).length,
    failed: results.filter((r) => !r.success && !r.skipped).length,
    skipped: results.filter((r) => r.skipped).length,
    results,
  };
};

const names = (n: number) => Array.from({ length: n }, (_, i) => `s${i}`);

describe('chunk', () => {
  it('splits into consecutive slices with a short last one', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 25)).toEqual([]);
  });

  it('rejects a size below 1', () => {
    expect(() => chunk([1], 0)).toThrow();
  });

  it('keeps chunks well under the backend cap of 100 rows', () => {
    expect(IMPORT_CHUNK_SIZE).toBe(25);
  });
});

describe('mergeBulkResponse', () => {
  it('adds counts and shifts row indexes by the chunk offset', () => {
    const merged = mergeBulkResponse(mergeBulkResponse(emptyBulkResponse(), answer(['a', 'b']), 0), answer(['c', 'd'], ['d'], ['c']), 2);
    expect(merged).toMatchObject({ total: 4, succeeded: 2, failed: 1, skipped: 1 });
    expect(merged.results.map((r) => [r.index, r.name])).toEqual([
      [0, 'a'],
      [1, 'b'],
      [2, 'c'],
      [3, 'd'],
    ]);
  });
});

describe('importInChunks', () => {
  it('sends a 300-row register as twelve sequential requests of 25 and merges every answer', async () => {
    const rows = names(300);
    const calls: string[][] = [];
    let inFlight = 0;
    const progress: number[] = [];
    const outcome = await importInChunks(
      rows,
      async (chunkRows) => {
        inFlight++;
        expect(inFlight).toBe(1); // never two requests at once
        calls.push(chunkRows);
        await Promise.resolve();
        inFlight--;
        return answer(chunkRows, ['s260']);
      },
      { onProgress: (done) => progress.push(done) }
    );
    expect(calls).toHaveLength(12);
    expect(calls.every((c) => c.length === 25)).toBe(true);
    expect(outcome.error).toBeNull();
    expect(outcome.sent).toBe(300);
    expect(outcome.response).toMatchObject({ total: 300, succeeded: 299, failed: 1, skipped: 0 });
    expect(outcome.response.results.find((r) => !r.success)?.index).toBe(260);
    expect(progress).toEqual([0, 25, 50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300]);
  });

  it('stops at the first failed chunk, keeps what was imported, and a retry sends only the rest', async () => {
    const rows = names(60);
    const failOnce = new Error('timeout');
    let call = 0;
    const sent: string[][] = [];
    const send = jest.fn(async (chunkRows: string[]) => {
      call++;
      sent.push(chunkRows);
      if (call === 2) throw failOnce;
      return answer(chunkRows);
    });

    const first = await importInChunks(rows, send);
    expect(first.error).toBe(failOnce);
    expect(first.sent).toBe(25);
    expect(first.response.succeeded).toBe(25);
    expect(send).toHaveBeenCalledTimes(2);

    const retry = await importInChunks(rows, send, { previous: first });
    expect(retry.error).toBeNull();
    expect(retry.sent).toBe(60);
    // The retry starts at row 25: rows 0-24 never go up twice.
    expect(sent.slice(2)).toEqual([rows.slice(25, 50), rows.slice(50, 60)]);
    expect(retry.response.total).toBe(60);
    expect(retry.response.results.map((r) => r.index)).toEqual(rows.map((_, i) => i));
  });

  it('honours a custom chunk size and does nothing for an empty list', async () => {
    const send = jest.fn(async (chunkRows: string[]) => answer(chunkRows));
    expect((await importInChunks(names(5), send, { chunkSize: 2 })).sent).toBe(5);
    expect(send).toHaveBeenCalledTimes(3);
    send.mockClear();
    const empty = await importInChunks([], send);
    expect(send).not.toHaveBeenCalled();
    expect(empty).toEqual({ response: emptyBulkResponse(), sent: 0, error: null });
  });
});
