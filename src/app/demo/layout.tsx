import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DemoModeProvider } from "@/components/demo/DemoModeContext";

export const metadata: Metadata = {
  title: "DueDude — Interactive Demo",
  description:
    "Explore DueDude's PKR expense splitter, live balances, and debt simplification right in your browser.",
};

export default function DemoLayout({ children }: { children: ReactNode }) {
  return <DemoModeProvider>{children}</DemoModeProvider>;
}

