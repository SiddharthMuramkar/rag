"""Verify the autouse offline guard blocks live provider network calls and clears live keys."""

import asyncio
import os
import socket

import httpx
import httpx2
import pytest


@pytest.mark.parametrize(
    "url",
    [
        "https://api.lithosai.cloud/v1/chat/completions",
        "https://ai-gateway.vercel.sh/v1/chat/completions",
        "https://ragbot-course-abc.svc.aped-1234.pinecone.io/query",
        "https://logfire-api.pydantic.dev/v1/traces",
    ],
)
def test_sync_httpx_blocks_live_providers(url: str) -> None:
    with pytest.raises(RuntimeError, match="Blocked outbound HTTP request"):
        with httpx.Client() as client:
            client.get(url)


@pytest.mark.parametrize(
    "url",
    [
        "https://api.lithosai.cloud/v1/chat/completions",
        "https://ai-gateway.vercel.sh/v1/chat/completions",
        "https://ragbot-course-abc.svc.aped-1234.pinecone.io/query",
        "https://logfire-us.pydantic.dev/v1/traces",
    ],
)
def test_async_httpx_blocks_live_providers(url: str) -> None:
    async def _call() -> None:
        async with httpx.AsyncClient() as client:
            await client.get(url)

    with pytest.raises(RuntimeError, match="Blocked outbound async HTTP request"):
        asyncio.run(_call())


@pytest.mark.parametrize(
    "url",
    [
        "https://api.lithosai.cloud/v1/chat/completions",
        "https://ai-gateway.vercel.sh/v1/chat/completions",
    ],
)
def test_async_httpx2_blocks_live_providers(url: str) -> None:
    async def _call() -> None:
        async with httpx2.AsyncClient() as client:
            await client.get(url)

    with pytest.raises(RuntimeError, match="Blocked outbound async HTTP request"):
        asyncio.run(_call())


@pytest.mark.parametrize(
    "host",
    [
        "api.lithosai.cloud",
        "ai-gateway.vercel.sh",
        "api.pinecone.io",
        "logfire-api.pydantic.dev",
    ],
)
def test_socket_blocks_live_providers(host: str) -> None:
    with pytest.raises(RuntimeError, match="Blocked outbound socket connection"):
        socket.create_connection((host, 443), timeout=0.1)

    with pytest.raises(RuntimeError, match="Blocked outbound DNS lookup"):
        socket.getaddrinfo(host, 443)


def test_mock_transport_remains_allowed() -> None:
    transport = httpx.MockTransport(lambda req: httpx.Response(200, json={"ok": True}))
    with httpx.Client(transport=transport) as client:
        response = client.get("https://api.lithosai.cloud/v1/models")
    assert response.status_code == 200
    assert response.json() == {"ok": True}

    async def _call_httpx2() -> httpx2.Response:
        async with httpx2.AsyncClient(
            transport=httpx2.MockTransport(lambda req: httpx2.Response(200, json={"ok": True}))
        ) as client:
            return await client.get("https://ai-gateway.vercel.sh/v1/models")

    response2 = asyncio.run(_call_httpx2())
    assert response2.status_code == 200
    assert response2.json() == {"ok": True}


def test_live_api_keys_are_cleared_in_non_live_tests() -> None:
    for key in (
        "LITHOSAI_API_KEY",
        "PINECONE_API_KEY",
        "AI_GATEWAY_API_KEY",
        "VERCEL_AI_GATEWAY_API_KEY",
        "VERCEL_OIDC_TOKEN",
        "AI_GATEWAY_BASE_URL",
        "RAGBOT_PROVIDER",
        "RAGBOT_ANSWER_MODEL",
        "RAGBOT_TUTOR_MODEL",
        "RAGBOT_WIDGET_MODEL",
        "RAGBOT_ASSESSMENT_MODEL",
        "RAGBOT_JUDGE_MODEL",
        "RAGBOT_FALLBACK_MODELS",
        "RAGBOT_PARALLEL_WIDGETS",
        "LOGFIRE_TOKEN",
        "LOGFIRE_API_KEY",
    ):
        assert key not in os.environ
