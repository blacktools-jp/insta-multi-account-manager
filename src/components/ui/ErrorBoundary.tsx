'use client';
import React from 'react';

interface Props {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="bg-red-50/50 border border-red-200 rounded-xl p-4 text-center">
          <p className="text-red-600 text-sm mb-2">このセクションでエラーが発生しました</p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="text-xs text-red-500 hover:text-red-700 underline"
          >
            再試行
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
