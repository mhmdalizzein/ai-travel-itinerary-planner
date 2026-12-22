export type Destination = {
  destination_id: number;
  city_name: string;
  country_code: string;
  timezone_name: string;
  latitude?: number;
  longitude?: number;
  country_name?: string;
  region?: string;
  geonames_id?: number;
  source_url?: string;
  resolved_at?: string;
};
export type Interest = { interest_id: number; name: string };
export type Currency = { code: string; name: string; minor_units: number };
export type Catalog = {
  destinations: Destination[];
  interests: Interest[];
  currencies: Currency[];
  rules: { max_days: number };
};
export type TripInput = {
  destination_id: string;
  start_date: string;
  end_date: string;
  budget_amount: string;
  currency_code: string;
  interest_ids: number[];
  destination_text?: string;
  destination?: Destination;
  interests_text?: string;
  example_mode?: boolean;
};
export type ReviewedTrip = {
  destination: Destination;
  start_date: string;
  end_date: string;
  day_count: number;
  budget_amount: string;
  currency_code: string;
  interests: Interest[];
  traveler_count: number;
};

export const emptyTrip = (): TripInput => ({
  destination_id: '',
  start_date: '',
  end_date: '',
  budget_amount: '',
  currency_code: 'USD',
  interest_ids: [],
});

export function parseDate(value: string): number | null {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value
    ? timestamp
    : null;
}

export function dayCount(start: string, end: string): number | null {
  const first = parseDate(start);
  const last = parseDate(end);
  return first !== null && last !== null && last >= first ? (last - first) / 86400000 + 1 : null;
}

export function normalizeBudget(value: string): string | null {
  value = value.trim();
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return null;
  const [integer, fraction = ''] = value.split('.');
  const whole = integer.replace(/^0+/, '') || '0';
  return whole.length <= 8 ? `${whole}.${fraction.padEnd(2, '0')}` : null;
}

export function validateTrip(input: TripInput, catalog: Catalog): Record<string, string> {
  const errors: Record<string, string> = {};
  if (
    input.interests_text !== undefined &&
    (!input.interests_text.trim() || input.interests_text.length > 1000)
  )
    errors.interest_ids = 'Tell us what you would like to experience, in up to 1,000 characters.';
  if (
    !catalog.destinations.some((city) => String(city.destination_id) === input.destination_id) &&
    !(input.destination && String(input.destination.destination_id) === input.destination_id)
  )
    errors.destination_id = 'Write a city and country so we can identify the destination.';
  if (parseDate(input.start_date) === null) errors.start_date = 'Enter a valid start date.';
  if (parseDate(input.end_date) === null) errors.end_date = 'Enter a valid end date.';
  const days = dayCount(input.start_date, input.end_date);
  if (!errors.start_date && !errors.end_date && days === null)
    errors.end_date = 'The end date must be on or after the start date.';
  else if (days !== null && days > catalog.rules.max_days)
    errors.end_date = `Choose a trip of ${catalog.rules.max_days} days or fewer.`;
  const currency = catalog.currencies.find((item) => item.code === input.currency_code);
  if (!currency) errors.currency_code = 'Choose a supported currency.';
  const amount = normalizeBudget(input.budget_amount);
  if (amount === null)
    errors.budget_amount =
      'Enter an amount from 0 to 99,999,999.99, using up to two decimal places.';
  else if (currency?.minor_units === 0 && !amount.endsWith('.00'))
    errors.budget_amount = `Use a whole number for ${input.currency_code}.`;
  if (!input.interest_ids.length)
    errors.interest_ids = 'Choose at least one interest from the list.';
  else if (
    new Set(input.interest_ids).size !== input.interest_ids.length ||
    input.interest_ids.some(
      (id) => !catalog.interests.some((interest) => interest.interest_id === id),
    )
  )
    errors.interest_ids = 'Choose each interest once, using the available list.';
  return errors;
}

const countries: Record<string, string> = {
  ES: 'Spain',
  IT: 'Italy',
  FR: 'France',
  LB: 'Lebanon',
  GB: 'United Kingdom',
  TR: 'Türkiye',
  JP: 'Japan',
  US: 'United States',
};
export function countryLabel(city: Destination): string {
  return city.country_name ?? countries[city.country_code] ?? city.country_code;
}
export function cityLabel(city: Destination): string {
  return `${city.city_name}, ${countryLabel(city)}`;
}
export function dateLabel(value: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}
