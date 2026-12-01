import type { Router } from 'express';
import type { HotelOffer } from '../types/hotel';
import { createIndependentSupplierRouter, SupplierSimulationStore } from './supplierHelpers';

const SUPPLIER_B_CATALOG: Record<string, HotelOffer[]> = {
  bangalore: [
    {
      hotelId: 'supB-blr-01',
      name: 'ITC Gardenia Bengaluru',
      price: 109,
      currency: 'USD',
      rating: 4.8,
      roomType: 'Executive Club',
    },
    {
      hotelId: 'supB-blr-02',
      name: 'The Oberoi Bengaluru',
      price: 174,
      currency: 'USD',
      rating: 4.9,
      roomType: 'Premier Garden View',
    },
    {
      hotelId: 'supB-blr-03',
      name: 'Conrad Bengaluru',
      price: 136,
      currency: 'USD',
      rating: 4.7,
      roomType: 'Deluxe Lake View',
    },
  ],
  mumbai: [
    {
      hotelId: 'supB-bom-01',
      name: 'St. Regis Mumbai',
      price: 148,
      currency: 'USD',
      rating: 4.8,
      roomType: 'Astor Deluxe',
    },
    {
      hotelId: 'supB-bom-02',
      name: 'Four Seasons Hotel Mumbai',
      price: 195,
      currency: 'USD',
      rating: 4.8,
      roomType: 'Superior City View',
    },
  ],
  delhi: [
    {
      hotelId: 'supB-del-01',
      name: 'The Lodhi New Delhi',
      price: 164,
      currency: 'USD',
      rating: 4.8,
      roomType: 'Lodhi Premier',
    },
    {
      hotelId: 'supB-del-02',
      name: 'ITC Maurya New Delhi',
      price: 152,
      currency: 'USD',
      rating: 4.7,
      roomType: 'Executive Club',
    },
  ],
  london: [
    {
      hotelId: 'supB-lon-01',
      name: 'Shangri-La The Shard',
      price: 280,
      currency: 'USD',
      rating: 4.9,
      roomType: 'Superior Shard',
    },
    {
      hotelId: 'supB-lon-02',
      name: 'Sea Containers London',
      price: 192,
      currency: 'USD',
      rating: 4.6,
      roomType: 'Standard River Room',
    },
  ],
  paris: [
    {
      hotelId: 'supB-par-01',
      name: 'Hotel Lutetia Paris',
      price: 245,
      currency: 'USD',
      rating: 4.8,
      roomType: 'Grand Superior',
    },
    {
      hotelId: 'supB-par-02',
      name: 'Pullman Paris Tour Eiffel',
      price: 199,
      currency: 'USD',
      rating: 4.5,
      roomType: 'Classic Balcony',
    },
  ],
  tokyo: [
    {
      hotelId: 'supB-tyo-01',
      name: 'Aman Tokyo',
      price: 310,
      currency: 'USD',
      rating: 4.9,
      roomType: 'Deluxe Palace View',
    },
    {
      hotelId: 'supB-tyo-02',
      name: 'Shibuya Stream Excel Hotel',
      price: 129,
      currency: 'USD',
      rating: 4.6,
      roomType: 'Corner Double',
    },
  ],
};

function computeCityBaseRate(city: string): number {
  let hash = 0;
  for (let i = 0; i < city.length; i += 1) {
    hash = (hash * 37 + city.charCodeAt(i)) % 95;
  }
  return 110 + hash;
}

export function getSupplierBHotels(city: string, _checkIn: string, _checkOut: string): HotelOffer[] {
  const normalized = city.trim().toLowerCase();
  const known = SUPPLIER_B_CATALOG[normalized];
  if (known) {
    return known.map((hotel) => ({ ...hotel }));
  }

  const base = computeCityBaseRate(normalized);
  const displayCity = city.trim();
  return [
    {
      hotelId: `supB-${normalized.replace(/\s+/g, '-')}-01`,
      name: `Regency Central ${displayCity}`,
      price: base,
      currency: 'USD',
      rating: 4.5,
      roomType: 'Premier Queen',
    },
    {
      hotelId: `supB-${normalized.replace(/\s+/g, '-')}-02`,
      name: `Metropolitan Tower ${displayCity}`,
      price: base + 42,
      currency: 'USD',
      rating: 4.7,
      roomType: 'Panoramic King',
    },
  ];
}

export const supplierBStore = new SupplierSimulationStore();

export function createSupplierBRouter(): Router {
  return createIndependentSupplierRouter({
    supplierName: 'SupplierB',
    store: supplierBStore,
    getHotelsForCity: getSupplierBHotels,
  });
}
