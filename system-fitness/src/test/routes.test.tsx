import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { WelcomeScreen } from '../screens/welcome/WelcomeScreen';
import { Dashboard } from '../screens/home/Dashboard';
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
    expect(screen.getByText(/this is where/i)).toBeInTheDocument();
  });

  it('sends old home links to community and shows a single profile tab', async () => {
    const router=createMemoryRouter([{path:'/home',element:<Dashboard/>},{path:'/feed',element:<HomeScreen/>}],{initialEntries:['/home']});
    render(<RouterProvider router={router}/>);
    expect(await screen.findByRole('link',{name:'Profile'})).toHaveAttribute('href','/profile');
    expect(router.state.location.pathname).toBe('/feed');
    expect(screen.queryByRole('link',{name:'Home'})).toBeNull();
    expect(screen.getByRole('link', { name: 'Community' })).toHaveAttribute('href', '/feed');
    expect(screen.queryByText(/INFO SYSTEM LOCKED/i)).not.toBeInTheDocument();
  });

  it('renders the social feed at /feed', () => {
    renderWithRouter(<HomeScreen />, '/feed');
    expect(screen.getByRole('heading',{name:'Community'})).toBeInTheDocument();
    expect(screen.queryByText(/Hunter duel/i)).toBeNull();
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
