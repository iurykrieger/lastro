//! Value domains. A model whose inputs are all finite can be enumerated, which
//! turns "checked on every row" into a proof over the declared domain.

use crate::lsl::{common, type_of_value, Env, Type, Value};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Domain {
    Bool,
    Enum { values: Vec<Value> },
    Int {
        #[serde(default)]
        min: Option<i64>,
        #[serde(default)]
        max: Option<i64>,
    },
    String {
        #[serde(default)]
        examples: Option<Vec<String>>,
    },
    /// Exact decimals with up to `places` digits after the point (default 2).
    Decimal {
        #[serde(default)]
        min: Option<f64>,
        #[serde(default)]
        max: Option<f64>,
        #[serde(default)]
        places: Option<u32>,
    },
    /// Lists of up to `max` items.
    List {
        items: Box<Domain>,
        #[serde(default)]
        max: Option<u32>,
    },
}

/// Values of a domain listed at most.
const LISTED: u64 = 1_000_000;

impl Domain {
    /// Number of values, or None when the domain is infinite.
    pub fn size(&self) -> Option<u64> {
        match self {
            Domain::Bool => Some(2),
            Domain::Enum { values } => Some(values.len() as u64),
            Domain::Int { min: Some(a), max: Some(b) } => Some(if b >= a { (b - a + 1) as u64 } else { 0 }),
            Domain::List { max: Some(0), .. } => Some(1),
            Domain::List { items, max: Some(max) } => {
                let n = items.size()?;
                (0..=*max).try_fold(0u64, |sum, k| sum.checked_add(n.checked_pow(k)?))
            }
            _ => None,
        }
    }

    pub fn values(&self) -> Option<Vec<Value>> {
        match self {
            Domain::Bool => Some(vec![Value::Bool(false), Value::Bool(true)]),
            Domain::Enum { values } => Some(values.clone()),
            Domain::Int { min: Some(a), max: Some(b) } if b - a <= LISTED as i64 => Some((*a..=*b).map(|i| Value::Num(i as f64)).collect()),
            // Shorter lists first, then in the order of the items.
            Domain::List { items, max: Some(max) } if self.size()? <= LISTED => {
                let items = if *max == 0 { vec![] } else { items.values()? };
                let mut level: Vec<Vec<Value>> = vec![vec![]];
                let mut all = level.clone();
                for _ in 0..*max {
                    level = level.iter().flat_map(|l| items.iter().map(move |v| [l.as_slice(), std::slice::from_ref(v)].concat())).collect();
                    all.extend(level.iter().cloned());
                }
                Some(all.into_iter().map(Value::List).collect())
            }
            _ => None,
        }
    }

    /// What its values are; None when they are of several kinds.
    pub fn kind(&self) -> Option<Type> {
        match self {
            Domain::Bool => Some(Type::Bool),
            Domain::Int { .. } => Some(Type::Int),
            Domain::Decimal { .. } => Some(Type::Decimal),
            Domain::String { .. } => Some(Type::Text),
            Domain::List { items, .. } => Some(Type::List(Box::new(items.kind()?))),
            Domain::Enum { values } => {
                let all = common(values.iter().map(type_of_value))?;
                values.iter().all(|v| type_of_value(v).is_some_and(|t| t == all || (t == Type::Int && all == Type::Decimal))).then_some(all)
            }
        }
    }

    pub fn contains(&self, v: &Value) -> bool {
        match (self, v) {
            (Domain::Bool, Value::Bool(_)) => true,
            (Domain::Enum { values }, v) => values.contains(v),
            (Domain::Int { min, max }, Value::Num(n)) => {
                n.fract() == 0.0 && min.is_none_or(|m| *n >= m as f64) && max.is_none_or(|m| *n <= m as f64)
            }
            (Domain::String { .. }, Value::Str(_)) => true,
            (Domain::Decimal { min, max, places }, Value::Num(n)) => {
                let digits = n.to_string().split_once('.').map_or(0, |(_, d)| d.len());
                digits <= places.unwrap_or(2) as usize && min.is_none_or(|m| *n >= m) && max.is_none_or(|m| *n <= m)
            }
            (Domain::List { items, max }, Value::List(l)) => max.is_none_or(|m| l.len() <= m as usize) && l.iter().all(|v| items.contains(v)),
            _ => false,
        }
    }
}

pub type Table = BTreeMap<String, Domain>;

/// Size of the cartesian product, or None if any domain is infinite (or it overflows).
pub fn space_size(t: &Table) -> Option<u64> {
    t.values().try_fold(1u64, |acc, d| d.size().and_then(|s| acc.checked_mul(s)))
}

/// Deterministic enumeration of the whole space (keys in sorted order).
pub fn enumerate(t: &Table) -> Option<Vec<Env>> {
    let keys: Vec<&String> = t.keys().collect();
    let values: Vec<Vec<Value>> = t.values().map(|d| d.values()).collect::<Option<_>>()?;
    let mut out = vec![Env::new()];
    for (k, vs) in keys.iter().zip(values) {
        let mut next = Vec::with_capacity(out.len() * vs.len());
        for env in &out {
            for v in &vs {
                let mut e = env.clone();
                e.insert((*k).clone(), v.clone());
                next.push(e);
            }
        }
        out = next;
    }
    Some(out)
}

