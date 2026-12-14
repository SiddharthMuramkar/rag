// Damodaran January 2026 benchmark datasets extracted from fcffsimpleginzu.xlsx.
// Pure static module — zero runtime I/O, deterministic lookups for WACC & Diagnostics.

export interface CountryBenchmark {
  readonly name: string;
  readonly moodysRating: string;
  readonly defaultSpread: number;
  readonly erp: number;
  readonly crp: number;
  readonly corporateTaxRate: number;
}

export interface IndustryMetrics {
  readonly firms: number;
  readonly revGrowth: number;
  readonly operatingMargin: number;
  readonly roic: number;
  readonly effectiveTax: number;
  readonly unleveredBeta: number;
  readonly stdDev: number;
  readonly wacc: number;
  readonly salesToCapital: number;
}

export type QuartileTriple = readonly [q1: number, median: number, q3: number];

export interface IndustryQuartiles {
  readonly revGrowth: QuartileTriple;
  readonly operatingMargin: QuartileTriple;
  readonly salesToCapital: QuartileTriple;
  readonly wacc: QuartileTriple;
}

export interface IndustryBenchmark {
  readonly name: string;
  readonly global: IndustryMetrics;
  readonly us: IndustryMetrics;
  readonly quartiles: IndustryQuartiles;
}

export interface SyntheticRatingBracket {
  readonly minCoverage: number;
  readonly maxCoverage: number;
  readonly rating: string;
  readonly spread: number;
}

export const DAMODARAN_DATA_AS_OF = "January 2026";
export const MATURE_MARKET_ERP = 0.0423;

export const COUNTRY_BENCHMARKS: readonly CountryBenchmark[] = [
  {
    "name": "Abu Dhabi",
    "moodysRating": "Aa2",
    "defaultSpread": 0.0042,
    "erp": 0.0487,
    "crp": 0.0064,
    "corporateTaxRate": 0.09
  },
  {
    "name": "Albania",
    "moodysRating": "Ba3",
    "defaultSpread": 0.0306,
    "erp": 0.0889,
    "crp": 0.0466,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Algeria",
    "moodysRating": "NR",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.1007
  },
  {
    "name": "Andorra (Principality of)",
    "moodysRating": "Baa1",
    "defaultSpread": 0.0136,
    "erp": 0.063,
    "crp": 0.0207,
    "corporateTaxRate": 0.1
  },
  {
    "name": "Angola",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Anguilla",
    "moodysRating": "NR",
    "defaultSpread": 0.049152,
    "erp": 0.117177,
    "crp": 0.074877,
    "corporateTaxRate": 0.265265
  },
  {
    "name": "Antigua & Barbuda",
    "moodysRating": "NR",
    "defaultSpread": 0.027786,
    "erp": 0.084628,
    "crp": 0.042328,
    "corporateTaxRate": 0.315467
  },
  {
    "name": "Argentina",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.35
  },
  {
    "name": "Armenia",
    "moodysRating": "Ba3",
    "defaultSpread": 0.0306,
    "erp": 0.0889,
    "crp": 0.0466,
    "corporateTaxRate": 0.18
  },
  {
    "name": "Aruba",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.22
  },
  {
    "name": "Australia",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Austria",
    "moodysRating": "Aa1",
    "defaultSpread": 0.0023,
    "erp": 0.0459,
    "crp": 0.0036,
    "corporateTaxRate": 0.23
  },
  {
    "name": "Azerbaijan",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Bahamas",
    "moodysRating": "B1",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.0
  },
  {
    "name": "Bahrain",
    "moodysRating": "B2",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.0
  },
  {
    "name": "Bangladesh",
    "moodysRating": "B2",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.275
  },
  {
    "name": "Barbados",
    "moodysRating": "B2",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.09
  },
  {
    "name": "Belarus",
    "moodysRating": "C",
    "defaultSpread": 0.175,
    "erp": 0.3089,
    "crp": 0.2666,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Belgium",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Belize",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.0
  },
  {
    "name": "Benin",
    "moodysRating": "B1",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Bermuda",
    "moodysRating": "A2",
    "defaultSpread": 0.0072,
    "erp": 0.0533,
    "crp": 0.011,
    "corporateTaxRate": 0.0
  },
  {
    "name": "Bolivia",
    "moodysRating": "Ca",
    "defaultSpread": 0.102,
    "erp": 0.1977,
    "crp": 0.1554,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Bosnia and Herzegovina",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.1
  },
  {
    "name": "Botswana",
    "moodysRating": "Baa1",
    "defaultSpread": 0.0136,
    "erp": 0.063,
    "crp": 0.0207,
    "corporateTaxRate": 0.22
  },
  {
    "name": "Brazil",
    "moodysRating": "Ba1",
    "defaultSpread": 0.0213,
    "erp": 0.0747,
    "crp": 0.0324,
    "corporateTaxRate": 0.34
  },
  {
    "name": "British Virgin Islands",
    "moodysRating": "NR",
    "defaultSpread": 0.049152,
    "erp": 0.117177,
    "crp": 0.074877,
    "corporateTaxRate": 0.265265
  },
  {
    "name": "Brunei",
    "moodysRating": "NR",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.0502
  },
  {
    "name": "Bulgaria",
    "moodysRating": "Baa1",
    "defaultSpread": 0.0136,
    "erp": 0.063,
    "crp": 0.0207,
    "corporateTaxRate": 0.1
  },
  {
    "name": "Burkina Faso",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.275
  },
  {
    "name": "Cambodia",
    "moodysRating": "B2",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Cameroon",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.33
  },
  {
    "name": "Canada",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.2614
  },
  {
    "name": "Cape Verde",
    "moodysRating": "B2",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.2686
  },
  {
    "name": "Cayman Islands",
    "moodysRating": "NR",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.0
  },
  {
    "name": "Channel Islands",
    "moodysRating": "NR",
    "defaultSpread": 0.006804,
    "erp": 0.052665,
    "crp": 0.010365,
    "corporateTaxRate": 0.255572
  },
  {
    "name": "Chile",
    "moodysRating": "A2",
    "defaultSpread": 0.0072,
    "erp": 0.0533,
    "crp": 0.011,
    "corporateTaxRate": 0.27
  },
  {
    "name": "China",
    "moodysRating": "A1",
    "defaultSpread": 0.006,
    "erp": 0.0514,
    "crp": 0.0091,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Colombia",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.35
  },
  {
    "name": "Congo (Democratic Republic of)",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Congo (Republic of)",
    "moodysRating": "Caa2",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.2686
  },
  {
    "name": "Cook Islands",
    "moodysRating": "B1",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Costa Rica",
    "moodysRating": "Ba2",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Croatia",
    "moodysRating": "A3",
    "defaultSpread": 0.0102,
    "erp": 0.0578,
    "crp": 0.0155,
    "corporateTaxRate": 0.18
  },
  {
    "name": "Cuba",
    "moodysRating": "Ca",
    "defaultSpread": 0.102,
    "erp": 0.1977,
    "crp": 0.1554,
    "corporateTaxRate": 0.35
  },
  {
    "name": "Cura\u00e7ao",
    "moodysRating": "NR",
    "defaultSpread": 0.027786,
    "erp": 0.084628,
    "crp": 0.042328,
    "corporateTaxRate": 0.315467
  },
  {
    "name": "Cyprus",
    "moodysRating": "A3",
    "defaultSpread": 0.0102,
    "erp": 0.0578,
    "crp": 0.0155,
    "corporateTaxRate": 0.125
  },
  {
    "name": "Czech Republic",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.21
  },
  {
    "name": "Denmark",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.22
  },
  {
    "name": "Dominican Republic",
    "moodysRating": "Ba2",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.27
  },
  {
    "name": "Ecuador",
    "moodysRating": "Caa3",
    "defaultSpread": 0.085,
    "erp": 0.1718,
    "crp": 0.1295,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Egypt",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.225
  },
  {
    "name": "El Salvador",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Estonia",
    "moodysRating": "A1",
    "defaultSpread": 0.006,
    "erp": 0.0514,
    "crp": 0.0091,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Ethiopia",
    "moodysRating": "Caa2",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Falkland Islands",
    "moodysRating": "NR",
    "defaultSpread": 0.027786,
    "erp": 0.084628,
    "crp": 0.042328,
    "corporateTaxRate": 0.315467
  },
  {
    "name": "Fiji",
    "moodysRating": "B1",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Finland",
    "moodysRating": "Aa1",
    "defaultSpread": 0.0023,
    "erp": 0.0459,
    "crp": 0.0036,
    "corporateTaxRate": 0.2
  },
  {
    "name": "France",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.2583
  },
  {
    "name": "French Guiana",
    "moodysRating": "NR",
    "defaultSpread": 0.027786,
    "erp": 0.084628,
    "crp": 0.042328,
    "corporateTaxRate": 0.315467
  },
  {
    "name": "Gabon",
    "moodysRating": "Caa2",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Gambia",
    "moodysRating": "NR",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.1136
  },
  {
    "name": "Georgia",
    "moodysRating": "Ba2",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Germany",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.2993
  },
  {
    "name": "Ghana",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Gibraltar",
    "moodysRating": "NR",
    "defaultSpread": 0.006804,
    "erp": 0.052665,
    "crp": 0.010365,
    "corporateTaxRate": 0.255572
  },
  {
    "name": "Greece",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.22
  },
  {
    "name": "Greenland",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.22
  },
  {
    "name": "Guatemala",
    "moodysRating": "Ba1",
    "defaultSpread": 0.0213,
    "erp": 0.0747,
    "crp": 0.0324,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Guernsey (States of)",
    "moodysRating": "A1",
    "defaultSpread": 0.006,
    "erp": 0.0514,
    "crp": 0.0091,
    "corporateTaxRate": 0.0
  },
  {
    "name": "Guinea",
    "moodysRating": "NR",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.159
  },
  {
    "name": "Guinea-Bissau",
    "moodysRating": "NR",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.1395
  },
  {
    "name": "Guyana",
    "moodysRating": "NR",
    "defaultSpread": 0.0136,
    "erp": 0.063,
    "crp": 0.0207,
    "corporateTaxRate": 0.0631
  },
  {
    "name": "Haiti",
    "moodysRating": "NR",
    "defaultSpread": 0.085,
    "erp": 0.1718,
    "crp": 0.1295,
    "corporateTaxRate": 0.1719
  },
  {
    "name": "Honduras",
    "moodysRating": "B1",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Hong Kong",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.165
  },
  {
    "name": "Hungary",
    "moodysRating": "Baa2",
    "defaultSpread": 0.0162,
    "erp": 0.0669,
    "crp": 0.0246,
    "corporateTaxRate": 0.09
  },
  {
    "name": "Iceland",
    "moodysRating": "A1",
    "defaultSpread": 0.006,
    "erp": 0.0514,
    "crp": 0.0091,
    "corporateTaxRate": 0.21
  },
  {
    "name": "India",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Indonesia",
    "moodysRating": "Baa2",
    "defaultSpread": 0.0162,
    "erp": 0.0669,
    "crp": 0.0246,
    "corporateTaxRate": 0.22
  },
  {
    "name": "Iran",
    "moodysRating": "NR",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.1395
  },
  {
    "name": "Iraq",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Ireland",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.125
  },
  {
    "name": "Isle of Man",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.0
  },
  {
    "name": "Israel",
    "moodysRating": "Baa1",
    "defaultSpread": 0.0136,
    "erp": 0.063,
    "crp": 0.0207,
    "corporateTaxRate": 0.23
  },
  {
    "name": "Italy",
    "moodysRating": "Baa2",
    "defaultSpread": 0.0162,
    "erp": 0.0669,
    "crp": 0.0246,
    "corporateTaxRate": 0.2781
  },
  {
    "name": "Ivory Coast",
    "moodysRating": "Ba2",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Jamaica",
    "moodysRating": "Ba3",
    "defaultSpread": 0.0306,
    "erp": 0.0889,
    "crp": 0.0466,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Japan",
    "moodysRating": "A1",
    "defaultSpread": 0.006,
    "erp": 0.0514,
    "crp": 0.0091,
    "corporateTaxRate": 0.2974
  },
  {
    "name": "Jersey (States of)",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.0
  },
  {
    "name": "Jordan",
    "moodysRating": "Ba3",
    "defaultSpread": 0.0306,
    "erp": 0.0889,
    "crp": 0.0466,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Kazakhstan",
    "moodysRating": "Baa1",
    "defaultSpread": 0.0136,
    "erp": 0.063,
    "crp": 0.0207,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Kenya",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Korea, D.P.R.",
    "moodysRating": "NR",
    "defaultSpread": 0.102,
    "erp": 0.1977,
    "crp": 0.1554,
    "corporateTaxRate": 0.1978
  },
  {
    "name": "Kuwait",
    "moodysRating": "A1",
    "defaultSpread": 0.006,
    "erp": 0.0514,
    "crp": 0.0091,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Kyrgyzstan",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.1
  },
  {
    "name": "Laos",
    "moodysRating": "Caa2",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Latvia",
    "moodysRating": "A3",
    "defaultSpread": 0.0102,
    "erp": 0.0578,
    "crp": 0.0155,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Lebanon",
    "moodysRating": "C",
    "defaultSpread": 0.175,
    "erp": 0.3089,
    "crp": 0.2666,
    "corporateTaxRate": 0.17
  },
  {
    "name": "Liberia",
    "moodysRating": "NR",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.159
  },
  {
    "name": "Libya",
    "moodysRating": "NR",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.0814
  },
  {
    "name": "Liechtenstein",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.125
  },
  {
    "name": "Lithuania",
    "moodysRating": "A2",
    "defaultSpread": 0.0072,
    "erp": 0.0533,
    "crp": 0.011,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Luxembourg",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.2494
  },
  {
    "name": "Macau",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Macedonia",
    "moodysRating": "Ba3",
    "defaultSpread": 0.0306,
    "erp": 0.0889,
    "crp": 0.0466,
    "corporateTaxRate": 0.1
  },
  {
    "name": "Madagascar",
    "moodysRating": "NR",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.1265
  },
  {
    "name": "Malawi",
    "moodysRating": "NR",
    "defaultSpread": 0.085,
    "erp": 0.1718,
    "crp": 0.1295,
    "corporateTaxRate": 0.1719
  },
  {
    "name": "Malaysia",
    "moodysRating": "A3",
    "defaultSpread": 0.0102,
    "erp": 0.0578,
    "crp": 0.0155,
    "corporateTaxRate": 0.24
  },
  {
    "name": "Maldives",
    "moodysRating": "Caa2",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Mali",
    "moodysRating": "Caa2",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Malta",
    "moodysRating": "A2",
    "defaultSpread": 0.0072,
    "erp": 0.0533,
    "crp": 0.011,
    "corporateTaxRate": 0.35
  },
  {
    "name": "Martinique",
    "moodysRating": "NR",
    "defaultSpread": 0.049152,
    "erp": 0.117177,
    "crp": 0.074877,
    "corporateTaxRate": 0.265265
  },
  {
    "name": "Mauritius",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Mexico",
    "moodysRating": "Baa2",
    "defaultSpread": 0.0162,
    "erp": 0.0669,
    "crp": 0.0246,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Moldova",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.12
  },
  {
    "name": "Monaco",
    "moodysRating": "NR",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Mongolia",
    "moodysRating": "B1",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Montenegro",
    "moodysRating": "B1",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Montserrat",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Morocco",
    "moodysRating": "Ba1",
    "defaultSpread": 0.0213,
    "erp": 0.0747,
    "crp": 0.0324,
    "corporateTaxRate": 0.33
  },
  {
    "name": "Mozambique",
    "moodysRating": "Caa3",
    "defaultSpread": 0.085,
    "erp": 0.1718,
    "crp": 0.1295,
    "corporateTaxRate": 0.32
  },
  {
    "name": "Myanmar",
    "moodysRating": "NR",
    "defaultSpread": 0.102,
    "erp": 0.1977,
    "crp": 0.1554,
    "corporateTaxRate": 0.1978
  },
  {
    "name": "Namibia",
    "moodysRating": "B1",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.32
  },
  {
    "name": "Nepal",
    "moodysRating": "Ba3",
    "defaultSpread": 0.0306,
    "erp": 0.0889,
    "crp": 0.0466,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Netherlands",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.258
  },
  {
    "name": "Netherlands Antilles",
    "moodysRating": "NR",
    "defaultSpread": 0.049152,
    "erp": 0.117177,
    "crp": 0.074877,
    "corporateTaxRate": 0.265265
  },
  {
    "name": "New Zealand",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.28
  },
  {
    "name": "Nicaragua",
    "moodysRating": "B2",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Niger",
    "moodysRating": "Caa3",
    "defaultSpread": 0.085,
    "erp": 0.1718,
    "crp": 0.1295,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Nigeria",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Norway",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.22
  },
  {
    "name": "Oman",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Pakistan",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.29
  },
  {
    "name": "Palestinian Authority",
    "moodysRating": "NR",
    "defaultSpread": 0.013173,
    "erp": 0.062367,
    "crp": 0.020067,
    "corporateTaxRate": 0.161202
  },
  {
    "name": "Panama",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Papua New Guinea",
    "moodysRating": "B2",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Paraguay",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.1
  },
  {
    "name": "Peru",
    "moodysRating": "Baa1",
    "defaultSpread": 0.0136,
    "erp": 0.063,
    "crp": 0.0207,
    "corporateTaxRate": 0.295
  },
  {
    "name": "Philippines",
    "moodysRating": "Baa2",
    "defaultSpread": 0.0162,
    "erp": 0.0669,
    "crp": 0.0246,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Poland",
    "moodysRating": "A2",
    "defaultSpread": 0.0072,
    "erp": 0.0533,
    "crp": 0.011,
    "corporateTaxRate": 0.19
  },
  {
    "name": "Portugal",
    "moodysRating": "A3",
    "defaultSpread": 0.0102,
    "erp": 0.0578,
    "crp": 0.0155,
    "corporateTaxRate": 0.315
  },
  {
    "name": "Qatar",
    "moodysRating": "Aa2",
    "defaultSpread": 0.0042,
    "erp": 0.0487,
    "crp": 0.0064,
    "corporateTaxRate": 0.1
  },
  {
    "name": "Ras Al Khaimah (Emirate of)",
    "moodysRating": "A3",
    "defaultSpread": 0.0102,
    "erp": 0.0578,
    "crp": 0.0155,
    "corporateTaxRate": 0.1894
  },
  {
    "name": "Reunion",
    "moodysRating": "NR",
    "defaultSpread": 0.050672,
    "erp": 0.119493,
    "crp": 0.077193,
    "corporateTaxRate": 0.273902
  },
  {
    "name": "Romania",
    "moodysRating": "Baa3",
    "defaultSpread": 0.0187,
    "erp": 0.0708,
    "crp": 0.0285,
    "corporateTaxRate": 0.16
  },
  {
    "name": "Russia",
    "moodysRating": "NR",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.0814
  },
  {
    "name": "Rwanda",
    "moodysRating": "B2",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.28
  },
  {
    "name": "Saint Lucia",
    "moodysRating": "NR",
    "defaultSpread": 0.049152,
    "erp": 0.117177,
    "crp": 0.074877,
    "corporateTaxRate": 0.265265
  },
  {
    "name": "Saudi Arabia",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Senegal",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Serbia",
    "moodysRating": "Ba2",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Sharjah",
    "moodysRating": "Ba1",
    "defaultSpread": 0.0213,
    "erp": 0.0747,
    "crp": 0.0324,
    "corporateTaxRate": 0.1894
  },
  {
    "name": "Sierra Leone",
    "moodysRating": "NR",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.1265
  },
  {
    "name": "Singapore",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.17
  },
  {
    "name": "Slovakia",
    "moodysRating": "A3",
    "defaultSpread": 0.0102,
    "erp": 0.0578,
    "crp": 0.0155,
    "corporateTaxRate": 0.21
  },
  {
    "name": "Slovenia",
    "moodysRating": "A3",
    "defaultSpread": 0.0102,
    "erp": 0.0578,
    "crp": 0.0155,
    "corporateTaxRate": 0.22
  },
  {
    "name": "Solomon Islands",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Somalia",
    "moodysRating": "NR",
    "defaultSpread": 0.085,
    "erp": 0.1718,
    "crp": 0.1295,
    "corporateTaxRate": 0.1719
  },
  {
    "name": "South Africa",
    "moodysRating": "Ba2",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.27
  },
  {
    "name": "South Korea",
    "moodysRating": "Aa2",
    "defaultSpread": 0.0042,
    "erp": 0.0487,
    "crp": 0.0064,
    "corporateTaxRate": 0.264
  },
  {
    "name": "Spain",
    "moodysRating": "A3",
    "defaultSpread": 0.0102,
    "erp": 0.0578,
    "crp": 0.0155,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Sri Lanka",
    "moodysRating": "Ca",
    "defaultSpread": 0.102,
    "erp": 0.1977,
    "crp": 0.1554,
    "corporateTaxRate": 0.3
  },
  {
    "name": "St. Maarten",
    "moodysRating": "Ba2",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.2
  },
  {
    "name": "St. Vincent & the Grenadines",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.28
  },
  {
    "name": "Sudan",
    "moodysRating": "NR",
    "defaultSpread": 0.175,
    "erp": 0.3089,
    "crp": 0.2666,
    "corporateTaxRate": 0.309
  },
  {
    "name": "Suriname",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.36
  },
  {
    "name": "Swaziland",
    "moodysRating": "B2",
    "defaultSpread": 0.0467,
    "erp": 0.1135,
    "crp": 0.0712,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Sweden",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.206
  },
  {
    "name": "Switzerland",
    "moodysRating": "Aaa",
    "defaultSpread": 0.0,
    "erp": 0.0423,
    "crp": 0.0,
    "corporateTaxRate": 0.1961
  },
  {
    "name": "Syria",
    "moodysRating": "NR",
    "defaultSpread": 0.102,
    "erp": 0.1977,
    "crp": 0.1554,
    "corporateTaxRate": 0.1978
  },
  {
    "name": "Taiwan",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Tajikistan",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.18
  },
  {
    "name": "Tanzania",
    "moodysRating": "B1",
    "defaultSpread": 0.0383,
    "erp": 0.1006,
    "crp": 0.0583,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Thailand",
    "moodysRating": "Baa1",
    "defaultSpread": 0.0136,
    "erp": 0.063,
    "crp": 0.0207,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Togo",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.27
  },
  {
    "name": "Trinidad &' Tobago",
    "moodysRating": "Ba2",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Tunisia",
    "moodysRating": "Caa1",
    "defaultSpread": 0.0637,
    "erp": 0.1394,
    "crp": 0.0971,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Turkey",
    "moodysRating": "Ba3",
    "defaultSpread": 0.0306,
    "erp": 0.0889,
    "crp": 0.0466,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Turks & Caicos Islands",
    "moodysRating": "NR",
    "defaultSpread": 0.049152,
    "erp": 0.117177,
    "crp": 0.074877,
    "corporateTaxRate": 0.265265
  },
  {
    "name": "Uganda",
    "moodysRating": "B3",
    "defaultSpread": 0.0552,
    "erp": 0.1264,
    "crp": 0.0841,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Ukraine",
    "moodysRating": "Ca",
    "defaultSpread": 0.102,
    "erp": 0.1977,
    "crp": 0.1554,
    "corporateTaxRate": 0.18
  },
  {
    "name": "United Arab Emirates",
    "moodysRating": "Aa2",
    "defaultSpread": 0.0042,
    "erp": 0.0487,
    "crp": 0.0064,
    "corporateTaxRate": 0.09
  },
  {
    "name": "United Kingdom",
    "moodysRating": "Aa3",
    "defaultSpread": 0.0051,
    "erp": 0.0501,
    "crp": 0.0078,
    "corporateTaxRate": 0.25
  },
  {
    "name": "United States",
    "moodysRating": "Aa1",
    "defaultSpread": 0.0023,
    "erp": 0.0446,
    "crp": 0.0023,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Uruguay",
    "moodysRating": "Baa1",
    "defaultSpread": 0.0136,
    "erp": 0.063,
    "crp": 0.0207,
    "corporateTaxRate": 0.25
  },
  {
    "name": "Uzbekistan",
    "moodysRating": "Ba3",
    "defaultSpread": 0.0306,
    "erp": 0.0889,
    "crp": 0.0466,
    "corporateTaxRate": 0.15
  },
  {
    "name": "Venezuela",
    "moodysRating": "C",
    "defaultSpread": 0.175,
    "erp": 0.3089,
    "crp": 0.2666,
    "corporateTaxRate": 0.34
  },
  {
    "name": "Vietnam",
    "moodysRating": "Ba2",
    "defaultSpread": 0.0256,
    "erp": 0.0813,
    "crp": 0.039,
    "corporateTaxRate": 0.2
  },
  {
    "name": "Yemen",
    "moodysRating": "NR",
    "defaultSpread": 0.102,
    "erp": 0.1977,
    "crp": 0.1554,
    "corporateTaxRate": 0.1978
  },
  {
    "name": "Zambia",
    "moodysRating": "Caa2",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.3
  },
  {
    "name": "Zimbabwe",
    "moodysRating": "NR",
    "defaultSpread": 0.0765,
    "erp": 0.1589,
    "crp": 0.1166,
    "corporateTaxRate": 0.159
  }
];

