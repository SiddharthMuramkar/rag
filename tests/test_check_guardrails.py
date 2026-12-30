"""Guardrails 8, 9, and 10 in scripts/check_guardrails.py: no /dev links, no "Studio" copy, no YouTube/clips."""

from pathlib import Path

import pytest

import scripts.check_guardrails as guardrails


def _write(root: Path, rel: str, text: str) -> None:
    path = root / "web" / "src" / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


# --- Guardrail 8: /dev links -------------------------------------------------------------------


def test_dev_links_pass_inside_dev_surfaces_and_allowlist(tmp_path: Path) -> None:
    _write(tmp_path, "app/dev/widgets/page.tsx", 'export default () => <a href="/dev/retrieval">Retrieval</a>;\n')
    _write(tmp_path, "components/dev/Gallery.tsx", 'export const G = () => <a href="/dev/traces">Traces</a>;\n')
    _write(tmp_path, "proxy.ts", 'const isDev = pathname === "/dev" || pathname.startsWith("/dev/");\n')
    _write(tmp_path, "app/page.tsx", 'export default () => <a href="/devices">Devices</a>;\n')
    _write(tmp_path, "app/proxy.test.ts", 'proxy(new Request("https://x.app/dev/traces"));\n')

    assert guardrails.check_no_learner_dev_links(tmp_path) == 2


@pytest.mark.parametrize(
    "source",
    [
        'export default () => <a href="/dev/widgets">Widgets</a>;\n',
        "export default () => <Link href='/dev'>Tools</Link>;\n",
        "export default () => <Link href={`/dev/traces`}>Traces</Link>;\n",
        'export function go(router) { router.push("/dev/retrieval"); }\n',
    ],
)
def test_dev_links_fail_outside_dev_surfaces(tmp_path: Path, source: str) -> None:
    _write(tmp_path, "components/chrome/AppHeader.tsx", "// header\n" + source)

    with pytest.raises(AssertionError, match=r"web/src/components/chrome/AppHeader\.tsx:2"):
        guardrails.check_no_learner_dev_links(tmp_path)


def test_dev_link_allowlist_entries_carry_reasons() -> None:
    assert guardrails.DEV_PATH_ALLOWLIST, "allowlist should name the routing gate"
    for rel, reason in guardrails.DEV_PATH_ALLOWLIST.items():
        assert len(reason.split()) >= 5, f"allowlisted {rel} needs a real reason"


# --- Guardrail 9: "Studio" copy ----------------------------------------------------------------

CLEAN_TSX = """import { StudioDeviceIcon } from "@/components/studio/StudioDeviceIcon";
import Legacy from "./Studio";
import "./Studio.css";

// Studio was the old product name; keep comments free to say so.
/* Studio */
type Props = { mode: "studio" | "lesson" };

export function Header({ n }: { n: number }) {
  const [a] = useState<Props>({ mode: "lesson" });
  const big = n >= 2 ? a : null;
  return (
    <div className="studio-shell" data-kind="studio">
      <StudioDeviceIcon /> Lessons {n} <Legacy />
      <a href="https://example.com/StudioGuide">Guide</a>
    </div>
  );
}
"""


def test_studio_scan_ignores_identifiers_comments_and_module_paths(tmp_path: Path) -> None:
    _write(tmp_path, "components/chrome/Header.tsx", CLEAN_TSX)
    _write(tmp_path, "copy/strings.ts", 'export const TITLE = "Lessons";\nexport const studioMode = "studio";\n')

    assert guardrails.check_no_studio_copy(tmp_path) == 2


def test_studio_scan_skips_tests_generated_and_dev(tmp_path: Path) -> None:
    _write(tmp_path, "components/chrome/Header.test.tsx", "render(<h2>Studio</h2>);\n")
    _write(tmp_path, "copy/jargon.spec.ts", 'expect("Valuation Studio").toBeTruthy();\n')
    _write(tmp_path, "test/assertNoJargon.ts", 'const sample = "Studio";\n')
    _write(tmp_path, "generated/api.ts", 'export const NAME = "Studio";\n')
    _write(tmp_path, "app/dev/widgets/page.tsx", "export default () => <h1>Widget Studio</h1>;\n")
    _write(tmp_path, "components/dev/Gallery.tsx", 'export const T = "Studio";\n')

    assert guardrails.check_no_studio_copy(tmp_path) == 0


@pytest.mark.parametrize(
    ("rel", "source", "line"),
    [
        ("components/landing/Hero.tsx", "export const H = () => (\n  <h1>\n    Open the Studio\n  </h1>\n);\n", 3),
        ("components/landing/Hero.tsx", "export const H = ({ n }) => <p>{n} Studio lessons</p>;\n", 1),
        ("components/landing/Hero.tsx", 'export const H = () => <a aria-label="Studio home">Go</a>;\n', 1),
        ("copy/landing.ts", "export const HERO = {\n  title: 'Valuation Studio',\n};\n", 2),
        ("copy/landing.ts", "const who = 'you';\nexport const T = `Welcome to the Studio, ${who}`;\n", 2),
    ],
)
def test_studio_scan_fails_on_learner_copy(tmp_path: Path, rel: str, source: str, line: int) -> None:
    _write(tmp_path, rel, source)

    with pytest.raises(AssertionError, match=rf"web/src/{rel}:{line}:"):
        guardrails.check_no_studio_copy(tmp_path)


