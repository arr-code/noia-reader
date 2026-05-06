# Noia Reader

A personal Chrome extension (Manifest V3) that summarizes any webpage and answers / explains anything on-screen using your own LLM API key. No backend, no analytics — your key and prompts go straight to the provider you choose.

## Features

- **Summarize** the current page into 3–5 bullet points from the toolbar popup. The last summary is cached per URL so closing and reopening the popup keeps the result until you re-summarize.
- **Highlight → Answer / Explain** — select text on a page and a small dark toolbar appears with **N Answer** and **N Explain**. The reply lands in a draggable bubble.
- **Screenshot → Answer / Explain** — a draggable floating **N** button on every page. Click it to capture the visible viewport and ask the model to answer questions in it or explain what is shown. Disabled automatically if the active model can't process images.
- **Multi-provider** support via a single shared client (`llm.js`):
  - Anthropic Claude
  - OpenAI
  - Google Gemini
  - Alibaba Qwen
  - Moonshot Kimi
  - Sumopod (OpenAI-compatible gateway)
  - Custom (any OpenAI-compatible endpoint — paste your base URL)
- **Persistent UI state** — the FAB and result bubble remember their position in `chrome.storage.local` so they stay where you put them across pages and reloads.

## Install

1. Clone or download this directory.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the `noia-reader/` folder.
4. Pin the extension. Click the icon, open settings (gear), paste your API key, choose a provider and model, **Save**.

## Configuration

Open the popup → click the gear:

- **API key** — stored locally via `chrome.storage.local` only.
- **Provider** — choose explicitly (keys like `sk-…` are ambiguous between OpenAI / Qwen / Kimi / Sumopod).
- **Model** — preset list per provider, plus a **Custom…** option for any model id the provider exposes.
- **Base URL** — appears when **Custom (OpenAI-compatible)** is selected. Paste e.g. `https://ai.example.com/v1`. The extension auto-appends `/chat/completions`.

### Vision-capable models

The screenshot FAB is automatically disabled when the chosen model is text-only. The check is heuristic — vision is enabled for:

- All Anthropic Claude models
- All Gemini models
- OpenAI: `gpt-4o*`, `gpt-4.1*`, `gpt-5*`, `gpt-4-turbo`
- Anything containing `claude`, `gemini`, `vl`, `vision`, or `omni`
- Qwen3+ (`qwen3.x` / `qwen3-…`)
- Custom provider (assumed yes — you know what your endpoint serves)

## File layout

```
noia-reader/
├── manifest.json     # MV3 manifest, permissions, content + background scripts
├── popup.html        # Settings + Summarize UI
├── popup.js          # Popup logic — summarize flow, settings, model selection
├── content.js        # Selection toolbar, FAB, result bubble, page extractor
├── background.js     # Service worker — chrome.tabs.captureVisibleTab proxy
├── llm.js            # Shared LLM client — provider config, request shaping
└── icons/            # Extension icons (16 / 48 / 128 px)
```

`llm.js` is loaded by both the popup (`<script src="llm.js">`) and as the first content script in every frame, so the same `NoiaLLM.callLLM(system, content, opts)` API works in both contexts.

## Permissions

| Permission | Why |
|---|---|
| `activeTab`, `scripting` | Run the page extractor / content script when summarizing |
| `storage` | Persist API key, provider, model, FAB / bubble position, last summary |
| `tabs` | `chrome.tabs.captureVisibleTab` for the screenshot FAB |
| `host_permissions: <all_urls>` | Read pages to summarize and call LLM endpoints (Anthropic, OpenAI, Gemini, Qwen, Kimi, Sumopod, custom) from any tab |

The Anthropic call sends the `anthropic-dangerous-direct-browser-access: true` header to opt out of the SDK's browser-key block, which is required for direct fetches from a Chrome extension.

## Privacy

- The API key never leaves your machine except when sent directly to the provider you configured.
- No telemetry, no remote logging, no third-party scripts.
- Page text and screenshots are sent only to the LLM provider you picked, only when you trigger an action.

## Development

Pure vanilla JS, zero dependencies, no build step. Edit any file → reload the extension at `chrome://extensions` → refresh the page.

When iterating on `content.js` or `llm.js`, you must refresh open tabs because content scripts only inject on page load. When iterating on `background.js` or `manifest.json`, click the reload icon on the extension card.

## License

Personal use.
