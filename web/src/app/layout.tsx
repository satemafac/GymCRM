import type { Metadata, Viewport } from "next";
import { ViewportFit } from "@/components/viewport-fit";
import { Barlow, Barlow_Condensed, Geist_Mono } from "next/font/google";
import "./globals.css";

// Athletic type system (design-system MASTER): Barlow for body/UI, Barlow Condensed
// for display/headings. Barlow isn't variable on Google Fonts, so weights are explicit.
const barlow = Barlow({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Untapped Potential",
  description: "Your training platform — scheduling, coaching, and accountability.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Untapped" },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0d0d0d",
  // Required for env(safe-area-inset-*) to report anything but 0. Without
  // viewport-fit=cover iOS letterboxes the page inside the safe area, the insets read as
  // zero, and the bottom tab bar sits under the home indicator.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${barlow.variable} ${barlowCondensed.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* Assert viewport-fit=cover BEFORE first paint.

            The <meta> is already rendered from the viewport export above, and a React
            component used to re-assert it — but that ran in an effect, i.e. after
            hydration. An installed PWA cold-launches from the service worker's cached
            document, and if that copy predates the tag, iOS letterboxes the page: the tab
            bar paints pinned to the top of a black band, then snaps to the screen edge a
            moment later when the effect fires. "Floating on cold launch, fine afterwards"
            is that gap, and no amount of padding tuning could close it because the layout
            viewport itself was wrong.

            An inline script in <head> runs synchronously during parse, so the viewport is
            right for the first frame regardless of which document version booted the app.
            It is a no-op when the tag is already correct. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var w='width=device-width, initial-scale=1, viewport-fit=cover';var m=document.querySelector('meta[name=viewport]');if(!m){m=document.createElement('meta');m.name='viewport';document.head.appendChild(m);}if(m.content.indexOf('viewport-fit=cover')<0){m.content=w;}}catch(e){}})();`,
          }}
        />
        {/* Cold-launch viewport probe — diagnostic, see /dashboard/viewport-debug.
            Samples geometry at head-parse (before first paint), at load, and after a
            settle delay, so we can see whether the layout viewport is short at launch and
            grows, which is what a "floating" fixed bar would mean. Only the FIRST load of
            an app session is recorded; that's the cold launch we care about. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{
var K='vp-probe';
if(sessionStorage.getItem(K))return;
var store={};
function probe(tag){try{
  var cs=getComputedStyle(document.documentElement);
  var d=document.createElement('div');
  d.style.cssText='position:fixed;bottom:0;left:0;height:0;width:0;padding-bottom:env(safe-area-inset-bottom)';
  document.documentElement.appendChild(d);
  var inset=getComputedStyle(d).paddingBottom;
  d.remove();
  var nav=document.querySelector('nav[aria-label=Main]');
  var r=nav?nav.getBoundingClientRect():null;
  store[tag]={
    innerHeight:window.innerHeight,
    outerHeight:window.outerHeight,
    screenHeight:screen.height,
    visualViewportH:window.visualViewport?Math.round(window.visualViewport.height):null,
    visualViewportTop:window.visualViewport?Math.round(window.visualViewport.offsetTop):null,
    safeAreaBottom:inset,
    metaViewport:(document.querySelector('meta[name=viewport]')||{}).content||null,
    standalone:(window.navigator.standalone===true)||matchMedia('(display-mode: standalone)').matches,
    dpr:window.devicePixelRatio,
    navBottom:r?Math.round(r.bottom):null,
    navGapBelow:r?Math.round(window.innerHeight-r.bottom):null,
    fromServiceWorker:!!(navigator.serviceWorker&&navigator.serviceWorker.controller)
  };
  sessionStorage.setItem(K,JSON.stringify(store));
}catch(e){}}
probe('1-head-parse');
addEventListener('DOMContentLoaded',function(){probe('2-dom-ready')});
addEventListener('load',function(){probe('3-load');setTimeout(function(){probe('4-after-2s')},2000)});
}catch(e){}})();`,
          }}
        />
      </head>
      {/* min-h-dvh, not min-h-full: the dynamic viewport unit tracks the real visible
          height on iOS, where 100% resolves against a layout viewport that can be inset. */}
      <body className="flex min-h-dvh flex-col">
        <ViewportFit />
        {children}
      </body>
    </html>
  );
}
