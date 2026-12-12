"""Static iOS packaging, Privacy Manifest, XcodeGen, AASA, and offline curriculum parity guardrails.

Runs offline in Stage 1 (`python-quality` and `scripts/verify.sh`) without requiring Xcode.app.
"""

from __future__ import annotations

import json
import plistlib
from pathlib import Path
from typing import Any

import yaml

from ragbot.course import catalog

REPO_ROOT = Path(__file__).resolve().parent.parent
IOS_DIR = REPO_ROOT / "ios"
AASA_MAX_BYTES = 128 * 1024
APP_GROUP_ID = "group.com.diversified.app"


def _load_plist(path: Path) -> dict[str, Any]:
    assert path.is_file(), f"Missing plist file: {path}"
    data = plistlib.loads(path.read_bytes())
    assert isinstance(data, dict), f"Expected dict root in {path}"
    return data


def _user_defaults_reasons(manifest_path: Path) -> set[str]:
    manifest = _load_plist(manifest_path)
    assert manifest.get("NSPrivacyTracking") is False, f"{manifest_path} must declare NSPrivacyTracking = false"
    reasons: set[str] = set()
    for entry in manifest.get("NSPrivacyAccessedAPITypes", []):
        if entry.get("NSPrivacyAccessedAPIType") == "NSPrivacyAccessedAPICategoryUserDefaults":
            reasons.update(entry.get("NSPrivacyAccessedAPITypeReasons", []))
    return reasons


def test_xcodegen_project_spec_paths_and_swift6_settings() -> None:
    """Every config, package, source, plist, and entitlement referenced by ios/project.yml exists on disk."""
    project_yml = IOS_DIR / "project.yml"
    assert project_yml.is_file(), "Missing ios/project.yml"
    spec = yaml.safe_load(project_yml.read_text(encoding="utf-8"))
    assert isinstance(spec, dict)

    assert spec.get("name") == "Diversified"
    options = spec.get("options", {})
    assert str(options.get("deploymentTarget", {}).get("iOS")) == "17.0"

    base_settings = spec.get("settings", {}).get("base", {})
    assert str(base_settings.get("SWIFT_VERSION")) == "6.0"
    assert base_settings.get("SWIFT_STRICT_CONCURRENCY") == "complete"

    for config_name, rel_path in spec.get("configFiles", {}).items():
        cfg_path = IOS_DIR / rel_path
        assert cfg_path.is_file(), f"Missing xcconfig for {config_name}: {cfg_path}"

    packages = spec.get("packages", {})
    assert "DiversifiedShared" in packages, "ios/project.yml must reference local package DiversifiedShared"
    for pkg_name, pkg_cfg in packages.items():
        pkg_dir = IOS_DIR / pkg_cfg["path"]
        assert (pkg_dir / "Package.swift").is_file(), f"Missing Package.swift for {pkg_name}: {pkg_dir}"

    targets = spec.get("targets", {})
    assert {"DiversifiedApp", "DiversifiedWidgetsExtension", "DiversifiedTests", "DiversifiedUITests"} <= set(targets)

    app_settings = targets["DiversifiedApp"]["settings"]["base"]
    widgets_settings = targets["DiversifiedWidgetsExtension"]["settings"]["base"]
    assert app_settings["PRODUCT_BUNDLE_IDENTIFIER"] == "com.diversified.app"
    assert widgets_settings["PRODUCT_BUNDLE_IDENTIFIER"] == "com.diversified.app.widgets"

    for target_name, target_cfg in targets.items():
        for src in target_cfg.get("sources", []):
            src_rel = src["path"] if isinstance(src, dict) else str(src)
            src_path = IOS_DIR / src_rel
            assert src_path.exists(), f"Target {target_name} references missing source path: {src_path}"

        t_settings = target_cfg.get("settings", {}).get("base", {})
        info_plist_rel = t_settings.get("INFOPLIST_FILE")
        if info_plist_rel:
            info_plist = _load_plist(IOS_DIR / info_plist_rel)
            if target_name == "DiversifiedWidgetsExtension":
                ext = info_plist.get("NSExtension", {})
                assert ext.get("NSExtensionPointIdentifier") == "com.apple.widgetkit-extension"
            elif target_name == "DiversifiedApp":
                assert info_plist.get("NSSupportsLiveActivities") is True

        entitlements_rel = t_settings.get("CODE_SIGN_ENTITLEMENTS")
        if entitlements_rel:
            entitlements = _load_plist(IOS_DIR / entitlements_rel)
            groups = entitlements.get("com.apple.security.application-groups", [])
            assert APP_GROUP_ID in groups, f"{target_name} entitlements missing App Group {APP_GROUP_ID}"


