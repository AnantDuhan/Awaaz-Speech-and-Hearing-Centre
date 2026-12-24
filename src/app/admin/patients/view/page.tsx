import type { Metadata } from "next";
import { PatientPage } from "@/components/admin/pages/PatientPage";

export const metadata: Metadata = { title: "Patient" };

export default function Page() {
  return <PatientPage />;
}
