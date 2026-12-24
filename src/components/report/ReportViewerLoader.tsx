"use client";

import dynamic from "next/dynamic";
import type { ReportData } from "@/lib/renderReport";

// Drawn on a <canvas>, so only in the browser.
const ReportViewer = dynamic(() => import("./ReportViewer").then((module) => module.ReportViewer), {
  ssr: false,
  loading: () => <p>Drawing the report…</p>,
});

export function ReportViewerLoader({ data }: { data: ReportData }) {
  return <ReportViewer data={data} />;
}
