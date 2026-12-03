import BottomNav from "@/components/BottomNav";

// Every screen inside (tabs) gets the bottom nav.
export default function TabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main className="px-4 pb-[calc(7.5rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))]">{children}</main>
      <BottomNav />
    </>
  );
}
