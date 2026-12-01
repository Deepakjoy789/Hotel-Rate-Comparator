import React, { useState } from 'react';
import type {
  SimulationState,
  SupplierSimulationConfig,
  SupplierSimulationMode,
} from '../types/hotel';

interface DeveloperPanelProps {
  simulation: SimulationState;
  loading: boolean;
  syncError: string | null;
  onUpdate: (update: {
    supplierA?: SupplierSimulationConfig;
    supplierB?: SupplierSimulationConfig;
  }) => Promise<void>;
  onReset: () => Promise<void>;
}

const MODE_LABELS: { value: SupplierSimulationMode; label: string }[] = [
  { value: 'normal', label: 'Normal (Fast 200 OK)' },
  { value: 'delay', label: 'Custom Delay (ms)' },
  { value: 'timeout', label: 'Slow > 5s (Triggers Cancellation)' },
  { value: 'flaky', label: 'Flaky (Fail N Times -> Retry Success)' },
  { value: 'empty', label: 'Empty Results ([])' },
  { value: 'error', label: 'Always Fail (HTTP 500)' },
];

interface SupplierControlProps {
  title: string;
  config: SupplierSimulationConfig;
  disabled: boolean;
  onChange: (next: SupplierSimulationConfig) => void;
}

const SupplierControl: React.FC<SupplierControlProps> = ({ title, config, disabled, onChange }) => {
  return (
    <div className="sim-supplier">
      <h4 className="sim-supplier__title">{title}</h4>
      <div className="sim-fields">
        <div className="form-field">
          <label className="form-label" htmlFor={`${title}-mode`}>
            Behavior Mode
          </label>
          <select
            id={`${title}-mode`}
            className="form-input"
            value={config.mode}
            disabled={disabled}
            onChange={(e) => {
              const mode = e.target.value as SupplierSimulationMode;
              onChange({
                ...config,
                mode,
                delayMs:
                  mode === 'timeout'
                    ? Math.max(config.delayMs, 7000)
                    : mode === 'delay'
                      ? Math.max(config.delayMs, 1500)
                      : 0,
              });
            }}
          >
            {MODE_LABELS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {(config.mode === 'delay' || config.mode === 'timeout') && (
          <div className="form-field">
            <label className="form-label" htmlFor={`${title}-delay`}>
              Artificial Delay (ms)
            </label>
            <input
              id={`${title}-delay`}
              type="number"
              className="form-input"
              min={0}
              max={60000}
              step={250}
              value={config.delayMs}
              disabled={disabled}
              onChange={(e) =>
                onChange({ ...config, delayMs: Math.max(0, Number(e.target.value) || 0) })
              }
            />
          </div>
        )}

        {config.mode === 'flaky' && (
          <div className="form-field">
            <label className="form-label" htmlFor={`${title}-failCount`}>
              Failures Before Success
            </label>
            <input
              id={`${title}-failCount`}
              type="number"
              className="form-input"
              min={1}
              max={5}
              value={config.failCountBeforeSuccess}
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  ...config,
                  failCountBeforeSuccess: Math.max(1, Math.min(5, Number(e.target.value) || 1)),
                })
              }
            />
          </div>
        )}
      </div>
    </div>
  );
};

export const DeveloperPanel: React.FC<DeveloperPanelProps> = ({
  simulation,
  loading,
  syncError,
  onUpdate,
  onReset,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <section className="card dev-panel" aria-labelledby="dev-panel-heading">
      <div className="dev-panel__header">
        <div>
          <div className="dev-panel__badge-row">
            <span className="pill pill--dev">Internal QA / Testing Controls</span>
            <h3 id="dev-panel-heading" className="dev-panel__title">
              Supplier Behavior Simulator
            </h3>
          </div>
          <p className="dev-panel__subtitle">
            Non-production testing controls to simulate supplier latency, retries, timeouts, and failures.
          </p>
        </div>

        <button
          type="button"
          className="btn btn--secondary"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((prev) => !prev)}
        >
          {isOpen ? 'Hide Testing Controls' : 'Open Testing Controls'}
        </button>
      </div>

      {isOpen && (
        <div className="dev-panel__body">
          <div className="preset-bar" role="group" aria-label="Quick test presets">
            <button
              type="button"
              className="chip"
              disabled={loading}
              onClick={() => void onReset()}
            >
              Normal (Both Healthy)
            </button>
            <button
              type="button"
              className="chip"
              disabled={loading}
              onClick={() =>
                void onUpdate({
                  supplierA: { mode: 'normal', delayMs: 0, failCountBeforeSuccess: 2 },
                  supplierB: { mode: 'timeout', delayMs: 7500, failCountBeforeSuccess: 2 },
                })
              }
            >
              Supplier B &gt;5s (Cancel Slow)
            </button>
            <button
              type="button"
              className="chip"
              disabled={loading}
              onClick={() =>
                void onUpdate({
                  supplierA: { mode: 'flaky', delayMs: 0, failCountBeforeSuccess: 2 },
                  supplierB: { mode: 'normal', delayMs: 0, failCountBeforeSuccess: 2 },
                })
              }
            >
              Supplier A Flaky (2 Fails → Retry OK)
            </button>
            <button
              type="button"
              className="chip"
              disabled={loading}
              onClick={() =>
                void onUpdate({
                  supplierA: { mode: 'error', delayMs: 0, failCountBeforeSuccess: 2 },
                  supplierB: { mode: 'normal', delayMs: 0, failCountBeforeSuccess: 2 },
                })
              }
            >
              Supplier A Error / B OK
            </button>
            <button
              type="button"
              className="chip"
              disabled={loading}
              onClick={() =>
                void onUpdate({
                  supplierA: { mode: 'empty', delayMs: 0, failCountBeforeSuccess: 2 },
                  supplierB: { mode: 'empty', delayMs: 0, failCountBeforeSuccess: 2 },
                })
              }
            >
              Both Empty (&ldquo;No hotels found&rdquo;)
            </button>
            <button
              type="button"
              className="chip"
              disabled={loading}
              onClick={() =>
                void onUpdate({
                  supplierA: { mode: 'error', delayMs: 0, failCountBeforeSuccess: 2 },
                  supplierB: { mode: 'error', delayMs: 0, failCountBeforeSuccess: 2 },
                })
              }
            >
              Both Fail (HTTP 500)
            </button>
          </div>

          <div className="sim-grid">
            <SupplierControl
              title="Supplier A"
              config={simulation.supplierA}
              disabled={loading}
              onChange={(next) => void onUpdate({ supplierA: next })}
            />
            <SupplierControl
              title="Supplier B"
              config={simulation.supplierB}
              disabled={loading}
              onChange={(next) => void onUpdate({ supplierB: next })}
            />
          </div>

          {syncError && (
            <div className="alert alert--warning" role="alert">
              {syncError}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
