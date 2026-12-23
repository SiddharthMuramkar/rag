// What changes from country to country when you value a business of your own. All of it is Prof. Damodaran's, for
// January 2026. The last two numbers come from his country table, and countries.test.ts holds them against
// damodaranData.ts. How fast prices will rise (each year to 2030) comes from his table of safe rates in every currency.
// He has no guess for Sri Lanka, so that one is its central bank's own target.

/** Name, money, how fast prices rise, what owners want on top for being there, and the tax rate on a company's profit. */
const ROWS: ReadonlyArray<readonly [name: string, currency: string, inflation: number, extra: number, tax: number]> = [
  ["Albania", "ALL", 2.96, 4.66, 15], ["Angola", "AOA", 11.52, 8.41, 25], ["Argentina", "ARS", 9.48, 9.71, 35],
  ["Armenia", "AMD", 2.96, 4.66, 18], ["Australia", "AUD", 2.62, 0, 30], ["Austria", "EUR", 2.16, 0.36, 23],
  ["Azerbaijan", "AZN", 4.1, 2.85, 20], ["Bangladesh", "BDT", 6.08, 7.12, 27.5], ["Barbados", "BBD", 2.42, 7.12, 9],
  ["Belgium", "EUR", 1.8, 0.78, 25], ["Benin", "XOF", 2, 5.83, 30], ["Bosnia and Herzegovina", "BAM", 2.12, 8.41, 10],
  ["Botswana", "BWP", 4.54, 2.07, 22], ["Brazil", "BRL", 3.2, 3.24, 34], ["Bulgaria", "EUR", 2.74, 2.07, 10],
  ["Burkina Faso", "XOF", 2.1, 9.71, 27.5], ["Cambodia", "KHR", 2.76, 7.12, 20], ["Cameroon", "XAF", 3.06, 9.71, 33],
  ["Canada", "CAD", 1.98, 0, 26.14], ["Chile", "CLP", 3.02, 1.1, 27], ["China", "CNY", 1.56, 0.91, 25],
  ["Colombia", "COP", 3.1, 2.85, 35], ["Costa Rica", "CRC", 2.8, 3.9, 30], ["Croatia", "EUR", 2.48, 1.55, 18],
  ["Cyprus", "EUR", 1.86, 1.55, 12.5], ["Czech Republic", "CZK", 2.16, 0.78, 21],
  ["Democratic Republic of Congo", "CDF", 7.02, 8.41, 30], ["Denmark", "DKK", 2.02, 0, 22],
  ["Dominican Republic", "DOP", 4.04, 3.9, 27], ["Ecuador", "USD", 1.76, 12.95, 25],
  ["Egypt", "EGP", 7.78, 9.71, 22.5], ["El Salvador", "USD", 1.64, 8.41, 30], ["Estonia", "EUR", 2.98, 0.91, 20],
  ["Ethiopia", "ETB", 9.4, 11.66, 30], ["Fiji", "FJD", 2.9, 5.83, 25], ["Finland", "EUR", 1.98, 0.36, 20],
  ["France", "EUR", 1.82, 0.78, 25.83], ["Gabon", "XAF", 2.12, 11.66, 30], ["Georgia", "GEL", 3.08, 3.9, 15],
  ["Germany", "EUR", 2.06, 0, 29.93], ["Ghana", "GHS", 8.38, 9.71, 25], ["Greece", "EUR", 2.24, 2.85, 22],
  ["Guatemala", "GTQ", 3.86, 3.24, 25], ["Honduras", "HNL", 4.04, 5.83, 30], ["Hong Kong", "HKD", 2.36, 0.78, 16.5],
  ["Hungary", "HUF", 3.1, 2.46, 9], ["Iceland", "ISK", 2.62, 0.91, 21], ["India", "INR", 4, 2.85, 30],
  ["Indonesia", "IDR", 2.58, 2.46, 22], ["Iraq", "IQD", 3.28, 9.71, 15], ["Ireland", "EUR", 1.9, 0.78, 12.5],
  ["Israel", "ILS", 2.14, 2.07, 23], ["Italy", "EUR", 2, 2.46, 27.81], ["Ivory Coast", "XOF", 1.9, 3.9, 25],
  ["Jamaica", "JMD", 5, 4.66, 25], ["Japan", "JPY", 2.02, 0.91, 29.74], ["Jordan", "JOD", 2.34, 4.66, 20],
  ["Kazakhstan", "KZT", 8.88, 2.07, 20], ["Kenya", "KES", 5.02, 9.71, 30], ["Kuwait", "KWD", 1.94, 0.91, 15],
  ["Kyrgyzstan", "KGS", 5.48, 8.41, 10], ["Laos", "LAK", 7.42, 11.66, 20], ["Latvia", "EUR", 2.4, 1.55, 20],
  ["Lithuania", "EUR", 2.62, 1.1, 15], ["Luxembourg", "EUR", 2.04, 0, 24.94], ["Malaysia", "MYR", 2.04, 1.55, 24],
  ["Maldives", "MVR", 2.1, 11.66, 15], ["Mali", "XOF", 2, 11.66, 30], ["Malta", "EUR", 2, 1.1, 35],
  ["Mauritius", "MUR", 3.52, 2.85, 15], ["Mexico", "MXN", 3.06, 2.46, 30], ["Moldova", "MDL", 5.1, 8.41, 12],
  ["Mongolia", "MNT", 7.36, 5.83, 25], ["Montenegro", "EUR", 2.12, 5.83, 15], ["Morocco", "MAD", 1.96, 3.24, 33],
  ["Mozambique", "MZN", 5.48, 12.95, 32], ["Namibia", "NAD", 3.14, 5.83, 32], ["Nepal", "NPR", 4.84, 4.66, 25],
  ["Netherlands", "EUR", 2.16, 0, 25.8], ["New Zealand", "NZD", 2.02, 0, 28], ["Nicaragua", "NIO", 2.7, 7.12, 30],
  ["Niger", "XOF", 2.24, 12.95, 30], ["Nigeria", "NGN", 15.2, 8.41, 30], ["North Macedonia", "MKD", 2.24, 4.66, 10],
  ["Norway", "NOK", 2.08, 0, 22], ["Oman", "OMR", 1.9, 2.85, 15], ["Pakistan", "PKR", 6.4, 9.71, 29],
  ["Panama", "USD", 2, 2.85, 25], ["Papua New Guinea", "PGK", 4.56, 7.12, 30], ["Paraguay", "PYG", 3.54, 2.85, 10],
  ["Peru", "PEN", 1.98, 2.07, 29.5], ["Philippines", "PHP", 2.98, 2.46, 25], ["Poland", "PLN", 2.62, 1.1, 19],
  ["Portugal", "EUR", 2.06, 1.55, 31.5], ["Qatar", "QAR", 2.18, 0.64, 10], ["Romania", "RON", 3.9, 2.85, 16],
  ["Rwanda", "RWF", 4.94, 7.12, 28], ["Saudi Arabia", "SAR", 2, 0.78, 20], ["Senegal", "XOF", 2, 9.71, 30],
  ["Serbia", "RSD", 3.32, 3.9, 15], ["Singapore", "SGD", 1.84, 0, 17], ["Slovakia", "EUR", 2.3, 1.55, 21],
  ["Slovenia", "EUR", 2.18, 1.55, 22], ["South Africa", "ZAR", 3.18, 3.9, 27],
  ["South Korea", "KRW", 1.96, 0.64, 26.4], ["Spain", "EUR", 2.1, 1.55, 25], ["Sri Lanka", "LKR", 5, 15.54, 30],
  ["Suriname", "SRD", 6.2, 9.71, 36], ["Sweden", "SEK", 1.9, 0, 20.6], ["Switzerland", "CHF", 0.68, 0, 19.61],
  ["Taiwan", "TWD", 1.54, 0.78, 20], ["Tajikistan", "TJS", 4.9, 8.41, 18], ["Tanzania", "TZS", 3.92, 5.83, 30],
  ["Thailand", "THB", 1.38, 2.07, 20], ["Togo", "XOF", 2.42, 8.41, 27], ["Trinidad and Tobago", "TTD", 2.1, 3.9, 30],
  ["Tunisia", "TND", 7.3, 9.71, 15], ["Turkey", "TRY", 18.08, 4.66, 25], ["Uganda", "UGX", 4.82, 8.41, 30],
  ["Ukraine", "UAH", 5.58, 15.54, 18], ["United Arab Emirates", "AED", 2, 0.64, 9],
  ["United Kingdom", "GBP", 2.1, 0.78, 25], ["United States", "USD", 2.24, 0.23, 25],
  ["Uruguay", "UYU", 4.5, 2.07, 25], ["Uzbekistan", "UZS", 5.72, 4.66, 15], ["Vietnam", "VND", 3.28, 3.9, 20],
  ["Zambia", "ZMW", 7.52, 11.66, 30],
];

export interface Country {
  name: string;
  currency: string;
  inflation: number;
  extra: number;
  tax: number;
  /** What you could earn with no risk, in this country's money. */
  safe: number;
}

/** A safe loan in dollars pays 3.95%, and prices in America rise by 2.24%. Wherever they rise faster, it has to pay more to keep up. */
const OVER_PRICES = 3.95 - 2.24;

export const COUNTRIES: readonly Country[] = ROWS.map(([name, currency, inflation, extra, tax]) => ({ name, currency, inflation, extra, tax, safe: inflation + OVER_PRICES }));

/** What owners want on top of the safe rate in the steadiest countries, and what we go by when we don't know the country. */
export const STEADY = {
  extra: 4.23,
  place: { name: "", currency: "USD", inflation: 3, extra: 0, tax: 25, safe: 4 } satisfies Country,
};

export const findCountry = (name: string): Country | null => COUNTRIES.find((c) => c.name === name) ?? null;

/** As it reads inside a sentence: "in India", "in the Philippines". */
export const inWords = (name: string): string => (/^(United|Netherlands|Philippines|Maldives|Czech|Dominican|Democratic)/.test(name) ? `the ${name}` : name);
