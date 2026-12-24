import type { Metadata } from "next";
import { PatientsPage } from "@/components/admin/pages/PatientsPage";

export const metadata: Metadata = { title: "Patients" };

export default function Page() {
  return <PatientsPage />;
}
