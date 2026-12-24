import type { Metadata } from "next";
import { EditReportPage } from "@/components/admin/pages/EditReportPage";

export const metadata: Metadata = { title: "Edit report" };

export default function Page() {
  return <EditReportPage />;
}
