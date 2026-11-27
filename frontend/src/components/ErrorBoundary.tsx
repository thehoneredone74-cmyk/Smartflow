import { Component, type ErrorInfo, type ReactNode } from "react";
import { Logo } from "@/components/Logo";

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled application error", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface px-6">
        <div className="w-full max-w-md rounded-2xl border border-line bg-white p-8 text-center shadow-card">
          <div className="flex justify-center">
            <Logo />
          </div>
          <h1 className="mt-6 text-lg font-semibold tracking-tight text-slate-900">Something unexpected happened</h1>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
            The interface hit an error it could not recover from. Your queue data is safe — reloading usually resolves
            this.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex h-10 items-center justify-center rounded-xl bg-ink-900 px-5 text-sm font-semibold text-white transition hover:bg-ink-800"
          >
            Reload SmartFlow
          </button>
          <p className="mt-4 font-mono text-[11.5px] text-slate-400">{this.state.error.message}</p>
        </div>
      </div>
    );
  }
}
