// Complete ISO 3166-1 Alpha-2 <-> Numeric mapping covering world-atlas/countries-110m.json
// plus mainland focus bounding boxes and major tournament city coordinates.

export const ISO2_TO_NUMERIC: Record<string, string> = {
  AF: '004', AL: '008', DZ: '012', AO: '024', AR: '032', AM: '051', AU: '036', AT: '040',
  AZ: '031', BS: '044', BD: '050', BY: '112', BE: '056', BZ: '084', BJ: '204', BT: '064',
  BO: '068', BA: '070', BW: '072', BR: '076', BN: '096', BG: '100', BF: '854', BI: '108',
  KH: '116', CM: '120', CA: '124', CF: '140', TD: '148', CL: '152', CN: '156', CO: '170',
  CG: '178', CD: '180', CR: '188', CI: '384', HR: '191', CU: '192', CY: '196', CZ: '203',
  DK: '208', DJ: '262', DO: '214', EC: '218', EG: '818', SV: '222', GQ: '226', ER: '232',
  EE: '233', SZ: '748', ET: '231', FJ: '242', FI: '246', FR: '250', GA: '266', GM: '270',
  GE: '268', DE: '276', GH: '288', GR: '300', GL: '304', GT: '320', GN: '324', GW: '624',
  GY: '328', HT: '332', HN: '340', HK: '344', HU: '348', IS: '352', IN: '356', ID: '360',
  IR: '364', IQ: '368', IE: '372', IL: '376', IT: '380', JM: '388', JP: '392', JO: '400',
  KZ: '398', KE: '404', KP: '408', KR: '410', KW: '414', KG: '417', LA: '418', LV: '428',
  LB: '422', LS: '426', LR: '430', LY: '434', LT: '440', LU: '442', MG: '450', MW: '454',
  MY: '458', ML: '466', MR: '478', MX: '484', MD: '498', MN: '496', ME: '499', MA: '504',
  MZ: '508', MM: '104', NA: '516', NP: '524', NL: '528', NC: '540', NZ: '554', NI: '558',
  NE: '562', NG: '566', MK: '807', NO: '578', OM: '512', PK: '586', PS: '275', PA: '591',
  PG: '598', PY: '600', PE: '604', PH: '608', PL: '616', PT: '620', PR: '630', QA: '634',
  RO: '642', RU: '643', RW: '646', SA: '682', SN: '686', RS: '688', SL: '694', SG: '702',
  SK: '703', SI: '705', SB: '090', SO: '706', ZA: '710', SS: '728', ES: '724', LK: '144',
  SD: '729', SR: '740', SE: '752', CH: '756', SY: '760', TW: '158', TJ: '762', TZ: '834',
  TH: '764', TL: '626', TG: '768', TT: '780', TN: '788', TR: '792', TM: '795', UG: '800',
  UA: '804', AE: '784', GB: '826', US: '840', UY: '858', UZ: '860', VU: '548', VE: '862',
  VN: '704', YE: '887', ZM: '894', ZW: '716',
};

export const NUMERIC_TO_ISO2: Record<string, string> = Object.fromEntries(
  Object.entries(ISO2_TO_NUMERIC).map(([iso2, num]) => [num, iso2])
);

// Mainland bounding boxes [minLon, minLat, maxLon, maxLat] for countries with overseas territories or antimeridian wrap
export const COUNTRY_FOCUS_BBOX: Record<string, [number, number, number, number]> = {
  FR: [-5.5, 41.3, 9.8, 51.3],
  US: [-125.5, 24.5, -66.5, 49.5],
  GB: [-8.5, 49.8, 2.2, 59.0],
  ES: [-9.8, 35.8, 4.5, 44.0],
  NL: [3.2, 50.7, 7.3, 53.7],
  PT: [-9.8, 36.8, -6.0, 42.3],
  DK: [7.8, 54.4, 15.5, 57.9],
  NO: [4.2, 57.8, 31.5, 71.3],
  CA: [-141.0, 41.7, -52.5, 72.0],
  AU: [112.5, -44.0, 154.5, -10.0],
  NZ: [165.5, -47.6, 179.0, -34.0],
  RU: [26.0, 41.0, 179.0, 74.0],
  SG: [103.5, 1.1, 104.2, 1.6],
  HK: [113.7, 22.1, 114.5, 22.6],
};

// Fallback centroids [lon, lat] for micro-states not present as polygons in countries-110m
export const MICROSTATE_CENTROIDS: Record<string, [number, number]> = {
  SG: [103.82, 1.35],
  HK: [114.17, 22.32],
  MC: [7.42, 43.74],
  MT: [14.51, 35.9],
  LU: [6.13, 49.61],
};

const frRegionNames =
  typeof Intl !== 'undefined' && typeof Intl.DisplayNames !== 'undefined'
    ? new Intl.DisplayNames(['fr'], { type: 'region' })
    : null;

export function getCountryNameFr(iso2: string): string {
  try {
    const name = frRegionNames?.of(iso2.toUpperCase());
    if (name && name !== iso2.toUpperCase()) return name;
  } catch {
    // fallback below
  }
  return iso2.toUpperCase();
}

