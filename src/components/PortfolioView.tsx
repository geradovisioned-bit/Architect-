import { useEffect, useState } from 'react';
import { Download, FileCode2, FolderArchive } from 'lucide-react';
import type { BootstrapData } from '../types';

interface Props {
  data: BootstrapData;
}

export function PortfolioView({ data }: Props) {
  const [section, setSection] = useState<'portfolio' | 'offline'>('portfolio');
  const [selectedPath, setSelectedPath] = useState<string>('README.md');
  const [fileContent, setFileContent] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const loadFile = async (source: 'portfolio' | 'offline', relPath: string) => {
    setLoading(true);
    setSelectedPath(relPath);
    try {
      const url =
        source === 'portfolio'
          ? `/api/portfolio/file?path=${encodeURIComponent(relPath)}`
          : `/api/offline/file?path=${encodeURIComponent(relPath)}`;
      const resp = await fetch(url);
      const json = await resp.json();
      setFileContent(resp.ok ? json.content : json.error || 'Could not load file.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const defaultFile = section === 'portfolio' ? 'README.md' : 'engine.py';
    void loadFile(section, defaultFile);
  }, [section]);

  const files = section === 'portfolio' ? data.portfolioFiles : data.offlineFiles;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-[#dce2ea] rounded-lg p-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#64748b]">
            Fictional Estate: Nordic Meridian Bank · Zero Cloud Dependencies · Offline Readable Formats
          </p>
          <h1 className="font-display text-3xl font-semibold text-[#0f172a] mt-1">
            Portfolio &amp; Offline Bundle Deliverables
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#eef1f5] rounded-md">
            <button
              type="button"
              onClick={() => setSection('portfolio')}
              className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                section === 'portfolio' ? 'bg-white text-[#0f172a] shadow-sm' : 'text-[#475569]'
              }`}
            >
              Bank Portfolio ({data.portfolioFiles.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('offline')}
              className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                section === 'offline' ? 'bg-white text-[#0f172a] shadow-sm' : 'text-[#475569]'
              }`}
            >
              Python / Bash Bundle ({data.offlineFiles.length})
            </button>
          </div>
          <a
            href="/api/portfolio/export"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Export Portfolio ZIP
          </a>
        </div>
      </section>

      {/* Inline Offline C4 SVG Diagram Preview (safe static visual) */}
      {section === 'portfolio' && (
        <section className="bg-white border border-[#dce2ea] rounded-lg p-5">
          <p className="text-xs font-semibold text-[#475569] mb-3">
            Nordic Meridian Bank — Offline C4 Container &amp; Zone Segmentation Diagram (portfolio/diagrams/nordic-meridian-c4.svg)
          </p>
          <div className="border border-[#eef1f5] rounded overflow-hidden bg-[#f7f8fa]">
            <svg viewBox="0 0 960 320" className="w-full h-auto block" role="img" aria-label="Nordic Meridian Bank C4 zone architecture diagram">
              <rect width="960" height="320" fill="#f7f8fa" />
              <rect x="28" y="34" width="210" height="238" rx="6" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
              <text x="44" y="60" fontSize="11" fontWeight="700" fill="#0b3b66">ZONE 1 · DMZ (10.10.1.0/24)</text>
              <rect x="44" y="80" width="178" height="62" rx="4" fill="#eef1f5" stroke="#94a3b8" />
              <text x="56" y="106" fontSize="13" fontWeight="600" fill="#0f172a">API Edge Gateway</text>
              <text x="56" y="126" fontSize="11" fill="#475569">TLS 1.3 · OAuth 2.1 + PKCE</text>
              <rect x="44" y="158" width="178" height="58" rx="4" fill="#eef1f5" stroke="#94a3b8" />
              <text x="56" y="182" fontSize="13" fontWeight="600" fill="#0f172a">Web / Mobile BFF</text>
              <text x="56" y="200" fontSize="11" fill="#475569">No direct Core DB path</text>
              <text x="44" y="252" fontSize="11" fontWeight="600" fill="#b91c1c">DENY: DMZ → Core:5432</text>

              <rect x="308" y="34" width="250" height="238" rx="6" fill="#ffffff" stroke="#0b3b66" strokeWidth="1.5" />
              <text x="324" y="60" fontSize="11" fontWeight="700" fill="#0b3b66">ZONE 2 · PAYMENTS (10.10.2.0/24)</text>
              <rect x="324" y="80" width="218" height="62" rx="4" fill="#eef1f5" stroke="#94a3b8" />
              <text x="336" y="106" fontSize="13" fontWeight="600" fill="#0f172a">Payment Orchestrator</text>
              <text x="336" y="126" fontSize="11" fill="#475569">ISO 20022 pacs.008 / SHA-256 key</text>
              <rect x="324" y="158" width="218" height="58" rx="4" fill="#eef1f5" stroke="#94a3b8" />
              <text x="336" y="182" fontSize="13" fontWeight="600" fill="#0f172a">Outbox Relay Worker</text>
              <text x="336" y="200" fontSize="11" fill="#475569">FOR UPDATE SKIP LOCKED</text>
              <text x="324" y="252" fontSize="11" fontWeight="600" fill="#047857">ALLOW: mTLS :8443 inbound</text>

              <rect x="628" y="34" width="304" height="238" rx="6" fill="#ffffff" stroke="#0f172a" strokeWidth="1.5" />
              <text x="644" y="60" fontSize="11" fontWeight="700" fill="#0f172a">ZONE 3 · CORE LEDGER (10.10.3.0/24)</text>
              <rect x="644" y="80" width="132" height="72" rx="4" fill="#eef1f5" stroke="#94a3b8" />
              <text x="656" y="106" fontSize="13" fontWeight="600" fill="#0f172a">PG 17 Primary</text>
              <text x="656" y="126" fontSize="11" fill="#475569">Append-only journal</text>
              <rect x="786" y="80" width="130" height="72" rx="4" fill="#eef1f5" stroke="#94a3b8" />
              <text x="798" y="106" fontSize="13" fontWeight="600" fill="#0f172a">Sync Standby</text>
              <text x="798" y="126" fontSize="11" fill="#475569">Quorum + fencing</text>
              <rect x="644" y="168" width="272" height="50" rx="4" fill="#eef1f5" stroke="#94a3b8" />
              <text x="656" y="198" fontSize="12" fontWeight="600" fill="#0f172a">Immutable Audit WORM + Offline Root CA</text>
              <text x="644" y="252" fontSize="11" fontWeight="600" fill="#047857">ALLOW: Pay → Core:5432 only</text>

              <defs>
                <marker id="arr-b" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
                  <path d="M0,0 L0,6 L9,3 z" fill="#0b3b66" />
                </marker>
              </defs>
              <line x1="222" y1="111" x2="322" y2="111" stroke="#0b3b66" strokeWidth="2" markerEnd="url(#arr-b)" />
              <text x="234" y="101" fontSize="10" fontWeight="600" fill="#0b3b66">mTLS :8443</text>
              <line x1="542" y1="111" x2="642" y2="111" stroke="#0b3b66" strokeWidth="2" markerEnd="url(#arr-b)" />
              <text x="556" y="101" fontSize="10" fontWeight="600" fill="#0b3b66">TCP :5432</text>
              <text x="28" y="298" fontSize="11" fill="#64748b">Fictional banking architecture · EU baseline (DORA 2022/2554, BCBS 239, PCI DSS v4.0.1)</text>
            </svg>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-[#dce2ea] rounded-lg divide-y divide-[#eef1f5]">
          <div className="px-5 py-3.5 flex items-center gap-2 text-xs font-semibold text-[#475569]">
            <FolderArchive className="w-4 h-4 text-[#0b3b66]" />
            <span>{section === 'portfolio' ? 'portfolio/' : 'offline_mentor/'}</span>
          </div>
          {files.map((f) => (
            <button
              key={f.relPath}
              type="button"
              onClick={() => loadFile(section, f.relPath)}
              className={`w-full text-left px-5 py-3 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                selectedPath === f.relPath ? 'bg-[#eff6ff] text-[#0b3b66] font-semibold' : 'text-[#334155] hover:bg-[#f7f8fa]'
              }`}
            >
              <span className="inline-flex items-center gap-2 font-mono truncate">
                <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                {f.relPath}
              </span>
              <span className="font-mono tabular-nums text-[#64748b] shrink-0">
                {(f.sizeBytes / 1024).toFixed(1)} KB
              </span>
            </button>
          ))}
        </div>

        <div className="lg:col-span-8 bg-white border border-[#dce2ea] rounded-lg overflow-hidden">
          <div className="px-5 py-3 bg-[#f7f8fa] border-b border-[#dce2ea] flex items-center justify-between">
            <span className="font-mono text-xs font-semibold text-[#0f172a]">{selectedPath}</span>
            <span className="text-[11px] text-[#64748b]">Escaped read-only view</span>
          </div>
          <pre className="p-5 text-xs font-mono leading-relaxed text-[#0f172a] overflow-x-auto max-h-[540px] whitespace-pre">
            {loading ? 'Loading file…' : fileContent}
          </pre>
        </div>
      </div>
    </div>
  );
}
