"use client";

// Next.js sends the root not-found page's client code with every route, lessons included. Loading its header and footer
// this way keeps them, tailwind-merge, lucide-react and the course list out of that until a 404 is really shown.
// Both are still in the HTML.

import { lazy, Suspense } from "react";

const Header = lazy(() => import("./SiteHeader").then((m) => ({ default: m.SiteHeader })));
const Footer = lazy(() => import("./SiteFooter").then((m) => ({ default: m.SiteFooter })));

export const SiteHeaderWhenShown = () => <Suspense fallback={null}><Header /></Suspense>;
export const SiteFooterWhenShown = () => <Suspense fallback={null}><Footer /></Suspense>;
