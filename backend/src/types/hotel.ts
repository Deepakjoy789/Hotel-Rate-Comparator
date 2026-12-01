export type SupplierName = 'SupplierA' | 'SupplierB';

export interface HotelOffer {
  hotelId: string;
  name: string;
  price: number;
  currency?: string;
  rating?: number;
  roomType?: string;
}

export type SupplierSimulationMode =
  | 'normal'
  | 'delay'
  | 'timeout'
  | 'empty'
  | 'error'
  | 'flaky';

export interface SupplierSimulationConfig {
  mode: SupplierSimulationMode;
  delayMs: number;
  failCountBeforeSuccess: number;
}

export interface SupplierSimulationOverride {
  mode?: SupplierSimulationMode;
  delayMs?: number;
  failCountBeforeSuccess?: number;
}

export interface SupplierSearchRequest {
  city: string;
  checkIn: string;
  checkOut: string;
  searchId?: string;
  simulation?: SupplierSimulationOverride;
}

export interface SupplierSearchResponse {
  supplier: SupplierName;
  city: string;
  checkIn: string;
  checkOut: string;
  hotels: HotelOffer[];
  attempt?: number;
}

export type SupplierOutcomeStatus =
  | 'success'
  | 'empty'
  | 'failed'
  | 'timed_out'
  | 'cancelled';

export interface SupplierOutcome {
  supplier: SupplierName;
  status: SupplierOutcomeStatus;
  hotels: HotelOffer[];
  cheapestHotel: HotelOffer | null;
  durationMs: number;
  errorMessage?: string;
}

export type SearchStatus =
  | 'COMPLETED'
  | 'NO_HOTELS_FOUND'
  | 'FAILED'
  | 'CANCELLED'
  | 'RUNNING';

export interface HotelSearchInput {
  city: string;
  checkIn: string;
  checkOut: string;
  searchId?: string;
  supplierDeadlineMs?: number;
  simulationOverrides?: {
    supplierA?: SupplierSimulationOverride;
    supplierB?: SupplierSimulationOverride;
  };
}

export interface WorkflowProgress {
  status: SearchStatus;
  phase: string;
  supplierAStatus: SupplierOutcomeStatus | 'pending';
  supplierBStatus: SupplierOutcomeStatus | 'pending';
  startedAtMs: number;
}

export interface HotelSearchResult {
  workflowId: string;
  status: SearchStatus;
  city: string;
  checkIn: string;
  checkOut: string;
  bestHotel: HotelOffer | null;
  price: number | null;
  supplier: SupplierName | null;
  message: string;
  suppliers: {
    supplierA: SupplierOutcome;
    supplierB: SupplierOutcome;
  };
  totalDurationMs: number;
}
