import { getIdrRates, CURRENCIES } from "lib/currency";

export const access = "user";
export const methods = ["GET"];

export default async function (req, res) {
  const result = await getIdrRates(String(req.user.id), req.query.refresh === "true");
  res.setHeader("Cache-Control", "no-store");
  return res.json({
    base_currency:"IDR",
    provider:result.provider,
    as_of:result.as_of,
    fetched_at:result.fetched_at,
    available:result.available,
    stale:result.stale,
    error:result.error || null,
    rates:result.rates,
    currencies:CURRENCIES
  });
}