import "@/styles/globals.css";
import type { AppProps } from "next/app";
import { Barlow_Condensed } from "next/font/google";

// Downloaded at build time and served with the site, so the game needs no internet at runtime
const barlow = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700"] });

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      {/* Expose the font to globals.css, which uses it on <body> */}
      <style jsx global>{`
        :root { --font-barlow: ${barlow.style.fontFamily}; }
      `}</style>
      <Component {...pageProps} />
    </>
  );
}
