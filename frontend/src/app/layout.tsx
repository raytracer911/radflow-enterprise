import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import PwaInitializer from "./components/PwaInitializer";
import NotificationPrompt from "./components/NotificationPrompt";
import { ThemeProvider } from "@/context/ThemeContext";
import { DialogProvider } from "@/context/DialogContext";
import { DemoModeProvider } from "@/context/DemoModeContext";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RadFlow Enterprise",
  description: "Clinical Operations & Smart Assignment Platform",
  manifest: "/manifest.json",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider>
          <DemoModeProvider>
            <DialogProvider>
              {children}
              <PwaInitializer />
              <NotificationPrompt />
            </DialogProvider>
          </DemoModeProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
