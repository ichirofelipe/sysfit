import {DeleteAccount} from './DeleteAccount';
import { LogoutButton } from '../../components/LogoutButton';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Subpage } from '../../components/Hub/Hub';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { services } from '../../services';
import { readProgression, readTrustBadge } from '../../services/sessionPersistence';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './SettingsScreen.module.css';

export function SettingsScreen() {
  const navigate = useNavigate();
  const user = useAuthStore(state => state.currentUser);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const progress = readProgression();


  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus('');
    try {
      await action();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to complete this action. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  function exportProgress() {
    const { rank, level, xp, stats, streakDays, totalSessionsCompleted, sessionsByType, statHistory,
      sqsHistory, coins, ownedEquipmentItemIds, equippedSkillIds } = progress;
    const snapshot = { exportedAt: new Date().toISOString(), rank, level, xp, stats, streakDays,
      totalSessionsCompleted, sessionsByType, statHistory, sqsHistory, coins, ownedEquipmentItemIds, equippedSkillIds };
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'sysfit-progress.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const sections = [
    { title: 'Account', rows: [
      { label: 'Titles and emotes', value: 'Collection', action: () => navigate('/profile/titles') },
      { label: 'Edit profile', value: user?.name, action: () => navigate('/profile/edit') },
      { label: 'Email password reset link', value: user?.email, action: () => run(async () => {
        if (!user?.email) throw new Error('No email is linked to this account.');
        await services.auth.requestPasswordReset(user.email);
        setStatus('Check your email for the reset link.');
      }) },
    ] },
    { title: 'Privacy', rows: [
      { label: 'Share game stats', value: user?.shareGameStats ? 'On' : 'Off', action: () => run(async () => {
        if (!user) return;
        const shareGameStats = !user.shareGameStats;
        const { error } = await getSupabaseBrowserClient().from('profiles')
          .update({ share_game_stats: shareGameStats }).eq('id', user.id).select('id').single();
        if (error) throw new Error(error.message);
        const active=useAuthStore.getState().currentUser;
        if(active?.id===user.id)useAuthStore.getState().setUser({ ...active, shareGameStats });
      }) },
    ] },
    { title: 'Training and permissions', rows: [
      { label: 'Device permissions', value: readTrustBadge().tier, action: () => navigate('/permissions', { state: { returnTo: '/settings' } }) },
      { label: 'Notifications', value: 'Inbox', action: () => navigate('/notifications',{state:{from:'/settings'}}) },
      { label: 'Hunter Assessment', value: 'Camera', action: () => navigate('/recalibration') },
    ] },
    { title: 'Data and session', rows: [
      { label: 'Download progress history', value: 'JSON', action: exportProgress },
    ] },
  ];

  return (
    <Subpage title="Settings" back="/profile?tab=manage">
      {status && <p role="status">{status}</p>}
      {sections.map(section => (
        <section key={section.title} className={styles.section}>
          <h2 className={styles.sectionLabel}>{section.title}</h2>
          {section.title === 'Privacy' && <p style={{ fontSize: 14, lineHeight: 1.5, marginBottom: 8 }}>
            At Rank D and above, sharing lists your name, avatar, rank, level, XP, stats, streak and trust badge
            for other hunters and includes you in leaderboards. At Rank S and above, the Hall of Fame also shows your average session quality score. Stealth hides this listing. Your shared hunter card includes your latest earned season crest. Posts and messages have separate audiences.
          </p>}
          <div>
            {section.rows.map(row => (
              <button key={row.label} className={styles.row} disabled={busy} onClick={row.action}>
                <span className={styles.rowLabel}>{row.label}</span>
                <span className={styles.rowValue} style={{ maxWidth: '55%', overflowWrap: 'anywhere' }}>{row.value}</span>
                <span className={styles.chevron}>›</span>
              </button>
            ))}
          </div>
          {section.title==='Account' && <LogoutButton/>}
        </section>
      ))}
      <DeleteAccount key={user?.id}/>
    </Subpage>
  );
}
