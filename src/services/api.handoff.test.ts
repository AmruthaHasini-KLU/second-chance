import { afterEach, describe, expect, it, vi } from 'vitest';
import { handoffIntelligenceApi } from './api';

describe('handoff intelligence API client', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('sends an authenticated review decision to the case-scoped endpoint', async () => {
    localStorage.setItem('second_chance_access_token', 'test-access-token');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'decision-1',
          findingId: 'finding/1',
          reviewerId: 'reviewer-1',
          reviewerName: 'Coordinator',
          reviewerRole: 'coordinator',
          decision: 'accepted',
          recordedAt: '2030-01-10T12:05:00Z',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    await handoffIntelligenceApi.decide(
      'CASE/1',
      'finding/1',
      'accepted',
      'recommendation-1'
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/cases/CASE%2F1/intelligence/findings/finding%2F1/decisions');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Authorization')).toBe(
      'Bearer test-access-token'
    );
    expect(JSON.parse(String(init.body))).toEqual({
      decision: 'accepted',
      recommendationId: 'recommendation-1',
    });
  });
});
