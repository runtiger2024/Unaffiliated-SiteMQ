/** Accept only plain decimal percentages with at most two decimal places. */
export function parseTransportProtectionPercentInput(input: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input);
  if (!match || match[0] !== input) return null;

  // Build integer basis-point digits; never multiply a floating-point percentage.
  const rateBps = Number(`${match[1]}${(match[2] ?? '').padEnd(2, '0')}`);
  return Number.isInteger(rateBps) && rateBps >= 0 && rateBps <= 10000 ? rateBps : null;
}

export function formatTransportProtectionPercentInput(rateBps: number): string {
  const digits = String(rateBps).padStart(3, '0');
  const decimals = digits.slice(-2).replace(/0+$/, '');
  return `${digits.slice(0, -2)}${decimals ? `.${decimals}` : ''}`;
}
