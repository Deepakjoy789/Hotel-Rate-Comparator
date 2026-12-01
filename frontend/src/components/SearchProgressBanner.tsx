import React from 'react';
import type { SupplierOutcomeStatus, WorkflowProgress } from '../types/hotel';

interface SearchProgressBannerProps {
  isSearching: boolean;
  isCancelling: boolean;
  workflowId: string | null;
  progress: WorkflowProgress | null;
  elapsedMs: number;
  onCancel: () => void;
}

function formatStatusLabel(status: SupplierOutcomeStatus | 'pending'): string {
  switch (status) {
    case 'pending':
      return 'Querying...';
    case 'success':
      return 'Responded';
    case 'empty':
      return 'Empty';
    case 'timed_out':
      return 'Timed out';
    case 'cancelled':
      return 'Cancelled';
    case 'failed':
      return 'Failed';
  }
}

export const SearchProgressBanner: React.FC<SearchProgressBannerProps> = ({
  isSearching,
  isCancelling,
  workflowId,
  progress,
  elapsedMs,
  onCancel,
}) => {
  if (!isSearching) {
    return null;
  }

  const deadlineProgressPct = Math.min(100, Math.round((elapsedMs / 5000) * 100));

  return (
    <section className="card progress-card" aria-live="polite" aria-label="Search workflow progress">
      <div className="progress-card__top">
        <div className="progress-card__info">
          <span className="spinner" aria-hidden="true" />
          <div>
            <h3 className="progress-card__title">
              {progress?.phase ?? 'Dispatching parallel Temporal workflow...'}
            </h3>
            <p className="progress-card__meta">
              Workflow ID: <code>{workflowId ?? 'initializing...'}</code> · Elapsed:{' '}
              <strong>{(elapsedMs / 1000).toFixed(1)}s</strong> / 5.0s SLA
            </p>
          </div>
        </div>

        <button
          type="button"
          className="btn btn--danger"
          onClick={onCancel}
          disabled={!workflowId || isCancelling}
        >
          {isCancelling ? 'Cancelling...' : 'Cancel Search'}
        </button>
      </div>

      <div className="progress-bar" role="progressbar" aria-valuenow={deadlineProgressPct} aria-valuemin={0} aria-valuemax={100}>
        <div className="progress-bar__fill" style={{ width: `${deadlineProgressPct}%` }} />
      </div>

      <div className="progress-suppliers">
        <span className={`status-badge status-badge--${progress?.supplierAStatus ?? 'pending'}`}>
          Supplier A: {formatStatusLabel(progress?.supplierAStatus ?? 'pending')}
        </span>
        <span className={`status-badge status-badge--${progress?.supplierBStatus ?? 'pending'}`}>
          Supplier B: {formatStatusLabel(progress?.supplierBStatus ?? 'pending')}
        </span>
      </div>
    </section>
  );
};
