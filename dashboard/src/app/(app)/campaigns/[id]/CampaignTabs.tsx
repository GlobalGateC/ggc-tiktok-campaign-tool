import Link from 'next/link'

const TABS = [
  ['', 'Overview'],
  ['/strategy', 'Strategy'],
  ['/scripts', 'Scripts'],
  ['/pictures', 'Pictures'],
  ['/review', 'Review'],
  ['/launch', 'Launch'],
  ['/results', 'Results'],
] as const

export function CampaignTabs({ id, active }: { id: string; active: '' | '/strategy' | '/scripts' | '/pictures' | '/review' | '/launch' | '/results' }) {
  return (
    <nav aria-label="Campaign" className="mt-6 flex gap-6 overflow-x-auto overflow-y-hidden border-b border-rule">
      {TABS.map(([path, label]) => (
        <Link
          key={label}
          href={`/campaigns/${id}${path}`}
          aria-current={active === path ? 'page' : undefined}
          className={`-mb-px whitespace-nowrap border-b-2 pb-3 ${active === path ? 'border-ink font-semibold' : 'border-transparent text-steel hover:text-ink'}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
