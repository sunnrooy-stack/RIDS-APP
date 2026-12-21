import React from 'react';

export function StatusBadge({ status }: { status: string }) {
  const s = (status ?? '').toUpperCase();
  let cls =
    'bg-white/[0.06] text-rids-softWhite/80 border-rids-glassBorder';

  if (
    [
      'APPROVED',
      'ACTIVE',
      'COMPLETED',
      'TRIP_COMPLETED',
      'CAPTURED',
      'RESOLVED',
      'ONLINE',
      'SUCCESS',
    ].includes(s)
  ) {
    cls =
      'bg-rids-blue/15 text-rids-blue border-rids-blue/45 shadow-[0_0_14px_rgba(0,194,255,0.2)]';
  } else if (
    [
      'PENDING',
      'UNDER_REVIEW',
      'SEARCHING_FOR_DRIVER',
      'DRIVER_ASSIGNED',
      'AWAITING_SECOND_APPROVAL',
      'EXPIRING',
      'REFUND_PENDING',
      'IN_PROGRESS',
    ].includes(s)
  ) {
    cls =
      'bg-white/[0.08] text-rids-softWhite border-rids-blue/30 shadow-[0_0_12px_rgba(0,194,255,0.12)]';
  } else if (
    [
      'REJECTED',
      'EXPIRED',
      'SUSPENDED',
      'FAILED',
      'TRIP_CANCELLED',
      'CANCELLED',
      'ESCALATED',
      'BLOCKED',
      'LOCKED',
      'OPEN',
    ].includes(s)
  ) {
    cls =
      'bg-rids-crimson/20 text-rids-softWhite border-rids-crimson/60 shadow-[0_0_14px_rgba(225,29,58,0.28)]';
  }

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border backdrop-blur-md ${cls}`}
    >
      {s.replaceAll('_', ' ')}
    </span>
  );
}
