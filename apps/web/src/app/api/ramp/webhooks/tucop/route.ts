import { getCloudflareContext } from "@opennextjs/cloudflare";
import { handleRampRequest } from "@/lib/ramp/api";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request: Request) {
  const context = await getCloudflareContext({ async: true }).catch(() => null);
  return handleRampRequest(request, "tucop_webhook", undefined, {
    waitUntil: context?.ctx ? task => context.ctx.waitUntil(task) : undefined,
  });
}
