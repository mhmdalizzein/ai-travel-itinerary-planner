import credits from '../data/photo-credits.json';

/** Cities with a photo in public/images/destinations, used by trip cards on Home. */
export type CityPhoto = {
  slug: string;
  city: string;
  country: string;
};

export const destinations: CityPhoto[] = [
  {
    slug: 'rome',
    city: 'Rome',
    country: 'Italy',
  },
  {
    slug: 'istanbul',
    city: 'Istanbul',
    country: 'Türkiye',
  },
  {
    slug: 'paris',
    city: 'Paris',
    country: 'France',
  },
  {
    slug: 'tokyo',
    city: 'Tokyo',
    country: 'Japan',
  },
  {
    slug: 'beirut',
    city: 'Beirut',
    country: 'Lebanon',
  },
  {
    slug: 'london',
    city: 'London',
    country: 'United Kingdom',
  },
  {
    slug: 'new-york',
    city: 'New York',
    country: 'United States',
  },
];

export const photo = (slug: string, small = true) =>
  `${import.meta.env.BASE_URL}images/destinations/${slug}${small ? '-small' : ''}.webp`;

export function findDestination(city: string) {
  const key = city.trim().toLowerCase();
  return destinations.find((d) => d.city.toLowerCase() === key);
}

/** The photographer and license, shown as the photo's hover text (CC BY and BY-SA ask for it). */
export function photoCredit(slug: string) {
  const c = credits.find((p) => p.slug === slug.replace(/-(small|hero)$/, ''));
  return c && c.license !== 'CC0' ? `Photo: ${c.author}, ${c.license}` : undefined;
}