export const INDUSTRY_BENCHMARKS: readonly IndustryBenchmark[] = [
  {
    "name": "Advertising",
    "global": {
      "firms": 419,
      "revGrowth": 0.076746,
      "operatingMargin": 0.085452,
      "roic": 0.179337,
      "effectiveTax": 0.282229,
      "unleveredBeta": 1.086116,
      "stdDev": 0.478197,
      "wacc": 0.09201,
      "salesToCapital": 2.590909
    },
    "us": {
      "firms": 52,
      "revGrowth": 0.176745,
      "operatingMargin": 0.100658,
      "roic": 0.277227,
      "effectiveTax": 0.280758,
      "unleveredBeta": 1.00801,
      "stdDev": 0.629148,
      "wacc": 0.078061,
      "salesToCapital": 3.853284
    },
    "quartiles": {
      "revGrowth": [
        0.0105,
        0.0593,
        0.158
      ],
      "operatingMargin": [
        -0.065516,
        0.036952,
        0.097778
      ],
      "salesToCapital": [
        0.963855,
        2.40755,
        6.029851
      ],
      "wacc": [
        0.087684,
        0.093127,
        0.095026
      ]
    }
  },
  {
    "name": "Aerospace/Defense",
    "global": {
      "firms": 319,
      "revGrowth": 0.100301,
      "operatingMargin": 0.091785,
      "roic": 0.154627,
      "effectiveTax": 0.175141,
      "unleveredBeta": 1.166684,
      "stdDev": 0.465354,
      "wacc": 0.101437,
      "salesToCapital": 2.46492
    },
    "us": {
      "firms": 79,
      "revGrowth": 0.110999,
      "operatingMargin": 0.086546,
      "roic": 0.160124,
      "effectiveTax": 0.171123,
      "unleveredBeta": 0.869377,
      "stdDev": 0.464523,
      "wacc": 0.076015,
      "salesToCapital": 2.74341
    },
    "quartiles": {
      "revGrowth": [
        0.0798,
        0.143,
        0.284
      ],
      "operatingMargin": [
        -0.028983,
        0.071171,
        0.143
      ],
      "salesToCapital": [
        0.521966,
        1.189582,
        2.201332
      ],
      "wacc": [
        0.090536,
        0.096129,
        0.099355
      ]
    }
  },
  {
    "name": "Air Transport",
    "global": {
      "firms": 150,
      "revGrowth": 0.206543,
      "operatingMargin": 0.082094,
      "roic": 0.090135,
      "effectiveTax": 0.214564,
      "unleveredBeta": 0.684062,
      "stdDev": 0.336345,
      "wacc": 0.072272,
      "salesToCapital": 1.31404
    },
    "us": {
      "firms": 23,
      "revGrowth": 0.477862,
      "operatingMargin": 0.053212,
      "roic": 0.079293,
      "effectiveTax": 0.226284,
      "unleveredBeta": 0.757904,
      "stdDev": 0.590043,
      "wacc": 0.067245,
      "salesToCapital": 1.799884
    },
    "quartiles": {
      "revGrowth": [
        0.0354,
        0.0633,
        0.104
      ],
      "operatingMargin": [
        0.016881,
        0.08961,
        0.177807
      ],
      "salesToCapital": [
        0.664901,
        1.020723,
        2.047938
      ],
      "wacc": [
        0.068489,
        0.073008,
        0.084513
      ]
    }
  },
  {
    "name": "Apparel",
    "global": {
      "firms": 1207,
      "revGrowth": 0.096144,
      "operatingMargin": 0.125949,
      "roic": 0.160666,
      "effectiveTax": 0.276369,
      "unleveredBeta": 0.705267,
      "stdDev": 0.409127,
      "wacc": 0.07623,
      "salesToCapital": 1.520637
    },
    "us": {
      "firms": 35,
      "revGrowth": 0.08102,
      "operatingMargin": 0.091101,
      "roic": 0.157685,
      "effectiveTax": 0.221136,
      "unleveredBeta": 0.794563,
      "stdDev": 0.462637,
      "wacc": 0.071336,
      "salesToCapital": 1.768667
    },
    "quartiles": {
      "revGrowth": [
        0.0239,
        0.0653,
        0.118
      ],
      "operatingMargin": [
        -0.016272,
        0.039667,
        0.086104
      ],
      "salesToCapital": [
        0.584731,
        1.20386,
        2.041087
      ],
      "wacc": [
        0.07464,
        0.085413,
        0.089428
      ]
    }
  },
  {
    "name": "Auto & Truck",
    "global": {
      "firms": 165,
      "revGrowth": 0.141867,
      "operatingMargin": 0.043127,
      "roic": 0.043291,
      "effectiveTax": 0.239067,
      "unleveredBeta": 1.145382,
      "stdDev": 0.46544,
      "wacc": 0.094762,
      "salesToCapital": 1.19048
    },
    "us": {
      "firms": 33,
      "revGrowth": 0.0864,
      "operatingMargin": 0.023182,
      "roic": 0.022474,
      "effectiveTax": 0.219307,
      "unleveredBeta": 1.308165,
      "stdDev": 0.618346,
      "wacc": 0.093801,
      "salesToCapital": 1.075296
    },
    "quartiles": {
      "revGrowth": [
        0.0159,
        0.0669,
        0.186
      ],
      "operatingMargin": [
        -0.222835,
        0.018812,
        0.06782
      ],
      "salesToCapital": [
        0.632655,
        1.480137,
        2.737192
      ],
      "wacc": [
        0.090844,
        0.097285,
        0.114519
      ]
    }
  },
  {
    "name": "Auto Parts",
    "global": {
      "firms": 797,
      "revGrowth": 0.116024,
      "operatingMargin": 0.05448,
      "roic": 0.129164,
      "effectiveTax": 0.244663,
      "unleveredBeta": 1.353472,
      "stdDev": 0.385498,
      "wacc": 0.104156,
      "salesToCapital": 1.978694
    },
    "us": {
      "firms": 35,
      "revGrowth": 0.159095,
      "operatingMargin": 0.056738,
      "roic": 0.089759,
      "effectiveTax": 0.316468,
      "unleveredBeta": 1.128305,
      "stdDev": 0.49872,
      "wacc": 0.081783,
      "salesToCapital": 2.38916
    },
    "quartiles": {
      "revGrowth": [
        0.0177,
        0.0726,
        0.176
      ],
      "operatingMargin": [
        0.020165,
        0.050747,
        0.09062
      ],
      "salesToCapital": [
        0.982575,
        1.536157,
        2.271921
      ],
      "wacc": [
        0.100845,
        0.107063,
        0.113711
      ]
    }
  },
  {
    "name": "Bank (Money Center)",
    "global": {
      "firms": 604,
      "revGrowth": 0.192011,
      "operatingMargin": 0.003764,
      "roic": 0.0,
      "effectiveTax": 0.196114,
      "unleveredBeta": 0.362765,
      "stdDev": 0.245675,
      "wacc": 0.052847,
      "salesToCapital": 0.135669
    },
    "us": {
      "firms": 15,
      "revGrowth": 0.090564,
      "operatingMargin": 0.0,
      "roic": 0.0,
      "effectiveTax": 0.173805,
      "unleveredBeta": 0.443891,
      "stdDev": 0.227387,
      "wacc": 0.049849,
      "salesToCapital": 0.190638
    },
    "quartiles": {
      "revGrowth": [
        0.0282,
        0.0558,
        0.11
      ],
      "operatingMargin": [
        0.0,
        0.0,
        0.0
      ],
      "salesToCapital": [
        0.15079,
        0.283418,
        0.537263
      ],
      "wacc": [
        0.057501,
        0.064632,
        0.082653
      ]
    }
  },
  {
    "name": "Banks (Regional)",
    "global": {
      "firms": 825,
      "revGrowth": 0.083854,
      "operatingMargin": -1.8e-05,
      "roic": 0.0,
      "effectiveTax": 0.188803,
      "unleveredBeta": 0.300363,
      "stdDev": 0.23332,
      "wacc": 0.049802,
      "salesToCapital": 0.156015
    },
    "us": {
      "firms": 568,
      "revGrowth": 0.080465,
      "operatingMargin": 0.0,
      "roic": 0.0,
      "effectiveTax": 0.207776,
      "unleveredBeta": 0.374439,
      "stdDev": 0.226826,
      "wacc": 0.049807,
      "salesToCapital": 0.328788
    },
    "quartiles": {
      "revGrowth": [
        0.0537,
        0.095,
        0.161
      ],
      "operatingMargin": [
        -0.000108,
        0.0,
        0.000912
      ],
      "salesToCapital": [
        0.179581,
        0.329302,
        0.599213
      ],
      "wacc": [
        0.050515,
        0.051755,
        0.052808
      ]
    }
  },
  {
    "name": "Beverage (Alcoholic)",
    "global": {
      "firms": 217,
      "revGrowth": 0.086234,
      "operatingMargin": 0.224687,
      "roic": 0.15418,
      "effectiveTax": 0.261368,
      "unleveredBeta": 0.725044,
      "stdDev": 0.340092,
      "wacc": 0.077209,
      "salesToCapital": 0.842914
    },
    "us": {
      "firms": 14,
      "revGrowth": 0.034278,
      "operatingMargin": 0.227633,
      "roic": 0.157448,
      "effectiveTax": 0.247322,
      "unleveredBeta": 0.628047,
      "stdDev": 0.559619,
      "wacc": 0.064836,
      "salesToCapital": 0.788311
    },
    "quartiles": {
      "revGrowth": [
        -0.0113,
        0.0232,
        0.0573
      ],
      "operatingMargin": [
        0.016875,
        0.097674,
        0.168636
      ],
      "salesToCapital": [
        0.47221,
        1.058407,
        2.124426
      ],
      "wacc": [
        0.071742,
        0.076576,
        0.088699
      ]
    }
  },
  {
    "name": "Beverage (Soft)",
    "global": {
      "firms": 94,
      "revGrowth": 0.114685,
      "operatingMargin": 0.176237,
      "roic": 0.253675,
      "effectiveTax": 0.215065,
      "unleveredBeta": 0.542023,
      "stdDev": 0.369296,
      "wacc": 0.068184,
      "salesToCapital": 1.684059
    },
    "us": {
      "firms": 27,
      "revGrowth": 0.085835,
      "operatingMargin": 0.205251,
      "roic": 0.290256,
      "effectiveTax": 0.195735,
      "unleveredBeta": 0.575465,
      "stdDev": 0.578869,
      "wacc": 0.063257,
      "salesToCapital": 1.544179
    },
    "quartiles": {
      "revGrowth": [
        0.0266,
        0.055,
        0.122
      ],
      "operatingMargin": [
        0.009524,
        0.09583,
        0.155299
      ],
      "salesToCapital": [
        0.960725,
        1.639153,
        2.506622
      ],
      "wacc": [
        0.063674,
        0.066613,
        0.074277
      ]
    }
  },
  {
    "name": "Broadcasting",
    "global": {
      "firms": 127,
      "revGrowth": 0.043784,
      "operatingMargin": 0.099746,
      "roic": 0.095051,
      "effectiveTax": 0.273922,
      "unleveredBeta": 0.655771,
      "stdDev": 0.404845,
      "wacc": 0.070694,
      "salesToCapital": 1.124683
    },
    "us": {
      "firms": 24,
      "revGrowth": 0.084101,
      "operatingMargin": 0.123339,
      "roic": 0.145673,
      "effectiveTax": 0.255368,
      "unleveredBeta": 0.315293,
      "stdDev": 0.466231,
      "wacc": 0.050882,
      "salesToCapital": 1.278665
    },
    "quartiles": {
      "revGrowth": [
        -0.019,
        0.0131,
        0.0356
      ],
      "operatingMargin": [
        -0.056,
        0.059144,
        0.115539
      ],
      "salesToCapital": [
        0.514875,
        0.803491,
        1.522295
      ],
      "wacc": [
        0.06869,
        0.073034,
        0.084331
      ]
    }
  },
  {
    "name": "Brokerage & Investment Banking",
    "global": {
      "firms": 623,
      "revGrowth": 0.205604,
      "operatingMargin": 0.00937,
      "roic": 0.0,
      "effectiveTax": 0.206572,
      "unleveredBeta": 0.489574,
      "stdDev": 0.409643,
      "wacc": 0.061679,
      "salesToCapital": 0.220589
    },
    "us": {
      "firms": 32,
      "revGrowth": 0.355157,
      "operatingMargin": -1.8e-05,
      "roic": 0.0,
      "effectiveTax": 0.204518,
      "unleveredBeta": 0.679403,
      "stdDev": 0.366086,
      "wacc": 0.060818,
      "salesToCapital": 0.274868
    },
    "quartiles": {
      "revGrowth": [
        0.0321,
        0.0922,
        0.146
      ],
      "operatingMargin": [
        0.0,
        0.0,
        0.000254
      ],
      "salesToCapital": [
        0.09178,
        0.23887,
        0.920792
      ],
      "wacc": [
        0.062558,
        0.071415,
        0.073719
      ]
    }
  },
  {
    "name": "Building Materials",
    "global": {
      "firms": 469,
      "revGrowth": 0.061504,
      "operatingMargin": 0.104013,
      "roic": 0.141891,
      "effectiveTax": 0.24573,
      "unleveredBeta": 0.902721,
      "stdDev": 0.346307,
      "wacc": 0.086247,
      "salesToCapital": 1.736045
    },
    "us": {
      "firms": 41,
      "revGrowth": 0.041387,
      "operatingMargin": 0.126368,
      "roic": 0.201646,
      "effectiveTax": 0.283569,
      "unleveredBeta": 0.960528,
      "stdDev": 0.352821,
      "wacc": 0.078537,
      "salesToCapital": 2.060798
    },
    "quartiles": {
      "revGrowth": [
        0.0171,
        0.051,
        0.0936
      ],
      "operatingMargin": [
        0.008794,
        0.061451,
        0.117288
      ],
      "salesToCapital": [
        0.77034,
        1.268987,
        2.111424
      ],
      "wacc": [
        0.080456,
        0.085332,
        0.099544
      ]
    }
  },
  {
    "name": "Business & Consumer Services",
    "global": {
      "firms": 994,
      "revGrowth": 0.08318,
      "operatingMargin": 0.101453,
      "roic": 0.220923,
      "effectiveTax": 0.240599,
      "unleveredBeta": 0.90833,
      "stdDev": 0.394368,
      "wacc": 0.086432,
      "salesToCapital": 2.79812
    },
    "us": {
      "firms": 155,
      "revGrowth": 0.058027,
      "operatingMargin": 0.122724,
      "roic": 0.282977,
      "effectiveTax": 0.224574,
      "unleveredBeta": 0.806025,
      "stdDev": 0.41107,
      "wacc": 0.072335,
      "salesToCapital": 2.798511
    },
    "quartiles": {
      "revGrowth": [
        0.0231,
        0.0681,
        0.133
      ],
      "operatingMargin": [
        -0.003777,
        0.059621,
        0.134735
      ],
      "salesToCapital": [
        0.835077,
        2.329668,
        5.232514
      ],
      "wacc": [
        0.078243,
        0.083222,
        0.085312
      ]
    }
  },
  {
    "name": "Cable TV",
    "global": {
      "firms": 42,
      "revGrowth": 0.043443,
      "operatingMargin": 0.17337,
      "roic": 0.1115,
      "effectiveTax": 0.190247,
      "unleveredBeta": 0.59083,
      "stdDev": 0.390269,
      "wacc": 0.069054,
      "salesToCapital": 0.728955
    },
    "us": {
      "firms": 9,
      "revGrowth": 0.269429,
      "operatingMargin": 0.184857,
      "roic": 0.120621,
      "effectiveTax": 0.189648,
      "unleveredBeta": 0.362877,
      "stdDev": 0.440407,
      "wacc": 0.051988,
      "salesToCapital": 0.743398
    },
    "quartiles": {
      "revGrowth": [
        -0.00849,
        0.0152,
        0.0439
      ],
      "operatingMargin": [
        -0.080114,
        0.01908,
        0.175529
      ],
      "salesToCapital": [
        0.269712,
        0.491732,
        0.980685
      ],
      "wacc": [
        0.065849,
        0.069713,
        0.081143
      ]
    }
  },
  {
    "name": "Chemical (Basic)",
    "global": {
      "firms": 909,
      "revGrowth": 0.102236,
      "operatingMargin": 0.036835,
      "roic": 0.031507,
      "effectiveTax": 0.195214,
      "unleveredBeta": 1.002147,
      "stdDev": 0.376966,
      "wacc": 0.087705,
      "salesToCapital": 1.026596
    },
    "us": {
      "firms": 29,
      "revGrowth": 0.138847,
      "operatingMargin": 0.026737,
      "roic": 0.037246,
      "effectiveTax": 0.351483,
      "unleveredBeta": 0.636783,
      "stdDev": 0.458097,
      "wacc": 0.062238,
      "salesToCapital": 1.49016
    },
    "quartiles": {
      "revGrowth": [
        0.0187,
        0.0807,
        0.162
      ],
      "operatingMargin": [
        0.0,
        0.049208,
        0.104192
      ],
      "salesToCapital": [
        0.671296,
        1.077313,
        1.706374
      ],
      "wacc": [
        0.086763,
        0.090206,
        0.105697
      ]
    }
  },
  {
    "name": "Chemical (Diversified)",
    "global": {
      "firms": 63,
      "revGrowth": 0.086664,
      "operatingMargin": 0.068293,
      "roic": 0.06387,
      "effectiveTax": 0.261988,
      "unleveredBeta": 0.910057,
      "stdDev": 0.297634,
      "wacc": 0.083039,
      "salesToCapital": 1.211716
    },
    "us": {
      "firms": 4,
      "revGrowth": 0.01438,
      "operatingMargin": 0.032913,
      "roic": 0.040543,
      "effectiveTax": 0.0,
      "unleveredBeta": 0.406143,
      "stdDev": 0.390352,
      "wacc": 0.052287,
      "salesToCapital": 1.265179
    },
    "quartiles": {
      "revGrowth": [
        -0.00896,
        0.0326,
        0.0792
      ],
      "operatingMargin": [
        0.038623,
        0.078493,
        0.112975
      ],
      "salesToCapital": [
        0.801843,
        1.130112,
        1.719406
      ],
      "wacc": [
        0.079322,
        0.083929,
        0.100896
      ]
    }
  },
  {
    "name": "Chemical (Specialty)",
    "global": {
      "firms": 952,
      "revGrowth": 0.10483,
      "operatingMargin": 0.109659,
      "roic": 0.09512,
      "effectiveTax": 0.236858,
      "unleveredBeta": 1.042807,
      "stdDev": 0.394456,
      "wacc": 0.092772,
      "salesToCapital": 1.086801
    },
    "us": {
      "firms": 59,
      "revGrowth": 0.080353,
      "operatingMargin": 0.12172,
      "roic": 0.109494,
      "effectiveTax": 0.247385,
      "unleveredBeta": 0.824471,
      "stdDev": 0.423052,
      "wacc": 0.072457,
      "salesToCapital": 1.105419
    },
    "quartiles": {
      "revGrowth": [
        0.0259,
        0.0861,
        0.156
      ],
      "operatingMargin": [
        0.008904,
        0.066754,
        0.126722
      ],
      "salesToCapital": [
        0.600926,
        1.035528,
        1.62787
      ],
      "wacc": [
        0.0881,
        0.092101,
        0.10934
      ]
    }
  },
  {
    "name": "Coal & Related Energy",
    "global": {
      "firms": 212,
      "revGrowth": 0.141765,
      "operatingMargin": 0.160381,
      "roic": 0.141534,
      "effectiveTax": 0.225337,
      "unleveredBeta": 1.133005,
      "stdDev": 0.58632,
      "wacc": 0.094044,
      "salesToCapital": 1.018142
    },
    "us": {
      "firms": 16,
      "revGrowth": 0.192386,
      "operatingMargin": -0.040172,
      "roic": -0.047596,
      "effectiveTax": 0.096718,
      "unleveredBeta": 1.182438,
      "stdDev": 0.643149,
      "wacc": 0.084094,
      "salesToCapital": 1.291228
    },
    "quartiles": {
      "revGrowth": [
        -0.0435,
        0.0066,
        0.126
      ],
      "operatingMargin": [
        -0.218235,
        0.032566,
        0.134739
      ],
      "salesToCapital": [
        0.0,
        0.508214,
        1.35683
      ],
      "wacc": [
        0.087426,
        0.090206,
        0.111003
      ]
    }
  },
  {
    "name": "Computer Services",
    "global": {
      "firms": 1225,
      "revGrowth": 0.136244,
      "operatingMargin": 0.075597,
      "roic": 0.209553,
      "effectiveTax": 0.241105,
      "unleveredBeta": 1.071577,
      "stdDev": 0.425143,
      "wacc": 0.094635,
      "salesToCapital": 3.754697
    },
    "us": {
      "firms": 64,
      "revGrowth": 0.270998,
      "operatingMargin": 0.074093,
      "roic": 0.263486,
      "effectiveTax": 0.225637,
      "unleveredBeta": 0.961701,
      "stdDev": 0.534253,
      "wacc": 0.078321,
      "salesToCapital": 5.189891
    },
    "quartiles": {
      "revGrowth": [
        0.0422,
        0.0824,
        0.144
      ],
      "operatingMargin": [
        0.00072,
        0.047945,
        0.108263
      ],
      "salesToCapital": [
        1.179245,
        2.80543,
        5.478676
      ],
      "wacc": [
        0.090609,
        0.093878,
        0.106725
      ]
    }
  },
  {
    "name": "Computers/Peripherals",
    "global": {
      "firms": 343,
      "revGrowth": 0.032691,
      "operatingMargin": 0.126116,
      "roic": 0.199102,
      "effectiveTax": 0.152115,
      "unleveredBeta": 1.468198,
      "stdDev": 0.435586,
      "wacc": 0.118501,
      "salesToCapital": 2.483536
    },
    "us": {
      "firms": 36,
      "revGrowth": 0.067109,
      "operatingMargin": 0.224849,
      "roic": 0.447604,
      "effectiveTax": 0.153545,
      "unleveredBeta": 1.324587,
      "stdDev": 0.545768,
      "wacc": 0.097071,
      "salesToCapital": 3.619789
    },
    "quartiles": {
      "revGrowth": [
        0.042,
        0.125,
        0.265
      ],
      "operatingMargin": [
        -0.024206,
        0.034416,
        0.087863
      ],
      "salesToCapital": [
        0.756948,
        1.64492,
        2.949694
      ],
      "wacc": [
        0.107952,
        0.11178,
        0.114084
      ]
    }
  },
  {
    "name": "Construction Supplies",
    "global": {
      "firms": 804,
      "revGrowth": 0.107288,
      "operatingMargin": 0.097097,
      "roic": 0.092924,
      "effectiveTax": 0.217998,
      "unleveredBeta": 0.916676,
      "stdDev": 0.373169,
      "wacc": 0.085044,
      "salesToCapital": 1.225763
    },
    "us": {
      "firms": 40,
      "revGrowth": 0.137039,
      "operatingMargin": 0.152286,
      "roic": 0.167061,
      "effectiveTax": 0.225475,
      "unleveredBeta": 1.04683,
      "stdDev": 0.355133,
      "wacc": 0.082895,
      "salesToCapital": 1.446946
    },
    "quartiles": {
      "revGrowth": [
        0.0258,
        0.0772,
        0.144
      ],
      "operatingMargin": [
        0.012887,
        0.073193,
        0.131624
      ],
      "salesToCapital": [
        0.587296,
        1.03612,
        1.702438
      ],
      "wacc": [
        0.082472,
        0.086481,
        0.103375
      ]
    }
  },
  {
    "name": "Diversified",
    "global": {
      "firms": 329,
      "revGrowth": 0.15288,
      "operatingMargin": 0.15113,
      "roic": 0.089849,
      "effectiveTax": 0.186622,
      "unleveredBeta": 0.652574,
      "stdDev": 0.300196,
      "wacc": 0.070911,
      "salesToCapital": 0.713018
    },
    "us": {
      "firms": 20,
      "revGrowth": 0.08903,
      "operatingMargin": 0.227293,
      "roic": 0.148214,
      "effectiveTax": 0.175567,
      "unleveredBeta": 0.843096,
      "stdDev": 0.284117,
      "wacc": 0.072961,
      "salesToCapital": 0.676059
    },
    "quartiles": {
      "revGrowth": [
        0.0106,
        0.0431,
        0.0848
      ],
      "operatingMargin": [
        0.033276,
        0.091661,
        0.19704
      ],
      "salesToCapital": [
        0.223952,
        0.724418,
        1.750474
      ],
      "wacc": [
        0.067868,
        0.073577,
        0.085702
      ]
    }
  },
  {
    "name": "Drugs (Biotechnology)",
    "global": {
      "firms": 1193,
      "revGrowth": 0.274688,
      "operatingMargin": 0.074763,
      "roic": 0.029943,
      "effectiveTax": 0.151474,
      "unleveredBeta": 1.180809,
      "stdDev": 0.655116,
      "wacc": 0.102355,
      "salesToCapital": 0.713711
    },
    "us": {
      "firms": 496,
      "revGrowth": 0.289268,
      "operatingMargin": 0.089733,
      "roic": 0.035254,
      "effectiveTax": 0.15754,
      "unleveredBeta": 1.079454,
      "stdDev": 0.756798,
      "wacc": 0.084943,
      "salesToCapital": 0.819955
    },
    "quartiles": {
      "revGrowth": [
        0.00184,
        0.153,
        0.542
      ],
      "operatingMargin": [
        -6.605223,
        -1.241072,
        -0.015072
      ],
      "salesToCapital": [
        0.00406,
        0.244614,
        0.819082
      ],
      "wacc": [
        0.090394,
        0.091986,
        0.098256
      ]
    }
  },
  {
    "name": "Drugs (Pharmaceutical)",
    "global": {
      "firms": 1260,
      "revGrowth": 0.140502,
      "operatingMargin": 0.230701,
      "roic": 0.147373,
      "effectiveTax": 0.178587,
      "unleveredBeta": 0.998754,
      "stdDev": 0.474858,
      "wacc": 0.092235,
      "salesToCapital": 1.06979
    },
    "us": {
      "firms": 228,
      "revGrowth": 0.184468,
      "operatingMargin": 0.295397,
      "roic": 0.169495,
      "effectiveTax": 0.168009,
      "unleveredBeta": 0.915136,
      "stdDev": 0.766449,
      "wacc": 0.078488,
      "salesToCapital": 1.111659
    },
    "quartiles": {
      "revGrowth": [
        0.039,
        0.104,
        0.189
      ],
      "operatingMargin": [
        -0.141447,
        0.05888,
        0.154828
      ],
      "salesToCapital": [
        0.406176,
        0.820196,
        1.376504
      ],
      "wacc": [
        0.083852,
        0.089042,
        0.101576
      ]
    }
  },
  {
    "name": "Education",
    "global": {
      "firms": 281,
      "revGrowth": 0.162024,
      "operatingMargin": 0.159252,
      "roic": 0.143617,
      "effectiveTax": 0.218208,
      "unleveredBeta": 0.744577,
      "stdDev": 0.419125,
      "wacc": 0.075839,
      "salesToCapital": 1.158577
    },
    "us": {
      "firms": 32,
      "revGrowth": 0.077383,
      "operatingMargin": 0.140132,
      "roic": 0.159442,
      "effectiveTax": 0.304366,
      "unleveredBeta": 0.7196,
      "stdDev": 0.472378,
      "wacc": 0.067538,
      "salesToCapital": 1.627454
    },
    "quartiles": {
      "revGrowth": [
        0.0373,
        0.0718,
        0.122
      ],
      "operatingMargin": [
        -0.004468,
        0.100402,
        0.213051
      ],
      "salesToCapital": [
        0.464938,
        1.147981,
        2.4767
      ],
      "wacc": [
        0.072767,
        0.076869,
        0.088972
      ]
    }
  },
  {
    "name": "Electrical Equipment",
    "global": {
      "firms": 1158,
      "revGrowth": 0.122625,
      "operatingMargin": 0.083469,
      "roic": 0.114496,
      "effectiveTax": 0.208283,
      "unleveredBeta": 1.340641,
      "stdDev": 0.467595,
      "wacc": 0.108125,
      "salesToCapital": 1.761256
    },
    "us": {
      "firms": 112,
      "revGrowth": 0.191745,
      "operatingMargin": 0.095347,
      "roic": 0.155956,
      "effectiveTax": 0.251792,
      "unleveredBeta": 1.189807,
      "stdDev": 0.727139,
      "wacc": 0.089925,
      "salesToCapital": 2.029529
    },
    "quartiles": {
      "revGrowth": [
        0.066,
        0.158,
        0.273
      ],
      "operatingMargin": [
        -0.041119,
        0.044924,
        0.103093
      ],
      "salesToCapital": [
        0.687122,
        1.256326,
        2.122037
      ],
      "wacc": [
        0.102038,
        0.106621,
        0.110951
      ]
    }
  },
  {
    "name": "Electronics (Consumer & Office)",
    "global": {
      "firms": 122,
      "revGrowth": 0.048787,
      "operatingMargin": 0.060243,
      "roic": 0.080679,
      "effectiveTax": 0.202204,
      "unleveredBeta": 1.192587,
      "stdDev": 0.436335,
      "wacc": 0.097939,
      "salesToCapital": 1.905898
    },
    "us": {
      "firms": 8,
      "revGrowth": -0.03486,
      "operatingMargin": -0.044886,
      "roic": -0.083455,
      "effectiveTax": 0.0,
      "unleveredBeta": 0.927377,
      "stdDev": 0.701836,
      "wacc": 0.076314,
      "salesToCapital": 5.566546
    },
    "quartiles": {
      "revGrowth": [
        0.0103,
        0.0732,
        0.164
      ],
      "operatingMargin": [
        -0.024442,
        0.030031,
        0.079818
      ],
      "salesToCapital": [
        0.924059,
        1.656734,
        2.814136
      ],
      "wacc": [
        0.094959,
        0.098616,
        0.100035
      ]
    }
  },
  {
    "name": "Electronics (General)",
    "global": {
      "firms": 1481,
      "revGrowth": 0.06762,
      "operatingMargin": 0.062852,
      "roic": 0.082383,
      "effectiveTax": 0.206931,
      "unleveredBeta": 1.568505,
      "stdDev": 0.443747,
      "wacc": 0.11876,
      "salesToCapital": 1.696702
    },
    "us": {
      "firms": 114,
      "revGrowth": 0.072683,
      "operatingMargin": 0.104232,
      "roic": 0.179117,
      "effectiveTax": 0.203222,
      "unleveredBeta": 0.937455,
      "stdDev": 0.518388,
      "wacc": 0.078548,
      "salesToCapital": 2.383494
    },
    "quartiles": {
      "revGrowth": [
        0.0548,
        0.123,
        0.251
      ],
      "operatingMargin": [
        -0.051541,
        0.037451,
        0.100783
      ],
      "salesToCapital": [
        0.644421,
        1.135128,
        1.872349
      ],
      "wacc": [
        0.11146,
        0.117021,
        0.11956
      ]
    }
  },
  {
    "name": "Engineering/Construction",
    "global": {
      "firms": 1390,
      "revGrowth": 0.103902,
      "operatingMargin": 0.051033,
      "roic": 0.071914,
      "effectiveTax": 0.234939,
      "unleveredBeta": 0.759317,
      "stdDev": 0.401333,
      "wacc": 0.07299,
      "salesToCapital": 1.86222
    },
    "us": {
      "firms": 48,
      "revGrowth": 0.117011,
      "operatingMargin": 0.064877,
      "roic": 0.253176,
      "effectiveTax": 0.239481,
      "unleveredBeta": 1.137437,
      "stdDev": 0.459236,
      "wacc": 0.086855,
      "salesToCapital": 4.361449
    },
    "quartiles": {
      "revGrowth": [
        0.032,
        0.0804,
        0.156
      ],
      "operatingMargin": [
        0.006938,
        0.053412,
        0.106763
      ],
      "salesToCapital": [
        0.780583,
        1.716442,
        3.180778
      ],
      "wacc": [
        0.075375,
        0.0783,
        0.09028
      ]
    }
  },
  {
    "name": "Entertainment",
    "global": {
      "firms": 733,
      "revGrowth": 0.098965,
      "operatingMargin": 0.116437,
      "roic": 0.110408,
      "effectiveTax": 0.168858,
      "unleveredBeta": 0.982077,
      "stdDev": 0.475423,
      "wacc": 0.090674,
      "salesToCapital": 1.203186
    },
    "us": {
      "firms": 92,
      "revGrowth": 0.164308,
      "operatingMargin": 0.106048,
      "roic": 0.124206,
      "effectiveTax": 0.126047,
      "unleveredBeta": 0.762847,
      "stdDev": 0.487066,
      "wacc": 0.071275,
      "salesToCapital": 1.391406
    },
    "quartiles": {
      "revGrowth": [
        0.0256,
        0.0741,
        0.176
      ],
      "operatingMargin": [
        -0.233288,
        0.001508,
        0.117367
      ],
      "salesToCapital": [
        0.451489,
        1.016618,
        2.288922
      ],
      "wacc": [
        0.082647,
        0.087838,
        0.091063
      ]
    }
  },
  {
    "name": "Environmental & Waste Services",
    "global": {
      "firms": 397,
      "revGrowth": 0.123195,
      "operatingMargin": 0.112733,
      "roic": 0.104107,
      "effectiveTax": 0.218858,
      "unleveredBeta": 0.907997,
      "stdDev": 0.439779,
      "wacc": 0.086164,
      "salesToCapital": 1.03875
    },
    "us": {
      "firms": 53,
      "revGrowth": 0.217022,
      "operatingMargin": 0.146086,
      "roic": 0.317548,
      "effectiveTax": 0.209164,
      "unleveredBeta": 0.824769,
      "stdDev": 0.549127,
      "wacc": 0.074254,
      "salesToCapital": 2.299851
    },
    "quartiles": {
      "revGrowth": [
        0.0304,
        0.0982,
        0.238
      ],
      "operatingMargin": [
        -0.07619,
        0.045768,
        0.125831
      ],
      "salesToCapital": [
        0.361762,
        0.847715,
        2.214116
      ],
      "wacc": [
        0.07917,
        0.083166,
        0.085757
      ]
    }
  },
  {
    "name": "Farming/Agriculture",
    "global": {
      "firms": 428,
      "revGrowth": 0.147806,
      "operatingMargin": 0.063909,
      "roic": 0.067789,
      "effectiveTax": 0.228747,
      "unleveredBeta": 0.492671,
      "stdDev": 0.361668,
      "wacc": 0.064556,
      "salesToCapital": 1.297762
    },
    "us": {
      "firms": 35,
      "revGrowth": 0.14022,
      "operatingMargin": 0.054453,
      "roic": 0.072779,
      "effectiveTax": 0.20341,
      "unleveredBeta": 0.845784,
      "stdDev": 0.507938,
      "wacc": 0.072728,
      "salesToCapital": 1.479435
    },
    "quartiles": {
      "revGrowth": [
        0.0251,
        0.0549,
        0.105
      ],
      "operatingMargin": [
        0.006235,
        0.064517,
        0.152088
      ],
      "salesToCapital": [
        0.584849,
        1.043518,
        1.90048
      ],
      "wacc": [
        0.062476,
        0.067962,
        0.074301
      ]
    }
  },
  {
    "name": "Financial Svcs. (Non-bank & Insurance)",
    "global": {
      "firms": 1138,
      "revGrowth": 0.170246,
      "operatingMargin": 0.141256,
      "roic": 0.0,
      "effectiveTax": 0.17405,
      "unleveredBeta": 0.295115,
      "stdDev": 0.413445,
      "wacc": 0.054833,
      "salesToCapital": 0.093708
    },
    "us": {
      "firms": 176,
      "revGrowth": 0.112979,
      "operatingMargin": 0.184839,
      "roic": 0.0,
      "effectiveTax": 0.193086,
      "unleveredBeta": 0.327708,
      "stdDev": 0.424692,
      "wacc": 0.050028,
      "salesToCapital": 0.070856
    },
    "quartiles": {
      "revGrowth": [
        0.0409,
        0.0903,
        0.175
      ],
      "operatingMargin": [
        0.0,
        0.0,
        0.163032
      ],
      "salesToCapital": [
        0.083689,
        0.229808,
        0.898594
      ],
      "wacc": [
        0.052655,
        0.058582,
        0.061403
      ]
    }
  },
  {
    "name": "Food Processing",
    "global": {
      "firms": 1450,
      "revGrowth": 0.096518,
      "operatingMargin": 0.085358,
      "roic": 0.119735,
      "effectiveTax": 0.225173,
      "unleveredBeta": 0.560225,
      "stdDev": 0.339048,
      "wacc": 0.068144,
      "salesToCapital": 1.708538
    },
    "us": {
      "firms": 78,
      "revGrowth": 0.07158,
      "operatingMargin": 0.106307,
      "roic": 0.159497,
      "effectiveTax": 0.228097,
      "unleveredBeta": 0.469424,
      "stdDev": 0.434676,
      "wacc": 0.057894,
      "salesToCapital": 1.709199
    },
    "quartiles": {
      "revGrowth": [
        0.0199,
        0.0543,
        0.115
      ],
      "operatingMargin": [
        0.013566,
        0.052531,
        0.102113
      ],
      "salesToCapital": [
        0.904694,
        1.539946,
        2.466922
      ],
      "wacc": [
        0.066154,
        0.07178,
        0.079118
      ]
    }
  },
  {
    "name": "Food Wholesalers",
    "global": {
      "firms": 183,
      "revGrowth": 0.175662,
      "operatingMargin": 0.02542,
      "roic": 0.10675,
      "effectiveTax": 0.241361,
      "unleveredBeta": 0.498877,
      "stdDev": 0.359907,
      "wacc": 0.065195,
      "salesToCapital": 5.170336
    },
    "us": {
      "firms": 13,
      "revGrowth": 0.132767,
      "operatingMargin": 0.026135,
      "roic": 0.17837,
      "effectiveTax": 0.236761,
      "unleveredBeta": 0.64776,
      "stdDev": 0.339782,
      "wacc": 0.065322,
      "salesToCapital": 7.71291
    },
    "quartiles": {
      "revGrowth": [
        0.0282,
        0.044,
        0.077
      ],
      "operatingMargin": [
        0.004959,
        0.027414,
        0.050394
      ],
      "salesToCapital": [
        1.148845,
        3.217266,
        6.28167
      ],
      "wacc": [
        0.062574,
        0.067171,
        0.073781
      ]
    }
  },
  {
    "name": "Furn/Home Furnishings",
    "global": {
      "firms": 383,
      "revGrowth": 0.058266,
      "operatingMargin": 0.076458,
      "roic": 0.126078,
      "effectiveTax": 0.176328,
      "unleveredBeta": 0.938384,
      "stdDev": 0.37312,
      "wacc": 0.083564,
      "salesToCapital": 2.273002
    },
    "us": {
      "firms": 27,
      "revGrowth": 0.009874,
      "operatingMargin": 0.065857,
      "roic": 0.105874,
      "effectiveTax": 0.290777,
      "unleveredBeta": 0.65213,
      "stdDev": 0.515099,
      "wacc": 0.065349,
      "salesToCapital": 1.958544
    },
    "quartiles": {
      "revGrowth": [
        0.0148,
        0.0534,
        0.101
      ],
      "operatingMargin": [
        -0.001572,
        0.045049,
        0.093042
      ],
      "salesToCapital": [
        0.894105,
        1.470523,
        2.213841
      ],
      "wacc": [
        0.0845,
        0.087489,
        0.10147
      ]
    }
  },
  {
    "name": "Green & Renewable Energy",
    "global": {
      "firms": 258,
      "revGrowth": 0.154657,
      "operatingMargin": 0.277209,
      "roic": 0.054897,
      "effectiveTax": 0.168166,
      "unleveredBeta": 0.5668,
      "stdDev": 0.390257,
      "wacc": 0.068483,
      "salesToCapital": 0.22394
    },
    "us": {
      "firms": 15,
      "revGrowth": 0.17102,
      "operatingMargin": 0.198726,
      "roic": 0.036367,
      "effectiveTax": 0.0,
      "unleveredBeta": 0.472284,
      "stdDev": 0.651434,
      "wacc": 0.060418,
      "salesToCapital": 0.197995
    },
    "quartiles": {
      "revGrowth": [
        0.0265,
        0.0813,
        0.177
      ],
      "operatingMargin": [
        -0.007752,
        0.19499,
        0.357923
      ],
      "salesToCapital": [
        0.118249,
        0.209718,
        0.449487
      ],
      "wacc": [
        0.064619,
        0.070612,
        0.078739
      ]
    }
  },
  {
    "name": "Healthcare Products",
    "global": {
      "firms": 842,
      "revGrowth": 0.14872,
      "operatingMargin": 0.142749,
      "roic": 0.137004,
      "effectiveTax": 0.176082,
      "unleveredBeta": 1.11651,
      "stdDev": 0.483902,
      "wacc": 0.098587,
      "salesToCapital": 1.297937
    },
    "us": {
      "firms": 204,
      "revGrowth": 0.184107,
      "operatingMargin": 0.15339,
      "roic": 0.169808,
      "effectiveTax": 0.12774,
      "unleveredBeta": 0.856948,
      "stdDev": 0.617906,
      "wacc": 0.075449,
      "salesToCapital": 1.47695
    },
    "quartiles": {
      "revGrowth": [
        0.0446,
        0.11,
        0.233
      ],
      "operatingMargin": [
        -0.530864,
        0.010274,
        0.130726
      ],
      "salesToCapital": [
        0.468966,
        0.915718,
        1.616525
      ],
      "wacc": [
        0.087449,
        0.092526,
        0.096232
      ]
    }
  },
  {
    "name": "Healthcare Support Services",
    "global": {
      "firms": 478,
      "revGrowth": 0.099016,
      "operatingMargin": 0.031033,
      "roic": 0.207153,
      "effectiveTax": 0.237299,
      "unleveredBeta": 0.778672,
      "stdDev": 0.424026,
      "wacc": 0.077857,
      "salesToCapital": 8.01749
    },
    "us": {
      "firms": 104,
      "revGrowth": 0.131218,
      "operatingMargin": 0.029984,
      "roic": 0.31193,
      "effectiveTax": 0.229954,
      "unleveredBeta": 0.744875,
      "stdDev": 0.4724,
      "wacc": 0.068265,
      "salesToCapital": 11.746627
    },
    "quartiles": {
      "revGrowth": [
        0.0318,
        0.0681,
        0.149
      ],
      "operatingMargin": [
        -0.026066,
        0.033795,
        0.1016
      ],
      "salesToCapital": [
        1.004275,
        1.853087,
        4.195736
      ],
      "wacc": [
        0.073233,
        0.077543,
        0.084097
      ]
    }
  },
  {
    "name": "Heathcare Information and Technology",
    "global": {
      "firms": 430,
      "revGrowth": 0.129836,
      "operatingMargin": 0.147879,
      "roic": 0.125401,
      "effectiveTax": 0.169747,
      "unleveredBeta": 1.207249,
      "stdDev": 0.543531,
      "wacc": 0.103875,
      "salesToCapital": 1.086018
    },
    "us": {
      "firms": 115,
      "revGrowth": 0.155735,
      "operatingMargin": 0.147095,
      "roic": 0.137168,
      "effectiveTax": 0.150967,
      "unleveredBeta": 1.016325,
      "stdDev": 0.6378,
      "wacc": 0.082234,
      "salesToCapital": 1.245699
    },
    "quartiles": {
      "revGrowth": [
        0.0387,
        0.0978,
        0.187
      ],
      "operatingMargin": [
        -0.727532,
        -0.023282,
        0.123163
      ],
      "salesToCapital": [
        0.368053,
        0.892775,
        1.773658
      ],
      "wacc": [
        0.090683,
        0.095019,
        0.101041
      ]
    }
  },
  {
    "name": "Homebuilding",
    "global": {
      "firms": 160,
      "revGrowth": 0.071726,
      "operatingMargin": 0.107143,
      "roic": 0.103636,
      "effectiveTax": 0.247906,
      "unleveredBeta": 0.8224,
      "stdDev": 0.32374,
      "wacc": 0.079173,
      "salesToCapital": 1.269299
    },
    "us": {
      "firms": 30,
      "revGrowth": 0.098722,
      "operatingMargin": 0.12575,
      "roic": 0.149081,
      "effectiveTax": 0.236717,
      "unleveredBeta": 0.853223,
      "stdDev": 0.32794,
      "wacc": 0.072707,
      "salesToCapital": 1.421519
    },
    "quartiles": {
      "revGrowth": [
        -0.00768,
        0.0563,
        0.114
      ],
      "operatingMargin": [
        0.014206,
        0.074797,
        0.13425
      ],
      "salesToCapital": [
        0.612862,
        1.333916,
        2.395657
      ],
      "wacc": [
        0.07449,
        0.077654,
        0.083226
      ]
    }
  },
  {
    "name": "Hospitals/Healthcare Facilities",
    "global": {
      "firms": 249,
      "revGrowth": 0.142573,
      "operatingMargin": 0.12268,
      "roic": 0.132098,
      "effectiveTax": 0.204447,
      "unleveredBeta": 0.583851,
      "stdDev": 0.360006,
      "wacc": 0.069846,
      "salesToCapital": 1.363604
    },
    "us": {
      "firms": 31,
      "revGrowth": 0.159446,
      "operatingMargin": 0.133566,
      "roic": 0.22164,
      "effectiveTax": 0.213282,
      "unleveredBeta": 0.564859,
      "stdDev": 0.564569,
      "wacc": 0.061871,
      "salesToCapital": 1.950309
    },
    "quartiles": {
      "revGrowth": [
        0.0479,
        0.0943,
        0.162
      ],
      "operatingMargin": [
        0.037785,
        0.099579,
        0.163662
      ],
      "salesToCapital": [
        0.710272,
        1.078467,
        1.730585
      ],
      "wacc": [
        0.066451,
        0.071969,
        0.080353
      ]
    }
  },
  {
    "name": "Hotel/Gaming",
    "global": {
      "firms": 656,
      "revGrowth": 0.183808,
      "operatingMargin": 0.166641,
      "roic": 0.118046,
      "effectiveTax": 0.18994,
      "unleveredBeta": 0.656224,
      "stdDev": 0.392739,
      "wacc": 0.072591,
      "salesToCapital": 0.941731
    },
    "us": {
      "firms": 63,
      "revGrowth": 0.218171,
      "operatingMargin": 0.19388,
      "roic": 0.145751,
      "effectiveTax": 0.166152,
      "unleveredBeta": 0.875688,
      "stdDev": 0.396534,
      "wacc": 0.073553,
      "salesToCapital": 1.0399
    },
    "quartiles": {
      "revGrowth": [
        0.0329,
        0.0715,
        0.125
      ],
      "operatingMargin": [
        0.0,
        0.097935,
        0.194738
      ],
      "salesToCapital": [
        0.242734,
        0.577111,
        1.441193
      ],
      "wacc": [
        0.069907,
        0.07446,
        0.085829
      ]
    }
  },
  {
    "name": "Household Products",
    "global": {
      "firms": 588,
      "revGrowth": 0.082153,
      "operatingMargin": 0.161719,
      "roic": 0.230807,
      "effectiveTax": 0.235697,
      "unleveredBeta": 0.774144,
      "stdDev": 0.404177,
      "wacc": 0.080392,
      "salesToCapital": 1.793671
    },
    "us": {
      "firms": 110,
      "revGrowth": 0.080874,
      "operatingMargin": 0.186249,
      "roic": 0.344198,
      "effectiveTax": 0.207315,
      "unleveredBeta": 0.741077,
      "stdDev": 0.554638,
      "wacc": 0.070314,
      "salesToCapital": 2.214429
    },
    "quartiles": {
      "revGrowth": [
        0.0151,
        0.0585,
        0.135
      ],
      "operatingMargin": [
        -0.017367,
        0.057127,
        0.127158
      ],
      "salesToCapital": [
        0.774858,
        1.402027,
        2.504214
      ],
      "wacc": [
        0.073932,
        0.077923,
        0.085322
      ]
    }
  },
  {
    "name": "Information Services",
    "global": {
      "firms": 86,
      "revGrowth": 0.105159,
      "operatingMargin": 0.117833,
      "roic": 0.228135,
      "effectiveTax": 0.256891,
      "unleveredBeta": 0.873736,
      "stdDev": 0.380028,
      "wacc": 0.084046,
      "salesToCapital": 2.713109
    },
    "us": {
      "firms": 15,
      "revGrowth": 0.067709,
      "operatingMargin": 0.11886,
      "roic": 0.221743,
      "effectiveTax": 0.217393,
      "unleveredBeta": 0.756356,
      "stdDev": 0.323752,
      "wacc": 0.069958,
      "salesToCapital": 2.512143
    },
    "quartiles": {
      "revGrowth": [
        0.00592,
        0.0599,
        0.126
      ],
      "operatingMargin": [
        0.011689,
        0.07669,
        0.149541
      ],
      "salesToCapital": [
        0.969615,
        2.177494,
        3.228097
      ],
      "wacc": [
        0.078733,
        0.084409,
        0.100122
      ]
    }
  },
  {
    "name": "Insurance (General)",
    "global": {
      "firms": 204,
      "revGrowth": 0.114014,
      "operatingMargin": 0.154457,
      "roic": 0.25624,
      "effectiveTax": 0.248668,
      "unleveredBeta": 0.473078,
      "stdDev": 0.319894,
      "wacc": 0.062422,
      "salesToCapital": 1.959912
    },
    "us": {
      "firms": 21,
      "revGrowth": 0.118278,
      "operatingMargin": 0.213128,
      "roic": 0.445061,
      "effectiveTax": 0.223197,
      "unleveredBeta": 0.578072,
      "stdDev": 0.460702,
      "wacc": 0.063394,
      "salesToCapital": 2.409978
    },
    "quartiles": {
      "revGrowth": [
        0.0395,
        0.0788,
        0.175
      ],
      "operatingMargin": [
        0.050994,
        0.107618,
        0.204392
      ],
      "salesToCapital": [
        0.954226,
        1.698082,
        3.190502
      ],
      "wacc": [
        0.062539,
        0.065981,
        0.07466
      ]
    }
  },
  {
    "name": "Insurance (Life)",
    "global": {
      "firms": 143,
      "revGrowth": 0.062243,
      "operatingMargin": 0.172925,
      "roic": 0.14482,
      "effectiveTax": 0.169108,
      "unleveredBeta": 0.794848,
      "stdDev": 0.30013,
      "wacc": 0.06689,
      "salesToCapital": 1.0114
    },
    "us": {
      "firms": 20,
      "revGrowth": 0.02519,
      "operatingMargin": 0.106132,
      "roic": 0.107658,
      "effectiveTax": 0.186768,
      "unleveredBeta": 0.531748,
      "stdDev": 0.351519,
      "wacc": 0.056021,
      "salesToCapital": 1.192128
    },
    "quartiles": {
      "revGrowth": [
        0.0159,
        0.0483,
        0.1
      ],
      "operatingMargin": [
        0.051811,
        0.124231,
        0.233206
      ],
      "salesToCapital": [
        0.630588,
        1.371919,
        3.396545
      ],
      "wacc": [
        0.073076,
        0.079548,
        0.119501
      ]
    }
  },
  {
    "name": "Insurance (Prop/Cas.)",
    "global": {
      "firms": 248,
      "revGrowth": 0.127822,
      "operatingMargin": 0.152643,
      "roic": 0.180546,
      "effectiveTax": 0.208917,
      "unleveredBeta": 0.412371,
      "stdDev": 0.29536,
      "wacc": 0.060553,
      "salesToCapital": 1.465086
    },
    "us": {
      "firms": 57,
      "revGrowth": 0.087642,
      "operatingMargin": 0.152541,
      "roic": 0.18489,
      "effectiveTax": 0.215889,
      "unleveredBeta": 0.457023,
      "stdDev": 0.286969,
      "wacc": 0.057784,
      "salesToCapital": 1.480298
    },
    "quartiles": {
      "revGrowth": [
        0.0343,
        0.06,
        0.0985
      ],
      "operatingMargin": [
        0.073381,
        0.138302,
        0.205821
      ],
      "salesToCapital": [
        0.838942,
        1.479157,
        2.82291
      ],
      "wacc": [
        0.057761,
        0.064973,
        0.086304
      ]
    }
  },
  {
    "name": "Investments & Asset Management",
    "global": {
      "firms": 1315,
      "revGrowth": 0.177611,
      "operatingMargin": 0.250504,
      "roic": 0.082956,
      "effectiveTax": 0.175517,
      "unleveredBeta": 0.565713,
      "stdDev": 0.368567,
      "wacc": 0.067137,
      "salesToCapital": 0.359452
    },
    "us": {
      "firms": 283,
      "revGrowth": 0.056889,
      "operatingMargin": 0.255025,
      "roic": 0.142532,
      "effectiveTax": 0.185116,
      "unleveredBeta": 0.588064,
      "stdDev": 0.300423,
      "wacc": 0.061302,
      "salesToCapital": 0.589417
    },
    "quartiles": {
      "revGrowth": [
        0.00953,
        0.0758,
        0.162
      ],
      "operatingMargin": [
        0.0,
        0.178832,
        0.625407
      ],
      "salesToCapital": [
        0.000314,
        0.099374,
        0.588235
      ],
      "wacc": [
        0.06315,
        0.065555,
        0.07242
      ]
    }
  },
  {
    "name": "Machinery",
    "global": {
      "firms": 1553,
      "revGrowth": 0.086789,
      "operatingMargin": 0.103571,
      "roic": 0.118351,
      "effectiveTax": 0.221631,
      "unleveredBeta": 1.329622,
      "stdDev": 0.403399,
      "wacc": 0.107829,
      "salesToCapital": 1.480081
    },
    "us": {
      "firms": 105,
      "revGrowth": 0.103688,
      "operatingMargin": 0.15865,
      "roic": 0.244083,
      "effectiveTax": 0.212111,
      "unleveredBeta": 0.89403,
      "stdDev": 0.450341,
      "wacc": 0.076996,
      "salesToCapital": 1.951926
    },
    "quartiles": {
      "revGrowth": [
        0.0311,
        0.0797,
        0.161
      ],
      "operatingMargin": [
        -0.000145,
        0.064594,
        0.125493
      ],
      "salesToCapital": [
        0.718226,
        1.17726,
        1.782419
      ],
      "wacc": [
        0.100462,
        0.105996,
        0.107903
      ]
    }
  },
  {
    "name": "Metals & Mining",
    "global": {
      "firms": 1874,
      "revGrowth": 0.256041,
      "operatingMargin": 0.107254,
      "roic": 0.136578,
      "effectiveTax": 0.298387,
      "unleveredBeta": 1.12561,
      "stdDev": 0.747399,
      "wacc": 0.098076,
      "salesToCapital": 1.347302
    },
    "us": {
      "firms": 73,
      "revGrowth": 0.086707,
      "operatingMargin": 0.238543,
      "roic": 0.270436,
      "effectiveTax": 0.344628,
      "unleveredBeta": 1.010449,
      "stdDev": 0.775603,
      "wacc": 0.081974,
      "salesToCapital": 1.175716
    },
    "quartiles": {
      "revGrowth": [
        0.0608,
        0.124,
        0.236
      ],
      "operatingMargin": [
        0.0,
        0.002174,
        0.088348
      ],
      "salesToCapital": [
        0.0,
        0.0,
        0.558676
      ],
      "wacc": [
        0.08682,
        0.086837,
        0.092136
      ]
    }
  },
  {
    "name": "Office Equipment & Services",
    "global": {
      "firms": 139,
      "revGrowth": 0.046684,
      "operatingMargin": 0.077285,
      "roic": 0.126159,
      "effectiveTax": 0.254632,
      "unleveredBeta": 0.711301,
      "stdDev": 0.368722,
      "wacc": 0.073526,
      "salesToCapital": 2.088081
    },
    "us": {
      "firms": 14,
      "revGrowth": 0.0813,
      "operatingMargin": 0.107283,
      "roic": 0.182602,
      "effectiveTax": 0.237597,
      "unleveredBeta": 1.03819,
      "stdDev": 0.396076,
      "wacc": 0.079198,
      "salesToCapital": 2.205031
    },
    "quartiles": {
      "revGrowth": [
        0.0282,
        0.0461,
        0.0936
      ],
      "operatingMargin": [
        0.000426,
        0.050969,
        0.092341
      ],
      "salesToCapital": [
        0.818331,
        1.502736,
        2.379249
      ],
      "wacc": [
        0.072619,
        0.075821,
        0.088049
      ]
    }
  },
  {
    "name": "Oil/Gas (Integrated)",
    "global": {
      "firms": 34,
      "revGrowth": 0.102559,
      "operatingMargin": 0.14272,
      "roic": 0.138767,
      "effectiveTax": 0.440476,
      "unleveredBeta": 0.632468,
      "stdDev": 0.291247,
      "wacc": 0.071583,
      "salesToCapital": 1.368596
    },
    "us": {
      "firms": 4,
      "revGrowth": 0.0462,
      "operatingMargin": 0.112487,
      "roic": 0.084491,
      "effectiveTax": 0.314372,
      "unleveredBeta": 0.278004,
      "stdDev": 0.202683,
      "wacc": 0.05074,
      "salesToCapital": 1.024311
    },
    "quartiles": {
      "revGrowth": [
        -0.0468,
        -0.0312,
        -0.0181
      ],
      "operatingMargin": [
        0.050959,
        0.104077,
        0.155075
      ],
      "salesToCapital": [
        0.779873,
        1.309794,
        1.78264
      ],
      "wacc": [
        0.066791,
        0.070851,
        0.080929
      ]
    }
  },
  {
    "name": "Oil/Gas (Production and Exploration)",
    "global": {
      "firms": 539,
      "revGrowth": 0.224859,
      "operatingMargin": 0.285079,
      "roic": 0.148695,
      "effectiveTax": 0.350563,
      "unleveredBeta": 0.746385,
      "stdDev": 0.539181,
      "wacc": 0.077603,
      "salesToCapital": 0.5728
    },
    "us": {
      "firms": 142,
      "revGrowth": 0.176125,
      "operatingMargin": 0.254158,
      "roic": 0.137311,
      "effectiveTax": 0.253372,
      "unleveredBeta": 0.578541,
      "stdDev": 0.422192,
      "wacc": 0.062476,
      "salesToCapital": 0.574099
    },
    "quartiles": {
      "revGrowth": [
        -0.0437,
        0.048,
        0.233
      ],
      "operatingMargin": [
        -0.327632,
        0.121311,
        0.308123
      ],
      "salesToCapital": [
        0.080155,
        0.398061,
        0.695274
      ],
      "wacc": [
        0.069637,
        0.071225,
        0.075521
      ]
    }
  },
  {
    "name": "Oil/Gas Distribution",
    "global": {
      "firms": 186,
      "revGrowth": 0.095913,
      "operatingMargin": 0.172418,
      "roic": 0.091911,
      "effectiveTax": 0.186828,
      "unleveredBeta": 0.461154,
      "stdDev": 0.339574,
      "wacc": 0.063652,
      "salesToCapital": 0.604444
    },
    "us": {
      "firms": 23,
      "revGrowth": 0.201281,
      "operatingMargin": 0.257781,
      "roic": 0.123511,
      "effectiveTax": 0.203885,
      "unleveredBeta": 0.469256,
      "stdDev": 0.422404,
      "wacc": 0.057776,
      "salesToCapital": 0.521937
    },
    "quartiles": {
      "revGrowth": [
        0.00865,
        0.0573,
        0.111
      ],
      "operatingMargin": [
        0.013796,
        0.10944,
        0.24878
      ],
      "salesToCapital": [
        0.333184,
        0.798573,
        2.939227
      ],
      "wacc": [
        0.05891,
        0.065255,
        0.0716
      ]
    }
  },
  {
    "name": "Oilfield Svcs/Equip.",
    "global": {
      "firms": 431,
      "revGrowth": 0.116012,
      "operatingMargin": 0.050075,
      "roic": 0.090593,
      "effectiveTax": 0.230262,
      "unleveredBeta": 0.799651,
      "stdDev": 0.422138,
      "wacc": 0.078751,
      "salesToCapital": 2.098791
    },
    "us": {
      "firms": 97,
      "revGrowth": 0.107859,
      "operatingMargin": 0.046496,
      "roic": 0.11938,
      "effectiveTax": 0.185459,
      "unleveredBeta": 0.787058,
      "stdDev": 0.483164,
      "wacc": 0.070436,
      "salesToCapital": 2.792715
    },
    "quartiles": {
      "revGrowth": [
        -0.0372,
        0.0184,
        0.109
      ],
      "operatingMargin": [
        0.002487,
        0.033488,
        0.105111
      ],
      "salesToCapital": [
        0.786612,
        1.577862,
        3.121307
      ],
      "wacc": [
        0.071852,
        0.077135,
        0.088105
      ]
    }
  },
  {
    "name": "Packaging & Container",
    "global": {
      "firms": 438,
      "revGrowth": 0.078557,
      "operatingMargin": 0.07836,
      "roic": 0.092833,
      "effectiveTax": 0.232554,
      "unleveredBeta": 0.575552,
      "stdDev": 0.344117,
      "wacc": 0.068746,
      "salesToCapital": 1.425153
    },
    "us": {
      "firms": 19,
      "revGrowth": 0.04663,
      "operatingMargin": 0.095756,
      "roic": 0.148169,
      "effectiveTax": 0.235752,
      "unleveredBeta": 0.748992,
      "stdDev": 0.254479,
      "wacc": 0.067456,
      "salesToCapital": 1.840381
    },
    "quartiles": {
      "revGrowth": [
        0.00209,
        0.0571,
        0.104
      ],
      "operatingMargin": [
        0.013578,
        0.051261,
        0.093701
      ],
      "salesToCapital": [
        0.814923,
        1.208867,
        1.770609
      ],
      "wacc": [
        0.067592,
        0.075395,
        0.079753
      ]
    }
  },
  {
    "name": "Paper/Forest Products",
    "global": {
      "firms": 271,
      "revGrowth": 0.069213,
      "operatingMargin": 0.042966,
      "roic": 0.029128,
      "effectiveTax": 0.222558,
      "unleveredBeta": 0.610654,
      "stdDev": 0.36751,
      "wacc": 0.069181,
      "salesToCapital": 0.793649
    },
    "us": {
      "firms": 6,
      "revGrowth": -0.0034,
      "operatingMargin": 0.063448,
      "roic": 0.104142,
      "effectiveTax": 0.258427,
      "unleveredBeta": 0.769675,
      "stdDev": 0.569445,
      "wacc": 0.069291,
      "salesToCapital": 1.731798
    },
    "quartiles": {
      "revGrowth": [
        -0.00868,
        0.0246,
        0.0709
      ],
      "operatingMargin": [
        -0.01711,
        0.027083,
        0.062195
      ],
      "salesToCapital": [
        0.5712,
        0.895393,
        1.392699
      ],
      "wacc": [
        0.067236,
        0.07113,
        0.081213
      ]
    }
  },
  {
    "name": "Power",
    "global": {
      "firms": 486,
      "revGrowth": 0.101561,
      "operatingMargin": 0.151635,
      "roic": 0.070177,
      "effectiveTax": 0.203246,
      "unleveredBeta": 0.455293,
      "stdDev": 0.306094,
      "wacc": 0.06277,
      "salesToCapital": 0.56561
    },
    "us": {
      "firms": 46,
      "revGrowth": 0.067353,
      "operatingMargin": 0.2147,
      "roic": 0.069219,
      "effectiveTax": 0.130137,
      "unleveredBeta": 0.314578,
      "stdDev": 0.2538,
      "wacc": 0.050143,
      "salesToCapital": 0.371734
    },
    "quartiles": {
      "revGrowth": [
        -0.00362,
        0.0358,
        0.0792
      ],
      "operatingMargin": [
        0.054894,
        0.117157,
        0.207329
      ],
      "salesToCapital": [
        0.371982,
        0.65159,
        1.322945
      ],
      "wacc": [
        0.059867,
        0.062927,
        0.071747
      ]
    }
  },
  {
    "name": "Precious Metals",
    "global": {
      "firms": 777,
      "revGrowth": 0.374625,
      "operatingMargin": 0.249436,
      "roic": 0.215301,
      "effectiveTax": 0.280789,
      "unleveredBeta": 1.373938,
      "stdDev": 0.798937,
      "wacc": 0.112536,
      "salesToCapital": 0.917643
    },
    "us": {
      "firms": 56,
      "revGrowth": 0.460455,
      "operatingMargin": 0.403888,
      "roic": 0.254516,
      "effectiveTax": 0.287466,
      "unleveredBeta": 0.830896,
      "stdDev": 0.699472,
      "wacc": 0.074662,
      "salesToCapital": 0.677796
    },
    "quartiles": {
      "revGrowth": [
        0.257,
        0.375,
        0.638
      ],
      "operatingMargin": [
        0.0,
        0.062106,
        0.326394
      ],
      "salesToCapital": [
        0.0,
        0.0,
        0.410714
      ],
      "wacc": [
        0.097508,
        0.097599,
        0.097789
      ]
    }
  },
  {
    "name": "Publishing & Newspapers",
    "global": {
      "firms": 307,
      "revGrowth": 0.030572,
      "operatingMargin": 0.073816,
      "roic": 0.093222,
      "effectiveTax": 0.265407,
      "unleveredBeta": 0.778789,
      "stdDev": 0.361768,
      "wacc": 0.076213,
      "salesToCapital": 1.559201
    },
    "us": {
      "firms": 19,
      "revGrowth": 0.000399,
      "operatingMargin": 0.099827,
      "roic": 0.176328,
      "effectiveTax": 0.268008,
      "unleveredBeta": 0.511884,
      "stdDev": 0.359253,
      "wacc": 0.059471,
      "salesToCapital": 2.16489
    },
    "quartiles": {
      "revGrowth": [
        -0.00617,
        0.0338,
        0.0592
      ],
      "operatingMargin": [
        -0.050904,
        0.040439,
        0.103092
      ],
      "salesToCapital": [
        0.672963,
        1.302452,
        2.307195
      ],
      "wacc": [
        0.076073,
        0.079136,
        0.088682
      ]
    }
  },
  {
    "name": "R.E.I.T.",
    "global": {
      "firms": 643,
      "revGrowth": 0.114944,
      "operatingMargin": 0.319164,
      "roic": 0.036623,
      "effectiveTax": 0.051004,
      "unleveredBeta": 0.361711,
      "stdDev": 0.228122,
      "wacc": 0.057653,
      "salesToCapital": 0.127079
    },
    "us": {
      "firms": 190,
      "revGrowth": 0.125903,
      "operatingMargin": 0.246434,
      "roic": 0.032031,
      "effectiveTax": 0.03513,
      "unleveredBeta": 0.400542,
      "stdDev": 0.263693,
      "wacc": 0.053177,
      "salesToCapital": 0.146543
    },
    "quartiles": {
      "revGrowth": [
        -0.012,
        0.0302,
        0.0873
      ],
      "operatingMargin": [
        0.185846,
        0.5,
        0.6478
      ],
      "salesToCapital": [
        0.063293,
        0.089949,
        0.13501
      ],
      "wacc": [
        0.053288,
        0.05538,
        0.06261
      ]
    }
  },
  {
    "name": "Real Estate (Development)",
    "global": {
      "firms": 895,
      "revGrowth": 0.109279,
      "operatingMargin": 0.03464,
      "roic": 0.012077,
      "effectiveTax": 0.295343,
      "unleveredBeta": 0.445943,
      "stdDev": 0.431638,
      "wacc": 0.05977,
      "salesToCapital": 0.411478
    },
    "us": {
      "firms": 14,
      "revGrowth": 0.286083,
      "operatingMargin": 0.215266,
      "roic": 0.070434,
      "effectiveTax": 0.252907,
      "unleveredBeta": 0.564104,
      "stdDev": 0.521023,
      "wacc": 0.058234,
      "salesToCapital": 0.349511
    },
    "quartiles": {
      "revGrowth": [
        -0.0411,
        0.0573,
        0.198
      ],
      "operatingMargin": [
        -0.096057,
        0.08385,
        0.223214
      ],
      "salesToCapital": [
        0.112356,
        0.254179,
        0.584913
      ],
      "wacc": [
        0.061644,
        0.06772,
        0.070977
      ]
    }
  },
  {
    "name": "Real Estate (General/Diversified)",
    "global": {
      "firms": 312,
      "revGrowth": 0.116949,
      "operatingMargin": 0.14919,
      "roic": 0.035903,
      "effectiveTax": 0.244292,
      "unleveredBeta": 0.597642,
      "stdDev": 0.335145,
      "wacc": 0.068902,
      "salesToCapital": 0.269298
    },
    "us": {
      "firms": 12,
      "revGrowth": 0.095968,
      "operatingMargin": 0.214517,
      "roic": 0.051949,
      "effectiveTax": 0.170342,
      "unleveredBeta": 0.626954,
      "stdDev": 0.312095,
      "wacc": 0.062503,
      "salesToCapital": 0.246662
    },
    "quartiles": {
      "revGrowth": [
        0.0316,
        0.0835,
        0.166
      ],
      "operatingMargin": [
        0.038744,
        0.167437,
        0.338734
      ],
      "salesToCapital": [
        0.0788,
        0.193283,
        0.452421
      ],
      "wacc": [
        0.066929,
        0.070118,
        0.079901
      ]
    }
  },
  {
    "name": "Real Estate (Operations & Services)",
    "global": {
      "firms": 752,
      "revGrowth": 0.106952,
      "operatingMargin": 0.173987,
      "roic": 0.041946,
      "effectiveTax": 0.188446,
      "unleveredBeta": 0.514124,
      "stdDev": 0.362706,
      "wacc": 0.065251,
      "salesToCapital": 0.277251
    },
    "us": {
      "firms": 54,
      "revGrowth": 0.126271,
      "operatingMargin": 0.028508,
      "roic": 0.059427,
      "effectiveTax": 0.195804,
      "unleveredBeta": 0.857586,
      "stdDev": 0.505596,
      "wacc": 0.074084,
      "salesToCapital": 2.516899
    },
    "quartiles": {
      "revGrowth": [
        0.0235,
        0.0689,
        0.143
      ],
      "operatingMargin": [
        0.047269,
        0.272785,
        0.577031
      ],
      "salesToCapital": [
        0.069534,
        0.128305,
        0.537195
      ],
      "wacc": [
        0.060788,
        0.065221,
        0.07362
      ]
    }
  },
  {
    "name": "Recreation",
    "global": {
      "firms": 332,
      "revGrowth": 0.087715,
      "operatingMargin": 0.105169,
      "roic": 0.095303,
      "effectiveTax": 0.261924,
      "unleveredBeta": 0.889971,
      "stdDev": 0.388764,
      "wacc": 0.082888,
      "salesToCapital": 1.205564
    },
    "us": {
      "firms": 49,
      "revGrowth": 0.091408,
      "operatingMargin": 0.096933,
      "roic": 0.080245,
      "effectiveTax": 0.259802,
      "unleveredBeta": 0.736499,
      "stdDev": 0.483081,
      "wacc": 0.067577,
      "salesToCapital": 1.242007
    },
    "quartiles": {
      "revGrowth": [
        0.0219,
        0.0622,
        0.104
      ],
      "operatingMargin": [
        -0.001456,
        0.065945,
        0.143984
      ],
      "salesToCapital": [
        0.61027,
        1.132789,
        1.928635
      ],
      "wacc": [
        0.078522,
        0.082941,
        0.085153
      ]
    }
  },
  {
    "name": "Reinsurance",
    "global": {
      "firms": 32,
      "revGrowth": 0.082748,
      "operatingMargin": 0.133212,
      "roic": 0.174544,
      "effectiveTax": 0.229603,
      "unleveredBeta": 0.952668,
      "stdDev": 0.305715,
      "wacc": 0.086424,
      "salesToCapital": 1.59309
    },
    "us": {
      "firms": 1,
      "revGrowth": 0.0939,
      "operatingMargin": 0.07214,
      "roic": 0.101443,
      "effectiveTax": 0.303586,
      "unleveredBeta": 0.577702,
      "stdDev": 0.192114,
      "wacc": 0.056354,
      "salesToCapital": 2.013612
    },
    "quartiles": {
      "revGrowth": [
        0.00042,
        0.0294,
        0.088
      ],
      "operatingMargin": [
        0.07234,
        0.150262,
        0.196133
      ],
      "salesToCapital": [
        0.840186,
        1.055722,
        2.013612
      ],
      "wacc": [
        0.087152,
        0.092901,
        0.10323
      ]
    }
  },
  {
    "name": "Restaurant/Dining",
    "global": {
      "firms": 410,
      "revGrowth": 0.089047,
      "operatingMargin": 0.09509,
      "roic": 0.141839,
      "effectiveTax": 0.229602,
      "unleveredBeta": 0.660626,
      "stdDev": 0.331408,
      "wacc": 0.073965,
      "salesToCapital": 1.995422
    },
    "us": {
      "firms": 64,
      "revGrowth": 0.139354,
      "operatingMargin": 0.157879,
      "roic": 0.183604,
      "effectiveTax": 0.213058,
      "unleveredBeta": 0.783007,
      "stdDev": 0.411495,
      "wacc": 0.071576,
      "salesToCapital": 1.512857
    },
    "quartiles": {
      "revGrowth": [
        0.0356,
        0.0749,
        0.13
      ],
      "operatingMargin": [
        -0.004482,
        0.044109,
        0.087618
      ],
      "salesToCapital": [
        1.194261,
        2.055336,
        3.543269
      ],
      "wacc": [
        0.068036,
        0.071291,
        0.072927
      ]
    }
  },
  {
    "name": "Retail (Automotive)",
    "global": {
      "firms": 212,
      "revGrowth": 0.10984,
      "operatingMargin": 0.051514,
      "roic": 0.104741,
      "effectiveTax": 0.233941,
      "unleveredBeta": 0.629806,
      "stdDev": 0.370703,
      "wacc": 0.071508,
      "salesToCapital": 2.53732
    },
    "us": {
      "firms": 34,
      "revGrowth": 0.15422,
      "operatingMargin": 0.062439,
      "roic": 0.121905,
      "effectiveTax": 0.225225,
      "unleveredBeta": 0.713249,
      "stdDev": 0.445821,
      "wacc": 0.067753,
      "salesToCapital": 2.341077
    },
    "quartiles": {
      "revGrowth": [
        0.0133,
        0.0506,
        0.115
      ],
      "operatingMargin": [
        0.007948,
        0.030209,
        0.054897
      ],
      "salesToCapital": [
        1.263456,
        2.548958,
        4.237928
      ],
      "wacc": [
        0.066657,
        0.070351,
        0.081691
      ]
    }
  },
  {
    "name": "Retail (Building Supply)",
    "global": {
      "firms": 121,
      "revGrowth": 0.043942,
      "operatingMargin": 0.1059,
      "roic": 0.231415,
      "effectiveTax": 0.246617,
      "unleveredBeta": 0.804654,
      "stdDev": 0.343184,
      "wacc": 0.082481,
      "salesToCapital": 2.742827
    },
    "us": {
      "firms": 14,
      "revGrowth": 0.007334,
      "operatingMargin": 0.119385,
      "roic": 0.349466,
      "effectiveTax": 0.24094,
      "unleveredBeta": 1.317657,
      "stdDev": 0.458835,
      "wacc": 0.095075,
      "salesToCapital": 3.407057
    },
    "quartiles": {
      "revGrowth": [
        0.0259,
        0.0552,
        0.0892
      ],
      "operatingMargin": [
        0.011281,
        0.042495,
        0.109668
      ],
      "salesToCapital": [
        1.172126,
        1.850215,
        3.428681
      ],
      "wacc": [
        0.073017,
        0.078076,
        0.089194
      ]
    }
  },
  {
    "name": "Retail (Distributors)",
    "global": {
      "firms": 1079,
      "revGrowth": 0.169793,
      "operatingMargin": 0.047892,
      "roic": 0.072562,
      "effectiveTax": 0.224332,
      "unleveredBeta": 0.642787,
      "stdDev": 0.386026,
      "wacc": 0.071558,
      "salesToCapital": 1.827762
    },
    "us": {
      "firms": 62,
      "revGrowth": 0.101152,
      "operatingMargin": 0.100972,
      "roic": 0.16114,
      "effectiveTax": 0.234042,
      "unleveredBeta": 0.801632,
      "stdDev": 0.392924,
      "wacc": 0.072157,
      "salesToCapital": 1.830131
    },
    "quartiles": {
      "revGrowth": [
        0.0225,
        0.0507,
        0.0968
      ],
      "operatingMargin": [
        0.001134,
        0.032154,
        0.08181
      ],
      "salesToCapital": [
        0.699495,
        1.746888,
        3.364326
      ],
      "wacc": [
        0.068687,
        0.072557,
        0.083875
      ]
    }
  },
  {
    "name": "Retail (General)",
    "global": {
      "firms": 252,
      "revGrowth": 0.025062,
      "operatingMargin": 0.064743,
      "roic": 0.117235,
      "effectiveTax": 0.19146,
      "unleveredBeta": 0.937278,
      "stdDev": 0.361524,
      "wacc": 0.088851,
      "salesToCapital": 2.725517
    },
    "us": {
      "firms": 23,
      "revGrowth": 0.099218,
      "operatingMargin": 0.068023,
      "roic": 0.135908,
      "effectiveTax": 0.199328,
      "unleveredBeta": 0.780928,
      "stdDev": 0.433427,
      "wacc": 0.072661,
      "salesToCapital": 3.506318
    },
    "quartiles": {
      "revGrowth": [
        0.0275,
        0.0629,
        0.104
      ],
      "operatingMargin": [
        0.002519,
        0.041809,
        0.086408
      ],
      "salesToCapital": [
        0.676271,
        1.721348,
        3.183288
      ],
      "wacc": [
        0.080213,
        0.084502,
        0.087673
      ]
    }
  },
  {
    "name": "Retail (Grocery and Food)",
    "global": {
      "firms": 215,
      "revGrowth": 0.055063,
      "operatingMargin": 0.037796,
      "roic": 0.100774,
      "effectiveTax": 0.258315,
      "unleveredBeta": 0.690517,
      "stdDev": 0.361904,
      "wacc": 0.074332,
      "salesToCapital": 3.499863
    },
    "us": {
      "firms": 15,
      "revGrowth": -0.02634,
      "operatingMargin": 0.022919,
      "roic": 0.067632,
      "effectiveTax": 0.168325,
      "unleveredBeta": 0.848361,
      "stdDev": 0.494229,
      "wacc": 0.072387,
      "salesToCapital": 4.647897
    },
    "quartiles": {
      "revGrowth": [
        0.026,
        0.0511,
        0.0909
      ],
      "operatingMargin": [
        0.008902,
        0.031448,
        0.053045
      ],
      "salesToCapital": [
        2.139208,
        3.186099,
        4.567669
      ],
      "wacc": [
        0.068963,
        0.072816,
        0.082062
      ]
    }
  },
  {
    "name": "Retail (REITs)",
    "global": {
      "firms": 113,
      "revGrowth": 0.101164,
      "operatingMargin": 0.500156,
      "roic": 0.050884,
      "effectiveTax": 0.07114,
      "unleveredBeta": 0.40731,
      "stdDev": 0.178136,
      "wacc": 0.059955,
      "salesToCapital": 0.111034
    },
    "us": {
      "firms": 26,
      "revGrowth": 0.131436,
      "operatingMargin": 0.402483,
      "roic": 0.05164,
      "effectiveTax": 0.015307,
      "unleveredBeta": 0.442716,
      "stdDev": 0.187689,
      "wacc": 0.055749,
      "salesToCapital": 0.135814
    },
    "quartiles": {
      "revGrowth": [
        0.0238,
        0.0477,
        0.0747
      ],
      "operatingMargin": [
        0.379796,
        0.580241,
        0.667617
      ],
      "salesToCapital": [
        0.081776,
        0.103933,
        0.137974
      ],
      "wacc": [
        0.054156,
        0.056472,
        0.063546
      ]
    }
  },
  {
    "name": "Retail (Special Lines)",
    "global": {
      "firms": 649,
      "revGrowth": 0.086406,
      "operatingMargin": 0.074083,
      "roic": 0.170016,
      "effectiveTax": 0.248452,
      "unleveredBeta": 0.903639,
      "stdDev": 0.397456,
      "wacc": 0.085743,
      "salesToCapital": 2.720701
    },
    "us": {
      "firms": 94,
      "revGrowth": 0.069604,
      "operatingMargin": 0.077274,
      "roic": 0.215391,
      "effectiveTax": 0.24415,
      "unleveredBeta": 1.001878,
      "stdDev": 0.532452,
      "wacc": 0.080101,
      "salesToCapital": 2.988447
    },
    "quartiles": {
      "revGrowth": [
        0.0266,
        0.0644,
        0.126
      ],
      "operatingMargin": [
        0.000483,
        0.040137,
        0.091009
      ],
      "salesToCapital": [
        1.391018,
        2.329651,
        4.247891
      ],
      "wacc": [
        0.077167,
        0.082774,
        0.089544
      ]
    }
  },
  {
    "name": "Rubber& Tires",
    "global": {
      "firms": 91,
      "revGrowth": 0.092108,
      "operatingMargin": 0.07305,
      "roic": 0.082763,
      "effectiveTax": 0.281349,
      "unleveredBeta": 0.780747,
      "stdDev": 0.301312,
      "wacc": 0.077357,
      "salesToCapital": 1.45185
    },
    "us": {
      "firms": 3,
      "revGrowth": -0.13225,
      "operatingMargin": 0.022424,
      "roic": 0.031681,
      "effectiveTax": 0.0,
      "unleveredBeta": 0.154358,
      "stdDev": 0.507672,
      "wacc": 0.044795,
      "salesToCapital": 1.394168
    },
    "quartiles": {
      "revGrowth": [
        0.0177,
        0.0824,
        0.132
      ],
      "operatingMargin": [
        0.02503,
        0.057527,
        0.09487
      ],
      "salesToCapital": [
        0.944118,
        1.322956,
        1.762418
      ],
      "wacc": [
        0.076292,
        0.08111,
        0.093158
      ]
    }
  },
  {
    "name": "Semiconductor",
    "global": {
      "firms": 675,
      "revGrowth": 0.078109,
      "operatingMargin": 0.269904,
      "roic": 0.205364,
      "effectiveTax": 0.160832,
      "unleveredBeta": 1.868897,
      "stdDev": 0.450813,
      "wacc": 0.141185,
      "salesToCapital": 1.109328
    },
    "us": {
      "firms": 66,
      "revGrowth": 0.111771,
      "operatingMargin": 0.353278,
      "roic": 0.27227,
      "effectiveTax": 0.157904,
      "unleveredBeta": 1.504649,
      "stdDev": 0.558272,
      "wacc": 0.105506,
      "salesToCapital": 1.206668
    },
    "quartiles": {
      "revGrowth": [
        0.0739,
        0.18,
        0.322
      ],
      "operatingMargin": [
        -0.150335,
        0.014395,
        0.11511
      ],
      "salesToCapital": [
        0.488595,
        0.887179,
        1.640402
      ],
      "wacc": [
        0.127048,
        0.132174,
        0.134024
      ]
    }
  },
  {
    "name": "Semiconductor Equip",
    "global": {
      "firms": 391,
      "revGrowth": 0.110854,
      "operatingMargin": 0.202799,
      "roic": 0.171563,
      "effectiveTax": 0.190983,
      "unleveredBeta": 2.117252,
      "stdDev": 0.459891,
      "wacc": 0.153105,
      "salesToCapital": 1.233775
    },
    "us": {
      "firms": 31,
      "revGrowth": 0.093788,
      "operatingMargin": 0.261712,
      "roic": 0.284045,
      "effectiveTax": 0.17066,
      "unleveredBeta": 1.391691,
      "stdDev": 0.500774,
      "wacc": 0.098936,
      "salesToCapital": 1.851109
    },
    "quartiles": {
      "revGrowth": [
        0.0622,
        0.125,
        0.238
      ],
      "operatingMargin": [
        -0.037722,
        0.076733,
        0.17951
      ],
      "salesToCapital": [
        0.494845,
        0.865031,
        1.435479
      ],
      "wacc": [
        0.135338,
        0.142178,
        0.145574
      ]
    }
  },
  {
    "name": "Shipbuilding & Marine",
    "global": {
      "firms": 359,
      "revGrowth": 0.097476,
      "operatingMargin": 0.143445,
      "roic": 0.088414,
      "effectiveTax": 0.140206,
      "unleveredBeta": 0.787125,
      "stdDev": 0.337811,
      "wacc": 0.075307,
      "salesToCapital": 0.713655
    },
    "us": {
      "firms": 8,
      "revGrowth": -0.00118,
      "operatingMargin": 0.126021,
      "roic": 0.119923,
      "effectiveTax": 0.20578,
      "unleveredBeta": 0.660767,
      "stdDev": 0.500868,
      "wacc": 0.066936,
      "salesToCapital": 0.936401
    },
    "quartiles": {
      "revGrowth": [
        -0.0176,
        0.0245,
        0.0864
      ],
      "operatingMargin": [
        0.03277,
        0.12311,
        0.235603
      ],
      "salesToCapital": [
        0.343455,
        0.59907,
        1.11109
      ],
      "wacc": [
        0.075977,
        0.080604,
        0.093843
      ]
    }
  },
  {
    "name": "Shoe",
    "global": {
      "firms": 84,
      "revGrowth": 0.063838,
      "operatingMargin": 0.088035,
      "roic": 0.152918,
      "effectiveTax": 0.214475,
      "unleveredBeta": 0.893819,
      "stdDev": 0.424223,
      "wacc": 0.08519,
      "salesToCapital": 2.114924
    },
    "us": {
      "firms": 11,
      "revGrowth": 0.124273,
      "operatingMargin": 0.090349,
      "roic": 0.209297,
      "effectiveTax": 0.189531,
      "unleveredBeta": 1.000187,
      "stdDev": 0.500828,
      "wacc": 0.080051,
      "salesToCapital": 2.6221
    },
    "quartiles": {
      "revGrowth": [
        0.0134,
        0.0598,
        0.111
      ],
      "operatingMargin": [
        -0.021394,
        0.061961,
        0.11174
      ],
      "salesToCapital": [
        1.004144,
        1.569375,
        2.414647
      ],
      "wacc": [
        0.082304,
        0.084697,
        0.101291
      ]
    }
  },
  {
    "name": "Software (Entertainment)",
    "global": {
      "firms": 298,
      "revGrowth": 0.165243,
      "operatingMargin": 0.318953,
      "roic": 0.228336,
      "effectiveTax": 0.215124,
      "unleveredBeta": 1.234633,
      "stdDev": 0.493075,
      "wacc": 0.107699,
      "salesToCapital": 1.150202
    },
    "us": {
      "firms": 77,
      "revGrowth": 0.167151,
      "operatingMargin": 0.338497,
      "roic": 0.270192,
      "effectiveTax": 0.224956,
      "unleveredBeta": 1.020692,
      "stdDev": 0.570618,
      "wacc": 0.084447,
      "salesToCapital": 1.344742
    },
    "quartiles": {
      "revGrowth": [
        0.0402,
        0.103,
        0.182
      ],
      "operatingMargin": [
        -0.097222,
        0.037473,
        0.148633
      ],
      "salesToCapital": [
        0.971223,
        2.385932,
        5.947075
      ],
      "wacc": [
        0.090533,
        0.095804,
        0.101016
      ]
    }
  },
  {
    "name": "Software (Internet)",
    "global": {
      "firms": 150,
      "revGrowth": 0.14074,
      "operatingMargin": 0.061677,
      "roic": 0.057802,
      "effectiveTax": 0.161748,
      "unleveredBeta": 1.33704,
      "stdDev": 0.484863,
      "wacc": 0.111225,
      "salesToCapital": 1.400643
    },
    "us": {
      "firms": 29,
      "revGrowth": 0.291795,
      "operatingMargin": 0.036861,
      "roic": 0.034348,
      "effectiveTax": 0.171467,
      "unleveredBeta": 1.590525,
      "stdDev": 0.526123,
      "wacc": 0.106587,
      "salesToCapital": 1.350097
    },
    "quartiles": {
      "revGrowth": [
        0.0515,
        0.103,
        0.213
      ],
      "operatingMargin": [
        -0.117789,
        0.040736,
        0.105303
      ],
      "salesToCapital": [
        0.688563,
        1.361111,
        3.662375
      ],
      "wacc": [
        0.096839,
        0.103536,
        0.107957
      ]
    }
  },
  {
    "name": "Software (System & Application)",
    "global": {
      "firms": 1532,
      "revGrowth": 0.148435,
      "operatingMargin": 0.274089,
      "roic": 0.237245,
      "effectiveTax": 0.186719,
      "unleveredBeta": 1.33095,
      "stdDev": 0.509421,
      "wacc": 0.111816,
      "salesToCapital": 1.543214
    },
    "us": {
      "firms": 309,
      "revGrowth": 0.195645,
      "operatingMargin": 0.329825,
      "roic": 0.293184,
      "effectiveTax": 0.180112,
      "unleveredBeta": 1.248199,
      "stdDev": 0.567893,
      "wacc": 0.09344,
      "salesToCapital": 1.538172
    },
    "quartiles": {
      "revGrowth": [
        0.0638,
        0.13,
        0.209
      ],
      "operatingMargin": [
        -0.22443,
        0.006301,
        0.121172
      ],
      "salesToCapital": [
        0.640266,
        1.528421,
        3.584071
      ],
      "wacc": [
        0.096107,
        0.104006,
        0.107765
      ]
    }
  },
  {
    "name": "Steel",
    "global": {
      "firms": 719,
      "revGrowth": 0.11385,
      "operatingMargin": 0.048508,
      "roic": 0.050947,
      "effectiveTax": 0.25504,
      "unleveredBeta": 0.929348,
      "stdDev": 0.376955,
      "wacc": 0.083798,
      "salesToCapital": 1.259643
    },
    "us": {
      "firms": 19,
      "revGrowth": 0.113735,
      "operatingMargin": 0.040959,
      "roic": 0.067203,
      "effectiveTax": 0.205504,
      "unleveredBeta": 0.944943,
      "stdDev": 0.385099,
      "wacc": 0.077594,
      "salesToCapital": 1.803683
    },
    "quartiles": {
      "revGrowth": [
        -0.00254,
        0.0476,
        0.112
      ],
      "operatingMargin": [
        -0.01049,
        0.028538,
        0.077772
      ],
      "salesToCapital": [
        0.73292,
        1.204839,
        1.899309
      ],
      "wacc": [
        0.082291,
        0.087258,
        0.103778
      ]
    }
  },
  {
    "name": "Telecom (Wireless)",
    "global": {
      "firms": 101,
      "revGrowth": 0.049522,
      "operatingMargin": 0.158291,
      "roic": 0.092936,
      "effectiveTax": 0.198437,
      "unleveredBeta": 0.602842,
      "stdDev": 0.282647,
      "wacc": 0.069241,
      "salesToCapital": 0.715834
    },
    "us": {
      "firms": 12,
      "revGrowth": 0.037001,
      "operatingMargin": 0.2098,
      "roic": 0.10372,
      "effectiveTax": 0.229272,
      "unleveredBeta": 0.392421,
      "stdDev": 0.40181,
      "wacc": 0.054784,
      "salesToCapital": 0.547756
    },
    "quartiles": {
      "revGrowth": [
        0.0247,
        0.0496,
        0.093
      ],
      "operatingMargin": [
        0.066448,
        0.142364,
        0.22258
      ],
      "salesToCapital": [
        0.629796,
        0.896585,
        1.893256
      ],
      "wacc": [
        0.066386,
        0.070484,
        0.0808
      ]
    }
  },
  {
    "name": "Telecom. Equipment",
    "global": {
      "firms": 437,
      "revGrowth": 0.051522,
      "operatingMargin": 0.110271,
      "roic": 0.127281,
      "effectiveTax": 0.176451,
      "unleveredBeta": 1.297932,
      "stdDev": 0.469656,
      "wacc": 0.108162,
      "salesToCapital": 2.050738
    },
    "us": {
      "firms": 57,
      "revGrowth": 0.03272,
      "operatingMargin": 0.206968,
      "roic": 0.254737,
      "effectiveTax": 0.165412,
      "unleveredBeta": 0.887251,
      "stdDev": 0.552631,
      "wacc": 0.077214,
      "salesToCapital": 2.567714
    },
    "quartiles": {
      "revGrowth": [
        0.0498,
        0.119,
        0.24
      ],
      "operatingMargin": [
        -0.088809,
        0.017424,
        0.073529
      ],
      "salesToCapital": [
        0.660221,
        1.227816,
        2.167641
      ],
      "wacc": [
        0.097388,
        0.103163,
        0.105995
      ]
    }
  },
  {
    "name": "Telecom. Services",
    "global": {
      "firms": 283,
      "revGrowth": 0.072762,
      "operatingMargin": 0.160926,
      "roic": 0.098727,
      "effectiveTax": 0.220169,
      "unleveredBeta": 0.496256,
      "stdDev": 0.375266,
      "wacc": 0.064726,
      "salesToCapital": 0.725835
    },
    "us": {
      "firms": 39,
      "revGrowth": 0.135675,
      "operatingMargin": 0.204712,
      "roic": 0.120366,
      "effectiveTax": 0.184852,
      "unleveredBeta": 0.3815,
      "stdDev": 0.602878,
      "wacc": 0.053892,
      "salesToCapital": 0.602873
    },
    "quartiles": {
      "revGrowth": [
        0.0187,
        0.038,
        0.0892
      ],
      "operatingMargin": [
        0.031223,
        0.108555,
        0.205663
      ],
      "salesToCapital": [
        0.534383,
        0.918874,
        1.996979
      ],
      "wacc": [
        0.061622,
        0.065131,
        0.073212
      ]
    }
  },
  {
    "name": "Tobacco",
    "global": {
      "firms": 48,
      "revGrowth": 0.198232,
      "operatingMargin": 0.326687,
      "roic": 0.241671,
      "effectiveTax": 0.220655,
      "unleveredBeta": 0.374314,
      "stdDev": 0.404959,
      "wacc": 0.059645,
      "salesToCapital": 0.956683
    },
    "us": {
      "firms": 10,
      "revGrowth": 0.02911,
      "operatingMargin": 0.435382,
      "roic": 0.630778,
      "effectiveTax": 0.209038,
      "unleveredBeta": 0.690298,
      "stdDev": 0.65958,
      "wacc": 0.069364,
      "salesToCapital": 1.82417
    },
    "quartiles": {
      "revGrowth": [
        -0.00645,
        0.0727,
        0.16
      ],
      "operatingMargin": [
        0.058765,
        0.169869,
        0.312778
      ],
      "salesToCapital": [
        0.626925,
        1.266825,
        2.56683
      ],
      "wacc": [
        0.055237,
        0.062805,
        0.069668
      ]
    }
  },
  {
    "name": "Transportation",
    "global": {
      "firms": 451,
      "revGrowth": 0.084207,
      "operatingMargin": 0.072141,
      "roic": 0.08662,
      "effectiveTax": 0.210765,
      "unleveredBeta": 0.747463,
      "stdDev": 0.368592,
      "wacc": 0.076119,
      "salesToCapital": 1.475042
    },
    "us": {
      "firms": 19,
      "revGrowth": 0.091208,
      "operatingMargin": 0.075672,
      "roic": 0.130008,
      "effectiveTax": 0.159119,
      "unleveredBeta": 0.711527,
      "stdDev": 0.381329,
      "wacc": 0.067208,
      "salesToCapital": 1.975348
    },
    "quartiles": {
      "revGrowth": [
        0.0266,
        0.0663,
        0.116
      ],
      "operatingMargin": [
        0.010534,
        0.056591,
        0.129148
      ],
      "salesToCapital": [
        0.541491,
        1.491146,
        2.915569
      ],
      "wacc": [
        0.073718,
        0.077414,
        0.089652
      ]
    }
  },
  {
    "name": "Transportation (Railroads)",
    "global": {
      "firms": 54,
      "revGrowth": 0.066651,
      "operatingMargin": 0.234523,
      "roic": 0.077867,
      "effectiveTax": 0.247015,
      "unleveredBeta": 0.55436,
      "stdDev": 0.228801,
      "wacc": 0.067347,
      "salesToCapital": 0.434712
    },
    "us": {
      "firms": 4,
      "revGrowth": 0.0491,
      "operatingMargin": 0.374109,
      "roic": 0.14237,
      "effectiveTax": 0.224357,
      "unleveredBeta": 0.813722,
      "stdDev": 0.238985,
      "wacc": 0.072659,
      "salesToCapital": 0.458134
    },
    "quartiles": {
      "revGrowth": [
        0.0234,
        0.0347,
        0.046
      ],
      "operatingMargin": [
        0.077154,
        0.115468,
        0.280299
      ],
      "salesToCapital": [
        0.366501,
        0.486303,
        0.812917
      ],
      "wacc": [
        0.060929,
        0.063456,
        0.067864
      ]
    }
  },
  {
    "name": "Trucking",
    "global": {
      "firms": 130,
      "revGrowth": 0.078909,
      "operatingMargin": 0.074453,
      "roic": 0.084355,
      "effectiveTax": 0.261016,
      "unleveredBeta": 0.677246,
      "stdDev": 0.383285,
      "wacc": 0.074735,
      "salesToCapital": 1.369007
    },
    "us": {
      "firms": 26,
      "revGrowth": 0.033349,
      "operatingMargin": 0.068918,
      "roic": 0.092995,
      "effectiveTax": 0.245612,
      "unleveredBeta": 0.868851,
      "stdDev": 0.352909,
      "wacc": 0.075217,
      "salesToCapital": 1.465721
    },
    "quartiles": {
      "revGrowth": [
        0.0176,
        0.0436,
        0.0911
      ],
      "operatingMargin": [
        0.018117,
        0.05142,
        0.090953
      ],
      "salesToCapital": [
        0.807607,
        1.437075,
        2.60078
      ],
      "wacc": [
        0.068288,
        0.073149,
        0.085523
      ]
    }
  },
  {
    "name": "Utility (General)",
    "global": {
      "firms": 52,
      "revGrowth": 0.075348,
      "operatingMargin": 0.152241,
      "roic": 0.079913,
      "effectiveTax": 0.207156,
      "unleveredBeta": 0.334381,
      "stdDev": 0.207331,
      "wacc": 0.056074,
      "salesToCapital": 0.647788
    },
    "us": {
      "firms": 14,
      "revGrowth": 0.053321,
      "operatingMargin": 0.234921,
      "roic": 0.059947,
      "effectiveTax": 0.14466,
      "unleveredBeta": 0.149111,
      "stdDev": 0.14962,
      "wacc": 0.043579,
      "salesToCapital": 0.296133
    },
    "quartiles": {
      "revGrowth": [
        0.0155,
        0.0482,
        0.0715
      ],
      "operatingMargin": [
        0.078587,
        0.170047,
        0.231291
      ],
      "salesToCapital": [
        0.289983,
        0.370407,
        1.577512
      ],
      "wacc": [
        0.052244,
        0.054581,
        0.056395
      ]
    }
  },
  {
    "name": "Utility (Water)",
    "global": {
      "firms": 106,
      "revGrowth": 0.060593,
      "operatingMargin": 0.265957,
      "roic": 0.065304,
      "effectiveTax": 0.211341,
      "unleveredBeta": 0.445339,
      "stdDev": 0.334893,
      "wacc": 0.061965,
      "salesToCapital": 0.293066
    },
    "us": {
      "firms": 14,
      "revGrowth": 0.132974,
      "operatingMargin": 0.337157,
      "roic": 0.072507,
      "effectiveTax": 0.159395,
      "unleveredBeta": 0.282473,
      "stdDev": 0.295985,
      "wacc": 0.049292,
      "salesToCapital": 0.242821
    },
    "quartiles": {
      "revGrowth": [
        0.0243,
        0.0677,
        0.144
      ],
      "operatingMargin": [
        0.053398,
        0.224178,
        0.2997
      ],
      "salesToCapital": [
        0.220602,
        0.32631,
        0.613092
      ],
      "wacc": [
        0.05878,
        0.061601,
        0.065033
      ]
    }
  }
];

