use std::sync::LazyLock;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

/// Hosts the proxy may talk to — the frontend builds the URL, so restrict it
/// server-side rather than trusting the caller. Both games live under
/// poe.ninja (the poe2.ninja domain is NOT theirs — unrelated site).
const ALLOWED_HOSTS: [&str; 1] = ["poe.ninja"];

/// Minimum spacing between upstream requests. poe.ninja has no documented
/// rate-limit protocol; the frontend already caches responses for 5 minutes
/// (ninja-cache.ts), this is belt-and-braces for cache-miss bursts.
const MIN_INTERVAL: Duration = Duration::from_millis(300);

static LAST_REQUEST: LazyLock<Mutex<Option<Instant>>> = LazyLock::new(|| Mutex::new(None));

/// Wait until at least MIN_INTERVAL has passed since the previous request,
/// reserving the next slot while the lock is held (never sleeps under it).
async fn space_requests() {
    let wait = {
        let mut last = LAST_REQUEST.lock().await;
        let now = Instant::now();
        let wait = match *last {
            Some(prev) => (prev + MIN_INTERVAL).saturating_duration_since(now),
            None => Duration::ZERO,
        };
        *last = Some(now + wait);
        wait
    };
    if !wait.is_zero() {
        tokio::time::sleep(wait).await;
    }
}

/// Proxy fetch for the poe.ninja API. Lives on the Rust side purely to avoid
/// CORS — the frontend builds the URL and parses the JSON.
#[tauri::command]
pub async fn fetch_ninja(url: String) -> Result<String, String> {
    let parsed = reqwest::Url::parse(&url).map_err(|e| format!("Invalid URL: {}", e))?;
    let host = parsed.host_str().unwrap_or_default();
    if parsed.scheme() != "https" || !ALLOWED_HOSTS.contains(&host) {
        return Err(format!("Refusing to proxy non-poe.ninja URL: {}", url));
    }

    space_requests().await;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {}", e))?;
    let res = client
        .get(parsed)
        .header(
            "User-Agent",
            concat!("exiled-orb/", env!("CARGO_PKG_VERSION")),
        )
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !res.status().is_success() {
        return Err(format!("API error: {}", res.status()));
    }

    res.text().await.map_err(|e| format!("Read error: {}", e))
}

/// A pobb.in paste id: letters, digits, '-' and '_' only.
fn valid_pobbin_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Fetch the raw Path of Building export code behind a pobb.in paste. Takes
/// only the id (the URL is built here) so it can't be used as a generic proxy.
#[tauri::command]
pub async fn fetch_pobbin(id: String) -> Result<String, String> {
    if !valid_pobbin_id(&id) {
        return Err(format!("Not a pobb.in id: {id}"));
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| format!("Failed to create HTTP client: {}", e))?;
    let res = client
        .get(format!("https://pobb.in/{id}/raw"))
        .header(
            "User-Agent",
            concat!("exiled-orb/", env!("CARGO_PKG_VERSION")),
        )
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;
    if !res.status().is_success() {
        return Err(format!("pobb.in error: {}", res.status()));
    }
    res.text().await.map_err(|e| format!("Read error: {}", e))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn refuses_plain_http() {
        let err = fetch_ninja("http://poe.ninja/poe1/api/economy".into())
            .await
            .unwrap_err();
        assert!(err.contains("Refusing to proxy"), "{err}");
    }

    #[tokio::test]
    async fn refuses_other_hosts_including_lookalikes() {
        for url in [
            "https://poe2.ninja/x",
            "https://example.com/poe.ninja",
            "https://poe.ninja.evil.com/x",
            "https://api.poe.ninja/x",
        ] {
            let err = fetch_ninja(url.into()).await.unwrap_err();
            assert!(err.contains("Refusing to proxy"), "{url}: {err}");
        }
    }

    #[tokio::test]
    async fn refuses_unparseable_urls() {
        let err = fetch_ninja("not a url".into()).await.unwrap_err();
        assert!(err.starts_with("Invalid URL"), "{err}");
    }

    #[tokio::test]
    async fn spacing_never_lets_two_requests_share_a_slot() {
        let start = Instant::now();
        space_requests().await;
        space_requests().await;
        // The second call must have waited for the previous slot to expire.
        assert!(start.elapsed() >= MIN_INTERVAL);
    }

    #[test]
    fn pobbin_ids_are_validated() {
        assert!(valid_pobbin_id("AbC_12-x"));
        for bad in ["", "a/b", "x?y=1", "../raw", "a b"] {
            assert!(!valid_pobbin_id(bad), "{bad}");
        }
    }
}
