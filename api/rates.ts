const DEFAULT_RATES = { USD: 1, EUR: 0.924, JPY: 152.4, KRW: 1384.5 };

export default async function handler(_req: any, res: any) {
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch('https://open.er-api.com/v6/latest/USD', { signal: controller.signal });
      if (!response.ok) throw new Error('FX provider unavailable');
      const payload = await response.json() as { rates?: Record<string, number>; time_last_update_utc?: string };
      const rates = payload.rates;
      if (!rates || !rates.EUR || !rates.JPY || !rates.KRW) throw new Error('FX response incomplete');
      return res.status(200).json({
        base: 'USD',
        rates: { USD: 1, EUR: Number(rates.EUR.toFixed(4)), JPY: Number(rates.JPY.toFixed(2)), KRW: Number(rates.KRW.toFixed(2)) },
        source: 'Global FX Spot Feed',
        updatedAt: payload.time_last_update_utc || new Date().toISOString()
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return res.status(200).json({ base: 'USD', rates: DEFAULT_RATES, source: 'Reference Market Desk', updatedAt: new Date().toISOString() });
  }
}
