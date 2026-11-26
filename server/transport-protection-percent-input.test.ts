import { describe, expect, it } from 'vitest';
import { formatTransportProtectionPercentInput, parseTransportProtectionPercentInput } from '../client/src/lib/transportProtectionPercentInput';

describe('transport protection percentage input', () => {
  it.each([
    ['5', 500],
    ['0.01', 1],
    ['5.05', 505],
    ['100', 10000],
    ['0', 0],
    ['5.5', 550],
    ['100.00', 10000],
  ])('parses %s to %i integer basis points', (input, expected) => {
    expect(parseTransportProtectionPercentInput(input)).toBe(expected);
  });

  it.each([
    '', ' ', 'NaN', 'Infinity', '5e0', '1E2', '-1', '-0', '100.01', '101', '5.005', '0.001', '5.000', '5.', '.01', '+5', ' 5 ', '5%', '5\n', '\n5',
  ])('rejects invalid percentage %j', input => {
    expect(parseTransportProtectionPercentInput(input)).toBeNull();
  });

  it.each([
    [500, '5'],
    [1, '0.01'],
    [505, '5.05'],
    [10000, '100'],
    [0, '0'],
    [550, '5.5'],
  ])('formats %i basis points as %s', (rateBps, expected) => {
    expect(formatTransportProtectionPercentInput(rateBps)).toBe(expected);
  });

  it('round-trips every valid integer basis-point rate exactly', () => {
    for (let rateBps = 0; rateBps <= 10000; rateBps += 1) {
      expect(parseTransportProtectionPercentInput(formatTransportProtectionPercentInput(rateBps))).toBe(rateBps);
    }
  });
});
