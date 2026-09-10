import { Component, ReactNode, ErrorInfo } from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  public handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex-1 w-full h-full min-h-[220px] flex flex-col items-center justify-center p-6 text-center bg-[var(--surface-color)] text-[var(--text-color)] rounded-2xl border border-[var(--border-color)]">
          <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold mb-1">
            {this.props.fallbackTitle || 'Панель не загрузилась'}
          </h3>
          <p className="text-sm text-[var(--text-muted)] max-w-sm mb-4">
            {this.props.fallbackMessage || 'Возникла сетевая ошибка или сбой при загрузке компонента.'}
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--accent-color)] text-white text-sm font-medium rounded-xl hover:opacity-90 active:scale-95 transition-all cursor-pointer border-none shadow-sm"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Повторить</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
