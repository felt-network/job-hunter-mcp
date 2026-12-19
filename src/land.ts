export type Land = { name: string, home: RegExp, zones: RegExp, indeed: string, currency: string, sign: string, cv: 'CV' | 'resume', post: string, town: string, pay: string, states?: true }

const land = (name: string, words: string, zones: string, indeed: string, currency: string, sign: string, town: string, pay: string, more: Partial<Land> = {}): Land => ({ name, home: new RegExp(`^(the )?(${words})\\b`), zones: new RegExp(`^(${zones})$`), indeed: `https://${indeed}.indeed.com/jobs`, currency, sign, cv: 'CV', post: 'Postcode', town, pay, ...more })
export const US: Land = land('United States', 'u ?s( ?a)?|unite[ds] states', 'America/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana/.*|Kentucky/.*)|Pacific/Honolulu', 'www', 'USD', '$', 'Columbus, OH', '$24 an hour', { cv: 'resume', post: 'Zip code', states: true })
const LANDS: Land[] = [US,
  land('United Kingdom', 'u ?k|united kingdom|great britain|gb|england|scotland|wales|northern ireland', 'Europe/(London|Belfast|Jersey|Guernsey|Isle_of_Man)', 'uk', 'GBP', '£', 'Leeds, UK', '£32,000 a year'),
  land('Ireland', 'ireland|republic of ireland|eire', 'Europe/Dublin', 'ie', 'EUR', '€', 'Cork, Ireland', '€40,000 a year', { post: 'Eircode' }),
  land('Canada', 'canada', 'America/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|Regina|St_Johns|Montreal|Moncton|Whitehorse)', 'ca', 'CAD', '$', 'Hamilton, ON', '$30 an hour', { cv: 'resume', post: 'Postal code', states: true }),
  land('Australia', 'australia', 'Australia/.*', 'au', 'AUD', '$', 'Geelong, VIC', '$80,000 a year', { cv: 'resume', states: true }),
  land('New Zealand', 'new zealand|nz|aotearoa', 'Pacific/(Auckland|Chatham)', 'nz', 'NZD', '$', 'Hamilton, New Zealand', '$70,000 a year'),
  land('India', 'india', 'Asia/(Kolkata|Calcutta)', 'in', 'INR', '₹', 'Pune, Maharashtra', '₹12,00,000 a year', { cv: 'resume', post: 'PIN code', states: true }),
  land('Germany', 'germany|deutschland', 'Europe/(Berlin|Busingen)', 'de', 'EUR', '€', 'Leipzig, Germany', '€50,000 a year'),
  land('Netherlands', 'netherlands|holland', 'Europe/Amsterdam', 'nl', 'EUR', '€', 'Utrecht, Netherlands', '€45,000 a year'),
  land('France', 'france', 'Europe/Paris', 'fr', 'EUR', '€', 'Lyon, France', '€40,000 a year'),
  land('Spain', 'spain|espana', 'Europe/Madrid|Atlantic/Canary', 'es', 'EUR', '€', 'Valencia, Spain', '€30,000 a year'),
  land('Singapore', 'singapore', 'Asia/Singapore', 'sg', 'SGD', '$', 'Singapore', '$5,000 a month', { cv: 'resume', post: 'Postal code' }),
  land('South Africa', 'south africa', 'Africa/Johannesburg', 'za', 'ZAR', 'R', 'Durban, South Africa', 'R25,000 a month', { post: 'Postal code' }),
]
const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim()
export function landOf(r: { places: string[], time_zone: string }): Land {
  const named = r.places.flatMap(p => [p, ...p.split(',').slice(1)]).map(plain)
  return LANDS.find(l => l.zones.test(r.time_zone) && named.some(p => l.home.test(p))) ?? LANDS.find(l => l.zones.test(r.time_zone)) ?? LANDS.find(l => named.some(p => l.home.test(p))) ?? US
}
