use thiserror::Error;

/// Domain-level validation and parsing errors for VaultFlow.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum DomainError {
    #[error(
        "invalid monetary amount '{0}': expected signed decimal with up to 2 fractional digits"
    )]
    InvalidMoney(String),

    #[error("amount must be strictly positive, got {0}")]
    NonPositiveAmount(i64),

    #[error("field '{0}' must not be empty")]
    EmptyField(&'static str),

    #[error("invalid currency code '{0}': expected 3-letter ISO 4217 code")]
    InvalidCurrency(String),

    #[error("invalid date '{0}': expected YYYY-MM-DD")]
    InvalidDate(String),

    #[error("month {0} out of range (1..=12)")]
    InvalidMonth(u32),

    #[error("entity not found: {0}")]
    NotFound(String),

    #[error("serialization error: {0}")]
    Serialization(String),
}
