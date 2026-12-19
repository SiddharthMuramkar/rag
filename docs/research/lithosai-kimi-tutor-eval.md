# LithosAI & Kimi K3.1 Pro Evaluation for Diversified v2 Tutor Inference

- **Issue**: [#68](https://github.com/SiddharthMuramkar/rag/issues/68) (blocks [#73](https://github.com/SiddharthMuramkar/rag/issues/73) under map [#66](https://github.com/SiddharthMuramkar/rag/issues/66))
- **Date**: 2026-12-19
- **Scope**: Primary-source evaluation of LithosAI (`api.lithosai.cloud/v1`), Moonshot AI's Kimi K3.1 Pro (`api.moonshot.ai/v1` and LithosAI-hosted Ultra tier), Pydantic AI (`pydantic-ai-slim==2.80.0`), and the current Tutor runtime (`agent/ports.py`, `agent/adapters/pydantic_ai_adapter.py`, `agent/tutor.py`, `agent/tutor_stream.py`) for latency, structured output, tool calling, streaming, and cost.
- **Evidence tiers**: Every claim below is tagged or cited by source tier:
  - **Primary**: Official LithosAI docs/OpenAPI/pricing, official Moonshot AI (`platform.kimi.ai`) docs, official Pydantic AI docs + installed `pydantic-ai==2.80.0` source, and local repo files.
  - **Secondary / independent corroboration**: Artificial Analysis provider benchmarks (Dec 2026) and `anomalyco/models.dev#16788` live API/console probes (2026-12-16).
  - **Unverified (live API key required)**: Listed explicitly in [Section 6](#6-verification-gaps-requiring-a-live-api-key-smoke-test).

---

## 1. Executive Summary & Bottom-Line Verdict

1. **Kimi K3.1 Pro exists and IS hosted on LithosAI — but ONLY on the Ultra tier at 17×–50× the token cost of DeepSeek-V4.1-Flash.**
   - LithosAI's public pricing page lists **Kimi K3.1 Pro** (2.8T params, 1M context, Nov 2026) exclusively on the **Ultra** tier at **$6.00 / 1M input**, **$0.30 / 1M cached input**, and **$30.00 / 1M output** (`https://www.lithosai.com/pricing`). There is no public model doc page on `docs.lithosai.com/models/` (`kimi-k3-1-pro.md` returns HTTP 404).
   - Live authenticated console + `GET /v1/models` probes in `anomalyco/models.dev#16788` (2026-12-16) report the exact LithosAI model ID as **`moonshotai/Kimi-K3.1-Pro-ultra`**.
   - By contrast, Moonshot AI's first-party API (`https://api.moonshot.ai/v1`) prices **`kimi-k3.1-pro`** at **$2.00 / $10.00** (in/out) and **`kimi-k3.1-pro-highspeed`** (2–3× speed, same weights) at **$4.00 / $20.00**, with **$0.20 / 1M cached input** (`https://platform.kimi.ai/docs/pricing/chat#k3-series-models`).
   - LithosAI's current repo default **`deepseek-ai/DeepSeek-V4.1-Flash`** (`agent/ports.py:114`) is **$0.15 / $0.60** Base ($0.003 cached) and **$0.35 / $1.40** Ultra ($0.007 cached) — **40× cheaper input / 50× cheaper output** than LithosAI's Kimi Ultra.

2. **Kimi K3.1 Pro is poorly matched as the *every-turn* interactive Tutor default, despite strong finance reasoning.**
   - On Moonshot first-party, Kimi K3.1 Pro **always thinks** (`thinking` cannot be disabled; `reasoning_effort` supports `"low"`, `"high"`, `"max"`, defaulting to **`"max"`**) (`https://platform.kimi.ai/docs/guide/use-thinking-models`).
   - Independent Dec 2026 benchmarks on Artificial Analysis (`https://artificialanalysis.ai/models/kimi-k3-1-pro/providers`, `https://artificialanalysis.ai/providers/lithos-ai`) show LithosAI's Kimi K3.1 Pro Ultra averaging **12.94–13.04 s First Answer Token latency** (because hidden reasoning runs before answer tokens at default effort) and a **0.7%–8.5% error rate** across snapshots — unacceptable for ADHD-first, concise Tutor replies (85–160 words per `agent/prompts/tutor_v2.md:10-12`).
   - *(Nuance requiring live verification)*: `anomalyco/models.dev#16788` observed that LithosAI's hosted `moonshotai/Kimi-K3.1-Pro-ultra` accepted `reasoning_effort="none"` to turn thinking off, diverging from Moonshot first-party. Even if thinking can be disabled on LithosAI, **$6/$30 per 1M tokens** remains prohibitive for routine Lesson turns and short check grading.

3. **The current `agent/` adapter has 6 verified integration traps in `pydantic-ai==2.80.0` that break or degrade *both* LithosAI and Kimi K3.1 Pro.**
   - `agent/adapters/pydantic_ai_adapter.py:60-66` wraps LithosAI in `OpenAIProvider` instead of `OpenAICompatibleProvider` (wrong `ModelProfile`: `supports_thinking=False`, `supports_inline_system_prompts=True`).
   - **LithosAI streaming usage double-counting bug**: LithosAI sends `usage` on *most* SSE chunks (`https://docs.lithosai.com/openapi.yaml`), while Pydantic AI's `_chat_streaming.py:168-173` **sums** chunk usage unless `openai_chat_streaming_repeats_usage_totals=True` or `openai_continuous_usage_stats=True` is set.
   - **Reasoning token starvation**: `agent/ports.py:143-163` defaults `TUTOR_MAX_TOKENS=1200` and `GRADING_MAX_TOKENS=200`. Both LithosAI and Moonshot count reasoning tokens inside `max_tokens` (`https://docs.lithosai.com/openapi.yaml`, `https://platform.kimi.ai/docs/guide/use-thinking-models`), causing truncation before `TutorTurn` completes whenever thinking defaults to `high`/`max`.
   - **Parameter & strict-schema traps**: `agent/ports.py:18,32` lacks `"none"` and `"max"` in `ReasoningEffort`, passes `reasoning_effort` via `extra_body` instead of Pydantic AI's unified `thinking` setting, and hardcodes `temperature=0.2` (which Moonshot first-party K3.1 Pro rejects with `invalid_request_error`; fixed `temperature=1.0`). Separately, `OpenAIJsonSchemaTransformer(strict=True)` silently rewrites `WidgetMount.props: dict[str, Any]` to `additionalProperties: false, properties: {}` — breaking any future v2 `Visual` that passes dynamic props unless typed or decoupled.
   - **Streaming TTFT & cache-busting**: `agent/tutor.py:59-97` concatenates volatile per-turn context into the single system `instructions` string (busting the 90–98% prefix cache on `message_history`), and `agent/adapters/pydantic_ai_adapter.py:251` uses `agent.run_stream()`, which commits `'early'` and hides intermediate tool-call progress from the UI.

4. **Recommendation for `#73`**:
   - **Do NOT make LithosAI Kimi K3.1 Pro Ultra the default Tutor model.** Keep fast low-cost models (`deepseek-ai/DeepSeek-V4.1-Flash` with `reasoning_effort="none"` or `-ultra-chat`, or non-thinking fast frontier models via gateway) for interactive Tutor turns & short check grading, and consider Kimi K3.1 Pro (ideally first-party `kimi-k3.1-pro` / `-highspeed` at 1/3–2/3 LithosAI's price, or routed selectively) only for heavy high-reasoning paths (e.g., offline `Mastery Test` item authoring, complex `Real-World Lab` feedback, or escalated deep-explanation turns).
   - **Open a small, gated live API key smoke-test `task` ticket** (see [Section 6](#6-verification-gaps-requiring-a-live-api-key-smoke-test)) before finalizing production model defaults in `#73`.

---

## 2. LithosAI API Surface & Exact Model Catalog

### 2.1 Domains, Endpoints & Strict Validation (Primary)

LithosAI's marketing and documentation live on `lithosai.com` (`https://www.lithosai.com/`, `https://docs.lithosai.com/`), while its API and console live on `lithosai.cloud` (`https://api.lithosai.cloud/v1`, `https://console.lithosai.cloud`). (Verified via DNS/HTTP: `lithosai.cloud` and `docs.lithosai.cloud` return NXDOMAIN; `GET https://api.lithosai.cloud/v1/models` unauthenticated returns HTTP 401 `{"error":{"message":"invalid API key","type":"invalid_request_error"}}`.)

Per the official OpenAPI 3.1.0 spec (`https://docs.lithosai.com/openapi.yaml`, version `2026-09-17`) and full docs index (`https://docs.lithosai.com/llms-full.txt`):

| Capability | Verified Behavior (`docs.lithosai.com`) |
|---|---|
| **Base URL & Auth** | `https://api.lithosai.cloud/v1`, `Authorization: Bearer $LITHOSAI_API_KEY`. |
| **Implemented endpoints** | **Only 3**: `GET /models`, `GET /models/{author}/{slug}`, `POST /chat/completions`. `/completions`, `/embeddings`, `/responses`, and `/batches` are **not implemented** (HTTP 404). |
| **Structured outputs & tools** | `POST /chat/completions` accepts `tools`, `tool_choice` (`"auto"`, `"required"`, `"none"`, or named function), and `response_format` (`text`, `json_object`, `json_schema`). Tool `parameters` schemas are validated strictly (`400 invalid 'parameters' schema` if malformed). |
| **Strict unknown/unsupported params** | Unknown fields return `400 unknown_parameter` (explicitly noting `promptCacheKey` and `chat_template_kwargs` fail). `n != 1`, `logprobs` (even `false`), `top_logprobs`, and `logit_bias` return `400 unsupported_parameter` / `unsupported_n`. |
| **Streaming `usage` chunks** | *"Most chunks carry a `usage` object: the opening role delta and the chunk carrying `finish_reason` omit it. The final chunk before `[DONE]` reports the totals with an empty `choices` array."* Sent with or without `stream_options.include_usage`. |
| **Reasoning tokens & `max_tokens`** | Reasoning returns in `message.reasoning_content` / `delta.reasoning_content`, counted in `usage.completion_tokens_details.reasoning_tokens` as part of `completion_tokens` (billed as output). **`max_tokens` / `max_completion_tokens` cover reasoning + answer together**; exhausting `max_tokens` in reasoning yields `finish_reason: "length"` and empty `content`. Stop sequences also match inside reasoning. |
| **Implicit prompt caching** | Automatic prefix caching; no cache-write surcharge; cached tokens billed at the cached input rate. Sending `promptCacheKey` returns 400. |
| **Billing & rate limits** | Prepaid credit (`402 insufficient_quota`, `x-should-retry: false`). Three continuous token-bucket per-minute limits per org per model: `requests`, `input_tokens`, `output_tokens` (`429 rate_limit_exceeded` or `provider_overloaded`; headers `retry-after-ms`, `retry-after`, `x-should-retry`, `x-ratelimit-*`). Exact org quotas are only visible when logged into `https://console.lithosai.cloud/limits`. |

### 2.2 Exact Model Catalog & Kimi K3.1 Pro Status

There is a documented lag between `docs.lithosai.com/models/` (which only publishes pages for `DeepSeek-V4.1-Flash`, `GLM-5.3`, and `GLM-5.3-Flash`; `https://docs.lithosai.com/models/kimi-k3-1-pro.md` returns HTTP 404) and LithosAI's live pricing/API catalog:

| Model Family | Exact Model ID (case-sensitive) | Tier / Notes | Context / Max Out | Thinking Default & Control | Input / Cached / Output (USD / 1M tok) | Source Tier |
|---|---|---|---|---|---|---|
| **Kimi K3.1 Pro** | `moonshotai/Kimi-K3.1-Pro-ultra` *(exact ID from live probe; pricing page lists "Kimi K3.1 Pro — Ultra")* | **Ultra only** (2.8T params, Nov 2026); 250–1000 tok/s/user advertised | 1,048,576 / *(verify live)* | Default `max` *(models.dev probe saw `reasoning_effort="none"` disable thinking on LithosAI — verify live!)* | **$6.00 / $0.30 / $30.00** | Pricing: Primary (`lithosai.com/pricing`); ID & `none` probe: Secondary (`models.dev#16788`, 2026-12-16) |
| **DeepSeek V4.1 Flash** *(current repo default)* | `deepseek-ai/DeepSeek-V4.1-Flash` | Base; 250+ tok/s/user | 1,048,576 / 393,216 | Default **`high`**; supports `none` (off), `minimal`/`low`→`low`, `medium`/`high`/`xhigh`→`high`, `max`/`ultra`→`max` | **$0.15 / $0.003 / $0.60** *(early-access; list $1.20 out)* | Primary (`docs.lithosai.com/models/deepseek-v4-1-flash.md`, `lithosai.com/pricing`) |
| **DeepSeek V4.1 Flash Fast** | `deepseek-ai/DeepSeek-V4.1-Flash-fast` | Fast; 350+ tok/s/user | 1,048,576 / 393,216 | Same as Base | **$0.25 / $0.005 / $1.00** *(list $2.00 out)* | Primary |
| **DeepSeek V4.1 Flash Ultra** | `deepseek-ai/DeepSeek-V4.1-Flash-ultra` | Ultra; 450+ tok/s/user | 1,048,576 / 393,216 | Same as Base | **$0.35 / $0.007 / $1.40** *(list $2.80 out)* | Primary |
| **DeepSeek V4.1 Flash Ultra Chat** | `deepseek-ai/DeepSeek-V4.1-Flash-ultra-chat` | Console-listed short-context chat variant | 1,048,576 | **Reasoning defaults to `none`** (off) | **$1.05 / $0.021 / $4.20** | Secondary (`models.dev#16788`, Artificial Analysis) |
| **GLM-5.3 Flash** | `zai-org/GLM-5.3-Flash` / `-ultra` / `-ultra-chat` | Base & Ultra (FP4 per console) | 1,048,576 | Always thinks (`none` → 400); default `max` (accepts `minimal`–`max`) | **$0.15 / — / $0.50** (Base); **$0.30 / — / $1.00** (Ultra) | Primary (`docs.lithosai.com/models/glm-5-3-flash.md`, `lithosai.com/pricing`) |
| **GLM-5.3** | `zai-org/GLM-5.3` / `-ultra-chat` | Base (FP4) | 1,048,576 | Always thinks (`none` → 400); default `max` | **$1.05 / $0.195 / $3.30** *(list $4.40 out)* | Primary (`docs.lithosai.com/models/glm-5-3.md`, `lithosai.com/pricing`) |

*Key takeaway*: `agent/ports.py:114` currently defaults LithosAI to `deepseek-ai/DeepSeek-V4.1-Flash` (Base) **without setting `reasoning_effort="none"`**, which means any live call currently triggers DeepSeek's default `high` thinking mode on every turn.

---

## 3. Moonshot AI / Kimi K3.1 Pro Primary Capabilities

Verified against Moonshot AI's official documentation (`https://platform.kimi.ai/docs/`):

### 3.1 Model Variants, Context & Pricing (Primary)

From `https://platform.kimi.ai/docs/models`, `https://platform.kimi.ai/docs/guide/kimi-k3-1-pro-quickstart`, and `https://platform.kimi.ai/docs/pricing/chat#k3-series-models`:

- **Endpoints**: `https://api.moonshot.ai/v1` (international) / `https://api.moonshot.cn/v1` (China). Supports Chat Completions (`/v1/chat/completions`), OpenAI Responses API (`/v1/responses`), and Anthropic Messages API (`/anthropic/v1/messages`).
- **Models**:
  - `kimi-k3.1-pro`: 3T-class (2.8T) flagship with native vision/video, 1,048,576-token context window (flat pricing, no long-context tiering), default `max_completion_tokens=131,072` (max `1,048,576`).
  - `kimi-k3.1-pro-highspeed`: Same weights/intelligence, **2–3× faster output speed**.
- **Official First-Party Pricing (USD / 1M tokens)** (`https://platform.kimi.ai/docs/pricing/chat#k3-series-models`):
  - `kimi-k3.1-pro`: **$2.00 input**, **$10.00 output**, **$0.20 cached input**, **$2.00 5m cache write** (auto-enabled default), **$4.00 1h cache write**. Batch API: 60% of standard ($1.20 / $6.00).
  - `kimi-k3.1-pro-highspeed`: **$4.00 input**, **$20.00 output**, **$0.20 cached input**, **$4.00 5m cache write**, **$8.00 1h cache write**.
- **Domain strength (vendor benchmarks)**: Moonshot highlights finance performance in its quickstart: **64.4 on OfficeQA Pro v2** (fiscal document retrieval, cross-document verification, multi-step numerical reasoning) and claim-level hallucination dropping from 23.4% (K3) to 8.3% on Kimi Hallu Bench Hard (`https://platform.kimi.ai/docs/guide/kimi-k3-1-pro-quickstart`). *(Vendor-reported; treat as directional until evaluated on Diversified's Damodaran curriculum.)*

### 3.2 Thinking, Preserved Thinking & Sampling Constraints (Primary)

From `https://platform.kimi.ai/docs/guide/use-thinking-models` and `https://platform.kimi.ai/docs/guide/use-reasoning-effort`:

1. **Always-on thinking (first-party)**: On `api.moonshot.ai`, `kimi-k3.1-pro` **cannot disable thinking** (`thinking` request object is *not supported*). Reasoning depth is controlled solely via top-level `reasoning_effort`: **`"low"`**, **`"high"`**, or **`"max"`** (default **`"max"`**). Notice `"none"` and `"medium"` are **not** documented valid values on first-party Moonshot.
2. **Prefix cache invalidation on effort change**: Switching `reasoning_effort` mid-conversation invalidates the prefix cache (`use-reasoning-effort`).
3. **Preserved Thinking is mandatory**: In multi-turn conversations and tool-call loops, the client **must pass the complete assistant message returned by the API back in `messages`, including `reasoning_content`** (`use-thinking-models`, `kimi-k3-1-pro-quickstart`). Dropping `reasoning_content` degrades multi-step tool chains.
4. **Shared token budget**: `reasoning_content` + `content` share `max_tokens` / `max_completion_tokens`. Moonshot explicitly recommends **`max_tokens >= 16000`** for tool-calling thinking loops to avoid truncation (`use-thinking-models`).
5. **Fixed sampling parameters (CRITICAL)**: On Moonshot first-party, **`temperature=1.0`, `top_p=0.95`, `n=1`, `presence_penalty=0`, `frequency_penalty=0` are fixed** — passing any other value (including Diversified's `temperature=0.2` in `agent/ports.py:32`) returns **`invalid_request_error`** (`use-thinking-models`).
6. **TPM rate-limit reservation quirk**: Moonshot's gateway reserves `input_tokens + max_completion_tokens` against TPM limits regardless of actual generated tokens; omitting `max_completion_tokens` reserves the **131,072-token default** on every call (`https://platform.kimi.ai/docs/introduction#rate-limits`). Account tier (concurrency, RPM, TPM, TPD) scales with cumulative top-up (minimum $1 top-up required to unlock K3.1 Pro; exact tier table is rendered client-side in `platform.kimi.ai/docs/pricing/limits`).

### 3.3 Structured Output & Tool Calling (Primary)

From `https://platform.kimi.ai/docs/guide/response_format`, `https://platform.kimi.ai/docs/guide/tool-calling-best-practices`, and `https://platform.kimi.ai/docs/guide/utilize-the-streaming-output-feature-of-kimi-api`:

- **Constrained `json_schema` (`strict: true`)**: Uses token-level constrained decoding (CFG) over **MFJS (Moonshot Flavored JSON Schema)** (`walle` CLI validates schema compliance). Documented support includes nested objects, arrays, `anyOf`/`oneOf`, `$ref`, and `additionalProperties: true`. Setting `response_format` does **not** invalidate the prefix cache. Only `message.content` is constrained — never parse `reasoning_content`.
- **Tool calling**: Supports `tools` with `strict: true`, `tool_choice` (`"auto"`, `"none"`, `"required"`, or named function; changing `tool_choice` does not invalidate prefix cache), and dynamic tool loading inside `system` messages.
- **Streaming**: Emits `delta.reasoning_content`, `delta.content`, and `delta.tool_calls[].function.arguments` incrementally; with `stream_options={"include_usage": True}`, sends **one** final usage chunk with empty `choices` before `[DONE]` (unlike LithosAI's per-chunk usage behavior).

---

## 4. Latency, Throughput, Reliability & Cost Comparison

### 4.1 Independent Provider Benchmarks (Secondary — Artificial Analysis, Dec 2026)

From `https://artificialanalysis.ai/models/kimi-k3-1-pro/providers`, `https://artificialanalysis.ai/providers/lithos-ai`, and `https://artificialanalysis.ai/models/deepseek-v4-1-flash/providers`:

| Model & Provider | AA Intelligence Index | First Answer Token Latency (TTFA) | Relative Speed / Time-per-Task | Error Rate / Reliability | Cost / AA Task |
|---|---|---|---|---|---|
| **Kimi K3.1 Pro — LithosAI (ULTRA)** | **47** | **12.94–13.04 s** (#1 lowest TTFA among K3.1 Pro providers, but includes default `max` reasoning!) | #2 fastest (3.4–3.9 min/task) | **0.7%–8.5% error rate** across snapshots *(99% endpoint accuracy)* | **$6.32** |
| **Kimi K3.1 Pro — Kimi High Speed (1P)** | 47 | Slower TTFA than LithosAI Ultra | Highspeed tier (2–3× 1P standard) | *(see AA chart)* | **$4.42** |
| **Kimi K3.1 Pro — PrimaLabs / Modal / Systalyze / Databricks FAST / Bedrock High Speed** | 47 | Varies | Systalyze/Databricks/Bedrock report 0.0% error snapshots | **0.0%** (Systalyze, Databricks FAST, Bedrock HS) | $2.94 (PrimaLabs) / $3.19 (Modal) |
| **DeepSeek V4.1 Flash — LithosAI (ULTRA CHAT)** | 32 *(1017 max)* | **6.58 s** (8.23–9.17 s on 1214) | Ultra chat tier | *(see AA provider page)* | Much lower ($1.05/$4.20) |
| **DeepSeek V4.1 Flash — LithosAI (Base)** | 32 | **26.68 s** *(at default `high`/`max` reasoning)* | 250+ tok/s/user | *(see AA provider page)* | Lowest ($0.15/$0.60) |
| **GLM-5.3-Flash — LithosAI (ULTRA CHAT)** | *(GLM-5.3-Flash)* | **3.04 s** | Ultra chat tier | *(see AA provider page)* | Low ($0.30/$1.00 Ultra) |

*Critical caveat*: Artificial Analysis TTFA measures **time to first *answer* token** under default reasoning settings (meaning hidden reasoning tokens are generated first). It does **not** measure non-thinking (`reasoning_effort="none"`) TTFT on short Tutor prompts — which is why live latency measurement with `reasoning_effort="none"` vs `"low"` is essential.

### 4.2 Illustrative Cost-per-Turn Math (Primary Pricing Rates)

Assuming a representative Lesson turn with **4,000 input tokens** (3,000 cached prefix + 1,000 uncached turn/retrieved chunks) and **600 output tokens** (when non-thinking) vs **2,000 output tokens** (600 `TutorTurn` + 1,400 reasoning tokens at `low`/`high` effort):

| Option | Input Rate / Cached / Output (USD/1M) | Est. Cost / Turn (600 out, non-thinking) | Est. Cost / Turn (2,000 out w/ thinking) | Est. Cost / 1,000 Tutor Turns |
|---|---|---|---|---|
| **LithosAI `DeepSeek-V4.1-Flash` (Base)** | $0.15 / $0.003 / $0.60 | **$0.00052** | $0.00136 | **$0.52 – $1.36** |
| **LithosAI `DeepSeek-V4.1-Flash-ultra`** | $0.35 / $0.007 / $1.40 | **$0.00121** | $0.00317 | **$1.21 – $3.17** |
| **LithosAI `DeepSeek-V4.1-Flash-ultra-chat`** | $1.05 / $0.021 / $4.20 | **$0.00363** | $0.00951 | **$3.63 – $9.51** |
| **Moonshot 1P `kimi-k3.1-pro`** | $2.00 / $0.20 / $10.00 *(+5m write $2.00)* | *N/A (always thinks)* | **$0.02260** | **$22.60** |
| **Moonshot 1P `kimi-k3.1-pro-highspeed`** | $4.00 / $0.20 / $20.00 *(+5m write $4.00)* | *N/A (always thinks)* | **$0.04460** | **$44.60** |
| **LithosAI `moonshotai/Kimi-K3.1-Pro-ultra`** | $6.00 / $0.30 / $30.00 | $0.02490 *(if `none` works)* | **$0.06690** | **$24.90 – $66.90** |

*Takeaway*: Even at 75% prefix cache hit rate, running Kimi K3.1 Pro Ultra on LithosAI costs **~50×–130×** a non-thinking `DeepSeek-V4.1-Flash` Base turn, and **~3×** Moonshot first-party `kimi-k3.1-pro`.

---

## 5. Pydantic AI 2.80.0 & Repo Integration Audit

Verified directly against installed `pydantic-ai-slim==2.80.0` (`uv.lock`) and local repo files (`agent/ports.py`, `agent/adapters/pydantic_ai_adapter.py`, `agent/tutor.py`, `agent/tutor_stream.py`, `agent/tutor_validation.py`, `core/domain/curriculum.py`), plus official Pydantic AI docs (`https://pydantic.dev/docs/ai/models/compatible-apis/`, `models/moonshotai/`, `core-concepts/output/`, `capabilities/thinking/`).

### Trap 1 — `OpenAIProvider` used instead of `OpenAICompatibleProvider` / `MoonshotAIProvider`

- **Code**: `agent/adapters/pydantic_ai_adapter.py:60-66` constructs `OpenAIChatModel(site.model_id, provider=OpenAIProvider(base_url=site.base_url, api_key=api_key))` for both `lithos` and `vercel_gateway`.
- **Primary docs warning**: Pydantic AI's compatible-APIs docs explicitly state: *"`OpenAIProvider` also takes a `base_url`, but it's for OpenAI itself, or a transparent proxy to it: it assumes OpenAI's models and features"* (`https://pydantic.dev/docs/ai/models/compatible-apis/`). Use `OpenAICompatibleProvider('lithosai', base_url=..., api_key=...)` for third-party hosts, or `MoonshotAIProvider` for `api.moonshot.ai`.
- **Empirical `pydantic_ai 2.80.0` profile comparison**:

| Profile Field | `OpenAIProvider` + `deepseek-ai/DeepSeek-V4.1-Flash` or `moonshotai/Kimi-K3.1-Pro-ultra` | `OpenAICompatibleProvider('lithosai')` + `deepseek-ai/DeepSeek-V4.1-Flash` | `OpenAICompatibleProvider('lithosai')` + `moonshotai/Kimi-K3.1-Pro-ultra` | `MoonshotAIProvider` + `kimi-k3.1-pro` |
|---|---|---|---|---|
| `supports_thinking` | **`False`** (wrong!) | `True` | `True` | `True` (`thinking_always_enabled=True`) |
| `supports_json_schema_output` | `True` | `False` *(override needed for `NativeOutput`)* | `False` *(override needed for `NativeOutput`)* | **`False`** *(legacy stale flag in `providers/moonshotai.py:109-119`!)* |
| `supports_forced_tool_choice` | `True` | `True` | `True` | **`False`** *(legacy stale flag in `providers/moonshotai.py:111`!)* |
| `openai_chat_thinking_field` | `None` *(falls back to `'reasoning_content'` in `'auto'`)* | `None` *(falls back to `'reasoning_content'` in `'auto'`)* | `None` *(falls back to `'reasoning_content'` in `'auto'`)* | `'reasoning_content'` (`send_back='field'`) |
| `openai_chat_supports_max_reasoning_effort` | `False` (`max` → `'xhigh'`) | `False` (`max` → `'xhigh'`) | `False` (`max` → `'xhigh'`) | `True` (`max` → `'max'`) |
| `openai_chat_streaming_repeats_usage_totals` | **`False`** | **`False`** (unset) | **`False`** (unset) | **`False`** (unset) |
| `supports_inline_system_prompts` | `True` *(can violate strict non-OpenAI chat templates)* | `False` | `False` | `False` |

- **Subtle finding on `MoonshotAIProvider` (`pydantic_ai/providers/moonshotai.py:106-119`)**: Pydantic AI 2.80.0 still sets `supports_forced_tool_choice=False` and leaves `supports_json_schema_output=False` based on an older Moonshot migration note, even though Kimi K3.1 Pro now documents both `tool_choice="required"` and `response_format={"type": "json_schema", "strict": True}`. Passing an explicit `OpenAIModelProfile` override is needed to unlock `NativeOutput` or forced tool choice on `MoonshotAIProvider`.
- **Good news on Preserved Thinking**: Inspecting `pydantic_ai/models/openai/_chat_model.py:886-920, 1107-1145, 1338-1347` and `_chat_streaming.py:280-318` confirms that Pydantic AI 2.80.0 parses `reasoning_content` in both sync and streaming responses even when `openai_chat_thinking_field` is unset, and under default `openai_chat_send_back_thinking_parts='auto'` sends `ThinkingPart` back in the `reasoning_content` field for the same provider `system`. However, explicit `openai_chat_thinking_field='reasoning_content'` + `openai_chat_send_back_thinking_parts='field'` makes Preserved Thinking deterministic and ensures empty-field backfilling on resumed turns.

### Trap 2 — LithosAI Streaming Usage Double-Counting Bug

- **Code**: `pydantic_ai/models/openai/_chat_streaming.py:168-173` and `pydantic_ai/models/__init__.py` (`StreamedResponse._add_usage`):
  ```python
  cumulative = bool(
      self._model_profile.get('openai_chat_streaming_repeats_usage_totals')
      or (self._model_settings and self._model_settings.get('openai_continuous_usage_stats'))
  )
  if chunk.usage is not None or not cumulative:
      self._add_usage(self._map_usage(chunk), reported=chunk.usage is not None, cumulative=cumulative)
  ```
  And `_add_usage` executes `self._usage = usage if cumulative else self._usage + usage`.
- **Conflict**: LithosAI's OpenAPI spec (`https://docs.lithosai.com/openapi.yaml`) states that **most streaming chunks carry a `usage` object** (cumulative totals). Because `agent/adapters/pydantic_ai_adapter.py` sets neither `openai_chat_streaming_repeats_usage_totals=True` on the profile nor `openai_continuous_usage_stats=True` in `model_settings`, **streamed LithosAI calls sum cumulative usage on every chunk**, corrupting `ModelCallRecord.input_tokens` / `output_tokens` in SQL (`pydantic_ai_adapter.py:263-264`) and risking false `UsageLimits` failures.

### Trap 3 — `max_tokens` Starvation on Reasoning Models & Moonshot TPM Reservation

- **Code**: `agent/ports.py:143-163` defaults `TUTOR_MAX_TOKENS=1200`, `ITEM_GEN_MAX_TOKENS=1400`, `GRADING_MAX_TOKENS=200`. (`OpenAIChatModel` maps `model_settings['max_tokens']` to `max_completion_tokens` by default per `_chat_model.py:611-623`, which both LithosAI and Moonshot accept.)
- **Conflict**:
  - On LithosAI (`DeepSeek-V4.1-Flash` default `high`, `Kimi-K3.1-Pro-ultra` default `max`, `GLM-5.3*` always-on `max`) and Moonshot (`kimi-k3.1-pro` default `max`), reasoning tokens consume `max_completion_tokens`. A budget of `200` (grading) or `1200` (Tutor) will be exhausted by reasoning before `TutorTurn` or `CheckGradeResult` finishes, producing `finish_reason="length"` and Pydantic AI errors.
  - Conversely, on Moonshot first-party, **omitting `max_tokens` reserves 131,072 tokens per request against TPM** (`https://platform.kimi.ai/docs/introduction#rate-limits`).
  - **Fix**: Explicitly disable thinking (`reasoning_effort="none"`) for short non-reasoning sites (`grading`, fast `tutor`) where supported; wherever thinking is enabled (e.g., Kimi K3.1 Pro at `low`/`high`), raise `max_tokens` to at least `4096–16000` (Moonshot recommends `>= 16000` for tool-calling thinking loops).

### Trap 4 — `ReasoningEffort` Literal Gap & `extra_body` Wiring

- **Code**: `agent/ports.py:18, 53-57` restricts `ReasoningEffort` to `Literal["low", "medium", "high"]` (silently returning `None` for `"none"` or `"max"`!). `agent/adapters/pydantic_ai_adapter.py:82` passes `settings["extra_body"] = {"reasoning_effort": site.reasoning_effort}` instead of Pydantic AI's unified `thinking` setting or `openai_reasoning_effort`.
- **Conflict**:
  - Cannot turn thinking off on LithosAI `DeepSeek-V4.1-Flash` (`"none"` is silently dropped, leaving default `high` thinking on!).
  - `"medium"` is not a documented valid value on Moonshot first-party `kimi-k3.1-pro` (`low`/`high`/`max`).
  - Under `OpenAICompatibleProvider`, Pydantic AI's unified `thinking="max"` translates to `reasoning_effort="xhigh"` unless the profile sets `openai_chat_supports_max_reasoning_effort=True` (`_chat_model.py:500-504`).

### Trap 5 — Hardcoded `temperature=0.2`

- **Code**: `agent/ports.py:32` defaults `temperature=0.2` and `agent/adapters/pydantic_ai_adapter.py:76` always sends it.
- **Conflict**: Moonshot first-party `kimi-k3.1-pro` **rejects any `temperature != 1.0`** with `invalid_request_error` (`https://platform.kimi.ai/docs/guide/use-thinking-models`). LithosAI's OpenAPI schema allows `0 <= temperature <= 2` (`openapi.yaml:368-372`), but whether `moonshotai/Kimi-K3.1-Pro-ultra` enforces Moonshot's `temperature=1.0` constraint is undocumented and requires a live check. `temperature` must become optional (`float | None`) per model site.

### Trap 6 — `OpenAIJsonSchemaTransformer(strict=True)` Silently Locks `dict[str, Any]` Fields to `{}`

- **Empirical test on installed `pydantic_ai 2.80.0`**: Running `OpenAIJsonSchemaTransformer(TutorTurn.model_json_schema(), strict=True)` reports `is_strict_compatible=True` **only by rewriting `WidgetMount.props: dict[str, Any]` (`additionalProperties: true`) into `{"type": "object", "properties": {}, "required": [], "additionalProperties": false}`** — prohibiting *any* keys inside `props`!
- **Impact**:
  - In v1, `agent/prompts/tutor_v2.md:20` happens to instruct the Tutor to emit `props: {}` so the server hydrates curated fixtures (`agent/tutor_validation.py:42-52`).
  - In v2, if the left-pane `Visual` system uses `NativeOutput` or `strict=True` tool definitions with an untyped `props: dict[str, Any]` (or `compute_finance(params: dict[str, Any])` / `mount_widget(overrides: dict[str, Any])` in `agent/tutor.py:139, 211`), strict schema transformation will strip all dynamic keys! v2 `Visual` schemas must use discriminated typed unions (or non-strict tool calls validated server-side).

### Trap 7 — Streaming Perceived TTFT, `run_stream()` Semantics & Prompt Cache Busting

- **Sequential latency stack**: `tutor_agent` (`agent/tutor.py:49-56`) uses default **Tool Output** (`output_type=TutorTurn`) alongside 6 function tools (`retrieve_source`, `mount_widget`, `read_widget_state`, `get_mastery`, `record_evidence`, `compute_finance`). In `agent/tutor_stream.py:113-130`, after sending `ack`, the Learner sees **zero text** until:
  1. Hidden reasoning completes (6–13 s+ on thinking models at default effort),
  2. Any function tool round-trips complete (e.g., `compute_finance` or `retrieve_source`),
  3. The `final_result` tool call begins streaming `say[0].text` (`core/domain/curriculum.py:148` — favorably, `say` is the first field of `TutorTurn`, so partial JSON streaming yields `say` before `mount`/`cited`).
- **`run_stream()` limitation**: Per Pydantic AI docs (`https://pydantic.dev/docs/ai/core-concepts/output/`), `agent.run_stream()` (used at `agent/adapters/pydantic_ai_adapter.py:251`) **always behaves like `end_strategy='early'`** — committing the first matching output tool call immediately and skipping any trailing function tool calls in the same model response — and cannot emit intermediate tool-call progress events (e.g., updating the left-pane `Visual` or showing a "calculating..." status) before `final_result` streams. Pydantic AI explicitly recommends **`agent.iter()`** or **`agent.run_stream_events()`** when intermediate tool events must reach the UI.
- **Validation retry UX hazard**: `_validate_tutor_turn` (`agent/tutor.py:249-254`) skips validation on `ctx.partial_output=True`, meaning unvalidated text streams to the Learner via `delta` frames and can be retroactively replaced on `ModelRetry` (word count, internal jargon, callback weave) when `final` arrives.
- **Prompt cache busting**: `_build_tutor_instructions` (`agent/tutor.py:59-97`) builds a single `instructions` string combining static `tutor_v2.md`, step-varying `describe_catalog_for_agent`, and **per-turn-varying `context_block`** (`user_action`, `user_message`, `recent_widget_events`, `mastery`, `widget_states`). Because system instructions precede `message_history`, mutating `instructions` on every turn **invalidates the prefix cache for the entire conversation history** on both LithosAI (95–98% cached discount) and Moonshot (90–95% cached discount). Moving volatile turn context to the trailing user message preserves a long static cache prefix.

---

## 6. Verification Gaps Requiring a Live API Key Smoke Test

The following items **cannot** be verified from public primary docs without a live `LITHOSAI_API_KEY` (and optionally `MOONSHOTAI_API_KEY`):

1. **Org-visible LithosAI catalog & exact model IDs**: Confirm `GET https://api.lithosai.cloud/v1/models` with Diversified's org key returns `moonshotai/Kimi-K3.1-Pro-ultra`, `deepseek-ai/DeepSeek-V4.1-Flash`, `-fast`, `-ultra`, and `-ultra-chat`, plus check org RPM/TPM/OTPM quotas in `https://console.lithosai.cloud/limits`.
2. **LithosAI `moonshotai/Kimi-K3.1-Pro-ultra` parameter divergence**: Verify whether LithosAI actually accepts (a) `reasoning_effort="none"` (as reported in `models.dev#16788`, contradicting Moonshot first-party) and (b) `temperature=0.2` (contradicting Moonshot first-party's fixed `1.0`).
3. **Real SSE `usage` chunk behavior with Pydantic AI 2.80.0**: Confirm raw SSE frames from LithosAI indeed repeat cumulative `usage` across chunks and that setting `openai_chat_streaming_repeats_usage_totals=True` / `openai_continuous_usage_stats=True` produces exact token counts matching LithosAI billing.
4. **End-to-end TTFT & total turn latency on Diversified's real prompt + 6 tools**: Measure p50/p95 time to first `say[0].text` token, tool-call accuracy (`compute_finance` / `Visual` tool calls), and `TutorTurn` first-attempt validity (`retry_count == 0`) across:
   - `deepseek-ai/DeepSeek-V4.1-Flash` (`reasoning_effort="none"` vs `"low"`) on LithosAI,
   - `deepseek-ai/DeepSeek-V4.1-Flash-ultra` / `-ultra-chat` on LithosAI,
   - `moonshotai/Kimi-K3.1-Pro-ultra` on LithosAI (`reasoning_effort="low"` and `"none"` if supported),
   - `kimi-k3.1-pro` / `kimi-k3.1-pro-highspeed` (`reasoning_effort="low"`) on Moonshot first-party (if benchmarked as an alternative).
5. **Real-world error rate & `ToolOutput` vs `NativeOutput` streaming smoothness**: Verify whether LithosAI's Kimi Ultra exhibits elevated 429/5xx error rates (flagged at 0.7%–8.5% on Artificial Analysis) and whether `delta.tool_calls` streams smoothly token-by-token vs buffered bursts for `TutorTurn.say`.

**Is a live API key `task` ticket warranted?** **Yes — a small, time-boxed (1–2 hour, <$2 API spend) smoke-test `task` ticket is strongly warranted** before `#73` locks production model IDs and streaming/tool architecture. It directly resolves the two biggest unknowns (`DeepSeek-V4.1-Flash` `reasoning_effort="none"` TTFT + quality on Damodaran pedagogy, and whether LithosAI's `Kimi-K3.1-Pro-ultra` supports `reasoning_effort="none"` / `temperature=0.2` cleanly without elevated error rates).

---

## 7. Concrete Implications & Recommendations for Ticket #73

1. **Use tiered per-call-site routing — do NOT make LithosAI Kimi K3.1 Pro Ultra the default Tutor model.**
   - **Interactive Tutor turns & short check grading**: Prioritize low-TTFT, non-thinking (or optionally low-thinking) fast models — e.g., LithosAI `deepseek-ai/DeepSeek-V4.1-Flash` / `-ultra` with explicit `reasoning_effort="none"` (or `-ultra-chat`), benchmarked against fast frontier models on Vercel AI Gateway / direct providers.
   - **High-reasoning / heavy sites (optional Kimi K3.1 Pro role)**: If Kimi K3.1 Pro's finance reasoning (AA Index 47, OfficeQA Pro v2 64.4) is wanted for offline `Mastery Test` / `Real-World Lab` generation or escalated deep explanations, **Moonshot first-party `kimi-k3.1-pro` ($2/$10) or `kimi-k3.1-pro-highspeed` ($4/$20)** is 1.5×–3× cheaper than LithosAI Ultra ($6/$30) and supports official Batch API at 60% discount for offline authoring.
2. **Refactor `agent/ports.py` + `agent/adapters/pydantic_ai_adapter.py` before switching models.**
   - Replace `OpenAIProvider(base_url=...)` with `OpenAICompatibleProvider('lithosai', ...)` (plus explicit `OpenAIModelProfile` setting `openai_chat_streaming_repeats_usage_totals=True`, `openai_chat_thinking_field='reasoning_content'`, `openai_chat_send_back_thinking_parts='field'`, and `supports_json_schema_output=True`), and add `MoonshotAIProvider` (with profile override for `supports_json_schema_output=True` / `supports_forced_tool_choice=True` if first-party Kimi is used).
   - Expand `ReasoningEffort` to include `"none"` and `"max"`, route via Pydantic AI's `thinking` setting (or provider-aware mapping), make `temperature` optional (`None` allowed so fixed-temperature models like first-party Kimi K3.1 Pro don't 400), and decouple `max_tokens` by reasoning mode (never `200`–`1200` when reasoning is on; never omit on Moonshot first-party due to 131k TPM reservation).
3. **Decouple streaming text, `Visual` tool calls, and cacheable prompts in the v2 Tutor architecture.**
   - Switch from `agent.run_stream()` to **`agent.run_stream_events()`** or **`agent.iter()`** so the UI receives tool-call progress and left-pane `Visual` updates immediately (instead of waiting silently through tool calls and `final_result` JSON preamble) and avoids `run_stream()`'s forced `'early'` end strategy.
   - If v2 uses `NativeOutput` or `strict=True` tool schemas for the left-pane `Visual` system, replace untyped `dict[str, Any]` (`WidgetMount.props`, `compute_finance.params`) with discriminated typed Pydantic models so `OpenAIJsonSchemaTransformer(strict=True)` does not silently strip all properties to `{}`.
   - Split static Tutor instructions (`tutor_v2.md` + stable `Visual` schema) from per-turn dynamic state (`context_block`, `recent_widget_events`, `mastery`), placing volatile turn state in the trailing user message to unlock LithosAI's 95–98% and Moonshot's 90–95% prefix-cache discounts.

---

## 8. Primary & Secondary Sources Cited

### Primary Sources
- LithosAI Docs Index & Full Reference: `https://docs.lithosai.com/llms.txt`, `https://docs.lithosai.com/llms-full.txt`
- LithosAI OpenAPI 3.1.0 Spec (`2026-09-17`): `https://docs.lithosai.com/openapi.yaml`
- LithosAI Official Model Docs: `https://docs.lithosai.com/models/deepseek-v4-1-flash.md`, `https://docs.lithosai.com/models/glm-5-3.md`, `https://docs.lithosai.com/models/glm-5-3-flash.md` (and verified 404 on `https://docs.lithosai.com/models/kimi-k3-1-pro.md`)
- LithosAI Official Pricing: `https://www.lithosai.com/pricing`
- Moonshot AI / Kimi K3.1 Pro Official Docs:
  - Quickstart: `https://platform.kimi.ai/docs/guide/kimi-k3-1-pro-quickstart`
  - Models Overview: `https://platform.kimi.ai/docs/models`
  - Pricing: `https://platform.kimi.ai/docs/pricing/chat#k3-series-models`
  - Rate Limits & TPM Reservation: `https://platform.kimi.ai/docs/introduction#rate-limits`, `https://platform.kimi.ai/docs/pricing/limits`
  - Thinking & Preserved Thinking: `https://platform.kimi.ai/docs/guide/use-thinking-models`, `https://platform.kimi.ai/docs/guide/use-reasoning-effort`
  - Structured Output (MFJS / strict `json_schema`): `https://platform.kimi.ai/docs/guide/response_format`
  - Tool Calling & Streaming: `https://platform.kimi.ai/docs/guide/tool-calling-best-practices`, `https://platform.kimi.ai/docs/guide/utilize-the-streaming-output-feature-of-kimi-api`
- Pydantic AI Official Docs & Installed `pydantic-ai-slim==2.80.0` Source:
  - Compatible APIs: `https://pydantic.dev/docs/ai/models/compatible-apis/`
  - Moonshot AI Provider: `https://pydantic.dev/docs/ai/models/moonshotai/` (`pydantic_ai/providers/moonshotai.py`, `pydantic_ai/profiles/moonshotai.py`)
  - Structured Output & Streaming: `https://pydantic.dev/docs/ai/core-concepts/output/` (`pydantic_ai/models/openai/_chat_model.py`, `_chat_streaming.py`, `pydantic_ai/profiles/openai.py`)
  - Unified Thinking: `https://pydantic.dev/docs/ai/capabilities/thinking/`
- Local Repository Files:
  - `agent/ports.py` (lines 16–38, 53–57, 114, 143–163)
  - `agent/adapters/pydantic_ai_adapter.py` (lines 42–84, 240–275)
  - `agent/tutor.py` (lines 49–97, 139, 211, 249–254)
  - `agent/tutor_stream.py` (lines 113–130)
  - `agent/tutor_validation.py` (lines 42–52)
  - `agent/prompts/tutor_v2.md` (lines 10–20)
  - `core/domain/curriculum.py` (lines 143–152)
  - `uv.lock` (`pydantic-ai-slim==2.80.0`)

### Secondary / Independent Corroboration
- Artificial Analysis Provider Benchmarks (Dec 2026): `https://artificialanalysis.ai/models/kimi-k3-1-pro/providers`, `https://artificialanalysis.ai/providers/lithos-ai`, `https://artificialanalysis.ai/models/deepseek-v4-1-flash/providers`
- Live Authenticated LithosAI Console / `GET /v1/models` Probe (2026-12-16): `https://github.com/anomalyco/models.dev/pull/16788`
