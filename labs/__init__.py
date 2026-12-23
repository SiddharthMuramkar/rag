"""The practice labs: real companies' filed figures, made into pictures, questions and a decision."""

from core.lazy_exports import lazy_exports

__getattr__, __all__ = lazy_exports(
    __name__,
    globals(),
    {
        "labs.builder": "LAB_IDS build_practice",
        "labs.errors": "LabLockedError UnknownCallError UnknownLabError",
        "labs.filing_models": (
            "AnnualBalanceSheet AnnualCashFlow AnnualIncomeStatement CompanyArchetype FilingMetadata "
            "LeaseSchedule MonthlyReturnsSeries RdHistory RevenueShockSplit"
        ),
        "labs.library": (
            "DEFAULT_LAB_LIBRARY_PATH get_baseline_snapshot get_company get_contrast_peer get_filing_traps_for_pair "
            "list_all_companies list_starter_companies load_real_world_lab_library verify_company_lab1_1 "
            "verify_company_lab1_2"
        ),
        "labs.library_models": "BaselineSnapshot Core8CompanyEntry FilingTrapSpec LabSpecEntry RealWorldLabLibrary",
        "labs.models": "DecisionUpdate LabAskRequest LabTalk LabView SavedDecision",
        "labs.practice": "Decision Practice",
        "labs.service": "LabService",
    },
)
