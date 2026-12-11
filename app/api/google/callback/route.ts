import { getPrisma } from "@/lib/prisma";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

interface GoogleTokenResponse {
  access_token: string;
  id_token?: string;
}

interface GoogleUserInfo {
  sub: string;
  email: string;
  email_verified: boolean;
  name?: string;
  picture?: string;
}

export async function GET(request: NextRequest) {
  const prisma = getPrisma();
  const baseUrl = process.env.WEBSITE_URL?.replace(/\/$/, "");

  if (!baseUrl) {
    return NextResponse.json(
      { success: false, message: "WEBSITE URL MISSING" },
      { status: 500 },
    );
  }

  const isHttps = baseUrl.startsWith("https://");
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const storedState = request.cookies.get("google_oauth_state")?.value;

  if (!code || !state || !storedState || state !== storedState) {
    return NextResponse.redirect(
      new URL("/login?error=invalid_oauth_state", baseUrl),
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = `${baseUrl}/api/google/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.json(
      { success: false, message: "GOOGLE ENV MISSING" },
      { status: 500 },
    );
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      console.error(
        "GOOGLE TOKEN FAIL",
        tokenRes.status,
        await tokenRes.text(),
      );
      return NextResponse.redirect(
        new URL("/login?error=google_token_failed", baseUrl),
      );
    }

    const tokenData = (await tokenRes.json()) as GoogleTokenResponse;

    const userRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      },
    );

    if (!userRes.ok) {
      console.error(
        "GOOGLE USERINFO FAIL",
        userRes.status,
        await userRes.text(),
      );
      return NextResponse.redirect(
        new URL("/login?error=google_userinfo_failed", baseUrl),
      );
    }

    const googleUser = (await userRes.json()) as GoogleUserInfo;

    if (!googleUser.email || googleUser.email_verified === false) {
      return NextResponse.redirect(
        new URL("/login?error=unverified_email", baseUrl),
      );
    }

    let userData = await prisma.user.findUnique({
      where: { email: googleUser.email },
      select: { id: true },
    });

    if (!userData) {
      const randomPassHash = crypto
        .createHash("sha256")
        .update(crypto.randomBytes(32))
        .digest("hex");
      const name = googleUser.email.replace(/@gmail\.com$/i, "");

      userData = await prisma.user.create({
        data: {
          name,
          photo: "/Placeholder/profile_image.jpeg",
          email: googleUser.email,
          pass: randomPassHash,
        },
        select: { id: true },
      });
    }

    const randStr = crypto.randomBytes(32);
    const sessionId = crypto.createHash("sha256").update(randStr).digest("hex");
    const expires_at = new Date(Date.now() + 7 * 24 * 3600 * 1000);

    await prisma.session.create({
      data: {
        user_id: userData.id,
        hash_token: sessionId,
        expires_at,
      },
    });

    const response = NextResponse.redirect(new URL(baseUrl));
    response.cookies.delete("google_oauth_state");
    response.cookies.set("sessionID", sessionId, {
      httpOnly: true,
      maxAge: 7 * 24 * 3600,
      sameSite: "lax",
      secure: isHttps,
    });

    return response;
  } catch (err) {
    console.error(err);
    return NextResponse.redirect(new URL("/login?error=server_error", baseUrl));
  } finally {
    await prisma.$disconnect();
  }
}
