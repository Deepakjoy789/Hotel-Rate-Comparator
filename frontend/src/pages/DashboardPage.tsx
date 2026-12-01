import React from 'react';
import { ComparisonResults } from '../components/ComparisonResults';
import { DeveloperPanel } from '../components/DeveloperPanel';
import { Header } from '../components/Header';
import { SearchForm } from '../components/SearchForm';
import { SearchProgressBanner } from '../components/SearchProgressBanner';
import { useHotelSearch } from '../hooks/useHotelSearch';
import { useSupplierSimulation } from '../hooks/useSupplierSimulation';

export const DashboardPage: React.FC = () => {
  const {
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
  } = useHotelSearch();

  const {
    simulation,
    loading: simLoading,
    syncError: simError,
    applyUpdate,
    resetAll,
  } = useSupplierSimulation();

  return (
    <div className="app-shell">
      <Header />
      <main className="main-content">
        <SearchForm isSearching={isSearching} onSearch={(values) => void runSearch(values)} />

        <SearchProgressBanner
          isSearching={isSearching}
          isCancelling={isCancelling}
          workflowId={activeWorkflowId}
          progress={progress}
          elapsedMs={elapsedMs}
          onCancel={() => void cancelSearch()}
        />

        <ComparisonResults
          result={result}
          error={error}
          cancelledMessage={cancelledMessage}
        />

        <DeveloperPanel
          simulation={simulation}
          loading={simLoading}
          syncError={simError}
          onUpdate={applyUpdate}
          onReset={resetAll}
        />
      </main>
    </div>
  );
};
