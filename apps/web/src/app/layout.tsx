import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "AdaAI", description: "Your AI companion for everyday life." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
