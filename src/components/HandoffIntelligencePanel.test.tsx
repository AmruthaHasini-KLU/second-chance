import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HandoffIntelligencePanel } from './HandoffIntelligencePanel';
import type { HandoffIntelligenceState } from '../types';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  analyze: vi.fn(),
  decide: vi.fn(),
}));

vi.mock('../services/api', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string, readonly status: number) {
      super(message);
    }
  },
  handoffIntelligenceApi: api,
}));

const emptyState: HandoffIntelligenceState = {
  status: 'not_analyzed',
  reviewDecisions: [],
};

const analyzedState: HandoffIntelligenceState = {
  status: 'completed',
  reviewDecisions: [],
  analysis: {
    analysisId: 'analysis-1',
    requestId: 'request-1',
    caseId: 'CASE-1',
    analyzedAt: '2030-01-10T12:00:00Z',
    engineVersion: 'handoff-rules-1.0.0',
    status: 'completed',
    dataWarnings: [],
    reviewDecisions: [],
    findings: [
      {
        id: 'finding-1',
        code: 'UNACKNOWLEDGED_HANDOFF',
        title: 'Referral awaiting acknowledgment',
        severity: 'high',
        explanation: 'Finance has not acknowledged the referral.',
        evidence: [
          {
            entityType: 'referral',
            entityId: 'referral-1',
            field: 'acknowledgmentStatus',
            value: 'Pending',
          },
        ],
        affectedTaskIds: ['task-1'],
        affectedDepartmentIds: ['finance'],
        humanApprovalRequired: true,
        recommendations: [
          {
            id: 'recommendation-1',
            code: 'request_acknowledgment',
            suggestedAction: 'Ask Finance to acknowledge the referral.',
            suggestedTeamId: 'finance',
            rationale: 'The referral is still pending.',
            humanApprovalRequired: true,
          },
        ],
      },
    ],
  },
};

describe('HandoffIntelligencePanel', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    api.get.mockReset();
    api.analyze.mockReset();
    api.decide.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows loading and empty states', async () => {
    let resolveGet!: (state: HandoffIntelligenceState) => void;
    api.get.mockReturnValue(
      new Promise<HandoffIntelligenceState>((resolve) => {
        resolveGet = resolve;
      })
    );

    await act(async () => {
      root.render(<HandoffIntelligencePanel caseId="CASE-1" />);
    });
    expect(container.textContent).toContain('Loading intelligence');

    await act(async () => resolveGet(emptyState));
    expect(container.textContent).toContain('This case has not been analyzed yet');
  });

  it('surfaces AI unavailable state', async () => {
    const { ApiError } = await import('../services/api');
    api.get.mockRejectedValue(new ApiError('Service is offline.', 503));

    await act(async () => {
      root.render(<HandoffIntelligencePanel caseId="CASE-1" />);
    });

    expect(container.textContent).toContain('Handoff Intelligence is unavailable');
    expect(container.textContent).toContain('Service is offline.');
  });

  it('submits a human decision and reports feedback', async () => {
    api.get.mockResolvedValue(analyzedState);
    api.decide.mockResolvedValue({
      id: 'decision-1',
      findingId: 'finding-1',
      reviewerId: 'reviewer-1',
      reviewerName: 'Coordinator',
      reviewerRole: 'coordinator',
      decision: 'accepted',
      recordedAt: '2030-01-10T12:05:00Z',
    });

    await act(async () => {
      root.render(
        <HandoffIntelligencePanel
          caseId="CASE-1"
          tasks={[
            {
              id: 'task-1',
              title: 'Finance check',
              assignedTo: 'Finance team',
              dueDate: '2030-01-15',
              completed: false,
            },
          ]}
          departments={[
            {
              id: 'finance',
              name: 'Financial Support',
              leadName: 'Finance team',
              slaHours: 24,
              active: true,
              modes: ['In-Person'],
            },
          ]}
        />
      );
    });
    const acceptedButton = Array.from(container.querySelectorAll('button')).find(
      (button) => button.textContent === 'Accepted'
    );
    expect(acceptedButton).toBeDefined();

    await act(async () => acceptedButton?.click());

    expect(api.decide).toHaveBeenCalledWith(
      'CASE-1',
      'finding-1',
      'accepted',
      'recommendation-1'
    );
    expect(container.textContent).toContain('Your accepted decision was recorded.');
  });
});
