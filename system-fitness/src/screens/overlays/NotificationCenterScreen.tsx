import { useState, useEffect } from 'react';
import { AppShell, BottomNav, ScanLines, CornerBrackets } from '../../components';
import { services } from '../../services';
import { useAuthStore } from '../../stores/useAuthStore';
import type { SystemNotification } from '../../domain/types';
import styles from './Overlays.module.css';

export function NotificationCenterScreen() {
  const userId = useAuthStore(s => s.currentUser?.id ?? 'guest');
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);

  useEffect(() => {
    services.systemOverlay.getNotifications(userId).then(setNotifications);
  }, [userId]);

  return (
    <AppShell bottomNav={<BottomNav />}>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets />
        <div className={styles.scrollContent}>
          <p className={styles.sysTag} style={{ color: '#00b8ff' }}>// System alerts</p>
          <h1 className={styles.titleSm}>Notifications</h1>

          <div className={styles.notifList}>
            {notifications.map(n => (
              <div key={n.id}
                className={styles.notifItem}
                style={{
                  borderLeft: `2px solid ${n.accentColor}`,
                  opacity: n.read ? 0.6 : 1,
                  borderColor: n.read ? '#0d2a46' : '#0d2a46',
                }}>
                <div className={styles.notifHeader}>
                  <span className={styles.notifType} style={{ color: n.accentColor }}>
                    {n.title ?? (n.type === 'mission' ? 'Mission update' : n.type === 'fatigue' ? 'Fatigue warning' : n.type.charAt(0).toUpperCase() + n.type.slice(1))}
                  </span>
                  <span className={styles.notifTime}>{n.timestamp}</span>
                </div>
                <p className={styles.notifMessage}
                  style={{ fontStyle: (n.type === 'system' || n.type === 'streak' || n.type === 'fatigue') ? 'italic' : 'normal', color: n.read ? '#091828' : '#7ec8e8' }}>
                  {n.sub ?? n.message}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
