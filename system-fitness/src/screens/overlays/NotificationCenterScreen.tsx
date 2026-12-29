import { useLocation } from 'react-router-dom';
import { Subpage } from '../../components/Hub/Hub';
import { useInbox } from './useInbox';
import { Inbox } from './Inbox';
import a from '../arena/Arena.module.css';

export function NotificationCenterScreen() {
  const {state}=useLocation();
  const inbox=useInbox();
  return <Subpage title="Notifications" back={state?.from==='/settings'?'/settings':'/feed'}>
    <section className={a.card}><Inbox inbox={inbox}/></section>
  </Subpage>;
}