export const SYNTHETIC_RATING_LARGE: readonly SyntheticRatingBracket[] = [
  {
    "minCoverage": -100000.0,
    "maxCoverage": 0.199999,
    "rating": "D2/D",
    "spread": 0.19
  },
  {
    "minCoverage": 0.2,
    "maxCoverage": 0.649999,
    "rating": "C2/C",
    "spread": 0.16
  },
  {
    "minCoverage": 0.65,
    "maxCoverage": 0.799999,
    "rating": "Ca2/CC",
    "spread": 0.126101
  },
  {
    "minCoverage": 0.8,
    "maxCoverage": 1.249999,
    "rating": "Caa/CCC",
    "spread": 0.0885
  },
  {
    "minCoverage": 1.25,
    "maxCoverage": 1.499999,
    "rating": "B3/B-",
    "spread": 0.050899
  },
  {
    "minCoverage": 1.5,
    "maxCoverage": 1.749999,
    "rating": "B2/B",
    "spread": 0.032098
  },
  {
    "minCoverage": 1.75,
    "maxCoverage": 1.999999,
    "rating": "B1/B+",
    "spread": 0.027531
  },
  {
    "minCoverage": 2.0,
    "maxCoverage": 2.25,
    "rating": "Ba2/BB",
    "spread": 0.018395
  },
  {
    "minCoverage": 2.25,
    "maxCoverage": 2.49999,
    "rating": "Ba1/BB+",
    "spread": 0.013828
  },
  {
    "minCoverage": 2.5,
    "maxCoverage": 2.999999,
    "rating": "Baa2/BBB",
    "spread": 0.011113
  },
  {
    "minCoverage": 3.0,
    "maxCoverage": 4.249999,
    "rating": "A3/A-",
    "spread": 0.008872
  },
  {
    "minCoverage": 4.25,
    "maxCoverage": 5.499999,
    "rating": "A2/A",
    "spread": 0.007751
  },
  {
    "minCoverage": 5.5,
    "maxCoverage": 6.499999,
    "rating": "A1/A+",
    "spread": 0.007003
  },
  {
    "minCoverage": 6.5,
    "maxCoverage": 8.499999,
    "rating": "Aa2/AA",
    "spread": 0.005506
  },
  {
    "minCoverage": 8.5,
    "maxCoverage": 100000.0,
    "rating": "Aaa/AAA",
    "spread": 0.004
  }
];

