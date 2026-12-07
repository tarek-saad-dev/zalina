import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearMediaRequestCache, listMediaForModelResult } from '../media';

describe('public media admission', () => {
  afterEach(() => { clearMediaRequestCache(); vi.useRealTimers(); vi.restoreAllMocks(); });
  it('queues distinct locale reads, deduplicates queued work, and identifies overload', async () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = 'https://api.example.test';
    const pending: Array<(r: Response) => void> = [];
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const requests = Array.from({length: 12}, (_, id) => listMediaForModelResult('zone', id, 'en'));
    const queued = Array.from({length: 24}, (_, id) => listMediaForModelResult('zone', id, 'ar'));
    expect(listMediaForModelResult('zones', 0, 'ar')).toBe(queued[0]);
    await expect(listMediaForModelResult('zone', 100, 'ar')).resolves.toMatchObject({status: 'overload'});
    expect(fetch).toHaveBeenCalledTimes(12);
    const response = () => new Response(JSON.stringify({success:true,data:[]}));
    while (pending.length || fetch.mock.calls.length < 36) {
      const batch = pending.splice(0); batch.forEach(resolve => resolve(response()));
      await vi.waitFor(() => { if (!pending.length && fetch.mock.calls.length < 36) throw Error('waiting'); });
    }
    await Promise.all([...requests, ...queued]);
    expect(fetch).toHaveBeenCalledTimes(36);
  });
  it('expires queued work without starting it and rate limits diagnostics', async () => {
    vi.useFakeTimers();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'https://api.example.test';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))));
    const active = Array.from({length: 12}, (_, id) => listMediaForModelResult('zone', id));
    const queued = Array.from({length: 24}, (_, id) => listMediaForModelResult('zone', id + 12));
    await expect(listMediaForModelResult('zone', 100)).resolves.toMatchObject({status: 'overload'});
    await expect(listMediaForModelResult('zone', 101)).resolves.toMatchObject({status: 'overload'});
    await vi.advanceTimersByTimeAsync(5000);
    expect((await Promise.all([...active, ...queued])).every(result => result.status === 'timeout')).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(12);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('retains timed-out transport slots until settlement and bounds overload wrappers', async () => {
    vi.useFakeTimers();
    process.env.NEXT_PUBLIC_API_BASE_URL = 'https://api.example.test';
    const pending: Array<(r: Response) => void> = [];
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(resolve => pending.push(resolve)));
    const active = Array.from({ length: 12 }, (_, id) => listMediaForModelResult('zone', id));
    await vi.advanceTimersByTimeAsync(5000);
    expect((await Promise.all(active)).every(result => result.status === 'timeout')).toBe(true);
    const queued = Array.from({ length: 24 }, (_, id) => listMediaForModelResult('zone', id + 12));
    const { listMediaForModel } = await import('../media');
    const overload = Array.from({ length: 100 }, (_, id) => listMediaForModel('zone', id + 100));
    expect((await Promise.all(overload)).every(result => result.length === 0)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(12);
    await vi.advanceTimersByTimeAsync(5000);
    expect((await Promise.all(queued)).every(result => result.status === 'timeout')).toBe(true);
    pending.splice(0).forEach(resolve => resolve(new Response(JSON.stringify({success:true,data:[]}))));
    await vi.advanceTimersByTimeAsync(0);
    fetch.mockResolvedValue(new Response(JSON.stringify({success:true,data:[]})));
    await expect(listMediaForModelResult('zone', 0)).resolves.toMatchObject({status: 'ok'});
    expect(vi.getTimerCount()).toBe(0);
  });

});
