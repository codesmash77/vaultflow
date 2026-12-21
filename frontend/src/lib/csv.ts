import { parseMoneyToCents } from '@/lib/money';
import type { LedgerSnapshot, Transaction, TransactionKind, TransactionStatus } from '@/types/budget';

export const MAX_CSV_INPUT_BYTES = 2 * 1024 * 1024;

function csvEscape(value: string): string {
  if (/[,"\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// Preserve numeric export cells as numbers and keep untrusted text literal in spreadsheets.
function spreadsheetText(value: string): string {
  return csvEscape(/^[\t\r\n]|^[\s\uFEFF]*[=+\-@＝＋－＠]/u.test(value) ? "'" + value : value);
}

export function exportTransactionsCsv(snapshot: LedgerSnapshot): string {
  const accounts = new Map(snapshot.accounts.map((a) => [a.id, a.name]));
  const categories = new Map(snapshot.categories.map((c) => [c.id, c.name]));

  const lines = ['id,occurred_on,kind,merchant,category,account,amount,currency,status,note'];
  for (const tx of snapshot.transactions) {
    if (tx.deleted_at) continue;
    const category = categories.get(tx.category_id) ?? 'Uncategorized';
    const account = accounts.get(tx.account_id) ?? 'Primary';
    const sign = tx.kind === 'Expense' ? '-' : '';
    const whole = Math.floor(Math.abs(tx.amount_cents) / 100);
    const frac = String(Math.abs(tx.amount_cents) % 100).padStart(2, '0');
    const amount = `${sign}${whole}.${frac}`;

    lines.push(
      [
        spreadsheetText(tx.id),
        spreadsheetText(tx.occurred_on),
        tx.kind,
        spreadsheetText(tx.merchant),
        spreadsheetText(category),
        spreadsheetText(account),
        amount,
        spreadsheetText(snapshot.settings.default_currency),
        tx.status,
        spreadsheetText(tx.note),
      ].join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"' && inQuotes) {
      if (line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = false;
      }
    } else if (ch === '"' && !inQuotes && current.length === 0) {
      inQuotes = true;
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

export interface CsvImportResult {
  imported: Transaction[];
  skippedRows: Array<{ line: number; reason: string }>;
}

export function importTransactionsCsv(
  csvText: string,
  defaultAccountId: string,
  fallbackCategoryId: string,
  categoryLookup: Map<string, string>,
  nowIso = new Date().toISOString()
): CsvImportResult {
  const imported: Transaction[] = [];
  const skippedRows: Array<{ line: number; reason: string }> = [];

  const lines = csvText.split(/\r?\n/);
  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    if (idx === 0 && line.toLowerCase().includes('merchant')) return;

    const cols = parseCsvLine(line);
    if (cols.length < 7) {
      skippedRows.push({ line: idx + 1, reason: 'Expected at least 7 columns' });
      return;
    }

    const occurredOn = cols[1];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) {
      skippedRows.push({ line: idx + 1, reason: `Invalid date '${occurredOn}'` });
      return;
    }

    const parsedCents = parseMoneyToCents(cols[6]);
    if (parsedCents === null || parsedCents === 0) {
      skippedRows.push({ line: idx + 1, reason: `Invalid amount '${cols[6]}'` });
      return;
    }

    const rawKind = cols[2].toLowerCase();
    let kind: TransactionKind = parsedCents > 0 ? 'Income' : 'Expense';
    if (rawKind === 'income') kind = 'Income';
    else if (rawKind === 'transfer') kind = 'Transfer';
    else if (rawKind === 'expense') kind = 'Expense';

    const status: TransactionStatus =
      cols[8]?.toLowerCase() === 'pending' ? 'Pending' : 'Cleared';

    const categoryId = categoryLookup.get(cols[4].toLowerCase()) ?? fallbackCategoryId;

    imported.push({
      id: /^[0-9a-f-]{36}$/i.test(cols[0]) ? cols[0] : crypto.randomUUID(),
      account_id: defaultAccountId,
      category_id: categoryId,
      transfer_account_id: null,
      kind,
      amount_cents: Math.abs(parsedCents),
      merchant: cols[3] || 'Imported Entry',
      note: cols[9] ?? '',
      occurred_on: occurredOn,
      status,
      tags: ['csv-import'],
      created_at: nowIso,
      updated_at: nowIso,
      deleted_at: null,
    });
  });

  return { imported, skippedRows };
}
