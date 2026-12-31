import { NextResponse, type NextRequest } from "next/server";

// Private domains expose just the wallet surface. Each dynamic entry point
// checks the Access assertion independently, including direct API requests.
export function middleware(request: NextRequest) {
  const host = request.headers.get("host")?.toLowerCase() ?? "";
  if (!host.endsWith(".copby.money") || host === "stellar.copby.money") return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (path === "/" || path === "/activity" || path === "/api/private-wallet" ||
      path === "/api/stellar/activity" || path.startsWith("/api/wallet-ramp/")) {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  return new NextResponse(null, { status: 404 });
}

export const config = { matcher: ["/((?!_next/|favicon.ico|landing/).*)"] };
