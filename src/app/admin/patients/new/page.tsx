import type { Metadata } from "next";
import { PatientFormPage } from "@/components/admin/pages/PatientFormPage";

export const metadata: Metadata = { title: "Register a patient" };

export default function Page() {
  return <PatientFormPage />;
}
