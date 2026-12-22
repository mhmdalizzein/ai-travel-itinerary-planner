// Build our own ready-made trip guides with the app's real pipeline.
//
// Each guide is planned exactly like a visitor's trip: real places from OpenStreetMap and
// Wikipedia, AI selection (free Gemini), checked walking routes and the server's own
// validation. Nothing is copied from other sites. The results are written to
// frontend/public/guides as static files the Guides pages read.
//
// Usage: start the app (npm run dev), then
//   node scripts/build-guides.mjs            build every guide
//   node scripts/build-guides.mjs rome-3     build only the named guides
// Optional: GUIDE_APP_URL (default http://localhost:5180).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const base = process.env.GUIDE_APP_URL ?? 'http://localhost:5180';
const out = fileURLToPath(new URL('../frontend/public/guides/', import.meta.url));

export const GUIDES = [
  {
    slug: 'rome-3',
    query: 'Rome, Italy',
    photo: 'rome',
    days: 3,
    budget: '330.00',
    currency: 'USD',
    interests: 'Ancient history, art and local food',
    style: 'Relaxed days with two or three main sights and time for coffee.',
  },
  {
    slug: 'paris-3',
    query: 'Paris, France',
    photo: 'paris',
    days: 3,
    budget: '360.00',
    currency: 'USD',
    interests: 'Art museums, architecture and cafés',
    style: 'Relaxed days with two or three main sights and time for coffee.',
  },
  {
    slug: 'london-2',
    query: 'London, United Kingdom',
    photo: 'london',
    days: 2,
    budget: '330.00',
    currency: 'USD',
    interests: 'Museums, royal history and markets',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'istanbul-3',
    query: 'Istanbul, Türkiye',
    photo: 'istanbul',
    days: 3,
    budget: '270.00',
    currency: 'USD',
    interests: 'Ottoman history, mosques, bazaars and food',
    style: 'Relaxed days with two or three main sights and time for tea.',
  },
  {
    slug: 'tokyo-3',
    query: 'Tokyo, Japan',
    photo: 'tokyo',
    days: 3,
    budget: '300.00',
    currency: 'USD',
    interests: 'Temples, gardens, neighbourhoods and food',
    style: 'Two or three main sights a day, with time to explore.',
  },
  {
    slug: 'new-york-3',
    query: 'New York, United States',
    photo: 'new-york',
    days: 3,
    budget: '380.00',
    currency: 'USD',
    interests: 'Art, architecture and parks',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'beirut-2',
    query: 'Beirut, Lebanon',
    photo: 'beirut',
    days: 2,
    budget: '200.00',
    currency: 'USD',
    interests: 'History, the seafront and Lebanese food',
    style: 'Relaxed days with two main sights and long lunches.',
  },
  // Longer trips through several cities and countries. `cities` are the stops after the first;
  // each leg says how to travel it. Times are typical door-to-door rides, never a timetable;
  // prices between cities are not given (they change daily), so each leg links to compare.
  {
    slug: 'central-europe-7',
    title: 'Prague, Vienna and Budapest by train',
    continent: 'europe',
    query: 'Prague, Czechia',
    cities: [
      { query: 'Vienna, Austria', days: 2 },
      { query: 'Budapest, Hungary', days: 3 },
    ],
    legs: [
      {
        by: 'train',
        time: 'about 4 h',
        note: 'Direct trains from Praha hlavní nádraží to Wien Hauptbahnhof.',
      },
      {
        by: 'train',
        time: 'about 2 h 40 min',
        note: 'Direct trains from Wien Hauptbahnhof to Budapest-Keleti.',
      },
    ],
    visa: 'Czechia, Austria and Hungary are all in the Schengen area: one Schengen visa covers the whole trip.',
    days: 7,
    budget: '770.00',
    currency: 'USD',
    interests: 'Old towns, palaces, coffee houses and thermal baths',
    style: 'Two or three main sights a day, with long coffee breaks.',
  },
  {
    slug: 'italy-rail-7',
    title: 'Rome, Florence and Venice by fast train',
    continent: 'europe',
    query: 'Rome, Italy',
    photo: 'rome',
    cities: [
      { query: 'Florence, Italy', days: 2 },
      { query: 'Venice, Italy', days: 2 },
    ],
    legs: [
      {
        by: 'train',
        time: 'about 1 h 35 min',
        note: 'High-speed trains from Roma Termini to Firenze Santa Maria Novella.',
      },
      {
        by: 'train',
        time: 'about 2 h 15 min',
        note: 'High-speed trains from Firenze Santa Maria Novella to Venezia Santa Lucia, on the Grand Canal.',
      },
    ],
    visa: 'Italy is in the Schengen area.',
    days: 7,
    budget: '840.00',
    currency: 'USD',
    interests: 'Ancient history, Renaissance art, churches and Italian food',
    style: 'Relaxed days with two or three main sights and time for coffee.',
  },
  {
    slug: 'paris-benelux-7',
    title: 'Paris, Brussels and Amsterdam',
    continent: 'europe',
    query: 'Paris, France',
    photo: 'paris',
    cities: [
      { query: 'Brussels, Belgium', days: 1 },
      { query: 'Amsterdam, Netherlands', days: 3 },
    ],
    legs: [
      {
        by: 'train',
        time: 'about 1 h 25 min',
        note: 'High-speed trains from Paris Gare du Nord to Bruxelles-Midi.',
      },
      { by: 'train', time: 'about 2 h', note: 'Trains from Bruxelles-Midi to Amsterdam Centraal.' },
    ],
    visa: 'France, Belgium and the Netherlands are all in the Schengen area: one Schengen visa covers the whole trip.',
    days: 7,
    budget: '880.00',
    currency: 'USD',
    interests: 'Art museums, architecture, canals and cafés',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'alps-road-trip-6',
    title: 'Munich, Salzburg and Innsbruck by car',
    continent: 'europe',
    query: 'Munich, Germany',
    cities: [
      { query: 'Salzburg, Austria', days: 2 },
      { query: 'Innsbruck, Austria', days: 2 },
    ],
    legs: [
      {
        by: 'car',
        time: 'about 1 h 45 min',
        note: 'Along the A8 motorway. Austrian motorways need a vignette, sold online before you drive.',
      },
      {
        by: 'car',
        time: 'about 2 h',
        note: 'Through the Alps on motorways; with a vignette, no other tolls on the usual route.',
      },
    ],
    visa: 'Germany and Austria are both in the Schengen area: there are no border checks on the road between them as a rule.',
    days: 6,
    budget: '660.00',
    currency: 'USD',
    interests: 'Old towns, castles, mountain views and beer gardens',
    style: 'Two main sights a day, with time outdoors.',
  },
  {
    slug: 'iberia-8',
    title: 'Lisbon, Madrid and Barcelona',
    continent: 'europe',
    query: 'Lisbon, Portugal',
    cities: [
      { query: 'Madrid, Spain', days: 2 },
      { query: 'Barcelona, Spain', days: 3 },
    ],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h 15 min in the air',
        note: 'The quickest way between the two capitals; buses take most of a day.',
      },
      {
        by: 'train',
        time: 'about 2 h 45 min',
        note: 'High-speed trains from Madrid Atocha to Barcelona Sants.',
      },
    ],
    visa: 'Portugal and Spain are both in the Schengen area: one Schengen visa covers the whole trip.',
    days: 8,
    budget: '880.00',
    currency: 'USD',
    interests: 'Old quarters, viewpoints, art and tapas',
    style: 'Relaxed days with two or three main sights and late dinners.',
  },
  {
    slug: 'croatia-coast-7',
    title: 'Zagreb, Split and Dubrovnik by coach',
    continent: 'europe',
    query: 'Zagreb, Croatia',
    cities: [
      { query: 'Split, Croatia', days: 3 },
      { query: 'Dubrovnik, Croatia', days: 3 },
    ],
    legs: [
      { by: 'bus', time: 'about 5 h', note: 'Frequent coaches on the motorway to the coast.' },
      { by: 'bus', time: 'about 4 h 30 min', note: 'Coaches along the Adriatic coast road.' },
    ],
    visa: 'Croatia joined the Schengen area in 2023.',
    days: 7,
    budget: '700.00',
    currency: 'USD',
    interests: 'Old towns, the sea, Roman ruins and seafood',
    style: 'Two main sights a day, with time by the sea.',
  },
  {
    slug: 'japan-7',
    title: 'Tokyo, Kyoto and Osaka by bullet train',
    continent: 'asia',
    query: 'Tokyo, Japan',
    photo: 'tokyo',
    cities: [
      { query: 'Kyoto, Japan', days: 3 },
      { query: 'Osaka, Japan', days: 1 },
    ],
    legs: [
      {
        by: 'train',
        time: 'about 2 h 15 min',
        note: 'Shinkansen from Tokyo Station to Kyoto Station.',
      },
      {
        by: 'train',
        time: 'about 30 min',
        note: 'Local rapid trains from Kyoto to Osaka; the Shinkansen takes about 15 minutes.',
      },
    ],
    visa: 'Many nationalities can visit Japan without a visa for short stays; check the rule for your passport.',
    days: 7,
    budget: '770.00',
    currency: 'USD',
    interests: 'Temples, gardens, neighbourhoods and food',
    style: 'Two or three main sights a day, with time to explore.',
  },
  {
    slug: 'thailand-7',
    title: 'Bangkok and Chiang Mai',
    continent: 'asia',
    query: 'Bangkok, Thailand',
    cities: [{ query: 'Chiang Mai, Thailand', days: 3 }],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h 15 min in the air',
        note: 'Many daily flights; an overnight sleeper train takes about 12 hours.',
      },
    ],
    visa: 'Rules depend on your passport: many nationalities can enter Thailand visa-free for a short stay.',
    days: 7,
    budget: '420.00',
    currency: 'USD',
    interests: 'Temples, markets, old city walls and street food',
    style: 'Two main sights a day, with long lunches and rest in the afternoon heat.',
  },
  {
    slug: 'singapore-kuala-lumpur-6',
    title: 'Singapore and Kuala Lumpur',
    // Wikipedia's Singapore page leads with the flag: use a landmark's photo.
    photo_title: 'Marina Bay Sands',
    continent: 'asia',
    query: 'Singapore, Singapore',
    cities: [{ query: 'Kuala Lumpur, Malaysia', days: 3 }],
    legs: [
      {
        by: 'bus',
        time: 'about 5 h 30 min',
        note: 'Express coaches cross the border at Woodlands; a flight takes about 1 hour.',
      },
    ],
    visa: 'Two countries with separate entry rules; you pass passport control at the border.',
    days: 6,
    budget: '600.00',
    currency: 'USD',
    interests: 'Gardens, food markets, temples and skylines',
    style: 'Two or three main sights a day, with indoor breaks from the heat.',
  },
  {
    slug: 'us-east-coast-7',
    title: 'Boston, New York and Washington by train',
    continent: 'north-america',
    query: 'Boston, United States',
    cities: [
      { query: 'New York, United States', days: 3 },
      { query: 'Washington, United States', days: 2 },
    ],
    legs: [
      {
        by: 'train',
        time: 'about 4 h',
        note: 'Amtrak trains from Boston South Station to New York Penn Station.',
      },
      {
        by: 'train',
        time: 'about 3 h 20 min',
        note: 'Amtrak trains from New York Penn Station to Washington Union Station.',
      },
    ],
    visa: 'Visitors need a US visa or, for eligible passports, an approved ESTA before travelling.',
    days: 7,
    budget: '980.00',
    currency: 'USD',
    interests: 'History, art museums, architecture and parks',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'mexico-7',
    title: 'Mexico City and Oaxaca',
    continent: 'north-america',
    query: 'Mexico City, Mexico',
    cities: [{ query: 'Oaxaca, Mexico', days: 3 }],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h 10 min in the air',
        note: 'Daily flights; first-class coaches take about 6 to 7 hours.',
      },
    ],
    visa: 'Rules depend on your passport; many nationalities can visit Mexico without a visa.',
    days: 7,
    budget: '490.00',
    currency: 'USD',
    interests: 'Aztec and colonial history, murals, markets and food',
    style: 'Two or three main sights a day, with long lunches.',
  },
  {
    slug: 'peru-7',
    title: 'Lima and Cusco',
    continent: 'south-america',
    query: 'Lima, Peru',
    cities: [{ query: 'Cusco, Peru', days: 5 }],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h 20 min in the air',
        note: 'Cusco sits at about 3,400 m: plan an easy first afternoon there.',
      },
    ],
    visa: 'Many nationalities can visit Peru without a visa for short stays; check your passport’s rule.',
    days: 7,
    budget: '560.00',
    currency: 'USD',
    interests: 'Inca and colonial history, markets, museums and Peruvian food',
    style: 'Two main sights a day, slower at altitude.',
  },
  {
    slug: 'morocco-7',
    title: 'Marrakech and Fes by train',
    continent: 'africa',
    query: 'Marrakesh, Morocco',
    cities: [{ query: 'Fes, Morocco', days: 3 }],
    legs: [
      {
        by: 'train',
        time: 'about 7 h',
        note: 'Direct trains from Marrakech to Fès; first class has reserved seats.',
      },
    ],
    visa: 'Many nationalities can visit Morocco without a visa; check the rule for your passport.',
    days: 7,
    budget: '420.00',
    currency: 'USD',
    interests: 'Medinas, palaces, gardens, souks and Moroccan food',
    style: 'Two main sights a day, with time for mint tea.',
  },
  {
    slug: 'egypt-7',
    title: 'Cairo and Luxor',
    continent: 'africa',
    query: 'Cairo, Egypt',
    cities: [{ query: 'Luxor, Egypt', days: 3 }],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h in the air',
        note: 'Daily flights; an overnight sleeper train takes about 10 hours.',
      },
    ],
    visa: 'Most visitors need a visa for Egypt; many can get an e-Visa online or a visa on arrival.',
    days: 7,
    budget: '490.00',
    currency: 'USD',
    interests: 'Pharaonic history, temples, museums and the Nile',
    style: 'Early starts, two main sights a day and rest in the afternoon heat.',
  },
  {
    slug: 'cape-town-5',
    title: 'Five days in Cape Town',
    continent: 'africa',
    query: 'Cape Town, South Africa',
    cities: [],
    legs: [],
    visa: 'Many nationalities can visit South Africa without a visa for short stays; check your passport’s rule.',
    days: 5,
    budget: '450.00',
    currency: 'USD',
    interests: 'Mountains, beaches, history and food',
    style: 'Two main sights a day, with time outdoors.',
  },
  {
    slug: 'australia-7',
    title: 'Sydney and Melbourne',
    continent: 'oceania',
    query: 'Sydney, Australia',
    cities: [{ query: 'Melbourne, Australia', days: 3 }],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h 30 min in the air',
        note: 'One of the busiest air routes in the world, with flights all day.',
      },
    ],
    visa: 'Visitors need an Australian visa or an eTA, applied for online before travelling.',
    days: 7,
    budget: '840.00',
    currency: 'USD',
    interests: 'Harbour views, beaches, laneways, art and cafés',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'scandinavia-7',
    title: 'Copenhagen, Stockholm and Oslo by train',
    continent: 'europe',
    query: 'Copenhagen, Denmark',
    cities: [
      { query: 'Stockholm, Sweden', days: 3 },
      { query: 'Oslo, Norway', days: 2 },
    ],
    legs: [
      {
        by: 'train',
        time: 'about 5 h 15 min',
        note: 'Direct trains from Copenhagen Central Station to Stockholm Central, over the Øresund Bridge.',
      },
      {
        by: 'train',
        time: 'about 5 h 30 min',
        note: 'Direct trains from Stockholm Central to Oslo S; a flight takes about 1 hour.',
      },
    ],
    visa: 'Denmark, Sweden and Norway are all in the Schengen area: one Schengen visa covers the whole trip.',
    days: 7,
    budget: '980.00',
    currency: 'USD',
    interests: 'Old harbours, royal palaces, design museums and food halls',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'switzerland-6',
    title: 'Zurich, Lucerne and Interlaken by train',
    continent: 'europe',
    query: 'Zurich, Switzerland',
    cities: [
      { query: 'Lucerne, Switzerland', days: 2 },
      { query: 'Interlaken, Switzerland', days: 2 },
    ],
    legs: [
      {
        by: 'train',
        time: 'about 45 min',
        note: 'Trains every half hour from Zürich HB to Luzern.',
      },
      {
        by: 'train',
        time: 'about 1 h 50 min',
        note: 'The panoramic line over the Brünig Pass from Luzern to Interlaken Ost.',
      },
    ],
    visa: 'Switzerland is not in the EU but is in the Schengen area: a Schengen visa covers it.',
    days: 6,
    budget: '900.00',
    currency: 'USD',
    interests: 'Old towns, lakes, bridges and mountain views',
    style: 'Two main sights a day, with time by the lake.',
  },
  {
    slug: 'berlin-dresden-prague-7',
    title: 'Berlin, Dresden and Prague by train',
    continent: 'europe',
    query: 'Berlin, Germany',
    cities: [
      { query: 'Dresden, Germany', days: 1 },
      { query: 'Prague, Czechia', days: 3 },
    ],
    legs: [
      {
        by: 'train',
        time: 'about 2 h',
        note: 'Direct trains from Berlin Hauptbahnhof to Dresden Hauptbahnhof.',
      },
      {
        by: 'train',
        time: 'about 2 h 20 min',
        note: 'Along the Elbe valley from Dresden Hauptbahnhof to Praha hlavní nádraží.',
      },
    ],
    visa: 'Germany and Czechia are both in the Schengen area: one Schengen visa covers the whole trip.',
    days: 7,
    budget: '700.00',
    currency: 'USD',
    interests: 'History, museums, baroque old towns and beer halls',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'london-edinburgh-6',
    title: 'London and Edinburgh by train',
    continent: 'europe',
    query: 'London, United Kingdom',
    cities: [{ query: 'Edinburgh, United Kingdom', days: 3 }],
    legs: [
      {
        by: 'train',
        time: 'about 4 h 20 min',
        note: 'Direct trains from London King’s Cross to Edinburgh Waverley, along the east coast.',
      },
    ],
    visa: 'The United Kingdom is not in the Schengen area: many visitors need a UK visa or an electronic travel authorisation (ETA).',
    days: 6,
    budget: '780.00',
    currency: 'USD',
    interests: 'Museums, royal history, castles and pubs',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'portugal-6',
    title: 'Lisbon and Porto by train',
    continent: 'europe',
    query: 'Lisbon, Portugal',
    cities: [{ query: 'Porto, Portugal', days: 3 }],
    legs: [
      {
        by: 'train',
        time: 'about 2 h 50 min',
        note: 'Fast trains from Lisboa Santa Apolónia to Porto Campanhã.',
      },
    ],
    visa: 'Portugal is in the Schengen area.',
    days: 6,
    budget: '540.00',
    currency: 'USD',
    interests: 'Old quarters, viewpoints, tiles, port wine cellars and pastries',
    style: 'Relaxed days with two or three main sights and time for coffee.',
  },
  {
    slug: 'vietnam-8',
    title: 'Hanoi, Hoi An and Ho Chi Minh City',
    continent: 'asia',
    query: 'Hanoi, Vietnam',
    cities: [
      { query: 'Hoi An, Vietnam', days: 3 },
      { query: 'Ho Chi Minh City, Vietnam', days: 2 },
    ],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h 20 min in the air',
        note: 'Fly to Da Nang, then about 45 minutes by car to Hoi An.',
      },
      {
        by: 'flight',
        time: 'about 1 h 25 min in the air',
        note: 'From Da Nang, about 45 minutes from Hoi An, to Ho Chi Minh City.',
      },
    ],
    visa: 'Many visitors need a Vietnam e-Visa, applied for online before travelling.',
    days: 8,
    budget: '480.00',
    currency: 'USD',
    interests: 'Old quarters, temples, lantern-lit streets, war history and street food',
    style: 'Two main sights a day, with rest in the afternoon heat.',
  },
  {
    slug: 'korea-6',
    title: 'Seoul and Busan by bullet train',
    continent: 'asia',
    query: 'Seoul, South Korea',
    cities: [{ query: 'Busan, South Korea', days: 2 }],
    legs: [
      {
        by: 'train',
        time: 'about 2 h 40 min',
        note: 'KTX high-speed trains from Seoul Station to Busan Station.',
      },
    ],
    visa: 'Many nationalities can visit South Korea without a visa but may need a K-ETA; check your passport’s rule.',
    days: 6,
    budget: '600.00',
    currency: 'USD',
    interests: 'Palaces, markets, temples, beaches and Korean food',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'india-golden-triangle-7',
    title: 'Delhi, Agra and Jaipur',
    continent: 'asia',
    query: 'New Delhi, India',
    cities: [
      { query: 'Agra, India', days: 1 },
      { query: 'Jaipur, India', days: 3 },
    ],
    legs: [
      {
        by: 'train',
        time: 'about 1 h 40 min',
        note: 'The fast morning train from Delhi to Agra; book seats ahead.',
      },
      {
        by: 'car',
        time: 'about 4 h',
        note: 'By car with a driver on the expressway from Agra to Jaipur.',
      },
    ],
    visa: 'Most visitors need an Indian visa; many can apply for an e-Visa online.',
    days: 7,
    budget: '420.00',
    currency: 'USD',
    interests: 'Mughal monuments, forts, palaces, bazaars and Indian food',
    style: 'Early starts, two main sights a day and rest in the afternoon heat.',
  },
  {
    slug: 'jordan-5',
    title: 'Amman and Petra by car',
    continent: 'asia',
    query: 'Amman, Jordan',
    cities: [{ query: 'Wadi Musa, Jordan', days: 2 }],
    legs: [
      {
        by: 'car',
        time: 'about 3 h',
        note: 'South on the Desert Highway to Wadi Musa, the town at the entrance to Petra.',
      },
    ],
    visa: 'Many visitors get a Jordan visa on arrival; the Jordan Pass combines the visa with Petra entry.',
    days: 5,
    budget: '450.00',
    currency: 'USD',
    interests: 'Roman ruins, the citadel, Petra and Jordanian food',
    style: 'Early starts and two main sights a day.',
  },
  {
    slug: 'toronto-montreal-6',
    title: 'Toronto and Montreal by train',
    continent: 'north-america',
    query: 'Toronto, Canada',
    cities: [{ query: 'Montreal, Canada', days: 3 }],
    legs: [
      {
        by: 'train',
        time: 'about 5 h',
        note: 'VIA Rail trains from Toronto Union Station to Montréal Central Station.',
      },
    ],
    visa: 'Visitors need a Canadian visa or, for eligible passports, an eTA before flying.',
    days: 6,
    budget: '720.00',
    currency: 'USD',
    interests: 'Neighbourhoods, markets, museums, old Montreal and food',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'colombia-8',
    title: 'Bogotá, Medellín and Cartagena',
    continent: 'south-america',
    query: 'Bogotá, Colombia',
    cities: [
      { query: 'Medellín, Colombia', days: 3 },
      { query: 'Cartagena, Colombia', days: 3 },
    ],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h in the air',
        note: 'Many daily flights; the road through the mountains takes most of a day.',
      },
      {
        by: 'flight',
        time: 'about 1 h 15 min in the air',
        note: 'From Medellín to the Caribbean coast.',
      },
    ],
    visa: 'Many nationalities can visit Colombia without a visa for short stays; check your passport’s rule.',
    days: 8,
    budget: '560.00',
    currency: 'USD',
    interests: 'Colonial old towns, murals, museums, cable cars and Colombian food',
    style: 'Two or three main sights a day, with time to wander.',
  },
  {
    slug: 'argentina-6',
    title: 'Buenos Aires and Iguazú Falls',
    continent: 'south-america',
    query: 'Buenos Aires, Argentina',
    cities: [{ query: 'Puerto Iguazú, Argentina', days: 2 }],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h 50 min in the air',
        note: 'Daily flights to Iguazú airport, about 20 minutes from the town and the falls.',
      },
    ],
    visa: 'Many nationalities can visit Argentina without a visa; check your passport’s rule.',
    days: 6,
    budget: '540.00',
    currency: 'USD',
    interests: 'Neighbourhoods, tango, museums, steak houses and the waterfalls',
    style: 'Two main sights a day, with long dinners.',
  },
  {
    slug: 'california-road-trip-7',
    title: 'San Francisco to Los Angeles by car',
    continent: 'north-america',
    query: 'San Francisco, United States',
    cities: [
      { query: 'Monterey, California, United States', days: 1 },
      { query: 'Los Angeles, United States', days: 3 },
    ],
    legs: [
      { by: 'car', time: 'about 2 h', note: 'South along the coast and the Monterey Bay.' },
      {
        by: 'car',
        time: 'about 7 h with stops',
        note: 'Highway 1 through Big Sur; parts close after landslides, so check road conditions the day before.',
      },
    ],
    visa: 'Visitors need a US visa or, for eligible passports, an approved ESTA before travelling.',
    days: 7,
    budget: '910.00',
    currency: 'USD',
    interests: 'Coastline, viewpoints, neighbourhoods and food',
    style: 'Two main sights a day, with time outdoors.',
  },
  {
    slug: 'athens-santorini-6',
    title: 'Athens and Santorini',
    continent: 'europe',
    query: 'Athens, Greece',
    cities: [{ query: 'Fira, Greece', days: 3 }],
    legs: [
      {
        by: 'ferry',
        time: 'about 5 h',
        note: 'High-speed ferries from Piraeus; slower ferries take about 8 hours and flights about 45 minutes.',
      },
    ],
    visa: 'Greece is in the Schengen area.',
    days: 6,
    budget: '660.00',
    currency: 'USD',
    interests: 'Ancient Greece, museums, island villages and the sea',
    style: 'Early starts, two main sights a day and long evenings.',
  },
  {
    slug: 'dubai-abu-dhabi-5',
    title: 'Dubai and Abu Dhabi by car',
    continent: 'asia',
    query: 'Dubai, United Arab Emirates',
    cities: [{ query: 'Abu Dhabi, United Arab Emirates', days: 2 }],
    legs: [
      {
        by: 'car',
        time: 'about 1 h 30 min',
        note: 'On the coastal motorway; intercity buses run the same road.',
      },
    ],
    visa: 'Rules depend on your passport: many nationalities get a visa on arrival in the UAE.',
    days: 5,
    budget: '550.00',
    currency: 'USD',
    interests: 'Skyline, old souks, mosques and museums',
    style: 'Two main sights a day, indoors in the midday heat.',
  },
  {
    slug: 'kenya-6',
    title: 'Nairobi and Mombasa by train',
    continent: 'africa',
    query: 'Nairobi, Kenya',
    cities: [{ query: 'Mombasa, Kenya', days: 3 }],
    legs: [
      {
        by: 'train',
        time: 'about 5 h',
        note: 'The Madaraka Express from Nairobi Terminus to Mombasa Terminus.',
      },
    ],
    visa: 'Visitors need a Kenyan electronic travel authorisation (eTA), applied for online before travelling.',
    days: 6,
    budget: '480.00',
    currency: 'USD',
    interests: 'Wildlife, museums, the old town, the coast and Swahili food',
    style: 'Two main sights a day, with time outdoors.',
  },
  {
    slug: 'new-zealand-6',
    title: 'Auckland and Queenstown',
    continent: 'oceania',
    query: 'Auckland, New Zealand',
    cities: [{ query: 'Queenstown, New Zealand', days: 4 }],
    legs: [
      {
        by: 'flight',
        time: 'about 1 h 50 min in the air',
        note: 'Flights to Queenstown land between the mountains and Lake Wakatipu.',
      },
    ],
    visa: 'Many visitors need an NZeTA, applied for online before travelling.',
    days: 6,
    budget: '780.00',
    currency: 'USD',
    interests: 'Harbours, volcanoes, lakes, mountain views and food',
    style: 'Two main sights a day, with time outdoors.',
  },
];

