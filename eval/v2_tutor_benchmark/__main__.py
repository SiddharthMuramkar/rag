"""Module execution entrypoint for `python -m eval.v2_tutor_benchmark`."""

from __future__ import annotations

import sys

from eval.v2_tutor_benchmark.cli import main

if __name__ == "__main__":
    sys.exit(main())
