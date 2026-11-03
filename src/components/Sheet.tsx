"use client";

import type { ReactNode } from "react";

// Bottom sheet over the map (SPEC v2 §2): 26px top corners, grab handle, soft upward shadow.
export default function Sheet({
  children,
  onClose,
  label,
  dim = false,
}: {
  children: ReactNode;
  onClose?: () => void;
  label: string;
  /** Darken the map behind (for sheets that need full attention). */
  dim?: boolean;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end">
      {dim && (
        <div className="pointer-events-auto absolute inset-0 bg-ink/25" onClick={onClose} aria-hidden />
      )}
      <section
        role="dialog"
        aria-label={label}
        className="pointer-events-auto relative max-h-[78%] overflow-y-auto rounded-t-[26px] bg-surface px-5 pb-6 pt-2 shadow-[0_-10px_30px_rgba(30,36,51,0.14)]"
      >
        <div className="sticky top-0 -mx-5 flex justify-center bg-surface pb-2 pt-1">
          <button
            onClick={onClose}
            aria-label="關閉"
            className="flex h-6 w-16 items-center justify-center"
          >
            <span className="h-1 w-10 rounded-full bg-hairline" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
