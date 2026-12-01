import { useCallback, useEffect, useState } from 'react';
import {
  fetchSimulationState,
  resetSimulationState,
  updateSimulationState,
} from '../services/apiClient';
import type { SimulationState, SupplierSimulationConfig } from '../types/hotel';

const DEFAULT_SIMULATION: SimulationState = {
  supplierA: { mode: 'normal', delayMs: 0, failCountBeforeSuccess: 2 },
  supplierB: { mode: 'normal', delayMs: 0, failCountBeforeSuccess: 2 },
};

export function useSupplierSimulation() {
  const [simulation, setSimulation] = useState<SimulationState>(DEFAULT_SIMULATION);
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setSyncError(null);
    try {
      const next = await fetchSimulationState();
      setSimulation(next);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to reach backend simulator');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const applyUpdate = useCallback(
    async (update: {
      supplierA?: SupplierSimulationConfig;
      supplierB?: SupplierSimulationConfig;
    }) => {
      setLoading(true);
      setSyncError(null);
      try {
        const next = await updateSimulationState(update);
        setSimulation(next);
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Failed to update supplier simulation');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const resetAll = useCallback(async () => {
    setLoading(true);
    setSyncError(null);
    try {
      const next = await resetSimulationState();
      setSimulation(next);
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Failed to reset supplier simulation');
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    simulation,
    loading,
    syncError,
    refresh,
    applyUpdate,
    resetAll,
  };
}
