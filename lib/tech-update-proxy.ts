import { NextResponse } from "next/server";

/**
 * Proxies Tech Delivery Update requests to n8n using server-side .env variables
 * so webhook URLs and secrets are never exposed to the browser.
 */
export async function proxyToN8n(
  endpoint: "tech-update-preview" | "tech-update-save" | "tech-update-send",
  method: "GET" | "POST",
  body?: unknown,
) {
  const baseUrl = process.env.N8N_WEBHOOK_BASE_URL?.replace(/\/+$/, "");
  if (!baseUrl) {
    return NextResponse.json(
      { error: "N8N_WEBHOOK_BASE_URL is not configured in environment variables." },
      { status: 500 },
    );
  }

  const headers: Record<string, string> = {};
  if (method === "POST") {
    headers["Content-Type"] = "application/json";
  }
  if (process.env.N8N_WEBHOOK_SECRET) {
    headers["x-webhook-secret"] = process.env.N8N_WEBHOOK_SECRET;
  }

  const res = await fetch(`${baseUrl}/${endpoint}`, {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
    cache: "no-store",
  });

  const text = await res.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  return NextResponse.json(data, { status: res.status });
}
