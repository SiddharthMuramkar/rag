"""Slide image discovery: which PNGs are in scope, their IDs, pages, and content hashes.

Scope is the manifest: only PNGs in a manifest row's image_dir are slide images.
"""

import hashlib

from ragbot.images import discover_slide_images
from tests.conftest import add_slide_images

DIR = "assets/01-Accounting-101/postclass/session2Atest_assets"


def test_manifest_image_becomes_one_slide_image_with_served_path_and_hash(tmp_path):
    data = b"\x89PNG fake slide one"
    add_slide_images(
        tmp_path,
        doc_id="01-Accounting-101/postclass/session2Atest.md",
        module="01-Accounting-101",
        doc_type="test",
        image_dir=DIR,
        pngs={"session2Atest.pdf-0003-01.png": data},
    )

    (image,) = discover_slide_images(tmp_path)

    assert image.served_path == f"{DIR}/session2Atest.pdf-0003-01.png"
    assert image.doc_id == "01-Accounting-101/postclass/session2Atest.md"
    assert image.module == "01-Accounting-101"
    assert image.doc_type == "test"
    assert image.page == 3
    assert image.sha256 == hashlib.sha256(data).hexdigest()
