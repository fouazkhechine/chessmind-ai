import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  info: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false, error: null, info: '' };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ChessMind AI Runtime Error:', error, errorInfo);
    this.setState({ info: errorInfo.componentStack ?? '' });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-xl w-full rounded-2xl bg-slate-900 border border-rose-500/40 p-6 space-y-4">
            <h1 className="text-lg font-bold text-rose-300">
              Something went wrong in ChessMind AI
            </h1>
            <pre className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-xs font-mono text-rose-200 overflow-x-auto whitespace-pre-wrap">
              {this.state.error?.message}
              {'\n\n'}
              {this.state.error?.stack}
            </pre>
            {this.state.info && (
              <pre className="rounded-lg bg-slate-950 border border-slate-800 p-3 text-[10px] font-mono text-slate-400 overflow-x-auto max-h-40 whitespace-pre-wrap">
                {this.state.info}
              </pre>
            )}
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
