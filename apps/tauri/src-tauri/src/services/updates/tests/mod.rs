use super::release_feed::{select_release, GithubRelease};
use super::{is_newer, normalize_update_channel, windows_update_target_for_portable};

#[test]
fn portable_updates_cannot_select_the_installer_payload() {
    assert_eq!(
        windows_update_target_for_portable(true, "x86_64"),
        Some("windows-x86_64-portable")
    );
    assert_eq!(
        windows_update_target_for_portable(true, "aarch64"),
        Some("windows-aarch64-portable")
    );
    assert_eq!(windows_update_target_for_portable(false, "x86_64"), None);
}

#[test]
fn compares_release_tags_numerically() {
    assert!(is_newer("v1.10.0", "1.9.9"));
    assert!(!is_newer("v1.1.1", "1.1.1"));
    assert!(is_newer("v2.2.0-beta.3", "2.2.0-beta.2"));
    assert!(is_newer("v2.2.0", "2.2.0-beta.2"));
    assert!(!is_newer("v2.2.0-beta.2", "2.2.0"));
}

fn release(tag_name: &str, prerelease: bool) -> GithubRelease {
    GithubRelease {
        tag_name: tag_name.to_string(),
        assets: Vec::new(),
        prerelease,
        draft: false,
    }
}

#[test]
fn stable_channel_ignores_prereleases() {
    assert_eq!(normalize_update_channel("stable"), "stable");
    assert_eq!(normalize_update_channel("beta"), "beta");
    let selected = select_release(
        vec![
            release("v2.2.0-beta.3", true),
            release("v2.2.0-beta.2", false),
            release("v2.1.8", false),
        ],
        "stable",
    )
    .expect("stable release should be selected");

    assert_eq!(selected.tag_name, "v2.1.8");
}

#[test]
fn beta_channel_includes_stable_releases() {
    let selected = select_release(
        vec![release("v2.2.0-beta.3", true), release("v2.2.0", false)],
        "beta",
    )
    .expect("beta release should be selected");

    assert_eq!(selected.tag_name, "v2.2.0");
}

#[test]
fn draft_and_invalid_tags_are_ignored() {
    let mut draft = release("v9.0.0", false);
    draft.draft = true;
    let selected = select_release(
        vec![
            draft,
            release("not-a-version", true),
            release("v2.2.0-beta.2", true),
        ],
        "beta",
    )
    .expect("valid prerelease should be selected");

    assert_eq!(selected.tag_name, "v2.2.0-beta.2");
}

#[tokio::test]
async fn changing_channel_clears_a_stale_offer_without_a_check() {
    use crate::runtime::{AppHandle, WebRuntime};

    let dir = std::env::temp_dir().join(format!("fileterm-channel-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let app = AppHandle::from_web(WebRuntime::new(dir.clone(), dir.clone(), dir.clone()));
    let channel = super::update_channel(&app);
    let stale = if channel == "stable" {
        "beta"
    } else {
        "stable"
    };
    let offer = serde_json::json!({
        "state": "available", "availableVersion": "9.0.0", "updateChannel": stale,
    });
    super::set_status(&app, offer).await;
    super::reset_changed_channel(&app).await;
    let idle = super::get_status(&app).await;
    assert_eq!(idle["state"], "idle");
    assert_eq!(idle["updateChannel"], channel);
    assert!(idle.get("availableVersion").is_none());

    let current = serde_json::json!({"state": "not-available", "updateChannel": channel});
    super::set_status(&app, current.clone()).await;
    super::reset_changed_channel(&app).await;
    assert_eq!(super::get_status(&app).await, current);
    drop(app);
    std::fs::remove_dir_all(dir).unwrap();
}
