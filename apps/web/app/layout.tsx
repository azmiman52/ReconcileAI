import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "ReconcileAI | Organizations",
  description: "Set up an isolated synthetic settlement workspace.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