// The sights each stop of a route should include, in route order. Named in the written
// interests as "In <city>: …", which the planner looks up and keeps when the sources have them.
const MUST = {
  'california-road-trip-7': [
    ['Golden Gate Bridge', 'Alcatraz Island', "Fisherman's Wharf"],
    ['Monterey Bay Aquarium', 'Cannery Row'],
    ['Griffith Observatory', 'Getty Center', 'Santa Monica Pier'],
  ],
  'athens-santorini-6': [
    ['Acropolis', 'Parthenon', 'Acropolis Museum', 'Plaka'],
    ['Oia', 'Fira', 'Akrotiri'],
  ],
  'dubai-abu-dhabi-5': [
    ['Burj Khalifa', 'Dubai Creek', 'Al Fahidi'],
    ['Sheikh Zayed Grand Mosque', 'Louvre Abu Dhabi'],
  ],
  'kenya-6': [
    ['Nairobi National Park', 'Giraffe Centre', 'David Sheldrick Wildlife Trust'],
    ['Fort Jesus', 'Old Town Mombasa'],
  ],
  'new-zealand-6': [
    ['Sky Tower', 'Auckland War Memorial Museum', 'Mount Eden'],
    ['Skyline Queenstown', 'Lake Wakatipu'],
  ],
  'central-europe-7': [
    ['Charles Bridge', 'Prague Castle', 'Old Town Square', 'St. Vitus Cathedral'],
    ['Schönbrunn Palace', "St. Stephen's Cathedral", 'Belvedere', 'Hofburg'],
    [
      'Hungarian Parliament Building',
      'Buda Castle',
      "Fisherman's Bastion",
      'Széchenyi thermal bath',
    ],
  ],
  'italy-rail-7': [
    ['Colosseum', 'Roman Forum', 'Pantheon', 'Trevi Fountain', "St. Peter's Basilica"],
    ['Uffizi Gallery', 'Florence Cathedral', 'Ponte Vecchio', "Galleria dell'Accademia"],
    ["St Mark's Basilica", "Doge's Palace", 'Rialto Bridge'],
  ],
  'paris-benelux-7': [
    ['Louvre', 'Eiffel Tower', 'Notre-Dame de Paris', "Musée d'Orsay", 'Sacré-Cœur'],
    ['Grand-Place', 'Manneken Pis', 'Atomium'],
    ['Rijksmuseum', 'Van Gogh Museum', 'Anne Frank House'],
  ],
  'alps-road-trip-6': [
    ['Marienplatz', 'Nymphenburg Palace', 'English Garden'],
    ['Hohensalzburg Fortress', 'Mirabell Palace', "Mozart's Birthplace"],
    ['Golden Roof', 'Imperial Palace Innsbruck', 'Nordkette'],
  ],
  'iberia-8': [
    ['Belém Tower', 'Jerónimos Monastery', 'São Jorge Castle'],
    ['Prado Museum', 'Royal Palace of Madrid', 'Retiro Park'],
    ['Sagrada Família', 'Park Güell', 'Casa Batlló', 'Gothic Quarter'],
  ],
  'croatia-coast-7': [
    ["St. Mark's Church", 'Zagreb Cathedral'],
    ["Diocletian's Palace", 'Marjan'],
    ['Walls of Dubrovnik', 'Stradun', 'Lovrijenac'],
  ],
  'japan-7': [
    ['Senso-ji', 'Meiji Shrine', 'Shibuya Crossing'],
    ['Fushimi Inari-taisha', 'Kinkaku-ji', 'Kiyomizu-dera', 'Arashiyama Bamboo Grove'],
    ['Osaka Castle', 'Dotonbori'],
  ],
  'thailand-7': [
    ['Grand Palace', 'Wat Pho', 'Wat Arun'],
    ['Wat Phra That Doi Suthep', 'Wat Chedi Luang'],
  ],
  'singapore-kuala-lumpur-6': [
    ['Gardens by the Bay', 'Marina Bay', 'Chinatown'],
    ['Petronas Towers', 'Batu Caves'],
  ],
  'us-east-coast-7': [
    ['Freedom Trail', 'Boston Common'],
    ['Central Park', 'Metropolitan Museum of Art', 'Statue of Liberty', 'Brooklyn Bridge'],
    ['Lincoln Memorial', 'National Mall', 'United States Capitol'],
  ],
  'mexico-7': [
    ['Zócalo', 'National Museum of Anthropology', 'Chapultepec Castle', 'Frida Kahlo Museum'],
    ['Santo Domingo de Guzmán', 'Monte Albán'],
  ],
  'peru-7': [
    ['Plaza Mayor of Lima', 'Larco Museum', 'Miraflores'],
    ['Plaza de Armas', 'Qorikancha', 'Sacsayhuamán'],
  ],
  'morocco-7': [
    ['Jemaa el-Fnaa', 'Bahia Palace', 'Majorelle Garden', 'Koutoubia Mosque'],
    ['Fes el Bali', 'Bou Inania Madrasa', 'Chouara Tannery'],
  ],
  'egypt-7': [
    ['Giza pyramid complex', 'Egyptian Museum', 'Khan el-Khalili'],
    ['Karnak', 'Luxor Temple', 'Valley of the Kings'],
  ],
  'cape-town-5': [['Table Mountain', 'Robben Island', 'V&A Waterfront', 'Kirstenbosch']],
  'australia-7': [
    ['Sydney Opera House', 'Sydney Harbour Bridge', 'Bondi Beach'],
    ['Federation Square', 'Royal Botanic Gardens Victoria', 'Queen Victoria Market'],
  ],
  'scandinavia-7': [
    ['Nyhavn', 'Tivoli Gardens', 'Rosenborg Castle'],
    ['Gamla stan', 'Vasa Museum', 'Stockholm Palace'],
    ['Oslo Opera House', 'Vigeland Park', 'Akershus Fortress'],
  ],
  'switzerland-6': [
    ['Old Town Zurich', 'Grossmünster', 'Lake Zurich'],
    ['Chapel Bridge', 'Lion Monument', 'Lake Lucerne'],
    ['Harder Kulm', 'Höhematte'],
  ],
  'berlin-dresden-prague-7': [
    ['Brandenburg Gate', 'Reichstag Building', 'Museum Island', 'East Side Gallery'],
    ['Frauenkirche', 'Zwinger'],
    ['Charles Bridge', 'Prague Castle', 'Old Town Square'],
  ],
  'london-edinburgh-6': [
    ['British Museum', 'Tower of London', 'Westminster Abbey', 'Buckingham Palace'],
    ['Edinburgh Castle', 'Royal Mile', "Arthur's Seat"],
  ],
  'portugal-6': [
    ['Belém Tower', 'Jerónimos Monastery', 'Alfama'],
    ['Ribeira', 'Livraria Lello', 'Dom Luís I Bridge'],
  ],
  'vietnam-8': [
    ['Hoan Kiem Lake', 'Temple of Literature', 'Old Quarter'],
    ['Japanese Covered Bridge', 'Hoi An Ancient Town'],
    ['War Remnants Museum', 'Ben Thanh Market', 'Notre-Dame Cathedral of Saigon'],
  ],
  'korea-6': [
    ['Gyeongbokgung', 'Bukchon Hanok Village', 'N Seoul Tower'],
    ['Haeundae Beach', 'Gamcheon Culture Village', 'Jagalchi Market'],
  ],
  'india-golden-triangle-7': [
    ['Red Fort', 'Qutb Minar', "Humayun's Tomb", 'India Gate'],
    ['Taj Mahal', 'Agra Fort'],
    ['Amber Fort', 'Hawa Mahal', 'City Palace'],
  ],
  'jordan-5': [
    ['Amman Citadel', 'Roman Theatre'],
    ['Petra', 'Al-Khazneh', 'Ad Deir'],
  ],
  'toronto-montreal-6': [
    ['CN Tower', 'Royal Ontario Museum', 'St. Lawrence Market'],
    ['Old Montreal', 'Notre-Dame Basilica', 'Mount Royal'],
  ],
  'colombia-8': [
    ['Gold Museum', 'La Candelaria', 'Monserrate'],
    ['Comuna 13', 'Plaza Botero'],
    ['Walled City of Cartagena', 'Castillo San Felipe de Barajas'],
  ],
  'argentina-6': [
    ['Plaza de Mayo', 'La Boca', 'Recoleta Cemetery'],
    ['Iguazú Falls', "Devil's Throat"],
  ],
};

