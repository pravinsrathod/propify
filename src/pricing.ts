export interface PricingRules {
  markup: number;     // multiplier on landed cost, before GST
  gstRate: number;    // e.g. 0.18; shelf prices in India include GST
  minMargin: number;  // minimum gross margin after GST, as a fraction of the net price
}

export interface PriceResult {
  price: number;          // shelf price shown to customer, GST included
  compareAtPrice: number; // "was" price for display
  netOfGst: number;
  landedCost: number;
  margin: number;         // (netOfGst - landedCost) / netOfGst
  ok: boolean;            // meets minMargin
}

/** Round up to the next price ending in 9 (e.g. 437 -> 449, 1012 -> 1049, 3410 -> 3499). */
export function charmRound(value: number): number {
  if (value <= 0) return 0;
  const step = value < 1000 ? 50 : value < 5000 ? 100 : 500;
  return Math.ceil((value + 1) / step) * step - 1;
}

export function priceProduct(cost: number, shippingCost: number, rules: PricingRules): PriceResult {
  if (cost < 0 || shippingCost < 0) throw new Error("costs must be non-negative");
  const landedCost = cost + shippingCost;
  const price = charmRound(landedCost * rules.markup * (1 + rules.gstRate));
  const netOfGst = price / (1 + rules.gstRate);
  const margin = netOfGst > 0 ? (netOfGst - landedCost) / netOfGst : 0;
  const compareAtPrice = charmRound(price * 1.4);
  return {
    price,
    compareAtPrice,
    netOfGst: Math.round(netOfGst * 100) / 100,
    landedCost,
    margin: Math.round(margin * 1000) / 1000,
    ok: margin >= rules.minMargin,
  };
}