/// Canonical key of an environment restricted to the table's fields.
pub fn key_of(env: &Env, t: &Table) -> String {
    t.keys().map(|k| format!("{k}={}", env.get(k).map(|v| v.to_string()).unwrap_or_default())).collect::<Vec<_>>().join("|")
}

/// mulberry32: same seed, same samples, same verdict. The same generator the SDKs use.
#[derive(Debug, Clone)]
pub struct Rng(u32);

impl Rng {
    pub fn new(seed: u32) -> Self {
        Rng(seed)
    }

    /// A number in 0..1.
    pub fn unit(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6d2b_79f5);
        let a = self.0;
        let mut t = (a ^ (a >> 15)).wrapping_mul(a | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        f64::from(t ^ (t >> 14)) / 4_294_967_296.0
    }

    /// An index below `n`.
    pub fn below(&mut self, n: usize) -> usize {
        (self.unit() * n as f64) as usize
    }
}

impl Domain {
    pub fn sample(&self, rng: &mut Rng) -> Value {
        match self {
            Domain::Bool => Value::Bool(rng.unit() < 0.5),
            Domain::Enum { values } => values[rng.below(values.len())].clone(),
            Domain::Int { min, max } => {
                let (min, max) = (min.unwrap_or(-1_000_000) as f64, max.unwrap_or(1_000_000) as f64);
                // Biased toward the boundaries, where bugs live.
                let r = rng.unit();
                Value::Num(if r < 0.1 {
                    min
                } else if r < 0.2 {
                    max
                } else if r < 0.3 && min <= 0.0 && max >= 0.0 {
                    0.0
                } else {
                    min + (rng.unit() * (max - min + 1.0)).floor()
                })
            }
            Domain::String { examples } => {
                let ex = examples.as_deref().unwrap_or_default();
                if !ex.is_empty() && rng.unit() < 0.7 {
                    return Value::Str(ex[rng.below(ex.len())].clone());
                }
                let len = rng.below(12);
                Value::Str((0..len).map(|_| (b'a' + rng.below(26) as u8) as char).collect())
            }
            Domain::Decimal { min, max, places } => {
                // The integers it stands for, so that every digit comes out exact.
                let places = places.unwrap_or(2);
                let scale = 10f64.powi(places as i32);
                let whole = |m: f64| (m * scale).round() as i64;
                let int = Domain::Int { min: Some(whole(min.unwrap_or(-10_000.0))), max: Some(whole(max.unwrap_or(10_000.0))) };
                match int.sample(rng) {
                    Value::Num(n) => Value::Num(format!("{n}e-{places}").parse().unwrap_or(0.0)),
                    v => v,
                }
            }
            Domain::List { items, max } => {
                let len = rng.below(max.unwrap_or(8) as usize + 1);
                Value::List((0..len).map(|_| items.sample(rng)).collect())
            }
        }
    }
}

pub fn sample(t: &Table, rng: &mut Rng) -> Env {
    t.iter().map(|(k, d)| (k.clone(), d.sample(rng))).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enumerates_the_full_product() {
        let mut t = Table::new();
        t.insert("a".into(), Domain::Bool);
        t.insert("b".into(), Domain::Enum { values: vec![Value::Str("x".into()), Value::Str("y".into()), Value::Str("z".into())] });
        assert_eq!(space_size(&t), Some(6));
        let all = enumerate(&t).unwrap();
        assert_eq!(all.len(), 6);
        let keys: std::collections::BTreeSet<_> = all.iter().map(|e| key_of(e, &t)).collect();
        assert_eq!(keys.len(), 6);
    }

    #[test]
    fn infinite_domains_are_not_enumerable() {
        let mut t = Table::new();
        t.insert("s".into(), Domain::String { examples: None });
        assert_eq!(space_size(&t), None);
        assert!(enumerate(&t).is_none());
    }

    #[test]
    fn the_generator_is_mulberry32() {
        // The first values the SDKs' rng(42) gives.
        let mut r = Rng::new(42);
        assert_eq!([r.unit(), r.unit()], [0.6011037519201636, 0.44829055899754167]);
    }

    #[test]
    fn lists_and_decimals() {
        let list = |items, max| Domain::List { items: Box::new(items), max };
        let int = Domain::Int { min: Some(0), max: Some(2) };
        assert_eq!(list(int.clone(), Some(2)).size(), Some(13));
        assert_eq!(list(int.clone(), Some(2)).values().unwrap().len(), 13);
        assert_eq!(list(int.clone(), None).size(), None);
        let money = Domain::Decimal { min: Some(0.0), max: Some(10.0), places: None };
        assert_eq!(list(money.clone(), Some(1)).size(), None);
        assert!(money.contains(&Value::Num(0.29)) && !money.contains(&Value::Num(0.295)) && !money.contains(&Value::Num(10.01)));
        let mut rng = Rng::new(1);
        assert!((0..500).all(|_| money.contains(&money.sample(&mut rng))));
    }

    #[test]
    fn membership() {
        let d = Domain::Int { min: Some(0), max: Some(9) };
        assert!(d.contains(&Value::Num(3.0)));
        assert!(!d.contains(&Value::Num(3.5)));
        assert!(!d.contains(&Value::Num(10.0)));
    }
}
