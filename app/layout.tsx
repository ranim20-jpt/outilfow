import "./globals.css";
import type { Metadata } from "next";
import Header from "./components/Header";

export const metadata: Metadata = {
  title: "OutilFlow — Quincaillerie Bochtiba",
  description: "Plateforme web de vente en gros et au détail, gestion et livraison.",
};

// Appliqué avant le premier rendu pour éviter tout clignotement au chargement.
const themeInitial = `try{var t=localStorage.getItem('outilflow-theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitial }} />
      </head>
      <body>
        <Header />
        <main className="container">{children}</main>
        <footer className="footer">OutilFlow · Quincaillerie Bochtiba · prix en dinars tunisiens (DT), hors TVA</footer>
      </body>
    </html>
  );
}
