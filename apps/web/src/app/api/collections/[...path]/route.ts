import { handleCollectionRequest } from "@/lib/collections/api";
export const dynamic = "force-dynamic";
async function handle(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  return handleCollectionRequest(request, (await params).path);
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
