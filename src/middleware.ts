import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Runs before every page: keeps the login session fresh,
// and sends signed-out visitors to /login.
export async function middleware(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const { pathname, search } = request.nextUrl;
  // Pages anyone can open without logging in. /share = read-only shared lists.
  // /share = shared ranking lists, /l/ = shared 清單, /privacy and /terms = policy pages
  // /manifest.webmanifest = install info (icons are image files, already skipped by the matcher below)
  // /opengraph-image = the logo picture shown under pasted links (link previews can't log in)
  const isPublic = ["/login", "/auth", "/share", "/l/", "/privacy", "/terms", "/manifest.webmanifest", "/opengraph-image"].some((p) =>
    pathname.startsWith(p),
  );

  if (!url || !key) {
    // Supabase keys not set yet — show the login page, which explains what to do.
    if (isPublic) return NextResponse.next();
    return NextResponse.redirect(new URL("/login", request.url));
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !isPublic) {
    // Remember where they were going (e.g. a friend's invite link) so login can send them back.
    // It goes in the address too (?next=), because switching from LINE's browser to Safari loses cookies.
    const login = new URL("/login", request.url);
    if (pathname !== "/") login.searchParams.set("next", pathname + search);
    const redirect = NextResponse.redirect(login);
    if (pathname !== "/") {
      redirect.cookies.set("koudai_next", pathname + search, { path: "/", maxAge: 60 * 30, sameSite: "lax" });
    }
    return redirect;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mjs)$).*)"],
};
