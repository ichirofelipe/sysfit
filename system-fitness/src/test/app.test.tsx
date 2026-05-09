import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { App } from '../app/App';

describe('App', () => {
  it('mounts without crashing', () => {
    // App uses createBrowserRouter, so we render it and check it exists
    const { container } = render(<App />);
    expect(container).toBeTruthy();
  });
});
