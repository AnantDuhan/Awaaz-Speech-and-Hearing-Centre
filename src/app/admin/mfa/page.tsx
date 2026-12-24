import type { Metadata } from "next";
import { MfaSetupPage } from "@/components/admin/pages/MfaSetupPage";

export const metadata: Metadata = { title: "Set up multi-factor authentication" };

export default function Page() {
  return <MfaSetupPage />;
}
