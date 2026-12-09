import { Component, type ErrorInfo, type ReactNode } from "react";

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Renderer error:", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex h-svh flex-col items-center justify-center gap-3 bg-background p-8 text-center text-foreground">
          <div className="text-sm font-semibold">The interface stopped.</div>
          <pre className="max-w-xl overflow-auto border border-destructive/40 bg-destructive/5 p-3 text-left font-mono text-[11px] text-destructive">
            {this.state.error.message}
          </pre>
          <button
            className="border border-border px-3 py-1.5 text-xs hover:bg-muted"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
