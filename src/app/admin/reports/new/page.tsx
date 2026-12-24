import type { Metadata } from "next";
import { NewReportPage } from "@/components/admin/pages/NewReportPage";

export const metadata: Metadata = { title: "New report" };

export default function Page() {
  return <NewReportPage />;
}
