"use client";

import dynamic from "next/dynamic";

// Browser-only: the card reads today's date and whether this visitor has seen it.
const AnniversaryCard = dynamic(() => import("./AnniversaryCard").then((module) => module.AnniversaryCard), {
  ssr: false,
});

export function AnniversaryCardLoader() {
  return <AnniversaryCard />;
}
