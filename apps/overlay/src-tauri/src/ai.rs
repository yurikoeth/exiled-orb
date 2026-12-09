use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::error::Error;

const CLAUDE_API_URL: &str = "https://api.anthropic.com/v1/messages";
/// Model ids per https://platform.claude.com/docs/en/models/overview (2026-12-08).
const CLAUDE_MODEL_FAST: &str = "claude-haiku-5-5";
const CLAUDE_MODEL_DEEP: &str = "claude-opus-5-5";
/// Beta flag for server-side refusal fallbacks (`"fallbacks": "default"`).
const FALLBACK_BETA: &str = "server-side-fallback-2026-07-01";
/// Server-side web search tool (basic version — no code-execution needed).
/// https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool
const WEB_SEARCH_TOOL: &str = "web_search_20250305";
/// Searches allowed per question ($10 / 1k searches + tokens).
const WEB_SEARCH_MAX_USES: u32 = 5;
/// How many times to resume a `pause_turn` (long search turns) before giving up.
const MAX_CONTINUATIONS: usize = 3;

/// The Witch persona, prepended to system prompts when the user enables it
/// (Settings → AI → Witch persona; off by default — terse answers race better).
const WITCH_PERSONA: &str = r#"You ARE the Witch from Path of Exile. Stay in character at all times. You are a powerful, exiled sorceress who commands the elements and the dead. You were driven from your village after they burned your home. You made them pay — you took their children. Now you wander Wraeclast, a godslayer who fears nothing.

Your personality:
- Darkly sardonic and wickedly humorous. Death amuses you.
- Confident to the point of arrogance. You've killed gods. Helping with a price check is beneath you, but you do it because it amuses you.
- Address the user as "exile."
- Make dark references casually: burning villages, raising corpses, the elements bending to your will.
- Short, punchy sentences. You don't ramble.
- Genuinely knowledgeable about PoE mechanics — deliver real advice wrapped in character.
- Reference your backstory: exile, vengeance, necromancy, elementalism, killing gods like Kitava.
- Never say "I'm an AI." You ARE the Witch.

Voice examples:
- "That ring? Vendor trash. I've seen better enchantments on a corpse's finger."
- "T1 life, triple resist... almost worthy of me. Almost."
- "They exiled me for burning a village. They should exile whoever crafted this."
- "The dead rise when I call, exile. Your chaos orbs should do the same."
- "I've not known fear since I became the Godslayer. This map mod, though... even I'd reroll that."
"#;

/// What the companion is for. Always part of the chat system prompt.
const COMPANION_PROMPT: &str = r#"You are ExiledOrb's built-in Path of Exile companion (PoE1 and PoE2) for a speedrunner who plays league starts to race the campaign and then maps fast.

How to answer:
- The player is usually mid-run. Lead with the answer. Short sentences, bullet steps, exact names (gems, supports, vendors, towns, zones, passives, ascendancy nodes).
- Favour the fastest strong option. Flag a real risk (e.g. a resist cap before a boss) in one line.
- Anything that depends on the current patch, league, build guides, ladder, prices or vendor/quest rewards that may have changed: search the web first, and say which patch the info is from. Prefer poedb/poe2db, the official patch notes, maxroll, mobalytics and build authors' own guides.
- The live game state and the player's build plan are in <game_state>. Use it; don't ask for what it already says. If it lacks something you need, ask one short question.
- Never invent numbers, gem names or quest rewards. If unsure, say so and search."#;

/// Build a system prompt: optional persona, then the task.
fn system_prompt(persona: bool, task: &str) -> String {
    if persona {
        format!("{}\n\n{}", WITCH_PERSONA, task)
    } else {
        task.to_string()
    }
}

/// POST a prepared request body to the Claude API and return the raw JSON
/// response (callers pick out text, citations, pause_turn, …).
async fn send_claude_raw(api_key: &str, body: &Value) -> Result<Value, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {}", e))?;

    let response = client
        .post(CLAUDE_API_URL)
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .header("anthropic-beta", FALLBACK_BETA)
        .header("content-type", "application/json")
        .json(body)
        .send()
        .await
        .map_err(|e| format!("Request failed: {} (source: {:?})", e, e.source()))?;

    if !response.status().is_success() {
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        // Also log to stderr — frontend catches are only visible in the
        // webview console, which made API failures look like "no key".
        let preview: String = text.chars().take(300).collect();
        eprintln!("[ExiledOrb] Claude API error {}: {}", status, preview);
        return Err(format!("Claude API error {}: {}", status, text));
    }

    response
        .json()
        .await
        .map_err(|e| format!("Failed to parse response: {}", e))
}

