import { db } from "hatchable";

export const CURRENCIES = [
  { code:"IDR", name:"Indonesian Rupiah", symbol:"Rp", digits:0 },
  { code:"USD", name:"US Dollar", symbol:"$", digits:2 },
  { code:"SGD", name:"Singapore Dollar", symbol:"S$", digits:2 },
  { code:"MYR", name:"Malaysian Ringgit", symbol:"RM", digits:2 },
  { code:"EUR", name:"Euro", symbol:"€", digits:2 },
  { code:"GBP", name:"British Pound", symbol:"£", digits:2 },
  { code:"JPY", name:"Japanese Yen", symbol:"¥", digits:0 },
  { code:"CNY", name:"Chinese Yuan", symbol:"¥", digits:2 },
  { code:"KRW", name:"South Korean Won", symbol:"₩", digits:0 },
  { code:"AUD", name:"Australian Dollar", symbol:"A$", digits:2 },
  { code:"CAD", name:"Canadian Dollar", symbol:"C$", digits:2 },
  { code:"CHF", name:"Swiss Franc", symbol:"CHF", digits:2 },
  { code:"THB", name:"Thai Baht", symbol:"฿", digits:2 },
  { code:"HKD", name:"Hong Kong Dollar", symbol:"HK$", digits:2 },
  { code:"PHP", name:"Philippine Peso", symbol:"₱", digits:2 },
  { code:"INR", name:"Indian Rupee", symbol:"₹", digits:2 }
];

const CURRENCY_CODES = CURRENCIES.map(item => item.code);
const QUOTE_CODES = CURRENCY_CODES.filter(code => code !== "IDR");
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export function currencyDigits(code) {
  return CURRENCIES.find(item => item.code === code)?.digits ?? 2;
}

export function isSupportedCurrency(code) {
  return CURRENCY_CODES.includes(String(code || "").toUpperCase());
}

function mapCachedRates(rows) {
  const rates = { IDR:1 };
  for (const row of rows) {
    const rate = Number(row.rate);
    if (rate > 0 && Number.isFinite(rate)) rates[row.quote_currency] = 1 / rate;
  }
  return rates;
}

export async function getIdrRates(userId, force = false) {
  const uid = String(userId);
  const cachedResult = await db.query(
    "SELECT quote_currency,rate,rate_date,fetched_at,provider FROM currency_rates WHERE user_id=$1 AND base_currency='IDR'",
    [uid]
  );
  const cachedRows = cachedResult.rows || [];
  const cachedRates = mapCachedRates(cachedRows);
  const hasAllRates = QUOTE_CODES.every(code => cachedRates[code] > 0);
  const oldestFetch = cachedRows.length ? Math.min(...cachedRows.map(row => new Date(row.fetched_at).getTime())) : 0;
  const cacheFresh = hasAllRates && oldestFetch > 0 && Date.now() - oldestFetch < CACHE_TTL_MS;

  if (!force && cacheFresh) {
    return {
      rates:cachedRates,
      as_of:cachedRows[0]?.rate_date || null,
      fetched_at:cachedRows[0]?.fetched_at || null,
      provider:"Frankfurter",
      available:true,
      stale:false
    };
  }

  try {
    const url = "https://api.frankfurter.dev/v2/rates?base=IDR&quotes=" + QUOTE_CODES.join(",");
    const response = await fetch(url);
    if (!response.ok) throw new Error("Exchange-rate provider returned HTTP " + response.status);
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.length) throw new Error("Exchange-rate response was empty");
    const validRows = rows.filter(row =>
      QUOTE_CODES.includes(row.quote) &&
      Number(row.rate) > 0 &&
      Number.isFinite(Number(row.rate)) &&
      /^\d{4}-\d{2}-\d{2}$/.test(row.date || "")
    );
    if (!QUOTE_CODES.every(code => validRows.some(row => row.quote === code))) {
      throw new Error("Exchange-rate response did not include every supported currency");
    }
    const payload = validRows.map(row => ({
      quote_currency:row.quote,
      rate:Number(row.rate),
      rate_date:row.date
    }));
    await db.query(
      "INSERT INTO currency_rates (user_id,base_currency,quote_currency,rate,rate_date,provider,fetched_at) SELECT $1,'IDR',x.quote_currency,x.rate,x.rate_date,'Frankfurter',now() FROM jsonb_to_recordset($2::jsonb) AS x(quote_currency text,rate numeric,rate_date date) ON CONFLICT (user_id,base_currency,quote_currency) DO UPDATE SET rate=EXCLUDED.rate,rate_date=EXCLUDED.rate_date,provider=EXCLUDED.provider,fetched_at=now()",
      [uid,JSON.stringify(payload)]
    );
    return {
      rates:mapCachedRates(payload.map(row=>({quote_currency:row.quote_currency,rate:row.rate}))),
      as_of:validRows[0].date,
      fetched_at:new Date().toISOString(),
      provider:"Frankfurter",
      available:true,
      stale:false
    };
  } catch (error) {
    if (cachedRows.length) {
      return {
        rates:cachedRates,
        as_of:cachedRows[0]?.rate_date || null,
        fetched_at:cachedRows[0]?.fetched_at || null,
        provider:"Frankfurter",
        available:hasAllRates,
        stale:true
      };
    }
    return {
      rates:{IDR:1},
      as_of:null,
      fetched_at:null,
      provider:"Frankfurter",
      available:false,
      stale:true,
      error:"Kurs mata uang belum tersedia. Periksa koneksi lalu perbarui kurs."
    };
  }
}

export function convertCurrency(amount, fromCurrency, toCurrency, rates) {
  const fromRate = rates?.[fromCurrency];
  const toRate = rates?.[toCurrency];
  if (!(fromRate > 0) || !(toRate > 0)) throw new Error("Kurs " + fromCurrency + " atau " + toCurrency + " belum tersedia.");
  return Number(amount) * fromRate / toRate;
}

export function roundCurrency(amount, currency) {
  const digits = currencyDigits(currency);
  const scale = 10 ** digits;
  return Math.round((Number(amount) + Number.EPSILON) * scale) / scale;
}