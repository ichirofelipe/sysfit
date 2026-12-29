import { useRecord } from '../arena/useRecord';
import { iconPath,resolveArt } from '../../lib/hunterArt';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, Check } from 'lucide-react';
import { Subpage } from '../../components/Hub/Hub';
import { HunterIdentityBadge } from '../../components';
import type { FitnessGoal } from '../../domain/types';
import { localDemo } from '../../lib/supabase';
import { readProgression } from '../../services/sessionPersistence';
import { updateProfileFields, uploadAvatar } from '../../services/supabasePlayerState';
import { useAuthStore } from '../../stores/useAuthStore';
import a from '../arena/Arena.module.css';
import s from './EditProfileScreen.module.css';

const goals:Record<FitnessGoal,string> = { strength:'Strength', endurance:'Endurance', 'weight-loss':'Weight loss', general:'General fitness' };

export function EditProfileScreen() {
  const navigate=useNavigate();
  const user=useAuthStore(state=>state.currentUser);
  const {record}=useRecord();
  const rank=readProgression().rank;
  const hunterIcon=record?.icon==='badge'?undefined:iconPath(resolveArt(record?.icon,rank,user?.sex));
  const [name,setName]=useState(user?.name ?? '');
  const [bio,setBio]=useState(user?.bio ?? '');
  const [pronoun,setPronoun]=useState(user?.pronoun);
  const [goal,setGoal]=useState(user?.preferredFocus ?? user?.fitnessGoal ?? 'general');
  const [height,setHeight]=useState(String(user?.heightCm ?? ''));
  const [weight,setWeight]=useState(String(user?.weightKg ?? ''));
  const [mode,setMode]=useState(user?.displayMode ?? 'rank');
  const [file,setFile]=useState<File>();
  const [preview,setPreview]=useState<string>();
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>()=>{if(preview) URL.revokeObjectURL(preview);},[preview]);

  async function save() {
    if(!user || saving || !name.trim())return;
    setSaving(true);
    setError('');
    try {
      const avatarUrl=file && mode==='avatar' ? await uploadAvatar(user.id,file) : user.avatarUrl;
      const fields={ name:name.trim(), bio:bio.trim(), pronoun, preferredFocus:goal, fitnessGoal:goal,
        heightCm:Number(height), weightKg:Number(weight),
        displayMode:mode, avatarUrl };
      await updateProfileFields(user.id, fields);
      useAuthStore.getState().syncUser({...user,...fields});
      try { localStorage.setItem('sysfit-profile-display', JSON.stringify({ name:fields.name })); }
      catch { /* The saved profile remains available from the account. */ }
      navigate('/profile?tab=manage',{replace:true});
    } catch {
      setError('Could not save your profile. Check your connection and try again.');
    } finally { setSaving(false); }
  }

  return <Subpage title="Edit profile" back="/profile?tab=manage">
    <form className={s.form} onSubmit={event=>{event.preventDefault();void save();}}>
      <fieldset disabled={saving} className={a.card}>
        <div className={s.identity}>
          <HunterIdentityBadge rank={rank} size={64} displayMode={mode==='avatar'||hunterIcon?'avatar':'rank'} avatarUrl={mode==='avatar'?preview??user?.avatarUrl:hunterIcon}/>
          <div><h2>Community icon</h2><p>Choose your hunter icon on your profile card.</p></div>
        </div>
        <div className={a.choices}>
          <button type="button" aria-pressed={mode==='rank'} onClick={()=>setMode('rank')}>{hunterIcon?'Hunter icon':'Rank badge'}</button>
          {(preview || user?.avatarUrl) && <button type="button" aria-pressed={mode==='avatar'} onClick={()=>setMode('avatar')}>Photo</button>}
          {!localDemo && <label className={s.photo}><Camera size={18}/>Upload photo
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
              const image=e.target.files?.[0];
              if(!image)return;
              if(!['image/jpeg','image/png','image/webp'].includes(image.type) || image.size>5242880){
                setError('Choose a JPG, PNG or WebP under 5 MB.'); return;
              }
              setError(''); setFile(image);setPreview(URL.createObjectURL(image));setMode('avatar');
            }}/>
          </label>}
        </div>
        {localDemo && <small>Photo uploads are unavailable in the local demo.</small>}
        <label>Hunter name<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label>
        <label>Bio<textarea rows={3} maxLength={180} value={bio} onChange={e=>setBio(e.target.value)}/></label>
        <div className={a.choices} role="group" aria-label="Pronouns">
          {(['he/him','she/her','they/them'] as const).map(value=><button key={value} type="button" aria-pressed={pronoun===value} onClick={()=>setPronoun(value)}>{value}</button>)}
        </div>
      </fieldset>
      <fieldset disabled={saving} className={a.card}>
        <h2>Training goal</h2>
        <div className={a.choices}>{(Object.keys(goals) as FitnessGoal[]).map(value=>
          <button key={value} type="button" aria-pressed={value===goal} onClick={()=>setGoal(value)}>{goals[value]}</button>)}</div>
        <div className={s.metrics}>
          <label>Height (cm)<input type="number" min="1" required step="any" value={height} onChange={e=>setHeight(e.target.value)}/></label>
          <label>Weight (kg)<input type="number" min="1" required step="any" value={weight} onChange={e=>setWeight(e.target.value)}/></label>
        </div>
        <Link className={a.back} to="/settings">Permissions and privacy</Link>
      </fieldset>
      {error && <p role="alert" className={a.danger}>{error}</p>}
      <button disabled={saving || !name.trim()} className={a.action}><Check/>{saving?'Saving…':'Save profile'}</button>
    </form>
  </Subpage>;
}
