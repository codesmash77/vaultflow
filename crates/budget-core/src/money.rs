use crate::error::DomainError;

/// Parses a human-entered decimal string (e.g. `"$1,234.56"`, `"-42.5"`, `"100"`)
/// into exact integer minor units (`i64` cents) without any floating-point conversion.
pub fn parse_decimal_to_cents(input: &str) -> Result<i64, DomainError> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err(DomainError::InvalidMoney(input.to_string()));
    }

    let mut rest = trimmed;
    let mut negative = false;

    if let Some(stripped) = rest.strip_prefix('-') {
        negative = true;
        rest = stripped.trim_start();
    } else if let Some(stripped) = rest.strip_prefix('+') {
        rest = stripped.trim_start();
    }

    // Strip common leading currency symbols
    rest = rest.trim_start_matches(['$', '€', '£', '¥', '₹']);
    let cleaned: String = rest.chars().filter(|c| *c != ',' && *c != '_').collect();
    if cleaned.is_empty() {
        return Err(DomainError::InvalidMoney(input.to_string()));
    }

    let mut parts = cleaned.split('.');
    let whole_str = parts.next().unwrap_or("");
    let frac_str = parts.next();

    if parts.next().is_some() {
        return Err(DomainError::InvalidMoney(input.to_string()));
    }

    if whole_str.is_empty() && frac_str.is_none() {
        return Err(DomainError::InvalidMoney(input.to_string()));
    }

    let whole: i64 = if whole_str.is_empty() {
        0
    } else {
        if !whole_str.chars().all(|c| c.is_ascii_digit()) {
            return Err(DomainError::InvalidMoney(input.to_string()));
        }
        whole_str
            .parse::<i64>()
            .map_err(|_| DomainError::InvalidMoney(input.to_string()))?
    };

    let frac: i64 = match frac_str {
        None => 0,
        Some(f) => {
            if f.len() > 2 || !f.chars().all(|c| c.is_ascii_digit()) {
                return Err(DomainError::InvalidMoney(input.to_string()));
            }
            match f.len() {
                0 => 0,
                1 => {
                    f.parse::<i64>()
                        .map_err(|_| DomainError::InvalidMoney(input.to_string()))?
                        * 10
                }
                2 => f
                    .parse::<i64>()
                    .map_err(|_| DomainError::InvalidMoney(input.to_string()))?,
                _ => unreachable!(),
            }
        }
    };

    let abs_cents = whole
        .checked_mul(100)
        .and_then(|w| w.checked_add(frac))
        .ok_or_else(|| DomainError::InvalidMoney(input.to_string()))?;

    if negative {
        abs_cents
            .checked_neg()
            .ok_or_else(|| DomainError::InvalidMoney(input.to_string()))
    } else {
        Ok(abs_cents)
    }
}

/// Formats integer cents into a human-readable currency string (e.g., `-$1,234.50`).
pub fn format_cents(cents: i64, currency: &str) -> String {
    let symbol = match currency.to_uppercase().as_str() {
        "EUR" => "€",
        "GBP" => "£",
        "AED" => "AED ",
        "INR" => "₹",
        _ => "$",
    };
    let sign = if cents < 0 { "-" } else { "" };
    let abs = cents.unsigned_abs();
    let whole = abs / 100;
    let frac = abs % 100;

    let whole_str = whole.to_string();
    let mut grouped = String::with_capacity(whole_str.len() + whole_str.len() / 3);
    for (idx, ch) in whole_str.chars().rev().enumerate() {
        if idx > 0 && idx % 3 == 0 {
            grouped.push(',');
        }
        grouped.push(ch);
    }
    let grouped_whole: String = grouped.chars().rev().collect();
    format!("{sign}{symbol}{grouped_whole}.{frac:02}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_exact_decimals_without_float_drift() {
        assert_eq!(parse_decimal_to_cents("0.10").unwrap(), 10);
        assert_eq!(parse_decimal_to_cents("0.20").unwrap(), 20);
        assert_eq!(parse_decimal_to_cents("1,234.56").unwrap(), 123_456);
        assert_eq!(parse_decimal_to_cents("-$42.5").unwrap(), -4_250);
        assert_eq!(parse_decimal_to_cents("100").unwrap(), 10_000);
        assert_eq!(parse_decimal_to_cents(".75").unwrap(), 75);
    }

    #[test]
    fn rejects_invalid_money_strings() {
        assert!(parse_decimal_to_cents("").is_err());
        assert!(parse_decimal_to_cents("12.345").is_err());
        assert!(parse_decimal_to_cents("abc").is_err());
        assert!(parse_decimal_to_cents("1.2.3").is_err());
    }

    #[test]
    fn formats_signed_currencies() {
        assert_eq!(format_cents(123_456, "USD"), "$1,234.56");
        assert_eq!(format_cents(-4_250, "EUR"), "-€42.50");
        assert_eq!(format_cents(5, "USD"), "$0.05");
    }
}
