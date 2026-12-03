import { CONTACT_EMAIL } from "@/lib/legal";

// L4: public share pages are opened by people who may have no account, so 檢舉 there is an email
// to the team with the page address already filled in.
export function ReportPageLink({ path }: { path: string }) {
  const url = `https://koudai-zeta.vercel.app${path}`;
  const href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("檢舉 Pokodai 頁面")}&body=${encodeURIComponent(
    `頁面:${url}\n原因:\n`,
  )}`;
  return (
    <p className="mt-6 text-center text-xs text-muted">
      <a href={href} className="underline">
        檢舉這個頁面
      </a>
    </p>
  );
}
