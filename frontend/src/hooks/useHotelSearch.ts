import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiClientError,
  cancelHotelSearch,
  getHotelSearchStatus,
  startHotelSearch,
} from '../services/apiClient';
import type { HotelSearchResult, SearchFormValues, WorkflowProgress } from '../types/hotel';

export interface UseHotelSearchState {
  isSearching: boolean;
  isCancelling: boolean;
  activeWorkflowId: string | null;
  progress: WorkflowProgress | null;
  result: HotelSearchResult | null;
  error: string | null;
  cancelledMessage: string | null;
  elapsedMs: number;
  runSearch: (values: SearchFormValues) => Promise<void>;
  cancelSearch: () => Promise<void>;
}

const POLL_INTERVAL_MS = 250;

export function useHotelSearch(): UseHotelSearchState {
  const [isSearching, setIsSearching] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [activeWorkflowId, setActiveWorkflowId] = useState<string | null>(null);
  const [progress, setProgress] = useState<WorkflowProgress | null>(null);
  const [result, setResult] = useState<HotelSearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelledMessage, setCancelledMessage] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  const mountedRef = useRef(true);
  const pollTimerRef = useRef<number | null>(null);
  const clockTimerRef = useRef<number | null>(null);
  const activeRunIdRef = useRef(0);

  const stopTimers = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (clockTimerRef.current !== null) {
      window.clearInterval(clockTimerRef.current);
      clockTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTimers();
    };
  }, [stopTimers]);

  const runSearch = useCallback(
    async (values: SearchFormValues) => {
      stopTimers();
      const runId = activeRunIdRef.current + 1;
      activeRunIdRef.current = runId;

      setIsSearching(true);
      setIsCancelling(false);
      setError(null);
      setCancelledMessage(null);
      setResult(null);
      setProgress(null);
      setActiveWorkflowId(null);
      setElapsedMs(0);

      const startedAt = Date.now();
      clockTimerRef.current = window.setInterval(() => {
        if (mountedRef.current && activeRunIdRef.current === runId) {
          setElapsedMs(Date.now() - startedAt);
        }
      }, 100);

      try {
        const started = await startHotelSearch(values);
        if (!mountedRef.current || activeRunIdRef.current !== runId) {
          return;
        }
        setActiveWorkflowId(started.workflowId);

        const poll = async () => {
          if (!mountedRef.current || activeRunIdRef.current !== runId) {
            return;
          }
          try {
            const statusResp = await getHotelSearchStatus(started.workflowId);
            if (!mountedRef.current || activeRunIdRef.current !== runId) {
              return;
            }

            if (statusResp.progress) {
              setProgress(statusResp.progress);
            }

            if (statusResp.status === 'RUNNING') {
              pollTimerRef.current = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
              return;
            }

            stopTimers();
            setIsSearching(false);
            setIsCancelling(false);
            setElapsedMs(Date.now() - startedAt);

            if (statusResp.status === 'CANCELLED') {
              setCancelledMessage(statusResp.message || 'Search was cancelled');
              return;
            }

            if (statusResp.result) {
              setResult(statusResp.result);
              return;
            }

            setError(statusResp.message || 'Search ended without a result');
          } catch (err) {
            if (!mountedRef.current || activeRunIdRef.current !== runId) {
              return;
            }
            stopTimers();
            setIsSearching(false);
            setIsCancelling(false);
            setError(
              err instanceof ApiClientError || err instanceof Error
                ? err.message
                : 'Failed to retrieve search status'
            );
          }
        };

        await poll();
      } catch (err) {
        if (!mountedRef.current || activeRunIdRef.current !== runId) {
          return;
        }
        stopTimers();
        setIsSearching(false);
        setIsCancelling(false);
        setError(
          err instanceof ApiClientError || err instanceof Error
            ? err.message
            : 'Unable to start hotel search'
        );
      }
    },
    [stopTimers]
  );

  const cancelSearch = useCallback(async () => {
    if (!activeWorkflowId || !isSearching || isCancelling) {
      return;
    }
    setIsCancelling(true);
    try {
      await cancelHotelSearch(activeWorkflowId);
    } catch (err) {
      if (mountedRef.current) {
        setIsCancelling(false);
        setError(err instanceof Error ? err.message : 'Failed to cancel search');
      }
    }
  }, [activeWorkflowId, isCancelling, isSearching]);

  return {
    isSearching,
    isCancelling,
    activeWorkflowId,
    progress,
    result,
    error,
    cancelledMessage,
    elapsedMs,
    runSearch,
    cancelSearch,
  };
}
