export const destinationMedia: Record<number, { slug: string; country: string; caption: string }> =
  {
    1: {
      slug: 'beirut',
      country: 'Lebanon',
      caption: 'Sea air, old streets, and a city full of character.',
    },
    2: {
      slug: 'istanbul',
      country: 'Türkiye',
      caption: 'A different story on each side of the Bosphorus.',
    },
    3: {
      slug: 'london',
      country: 'United Kingdom',
      caption: 'Big museums and little neighborhood discoveries.',
    },
    4: {
      slug: 'new-york',
      country: 'United States',
      caption: 'Park mornings, city walks, and plenty in between.',
    },
    5: {
      slug: 'paris',
      country: 'France',
      caption: 'Gallery afternoons and time beside the Seine.',
    },
    6: {
      slug: 'rome',
      country: 'Italy',
      caption: 'Ancient streets, long lunches, and unhurried evenings.',
    },
    7: {
      slug: 'tokyo',
      country: 'Japan',
      caption: 'Temple gardens, local food, and new perspectives.',
    },
  };
export const destinationPhoto = (id: number) =>
  `${import.meta.env.BASE_URL}images/destinations/${destinationMedia[id]?.slug ?? 'rome'}.webp`;