export const SYNTHETIC_RATING_SMALL: readonly SyntheticRatingBracket[] = [
  {
    "minCoverage": -100000.0,
    "maxCoverage": 0.499999,
    "rating": "D2/D",
    "spread": 0.19
  },
  {
    "minCoverage": 0.5,
    "maxCoverage": 0.799999,
    "rating": "C2/C",
    "spread": 0.16
  },
  {
    "minCoverage": 0.8,
    "maxCoverage": 1.249999,
    "rating": "Ca2/CC",
    "spread": 0.126101
  },
  {
    "minCoverage": 1.25,
    "maxCoverage": 1.499999,
    "rating": "Caa/CCC",
    "spread": 0.0885
  },
  {
    "minCoverage": 1.5,
    "maxCoverage": 1.999999,
    "rating": "B3/B-",
    "spread": 0.050899
  },
  {
    "minCoverage": 2.0,
    "maxCoverage": 2.499999,
    "rating": "B2/B",
    "spread": 0.032098
  },
  {
    "minCoverage": 2.5,
    "maxCoverage": 2.999999,
    "rating": "B1/B+",
    "spread": 0.027531
  },
  {
    "minCoverage": 3.0,
    "maxCoverage": 3.499999,
    "rating": "Ba2/BB",
    "spread": 0.018395
  },
  {
    "minCoverage": 3.5,
    "maxCoverage": 4.0,
    "rating": "Ba1/BB+",
    "spread": 0.013828
  },
  {
    "minCoverage": 4.0,
    "maxCoverage": 4.499999,
    "rating": "Baa2/BBB",
    "spread": 0.011113
  },
  {
    "minCoverage": 4.5,
    "maxCoverage": 5.999999,
    "rating": "A3/A-",
    "spread": 0.008872
  },
  {
    "minCoverage": 6.0,
    "maxCoverage": 7.499999,
    "rating": "A2/A",
    "spread": 0.007751
  },
  {
    "minCoverage": 7.5,
    "maxCoverage": 9.499999,
    "rating": "A1/A+",
    "spread": 0.007003
  },
  {
    "minCoverage": 9.5,
    "maxCoverage": 12.499999,
    "rating": "Aa2/AA",
    "spread": 0.005506
  },
  {
    "minCoverage": 12.5,
    "maxCoverage": 100000.0,
    "rating": "Aaa/AAA",
    "spread": 0.004
  }
];

