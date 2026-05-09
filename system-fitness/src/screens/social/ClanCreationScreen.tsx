import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell, BottomNav, ScanLines, CornerBrackets } from '../../components';
import { services } from '../../services';
import type { ClanMembership } from '../../domain/types';
import styles from './Social.module.css';

export function ClanCreationScreen() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [description, setDescription] = useState('');
  const [membership, setMembership] = useState<ClanMembership>('open');

  const handleCreate = async () => {
    await services.social.createClan(name, tag, description, membership);
    navigate('/social/clans');
  };

  return (
    <AppShell bottomNav={<BottomNav />}>
      <div className={styles.screen}>
        <ScanLines />
        <CornerBrackets color="#2a0830" />
        <div className={styles.content}>
          <button className={styles.backLink} onClick={() => navigate('/social/clans')}>← Clans</button>
          <p className={styles.sysTag} style={{ color: '#ff3a5c' }}>// Premium — create clan</p>
          <h1 className={styles.title}>Create a clan</h1>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Clan name</label>
            <input className={styles.formInput} value={name} onChange={e => setName(e.target.value)} placeholder="Iron Republic" style={{ borderColor: '#993556' }} />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Clan tag (3–4 chars)</label>
            <input className={styles.formInput} value={tag} onChange={e => setTag(e.target.value)} placeholder="IR" maxLength={4} />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Description</label>
            <textarea className={styles.formTextarea} value={description} onChange={e => setDescription(e.target.value)} placeholder="A clan for dedicated strength hunters. Rank B+ preferred." />
          </div>

          <div className={styles.formGroup}>
            <label className={styles.formLabel}>Membership type</label>
            <div className={styles.membershipRow}>
              <div className={`${styles.membershipOption} ${membership === 'open' ? styles.membershipOptionActive : ''}`} onClick={() => setMembership('open')}>
                <p className={styles.membershipTitle} style={{ color: membership === 'open' ? '#ff3a5c' : '#091828' }}>Open</p>
                <p className={styles.membershipDesc} style={{ color: membership === 'open' ? '#2a0828' : '#12102a' }}>Anyone can join</p>
              </div>
              <div className={`${styles.membershipOption} ${membership === 'invite-only' ? styles.membershipOptionActive : ''}`} onClick={() => setMembership('invite-only')}>
                <p className={styles.membershipTitle} style={{ color: membership === 'invite-only' ? '#ff3a5c' : '#091828' }}>Invite only</p>
                <p className={styles.membershipDesc} style={{ color: membership === 'invite-only' ? '#2a0828' : '#12102a' }}>Leader approves</p>
              </div>
            </div>
          </div>

          <div className={styles.premiumNote}>
            <p className={styles.premiumNoteTag}>Premium — clan creation</p>
            <p className={styles.premiumNoteText}>Creating a clan is a one-time purchase. Joining any clan is always free.</p>
          </div>

          <button className={styles.ctaPremium} onClick={handleCreate}>
            Create for ₱299
            <div className={styles.shimmer} />
          </button>
          <button className={styles.secondaryBtn} onClick={() => navigate(-1)}>Cancel</button>
        </div>
      </div>
    </AppShell>
  );
}