def test_studio_scan_is_case_sensitive_whole_word() -> None:
    assert guardrails.find_studio_copy('const a = "studio"; const b = "Studios";', jsx=False) == []
    assert guardrails.find_studio_copy('const a = "StudioDevice";', jsx=False) == []
    assert guardrails.find_studio_copy('const a = "the Studio.";', jsx=False) == [1]


# --- Guardrail 10: Zero YouTube embeds or legacy clip symbols ----------------------------------


def test_youtube_guardrail_skips_tests_generated_and_dev(tmp_path: Path) -> None:
    _write(tmp_path, "components/player/Lesson.test.tsx", 'const url = "https://youtu.be/abc12345678";\n')
    _write(tmp_path, "generated/classroom.ts", "export type Old = StepClip;\n")
    _write(tmp_path, "app/dev/widgets/page.tsx", 'const u = "https://youtube.com/watch?v=abc";\n')
    _write(tmp_path, "components/landing/ProductManifesto.tsx", 'const x = "YouTube + Notes";\n')

    assert guardrails.check_no_youtube_in_web(tmp_path) == 1


@pytest.mark.parametrize(
    "source",
    [
        'const src = "https://www.youtube-nocookie.com/embed/Q8wKr1QDSwg";\n',
        'const href = "https://youtu.be/Q8wKr1QDSwg?t=10";\n',
        'const watch = "https://www.youtube.com/watch?v=Q8wKr1QDSwg";\n',
        "export const x = (c: StepClip) => c;\n",
        "export const C = () => <ClipFrame />;\n",
        "export const B = () => <ClipButton />;\n",
        "export const A = () => <AlsoInThisLecture />;\n",
        "export const s = (step: { clip?: unknown }) => step.clip;\n",
        "export const t = (turn: { clip?: unknown }) => turn.clip;\n",
    ],
)
def test_youtube_guardrail_fails_on_embeds_and_clip_symbols(tmp_path: Path, source: str) -> None:
    _write(tmp_path, "components/player/Room.tsx", "// room\n" + source)

    with pytest.raises(AssertionError, match=r"web/src/components/player/Room\.tsx:2"):
        guardrails.check_no_youtube_in_web(tmp_path)


@pytest.mark.parametrize("rel", guardrails.REMOVED_CLIP_FILES)
def test_youtube_guardrail_fails_if_removed_files_reappear(tmp_path: Path, rel: str) -> None:
    path = tmp_path / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("// restored\n", encoding="utf-8")

    with pytest.raises(AssertionError, match="Removed YouTube/clip files must stay deleted"):
        guardrails.check_no_youtube_in_web(tmp_path)


# --- Wiring and the real repo ------------------------------------------------------------------


def test_main_runs_new_guardrails(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    for name in (
        "check_vercel_services",
        "check_no_tracked_env_files",
        "check_nextjs_cache_components",
        "check_css_accessibility",
        "check_generated_ts_types",
    ):
        monkeypatch.setattr(guardrails, name, lambda root: None)
    monkeypatch.setattr(guardrails, "check_python_dependencies", lambda root: 0)
    monkeypatch.setattr(guardrails, "check_web_dependencies", lambda root: "^3.0.0")
    monkeypatch.setattr(guardrails, "REPO_ROOT", tmp_path)

    _write(tmp_path, "app/page.tsx", "export default () => <main>Lessons</main>;\n")
    assert guardrails.main() == 0

    _write(tmp_path, "app/page.tsx", "export default () => <main>Studio</main>;\n")
    with pytest.raises(AssertionError, match="Studio"):
        guardrails.main()

    _write(tmp_path, "app/page.tsx", 'export default () => <a href="/dev/widgets">Lessons</a>;\n')
    with pytest.raises(AssertionError, match="/dev"):
        guardrails.main()

    _write(
        tmp_path, "app/page.tsx", 'export default () => <iframe src="https://www.youtube-nocookie.com/embed/x" />;\n'
    )
    with pytest.raises(AssertionError, match="youtube-nocookie"):
        guardrails.main()


def test_repository_web_src_passes_new_guardrails() -> None:
    assert guardrails.check_no_learner_dev_links(guardrails.REPO_ROOT) > 0
    assert guardrails.check_no_studio_copy(guardrails.REPO_ROOT) > 0
    assert guardrails.check_no_youtube_in_web(guardrails.REPO_ROOT) > 0
