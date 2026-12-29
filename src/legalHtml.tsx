import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import Footer from "./components/Footer";
import Nav from "./components/Nav";
import { STATIC_TITLES } from "./lib/usePageTitle";
import { PrivacyPage, TermsPage } from "./pages/LegalPages";

/** Used only while building (vite.config.ts): the privacy and terms pages as plain HTML. */
export const legalHtml = () => Object.fromEntries(([["privacy", <PrivacyPage />], ["terms", <TermsPage />]] as const).map(([path, page]) => [path, {
  title: `${STATIC_TITLES[`/${path}`][0]} | Schools of Branding`,
  body: renderToStaticMarkup(<StaticRouter location={`/${path}`}><Nav /><main>{page}</main><Footer /></StaticRouter>),
}]));
