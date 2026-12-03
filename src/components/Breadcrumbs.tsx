import { Link } from 'react-router-dom'

/** Where this page sits: Home / Tools / Category / Tool. The last item is the current page. */
export default function Breadcrumbs({ items }: { items: [string, string][] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-bone-dim">
        {items.map(([label, to], i) => (
          <li key={to} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true" className="opacity-50">/</span>}
            {i === items.length - 1 ? (
              <span aria-current="page" className="text-bone">{label}</span>
            ) : (
              <Link to={to} className="rounded hover:text-bone hover:underline">{label}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