// Known tournament & major world cities [lon, lat] for instant 0ms placement
export const CITY_COORDS: Array<{ keywords: string[]; label: string; coords: [number, number] }> = [
  // France
  { keywords: ['paris', 'villepinte', 'porte de versailles'], label: 'Paris', coords: [2.35, 48.86] },
  { keywords: ['lyon', 'eurexpo'], label: 'Lyon', coords: [4.84, 45.76] },
  { keywords: ['lille'], label: 'Lille', coords: [3.06, 50.63] },
  { keywords: ['chateauroux', 'châteauroux'], label: 'Châteauroux', coords: [1.69, 46.81] },
  { keywords: ['marseille'], label: 'Marseille', coords: [5.37, 43.3] },
  { keywords: ['toulouse'], label: 'Toulouse', coords: [1.44, 43.6] },
  { keywords: ['bordeaux'], label: 'Bordeaux', coords: [-0.58, 44.84] },
  { keywords: ['nantes'], label: 'Nantes', coords: [-1.55, 47.22] },
  { keywords: ['strasbourg'], label: 'Strasbourg', coords: [7.75, 48.57] },
  { keywords: ['nice'], label: 'Nice', coords: [7.26, 43.71] },
  { keywords: ['montpellier'], label: 'Montpellier', coords: [3.88, 43.61] },
  { keywords: ['rennes'], label: 'Rennes', coords: [-1.68, 48.11] },
  // Germany & DACH
  { keywords: ['cologne', 'koln', 'köln'], label: 'Cologne', coords: [6.96, 50.94] },
  { keywords: ['dusseldorf', 'düsseldorf'], label: 'Düsseldorf', coords: [6.77, 51.23] },
  { keywords: ['kaiserslautern'], label: 'Kaiserslautern', coords: [7.77, 49.44] },
  { keywords: ['dillingen', 'lokschuppen'], label: 'Dillingen/Saar', coords: [6.73, 49.35] },
  { keywords: ['berlin'], label: 'Berlin', coords: [13.4, 52.52] },
  { keywords: ['munich', 'münchen'], label: 'Munich', coords: [11.58, 48.14] },
  { keywords: ['francfort', 'frankfurt'], label: 'Francfort', coords: [8.68, 50.11] },
  { keywords: ['hambourg', 'hamburg'], label: 'Hambourg', coords: [9.99, 53.55] },
  { keywords: ['stuttgart'], label: 'Stuttgart', coords: [9.18, 48.78] },
  { keywords: ['vienne', 'vienna', 'wien'], label: 'Vienne', coords: [16.37, 48.21] },
  { keywords: ['zurich', 'zürich'], label: 'Zurich', coords: [8.54, 47.37] },
  { keywords: ['geneve', 'genève', 'geneva'], label: 'Genève', coords: [6.14, 46.2] },
  // Europe
  { keywords: ['madrid'], label: 'Madrid', coords: [-3.7, 40.42] },
  { keywords: ['barcelone', 'barcelona'], label: 'Barcelone', coords: [2.17, 41.39] },
  { keywords: ['valence', 'valencia'], label: 'Valence', coords: [-0.38, 39.47] },
  { keywords: ['murcia', 'murcie'], label: 'Murcie', coords: [-1.13, 37.99] },
  { keywords: ['londres', 'london'], label: 'Londres', coords: [-0.12, 51.51] },
  { keywords: ['birmingham'], label: 'Birmingham', coords: [-1.9, 52.49] },
  { keywords: ['manchester'], label: 'Manchester', coords: [-2.24, 53.48] },
  { keywords: ['dublin'], label: 'Dublin', coords: [-6.26, 53.35] },
  { keywords: ['athenes', 'athènes', 'athens'], label: 'Athènes', coords: [23.73, 37.98] },
  { keywords: ['malmo', 'malmö'], label: 'Malmö', coords: [13.0, 55.61] },
  { keywords: ['stockholm'], label: 'Stockholm', coords: [18.07, 59.33] },
  { keywords: ['bologne', 'bologna'], label: 'Bologne', coords: [11.34, 44.49] },
  { keywords: ['milan', 'milano'], label: 'Milan', coords: [9.19, 45.46] },
  { keywords: ['rome', 'roma'], label: 'Rome', coords: [12.5, 41.9] },
  { keywords: ['utrecht'], label: 'Utrecht', coords: [5.12, 52.09] },
  { keywords: ['amsterdam'], label: 'Amsterdam', coords: [4.9, 52.37] },
  { keywords: ['bruxelles', 'brussels'], label: 'Bruxelles', coords: [4.35, 50.85] },
  { keywords: ['anvers', 'antwerp'], label: 'Anvers', coords: [4.4, 51.22] },
  { keywords: ['lisbonne', 'lisbon', 'lisboa'], label: 'Lisbonne', coords: [-9.14, 38.72] },
  { keywords: ['varsovie', 'warsaw', 'warszawa'], label: 'Varsovie', coords: [21.01, 52.23] },
  { keywords: ['prague', 'praha'], label: 'Prague', coords: [14.44, 50.08] },
  { keywords: ['copenhague', 'copenhagen'], label: 'Copenhague', coords: [12.57, 55.68] },
  { keywords: ['oslo'], label: 'Oslo', coords: [10.75, 59.91] },
  { keywords: ['helsinki'], label: 'Helsinki', coords: [24.94, 60.17] },
  // North & South America
  { keywords: ['minneapolis'], label: 'Minneapolis', coords: [-93.27, 44.98] },
  { keywords: ['miami'], label: 'Miami', coords: [-80.19, 25.76] },
  { keywords: ['philadelphie', 'philadelphia'], label: 'Philadelphie', coords: [-75.17, 39.95] },
  { keywords: ['dallas'], label: 'Dallas', coords: [-96.8, 32.78] },
  { keywords: ['fort worth'], label: 'Fort Worth', coords: [-97.33, 32.75] },
  { keywords: ['louisville'], label: 'Louisville', coords: [-85.76, 38.25] },
  { keywords: ['las vegas'], label: 'Las Vegas', coords: [-115.14, 36.17] },
  { keywords: ['atlanta'], label: 'Atlanta', coords: [-84.39, 33.75] },
  { keywords: ['hartford'], label: 'Hartford', coords: [-72.68, 41.76] },
  { keywords: ['new york', 'nyc'], label: 'New York', coords: [-74.01, 40.71] },
  { keywords: ['los angeles'], label: 'Los Angeles', coords: [-118.24, 34.05] },
  { keywords: ['san diego'], label: 'San Diego', coords: [-117.16, 32.72] },
  { keywords: ['chicago'], label: 'Chicago', coords: [-87.63, 41.88] },
  { keywords: ['madison'], label: 'Madison', coords: [-89.4, 43.07] },
  { keywords: ['libertyville'], label: 'Libertyville', coords: [-87.95, 42.28] },
  { keywords: ['seattle'], label: 'Seattle', coords: [-122.33, 47.61] },
  { keywords: ['boston'], label: 'Boston', coords: [-71.06, 42.36] },
  { keywords: ['san francisco'], label: 'San Francisco', coords: [-122.42, 37.77] },
  { keywords: ['houston'], label: 'Houston', coords: [-95.37, 29.76] },
  { keywords: ['austin'], label: 'Austin', coords: [-97.74, 30.27] },
  { keywords: ['orlando'], label: 'Orlando', coords: [-81.38, 28.54] },
  { keywords: ['denver'], label: 'Denver', coords: [-104.99, 39.74] },
  { keywords: ['toronto'], label: 'Toronto', coords: [-79.38, 43.65] },
  { keywords: ['montreal', 'montréal'], label: 'Montréal', coords: [-73.57, 45.5] },
  { keywords: ['vancouver'], label: 'Vancouver', coords: [-123.12, 49.28] },
  { keywords: ['mexico'], label: 'Mexico', coords: [-99.13, 19.43] },
  { keywords: ['sao paulo', 'são paulo'], label: 'São Paulo', coords: [-46.63, -23.55] },
  { keywords: ['buenos aires'], label: 'Buenos Aires', coords: [-58.38, -34.6] },
  // Asia-Pacific
  { keywords: ['guangzhou', 'canton'], label: 'Guangzhou', coords: [113.26, 23.13] },
  { keywords: ['shanghai'], label: 'Shanghai', coords: [121.47, 31.23] },
  { keywords: ['shenzhen'], label: 'Shenzhen', coords: [114.06, 22.54] },
  { keywords: ['pekin', 'pékin', 'beijing'], label: 'Pékin', coords: [116.41, 39.9] },
  { keywords: ['chengdu'], label: 'Chengdu', coords: [104.07, 30.57] },
  { keywords: ['hong kong'], label: 'Hong Kong', coords: [114.17, 22.32] },
  { keywords: ['tokyo'], label: 'Tokyo', coords: [139.69, 35.69] },
  { keywords: ['osaka'], label: 'Osaka', coords: [135.5, 34.69] },
  { keywords: ['seoul', 'séoul'], label: 'Séoul', coords: [126.98, 37.57] },
  { keywords: ['taipei'], label: 'Taipei', coords: [121.56, 25.03] },
  { keywords: ['singapour', 'singapore'], label: 'Singapour', coords: [103.82, 1.35] },
  { keywords: ['bangkok'], label: 'Bangkok', coords: [100.5, 13.76] },
  { keywords: ['melbourne'], label: 'Melbourne', coords: [144.96, -37.81] },
  { keywords: ['sydney'], label: 'Sydney', coords: [151.21, -33.87] },
  { keywords: ['canberra'], label: 'Canberra', coords: [149.13, -35.28] },
  { keywords: ['brisbane'], label: 'Brisbane', coords: [153.03, -27.47] },
  { keywords: ['auckland'], label: 'Auckland', coords: [174.76, -36.85] },
  { keywords: ['wellington'], label: 'Wellington', coords: [174.78, -41.29] },
];
