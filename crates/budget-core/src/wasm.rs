use chrono::NaiveDate;
use wasm_bindgen::prelude::*;

use crate::analytics::compute_monthly_summary;
use crate::models::LedgerSnapshot;
use crate::money::parse_decimal_to_cents;

#[wasm_bindgen]
pub fn parse_money_cents_wasm(input: &str) -> Result<i64, JsValue> {
    parse_decimal_to_cents(input).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[wasm_bindgen]
pub fn compute_monthly_summary_json(
    snapshot_json: &str,
    year: i32,
    month: u32,
    today_iso: &str,
) -> Result<String, JsValue> {
    let snapshot: LedgerSnapshot = serde_json::from_str(snapshot_json)
        .map_err(|e| JsValue::from_str(&format!("invalid snapshot json: {e}")))?;
    let today = NaiveDate::parse_from_str(today_iso, "%Y-%m-%d")
        .map_err(|e| JsValue::from_str(&format!("invalid date: {e}")))?;

    let summary = compute_monthly_summary(&snapshot, year, month, today)
        .map_err(|e| JsValue::from_str(&e.to_string()))?;

    serde_json::to_string(&summary).map_err(|e| JsValue::from_str(&e.to_string()))
}
