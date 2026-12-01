import type { Router } from 'express';
import type { HotelOffer } from '../types/hotel';
import { createIndependentSupplierRouter, SupplierSimulationStore } from './supplierHelpers';

const SUPPLIER_A_CATALOG: Record<string, HotelOffer[]> = {
  bangalore: [
    {
      hotelId: 'supA-blr-01',
      name: 'The Leela Palace Bengaluru',
      price: 145,
      currency: 'USD',
      rating: 4.9,
      roomType: 'Royal Premier King',
    },
    {
      hotelId: 'supA-blr-02',
      name: 'Taj West End',
      price: 162,
      currency: 'USD',
      rating: 4.8,
      roomType: 'Luxury Garden Suite',
    },
    {
      hotelId: 'supA-blr-03',
      name: 'Chancery Pavilion',
      price: 118,
      currency: 'USD',
      rating: 4.4,
      roomType: 'Executive Deluxe',
    },
  ],
  mumbai: [
    {
      hotelId: 'supA-bom-01',
      name: 'The Taj Mahal Palace',
      price: 210,
      currency: 'USD',
      rating: 4.9,
      roomType: 'Luxury Sea View',
    },
    {
      hotelId: 'supA-bom-02',
      name: 'Trident Nariman Point',
      price: 155,
      currency: 'USD',
      rating: 4.7,
      roomType: 'Premier Ocean Room',
    },
  ],
  delhi: [
    {
      hotelId: 'supA-del-01',
      name: 'The Imperial New Delhi',
      price: 138,
      currency: 'USD',
      rating: 4.8,
      roomType: 'Heritage Room',
    },
    {
      hotelId: 'supA-del-02',
      name: 'Taj Palace New Delhi',
      price: 149,
      currency: 'USD',
      rating: 4.7,
      roomType: 'Club Deluxe',
    },
  ],
  london: [
    {
      hotelId: 'supA-lon-01',
      name: 'The Savoy Strand',
      price: 265,
      currency: 'USD',
      rating: 4.9,
      roomType: 'Deluxe King',
    },
    {
      hotelId: 'supA-lon-02',
      name: 'Apex Temple Court Hotel',
      price: 175,
      currency: 'USD',
      rating: 4.6,
      roomType: 'City Superior',
    },
  ],
  paris: [
    {
      hotelId: 'supA-par-01',
      name: 'Hotel Le Bristol Paris',
      price: 290,
      currency: 'USD',
      rating: 4.9,
      roomType: 'Superior Courtyard',
    },
    {
      hotelId: 'supA-par-02',
      name: 'Maison Astor Saint-Honore',
      price: 188,
      currency: 'USD',
      rating: 4.6,
      roomType: 'Classic Parisian',
    },
  ],
  tokyo: [
    {
      hotelId: 'supA-tyo-01',
      name: 'Park Hyatt Tokyo',
      price: 240,
      currency: 'USD',
      rating: 4.9,
      roomType: 'Park King',
    },
    {
      hotelId: 'supA-tyo-02',
      name: 'Hotel Gracery Shinjuku',
      price: 142,
      currency: 'USD',
      rating: 4.5,
      roomType: 'Standard Twin',
    },
  ],
};

function computeCityBaseRate(city: string): number {
  let hash = 0;
  for (let i = 0; i < city.length; i += 1) {
    hash = (hash * 31 + city.charCodeAt(i)) % 90;
  }
  return 115 + hash;
}

export function getSupplierAHotels(city: string, _checkIn: string, _checkOut: string): HotelOffer[] {
  const normalized = city.trim().toLowerCase();
  const known = SUPPLIER_A_CATALOG[normalized];
  if (known) {
    return known.map((hotel) => ({ ...hotel }));
  }

  const base = computeCityBaseRate(normalized);
  const displayCity = city.trim();
  return [
    {
      hotelId: `supA-${normalized.replace(/\s+/g, '-')}-01`,
      name: `Grand Horizon ${displayCity}`,
      price: base,
      currency: 'USD',
      rating: 4.6,
      roomType: 'Deluxe King',
    },
    {
      hotelId: `supA-${normalized.replace(/\s+/g, '-')}-02`,
      name: `Meridian Suites ${displayCity}`,
      price: base + 34,
      currency: 'USD',
      rating: 4.4,
      roomType: 'Executive Suite',
    },
  ];
}

export const supplierAStore = new SupplierSimulationStore();

export function createSupplierARouter(): Router {
  return createIndependentSupplierRouter({
    supplierName: 'SupplierA',
    store: supplierAStore,
    getHotelsForCity: getSupplierAHotels,
  });
}
