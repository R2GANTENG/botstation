import React from 'react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  private handleReset = () => {
    try {
      localStorage.removeItem('botstation_workspace_v1');
    } catch {
      // Ignore restricted storage environments
    }
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b1120] p-6 text-slate-100">
        <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#111827] p-6 shadow-xl">
          <h1 className="text-base font-semibold text-slate-100">
            EstebanZX encountered a rendering error
          </h1>
          <p className="mt-2 font-mono text-xs text-red-400 break-words">
            {this.state.error.message || 'Unknown runtime error'}
          </p>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            Reloading or resetting saved browser preview state usually resolves this immediately.
          </p>
          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              onClick={() => window.location.reload()}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Reload Page
            </button>
            <button
              onClick={this.handleReset}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              Reset &amp; Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
