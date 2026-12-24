import { Component, type ReactNode } from 'react';

/** A mistake in the page shows a way back instead of a blank screen. Series and scripts are already saved. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { message: string }> {
  state = { message: '' };
  static getDerivedStateFromError(e: Error) { return { message: e.message || 'Unknown error' }; }
  render() {
    if (!this.state.message) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h1>Something went wrong</h1>
        <p>Your series and your script are saved. {this.state.message}</p>
        <button className="primary" onClick={() => location.reload()}>Reload</button>
      </div>
    );
  }
}
