/**
 * Minimal OpenAI-compatible client. Works with OpenAI, OpenRouter, Groq,
 * Together, vLLM, LM Studio, Ollama and anything else that speaks the
 * /v1/chat/completions shape.
 */

export function chatEndpoint(baseUrl) {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!base) throw new Error("No base URL set");
  if (base.endsWith("/chat/completions")) return base;
  return `${base}/chat/completions`;
}

export function modelsEndpoint(baseUrl) {
  const base = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (base.endsWith("/chat/completions")) return base.replace(/\/chat\/completions$/, "/models");
  return `${base}/models`;
}

export async function chat({
  baseUrl,
  apiKey,
  model,
  messages,
  tools,
  temperature = 0.7,
  maxTokens,
  timeoutMs = 180000,
}) {
  if (!baseUrl) throw new Error("No base URL set. Add one in Settings.");
  if (!apiKey) throw new Error("No API key set. Add one in Settings.");

  const body = { model, messages, temperature };
  if (tools && tools.length) {
    body.tools = tools;
    body.tool_choice = "auto";
  }
  if (maxTokens) body.max_tokens = maxTokens;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(chatEndpoint(baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err.name === "AbortError") throw new Error("The model did not answer in time.");
    throw new Error(`Cannot reach the model endpoint: ${err.message}`);
  }
  clearTimeout(timer);

  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`Model endpoint returned ${res.status}: ${raw.slice(0, 400)}`);
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`Model endpoint returned non-JSON: ${raw.slice(0, 300)}`);
  }
  const message = data.choices?.[0]?.message;
  if (!message) throw new Error(`Model returned no message: ${raw.slice(0, 300)}`);
  return { message, usage: data.usage || null };
}

export async function testConnection({ baseUrl, apiKey }) {
  if (!baseUrl) return { ok: false, message: "Base URL is empty." };
  if (!apiKey) return { ok: false, message: "API key is empty." };
  try {
    const res = await fetch(modelsEndpoint(baseUrl), {
      headers: { authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    if (res.ok) {
      let models = [];
      try {
        models = (JSON.parse(text).data || []).map((m) => m.id).filter(Boolean);
      } catch {
        /* some servers return other shapes */
      }
      return {
        ok: true,
        message: models.length
          ? `Reachable. ${models.length} models available.`
          : "Reachable. The server did not list models.",
        models: models.slice(0, 100),
      };
    }
    return {
      ok: false,
      message: `Reachable, but /models returned ${res.status}. Chat may still work. ${text.slice(0, 200)}`,
    };
  } catch (err) {
    return { ok: false, message: `Cannot reach ${baseUrl}: ${err.message}` };
  }
}
