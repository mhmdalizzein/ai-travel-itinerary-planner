import { useEffect, useState } from 'react';

/**
 * Real photographs from Wikimedia, for any city or sight in the world, with the page they come
 * from so the photo can be credited. Only public place names and coordinates are sent.
 */
export type WikiPhoto = { src: string; page: string; credit: string };

const commons = (file: string, width: number) =>
  `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/^File:/, ''))}?width=${width}`;
// Flags, maps, coats of arms and seals are not photographs of the place.
const notAPhoto = (name: string) =>
  /\.svg$|flag|coat[_ ]of[_ ]arms|map|locator|location|seal|logo|escudo|wappen|blason/i.test(name);

async function json<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as T;
}

type Pages = {
  query?: {
    pages?: Record<
      string,
      {
        title: string;
        pageid?: number;
        index?: number;
        thumbnail?: { source: string };
        original?: { source: string };
        pageimage?: string;
      }
    >;
  };
};

const cityCache = new Map<string, Promise<WikiPhoto | null>>();

/** A photograph of a city: the one at the top of its Wikipedia article. */
export function cityPhoto(city: string, lat: number | null, lon: number | null) {
  const key = `${city}|${lat?.toFixed(2)}|${lon?.toFixed(2)}`;
  const stored = sessionStorage.getItem(`city-photo:${key}`);
  if (stored) return Promise.resolve(JSON.parse(stored) as WikiPhoto | null);
  let request = cityCache.get(key);
  if (!request) {
    request = findCityPhoto(city, lat, lon)
      .catch(() => null)
      .then((photo) => {
        try {
          sessionStorage.setItem(`city-photo:${key}`, JSON.stringify(photo));
        } catch {
          // Storage full or off: the photo is simply looked up again next time.
        }
        return photo;
      });
    cityCache.set(key, request);
  }
  return request;
}

async function findCityPhoto(city: string, lat: number | null, lon: number | null) {
  const name = city.toLowerCase();
  const ask = (where: string) =>
    json<Pages>(
      `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=pageimages&piprop=original|name&redirects=1&${where}`,
    ).then((data) => Object.values(data.query?.pages ?? {}));
  // Articles near the city's coordinates first, so a name shared by two places finds the right
  // one (Tripoli in Lebanon, not Libya); otherwise the article with the city's name.
  const near =
    lat != null && lon != null
      ? await ask(`generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=10000&ggslimit=100`).catch(
          () => [],
        )
      : [];
  const named = (pages: typeof near) =>
    pages.find((p) => p.title.toLowerCase() === name) ??
    pages.find((p) => p.title.toLowerCase().startsWith(`${name},`));
  const page = named(near) ?? named(await ask(`titles=${encodeURIComponent(city)}`));
  if (!page?.original?.source || notAPhoto(page.pageimage ?? page.original.source)) return null;
  return {
    // A 1800px rendering, never the full-size original (often many megabytes).
    src: page.pageimage ? commons(page.pageimage, 1800) : page.original.source,
    page: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
    credit: 'Wikipedia',
  };
}

export function useCityPhoto(city: string | undefined, lat: number | null, lon: number | null) {
  const [photo, setPhoto] = useState<WikiPhoto | null>(null);
  useEffect(() => {
    setPhoto(null);
    if (!city) return;
    let live = true;
    void cityPhoto(city, lat, lon).then((p) => live && setPhoto(p));
    return () => {
      live = false;
    };
  }, [city, lat, lon]);
  return photo;
}

/** A small photo of a sight from its Wikipedia article (by page id or article link). */
type Wanted = { kind: 'id' | 'title'; value: string };
const thumbCache = new Map<string, Promise<string | null>>();
let queue: { want: Wanted; done: (src: string | null) => void }[] = [];
let timer = 0;

function wikiRef(source: string): Wanted | null {
  const id = source.match(/en\.wikipedia\.org\/\?curid=(\d+)/)?.[1];
  if (id) return { kind: 'id', value: id };
  const title = source.match(/en\.wikipedia\.org\/wiki\/([^?#]+)/)?.[1];
  if (title) return { kind: 'title', value: decodeURIComponent(title).replace(/_/g, ' ') };
  return null;
}

async function flush() {
  const batch = queue;
  queue = [];
  timer = 0;
  for (const kind of ['id', 'title'] as const) {
    const items = batch.filter((q) => q.want.kind === kind);
    for (let i = 0; i < items.length; i += 40) {
      const part = items.slice(i, i + 40);
      const list = encodeURIComponent(part.map((q) => q.want.value).join('|'));
      const found = new Map<string, string>();
      try {
        const data = await json<
          Pages & {
            query?: {
              redirects?: { from: string; to: string }[];
              normalized?: { from: string; to: string }[];
            };
          }
        >(
          `https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=pageimages&piprop=thumbnail|name&pithumbsize=320&redirects=1&${kind === 'id' ? 'pageids' : 'titles'}=${list}`,
        );
        const renamed = new Map<string, string>();
        for (const r of [...(data.query?.normalized ?? []), ...(data.query?.redirects ?? [])])
          renamed.set(r.from, r.to);
        for (const page of Object.values(data.query?.pages ?? {})) {
          const src = page.thumbnail?.source;
          if (!src || notAPhoto(page.pageimage ?? src)) continue;
          found.set(kind === 'id' ? String(page.pageid) : page.title, src);
        }
        for (const q of part) {
          let title = q.want.value;
          for (let hop = 0; hop < 3 && renamed.has(title); hop++) title = renamed.get(title)!;
          q.done(found.get(kind === 'id' ? q.want.value : title) ?? null);
        }
      } catch {
        for (const q of part) q.done(null);
      }
    }
  }
}

export function wikiThumb(source: string | undefined) {
  const want = source ? wikiRef(source) : null;
  if (!want) return Promise.resolve(null);
  const key = `${want.kind}:${want.value}`;
  let request = thumbCache.get(key);
  if (!request) {
    request = new Promise<string | null>((done) => {
      queue.push({ want, done });
      if (!timer) timer = window.setTimeout(() => void flush(), 30);
    });
    thumbCache.set(key, request);
  }
  return request;
}

export function useWikiThumb(source: string | undefined) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    let live = true;
    void wikiThumb(source).then((s) => live && setSrc(s));
    return () => {
      live = false;
    };
  }, [source]);
  return src;
}

/** A venue's own website, when OpenStreetMap lists one in the stop's notes. */
export function venueWebsite(notes: string) {
  const site = notes.match(/Listed on OpenStreetMap: \S+ · (https?:\/\/\S+?)\.?(?:\s|$)/)?.[1];
  return site && !/openstreetmap\.org|wikipedia\.org/.test(site) ? site : undefined;
}

/** The Wikipedia article a stop was found in, from its notes. */
export function wikiSource(notes: string) {
  return notes.match(/Source: (https:\/\/en\.wikipedia\.org\/[^\s]+?)\.?(?:\s|$)/)?.[1];
}