export const CREDIT_RATING_ORDER: readonly string[] = ["Aaa/AAA", "Aa2/AA", "A1/A+", "A2/A", "A3/A-", "Baa2/BBB", "Ba1/BB+", "Ba2/BB", "B1/B+", "B2/B", "B3/B-", "Caa/CCC", "Ca2/CC", "C2/C", "D2/D"];

export const CREDIT_RATING_SPREADS: Readonly<Record<string, number>> = {
  "D2/D": 0.19,
  "C2/C": 0.16,
  "Ca2/CC": 0.126101,
  "Caa/CCC": 0.0885,
  "B3/B-": 0.050899,
  "B2/B": 0.032098,
  "B1/B+": 0.027531,
  "Ba2/BB": 0.018395,
  "Ba1/BB+": 0.013828,
  "Baa2/BBB": 0.011113,
  "A3/A-": 0.008872,
  "A2/A": 0.007751,
  "A1/A+": 0.007003,
  "Aa2/AA": 0.005506,
  "Aaa/AAA": 0.004
};

const COUNTRY_BY_NAME = new Map<string, CountryBenchmark>(
  COUNTRY_BENCHMARKS.map((item) => [item.name.toLowerCase(), item]),
);

const INDUSTRY_BY_NAME = new Map<string, IndustryBenchmark>(
  INDUSTRY_BENCHMARKS.map((item) => [item.name.toLowerCase(), item]),
);

export function findCountryBenchmark(name: string): CountryBenchmark {
  const key = typeof name === "string" ? name.trim().toLowerCase() : "";
  return (
    COUNTRY_BY_NAME.get(key) ??
    COUNTRY_BY_NAME.get("united states") ??
    COUNTRY_BENCHMARKS[0]
  );
}

export function findIndustryBenchmark(name: string): IndustryBenchmark {
  const key = typeof name === "string" ? name.trim().toLowerCase() : "";
  return (
    INDUSTRY_BY_NAME.get(key) ??
    INDUSTRY_BY_NAME.get("food processing") ??
    INDUSTRY_BENCHMARKS[0]
  );
}

export function lookupSyntheticRating(
  interestCoverage: number,
  firmType: "large" | "small",
): SyntheticRatingBracket {
  const table = firmType === "large" ? SYNTHETIC_RATING_LARGE : SYNTHETIC_RATING_SMALL;
  let matched = table[0];
  for (const bracket of table) {
    if (interestCoverage >= bracket.minCoverage) {
      matched = bracket;
    } else {
      break;
    }
  }
  return matched;
}
