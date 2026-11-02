import BottomNav from "@/components/BottomNav";

// Every screen inside (tabs) gets the bottom nav.
export default function TabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <main className="px-4 pb-28 pt-6">{children}</main>
      <BottomNav />
    </>
  );
}
