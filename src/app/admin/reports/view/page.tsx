import type { Metadata } from "next";
import { ReportPage } from "@/components/admin/pages/ReportPage";

export const metadata: Metadata = { title: "Report" };

export default function Page() {
  return <ReportPage />;
}