// The city guides above have no continent field; this fills it in.
const CONTINENT = {
  'rome-3': 'europe',
  'paris-3': 'europe',
  'london-2': 'europe',
  'istanbul-3': 'europe',
  'tokyo-3': 'asia',
  'new-york-3': 'north-america',
  'beirut-2': 'asia',
};

// Guides use fixed sample dates; "Use this trip" moves them to the traveller's dates.
const START = '2027-04-12';

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

class Session {
  cookies = new Map();
  csrf = '';
  async call(path, body) {
    const headers = { Accept: 'application/json' };
    if (this.cookies.size)
      headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['X-CSRF-Token'] = this.csrf;
    }
    const response = await fetch(`${base}/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const at = pair.indexOf('=');
      this.cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
    }
    const json = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(`${path}: ${response.status} ${json.error?.message ?? json.error ?? ''}`);
    return json;
  }
  async start() {
    const session = await this.call('/session');
    this.csrf = session.csrf_token;
  }
}

function costTotal(plan) {
  let cents = 0;
  for (const day of plan.days)
    for (const a of day.activities)
      for (const c of a.costs)
        if (c.estimated_amount !== null) cents += Math.round(Number(c.estimated_amount) * 100);
  return (cents / 100).toFixed(2);
}

async function build(session, catalog, spec, dropped = new Set()) {
  const { destination } = await session.call('/destinations/resolve', { query: spec.query });
  const more = [];
  for (const c of spec.cities ?? []) {
    const found = await session.call('/destinations/resolve', { query: c.query });
    more.push({ destination: found.destination, days: c.days, query: c.query });
  }
  const end = addDays(START, spec.days - 1);
  const interests = catalog.interests;
  const payload = {
    kind: 'generate',
    request_id: randomUUID(),
    details: {
      destination_id: destination.destination_id,
      start_date: START,
      end_date: end,
      budget_amount: spec.budget,
      currency_code: spec.currency,
      interest_ids: interests.map((i) => i.interest_id),
    },
    preferences: {
      focus: interests.map((i) => i.name),
      pace: 2,
      start: '09:30',
      walking: 'walk',
      avoid: [],
      // A guide is for everyone.
      exclude: 'erotic, sex museum',
      // A guide is built unattended: no one is there to answer a question.
      interests_text: [
        `${spec.interests}.`,
        ...(MUST[spec.slug] ?? []).map((names, i) => {
          const stop = i === 0 ? destination : more[i - 1]?.destination;
          const kept = names.filter((n) => !dropped.has(n));
          return stop && kept.length ? `In ${stop.city_name}: ${kept.join(', ')}.` : '';
        }),
        'Include these sights when they are among the places; leave out any that are not, without asking.',
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 1000),
      day_style: spec.style,
      ...(more.length
        ? {
            cities: more.map((c) => ({
              destination: { destination_id: c.destination.destination_id },
              days: c.days,
            })),
          }
        : {}),
    },
  };
  const { job_id: id } = await session.call('/planning/jobs', payload);
  for (let tries = 0; tries < 200; tries++) {
    const job = await session.call(`/planning/job?id=${id}`);
    if (job.status === 'succeeded') return { destination, more, plan: job.result.plan };
    if (job.status === 'failed' || job.status === 'cancelled')
      throw new Error(job.error?.message ?? 'The build failed.');
    process.stdout.write(`  ${job.stage ?? job.status}\r`);
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error('The build took too long.');
}

/** The main sights, in order: no meals, cafés, hotel legs or free time. */
export function highlights(plan) {
  return plan.days
    .flatMap((d) => d.activities)
    .filter(
      (a) =>
        a.place &&
        !/^(frame|break)-/.test(a.activity_id) &&
        !/^(lunch|breakfast|dinner) at/i.test(a.title) &&
        !a.costs.some((c) => c.category === 'food'),
    )
    .map((a) => a.title)
    .filter((t, i, all) => all.indexOf(t) === i)
    .slice(0, 4);
}

const MODE_TITLE = { train: 'Train', bus: 'Coach', car: 'Drive', flight: 'Fly', ferry: 'Ferry' };
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** "about 2 h 40 min" -> 160. */
function legMinutes(time) {
  const h = /(\d+)\s*h/.exec(time);
  const m = /(\d+)\s*min/.exec(time);
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
}

/**
 * The planner frames each move between cities as "Train or coach to …" with a generic estimate.
 * A guide has chosen its way: the frame says it, and when the chosen ride needs more time than
 * the slot, the rest of that day moves later.
 */
export function applyLegs(plan, legs) {
  let leg = 0;
  for (const day of plan.days) {
    const at = day.activities.findIndex((a) => /^(Train or coach|Fly|Flight) to /.test(a.title));
    if (at < 0) continue;
    const spec = legs[leg++];
    if (!spec) continue;
    const move = day.activities[at];
    const city = move.title.replace(/^.*? to /, '');
    const from = /^From ([^:]+):/.exec(move.notes)?.[1];
    move.title = `${MODE_TITLE[spec.by] ?? 'Travel'} to ${city}`;
    // Stations add time at both ends; a car leaves from the door; flights are already door to door.
    const need = spec.by === 'flight' ? 0 : legMinutes(spec.time) + (spec.by === 'car' ? 0 : 30);
    const slot = toMin(move.end_time) - toMin(move.start_time);
    const shift = need > slot ? Math.ceil((need - slot) / 5) * 5 : 0;
    move.notes = `${from ? `From ${from}: ` : ''}${spec.note} ${spec.time.replace(/^about/, 'About')}${spec.by === 'flight' ? '' : ' on the way'} (typical, not a timetable). Compare times and fares before you book; nothing is booked.`;
    if (!shift) continue;
    // Later stops move only as far as they must: each keeps its gap from the one before.
    let prevOld = toMin(move.end_time);
    let prevNew = prevOld + shift;
    move.end_time = toTime(prevNew);
    for (const a of day.activities.slice(at + 1)) {
      const start = toMin(a.start_time);
      const length = toMin(a.end_time) - start;
      const gap = Math.max(0, start - prevOld);
      const moved = Math.min(Math.max(start, prevNew + gap), 23 * 60);
      prevOld = start + length;
      prevNew = moved + length;
      a.start_time = toTime(moved);
      a.end_time = toTime(Math.min(prevNew, 23 * 60 + 55));
    }
  }
}

/** What a guide keeps: the days and places, never anyone's own details. */
export function toGuide(spec, destination, plan, builtAt, more = [], photo = null) {
  const copy = structuredClone(plan);
  copy.id = `guide-${spec.slug}`;
  // Guide dates are only examples, so a "closed on Monday" warning becomes the listed hours.
  for (const day of copy.days)
    for (const a of day.activities)
      a.notes = a.notes.replace(
        /May be closed at this time on \w+: OpenStreetMap lists the hours as (.+?)\. Check before you go\./g,
        'OpenStreetMap lists the hours as $1; confirm before you go.',
      );
  const city = destination.city_name;
  copy.title = spec.title ?? `${spec.days} days in ${city}`;
  applyLegs(copy, spec.legs ?? []);
  delete copy.saved_at;
  delete copy.version;
  if (copy.planning) {
    const p = copy.planning.preferences;
    p.origin = '';
    delete p.journey;
    delete p.locks;
  }
  return {
    slug: spec.slug,
    title: copy.title,
    city,
    country: destination.country_name ?? destination.country_code,
    query: spec.query,
    photo: spec.photo,
    ...(photo ? { photo_url: photo.src, photo_page: photo.page } : {}),
    continent: spec.continent ?? CONTINENT[spec.slug] ?? 'europe',
    // The stops in order, with their days; the first city is the trip's destination.
    route: [
      {
        city,
        country: destination.country_name ?? destination.country_code,
        query: spec.query,
        days: spec.days - more.reduce((n, c) => n + c.days, 0),
      },
      ...more.map((c) => ({
        city: c.destination.city_name,
        country: c.destination.country_name ?? c.destination.country_code,
        query: c.query,
        days: c.days,
      })),
    ],
    legs: spec.legs ?? [],
    visa: spec.visa ?? '',
    days: spec.days,
    interests: spec.interests,
    currency: spec.currency,
    estimated_total: costTotal(copy),
    highlights: highlights(copy),
    built_at: builtAt,
    plan: copy,
  };
}

/** The lead photo of the city's English Wikipedia article, as a resized Commons file. */
async function cityPhoto(title) {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  url.search = new URLSearchParams({
    action: 'query',
    titles: title,
    prop: 'pageimages',
    piprop: 'name',
    redirects: '1',
    format: 'json',
    origin: '*',
  });
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'travel-planner-guide-builder/1.0' },
    });
    const pages = Object.values((await response.json()).query?.pages ?? {});
    const page = pages.find((p) => p.pageimage);
    const file = page?.pageimage ?? '';
    if (!file || /\.svg$|flag|map|coat|seal|logo|locator/i.test(file)) return null;
    return {
      src: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=960`,
      page: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
    };
  } catch {
    return null;
  }
}

