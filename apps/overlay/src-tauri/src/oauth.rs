use serde::{Deserialize, Serialize};
use tauri::AppHandle;

use crate::oauth_flow;
use crate::rate_limit;

const CHAR_API_BASE: &str = "https://api.pathofexile.com/character";

/// Shared client for GGG API calls — always with a timeout so a stalled
/// request can't hang the UI.
fn api_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {}", e))
}

/// GGG Character data
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct GggCharacter {
    pub name: String,
    pub class: String,
    pub level: u32,
    pub league: Option<String>,
    pub experience: Option<u64>,
    pub game: String,
}

/// Why a realm fetch failed — auth failures must NOT be silently folded into
/// "no characters": a user who revoked ExiledOrb on pathofexile.com would
/// otherwise be told to go check that they own characters.
enum RealmError {
    /// 401/403 — token revoked or otherwise rejected by GGG.
    Auth,
    /// Network / HTTP / parse failure.
    Other(String),
}

/// Fetch a single realm's characters via the documented OAuth endpoint.
/// Path is `/character` for PoE1 (default) and `/character/poe2` for PoE2.
/// Response shape: `{ "characters": [...] }` (per developer docs).
async fn fetch_realm(
    client: &reqwest::Client,
    token: &str,
    realm: Option<&str>,
) -> Result<Vec<GggCharacter>, RealmError> {
    let url = match realm {
        Some(r) => format!("{}/{}", CHAR_API_BASE, r),
        None => CHAR_API_BASE.to_string(),
    };

    let game_tag = match realm {
        Some("poe2") => "poe2",
        _ => "poe1",
    };

    let res = match rate_limit::send(
        "character-list",
        client.get(&url).bearer_auth(token).header(
            "User-Agent",
            concat!("exiled-orb/", env!("CARGO_PKG_VERSION")),
        ),
    )
    .await
    {
        Ok(r) => r,
        Err(e) => {
            eprintln!("[ExiledOrb] fetch_realm {:?} network error: {}", realm, e);
            return Err(RealmError::Other(e));
        }
    };

    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        eprintln!(
            "[ExiledOrb] fetch_realm {:?} HTTP {}: {}",
            realm, status, body
        );
        if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
            return Err(RealmError::Auth);
        }
        return Err(RealmError::Other(format!("GGG API error ({status})")));
    }

    let data: serde_json::Value = match res.json().await {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[ExiledOrb] fetch_realm {:?} parse error: {}", realm, e);
            return Err(RealmError::Other(format!("Response parse error: {e}")));
        }
    };

    // Documented shape is { "characters": [...] }; fall back to a top-level
    // array just in case GGG returns something different in practice.
    let chars = data
        .get("characters")
        .and_then(|v| v.as_array())
        .cloned()
        .or_else(|| data.as_array().cloned())
        .unwrap_or_default();

    Ok(chars
        .iter()
        .filter_map(|c| {
            Some(GggCharacter {
                name: c["name"].as_str()?.to_string(),
                class: c["class"].as_str()?.to_string(),
                level: c["level"].as_u64()? as u32,
                league: c["league"].as_str().map(|s| s.to_string()),
                experience: c["experience"].as_u64(),
                game: game_tag.to_string(),
            })
        })
        .collect())
}

/// Fetch characters from both PoE1 and PoE2 via the OAuth-authenticated
/// `api.pathofexile.com/character` endpoint. Account is identified by the
/// stored access token — no `accountName` param needed.
#[tauri::command]
pub async fn fetch_characters(app: AppHandle) -> Result<Vec<GggCharacter>, String> {
    let token = oauth_flow::get_access_token(&app).await?;
    let client = api_client()?;

    let (poe1, poe2) = tokio::join!(
        fetch_realm(&client, &token, None),
        fetch_realm(&client, &token, Some("poe2")),
    );

    // Either realm rejecting the token means the authorization is gone
    // (revoked on pathofexile.com, or otherwise invalidated) — say so
    // instead of pretending the account is empty.
    if matches!(poe1, Err(RealmError::Auth)) || matches!(poe2, Err(RealmError::Auth)) {
        return Err(
            "GGG rejected the authorization — it may have been revoked on pathofexile.com. Disconnect (✕) and connect again.".to_string(),
        );
    }

    // Both realms failed outright (network down, GGG outage): report it.
    // One realm failing while the other succeeds is fine — a PoE2-only
    // account can error on the PoE1 endpoint and vice versa.
    let (all, err) = match (poe1, poe2) {
        (Err(RealmError::Other(e1)), Err(RealmError::Other(e2))) => {
            return Err(format!(
                "Could not reach the GGG API. PoE1: {e1} — PoE2: {e2}"
            ));
        }
        (Ok(a), Ok(b)) => {
            let mut v = a;
            v.extend(b);
            (v, None)
        }
        (Ok(a), Err(RealmError::Other(e))) | (Err(RealmError::Other(e)), Ok(a)) => (a, Some(e)),
        // Auth errors were handled above.
        _ => unreachable!("RealmError::Auth handled before the match"),
    };

    if let Some(e) = err {
        eprintln!("[ExiledOrb] fetch_characters: one realm failed: {e}");
    }

    // An empty result with no errors is a legitimately empty account — the
    // frontend renders its empty state; this is NOT an error.
    Ok(dedupe_by_name_keep_max_level(all))
}

