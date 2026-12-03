import Link from "next/link";
import { LEGAL_UPDATED } from "@/lib/legal";

// Shared layout for /privacy and /terms: readable on a phone, opens without logging in.
export function LegalDoc({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="px-5 pb-16 pt-8">
      <Link href="/" className="font-serif text-lg font-bold text-muted">
        Pokodai 口袋
      </Link>
      <h1 className="mt-2 font-serif text-2xl font-bold">{title}</h1>
      <p className="mt-1 text-sm text-muted">最後更新:{LEGAL_UPDATED}</p>
      <div className="mt-6 flex flex-col gap-7 text-[15px] leading-7">{children}</div>
      <p className="mt-10 flex gap-4 text-sm text-muted">
        <Link href="/privacy" className="underline">
          隱私權政策
        </Link>
        <Link href="/terms" className="underline">
          服務條款
        </Link>
      </p>
    </main>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 font-serif text-lg font-bold">{title}</h2>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

export function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}
