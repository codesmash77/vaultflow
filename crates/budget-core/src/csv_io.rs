use std::collections::HashMap;

use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::models::{LedgerSnapshot, Transaction, TransactionKind, TransactionStatus};
use crate::money::parse_decimal_to_cents;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CsvImportResult {
    pub imported: Vec<Transaction>,
    pub skipped_rows: Vec<(usize, String)>,
}

fn csv_escape(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

/// Exports non-deleted transactions from `snapshot` into RFC 4180 CSV.
pub fn export_transactions_csv(snapshot: &LedgerSnapshot) -> String {
    let accounts: HashMap<Uuid, &str> = snapshot
        .accounts
        .iter()
        .map(|a| (a.id, a.name.as_str()))
        .collect();
    let categories: HashMap<Uuid, &str> = snapshot
        .categories
        .iter()
        .map(|c| (c.id, c.name.as_str()))
        .collect();

    let mut out =
        String::from("id,occurred_on,kind,merchant,category,account,amount,currency,status,note\n");
    for tx in &snapshot.transactions {
        if tx.deleted_at.is_some() {
            continue;
        }
        let kind = match tx.kind {
            TransactionKind::Expense => "Expense",
            TransactionKind::Income => "Income",
            TransactionKind::Transfer => "Transfer",
        };
        let status = match tx.status {
            TransactionStatus::Cleared => "Cleared",
            TransactionStatus::Pending => "Pending",
        };
        let category = categories
            .get(&tx.category_id)
            .copied()
            .unwrap_or("Uncategorized");
        let account = accounts.get(&tx.account_id).copied().unwrap_or("Primary");
        let sign = if tx.kind == TransactionKind::Expense {
            "-"
        } else {
            ""
        };
        let whole = tx.amount_cents.abs() / 100;
        let frac = tx.amount_cents.abs() % 100;
        let amount_str = format!("{sign}{whole}.{frac:02}");

        out.push_str(&format!(
            "{},{},{},{},{},{},{},{},{},{}\n",
            tx.id,
            tx.occurred_on,
            kind,
            csv_escape(&tx.merchant),
            csv_escape(category),
            csv_escape(account),
            amount_str,
            snapshot.settings.default_currency,
            status,
            csv_escape(&tx.note),
        ));
    }
    out
}

fn parse_csv_line(line: &str) -> Vec<String> {
    let mut fields = Vec::new();
    let mut current = String::new();
    let mut chars = line.chars().peekable();
    let mut in_quotes = false;

    while let Some(ch) = chars.next() {
        match ch {
            '"' if in_quotes => {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    current.push('"');
                } else {
                    in_quotes = false;
                }
            }
            '"' if !in_quotes && current.is_empty() => {
                in_quotes = true;
            }
            ',' if !in_quotes => {
                fields.push(current.trim().to_string());
                current = String::new();
            }
            _ => current.push(ch),
        }
    }
    fields.push(current.trim().to_string());
    fields
}

