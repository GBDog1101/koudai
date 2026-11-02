import Link from "next/link";
import { Card } from "@/components/ui";

// 動態 (Feed) — friends' logs arrive in Phase 3.
export default function FeedPage() {
  return (
    <div>
      <header className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="font-serif text-3xl font-bold">口袋</h1>
          <p className="mt-1 text-sm text-muted">不看陌生人的星星,看朋友的排名</p>
        </div>
        <Link href="/profile" className="flex min-h-11 items-center text-sm font-medium text-muted">
          我的檔案
        </Link>
      </header>
      <Card className="p-6 text-center">
        <p className="font-serif text-lg font-bold">朋友動態即將推出</p>
        <p className="mt-2 text-sm text-muted">先去「記錄」收進第一個地方吧。</p>
        <Link
          href="/log"
          className="mt-5 inline-flex min-h-12 items-center rounded-full bg-ink px-6 text-[15px] font-bold text-white"
        >
          開始記錄
        </Link>
      </Card>
    </div>
  );
}
