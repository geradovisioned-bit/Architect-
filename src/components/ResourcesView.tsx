import { useState } from 'react';
import type { ResourceItem } from '../types';

interface Props {
  resources: ResourceItem[];
}

export function ResourcesView({ resources }: Props) {
  const [phaseFilter, setPhaseFilter] = useState<string>('ALL');
  const [onlyUnderrated, setOnlyUnderrated] = useState(false);

  const filtered = resources.filter((r) => {
    if (phaseFilter !== 'ALL' && r.phase !== phaseFilter) return false;
    if (onlyUnderrated && !r.underrated) return false;
    return true;
  });

  const underratedCount = resources.filter((r) => r.underrated).length;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#dce2ea] rounded-lg p-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs text-[#64748b]">Mode 2 · Curated Free Platforms, Official Docs &amp; Labs</p>
            <h1 className="font-display text-3xl font-semibold text-[#0f172a] mt-1">
              Banking Architecture Resources
            </h1>
            <p className="mt-2 text-sm text-[#475569] max-w-[65ch]">
              Every paid subscription item carries a free alternative. Links are displayed as plain reference text so no
              external requests occur while studying offline. Includes {underratedCount} underrated primary sources.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#eef1f5] rounded-md">
              {['ALL', 'PH-1', 'PH-2', 'PH-3', 'PH-4'].map((ph) => (
                <button
                  key={ph}
                  type="button"
                  onClick={() => setPhaseFilter(ph)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    phaseFilter === ph ? 'bg-white text-[#0f172a] shadow-sm' : 'text-[#475569] hover:text-[#0f172a]'
                  }`}
                >
                  {ph === 'ALL' ? 'All Phases' : `Phase ${ph.slice(-1)}`}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setOnlyUnderrated(!onlyUnderrated)}
              className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                onlyUnderrated
                  ? 'bg-[#0b3b66] text-white border-[#0b3b66]'
                  : 'bg-white text-[#475569] border-[#dce2ea] hover:bg-[#f7f8fa]'
              }`}
            >
              Underrated Sources ({underratedCount})
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-[#dce2ea] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#dce2ea] bg-[#f7f8fa] text-xs font-semibold text-[#475569]">
                <th className="py-3 px-5">Source &amp; Reference URL</th>
                <th className="py-3 px-4">Phase / Use</th>
                <th className="py-3 px-4">Why Trustworthy</th>
                <th className="py-3 px-4">Cost / Free Alternative</th>
                <th className="py-3 px-5">Status · Checked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f5]">
              {filtered.map((r) => (
                <tr key={r.id} className="align-top hover:bg-[#f7f8fa] transition-colors">
                  <td className="py-4 px-5 max-w-[300px]">
                    <p className="font-semibold text-[#0f172a]">
                      {r.title}
                      {r.underrated && (
                        <span className="ml-2 text-xs font-normal text-[#0b3b66]">· Underrated</span>
                      )}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[#64748b] break-all">{r.url}</p>
                    <p className="mt-1 text-xs text-[#64748b]">
                      {r.id} · {r.category} · {r.level}
                    </p>
                  </td>
                  <td className="py-4 px-4 max-w-[240px] text-[#475569]">
                    <p className="font-medium text-[#0f172a] mb-0.5">{r.phase}</p>
                    <p className="text-xs leading-relaxed">{r.use}</p>
                  </td>
                  <td className="py-4 px-4 max-w-[230px] text-xs text-[#475569] leading-relaxed">
                    {r.why_trustworthy}
                  </td>
                  <td className="py-4 px-4 max-w-[220px] text-xs">
                    <p className="font-medium text-[#0f172a]">{r.cost}</p>
                    <p className="text-[#047857] mt-1">{r.free_alternative}</p>
                  </td>
                  <td className="py-4 px-5 whitespace-nowrap text-xs">
                    <p className={`font-semibold ${r.status === 'Verified' ? 'text-[#047857]' : 'text-[#b45309]'}`}>
                      {r.status}
                    </p>
                    <p className="font-mono tabular-nums text-[#64748b] mt-1">{r.last_checked}</p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
