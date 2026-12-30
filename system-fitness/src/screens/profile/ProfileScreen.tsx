import { ProfilePosts } from '../home/ProfilePosts';
import { RankCore } from '../home/Dashboard';
import { exams } from '../../lib/hunterArt';
import { RankBadgeImg } from '../../components/RankBadgeImg/RankBadgeImg';
import {HunterPath} from '../profile/HunterPath';
import {computeSocialUnlocks} from '../../lib/formulas';
import { LogoutButton } from '../../components/LogoutButton';
import { ArenaActivity, HunterStats, ProfileLinks } from './HunterOverview';
import { BlockedHunters } from '../../components/Moderation';
import { getSupabaseBrowserClient } from '../../lib/supabase';
import { useEffect, useState } from 'react';
import { Hub } from '../../components/Hub/Hub';
import { Share2, ShoppingBag, Pencil, Settings, ShieldCheck, Users, UserRound, RefreshCw } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { SocialSheet } from '../../components';
import { HunterBanner } from './HunterBanner';
import d from '../home/Dashboard.module.css';
import type { ClanSummary, HunterProfileCard, Rank, RankState } from '../../domain/types';
import { EMPTY_SOCIAL_DATA, type ProfileSocialData, type SocialTab } from '../../lib/socialTypes';
import { History } from '../arena/Arena';
import { useRecord } from '../arena/useRecord';
import a from '../arena/Arena.module.css';
import { services } from '../../services';
import { readDisplayName, readProgression } from '../../services/sessionPersistence';
import { readProfileSocialData } from '../../services/supabaseSocialGraph';
import { useAuthStore } from '../../stores/useAuthStore';
import { SKILL_CAPACITY } from '../../lib/mechanicalSkills';
import styles from './ProfileScreen.module.css';
import banner from './HunterBanner.module.css';

function LoadingBanner(){
  return <div className={banner.hero+' '+styles.loadingBanner} role="status">
    <UserRound aria-hidden className={styles.outline} strokeWidth={1.2}/>
    <div className={styles.lines} aria-hidden><i/><i/><i/></div>
    <span>Loading hunter profile…</span>
  </div>;
}

export function ProfileScreen() {
  const currentUser = useAuthStore((state) => state.currentUser);
  return <ProfileContent key={currentUser?.id} userId={currentUser?.id??'guest'} sharing={!!currentUser?.shareGameStats}/>;
}