/// Dedupe characters by name (the same character can appear in both realm
/// responses), keeping the higher-level entry, sorted by level descending.
fn dedupe_by_name_keep_max_level(all: Vec<GggCharacter>) -> Vec<GggCharacter> {
    let mut seen = std::collections::HashMap::new();
    for char in &all {
        let entry = seen.entry(char.name.clone()).or_insert(char.clone());
        if char.level > entry.level {
            *entry = char.clone();
        }
    }
    let mut deduped: Vec<GggCharacter> = seen.into_values().collect();
    deduped.sort_by_key(|c| std::cmp::Reverse(c.level));
    deduped
}

/// One mod line from the GGG item API. Since 3.29 (API changelog,
/// 2026-07-21) `implicitMods`/`explicitMods` are ItemMod objects
/// (`{ description, flags: { crafted, fractured, desecrated, … } }`) instead
/// of plain strings; accept both so older/other responses keep working.
fn mod_text(m: &serde_json::Value) -> Option<String> {
    if let Some(s) = m.as_str() {
        return Some(s.to_string());
    }
    let text = m["description"].as_str()?;
    let flags = &m["flags"];
    let tag = ["crafted", "fractured", "desecrated", "mutated"]
        .into_iter()
        .find(|f| flags[*f].as_bool() == Some(true));
    Some(match tag {
        Some(t) => format!("{text} ({t})"),
        None => text.to_string(),
    })
}

#[cfg(test)]
mod tests {
    #[test]
    fn mod_text_handles_strings_and_item_mod_objects() {
        use serde_json::json;
        assert_eq!(
            mod_text(&json!("+80 to maximum Life")).as_deref(),
            Some("+80 to maximum Life")
        );
        assert_eq!(
            mod_text(&json!({ "description": "+40% to Fire Resistance" })).as_deref(),
            Some("+40% to Fire Resistance")
        );
        assert_eq!(
            mod_text(
                &json!({ "description": "+20% to Cold Resistance", "flags": { "crafted": true } })
            )
            .as_deref(),
            Some("+20% to Cold Resistance (crafted)")
        );
        assert_eq!(mod_text(&json!({ "flags": {} })), None);
    }

    use super::*;

    fn ch(name: &str, level: u32, game: &str) -> GggCharacter {
        GggCharacter {
            name: name.to_string(),
            class: "Witch".to_string(),
            level,
            league: None,
            experience: None,
            game: game.to_string(),
        }
    }

    #[test]
    fn dedupe_keeps_higher_level_and_sorts_desc() {
        let deduped = dedupe_by_name_keep_max_level(vec![
            ch("Alice", 40, "poe1"),
            ch("Bob", 90, "poe1"),
            ch("Alice", 76, "poe2"), // same name, higher level → wins
        ]);
        assert_eq!(deduped.len(), 2);
        assert_eq!(deduped[0].name, "Bob");
        assert_eq!(deduped[1].name, "Alice");
        assert_eq!(deduped[1].level, 76);
        assert_eq!(deduped[1].game, "poe2");
    }

    #[test]
    fn dedupe_handles_empty_and_singleton() {
        assert!(dedupe_by_name_keep_max_level(vec![]).is_empty());
        let one = dedupe_by_name_keep_max_level(vec![ch("Solo", 12, "poe1")]);
        assert_eq!(one.len(), 1);
        assert_eq!(one[0].name, "Solo");
    }
}

