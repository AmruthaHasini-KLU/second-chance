import React from 'react';
import { CheckCircle2, Clock, AlertTriangle, RefreshCw, ArrowRightLeft } from 'lucide-react';

interface StatusBadgeProps {
  status: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status }) => {
  const s = status.toLowerCase();

  if (
    s === 'confirmed' ||
    s === 'support confirmed' ||
    s === 'completed' ||
    s === 'accepted' ||
    s === 'acknowledged'
  ) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#62D84E]/15 text-[#62D84E] border border-[#62D84E]/30">
        <CheckCircle2 className="w-3.5 h-3.5" />
        {status}
      </span>
    );
  }

  if (s === 'missed' || s === 'overdue' || s === 'returned for clarification') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#D9534F]/20 text-[#ff8f8c] border border-[#D9534F]/35">
        <AlertTriangle className="w-3.5 h-3.5" />
        {status}
      </span>
    );
  }

  if (s === 'rescheduled' || s === 'follow-up completed') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#00B8A9]/20 text-[#5ce8dc] border border-[#00B8A9]/35">
        <RefreshCw className="w-3.5 h-3.5" />
        {status}
      </span>
    );
  }

  if (s === 'referred' || s === 'in progress') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#1769AA]/35 text-[#7cc4ff] border border-[#5bb3ff]/35">
        <ArrowRightLeft className="w-3.5 h-3.5" />
        {status}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#E89B32]/20 text-[#ffc368] border border-[#E89B32]/35">
      <Clock className="w-3.5 h-3.5" />
      {status}
    </span>
  );
};
