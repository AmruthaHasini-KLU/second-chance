import React, { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  handoffIntelligenceApi,
} from '../services/api';
import {
  DepartmentConfig,
  FollowUpTask,
  HandoffIntelligenceState,
  HandoffReviewDecision,
} from '../types';

type Props = {
  caseId: string;
  tasks?: FollowUpTask[];
  departments?: DepartmentConfig[];
};

function isUnavailable(error: unknown): boolean {
  return error instanceof ApiError && error.status === 503;
}

export const HandoffIntelligencePanel: React.FC<Props> = ({
  caseId,
  tasks = [],
  departments = [],
}) => {
  const [state, setState] = useState<HandoffIntelligenceState | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUnavailable(false);
    try {
      setState(await handoffIntelligenceApi.get(caseId));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to load Handoff Intelligence.'
      );
      setUnavailable(isUnavailable(requestError));
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const analyze = async () => {
    setWorking(true);
    setError(null);
    setFeedback(null);
    setUnavailable(false);
    try {
      const analysis = await handoffIntelligenceApi.analyze(caseId);
      if (!analysis) throw new Error('The analysis response was empty.');
      setState((previous) => ({
        status: 'completed',
        analysis,
        reviewDecisions: analysis.reviewDecisions ?? previous?.reviewDecisions ?? [],
      }));
      setFeedback('Analysis completed.');
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to analyze this case.'
      );
      setUnavailable(isUnavailable(requestError));
    } finally {
      setWorking(false);
    }
  };

  const decide = async (
    findingId: string,
    decision: HandoffReviewDecision,
    recommendationId?: string
  ) => {
    setWorking(true);
    setError(null);
    setFeedback(null);
    try {
      await handoffIntelligenceApi.decide(
        caseId,
        findingId,
        decision,
        recommendationId
      );
      setFeedback(`Your ${decision} decision was recorded.`);
      await loadState();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to save the review decision.'
      );
      setUnavailable(isUnavailable(requestError));
    } finally {
      setWorking(false);
    }
  };

  const taskName = (taskId: string) =>
    tasks.find((task) => task.id === taskId)?.title ?? taskId;
  const departmentName = (departmentId: string) =>
    departments.find((department) => department.id === departmentId)?.name ??
    departmentId;

  return (
    <section
      aria-labelledby={`handoff-intelligence-${caseId}`}
      className="rounded-xl border border-[#7cc4ff]/25 bg-[#002633] p-4 space-y-4"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3
            id={`handoff-intelligence-${caseId}`}
            className="font-display font-bold text-white"
          >
            Handoff Intelligence
          </h3>
          <p className="text-xs text-[#9ec5d1]">
            Evidence-backed suggestions only. Human review is required; no case
            action is applied automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void analyze()}
          disabled={working || loading}
          className="rounded-lg bg-[#62D84E] px-3 py-2 text-xs font-bold text-[#002B3A] disabled:opacity-50"
        >
          {working ? 'Working…' : state?.status === 'completed' ? 'Analyze again' : 'Analyze case'}
        </button>
      </header>

      {loading && (
        <p role="status" className="text-sm text-[#b6d0da]">
          Loading intelligence…
        </p>
      )}
      {!loading && unavailable && (
        <div role="status" className="rounded-lg border border-[#ffc368]/40 bg-[#E89B32]/10 p-3 text-sm text-[#ffc368]">
          Handoff Intelligence is unavailable. Existing case workflows remain available.
        </div>
      )}
      {!loading && error && (
        <p role="alert" className="text-sm text-[#ffb5b2]">
          {error}
        </p>
      )}
      {feedback && (
        <p role="status" className="text-sm text-[#62D84E]">
          {feedback}
        </p>
      )}

      {!loading && !error && state?.status === 'not_analyzed' && (
        <p className="text-sm text-[#b6d0da]">
          This case has not been analyzed yet. Select “Analyze case” to check the
          recorded handoffs and task dependencies.
        </p>
      )}
      {!loading && !error && state?.status === 'running' && (
        <p role="status" className="text-sm text-[#b6d0da]">
          An analysis for this case is already in progress.
        </p>
      )}
      {!loading && !error && state?.status === 'failed' && (
        <p role="alert" className="text-sm text-[#ffb5b2]">
          The most recent analysis failed. Review the error and retry when the AI
          service is available.
        </p>
      )}

      {state?.analysis && (
        <>
          <p className="text-xs text-[#9ec5d1]">
            Analyzed {new Date(state.analysis.analyzedAt).toLocaleString()} ·
            Engine {state.analysis.engineVersion}
          </p>
          {state.analysis.dataWarnings.map((warning) => (
            <p key={warning} className="text-xs text-[#ffc368]">
              {warning}
            </p>
          ))}
          {state.analysis.findings.length === 0 ? (
            <p className="text-sm text-[#b6d0da]">
              No coordination findings were supported by the available records.
            </p>
          ) : (
            <div className="space-y-3">
              {state.analysis.findings.map((finding) => (
                <article
                  key={finding.id}
                  className="rounded-lg border border-white/10 bg-[#043344] p-3 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold text-white">{finding.title}</h4>
                    <span className="rounded-full bg-[#D9534F]/20 px-2 py-1 text-[10px] font-bold uppercase text-[#ffb5b2]">
                      {finding.severity}
                    </span>
                  </div>
                  <p className="text-sm text-[#b6d0da]">{finding.explanation}</p>
                  <div>
                    <p className="text-[11px] font-bold uppercase text-[#9ec5d1]">
                      Evidence
                    </p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-[#b6d0da]">
                      {finding.evidence.map((item, index) => (
                        <li key={`${item.entityType}-${item.entityId}-${item.field}-${index}`}>
                          {item.entityType} {item.entityId} · {item.field}:{' '}
                          {item.value === null ? 'not set' : String(item.value)}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {finding.affectedTaskIds.length > 0 && (
                    <p className="text-xs text-[#b6d0da]">
                      Affected tasks: {finding.affectedTaskIds.map(taskName).join(', ')}
                    </p>
                  )}
                  {finding.affectedDepartmentIds.length > 0 && (
                    <p className="text-xs text-[#b6d0da]">
                      Affected departments:{' '}
                      {finding.affectedDepartmentIds.map(departmentName).join(', ')}
                    </p>
                  )}
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase text-[#9ec5d1]">
                      Suggested interventions · human approval required
                    </p>
                    {finding.recommendations.map((recommendation) => (
                      <div
                        key={recommendation.id}
                        className="rounded-lg border border-white/10 p-2.5 space-y-2"
                      >
                        <p className="text-sm text-white">
                          {recommendation.suggestedAction}
                          {recommendation.suggestedTeamId
                            ? ` (${departmentName(recommendation.suggestedTeamId)})`
                            : ''}
                        </p>
                        <p className="text-xs text-[#9ec5d1]">
                          {recommendation.rationale}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {(['accepted', 'deferred', 'dismissed'] as const).map((decision) => (
                            <button
                              key={decision}
                              type="button"
                              disabled={working}
                              onClick={() =>
                                void decide(finding.id, decision, recommendation.id)
                              }
                              className="rounded-md border border-white/20 px-2.5 py-1 text-xs text-white hover:bg-white/10 disabled:opacity-50"
                            >
                              {decision[0].toUpperCase() + decision.slice(1)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {(state?.reviewDecisions.length ?? 0) > 0 && (
        <div className="border-t border-white/10 pt-3">
          <h4 className="text-xs font-bold uppercase text-[#9ec5d1]">
            Human review history
          </h4>
          <ul className="mt-2 space-y-1 text-xs text-[#b6d0da]">
            {state?.reviewDecisions.map((review) => (
              <li key={review.id}>
                {review.reviewerName} recorded {review.decision} ·{' '}
                {new Date(review.recordedAt).toLocaleString()}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};
