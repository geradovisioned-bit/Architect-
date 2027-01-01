import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { ApprenticeshipView } from './components/ApprenticeshipView';
import { BeltsView } from './components/BeltsView';
import { BlueprintView } from './components/BlueprintView';
import { LearnView } from './components/LearnView';
import { PortfolioView } from './components/PortfolioView';
import { PracticeView } from './components/PracticeView';
import { ResourcesView } from './components/ResourcesView';
import { StatusDrawer } from './components/StatusDrawer';
import type { BootstrapData } from './types';

type ActiveRoute = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 'learn' | 'portfolio';

export default function App() {
  const [data, setData] = useState<BootstrapData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<ActiveRoute>(1);
  const [statusOpen, setStatusOpen] = useState(false);
  const [commandInput, setCommandInput] = useState('');
  const [commandFeedback, setCommandFeedback] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    try {
      const resp = await fetch('/api/bootstrap');
      if (!resp.ok) throw new Error(`Server returned HTTP ${resp.status}`);
      const json = (await resp.json()) as BootstrapData;
      setData(json);
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unable to reach local mentor server.');
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const handleToggleApproval = async (approved: boolean) => {
    const resp = await fetch('/api/blueprint/approval', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approved }),
    });
    if (resp.ok) {
      await loadBootstrap();
      if (!approved && typeof route === 'number' && route >= 2) {
        setRoute(1);
      }
    }
  };

  const handleCommand = (e: FormEvent) => {
    e.preventDefault();
    const raw = commandInput.trim().toUpperCase();
    setCommandFeedback(null);
    if (!raw) return;
    if (raw === 'STATUS') {
      setStatusOpen(true);
      setCommandInput('');
      return;
    }
    if (raw === 'LEARN') {
      setRoute('learn');
      setCommandInput('');
      return;
    }
    if (raw === 'PORTFOLIO') {
      setRoute('portfolio');
      setCommandInput('');
      return;
    }
    const m = raw.match(/^MODE:\s*([1-7])$/);
    if (m) {
      const target = Number(m[1]) as 1 | 2 | 3 | 4 | 5 | 6 | 7;
      setRoute(target);
      setCommandInput('');
      return;
    }
    setCommandFeedback('Commands: MODE: 1–7, LEARN, PORTFOLIO, or STATUS');
  };

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#f7f8fa]">
        <div className="max-w-md bg-white border border-[#fecaca] rounded-lg p-6 space-y-2">
          <h1 className="font-display text-xl font-semibold text-[#991b1b]">Startup Error</h1>
          <p className="text-sm text-[#475569]">{error}</p>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#f7f8fa] text-sm text-[#475569]">
        Loading offline curriculum &amp; SQLite state…
      </div>
    );
  }

  const isLockedMode = typeof route === 'number' && route >= 2 && !data.blueprintApproved;

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f8fa] text-[#0f172a]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-[#dce2ea] sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setRoute(1)}
            className="font-display text-xl font-semibold tracking-tight text-[#0f172a] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Meridian Mentor
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475569]">
            {[
              { label: 'Blueprint', target: 1 as ActiveRoute },
              { label: 'Learn', target: 'learn' as ActiveRoute },
              { label: 'Belts', target: 3 as ActiveRoute },
              { label: 'Apprenticeship', target: 4 as ActiveRoute },
              { label: 'Practice', target: 5 as ActiveRoute },
              { label: 'Portfolio', target: 'portfolio' as ActiveRoute },
            ].map((item) => {
              const active =
                route === item.target || (item.target === 5 && (route === 5 || route === 6 || route === 7));
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => setRoute(item.target)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#0b3b66] text-[#0f172a]'
                      : 'border-transparent hover:text-[#0f172a]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setStatusOpen(true)}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0b3b66] rounded-md hover:bg-[#082d4f] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Status
          </button>
        </div>
      </header>

      {/* Secondary Mode Bar + MODE: n Command Input */}
      <div className="bg-white border-b border-[#eef1f5]">
        <div className="max-w-[1280px] mx-auto px-6 py-2.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {([1, 2, 3, 4, 5, 6, 7] as const).map((m) => {
              const labels: Record<number, string> = {
                1: '1. Blueprint',
                2: '2. Resources',
                3: '3. Belts',
                4: '4. 30-Day',
                5: '5. RPG',
                6: '6. Socratic',
                7: '7. Skills',
              };
              const locked = m >= 2 && !data.blueprintApproved;
              const active = route === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setRoute(m)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#0b3b66] text-white font-medium'
                      : locked
                        ? 'text-[#94a3b8] hover:bg-[#f7f8fa]'
                        : 'text-[#475569] hover:bg-[#eef1f5]'
                  }`}
                >
                  {locked && <Lock className="w-3 h-3" />}
                  {labels[m]}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setRoute('learn')}
              className={`md:hidden inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                route === 'learn'
                  ? 'bg-[#0b3b66] text-white font-medium'
                  : 'text-[#475569] hover:bg-[#eef1f5]'
              }`}
            >
              Learn
            </button>
            <button
              type="button"
              onClick={() => setRoute('portfolio')}
              className={`md:hidden inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                route === 'portfolio'
                  ? 'bg-[#0b3b66] text-white font-medium'
                  : 'text-[#475569] hover:bg-[#eef1f5]'
              }`}
            >
              Portfolio
            </button>
          </div>

          <form onSubmit={handleCommand} className="flex items-center gap-2">
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder="MODE: 1–7 or STATUS"
              aria-label="Mode command input"
              className="w-40 px-2.5 py-1 text-xs font-mono bg-[#f7f8fa] border border-[#dce2ea] rounded text-[#0f172a]"
            />
            <button
              type="submit"
              className="px-2.5 py-1 text-xs font-medium text-[#0f172a] border border-[#dce2ea] rounded hover:bg-[#f7f8fa] cursor-pointer whitespace-nowrap"
            >
              Run
            </button>
            {commandFeedback && <span className="text-[11px] text-[#b91c1c]">{commandFeedback}</span>}
          </form>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-8">
        {isLockedMode ? (
          <div className="max-w-xl mx-auto mt-10 bg-white border border-[#dce2ea] rounded-lg p-8 text-center space-y-4">
            <Lock className="w-8 h-8 text-[#b91c1c] mx-auto" />
            <h1 className="font-display text-2xl font-semibold text-[#0f172a]">
              Mode {route} Is Locked
            </h1>
            <p className="text-sm text-[#475569] leading-relaxed">
              Per your architecture rules, Modes 2–7 stay blocked until you review and approve the 12-month EU
              banking roadmap in Mode 1.
            </p>
            <button
              type="button"
              onClick={() => setRoute(1)}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#0b3b66] rounded hover:bg-[#082d4f] cursor-pointer"
            >
              Open Mode 1: Blueprint
            </button>
          </div>
        ) : route === 1 ? (
          <BlueprintView
            data={data}
            onToggleApproval={handleToggleApproval}
            onJumpToMode={(m) => setRoute(m as ActiveRoute)}
          />
        ) : route === 2 ? (
          <ResourcesView resources={data.curriculum.resources.resources} />
        ) : route === 3 ? (
          <BeltsView data={data} onRefresh={loadBootstrap} />
        ) : route === 4 ? (
          <ApprenticeshipView data={data} onRefresh={loadBootstrap} />
        ) : route === 5 || route === 6 || route === 7 ? (
          <PracticeView
            activeMode={route}
            data={data}
            onRefresh={loadBootstrap}
            onSwitchMode={(m) => setRoute(m)}
          />
        ) : route === 'learn' ? (
          <LearnView />
        ) : (
          <PortfolioView data={data} />
        )}
      </main>

      <footer className="border-t border-[#dce2ea] bg-white py-5 px-6 mt-auto">
        <div className="max-w-[1280px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748b]">
          <span>Meridian Mentor · Offline Banking Enterprise Architect Curriculum</span>
          <span>Fictional data only · Zero remote calls · Local SQLite persistence</span>
        </div>
      </footer>

      <StatusDrawer
        open={statusOpen}
        onClose={() => setStatusOpen(false)}
        data={data}
        onRefresh={loadBootstrap}
      />
    </div>
  );
}
