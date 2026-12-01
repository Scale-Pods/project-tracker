import { NextRequest } from "next/server";
import { proxyToN8n } from "@/lib/tech-update-proxy";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  return proxyToN8n("tech-update-send", "POST", body);
}
