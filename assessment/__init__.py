"""The short test at the end of every lesson: start one, save answers, hand it in, read the result."""

from core.lazy_exports import lazy_exports

__getattr__, __all__ = lazy_exports(
    __name__,
    globals(),
    {
        "assessment.ports": (
            "AssessmentLockedError AssessmentNotFoundError AttemptImmutableError NoShortTestError TestReplacedError"
        ),
        "assessment.runtime": "AssessmentRuntime",
        "assessment.views": "AssessmentAttemptView AssessmentResultView",
    },
)
