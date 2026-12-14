import Head from "next/head";
import dynamic from "next/dynamic";

// Phaser touches `window`, so the game must never render on the server
const AppWithoutSSR = dynamic(() => import("@/App"), { ssr: false });

export default function Home() {
    return (
        <>
            <Head>
                <title>SafeCall</title>
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <link rel="icon" href="/favicon.png" />
            </Head>
            <main>
                <AppWithoutSSR />
            </main>
        </>
    );
}
