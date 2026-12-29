import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { services } from '../services';
import s from './LogoutButton.module.css';

export function LogoutButton({disabled=false}:{disabled?:boolean}) {
  const [pending,setPending]=useState(false);
  const [error,setError]=useState(false);

  async function leave() {
    if (pending || disabled) return;
    setPending(true);
    setError(false);
    try {
      // Both authenticated route gates replace the current page with Welcome.
      await services.auth.logOut();
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" className={s.logout} onClick={leave} disabled={disabled || pending} aria-busy={pending}>
      <LogOut size={18} aria-hidden="true"/>{pending?'Logging out…':'Log out'}
    </button>
    {error && <p className={s.problem} role="alert">Couldn’t clear this device’s session. Please retry logout.</p>}
  </>;
}
