import { proxyToN8n } from "@/lib/tech-update-proxy";

export const dynamic = "force-dynamic";

export async function GET() {
  return proxyToN8n("tech-update-preview", "GET");
}
