import React, { useEffect, useMemo, useState } from 'react';
import { Building2, CheckCircle2, Eye, RefreshCw, Search } from 'lucide-react';
import { handoffIntelligenceApi, organizationIntelligenceApi } from '../services/api';
import { OrganizationIntelligence, OrganizationIntelligenceAlert } from '../types';

const severityLabel = (severity: string) =>
  severity === 'high' ? 'Critical / High' : severity.charAt(0).toUpperCase() + severity.slice(1);

export const AdminAIIntelligence: React.FC = () => {
  const [intelligence, setIntelligence] = useState<OrganizationIntelligence | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [severity, setSeverity] = useState('ALL');
  const [department, setDepartment] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [selected, setSelected] = useState<OrganizationIntelligenceAlert | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [backfillLoading, setBackfillLoading] = useState(false);
  const [backfillResult, setBackfillResult] = useState<{
    analyzed: number;
    alreadyAnalyzed: number;
    alreadyRunning: number;
    failed: number;
    errors: string[];
  } | null>(null);
  const [backfillError, setBackfillError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setIntelligence(await organizationIntelligenceApi.get());
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load AI intelligence.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const departments = useMemo(
    () => Array.from(new Set(intelligence?.alerts.flatMap((alert) => alert.departments) ?? [])).sort(),
    [intelligence]
  );

  const filteredAlerts = useMemo(() => {
    if (!intelligence) return [];
    const query = search.trim().toLowerCase();
    return intelligence.alerts.filter((alert) => {
      const normalizedSeverity = severity.toUpperCase();
      if (normalizedSeverity === 'CRITICAL') {
        if (alert.severity !== 'high') return false;
      } else if (normalizedSeverity === 'HIGH') {
        if (alert.severity !== 'high') return false;
      } else if (normalizedSeverity !== 'ALL' && alert.severity !== normalizedSeverity.toLowerCase()) {
        return false;
      }
      if (department !== 'ALL' && !alert.departments.includes(department)) return false;
      if (category !== 'ALL' && alert.category !== category) return false;
      if (status !== 'ALL' && alert.resolutionStatus !== status.toLowerCase()) return false;
      if (!query) return true;
      return (
        alert.title.toLowerCase().includes(query) ||
        alert.caseId.toLowerCase().includes(query) ||
        alert.category.toLowerCase().includes(query) ||
        alert.explanation.toLowerCase().includes(query)
      );
    });
  }, [intelligence, search, severity, department, category, status]);

  const review = async (decision: 'accepted' | 'dismissed' | 'deferred') => {
    if (!selected) return;
    setReviewing(true);
    try {
      await handoffIntelligenceApi.decide(
        selected.caseId,
        selected.id,
        decision,
        undefined,
        'Reviewed by administrator.'
      );
      setSelected(null);
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to record the review.');
    } finally {
      setReviewing(false);
    }
  };

  const analyzeExistingCases = async () => {
    setBackfillLoading(true);
    setBackfillError(null);
    setBackfillResult(null);
    try {
      const result = await organizationIntelligenceApi.analyzeExistingCases();
      setBackfillResult(result);
      await load();
    } catch (requestError) {
      setBackfillError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to start analysis for existing cases.'
      );
    } finally {
      setBackfillLoading(false);
    }
  };

  if (loading) {
    return <div role="status" className="rounded-2xl border border-white/15 bg-[#043344]/95 p-6 text-sm text-[#b6d0da]">Loading organisation AI intelligence…</div>;
  }

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-[#ff8f8c]/40 bg-[#043344]/95 p-6 text-sm text-[#ffb5b2]">
        <p>{error}</p>
        <button type="button" onClick={() => void load()} className="mt-3 rounded-lg border border-white/20 px-3 py-2 text-xs font-bold text-white">
          Retry
        </button>
      </div>
    );
  }

  if (!intelligence) return null;

  const summaryCards = [
    ['Cases analysed', intelligence.summary.totalCasesAnalyzed, 'text-white'],
    ['Active alerts', intelligence.summary.activeAlerts, 'text-[#7cc4ff]'],
    ['Critical issues', intelligence.summary.criticalIssues, 'text-[#ff8f8c]'],
    ['Resolved issues', intelligence.summary.resolvedIssues, 'text-[#62D84E]'],
    ['Human attention', intelligence.summary.casesRequiringHumanAttention, 'text-[#ffc368]'],
  ] as const;

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-3 rounded-2xl border border-[#7cc4ff]/20 bg-[#043344]/95 p-5 sm:flex-row sm:items-center sm:justify-between sn-card-shadow">
        <div>
          <h2 className="font-display font-bold text-white">Analyse existing cases</h2>
          <p className="mt-1 text-xs text-[#9ec5d1]">
            Runs the existing evidence-based detectors. Unchanged completed analyses are reused, not duplicated.
          </p>
        </div>
        <button
          type="button"
          disabled={backfillLoading}
          onClick={() => void analyzeExistingCases()}
          className="shrink-0 rounded-xl bg-[#62D84E] px-4 py-2.5 text-xs font-extrabold text-[#002B3A] disabled:cursor-wait disabled:opacity-60"
        >
          {backfillLoading ? 'Analysing cases…' : 'Analyse existing cases'}
        </button>
        {backfillLoading && (
          <p role="status" className="text-xs text-[#b6d0da]">The analysis service is processing current case records.</p>
        )}
        {backfillError && (
          <p role="alert" className="text-xs text-[#ffb5b2]">{backfillError}</p>
        )}
        {backfillResult && (
          <p
            role={backfillResult.failed > 0 ? 'alert' : 'status'}
            className={`text-xs ${backfillResult.failed > 0 ? 'text-[#ffb5b2]' : 'text-[#62D84E]'}`}
          >
            {backfillResult.analyzed} analysed; {backfillResult.alreadyAnalyzed} unchanged result(s) reused;
            {' '}{backfillResult.alreadyRunning} already running; {backfillResult.failed} failed.
            {backfillResult.errors.length > 0 && ` ${backfillResult.errors.join(' ')}`}
          </p>
        )}
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {summaryCards.map(([label, value, color]) => (
          <div key={label} className="rounded-2xl border border-white/15 bg-[#043344]/95 p-4 sn-card-shadow">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#9ec5d1]">{label}</p>
            <p className={`mt-2 font-display text-3xl font-extrabold ${color}`}>{value}</p>
          </div>
        ))}
      </section>

      <section className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {intelligence.categories.map((item) => (
          <article key={item.category} className="rounded-2xl border border-white/15 bg-[#043344]/95 p-5 sn-card-shadow space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display font-bold text-white">{item.category}</h3>
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-bold text-white">{item.count}</span>
            </div>
            <span className="inline-block rounded-full border border-white/10 bg-[#002633] px-2.5 py-1 text-[10px] font-bold uppercase text-[#ffc368]">
              {severityLabel(item.severity)}
            </span>
            <p className="text-xs text-[#b6d0da] leading-relaxed">{item.explanation}</p>
            <p className="text-xs text-[#9ec5d1]"><Building2 className="mr-1 inline h-3.5 w-3.5" />{item.departments.join(', ') || 'Not specified'}</p>
            <p className="text-xs text-[#62D84E]">{item.recommendation}</p>
          </article>
        ))}
      </section>

      <section className="rounded-2xl border border-white/15 bg-[#043344]/95 p-5 sm:p-6 sn-card-shadow space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-white">AI Insights</h2>
            <p className="text-xs text-[#9ec5d1]">Organisation-wide findings from persisted case analyses</p>
          </div>
          <button type="button" onClick={() => void load()} className="flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/10">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <label className="relative sm:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9ec5d1]" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search case or finding" className="w-full rounded-xl border border-white/15 bg-[#002633] py-2.5 pl-9 pr-3 text-sm text-white" />
          </label>
          {([
            ['Severity', severity, setSeverity, ['ALL', 'Critical', 'High', 'Medium', 'Low']],
            ['Department', department, setDepartment, ['ALL', ...departments]],
            ['Category', category, setCategory, ['ALL', ...intelligence.categories.map((item) => item.category)]],
            ['Status', status, setStatus, ['ALL', 'Open', 'Resolved']],
          ] as Array<[string, string, React.Dispatch<React.SetStateAction<string>>, string[]]>).map(([label, value, setter, options]) => (
            <label key={label} className="text-[10px] font-bold uppercase text-[#9ec5d1]">
              {label}
              <select value={value} onChange={(event) => setter(event.target.value)} className="mt-1 block w-full rounded-xl border border-white/15 bg-[#002633] px-3 py-2 text-xs text-white">
                {options.map((option) => (
                  <option key={option} value={option}>
                    {option === 'ALL' ? `All ${label}` : option}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead><tr className="border-b border-white/10 text-[11px] uppercase text-[#9ec5d1]"><th className="py-3">Case</th><th>Detection</th><th>Severity</th><th>Department</th><th>Status</th><th className="text-right">Action</th></tr></thead>
            <tbody className="divide-y divide-white/10">
              {filteredAlerts.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-xs text-[#9ec5d1]">No AI insights match these filters.</td></tr>
              ) : filteredAlerts.map((alert) => (
                <tr key={alert.id} className="hover:bg-white/[0.03]">
                  <td className="py-3 pr-3"><button type="button" onClick={() => setSelected(alert)} className="font-bold text-[#7cc4ff] hover:underline">{alert.caseId}</button></td>
                  <td className="py-3 pr-3 text-white">{alert.category}</td>
                  <td className="py-3 pr-3"><span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${alert.severity === 'high' ? 'bg-[#D9534F]/20 text-[#ffb5b2]' : alert.severity === 'medium' ? 'bg-[#E89B32]/20 text-[#ffc368]' : 'bg-white/10 text-[#b6d0da]'}`}>{severityLabel(alert.severity)}</span></td>
                  <td className="py-3 pr-3 text-[#b6d0da]">{alert.departments.join(', ') || alert.currentDepartment || 'Not specified'}</td>
                  <td className="py-3 pr-3"><span className={`text-xs font-bold ${alert.resolutionStatus === 'resolved' ? 'text-[#62D84E]' : 'text-[#ffc368]'}`}>{alert.resolutionStatus === 'resolved' ? 'Resolved' : 'Open'}</span></td>
                  <td className="py-3 text-right"><button type="button" onClick={() => setSelected(alert)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/10"><Eye className="h-3.5 w-3.5" /> Details</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selected && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#001923]/80 p-4" role="dialog" aria-modal="true">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/15 bg-[#043344] p-5 sm:p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#62D84E]">{selected.category}</p><h2 className="mt-1 font-display text-xl font-bold text-white">{selected.title}</h2><p className="mt-1 text-xs text-[#9ec5d1]">Case {selected.caseId} · {selected.currentDepartment || 'Department not specified'}</p></div>
              <button type="button" onClick={() => setSelected(null)} className="rounded-lg px-2 py-1 text-lg text-[#b6d0da] hover:text-white" aria-label="Close">×</button>
            </div>
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#002633] p-4"><h3 className="text-xs font-bold uppercase text-[#9ec5d1]">Explanation</h3><p className="mt-2 text-sm text-[#b6d0da]">{selected.explanation}</p></div>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-white/10 bg-[#002633] p-4"><h3 className="text-xs font-bold uppercase text-[#9ec5d1]">Supporting evidence</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[#b6d0da]">{selected.evidence.map((item, index) => <li key={index}>{item.entityType} {item.entityId}: {item.field} = {item.value === null ? 'not set' : String(item.value)}</li>)}</ul></div>
                <div className="rounded-xl border border-white/10 bg-[#002633] p-4"><h3 className="text-xs font-bold uppercase text-[#9ec5d1]">Recommended actions</h3><div className="mt-2 space-y-2">{selected.recommendations.map((item) => <p key={item.id} className="text-xs text-[#62D84E]">{item.suggestedAction}</p>)}</div></div>
              </div>
              {selected.resolutionStatus === 'open' && (
                <div className="flex flex-wrap gap-2 border-t border-white/10 pt-4">
                  <button type="button" disabled={reviewing} onClick={() => void review('accepted')} className="flex items-center gap-2 rounded-lg bg-[#62D84E] px-3 py-2 text-xs font-bold text-[#002B3A] disabled:opacity-50"><CheckCircle2 className="h-3.5 w-3.5" /> Mark reviewed / resolved</button>
                  <button type="button" disabled={reviewing} onClick={() => void review('deferred')} className="rounded-lg border border-[#ffc368]/40 px-3 py-2 text-xs font-bold text-[#ffc368] disabled:opacity-50">Keep under review</button>
                  <button type="button" disabled={reviewing} onClick={() => void review('dismissed')} className="rounded-lg border border-white/20 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Dismiss</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