def test_privacy_manifests_declare_required_user_defaults_reasons() -> None:
    """Both App and WidgetsExtension PrivacyInfo.xcprivacy declare 1C8F.1 (and CA92.1 in App)."""
    app_manifest = IOS_DIR / "App" / "Resources" / "PrivacyInfo.xcprivacy"
    widgets_manifest = IOS_DIR / "WidgetsExtension" / "Resources" / "PrivacyInfo.xcprivacy"

    app_reasons = _user_defaults_reasons(app_manifest)
    widgets_reasons = _user_defaults_reasons(widgets_manifest)

    assert "1C8F.1" in app_reasons, f"App PrivacyInfo.xcprivacy missing 1C8F.1: {sorted(app_reasons)}"
    assert "CA92.1" in app_reasons, f"App PrivacyInfo.xcprivacy missing CA92.1: {sorted(app_reasons)}"
    assert "1C8F.1" in widgets_reasons, (
        f"WidgetsExtension PrivacyInfo.xcprivacy missing 1C8F.1: {sorted(widgets_reasons)}"
    )


def test_offline_curriculum_matches_canonical_catalog_1_to_1() -> None:
    """Bundled ios/App/Resources/OfflineCurriculum.json matches ragbot/course/catalog.py (7 courses, 45 lessons)."""
    offline_path = IOS_DIR / "App" / "Resources" / "OfflineCurriculum.json"
    assert offline_path.is_file(), f"Missing bundled offline curriculum: {offline_path}"

    data = json.loads(offline_path.read_text(encoding="utf-8"))
    tracks = data.get("tracks", [])
    courses = data.get("courses", [])

    assert [t["id"] for t in tracks] == [t.id for t in catalog.TRACKS]
    assert len(courses) == 7 == len(catalog.COURSES)

    actual_lessons: list[tuple[str, str]] = []
    expected_lessons: list[tuple[str, str]] = []

    for offline_course, canonical_course in zip(courses, catalog.COURSES, strict=True):
        assert offline_course["slug"] == canonical_course.slug
        assert offline_course["code"] == canonical_course.code
        assert offline_course["title"] == canonical_course.title
        assert offline_course["track_id"] == canonical_course.track_id

        offline_course_lessons = offline_course.get("lessons", [])
        assert len(offline_course_lessons) == len(canonical_course.lessons), (
            f"Lesson count mismatch for course {canonical_course.slug}"
        )
        for off_lesson, can_lesson in zip(offline_course_lessons, canonical_course.lessons, strict=True):
            actual_lessons.append((off_lesson["id"], off_lesson["title"]))
            expected_lessons.append((can_lesson.id, can_lesson.title))
            assert off_lesson["order"] == can_lesson.order
            assert [s["id"] for s in off_lesson.get("steps", [])] == [s.id for s in can_lesson.steps]
            assert [s["title"] for s in off_lesson.get("steps", [])] == [s.title for s in can_lesson.steps]

    assert len(actual_lessons) == 45
    assert actual_lessons == expected_lessons


def test_aasa_manifest_valid_json_under_128kb_and_proxy_excluded() -> None:
    """Universal Links AASA JSON stays <= 128 KB, covers app routes, and is excluded from WorkOS proxy."""
    aasa_path = REPO_ROOT / "web" / "public" / ".well-known" / "apple-app-site-association"
    assert aasa_path.is_file(), f"Missing AASA file: {aasa_path}"

    raw = aasa_path.read_bytes()
    assert 0 < len(raw) <= AASA_MAX_BYTES, f"AASA size {len(raw)} bytes exceeds 128 KB limit"

    aasa = json.loads(raw.decode("utf-8"))
    details = aasa.get("applinks", {}).get("details", [])
    assert details, "AASA applinks.details must be non-empty"

    app_ids = details[0].get("appIDs", [])
    assert any(str(app_id).endswith(".com.diversified.app") for app_id in app_ids), app_ids

    components = details[0].get("components", [])
    excluded_paths = {c.get("/") for c in components if c.get("exclude") is True and "/" in c}
    included_paths = {c.get("/") for c in components if not c.get("exclude") and "/" in c}
    assert {"/api/*", "/auth/callback", "/sign-in", "/sign-up", "/privacy", "/terms"} <= excluded_paths
    assert {"/auth/ios-callback", "/learn", "/learn/*", "/curriculum", "/history", "/login"} <= included_paths
    assert any(c.get("#") == "no_universal_links" and c.get("exclude") is True for c in components)

    webcreds = aasa.get("webcredentials", {}).get("apps", [])
    assert any(str(app_id).endswith(".com.diversified.app") for app_id in webcreds), webcreds

    proxy_text = (REPO_ROOT / "web" / "src" / "proxy.ts").read_text(encoding="utf-8")
    assert "apple-app-site-association" in proxy_text
    assert r"manifest\\.webmanifest" in proxy_text


def test_vercel_packaging_excludes_ios_sources() -> None:
    """Both .vercelignore and vercel.json exclude ios/ so Swift & Xcode files never bloat Vercel deploys."""
    vercelignore = {line.strip() for line in (REPO_ROOT / ".vercelignore").read_text(encoding="utf-8").splitlines()}
    assert "/ios/" in vercelignore, ".vercelignore must list /ios/"

    vercel_cfg = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    services = vercel_cfg.get("services", {})
    assert "web" in services and "backend" in services
    exclude_files = str(services["backend"]["functions"]["app.py"]["excludeFiles"])
    assert "ios/**" in exclude_files, f"vercel.json backend excludeFiles must include ios/**: {exclude_files}"
