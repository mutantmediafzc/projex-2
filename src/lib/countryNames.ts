// Search Console names countries by ISO 3166-1 alpha-3 code ("are", "gbr"). Browsers can only name alpha-2
// codes, so this maps alpha-3 to alpha-2 and lets Intl.DisplayNames give the English name.

const ALPHA3_TO_2: Record<string, string> = {
  afg: "AF", alb: "AL", dza: "DZ", and: "AD", ago: "AO", arg: "AR", arm: "AM", aus: "AU", aut: "AT", aze: "AZ",
  bhs: "BS", bhr: "BH", bgd: "BD", brb: "BB", blr: "BY", bel: "BE", blz: "BZ", ben: "BJ", btn: "BT", bol: "BO",
  bih: "BA", bwa: "BW", bra: "BR", brn: "BN", bgr: "BG", bfa: "BF", bdi: "BI", khm: "KH", cmr: "CM", can: "CA",
  cpv: "CV", caf: "CF", tcd: "TD", chl: "CL", chn: "CN", col: "CO", com: "KM", cog: "CG", cod: "CD", cri: "CR",
  civ: "CI", hrv: "HR", cub: "CU", cyp: "CY", cze: "CZ", dnk: "DK", dji: "DJ", dom: "DO", ecu: "EC", egy: "EG",
  slv: "SV", gnq: "GQ", eri: "ER", est: "EE", swz: "SZ", eth: "ET", fji: "FJ", fin: "FI", fra: "FR", gab: "GA",
  gmb: "GM", geo: "GE", deu: "DE", gha: "GH", grc: "GR", gtm: "GT", gin: "GN", guy: "GY", hti: "HT", hnd: "HN",
  hkg: "HK", hun: "HU", isl: "IS", ind: "IN", idn: "ID", irn: "IR", irq: "IQ", irl: "IE", isr: "IL", ita: "IT",
  jam: "JM", jpn: "JP", jor: "JO", kaz: "KZ", ken: "KE", kwt: "KW", kgz: "KG", lao: "LA", lva: "LV", lbn: "LB",
  lso: "LS", lbr: "LR", lby: "LY", lie: "LI", ltu: "LT", lux: "LU", mac: "MO", mdg: "MG", mwi: "MW", mys: "MY",
  mdv: "MV", mli: "ML", mlt: "MT", mrt: "MR", mus: "MU", mex: "MX", mda: "MD", mco: "MC", mng: "MN", mne: "ME",
  mar: "MA", moz: "MZ", mmr: "MM", nam: "NA", npl: "NP", nld: "NL", nzl: "NZ", nic: "NI", ner: "NE", nga: "NG",
  prk: "KP", mkd: "MK", nor: "NO", omn: "OM", pak: "PK", pse: "PS", pan: "PA", png: "PG", pry: "PY", per: "PE",
  phl: "PH", pol: "PL", prt: "PT", pri: "PR", qat: "QA", rou: "RO", rus: "RU", rwa: "RW", sau: "SA", sen: "SN",
  srb: "RS", syc: "SC", sle: "SL", sgp: "SG", svk: "SK", svn: "SI", som: "SO", zaf: "ZA", kor: "KR", ssd: "SS",
  esp: "ES", lka: "LK", sdn: "SD", sur: "SR", swe: "SE", che: "CH", syr: "SY", twn: "TW", tjk: "TJ", tza: "TZ",
  tha: "TH", tgo: "TG", tto: "TT", tun: "TN", tur: "TR", tkm: "TM", uga: "UG", ukr: "UA", are: "AE", gbr: "GB",
  usa: "US", ury: "UY", uzb: "UZ", ven: "VE", vnm: "VN", yem: "YE", zmb: "ZM", zwe: "ZW", xkk: "XK", reu: "RE",
  cym: "KY", bmu: "BM", glp: "GP", mtq: "MQ", guf: "GF", ncl: "NC", pyf: "PF", gum: "GU", vir: "VI", abw: "AW",
  cuw: "CW", grl: "GL", fro: "FO", gib: "GI", imn: "IM", jey: "JE", ggy: "GG", sxm: "SX", ala: "AX", tls: "TL",
};

let names: Intl.DisplayNames | null = null;

/** "are" → "United Arab Emirates". Falls back to the code in capitals. */
export function countryName(code: string) {
  const alpha2 = ALPHA3_TO_2[code.toLowerCase()];
  if (!alpha2) return code.toUpperCase();
  try {
    names ??= new Intl.DisplayNames(["en-GB"], { type: "region" });
    return names.of(alpha2) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}
