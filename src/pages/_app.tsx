import "@/styles/globals.css";
import type { AppProps } from "next/app";
import { Baloo_2, Barlow_Condensed, Fredoka, Inter } from "next/font/google";

// Downloaded at build time and served with the site, so the game needs no internet at runtime.
// Barlow Condensed: in-game labels and the Hi-vis theme's headings. Baloo 2 and Fredoka: the
// other themes' headings. Inter: body text in every theme.
const barlow = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700", "800"] });
const baloo = Baloo_2({ subsets: ["latin"], weight: ["600", "700", "800"] });
const fredoka = Fredoka({ subsets: ["latin"], weight: ["500", "600", "700"] });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"] });

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      {/* Expose the fonts to globals.css */}
      <style jsx global>{`
        :root {
          --font-barlow: ${barlow.style.fontFamily};
          --font-baloo: ${baloo.style.fontFamily};
          --font-fredoka: ${fredoka.style.fontFamily};
          --font-inter: ${inter.style.fontFamily};
        }
      `}</style>
      <Component {...pageProps} />
    </>
  );
}
