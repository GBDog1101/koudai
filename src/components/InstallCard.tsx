"use client";

import { useEffect, useState } from "react";
import { Button, Card } from "@/components/ui";

// 我的 → 加到主畫面: puts the Pokodai icon on the phone's home screen so it opens like an app.
// Hidden when it's already opened from the home screen, and on computers.

type Phone = "ios" | "android" | "inapp" | null;

// Android Chrome hands us this event so we can show its own "install" window from our button.
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function whichPhone(ua: string): Phone {
  // LINE / Instagram / Facebook / Threads browsers can't add to the home screen.
  if (/\bLine\/|Instagram|FBAN|FBAV|FB_IAB|Barcelona|Threads|MicroMessenger/i.test(ua)) return "inapp";
  // iPads report themselves as a Mac, so also check for a touch screen.
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return null;
}

function openedFromHomeScreen() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function InstallCard() {
  const [phone, setPhone] = useState<Phone>(null);
  const [installed, setInstalled] = useState(true); // assume yes until we've checked, so nothing flashes
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    setPhone(whichPhone(navigator.userAgent));
    setInstalled(openedFromHomeScreen());
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || (!phone && !prompt)) return null;

  async function install() {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") setInstalled(true);
    setPrompt(null);
  }

  return (
    <Card className="mt-6 p-6">
      <p className="section-label mb-2">加到主畫面</p>
      <p className="text-sm text-muted">把 Pokodai 放到手機桌面,點一下就打開,像一般 App 一樣全螢幕。</p>

      {prompt ? (
        <Button className="mt-4 w-full" onClick={install}>
          安裝 Pokodai
        </Button>
      ) : phone === "inapp" ? (
        <p className="mt-3 text-sm">請先用 Safari 或 Chrome 打開口袋,才能加到主畫面。</p>
      ) : phone === "ios" ? (
        <ol className="mt-3 list-decimal pl-5 text-sm leading-7">
          <li>用 Safari 打開這一頁</li>
          <li>
            點分享按鈕 <span aria-hidden>⬆︎</span>(在下方工具列,或在「⋯」裡面)
          </li>
          <li>選「加入主畫面」,再按「新增」</li>
        </ol>
      ) : (
        <ol className="mt-3 list-decimal pl-5 text-sm leading-7">
          <li>用 Chrome 打開這一頁</li>
          <li>點右上角的「⋮」</li>
          <li>選「加到主畫面」或「安裝應用程式」</li>
        </ol>
      )}

      {phone === "ios" && (
        <p className="mt-3 text-xs text-muted">從主畫面第一次打開時,需要再用 Google 登入一次。</p>
      )}
    </Card>
  );
}
