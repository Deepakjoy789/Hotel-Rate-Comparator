import React, { useState } from 'react';
import type { SearchFormValues } from '../types/hotel';

interface SearchFormProps {
  isSearching: boolean;
  onSearch: (values: SearchFormValues) => void;
}

const POPULAR_CITIES = ['Bangalore', 'Mumbai', 'Delhi', 'London', 'Paris', 'Tokyo'];

function getDefaultDates(): { checkIn: string; checkOut: string } {
  const now = new Date();
  const checkInDate = new Date(now.getTime() + 7 * 86400000);
  const checkOutDate = new Date(now.getTime() + 9 * 86400000);
  return {
    checkIn: checkInDate.toISOString().slice(0, 10),
    checkOut: checkOutDate.toISOString().slice(0, 10),
  };
}

export const SearchForm: React.FC<SearchFormProps> = ({ isSearching, onSearch }) => {
  const defaults = getDefaultDates();
  const [city, setCity] = useState('Bangalore');
  const [checkIn, setCheckIn] = useState(defaults.checkIn);
  const [checkOut, setCheckOut] = useState(defaults.checkOut);
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedCity = city.trim();
    if (!trimmedCity) {
      setValidationError('Please enter a destination city.');
      return;
    }
    if (!checkIn || !checkOut) {
      setValidationError('Please select both check-in and check-out dates.');
      return;
    }
    if (checkOut <= checkIn) {
      setValidationError('Check-out date must be after the check-in date.');
      return;
    }

    setValidationError(null);
    onSearch({ city: trimmedCity, checkIn, checkOut });
  };

  return (
    <section className="card search-card" aria-labelledby="search-heading">
      <div className="search-card__header">
        <div>
          <h2 id="search-heading" className="section-title">
            Compare Live Hotel Rates
          </h2>
          <p className="section-subtitle">
            Queries independent supplier APIs in parallel with automatic retries and 5-second timeout protection.
          </p>
        </div>
      </div>

      <form className="search-form" onSubmit={handleSubmit} noValidate>
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="city-input" className="form-label">
              Destination City
            </label>
            <input
              id="city-input"
              name="city"
              type="text"
              className="form-input"
              placeholder="e.g., Bangalore, London, Tokyo"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              disabled={isSearching}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="checkin-input" className="form-label">
              Check-in Date
            </label>
            <input
              id="checkin-input"
              name="checkIn"
              type="date"
              className="form-input"
              value={checkIn}
              onChange={(e) => setCheckIn(e.target.value)}
              disabled={isSearching}
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="checkout-input" className="form-label">
              Check-out Date
            </label>
            <input
              id="checkout-input"
              name="checkOut"
              type="date"
              className="form-input"
              value={checkOut}
              onChange={(e) => setCheckOut(e.target.value)}
              disabled={isSearching}
              required
            />
          </div>

          <div className="form-field form-field--submit">
            <button
              type="submit"
              className="btn btn--primary btn--search"
              disabled={isSearching}
            >
              {isSearching ? 'Searching Suppliers...' : 'Search Best Rate'}
            </button>
          </div>
        </div>

        <div className="quick-cities" role="group" aria-label="Popular cities">
          <span className="quick-cities__label">Quick fill:</span>
          {POPULAR_CITIES.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`chip ${city.toLowerCase() === preset.toLowerCase() ? 'chip--active' : ''}`}
              onClick={() => setCity(preset)}
              disabled={isSearching}
            >
              {preset}
            </button>
          ))}
        </div>

        {validationError && (
          <div className="alert alert--warning" role="alert">
            {validationError}
          </div>
        )}
      </form>
    </section>
  );
};
