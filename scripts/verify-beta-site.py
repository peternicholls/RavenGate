#!/usr/bin/env python3
"""Offline verification of navigation, static assets and inline startup scripts in a beta archive."""

import argparse
import base64
import hashlib
from html.parser import HTMLParser
from pathlib import Path
import re
import tempfile
from urllib.parse import unquote, urljoin, urlsplit

from beta_package import extract_archive

ORIGIN = "https://archive.invalid/"


class Page(HTMLParser):
    def __init__(self, source: str):
        super().__init__(convert_charrefs=True)
        self.refs: list[tuple[str, str]] = []
        self.ids: set[str] = set()
        self.policy = ""
        self.inline: list[str] = []
        self.script = False
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if anchor := attributes.get("id"):
            self.ids.add(anchor)
        if tag in ("a", "link", "img", "script", "source", "form"):
            target = attributes.get("href") or attributes.get("src") or attributes.get("action")
            if target:
                self.refs.append((tag, target))
        if tag == "meta" and attributes.get("http-equiv", "").lower() == "content-security-policy":
            self.policy = attributes.get("content", "")
        if tag == "script" and not attributes.get("src") and attributes.get("type") not in (
            "application/json", "application/ld+json"
        ):
            self.inline.append("")
            self.script = True

    def handle_data(self, data):
        if self.script:
            self.inline[-1] += data

    def handle_endtag(self, tag):
        if tag == "script":
            self.script = False


def check_site(site: Path) -> None:
    files = {p.relative_to(site).as_posix(): p for p in site.rglob("*") if p.is_file()}
    pages = {name: Page(p.read_text(encoding="utf-8")) for name, p in files.items() if name.endswith(".html")}
    local = external = scripts = styles = 0

    def check_reference(owner: str, kind: str, url: str) -> None:
        nonlocal local, external
        href = urlsplit(urljoin(ORIGIN + owner, url))
        if href.scheme != "https" or href.netloc != urlsplit(ORIGIN).netloc:
            if kind == "a" and href.scheme == "https" and href.netloc:
                external += 1
                return
            raise ValueError(f"Unexpected external resource or protocol in {owner}")
        target = unquote(href.path).lstrip("/") or "index.html"
        if target not in files:
            target += ".html"
        if target not in files:
            raise ValueError(f"Missing asset or page from {owner}: {target}")
        if href.fragment and (target not in pages or unquote(href.fragment) not in pages[target].ids):
            raise ValueError(f"Missing destination anchor from {owner} in {target}")
        local += 1

    for name, page in pages.items():
        if "default-src 'self'" not in page.policy:
            raise ValueError(f"Missing restrictive CSP in {name}")
        for script in page.inline:
            if script.strip():
                encoded = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
                if f"'sha256-{encoded}'" not in page.policy:
                    raise ValueError(f"Unlisted inline script in {name}")
                scripts += 1
        for tag, url in page.refs:
            check_reference(name, tag, url)
    for name, path in files.items():
        if name.endswith(".css"):
            css = path.read_text(encoding="utf-8")
            for target in re.findall(r"url\(\s*['\"]?([^)'\"]+)['\"]?\s*\)", css):
                check_reference(name, "css", target.strip())
                styles += 1
    if not pages or not scripts:
        raise ValueError("Missing static pages or startup scripts.")
    print(f"PASS: {len(pages)} HTML files, {local} local references including {styles} CSS assets, "
          f"{external} external text links, {scripts} verified inline scripts.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    try:
        with tempfile.TemporaryDirectory(prefix="ravengate-site-") as temp:
            root = Path(temp) / "dist"
            extract_archive(parser.parse_args().archive.absolute(), root)
            check_site(root / "frontend/build")
    except (ValueError, OSError) as exc:
        raise SystemExit(str(exc))
