import React from 'react';
import { Check, CircleDot } from 'lucide-react';
import { CaseTimelineStep } from '../types';

interface CaseTimelineProps {
  steps: CaseTimelineStep[];
  compact?: boolean;
}

export const CaseTimeline: React.FC<CaseTimelineProps> = ({ steps, compact = false }) => {
  const firstPendingIdx = steps.findIndex((s) => !s.completed);

  return (
    <div className="space-y-0">
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        const isCurrent = index === firstPendingIdx;

        return (
          <div
            key={`${step.stage}-${step.timestamp ?? index}-${index}`}
            className="relative flex gap-3 pb-4 last:pb-0"
          >
            {!isLast && (
              <div
                className={`absolute left-3.5 top-7 bottom-0 w-0.5 ${
                  step.completed ? 'bg-[#62D84E]/70' : 'bg-white/15'
                }`}
              />
            )}
            <div
              className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                step.completed
                  ? 'border-[#62D84E] bg-[#62D84E] text-[#002B3A]'
                  : isCurrent
                    ? 'border-[#5bb3ff] bg-[#1769AA]/35 text-[#7cc4ff]'
                    : 'border-white/20 bg-white/5 text-slate-400'
              }`}
            >
              {step.completed ? (
                <Check className="h-3.5 w-3.5 stroke-[2.5]" />
              ) : isCurrent ? (
                <CircleDot className="h-3.5 w-3.5" />
              ) : (
                <span>{index + 1}</span>
              )}
            </div>
            <div className="flex-1 pt-0.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  className={`text-sm font-semibold ${
                    step.completed
                      ? 'text-white'
                      : isCurrent
                        ? 'text-[#7cc4ff]'
                        : 'text-slate-400'
                  }`}
                >
                  {step.stage}
                </p>
                {step.timestamp && (
                  <span className="text-[11px] font-medium text-[#b6d0da] bg-white/10 px-2 py-0.5 rounded">
                    {step.timestamp}
                  </span>
                )}
              </div>
              {!compact && step.detail && (
                <p className="text-xs text-[#9ec5d1] mt-0.5">{step.detail}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
