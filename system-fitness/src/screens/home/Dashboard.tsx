import { Navigate, useSearchParams } from 'react-router-dom';
import { legacyTrainingEnabled } from '../../lib/legacyTraining';

// Keep bookmarks to the old dashboard and its activity / rank tabs working.
export function Dashboard() {
  const [params]=useSearchParams();
  if(params.get('view')==='activity')return <Navigate to={legacyTrainingEnabled?'/missions?tab=activity':'/profile'} replace/>;
  if(params.get('view')==='rank')return <Navigate to="/arena?mode=rank" replace/>;
  return <Navigate to="/feed" replace/>;
}