/// Imports CSV rows into `Transaction` structs using exact integer-cent parsing.
pub fn import_transactions_csv(
    csv_text: &str,
    default_account_id: Uuid,
    fallback_category_id: Uuid,
    category_lookup: &HashMap<String, Uuid>,
    now: DateTime<Utc>,
) -> CsvImportResult {
    let mut imported = Vec::new();
    let mut skipped_rows = Vec::new();

    for (line_idx, raw_line) in csv_text.lines().enumerate() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }
        if line_idx == 0 && line.to_ascii_lowercase().contains("merchant") {
            continue;
        }
        let cols = parse_csv_line(line);
        if cols.len() < 7 {
            skipped_rows.push((line_idx + 1, "expected at least 7 columns".to_string()));
            continue;
        }

        let occurred_on = match NaiveDate::parse_from_str(&cols[1], "%Y-%m-%d") {
            Ok(d) => d,
            Err(_) => {
                skipped_rows.push((line_idx + 1, format!("invalid date '{}'", cols[1])));
                continue;
            }
        };

        let parsed_cents = match parse_decimal_to_cents(&cols[6]) {
            Ok(c) if c != 0 => c,
            _ => {
                skipped_rows.push((line_idx + 1, format!("invalid amount '{}'", cols[6])));
                continue;
            }
        };

        let kind = match cols[2].to_ascii_lowercase().as_str() {
            "income" => TransactionKind::Income,
            "transfer" => TransactionKind::Transfer,
            "expense" => TransactionKind::Expense,
            _ if parsed_cents > 0 => TransactionKind::Income,
            _ => TransactionKind::Expense,
        };

        let merchant = if cols[3].is_empty() {
            "Imported Entry".to_string()
        } else {
            cols[3].clone()
        };

        let category_id = category_lookup
            .get(&cols[4].to_ascii_lowercase())
            .copied()
            .unwrap_or(fallback_category_id);

        let status = if cols
            .get(8)
            .map(|s| s.eq_ignore_ascii_case("pending"))
            .unwrap_or(false)
        {
            TransactionStatus::Pending
        } else {
            TransactionStatus::Cleared
        };

        let note = cols.get(9).cloned().unwrap_or_default();

        imported.push(Transaction {
            id: Uuid::parse_str(&cols[0]).unwrap_or_else(|_| Uuid::new_v4()),
            account_id: default_account_id,
            category_id,
            transfer_account_id: None,
            kind,
            amount_cents: parsed_cents.abs(),
            merchant,
            note,
            occurred_on,
            status,
            tags: vec!["csv-import".to_string()],
            created_at: now,
            updated_at: now,
            deleted_at: None,
        });
    }

    CsvImportResult {
        imported,
        skipped_rows,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{Account, AccountKind, BudgetSettings, Category, CategoryKind};

    #[test]
    fn round_trips_csv_with_quotes_and_commas() {
        let now = Utc::now();
        let account_id = Uuid::new_v4();
        let category_id = Uuid::new_v4();

        let snapshot = LedgerSnapshot {
            accounts: vec![Account {
                id: account_id,
                name: "Main Checking".into(),
                kind: AccountKind::Checking,
                currency: "USD".into(),
                opening_balance_cents: 0,
                archived: false,
                created_at: now,
                updated_at: now,
                deleted_at: None,
            }],
            categories: vec![Category {
                id: category_id,
                name: "Dining".into(),
                icon: "utensils".into(),
                color: "amber".into(),
                kind: CategoryKind::Expense,
                monthly_limit_cents: Some(30_000),
                rollover_enabled: false,
                created_at: now,
                updated_at: now,
                deleted_at: None,
            }],
            transactions: vec![Transaction {
                id: Uuid::new_v4(),
                account_id,
                category_id,
                transfer_account_id: None,
                kind: TransactionKind::Expense,
                amount_cents: 1_895,
                merchant: "Cafe, \"North\"".into(),
                note: "Lunch, team".into(),
                occurred_on: NaiveDate::from_ymd_opt(2026, 2, 4).unwrap(),
                status: TransactionStatus::Cleared,
                tags: vec![],
                created_at: now,
                updated_at: now,
                deleted_at: None,
            }],
            recurring_rules: vec![],
            goals: vec![],
            settings: BudgetSettings::default(),
            server_time: now,
        };

        let csv = export_transactions_csv(&snapshot);
        let mut lookup = HashMap::new();
        lookup.insert("dining".into(), category_id);
        let res = import_transactions_csv(&csv, account_id, category_id, &lookup, now);

        assert!(res.skipped_rows.is_empty());
        assert_eq!(res.imported.len(), 1);
        assert_eq!(res.imported[0].merchant, "Cafe, \"North\"");
        assert_eq!(res.imported[0].note, "Lunch, team");
        assert_eq!(res.imported[0].amount_cents, 1_895);
    }
}
