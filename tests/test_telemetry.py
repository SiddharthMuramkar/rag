"""What the backend reports about itself, and what it keeps to itself."""

from __future__ import annotations

from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

import api.telemetry as telemetry_mod
from api.app import create_app


def test_telemetry_is_silent_without_a_token_and_never_sends_what_people_wrote(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    telemetry_mod._reset_telemetry_state_for_tests()
    monkeypatch.delenv("LOGFIRE_TOKEN", raising=False)
    monkeypatch.delenv("LOGFIRE_API_KEY", raising=False)
    monkeypatch.delenv("LOGFIRE_CAPTURE_CONTENT", raising=False)

    app_off = create_app(":memory:")
    try:
        assert app_off.state.telemetry_enabled is False
    finally:
        app_off.state.db.close()

    telemetry_mod._reset_telemetry_state_for_tests()
    monkeypatch.setenv("LOGFIRE_TOKEN", "pylf_v1_test_dummy_token")
    monkeypatch.setenv("VERCEL_ENV", "preview")

    mock_configure = MagicMock()
    mock_instrument = MagicMock()
    mock_span_cm = MagicMock()
    mock_span = MagicMock()
    mock_span_cm.__enter__.return_value = mock_span
    mock_span_cm.__exit__.return_value = False
    mock_span_fn = MagicMock(return_value=mock_span_cm)

    monkeypatch.setattr(telemetry_mod.logfire, "configure", mock_configure)
    monkeypatch.setattr(telemetry_mod.logfire, "instrument_pydantic_ai", mock_instrument)
    monkeypatch.setattr(telemetry_mod.logfire, "span", mock_span_fn)

    app_on = create_app(":memory:")
    try:
        assert app_on.state.telemetry_enabled is True
        mock_configure.assert_called_once()
        cfg_kwargs = mock_configure.call_args.kwargs
        assert cfg_kwargs["token"] == "pylf_v1_test_dummy_token"
        assert cfg_kwargs["send_to_logfire"] == "if-token-present"
        assert cfg_kwargs["inspect_arguments"] is False
        assert cfg_kwargs["environment"] == "preview"
        assert cfg_kwargs["scrubbing"] is not None
        mock_instrument.assert_called_once_with(include_content=False)

        with TestClient(app_on) as client:
            res = client.get("/health")
            assert res.status_code == 200
        mock_span_fn.assert_called_with("HTTP {method}", method="GET")
        mock_span.set_attribute.assert_any_call("http.route", "/health")
        mock_span.set_attribute.assert_any_call("http.status_code", 200)
    finally:
        app_on.state.db.close()
        telemetry_mod._reset_telemetry_state_for_tests()
