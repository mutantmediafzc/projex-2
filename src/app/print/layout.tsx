import { Geist } from "next/font/google";
import "../portal/[token]/portal-theme.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });

/** Cream's PDFs: the client portal's documents, printed from Cream (team only). */
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${geist.variable} portal-theme`}>{children}</div>;
}
