import React from 'react';

export const Header: React.FC = () => {
  return (
    <header className="app-header">
      <div className="app-header__inner">
        <div className="brand">
          <div className="brand__mark" aria-hidden="true">
            SP
          </div>
          <div>
            <h1 className="brand__title">StayPulse</h1>
            <p className="brand__subtitle">Real-Time Hotel Rate Comparator · Temporal Workflow Engine</p>
          </div>
        </div>
        <div className="header-meta" aria-label="Architecture metadata">
          <span className="pill pill--neutral">Parallel Suppliers (A + B)</span>
          <span className="pill pill--accent">5s Deadline SLA</span>
        </div>
      </div>
    </header>
  );
};
