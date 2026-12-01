import type {
  HotelOffer,
  HotelSearchResult,
  SupplierName,
  SupplierOutcome,
} from '../types/hotel';

/**
 * Finds the cheapest valid hotel offer from a supplier's returned list.
 * Returns null if the list is empty.
 */
export function findCheapestOffer(hotels: readonly HotelOffer[]): HotelOffer | null {
  if (hotels.length === 0) {
    return null;
  }

  let cheapest = hotels[0];
  for (let i = 1; i < hotels.length; i += 1) {
    const candidate = hotels[i];
    if (candidate.price < cheapest.price) {
      cheapest = candidate;
    }
  }
  return cheapest;
}

export interface BuildSearchResultParams {
  workflowId: string;
  city: string;
  checkIn: string;
  checkOut: string;
  supplierA: SupplierOutcome;
  supplierB: SupplierOutcome;
  totalDurationMs: number;
}

/**
 * Pure, deterministic rate comparison and result builder.
 * - Selects the cheapest available offer across SupplierA and SupplierB.
 * - On equal prices, deterministically chooses SupplierA.
 * - Handles partial failures, partial empty responses, all-empty, and all-failed states.
 */
export function buildHotelSearchResult(params: BuildSearchResultParams): HotelSearchResult {
  const { workflowId, city, checkIn, checkOut, supplierA, supplierB, totalDurationMs } = params;

  const offerA = supplierA.status === 'success' ? supplierA.cheapestHotel : null;
  const offerB = supplierB.status === 'success' ? supplierB.cheapestHotel : null;

  if (offerA !== null && offerB !== null) {
    // Deterministic tie-breaker: SupplierA wins when prices are equal (<=).
    const winner: { supplier: SupplierName; hotel: HotelOffer } =
      offerA.price <= offerB.price
        ? { supplier: 'SupplierA', hotel: offerA }
        : { supplier: 'SupplierB', hotel: offerB };

    return {
      workflowId,
      status: 'COMPLETED',
      city,
      checkIn,
      checkOut,
      bestHotel: winner.hotel,
      price: winner.hotel.price,
      supplier: winner.supplier,
      message:
        offerA.price === offerB.price
          ? `Found matching lowest rate ($${winner.hotel.price}); deterministically selected SupplierA`
          : `Best rate found via ${winner.supplier}`,
      suppliers: { supplierA, supplierB },
      totalDurationMs,
    };
  }

  if (offerA !== null) {
    return {
      workflowId,
      status: 'COMPLETED',
      city,
      checkIn,
      checkOut,
      bestHotel: offerA,
      price: offerA.price,
      supplier: 'SupplierA',
      message: `Best rate found via SupplierA (SupplierB status: ${supplierB.status})`,
      suppliers: { supplierA, supplierB },
      totalDurationMs,
    };
  }

  if (offerB !== null) {
    return {
      workflowId,
      status: 'COMPLETED',
      city,
      checkIn,
      checkOut,
      bestHotel: offerB,
      price: offerB.price,
      supplier: 'SupplierB',
      message: `Best rate found via SupplierB (SupplierA status: ${supplierA.status})`,
      suppliers: { supplierA, supplierB },
      totalDurationMs,
    };
  }

  const bothEmpty = supplierA.status === 'empty' && supplierB.status === 'empty';
  if (bothEmpty) {
    return {
      workflowId,
      status: 'NO_HOTELS_FOUND',
      city,
      checkIn,
      checkOut,
      bestHotel: null,
      price: null,
      supplier: null,
      message: 'No hotels found',
      suppliers: { supplierA, supplierB },
      totalDurationMs,
    };
  }

  const anyFailedOrTimedOut =
    supplierA.status === 'failed' ||
    supplierA.status === 'timed_out' ||
    supplierB.status === 'failed' ||
    supplierB.status === 'timed_out';

  if (anyFailedOrTimedOut) {
    return {
      workflowId,
      status: 'FAILED',
      city,
      checkIn,
      checkOut,
      bestHotel: null,
      price: null,
      supplier: null,
      message: 'Unable to retrieve hotel rates: suppliers failed or exceeded the response deadline',
      suppliers: { supplierA, supplierB },
      totalDurationMs,
    };
  }

  return {
    workflowId,
    status: 'NO_HOTELS_FOUND',
    city,
    checkIn,
    checkOut,
    bestHotel: null,
    price: null,
    supplier: null,
    message: 'No hotels found',
    suppliers: { supplierA, supplierB },
    totalDurationMs,
  };
}