/// A single socket with color and link group
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SocketInfo {
    pub color: String,
    pub group: u32,
}

/// A single equipped item
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct GggItem {
    pub name: String,
    pub base_type: String,
    pub inventory_id: String,
    pub icon: String,
    pub rarity: String,
    pub socket_count: Option<u32>,
    pub max_links: Option<u32>,
    pub socket_details: Vec<SocketInfo>,
    pub ilvl: Option<u32>,
    pub corrupted: bool,
    pub mods: Vec<String>,
}

/// Fetch equipped items for a character via the documented OAuth endpoint
/// `GET api.pathofexile.com/character[/<realm>]/<name>`. The response includes
/// equipment, inventory (PoE1), rucksack (PoE1), and skills (PoE2) — we only
/// surface `equipment` for now to match the existing build-analysis flow.
#[tauri::command]
pub async fn fetch_character_items(
    app: AppHandle,
    character: String,
    game: String,
) -> Result<Vec<GggItem>, String> {
    let token = oauth_flow::get_access_token(&app).await?;
    let client = api_client()?;

    let encoded_name = oauth_flow::urlencode(&character);
    let url = if game == "poe2" {
        format!("{}/poe2/{}", CHAR_API_BASE, encoded_name)
    } else {
        format!("{}/{}", CHAR_API_BASE, encoded_name)
    };

    let res = rate_limit::send(
        "character-items",
        client.get(&url).bearer_auth(&token).header(
            "User-Agent",
            concat!("exiled-orb/", env!("CARGO_PKG_VERSION")),
        ),
    )
    .await?;

    if !res.status().is_success() {
        let status = res.status();
        let body = res.text().await.unwrap_or_default();
        return Err(format!("API error ({}): {}", status, body));
    }

    let data: serde_json::Value = res
        .json()
        .await
        .map_err(|e| format!("Parse error: {}", e))?;

    // Documented shape: { "character": { ..., "equipment": [...], ... } }.
    // Fall back to top-level `equipment` just in case.
    let equipment = data
        .get("character")
        .and_then(|c| c.get("equipment"))
        .or_else(|| data.get("equipment"))
        .and_then(|e| e.as_array())
        .cloned()
        .unwrap_or_default();

    let items = equipment
        .iter()
        .filter_map(|item| {
            let inventory_id = item["inventoryId"].as_str()?.to_string();

            // Sockets — same shape as legacy character-window
            let mut socket_details: Vec<SocketInfo> = Vec::new();
            let (socket_count, max_links) = if let Some(sockets) = item["sockets"].as_array() {
                let count = sockets.len() as u32;
                let mut groups: std::collections::HashMap<u64, u32> =
                    std::collections::HashMap::new();
                for s in sockets {
                    let group = s["group"].as_u64().unwrap_or(0) as u32;
                    *groups.entry(group as u64).or_insert(0) += 1;
                    let attr = s["attr"].as_str().unwrap_or("G");
                    let color = match attr {
                        "S" => "R",
                        "D" => "G",
                        "I" => "B",
                        "G" => "W",
                        "A" => "A",
                        "DV" => "W",
                        _ => "W",
                    };
                    socket_details.push(SocketInfo {
                        color: color.to_string(),
                        group,
                    });
                }
                let max = groups.values().max().copied().unwrap_or(0);
                (Some(count), Some(max))
            } else {
                (None, None)
            };

            let rarity = match item["frameType"].as_u64().unwrap_or(0) {
                0 => "Normal",
                1 => "Magic",
                2 => "Rare",
                3 => "Unique",
                4 => "Gem",
                5 => "Currency",
                _ => "Normal",
            };

            // Implicits first (they read like base stats), then explicits.
            let mods: Vec<String> = ["implicitMods", "explicitMods"]
                .iter()
                .flat_map(|key| item[*key].as_array().into_iter().flatten())
                .filter_map(mod_text)
                .collect();

            Some(GggItem {
                name: item["name"].as_str().unwrap_or("").to_string(),
                base_type: item["typeLine"].as_str()?.to_string(),
                inventory_id,
                icon: item["icon"].as_str().unwrap_or("").to_string(),
                rarity: rarity.to_string(),
                socket_count,
                max_links,
                socket_details,
                ilvl: item["ilvl"].as_u64().map(|v| v as u32),
                corrupted: item["corrupted"].as_bool().unwrap_or(false),
                mods,
            })
        })
        .collect();

    Ok(items)
}