function ProfileContent({userId,sharing}:{userId:string;sharing:boolean}) {
  const navigate = useNavigate();
  const [params,setParams]=useSearchParams();
  const view=params.get('tab');
  const tab=view==='record' || view==='posts' || view==='manage'?view:'overview';

  const [changing,setChanging]=useState(false);
  const [notice,setNotice]=useState('');
  const [profileError,setProfileError]=useState(false);
  const [attempt,retry]=useState(0);
  const [profile, setProfile] = useState<HunterProfileCard | null>(null);
  const [rankState, setRankState] = useState<RankState | null>(null);
  const {record,error,reload}=useRecord();
  const [socialSheet, setSocialSheet] = useState<SocialTab | null>(null);
  const [socialData, setSocialData] = useState<ProfileSocialData>(EMPTY_SOCIAL_DATA);
  const [userClan, setUserClan] = useState<ClanSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Keep account recovery reachable if the network request never settles.
    const timeout=window.setTimeout(()=>setProfileError(true),12000);

    Promise.all([
      services.progression.getHunterProfile(userId),
      services.progression.getRankState(userId),
    ]).then(([nextProfile, nextRankState]) => {
      if (cancelled) return;
      setProfile(nextProfile);
      setRankState(nextRankState);
    }).catch(()=>{ if(!cancelled)setProfileError(true); })
      .finally(()=>window.clearTimeout(timeout));

    readProfileSocialData(userId, userId)
      .then((nextSocialData) => {
        if (!cancelled) setSocialData(nextSocialData);
      })
      .catch(() => {
        if (!cancelled) setSocialData(EMPTY_SOCIAL_DATA);
      });

    services.social.getMyClanSummary()
      .then((clan) => {
        if (!cancelled) setUserClan(clan);
      })
      .catch(() => {
        // Hide the clan card if clan lookup fails.
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [userId,attempt]);

  const progression = readProgression();
  const displayTitle = [progression.equippedTitleModifier, rankState?.title ?? 'Unranked Hunter'].filter(Boolean).join(' ');
  const rank = (profile?.rank ?? progression.rank ?? 'E') as Rank;
  const stats=record?.stats;
  const promotions=stats?.promotions??[];
  const checked=promotions.includes(rank);
  if (!profile && profileError) {
    return (
      <Hub>
        <section className={a.card+' '+styles.unavailable}>
          <h1 role="alert">Couldn’t load your profile</h1>
          <p>Check your connection and try again.</p>
          <button className={a.action} onClick={()=>{setProfileError(false);retry(n=>n+1);}}>
            <RefreshCw aria-hidden/>Retry
          </button>
          <LogoutButton/>
        </section>
      </Hub>
    );
  }

  return (
    <Hub>
      <div className={tab==='overview'?d.layout+' '+styles.overview:d.layout}>
        <div className={d.primary}>
          {profile?<HunterBanner openPicture={params.get('choose')==='picture'} pins={stats?.collection?.pins} name={readDisplayName() ?? profile.name} title={displayTitle}
            outfit={record?.outfit} art={record?.art} icon={record?.icon} showcase={record?.showcase} reload={reload}
            counts={socialData.counts} onSocial={setSocialSheet}/>:<LoadingBanner/>}
          <div className={a.tabs} aria-label="Profile sections">
            {Object.entries({overview:'Overview',posts:'My posts',record:'Record',manage:'Manage'}).map(([id,label])=>
              <button key={id} aria-pressed={tab===id} onClick={()=>setParams({tab:id},{replace:true})}>{label}</button>)}
          </div>
          {!profile && tab!=='overview' && <div aria-hidden className={a.card+' '+styles.lines}><i/><i/><i/></div>}
          {profile && tab==='manage' && <section className={styles.actions} aria-label="Account">
            <Link to="/settings"><Settings size={19}/>Settings</Link>
            <LogoutButton/>
          </section>}
          {tab==='overview' && <HunterStats/>}
          {profile && tab==='record' && <>
            <RankCore/>
            <details className={a.fold}><summary>Rank tiers</summary>
              {Object.entries(exams).map(([key,label])=><div className={a.row} key={key}>
                <RankBadgeImg rankKey={key as Rank} size={34}/><span>{label}<small>Rank {key}</small></span>
                {promotions.includes(key)&&<b>Cleared</b>}
              </div>)}
              <p>Monarch requires SSS, three weekly clears, nine banked Survival stages and a six-stage camera exam.</p>
            </details>
            <HunterPath mode="performance"/>
          </>}
          {profile && tab==='record' && (
          <section className={a.card}>
            <div className={a.head}><h2>Hunter record</h2>
              {checked && <span className={a.tag}><ShieldCheck size={16}/>Checked</span>}
            </div>
            <button className={a.secondary} onClick={()=>navigate('/social/share')}><Share2/>Share record</button>
            <div className={a.rows}>
              <div className={a.row}>Workouts<b>{progression.totalSessionsCompleted}</b></div>
              <div className={a.row}>Camera trials cleared<b>{stats?.clears??0}</b></div>
              <div className={a.row}>Rank exams passed<b>{promotions.length}</b></div>
            </div>
            <ArenaActivity/>
            {computeSocialUnlocks(rank).canAccessLeaderboard?<Link className={a.secondary} to="/social/leaderboard">Hunter rankings</Link>:
              <small>Hunter rankings unlock at Rank B</small>}
            <h2>Rank history</h2>
            <p>{promotions.length?promotions.join(' → '):'No camera-checked promotions yet.'}</p>
            {stats && rank!=='E' && !checked && <small>Previous rank · No camera record for this tier</small>}
            {error && <button className={a.secondary} onClick={reload}>{error} Retry</button>}
          </section>
          )}
          {profile && tab==='manage' && <section className={a.card}>
            <h2>Hunter card visibility</h2>
            <p>Show your portrait, equipped gear, companion, cosmetics and trophies on posts and your public profile. Visitors can inspect acquisition and evolution dates. Requires game stats sharing and Rank D or higher for both hunters. Stealth hides the card.</p>
            {record && !record.legacy && <button className={a.secondary} disabled={changing} aria-pressed={!!record.showcase} onClick={async()=>{
              setChanging(true);setNotice('');
              try{
                const {error}=await getSupabaseBrowserClient().rpc('set_showcase',{enabled:!record.showcase});
                if(error)throw error;
                reload();
              }catch{setNotice('Could not update visibility. Check the connection and database version.');}
              finally{setChanging(false);}
            }}>Show hunter card · {record.showcase?'On':'Off'}</button>}
            {!sharing && <Link className={a.back} to="/settings">Review privacy settings</Link>}
            {notice && <p role="alert">{notice}</p>}
          </section>}
        </div>
        {tab==='overview'?<ProfileLinks stats={stats} equipped={progression.equippedSkillIds.length} capacity={SKILL_CAPACITY[rank]} error={error} reload={reload}/>:!profile?null:tab==='posts'?<ProfilePosts/>:tab==='record'?<History journal={stats}/>:
          <section className={styles.actions}>
            {([
              ['Edit profile', Pencil, '/profile/edit'],
              ['Customize', ShoppingBag, '/store'],
            ] as const).map(([label,Icon,path])=><Link key={path} to={path}><Icon size={19}/>{label}</Link>)}
            {rank!=='E' && <Link to={userClan?'/social/my-clan':'/social/clans'}><Users size={19}/>{userClan?.name ?? 'Browse clans'}</Link>}
            <BlockedHunters/>
          </section>}
      </div>
        {socialSheet && (
          <SocialSheet
            open={true}
            activeTab={socialSheet}
            onTabChange={setSocialSheet}
            onClose={() => setSocialSheet(null)}
            data={socialData.lists}
          />
        )}
    </Hub>
  );
}
