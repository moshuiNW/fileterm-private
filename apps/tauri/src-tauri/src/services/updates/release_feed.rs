//! FileTerm fork release discovery. Tags name the GitHub release, whereas
//! comparisons and the visible version always use the embedded SemVer.
use semver::Version;
use serde::Deserialize;

pub(crate) const REPOSITORY: &str = "moshuiNW/fileterm-private";

pub(super) fn releases_page() -> String {
    format!("https://github.com/{REPOSITORY}/releases")
}

fn releases_api() -> String {
    format!("https://api.github.com/repos/{REPOSITORY}/releases?per_page=100")
}

#[derive(Debug, Deserialize)]
pub(super) struct GithubRelease {
    pub tag_name: String,
    #[serde(default)]
    pub prerelease: bool,
    #[serde(default)]
    pub draft: bool,
    #[serde(default)]
    pub assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
pub(super) struct GithubAsset {
    name: String,
}

#[derive(Debug)]
pub(super) struct SelectedRelease {
    pub tag_name: String,
    pub version: Version,
    pub has_manifest: bool,
}

fn parse_version(tag: &str) -> Option<Version> {
    let tag = tag.trim();
    Version::parse(tag.strip_prefix(['v', 'V']).unwrap_or(tag)).ok()
}

fn tag_version(tag: &str) -> Option<Version> {
    // e.g. private-2.3.4-2026-12-17-mcp-system-tools. A description is
    // neither a prerelease identifier nor a reason to update the same version.
    let Some(private) = tag.strip_prefix("private-") else {
        return parse_version(tag);
    };
    let Some((base, rest)) = private.split_once('-') else {
        return parse_version(private);
    };
    let date = rest.get(..10)?;
    if rest.len() > 10 && !rest[10..].starts_with('-') {
        return None;
    }
    chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").ok()?;
    parse_version(base)
}

pub(super) fn is_newer(candidate: &str, current: &str) -> bool {
    match (parse_version(candidate), parse_version(current)) {
        (Some(candidate), Some(current)) => candidate.cmp_precedence(&current).is_gt(),
        _ => false,
    }
}

pub(super) fn release_url(tag: &str) -> String {
    let mut url = url::Url::parse(&releases_page()).expect("fixed GitHub release URL");
    url.path_segments_mut()
        .expect("GitHub path")
        .push("tag")
        .push(tag);
    url.into()
}

pub(super) fn select_release(
    releases: Vec<GithubRelease>,
    channel: &str,
) -> Option<SelectedRelease> {
    releases
        .into_iter()
        .filter_map(|release| {
            if release.draft || release.tag_name.trim() != release.tag_name {
                return None;
            }
            let version = tag_version(&release.tag_name)?;
            if channel != "beta" && (release.prerelease || !version.pre.is_empty()) {
                return None;
            }
            Some(SelectedRelease {
                tag_name: release.tag_name,
                version,
                has_manifest: release
                    .assets
                    .iter()
                    .any(|asset| asset.name == "latest.json"),
            })
        })
        .max_by(|left, right| {
            left.version
                .cmp_precedence(&right.version)
                .then_with(|| left.tag_name.cmp(&right.tag_name))
        })
}

pub(super) async fn fetch(channel: &str) -> Result<Option<SelectedRelease>, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("FileTerm-Tauri")
        .build()
        .map_err(|error| format!("更新检查初始化失败: {error}"))?;
    let response = client
        .get(releases_api())
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .map_err(|error| format!("更新检查失败: {error}"))?;
    if !response.status().is_success() {
        return Err(format!("更新检查失败 ({})", response.status()));
    }
    let releases = response
        .json()
        .await
        .map_err(|error| format!("更新元数据无效: {error}"))?;
    Ok(select_release(releases, channel))
}

#[cfg(any(feature = "desktop", test))]
pub(super) fn asset_url(tag: &str, file: &str) -> url::Url {
    let mut url = url::Url::parse(&releases_page()).expect("fixed GitHub release URL");
    url.path_segments_mut()
        .expect("GitHub path")
        .push("download")
        .push(tag)
        .push(file);
    url
}

// The updater verifies the downloaded bytes. Also bind the proposed URL and
// version to the selected release before accepting or downloading any payload.
#[cfg(any(feature = "desktop", test))]
pub(super) fn matches_release(tag: &str, version: &str, download: &url::Url) -> bool {
    let Some(expected) = tag_version(tag) else {
        return false;
    };
    let base = asset_url(tag, "");
    let Some(file) = download.as_str().strip_prefix(base.as_str()) else {
        return false;
    };
    parse_version(version).as_ref() == Some(&expected)
        && !file.is_empty()
        && !file.contains(['/', '?', '#'])
        && !file.to_lowercase().contains("%2f")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fork_release_metadata_is_used_without_trusting_external_page_urls() {
        assert_eq!(
            releases_api(),
            "https://api.github.com/repos/moshuiNW/fileterm-private/releases?per_page=100"
        );
        let list = serde_json::from_str(r#"[
          {"tag_name":"private-2.3.4-2026-12-15-adb","prerelease":false},
          {"tag_name":"private-2.3.4-2026-12-17-mcp-system-tools","html_url":"https://example.org/other","assets":[{"name":"portable.exe"}]},
          {"tag_name":"private-2.3.5-2026-11-15-preview","prerelease":true},
          {"tag_name":"private-8.0.0-2026-13-45-invalid"},
          {"tag_name":"private-9.0.0-2026-12-17-test","draft":true}
        ]"#).unwrap();
        let selected = select_release(list, "stable").unwrap();
        assert_eq!(selected.version.to_string(), "2.3.4");
        assert!(!selected.has_manifest);
        assert!(!is_newer(&selected.version.to_string(), "2.3.4"));
        assert!(!is_newer("2.3.4+build.9", "2.3.4"));
        assert_eq!(release_url(&selected.tag_name), "https://github.com/moshuiNW/fileterm-private/releases/tag/private-2.3.4-2026-12-17-mcp-system-tools");
    }

    #[test]
    fn manifest_and_payload_must_match_the_fork_tag_and_version() {
        let list =
            serde_json::from_str(r#"[{"tag_name":"v2.4.0","assets":[{"name":"latest.json"}]}]"#)
                .unwrap();
        let selected = select_release(list, "stable").unwrap();
        assert!(selected.has_manifest);
        let tag = &selected.tag_name;
        assert_eq!(
            asset_url(tag, "latest.json").as_str(),
            "https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/latest.json"
        );
        let url = asset_url(tag, "FileTerm-2.4.0-portable.exe");
        assert!(matches_release(tag, "2.4.0", &url));
        assert!(!matches_release(tag, "9.0.0", &url));
        assert!(!matches_release(
            tag,
            "2.4.0",
            &asset_url("v2.4.1", "installer.exe")
        ));
        assert!(!matches_release(
            tag,
            "2.4.0",
            &url::Url::parse("https://github.com/other/project/releases/download/v2.4.0/file.exe")
                .unwrap()
        ));
        assert!(!matches_release(tag, "2.4.0", &asset_url(tag, "")));
    }
}
