import request from 'supertest';
import { createApp } from '../../backend/src/app';
import { supplierAStore, supplierBStore } from '../../backend/src/suppliers';

describe('Independent Mock Supplier APIs', () => {
  const { app } = createApp();

  beforeEach(() => {
    supplierAStore.reset();
    supplierBStore.reset();
  });

  test('POST /supplierA/hotels and POST /supplierB/hotels return typed hotel offers', async () => {
    const payload = {
      city: 'Bangalore',
      checkIn: '2026-12-10',
      checkOut: '2026-12-12',
    };

    const resA = await request(app).post('/supplierA/hotels').send(payload).expect(200);
    const resB = await request(app).post('/supplierB/hotels').send(payload).expect(200);

    expect(resA.body.supplier).toBe('SupplierA');
    expect(Array.isArray(resA.body.hotels)).toBe(true);
    expect(resA.body.hotels[0]).toEqual(
      expect.objectContaining({
        hotelId: expect.any(String),
        name: expect.any(String),
        price: expect.any(Number),
      })
    );

    expect(resB.body.supplier).toBe('SupplierB');
    expect(Array.isArray(resB.body.hotels)).toBe(true);
    expect(resB.body.hotels[0]).toEqual(
      expect.objectContaining({
        hotelId: expect.any(String),
        name: expect.any(String),
        price: expect.any(Number),
      })
    );
  });

  test('independent simulation modes do not affect the other supplier', async () => {
    await request(app)
      .post('/supplierA/simulation')
      .send({ mode: 'empty', delayMs: 0, failCountBeforeSuccess: 2 })
      .expect(200);

    const payload = { city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' };
    const resA = await request(app).post('/supplierA/hotels').send(payload).expect(200);
    const resB = await request(app).post('/supplierB/hotels').send(payload).expect(200);

    expect(resA.body.hotels).toEqual([]);
    expect(resB.body.hotels.length).toBeGreaterThan(0);
  });

  test('flaky mode fails configured number of attempts before succeeding', async () => {
    await request(app)
      .post('/supplierA/simulation')
      .send({ mode: 'flaky', delayMs: 0, failCountBeforeSuccess: 2 })
      .expect(200);

    const payload = {
      city: 'Bangalore',
      checkIn: '2026-12-10',
      checkOut: '2026-12-12',
      searchId: 'flaky-check-1',
    };

    await request(app).post('/supplierA/hotels').send(payload).expect(500);
    await request(app).post('/supplierA/hotels').send(payload).expect(500);
    const res3 = await request(app).post('/supplierA/hotels').send(payload).expect(200);

    expect(res3.body.attempt).toBe(3);
    expect(res3.body.hotels.length).toBeGreaterThan(0);
  });

  test('error mode returns HTTP 500 and delay mode applies artificial latency', async () => {
    await request(app)
      .post('/supplierB/simulation')
      .send({ mode: 'error', delayMs: 0, failCountBeforeSuccess: 2 })
      .expect(200);

    await request(app)
      .post('/supplierB/hotels')
      .send({ city: 'Delhi', checkIn: '2026-12-10', checkOut: '2026-12-12' })
      .expect(500);

    await request(app)
      .post('/supplierB/simulation')
      .send({ mode: 'delay', delayMs: 120, failCountBeforeSuccess: 2 })
      .expect(200);

    const startedAt = Date.now();
    await request(app)
      .post('/supplierB/hotels')
      .send({ city: 'Delhi', checkIn: '2026-12-10', checkOut: '2026-12-12' })
      .expect(200);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(100);
  });

  test('rejects invalid dates with HTTP 400', async () => {
    const res = await request(app)
      .post('/supplierA/hotels')
      .send({ city: 'Mumbai', checkIn: '2026-12-12', checkOut: '2026-12-10' })
      .expect(400);

    expect(res.body.error).toMatch(/checkOut/i);
  });
});
