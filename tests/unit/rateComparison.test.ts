import {
  buildHotelSearchResult,
  findCheapestOffer,
} from '../../backend/src/services/rateComparison';
import type { HotelOffer, SupplierOutcome } from '../../backend/src/types/hotel';

function makeOffer(hotelId: string, name: string, price: number): HotelOffer {
  return { hotelId, name, price, currency: 'USD' };
}

function makeOutcome(
  supplier: 'SupplierA' | 'SupplierB',
  status: SupplierOutcome['status'],
  hotels: HotelOffer[] = [],
  errorMessage?: string
): SupplierOutcome {
  return {
    supplier,
    status,
    hotels,
    cheapestHotel: findCheapestOffer(hotels),
    durationMs: 42,
    ...(errorMessage ? { errorMessage } : {}),
  };
}

describe('rateComparison unit tests', () => {
  const baseParams = {
    workflowId: 'wf-test-1',
    city: 'Bangalore',
    checkIn: '2026-12-10',
    checkOut: '2026-12-12',
    totalDurationMs: 120,
  };

  test('Scenario 1: Supplier A cheaper -> selects Supplier A', () => {
    const supplierA = makeOutcome('SupplierA', 'success', [
      makeOffer('a1', 'Leela Palace', 110),
      makeOffer('a2', 'Taj West End', 160),
    ]);
    const supplierB = makeOutcome('SupplierB', 'success', [
      makeOffer('b1', 'ITC Gardenia', 135),
    ]);

    const result = buildHotelSearchResult({ ...baseParams, supplierA, supplierB });
    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierA');
    expect(result.price).toBe(110);
    expect(result.bestHotel?.hotelId).toBe('a1');
  });

  test('Scenario 2: Supplier B cheaper -> selects Supplier B', () => {
    const supplierA = makeOutcome('SupplierA', 'success', [
      makeOffer('a1', 'Leela Palace', 145),
    ]);
    const supplierB = makeOutcome('SupplierB', 'success', [
      makeOffer('b1', 'ITC Gardenia', 109),
      makeOffer('b2', 'Oberoi', 174),
    ]);

    const result = buildHotelSearchResult({ ...baseParams, supplierA, supplierB });
    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierB');
    expect(result.price).toBe(109);
    expect(result.bestHotel?.hotelId).toBe('b1');
  });

  test('Scenario 3: Equal prices -> deterministically chooses Supplier A', () => {
    const supplierA = makeOutcome('SupplierA', 'success', [
      makeOffer('a1', 'Hotel Alpha', 125),
    ]);
    const supplierB = makeOutcome('SupplierB', 'success', [
      makeOffer('b1', 'Hotel Beta', 125),
    ]);

    const result = buildHotelSearchResult({ ...baseParams, supplierA, supplierB });
    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierA');
    expect(result.price).toBe(125);
    expect(result.bestHotel?.hotelId).toBe('a1');
  });

  test('Scenario 4: Supplier A fails, B succeeds -> returns B result', () => {
    const supplierA = makeOutcome('SupplierA', 'failed', [], 'HTTP 500');
    const supplierB = makeOutcome('SupplierB', 'success', [
      makeOffer('b1', 'ITC Gardenia', 130),
    ]);

    const result = buildHotelSearchResult({ ...baseParams, supplierA, supplierB });
    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierB');
    expect(result.price).toBe(130);
    expect(result.suppliers.supplierA.status).toBe('failed');
  });

  test('Scenario 5: Both suppliers fail -> returns structured FAILED error', () => {
    const supplierA = makeOutcome('SupplierA', 'failed', [], 'HTTP 500');
    const supplierB = makeOutcome('SupplierB', 'failed', [], 'HTTP 500');

    const result = buildHotelSearchResult({ ...baseParams, supplierA, supplierB });
    expect(result.status).toBe('FAILED');
    expect(result.bestHotel).toBeNull();
    expect(result.price).toBeNull();
    expect(result.supplier).toBeNull();
    expect(result.message).toMatch(/failed/i);
  });

  test('Scenario 6: One supplier returns empty -> uses available result', () => {
    const supplierA = makeOutcome('SupplierA', 'empty', []);
    const supplierB = makeOutcome('SupplierB', 'success', [
      makeOffer('b1', 'ITC Gardenia', 140),
    ]);

    const result = buildHotelSearchResult({ ...baseParams, supplierA, supplierB });
    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierB');
    expect(result.price).toBe(140);
  });

  test('Scenario 7: Both suppliers return empty -> returns "No hotels found"', () => {
    const supplierA = makeOutcome('SupplierA', 'empty', []);
    const supplierB = makeOutcome('SupplierB', 'empty', []);

    const result = buildHotelSearchResult({ ...baseParams, supplierA, supplierB });
    expect(result.status).toBe('NO_HOTELS_FOUND');
    expect(result.bestHotel).toBeNull();
    expect(result.price).toBeNull();
    expect(result.supplier).toBeNull();
    expect(result.message).toBe('No hotels found');
  });
});
