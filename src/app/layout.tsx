import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CV to job matches | PhysicianX",
  description: "Upload your CV, check your profile and see which roles fit you.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark antialiased">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  );
}