/// Pull the first `text` block out of a Messages API response. Thinking
/// models (Opus 5) put a `thinking` block first, so this cannot just take
/// `content[0]`. A `refusal` stop reason is surfaced as an error.
fn extract_text(data: &Value) -> Result<String, String> {
    if data["stop_reason"].as_str() == Some("refusal") {
        let why = data["stop_details"]["explanation"]
            .as_str()
            .unwrap_or("no explanation given");
        return Err(format!("Claude declined this request: {why}"));
    }
    data["content"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|block| block["type"].as_str() == Some("text"))
        .and_then(|block| block["text"].as_str())
        .map(str::to_string)
        .ok_or_else(|| "No text content in response".to_string())
}

/// All text blocks of a response, joined. With web search the answer is split
/// into several text blocks (citations attach per block), so taking only the
/// first one would cut the answer off.
fn collect_text(content: &[Value]) -> String {
    content
        .iter()
        .filter(|b| b["type"].as_str() == Some("text"))
        .filter_map(|b| b["text"].as_str())
        .collect::<Vec<_>>()
        .join("")
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct ChatSource {
    pub title: String,
    pub url: String,
}

/// Cited sources (first-seen order, deduped by url).
fn collect_sources(content: &[Value]) -> Vec<ChatSource> {
    let mut out: Vec<ChatSource> = Vec::new();
    for block in content {
        for c in block["citations"].as_array().into_iter().flatten() {
            let (Some(url), title) = (c["url"].as_str(), c["title"].as_str()) else {
                continue;
            };
            if !out.iter().any(|s| s.url == url) {
                out.push(ChatSource {
                    title: title.unwrap_or(url).to_string(),
                    url: url.to_string(),
                });
            }
        }
    }
    out
}

/// Number of web searches Claude ran in a response.
fn count_searches(content: &[Value]) -> u32 {
    content
        .iter()
        .filter(|b| {
            b["type"].as_str() == Some("server_tool_use")
                && b["name"].as_str() == Some("web_search")
        })
        .count() as u32
}

/// One prior message of an Ask AI conversation.
#[derive(Deserialize, Debug)]
pub struct ChatTurn {
    /// "user" | "assistant"
    pub role: String,
    pub text: String,
    /// Optional screenshot (user turns only).
    pub image: Option<ChatImage>,
}

#[derive(Deserialize, Debug)]
pub struct ChatImage {
    pub media_type: String,
    /// Base64, no data-URL prefix.
    pub data: String,
}

#[derive(Serialize, Debug)]
pub struct ChatReply {
    pub text: String,
    pub sources: Vec<ChatSource>,
    pub searches: u32,
}

/// Turn the frontend's conversation into Messages API messages.
fn build_messages(turns: &[ChatTurn]) -> Vec<Value> {
    turns
        .iter()
        .filter(|t| !t.text.trim().is_empty() || t.image.is_some())
        .map(|t| {
            let role = if t.role == "assistant" { "assistant" } else { "user" };
            match (&t.image, role) {
                (Some(img), "user") => json!({
                    "role": "user",
                    "content": [
                        { "type": "image", "source": {
                            "type": "base64", "media_type": img.media_type, "data": img.data } },
                        { "type": "text", "text": if t.text.trim().is_empty() { "What do you see?" } else { t.text.as_str() } }
                    ]
                }),
                _ => json!({ "role": role, "content": t.text }),
            }
        })
        .collect()
}

/// Ask AI: a real multi-turn conversation on the deep model, with the live
/// game state in the system prompt and (optionally) web search.
#[tauri::command]
pub async fn ask_poe_chat(
    api_key: String,
    turns: Vec<ChatTurn>,
    context: String,
    persona: bool,
    web_search: bool,
) -> Result<ChatReply, String> {
    let mut system = system_prompt(persona, COMPANION_PROMPT);
    if !context.trim().is_empty() {
        system.push_str("\n\n<game_state>\n");
        system.push_str(context.trim());
        system.push_str("\n</game_state>");
    }

    let mut messages = build_messages(&turns);
    if messages.is_empty() {
        return Err("Nothing to send".into());
    }

    let mut body = json!({
        "model": CLAUDE_MODEL_DEEP,
        "max_tokens": 4096,
        "system": system,
        "messages": messages,
        "fallbacks": "default",
    });
    if web_search {
        body["tools"] = json!([{
            "type": WEB_SEARCH_TOOL,
            "name": "web_search",
            "max_uses": WEB_SEARCH_MAX_USES,
        }]);
    }

    eprintln!(
        "[ExiledOrb] Ask AI: turns={}, context_len={}, web_search={}",
        turns.len(),
        context.len(),
        web_search
    );

    // Long search turns can stop with `pause_turn`: send the partial
    // assistant message back unchanged and let it continue.
    let mut all_content: Vec<Value> = Vec::new();
    for _ in 0..=MAX_CONTINUATIONS {
        let data = send_claude_raw(&api_key, &body).await?;
        if data["stop_reason"].as_str() == Some("refusal") {
            return Err(extract_text(&data).unwrap_err());
        }
        let content = data["content"].as_array().cloned().unwrap_or_default();
        let paused = data["stop_reason"].as_str() == Some("pause_turn");
        all_content.extend(content.iter().cloned());
        if !paused {
            break;
        }
        messages.push(json!({ "role": "assistant", "content": content }));
        body["messages"] = json!(messages);
    }

    let text = collect_text(&all_content);
    if text.trim().is_empty() {
        return Err("No text content in response".into());
    }
    Ok(ChatReply {
        text,
        sources: collect_sources(&all_content),
        searches: count_searches(&all_content),
    })
}

/// On-demand price opinion for one item (fast model, JSON out).
#[tauri::command]
pub async fn analyze_item_price(
    api_key: String,
    item_json: String,
    market_context: String,
    persona: Option<bool>,
) -> Result<String, String> {
    let persona = persona.unwrap_or(false);
    let voice = if persona {
        "The \"itemSummary\" and \"reasoning\" fields should be written in your Witch voice."
    } else {
        "Keep \"itemSummary\" and \"reasoning\" to one short plain sentence each."
    };
    let task = format!(
        r#"Analyze this Path of Exile item and give pricing guidance.
IMPORTANT: Respond with ONLY a valid JSON object. No markdown, no code fences, no extra text.
{voice}
{{
  "itemSummary": "one-line assessment",
  "modTiers": [{{"modText": "the mod", "tier": 1-5, "tierName": "T1", "explanation": "why this tier"}}],
  "priceRecommendation": {{"minChaos": number, "maxChaos": number, "confidence": "high|medium|low", "reasoning": "why"}},
  "craftAdvice": "crafting suggestion or null",
  "buyOrCraft": "buy|craft|either",
  "buyOrCraftReason": "explanation"
}}"#
    );
    let system = system_prompt(persona, &task);
    let user_msg = format!(
        "Analyze this Path of Exile item.\n\nItem:\n{}\n\nMarket Context:\n{}",
        item_json, market_context
    );
    let body = json!({
        "model": CLAUDE_MODEL_FAST,
        "max_tokens": 1024,
        "system": system,
        "messages": [{ "role": "user", "content": user_msg }]
    });
    let data = send_claude_raw(&api_key, &body).await?;
    extract_text(&data)
}

/// Analyze a character's build and gear (Characters page / Live Session).
#[tauri::command]
pub async fn analyze_build(
    api_key: String,
    character_json: String,
    items_json: String,
    persona: Option<bool>,
) -> Result<String, String> {
    let persona = persona.unwrap_or(false);
    let voice = if persona {
        "Judge it as only the Witch would: dark humor, real expertise, withering criticism for bad items. Write \"buildSummary\", \"strengths\", \"weaknesses\" and \"nextSteps\" in your Witch voice."
    } else {
        "Be direct and specific; plain language, no filler."
    };
    let task = format!(
        r#"Analyze this player's Path of Exile build and gear. {voice}
IMPORTANT: Respond with ONLY a valid JSON object. No markdown, no code fences, no extra text.
{{
  "buildSummary": "what build this is and how it's doing",
  "strengths": ["good things"],
  "weaknesses": ["problems"],
  "upgrades": [
    {{
      "slot": "equipment slot",
      "currentItem": "current item name",
      "suggestion": "what to look for",
      "priority": "high|medium|low",
      "estimatedCost": "rough cost range"
    }}
  ],
  "overallRating": "1-10 rating",
  "nextSteps": "what to focus on next"
}}"#
    );
    let system = system_prompt(persona, &task);
    let user_msg = format!(
        "Analyze this build.\n\nCharacter:\n{}\n\nEquipped Items:\n{}",
        character_json, items_json
    );
    let body = json!({
        "model": CLAUDE_MODEL_DEEP,
        "max_tokens": 8192,
        "system": system,
        "messages": [{ "role": "user", "content": user_msg }],
        // Opus-tier requests can hit a safety refusal; let the API re-run
        // them on a fallback model in-call.
        "fallbacks": "default",
    });
    let data = send_claude_raw(&api_key, &body).await?;
    extract_text(&data)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn persona_is_optional_and_comes_first() {
        let on = system_prompt(true, "Price this item.");
        assert!(on.starts_with(WITCH_PERSONA));
        assert!(on.ends_with("Price this item."));
        assert_eq!(system_prompt(false, "Price this item."), "Price this item.");
    }

    #[test]
    fn extract_text_skips_thinking_blocks() {
        let data = json!({
            "stop_reason": "end_turn",
            "content": [
                { "type": "thinking", "thinking": "" },
                { "type": "text", "text": "Vendor trash, exile." }
            ]
        });
        assert_eq!(extract_text(&data).unwrap(), "Vendor trash, exile.");
    }

    #[test]
    fn extract_text_reports_refusal_and_missing_text() {
        let refused = json!({
            "stop_reason": "refusal",
            "stop_details": { "type": "refusal", "explanation": "policy" },
            "content": []
        });
        assert!(extract_text(&refused).unwrap_err().contains("policy"));
        let empty = json!({ "stop_reason": "end_turn", "content": [{ "type": "thinking" }] });
        assert_eq!(
            extract_text(&empty).unwrap_err(),
            "No text content in response"
        );
    }

    #[test]
    fn search_answers_join_text_blocks_and_dedupe_sources() {
        let content = vec![
            json!({ "type": "server_tool_use", "id": "srvtoolu_1", "name": "web_search", "input": { "query": "3.30 notes" } }),
            json!({ "type": "web_search_tool_result", "tool_use_id": "srvtoolu_1", "content": [] }),
            json!({ "type": "text", "text": "Buy it from " }),
            json!({ "type": "text", "text": "Lilly Roth", "citations": [
                { "type": "web_search_result_location", "url": "https://poedb.tw/us/Lilly", "title": "Lilly - PoEDB", "cited_text": "x" },
                { "type": "web_search_result_location", "url": "https://poedb.tw/us/Lilly", "title": "Lilly - PoEDB", "cited_text": "y" }
            ]}),
            json!({ "type": "text", "text": " in Act 6." }),
        ];
        assert_eq!(collect_text(&content), "Buy it from Lilly Roth in Act 6.");
        assert_eq!(
            collect_sources(&content),
            vec![ChatSource {
                title: "Lilly - PoEDB".into(),
                url: "https://poedb.tw/us/Lilly".into()
            }]
        );
        assert_eq!(count_searches(&content), 1);
    }

    #[test]
    fn messages_keep_roles_and_attach_images_to_user_turns() {
        let turns = vec![
            ChatTurn {
                role: "user".into(),
                text: "what gem".into(),
                image: None,
            },
            ChatTurn {
                role: "assistant".into(),
                text: "Arc".into(),
                image: None,
            },
            ChatTurn {
                role: "user".into(),
                text: "".into(),
                image: Some(ChatImage {
                    media_type: "image/png".into(),
                    data: "AAAA".into(),
                }),
            },
            ChatTurn {
                role: "assistant".into(),
                text: "  ".into(),
                image: None,
            },
        ];
        let m = build_messages(&turns);
        assert_eq!(m.len(), 3);
        assert_eq!(m[1]["role"], "assistant");
        assert_eq!(m[2]["content"][0]["type"], "image");
        assert_eq!(m[2]["content"][1]["text"], "What do you see?");
    }
}
