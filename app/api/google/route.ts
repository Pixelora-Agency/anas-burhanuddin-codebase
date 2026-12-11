import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export async function GET(_request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const baseUrl = process.env.WEBSITE_URL?.replace(/\/$/, "");

  if (!clientId || !baseUrl) {
    return NextResponse.json(
      { success: false, message: "ENV MISSING" },
      { status: 500 },
    );
  }

  const state = crypto.randomBytes(24).toString("hex");
  const redirectUri = `${baseUrl}/api/google/callback`;
  const isHttps = baseUrl.startsWith("https://");

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("prompt", "select_account");

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set("google_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 10,
  });

  return response;
}
