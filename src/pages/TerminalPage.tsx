import { useEffect, useRef, useState } from 'react';
import { Loader2, Plus, Terminal, Trash2, X } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';
import { useBotStation } from '../stores/useBotStationStore';
import { surface } from '../styles/theme';

const QUICK_CMDS = ['pm2 list', 'uptime', 'free -h', 'df -h', 'ls -la', 'uname -a'];

export function TerminalPage() {
  const {
    terminalTabs,
    activeTerminalTabId,
    setActiveTerminalTabId,
    addTerminalTab,
    closeTerminalTab,
    runTerminalCommand,
    activeServer,
    sessionIds,
    setRoute,
    settings,
  } = useBotStation();

  const isId = settings.language === 'id';
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [histIdx, setHistIdx] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeTab = terminalTabs.find((t) => t.id === activeTerminalTabId) ?? terminalTabs[0];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [Array.isArray(activeTab?.entries) ? activeTab.entries.length : 0]);

  if (!activeServer) {
    return (
      <EmptyState
        icon={Terminal}
        title={isId ? 'Belum ada server VPS' : 'No VPS server configured'}
        description={
          isId
            ? 'Tambahkan dan hubungkan server VPS untuk menjalankan perintah SSH asli langsung di browser.'
            : 'Add and connect a VPS server to execute real SSH commands directly.'
        }
        actionLabel={isId ? 'Buka Servers' : 'Go to Servers'}
        onAction={() => setRoute('servers')}
      />
    );
  }

  if (!activeTab) {
    return (
      <EmptyState
        icon={Terminal}
        title={isId ? 'Belum ada tab terminal' : 'No terminal tabs open'}
        description={
          isId
            ? `Buka tab SSH baru untuk ${activeServer.name}.`
            : `Open a new SSH terminal tab for ${activeServer.name}.`
        }
        actionLabel={isId ? 'Buka Terminal' : 'New Tab'}
        onAction={() => addTerminalTab(activeServer.id)}
      />
    );
  }

  const isConnected = Boolean(sessionIds[activeTab.serverId]);

  const submitCommand = async (cmd: string) => {
    if (running) return;
    setRunning(true);
    setInput('');
    setHistIdx(null);
    await runTerminalCommand(activeTab.id, cmd);
    setRunning(false);
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void submitCommand(input);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const hist = activeTab.history;
      if (hist.length === 0) return;
      const next = histIdx === null ? hist.length - 1 : Math.max(0, histIdx - 1);
      setHistIdx(next);
      setInput(hist[next]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const hist = activeTab.history;
      if (histIdx === null) return;
      if (histIdx >= hist.length - 1) {
        setHistIdx(null);
        setInput('');
      } else {
        const next = histIdx + 1;
        setHistIdx(next);
        setInput(hist[next]);
      }
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      void submitCommand('clear');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-100">
            Integrated SSH Terminal
          </h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {isConnected
              ? isId
                ? `Sesi SSH aktif ke ${activeTab.title}. Perintah dijalankan langsung di VPS.`
                : `Live SSH session on ${activeTab.title}. Commands execute directly on your VPS.`
              : isId
              ? 'Belum terhubung ke SSH. Hubungkan server di menu Server terlebih dahulu.'
              : 'Disconnected. Connect your server on the Servers page first.'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={() => void submitCommand('clear')} className={surface.btnSecondary}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
          <button onClick={() => addTerminalTab(activeServer?.id)} className={surface.btnPrimary}>
            <Plus className="h-4 w-4" />
            <span>New Tab</span>
          </button>
        </div>
      </div>

      {/* Quick Commands */}
      <div className="flex flex-wrap items-center gap-1.5">
        {QUICK_CMDS.map((cmd) => (
          <button
            key={cmd}
            disabled={running}
            onClick={() => void submitCommand(cmd)}
            className="rounded-md border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111114] px-2.5 py-1 font-mono text-xs text-zinc-600 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-[#bef264]/60 transition-colors disabled:opacity-40"
          >
            {cmd}
          </button>
        ))}
      </div>

      {/* Terminal Frame */}
      <div className="overflow-hidden rounded-xl border border-zinc-800 bg-[#09090b] text-zinc-100 shadow-sm">
        <div className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.07] bg-[#111114] px-2 pt-2">
          {terminalTabs.map((tab) => {
            const selected = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                className={`group flex items-center gap-2 rounded-t-lg px-3 py-1.5 text-xs font-mono transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'bg-[#09090b] text-zinc-100 border-x border-t border-white/[0.07]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <button onClick={() => setActiveTerminalTabId(tab.id)}>{tab.title}</button>
                {terminalTabs.length > 1 && (
                  <button
                    onClick={() => closeTerminalTab(tab.id)}
                    aria-label={`Close ${tab.title}`}
                    className="rounded p-0.5 text-zinc-500 hover:bg-white/[0.08] hover:text-zinc-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div
          ref={scrollRef}
          onClick={() => inputRef.current?.focus()}
          className={`h-[440px] overflow-y-auto p-4 font-mono leading-relaxed cursor-text ${
            settings.terminalWordWrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre overflow-x-auto'
          }`}
          style={{ fontSize: `${settings.terminalFontSize}px` }}
        >
          {(Array.isArray(activeTab.entries) ? activeTab.entries : []).map((entry) => (
            <div
              key={entry.id}
              className={`mb-1.5 ${
                entry.type === 'command'
                  ? 'text-[#bef264] font-medium'
                  : entry.type === 'stderr'
                  ? 'text-red-400'
                  : entry.type === 'system'
                  ? 'text-zinc-400'
                  : 'text-zinc-200'
              }`}
            >
              {entry.text}
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2 border-t border-white/[0.07] bg-[#111114] px-4 py-3 font-mono text-sm">
          {running && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#bef264] shrink-0" />}
          <span className="shrink-0 text-[#bef264] select-none text-xs">{activeTab.cwd} $</span>
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={running}
            placeholder={
              isConnected
                ? isId ? 'Ketik perintah bash VPS...' : 'Type a bash command...'
                : isId ? 'Hubungkan server SSH terlebih dahulu...' : 'Connect an SSH server first...'
            }
            autoFocus
            spellCheck={false}
            autoComplete="off"
            className="w-full bg-transparent text-zinc-100 placeholder:text-zinc-600 focus:outline-none disabled:opacity-50"
            style={{ fontSize: `${settings.terminalFontSize}px` }}
          />
        </div>
      </div>
    </div>
  );
}