async function main() {
  // --index: only list the guides already built (no planning, no AI calls).
  const indexOnly = process.argv.includes('--index');
  const only = new Set(process.argv.slice(2).filter((a) => a !== '--index'));
  const specs = indexOnly ? [] : GUIDES.filter((g) => !only.size || only.has(g.slug));
  if (!specs.length && !indexOnly) throw new Error(`No guide named ${[...only].join(', ')}.`);
  await mkdir(out, { recursive: true });
  const session = new Session();
  await session.start();
  const catalog = await session.call('/catalog');
  const builtAt = new Date().toISOString().slice(0, 10);
  for (const spec of specs) {
    console.log(`Building ${spec.slug} (${spec.query})…`);
    let built;
    const dropped = new Set();
    let asked = 0;
    let waits = 0;
    for (let attempt = 1; !built && attempt <= 6; attempt++) {
      try {
        built = await build(session, catalog, spec, dropped);
      } catch (error) {
        console.log(`  failed (${attempt}): ${error.message}`);
        // The app limits lookups and the map services can be briefly down: wait, don't hammer.
        if (/\b(429|502|503|504)\b|could not connect|Too many/i.test(error.message) && waits < 4) {
          waits++;
          attempt--;
          await new Promise((done) => setTimeout(done, 120_000));
          continue;
        }
        // A question about a named sight means the sources lack it: plan without it, and
        // after a second question, without any named sight.
        asked++;
        for (const name of (MUST[spec.slug] ?? []).flat())
          if (asked >= 2 || error.message.toLowerCase().includes(name.toLowerCase()))
            dropped.add(name);
        if (asked >= 4) break;
      }
    }
    if (!built) continue;
    const { destination, more, plan } = built;
    const photo = spec.photo ? null : await cityPhoto(spec.photo_title ?? destination.city_name);
    const guide = toGuide(spec, destination, plan, builtAt, more, photo);
    await writeFile(`${out}${spec.slug}.json`, `${JSON.stringify(guide)}\n`);
    console.log(
      `  done: ${guide.highlights.join(', ')} · ${guide.currency} ${guide.estimated_total}`,
    );
  }
  // The index lists every guide that has been built, in the order above.
  const index = [];
  for (const spec of GUIDES) {
    const raw = await readFile(`${out}${spec.slug}.json`, 'utf8').catch(() => null);
    if (!raw) continue;
    const guide = JSON.parse(raw);
    guide.continent = spec.continent ?? CONTINENT[spec.slug] ?? guide.continent;
    if (spec.title) guide.title = spec.title;
    guide.highlights = highlights(guide.plan);
    guide.estimated_total = costTotal(guide.plan);
    await writeFile(`${out}${spec.slug}.json`, `${JSON.stringify(guide)}\n`);
    const { plan: _plan, ...summary } = guide;
    index.push(summary);
  }
  await writeFile(`${out}index.json`, `${JSON.stringify(index, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
