use serde::{Deserialize, Serialize};
use std::fmt::Display;
use std::str::FromStr;

#[derive(Debug, Serialize, Deserialize, Clone, Hash, PartialEq, Eq, Default)]
pub enum League {
    Standard,
    Hardcore,
    #[serde(alias = "Solo Self-Found", alias = "SSF Standard")]
    SSFStandard,
    #[serde(alias = "SSF Hardcore", alias = "Hardcore SSF")]
    SSFHardcore,
    #[default]
    Covens,
    #[serde(alias = "Hardcore Covens")]
    HardcoreCovens,
    #[serde(alias = "SSF Covens")]
    SSFCovens,
    #[serde(alias = "HC SSF Covens")]
    SSFHCCovens,
    #[serde(untagged)]
    Custom(String),
}

impl League {
    pub fn is_trade(&self) -> bool {
        TradeLeague::try_from(self.to_owned()).is_ok()
    }
}

impl Display for League {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            League::Standard => write!(f, "Standard"),
            League::Hardcore => write!(f, "Hardcore"),
            League::SSFStandard => write!(f, "Solo Self-Found"),
            League::SSFHardcore => write!(f, "Hardcore SSF"),
            League::Covens => write!(f, "Covens"),
            League::HardcoreCovens => write!(f, "Hardcore Covens"),
            League::SSFCovens => write!(f, "SSF Covens"),
            League::SSFHCCovens => write!(f, "HC SSF Covens"),
            League::Custom(league) => write!(f, "{league}"),
        }
    }
}

impl From<TradeLeague> for League {
    fn from(value: TradeLeague) -> Self {
        match value {
            TradeLeague::Standard => League::Standard,
            TradeLeague::Hardcore => League::Hardcore,
            TradeLeague::Covens => League::Covens,
            TradeLeague::HardcoreCovens => League::HardcoreCovens,
        }
    }
}

#[derive(Debug, Serialize, Deserialize, Clone, Copy, Hash, Eq, PartialEq, Default)]
pub enum TradeLeague {
    Standard,
    Hardcore,
    #[default]
    Covens,
    #[serde(alias = "Hardcore Covens", rename = "Hardcore Covens")]
    HardcoreCovens,
}

impl Display for TradeLeague {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            TradeLeague::Standard => write!(f, "Standard"),
            TradeLeague::Hardcore => write!(f, "Hardcore"),
            TradeLeague::Covens => write!(f, "Covens"),
            TradeLeague::HardcoreCovens => write!(f, "Hardcore Covens"),
        }
    }
}

impl FromStr for TradeLeague {
    type Err = String;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match s {
            "Standard" => Ok(TradeLeague::Standard),
            "Hardcore" => Ok(TradeLeague::Hardcore),
            "Covens" => Ok(TradeLeague::Covens),
            "Hardcore Covens" => Ok(TradeLeague::HardcoreCovens),
            _ => Err(format!("Unknown trade league: {s}")),
        }
    }
}

impl TryFrom<League> for TradeLeague {
    type Error = &'static str;

    fn try_from(value: League) -> Result<Self, Self::Error> {
        let msg = "This league is not a trade league";

        match value {
            League::Standard => Ok(TradeLeague::Standard),
            League::Hardcore => Ok(TradeLeague::Hardcore),
            League::SSFStandard => Err(msg),
            League::SSFHardcore => Err(msg),
            League::Covens => Ok(TradeLeague::Covens),
            League::HardcoreCovens => Ok(TradeLeague::HardcoreCovens),
            League::SSFCovens => Err(msg),
            League::SSFHCCovens => Err(msg),
            League::Custom(_) => Err(msg),
        }
    }
}
