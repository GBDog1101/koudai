// L4 檢舉: send a report. The database looks up the reported content itself (report_content in 0015).
import type { SupabaseClient } from "@supabase/supabase-js";

export type ReportKind = "visit" | "comment" | "question" | "answer" | "profile";

export const REPORT_REASONS = [
  { id: "fake", label: "不實或惡意的評價" },
  { id: "harassment", label: "騷擾、仇恨或霸凌" },
  { id: "privacy", label: "未經同意的個人資料或照片" },
  { id: "copyright", label: "不是他自己的照片／侵權" },
  { id: "sexual_violent", label: "色情或暴力" },
  { id: "other", label: "其他" },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]["id"];

/** "ok" when sent, "already" if you reported this before. Throws on anything else. */
export async function sendReport(
  supabase: SupabaseClient,
  kind: ReportKind,
  targetId: string,
  reason: ReportReason,
  details: string,
): Promise<"ok" | "already"> {
  const { data, error } = await supabase.rpc("report_content", {
    p_kind: kind,
    p_target: targetId,
    p_reason: reason,
    p_details: details.trim() || null,
  });
  if (error) throw new Error(error.message);
  return data === "already" ? "already" : "ok";
}
