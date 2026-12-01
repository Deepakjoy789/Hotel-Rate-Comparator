import type {
  SearchExecutionStatus,
  SearchFormValues,
  SimulationState,
  SupplierSimulationConfig,
} from '../types/hotel';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json().catch(() => null)) as
    | T
    | { error?: { code?: string; message?: string } }
    | null;

  if (!response.ok) {
    const errObj =
      payload && typeof payload === 'object' && 'error' in payload ? payload.error : undefined;
    throw new ApiClientError(
      response.status,
      errObj?.code ?? 'API_ERROR',
      errObj?.message ?? `Request failed with status ${response.status}`
    );
  }

  return payload as T;
}

export async function startHotelSearch(
  values: SearchFormValues
): Promise<{ workflowId: string; status: 'RUNNING' }> {
  const response = await fetch(`${API_BASE_URL}/api/search-hotels/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(values),
  });
  return parseJsonResponse<{ workflowId: string; status: 'RUNNING' }>(response);
}

export async function getHotelSearchStatus(workflowId: string): Promise<SearchExecutionStatus> {
  const response = await fetch(`${API_BASE_URL}/api/search-hotels/${encodeURIComponent(workflowId)}`);
  return parseJsonResponse<SearchExecutionStatus>(response);
}

export async function cancelHotelSearch(
  workflowId: string
): Promise<{ workflowId: string; status: 'CANCELLED'; message: string }> {
  const response = await fetch(
    `${API_BASE_URL}/api/search-hotels/${encodeURIComponent(workflowId)}/cancel`,
    { method: 'POST' }
  );
  return parseJsonResponse<{ workflowId: string; status: 'CANCELLED'; message: string }>(response);
}

export async function fetchSimulationState(): Promise<SimulationState> {
  const response = await fetch(`${API_BASE_URL}/api/simulation`);
  return parseJsonResponse<SimulationState>(response);
}

export async function updateSimulationState(update: {
  supplierA?: SupplierSimulationConfig;
  supplierB?: SupplierSimulationConfig;
}): Promise<SimulationState> {
  const response = await fetch(`${API_BASE_URL}/api/simulation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  });
  return parseJsonResponse<SimulationState>(response);
}

export async function resetSimulationState(): Promise<SimulationState> {
  const response = await fetch(`${API_BASE_URL}/api/simulation/reset`, {
    method: 'POST',
  });
  return parseJsonResponse<SimulationState>(response);
}
