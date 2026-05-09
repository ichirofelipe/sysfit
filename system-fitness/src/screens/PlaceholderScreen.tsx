import { useNavigate, useLocation } from 'react-router-dom';
import { AppShell, Button, SystemMessage } from '../components';
import styles from './PlaceholderScreen.module.css';

interface PlaceholderScreenProps {
  title: string;
  nextRoute?: string;
  nextLabel?: string;
  systemMessage?: string;
}

export function PlaceholderScreen({
  title,
  nextRoute,
  nextLabel = '→ Next',
  systemMessage,
}: PlaceholderScreenProps) {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <AppShell>
      <div className={styles.screen}>
        <h1 className={styles.heading}>{title}</h1>
        <span className={styles.route}>{location.pathname}</span>
        {systemMessage && (
          <SystemMessage tag="System">{systemMessage}</SystemMessage>
        )}
        {nextRoute && (
          <div className={styles.navBtn}>
            <Button onClick={() => navigate(nextRoute)}>{nextLabel}</Button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
