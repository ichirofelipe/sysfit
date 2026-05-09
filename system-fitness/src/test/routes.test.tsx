import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { WelcomeScreen } from '../screens/welcome/WelcomeScreen';
import { HomeScreen } from '../screens/home/HomeScreen';
import { CalibrationActiveScreen } from '../screens/onboarding/CalibrationActiveScreen';

function renderWithRouter(element: React.ReactElement, initialEntry: string) {
  const router = createMemoryRouter(
    [{ path: '*', element }],
    { initialEntries: [initialEntry] },
  );
  return render(<RouterProvider router={router} />);
}

describe('Routes', () => {
  it('renders WelcomeScreen at /welcome', () => {
    renderWithRouter(<WelcomeScreen />, '/welcome');
    expect(screen.getByText(/leveling system/i)).toBeInTheDocument();
  });

  it('renders HomeScreen at /home', () => {
    renderWithRouter(<HomeScreen />, '/home');
    expect(screen.getByText(/INFO SYSTEM LOCKED|Hunter Feed/i)).toBeInTheDocument();
  });

  it('renders CalibrationActiveScreen at /onboarding/calibration/strength', () => {
    const router = createMemoryRouter(
      [{ path: '/onboarding/calibration/:testId', element: <CalibrationActiveScreen /> }],
      { initialEntries: ['/onboarding/calibration/strength'] },
    );
    render(<RouterProvider router={router} />);
    expect(screen.getByText(/strength test/i)).toBeInTheDocument();
  });
});
