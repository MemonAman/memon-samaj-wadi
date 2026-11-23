/**
 * admin/src/pages/ComingSoonPage.tsx
 * Clear indicator for upcoming phase modules in the sidebar.
 */

interface ComingSoonPageProps {
  title: string;
  phase: string;
  description: string;
}

export default function ComingSoonPage({
  title,
  phase,
  description,
}: ComingSoonPageProps) {
  return (
    <div className="card">
      <span className="badge badge-gold">{phase}</span>
      <h2 style={{ marginTop: 12, fontSize: "1.25rem", fontWeight: 700 }}>
        {title}
      </h2>
      <p style={{ marginTop: 8, color: "var(--color-text-secondary)" }}>
        {description}
      </p>
    </div>
  );
}

