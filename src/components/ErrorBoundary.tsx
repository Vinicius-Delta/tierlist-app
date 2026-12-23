import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  label?: string;
  panel?: boolean;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Error is rendered in fallback UI; avoid throwing out of boundary
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    const title = this.props.label
      ? `Something went wrong in ${this.props.label}`
      : 'Something went wrong';

    return (
      <div
        role="alert"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 24,
          height: this.props.panel ? '100%' : '100vh',
          background: 'var(--bg-paper, #f6f4ee)',
          color: 'var(--ink, #111111)',
          textAlign: 'center',
        }}
      >
        <h2 style={{ fontSize: 16, fontWeight: 700 }}>{title}</h2>
        <p style={{ fontSize: 12.5, color: 'var(--ink-muted, #5b5850)', maxWidth: 420 }}>
          {this.state.error.message || 'An unexpected rendering error occurred.'}
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn outline" onClick={this.handleReset}>
            Try again
          </button>
          <button type="button" className="btn primary" onClick={this.handleReload}>
            Reload app
          </button>
        </div>
      </div>
    );
  }
}
