import Link from "next/link";

function Icon({ paths }: { paths: string[] }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

const items = [
  { href: "/admin", label: "Tableau de bord", icon: ["M4 13h4v7H4z", "M10 9h4v11h-4z", "M16 4h4v16h-4z"] },
  { href: "/admin/produits", label: "Produits", icon: ["M20 7l-8 8-4-4-5 5", "M16 7h4v4"] },
  { href: "/admin/ventes-flash", label: "Ventes flash", icon: ["M13 2 4 14h7l-1 8 10-12h-7z"] },
  { href: "/admin/codes-promo", label: "Codes promo", icon: ["M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V4h9l8.6 8.6a2 2 0 0 1 0 2.8z", "M7.5 7.5h.01"] },
  { href: "/admin/commandes", label: "Commandes", icon: ["M7 4h7l4 4v12H7z", "M14 4v4h4", "M10 12h5", "M10 16h5"] },
  { href: "/admin/utilisateurs", label: "Utilisateurs", icon: ["M16 21v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M22 21v-1a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"] },
  { href: "/admin/reclamations", label: "Réclamations", icon: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z", "M12 7v3", "M12 13h.01"] },
  { href: "/admin/retours", label: "Retours", icon: ["M3 10h10a4 4 0 0 1 0 8H9", "M7 6 3 10l4 4"] },
  { href: "/admin/ml", label: "IA", icon: ["M12 2a4 4 0 0 0-4 4v1H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2V6a4 4 0 0 0-4-4z", "M9 14h.01", "M15 14h.01", "M9 18h6"] },
];

export default function AdminNav() {
  return (
    <div className="subnav">
      {items.map((item) => (
        <Link key={item.href} href={item.href} className="subnav-link">
          <Icon paths={item.icon} />
          <span>{item.label}</span>
        </Link>
      ))}
    </div>
  );
}
