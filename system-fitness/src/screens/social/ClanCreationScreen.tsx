import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../../components';
import { services } from '../../services';
import type { ClanMembership, ClanSummary, Rank } from '../../domain/types';
import { computeSocialUnlocks } from '../../lib/formulas';
import { CLAN_CREATION_COIN_COST } from '../../lib/clanConfig';
import { readProgression } from '../../services/sessionPersistence';
import { readSupabaseStoreState } from '../../services/supabaseStore';
import { useAuthStore } from '../../stores/useAuthStore';
import styles from './Social.module.css';

export function ClanCreationScreen() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [description, setDescription] = useState('');
  const [membership, setMembership] = useState<ClanMembership>('open');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [myClan, setMyClan] = useState<ClanSummary | null>(null);

  const progression = readProgression();
  const rank = (progression.rank ?? 'E') as Rank;
  const owner=useAuthStore(st=>st.currentUser?.id??'guest');
  const [balance,setBalance]=useState<{owner:string;coins:number}|null>(null);
  const [membershipError,setMembershipError]=useState(false);
  const [walletError,setWalletError]=useState(false);
  const [retry,reload]=useState(0);
  const coins=balance?.owner===owner?balance.coins:null;
  useEffect(()=>{
    let active=true;
    void readSupabaseStoreState(owner).then(data=>{
      if(active)setBalance({owner,coins:data.coins});
    },()=>{if(active)setWalletError(true);});
    return ()=>{active=false;};
  },[owner,retry]);
  const socialUnlocks = computeSocialUnlocks(rank);

  useEffect(() => {
    let cancelled = false;
    services.social.getMyClanSummary()
      .then((clan) => {
        if (!cancelled) setMyClan(clan);
      })
      .catch(() => {
        if (!cancelled) setMembershipError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [retry]);

  const handleCreate = async () => {
    if (creating || coins===null) return;

    // Runtime rank check
    if (!socialUnlocks.canCreateClan) {
      setError(`Rank A required to create a clan. Your current rank is ${rank}.`);
      return;
    }

    if (myClan) {
      setError(`You are already in ${myClan.name}. Leave your current clan before creating another.`);
      return;
    }

    if (coins < CLAN_CREATION_COIN_COST) {
      setError(`Insufficient Gold. Clan creation costs ${CLAN_CREATION_COIN_COST} Gold.`);
      return;
    }

    setCreating(true);
    setError('');

    try {
      await services.social.createClan(name, tag, description, membership);
      navigate('/social/my-clan');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create clan.');
      setCreating(false);
    }
  };

  const canCreate = !membershipError && socialUnlocks.canCreateClan
    && !myClan
    && coins!==null && coins >= CLAN_CREATION_COIN_COST
    && name.trim().length > 0
    && tag.trim().length >= 2;

  return (
    <AppShell>
      <div className={styles.screen}>
        <div className={styles.content}>
          <button className={styles.backLink} onClick={() => navigate('/social/clans')}>← Clans</button>
          <p className={styles.sysTag} style={{ color: '#ff3a5c' }}>Premium — create clan</p>
          <h1 className={styles.title}>Create a clan</h1>

          {!socialUnlocks.canCreateClan && (
            <div style={{
              padding: '10px 14px',
              background: '#ff3a5c15',
              border: '0.5px solid #ff3a5c40',
              marginBottom: 14,
              fontSize: 13,
              color: '#ff8a9c',
              lineHeight: 1.6,
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.04em',
            }}>
              Rank A (Apex Hunter) required to create a clan. Your current rank is {rank}.
            </div>
          )}

          {membershipError && <button type="button" onClick={()=>{setMembershipError(false);reload(n=>n+1);}}>Could not verify your clan · Retry</button>}
          {myClan && (
            <div style={{
              padding: '10px 14px',
              background: '#ffc04015',
              border: '0.5px solid #ffc04040',
              marginBottom: 14,
              fontSize: 13,
              color: '#ffc040',
              lineHeight: 1.6,
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.04em',
            }}>
              You are already assigned to {myClan.name}. One hunter can only belong to one clan.
            </div>
          )}

          {coins===null && (walletError?<button type="button" onClick={()=>{setWalletError(false);reload(v=>v+1);}}>Reload Gold balance</button>:<p role="status">Checking Gold balance…</p>)}
          {coins!==null && coins < CLAN_CREATION_COIN_COST && (
            <div style={{
              padding: '10px 14px',
              background: '#ff3a5c15',
              border: '0.5px solid #ff3a5c40',
              marginBottom: 14,
              fontSize: 13,
              color: '#ff8a9c',
              lineHeight: 1.6,
              fontFamily: 'var(--font-mono)',
              letterSpacing: '0.04em',
            }}>
              Clan creation costs {CLAN_CREATION_COIN_COST} Gold. Current balance: {coins}.
            </div>
          )}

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
                <p className={styles.membershipDesc} style={{ color: membership === 'open' ? '#b4c9e6' : '#b4c9e6' }}>Anyone can join</p>
              </div>
              <div className={`${styles.membershipOption} ${membership === 'invite-only' ? styles.membershipOptionActive : ''}`} onClick={() => setMembership('invite-only')}>
                <p className={styles.membershipTitle} style={{ color: membership === 'invite-only' ? '#ff3a5c' : '#091828' }}>Invite only</p>
                <p className={styles.membershipDesc} style={{ color: membership === 'invite-only' ? '#b4c9e6' : '#b4c9e6' }}>Leader approves</p>
              </div>
            </div>
          </div>

          <div className={styles.premiumNote} style={{ display: 'none' }}>
            <p className={styles.premiumNoteTag}>Premium — clan creation</p>
            <p className={styles.premiumNoteText}>Creating a clan is a one-time purchase. Joining any clan is always free.</p>
          </div>

          <div className={styles.premiumNote}>
            <p className={styles.premiumNoteTag}>Clan creation cost</p>
            <p className={styles.premiumNoteText}>
              Creating a clan costs {CLAN_CREATION_COIN_COST} Gold.{coins!==null && coins>=CLAN_CREATION_COIN_COST && ' You’ll have '+(coins-CLAN_CREATION_COIN_COST)+' Gold left.'}
            </p>
          </div>

          {error && (
            <div style={{
              padding: '8px 14px',
              background: '#ff3a5c15',
              border: '0.5px solid #ff3a5c60',
              marginBottom: 12,
              fontSize: 13,
              color: '#ff3a5c',
              fontFamily: 'var(--font-mono)',
            }}>
              {error}
            </div>
          )}

          <button
            className={styles.ctaPremium}
            onClick={handleCreate}
            disabled={!canCreate || creating}
            style={{ opacity: canCreate && !creating ? 1 : 0.5, fontSize: 0 }}
          >
            <span style={{ fontSize: 13 }}>{creating ? 'Creating...' : `Create for ${CLAN_CREATION_COIN_COST} Gold`}</span>
            {creating ? 'Creating...' : 'Create for ₱299'}
            <div className={styles.shimmer} />
          </button>
          <button className={styles.secondaryBtn} onClick={() => navigate(-1)}>Cancel</button>
        </div>
      </div>
    </AppShell>
  );
}
