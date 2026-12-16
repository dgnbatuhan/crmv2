import { describe, expect, it } from 'vitest';
import { addLocalDaysISO, addLocalMonthsISO, addLocalYearsISO } from './dateRange';
import { generateDocumentNo } from './documentNumbers';

describe('CRM workflow helpers', () => {
  it('generates sequential document numbers without duplicating year suffix', () => {
    const year = new Date().getFullYear();
    const nextQuote = generateDocumentNo('ST', 'ST', [`ST-${year}-001`, `ST-${year}-002`]);
    expect(nextQuote).toBe(`ST-${year}-003`);

    const nextInvoice = generateDocumentNo(`TME${year}`, 'TME', [`TME${year}000001`], {
      compact: true,
      pad: 6,
    });
    expect(nextInvoice).toBe(`TME${year}000002`);
  });

  it('computes local ISO warranty & payment due dates without month-end overflow', () => {
    expect(addLocalDaysISO(30, '2026-01-01')).toBe('2026-01-31');
    expect(addLocalMonthsISO(1, '2026-01-31')).toBe('2026-02-28');
    expect(addLocalYearsISO(2, '2026-03-15')).toBe('2028-03-15');
  });
});
