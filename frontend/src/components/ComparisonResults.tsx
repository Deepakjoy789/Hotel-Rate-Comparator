import React from 'react';
import type { HotelSearchResult, SupplierOutcome, SupplierOutcomeStatus } from '../types/hotel';

interface ComparisonResultsProps {
  result: HotelSearchResult | null;
  error: string | null;
  cancelledMessage: string | null;
}

function getStatusBadgeClass(status: SupplierOutcomeStatus): string {
  switch (status) {
    case 'success':
      return 'status-badge--success';
    case 'empty':
      return 'status-badge--empty';
    case 'timed_out':
      return 'status-badge--timed_out';
    case 'cancelled':
      return 'status-badge--cancelled';
    case 'failed':
      return 'status-badge--failed';
  }
}

function formatOutcomeStatus(status: SupplierOutcomeStatus): string {
  switch (status) {
    case 'success':
      return 'Available';
    case 'empty':
      return 'No Inventory';
    case 'timed_out':
      return 'Cancelled (>5s SLA)';
    case 'cancelled':
      return 'Cancelled';
    case 'failed':
      return 'Error';
  }
}

function computeSavings(result: HotelSearchResult): number | null {
  const a = result.suppliers.supplierA.cheapestHotel?.price;
  const b = result.suppliers.supplierB.cheapestHotel?.price;
  if (a === undefined || b === undefined) {
    return null;
  }
  const diff = Math.abs(a - b);
  return diff > 0 ? diff : null;
}

interface SupplierColumnProps {
  outcome: SupplierOutcome;
  isWinner: boolean;
}

const SupplierColumn: React.FC<SupplierColumnProps> = ({ outcome, isWinner }) => {
  return (
    <article className={`card supplier-card ${isWinner ? 'supplier-card--winner' : ''}`}>
      <div className="supplier-card__header">
        <div>
          <h4 className="supplier-card__title">
            {outcome.supplier === 'SupplierA' ? 'Supplier A' : 'Supplier B'}
          </h4>
          <p className="supplier-card__latency">Response time: {outcome.durationMs} ms</p>
        </div>
        <div className="supplier-card__badges">
          {isWinner && <span className="pill pill--winner">Best Rate</span>}
          <span className={`status-badge ${getStatusBadgeClass(outcome.status)}`}>
            {formatOutcomeStatus(outcome.status)}
          </span>
        </div>
      </div>

      {outcome.errorMessage && (
        <div className="supplier-card__notice" role="status">
          {outcome.errorMessage}
        </div>
      )}

      {outcome.hotels.length > 0 ? (
        <ul className="offer-list">
          {outcome.hotels.map((hotel) => {
            const isCheapest = outcome.cheapestHotel?.hotelId === hotel.hotelId;
            return (
              <li
                key={hotel.hotelId}
                className={`offer-item ${isCheapest ? 'offer-item--cheapest' : ''}`}
              >
                <div>
                  <div className="offer-item__name">{hotel.name}</div>
                  <div className="offer-item__meta">
                    {hotel.roomType ?? 'Standard Room'}
                    {hotel.rating ? ` · ★ ${hotel.rating.toFixed(1)}` : ''}
                  </div>
                </div>
                <div className="offer-item__price">
                  ${hotel.price}
                  <span className="offer-item__unit">/night</span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        !outcome.errorMessage && (
          <p className="supplier-card__empty">Zero hotel offers returned by this supplier.</p>
        )
      )}
    </article>
  );
};

export const ComparisonResults: React.FC<ComparisonResultsProps> = ({
  result,
  error,
  cancelledMessage,
}) => {
  if (error) {
    return (
      <section className="card state-card state-card--error" role="alert">
        <h3 className="state-card__title">Search Request Failed</h3>
        <p className="state-card__message">{error}</p>
      </section>
    );
  }

  if (cancelledMessage) {
    return (
      <section className="card state-card state-card--cancelled" role="status">
        <h3 className="state-card__title">Search Cancelled</h3>
        <p className="state-card__message">
          {cancelledMessage}. Temporal stopped the workflow and aborted pending supplier requests.
        </p>
      </section>
    );
  }

  if (!result) {
    return null;
  }

  const savings = computeSavings(result);

  return (
    <section className="results-section" aria-label="Hotel rate comparison results">
      {result.status === 'COMPLETED' && result.bestHotel && result.supplier && (
        <article className="card winner-card">
          <div className="winner-card__header">
            <div>
              <span className="pill pill--winner">Cheapest Available Option</span>
              <h3 className="winner-card__hotel">{result.bestHotel.name}</h3>
              <p className="winner-card__meta">
                {result.city} · {result.checkIn} to {result.checkOut} · Supplied by{' '}
                <strong>{result.supplier}</strong>
              </p>
            </div>
            <div className="winner-card__pricing">
              <div className="winner-card__price">${result.price}</div>
              <div className="winner-card__unit">per night ({result.bestHotel.currency ?? 'USD'})</div>
              {savings !== null && (
                <div className="winner-card__savings">Saves ${savings}/night vs. competing supplier</div>
              )}
            </div>
          </div>

          <div className="winner-card__footer">
            <span>{result.message}</span>
            <span>
              Workflow <code>{result.workflowId}</code> completed in{' '}
              <strong>{result.totalDurationMs} ms</strong>
            </span>
          </div>
        </article>
      )}

      {result.status === 'NO_HOTELS_FOUND' && (
        <article className="card state-card state-card--empty" role="status">
          <h3 className="state-card__title">No hotels found</h3>
          <p className="state-card__message">
            Both Supplier A and Supplier B returned empty availability for {result.city} ({result.checkIn} to{' '}
            {result.checkOut}).
          </p>
          <p className="state-card__meta">
            Workflow <code>{result.workflowId}</code> · {result.totalDurationMs} ms
          </p>
        </article>
      )}

      {result.status === 'FAILED' && (
        <article className="card state-card state-card--error" role="alert">
          <h3 className="state-card__title">All Suppliers Unavailable</h3>
          <p className="state-card__message">{result.message}</p>
          <p className="state-card__meta">
            Workflow <code>{result.workflowId}</code> · {result.totalDurationMs} ms
          </p>
        </article>
      )}

      <div className="comparison-grid">
        <SupplierColumn
          outcome={result.suppliers.supplierA}
          isWinner={result.supplier === 'SupplierA'}
        />
        <SupplierColumn
          outcome={result.suppliers.supplierB}
          isWinner={result.supplier === 'SupplierB'}
        />
      </div>
    </section>
  );
};
