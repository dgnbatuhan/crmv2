/**
 * Exports tabular data as an Excel-compatible UTF-8 BOM CSV file,
 * protected against spreadsheet formula injection (=, +, -, @, \t, \r).
 */
export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const escapeCell = (val: string | number | boolean | null | undefined): string => {
    if (val === null || val === undefined) return '';
    if (typeof val === 'number') {
      return Number.isFinite(val) ? String(val) : '';
    }
    if (typeof val === 'boolean') {
      return val ? 'Evet' : 'Hayır';
    }
    let str = String(val);
    // Prevent CSV Formula Injection while keeping genuine plain numbers untouched
    const trimmed = str.trimStart();
    if (
      /^[=+\-@]/.test(trimmed) &&
      !/^[+-]?\d+([.,]\d+)?(\s*(TL|USD|EUR|GBP|%|Adet))?$/i.test(trimmed)
    ) {
      str = `'${str}`;
    } else if (/^[\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[;"\n\r,]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  // Semicolon separator works cleanly with Turkish Excel locale
  const lines = [
    headers.map(escapeCell).join(';'),
    ...rows.map((r) => r.map(escapeCell).join(';')),
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
