import { authorizeClient } from "@/lib/white-label/access";

export async function GET(request: Request) {
  const member = await authorizeClient(request.headers.get("host") ?? "", request.headers).catch(() => null);
  return Response.json(member?.view ?? {}, {
    status: member ? 200 : 403, headers: { "Cache-Control": "private, no-store" },
  });
}
