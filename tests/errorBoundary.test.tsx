import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ErrorBoundary } from '@/components/ErrorBoundary';

function HealthyChild() {
  return <div>Healthy panel</div>;
}

describe('ErrorBoundary', () => {
  it('renders children transparently when no error has occurred', () => {
    const html = renderToStaticMarkup(
      <ErrorBoundary panel label="Tier Board">
        <HealthyChild />
      </ErrorBoundary>
    );
    expect(html).toBe('<div>Healthy panel</div>');
  });

  it('derives error state for fallback rendering', () => {
    const state = ErrorBoundary.getDerivedStateFromError(new Error('Crash in board'));
    expect(state.error?.message).toBe('Crash in board');
  });
});
