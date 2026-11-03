import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

// Google login and email magic links both come back here with a one-time code.
// We swap the code for a login session, then go to the app
// (or back to the page they were trying to open, like a friend's invite link).
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const cookieStore = await cookies();
      const next = cookieStore.get("koudai_next")?.value ?? "/";
      // Only allow paths on our own site.
      const safe = /^\/(?![/\\])/.test(next) ? next : "/";
      const response = NextResponse.redirect(`${origin}${safe}`);
      response.cookies.delete("koudai_next");
      return response;
    }
  }
  return NextResponse.redirect(`${origin}/login?error=1`);
}
