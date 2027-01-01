import { iconPath,resolveArt,type IconChoice } from '../../lib/hunterArt';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Check, ChevronRight, Pencil } from 'lucide-react';
import { Subpage } from '../../components/Hub/Hub';
import { HunterIdentityBadge } from '../../components';
import { HunterGender } from '../../components/HunterGender';
import { localDemo } from '../../lib/supabase';
import { setHunterIcon } from '../../services/arena';
import { readProgression } from '../../services/sessionPersistence';
import { updateProfileFields, uploadAvatar } from '../../services/supabasePlayerState';
import { useAuthStore } from '../../stores/useAuthStore';
import { PortraitPicker } from './PortraitPicker';
import a from '../arena/Arena.module.css';
import s from './EditProfileScreen.module.css';

export function EditProfileScreen() {
  const navigate=useNavigate();
  const user=useAuthStore(state=>state.currentUser);
  const rank=readProgression().rank;
  const [choosing,setChoosing]=useState(false);
  const [selection,setSelection]=useState<IconChoice>();
  const [sex,setSex]=useState(user?.sex);
  const icon=selection??user?.hunterIcon;
  const hunterIcon=icon==='badge'?undefined:iconPath(resolveArt(icon,rank,sex));
  const [name,setName]=useState(user?.name ?? '');
  const [bio,setBio]=useState(user?.bio ?? '');
  const [pronoun,setPronoun]=useState(user?.pronoun);
  const [mode,setMode]=useState(user?.displayMode ?? 'rank');
  const [file,setFile]=useState<File>();
  const [preview,setPreview]=useState<string>();
  const photo=preview??user?.avatarUrl;
  const picture=mode==='avatar' && photo?photo:hunterIcon;
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>()=>{if(preview) URL.revokeObjectURL(preview);},[preview]);

  async function save() {
    if(!user || saving || !name.trim())return;
    setSaving(true);
    setError('');
    let iconSaved=false;
    try {
      if(mode==='rank' && selection && selection!==user.hunterIcon) {
        await setHunterIcon(selection);
        const owner=useAuthStore.getState().currentUser;
        if(owner?.id!==user.id)return;
        useAuthStore.getState().syncUser({...owner,hunterIcon:selection,displayMode:'rank'});
        iconSaved=true;
      }
      const avatarUrl=file && mode==='avatar' ? await uploadAvatar(user.id,file) : user.avatarUrl;
      const fields={ name:name.trim(), bio:bio.trim(), pronoun, displayMode:mode, avatarUrl,
        ...(sex && sex!==user.sex ? {sex} : {}) };
      await updateProfileFields(user.id, fields);
      const owner=useAuthStore.getState().currentUser;
      if(owner?.id!==user.id)return;
      useAuthStore.getState().syncUser({...owner,...fields});
      try { localStorage.setItem('sysfit-profile-display', JSON.stringify({ name:fields.name })); }
      catch { /* The saved profile remains available from the account. */ }
      navigate('/profile?tab=manage',{replace:true});
    } catch (e) {
      setError(iconSaved?'Icon saved. Please try saving your other changes again.':
        e instanceof Error && /Reach this rank|Unlock this portrait/.test(e.message)
          ?e.message:'Could not save your profile. Check your connection and try again.');
    } finally { setSaving(false); }
  }

  return <Subpage title="Edit profile" back="/profile?tab=manage">
    <form className={s.form} onSubmit={event=>{event.preventDefault();void save();}}>
      <fieldset disabled={saving} className={a.card}>
        <button type="button" className={s.identity} aria-label="Change hunter icon"
          aria-haspopup="dialog" aria-expanded={choosing} onClick={()=>setChoosing(true)}>
          <HunterIdentityBadge rank={rank} size={64} displayMode={picture?'avatar':'rank'} avatarUrl={picture}/>
          <span className={s.caption}>Community icon<small><Pencil size={14}/>Change hunter icon</small></span>
          <ChevronRight size={20}/>
        </button>
        {(!localDemo || (photo && mode!=='avatar')) && <div className={a.choices}>
          {photo && mode!=='avatar' && <button type="button" onClick={()=>setMode('avatar')}>Use photo</button>}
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
        </div>}
        {localDemo && <small>Photo uploads are unavailable in the local demo.</small>}
        <div className={s.preference}>
          <HunterGender rank={rank} value={sex} onChange={setSex}/>
          {(icon || (mode==='avatar' && photo)) && <small>Changing gender keeps your chosen picture.</small>}
        </div>
        <label>Hunter name<input required maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label>
        <label>Bio<textarea rows={3} maxLength={180} value={bio} onChange={e=>setBio(e.target.value)}/></label>
        <div className={s.preference} role="group" aria-label="Pronouns">
          <span>Pronouns</span>
          <div className={a.choices}>
            {(['he/him','she/her','they/them'] as const).map(value=><button key={value} type="button" aria-pressed={pronoun===value} onClick={()=>setPronoun(value)}>{value}</button>)}
          </div>
        </div>
      </fieldset>
      {error && <p role="alert" className={a.danger}>{error}</p>}
      <button disabled={saving || !name.trim()} className={a.action}><Check/>{saving?'Saving…':'Save profile'}</button>
    </form>
    {choosing && user && <PortraitPicker userId={user.id} rank={rank} sex={sex}
      icon editingProfile current={icon} photo={mode==='avatar' && !!photo}
      close={()=>setChoosing(false)} save={choice=>{
        setSelection(choice);
        setMode('rank');
        setChoosing(false);
        setError('');
      }}/>}
  </Subpage>;
}
