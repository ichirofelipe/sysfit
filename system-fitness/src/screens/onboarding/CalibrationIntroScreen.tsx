import { useNavigate } from 'react-router-dom';
import { CornerBrackets } from '../../components';
import styles from './CalibrationIntroScreen.module.css';

const TESTS = [
  { id: 'strength', name: 'Strength', desc: 'Max pushup reps in 30 seconds', icon: 'STR', color: '#00b8ff', duration: '0:30' },
  { id: 'squat', name: 'Lower body', desc: 'Max squat reps in 30 seconds', icon: 'LWR', color: '#00ff88', duration: '0:30' },
  { id: 'stamina', name: 'Stamina', desc: 'Choose a 3-minute stamina test that fits your environment', icon: 'STA', color: '#ffc040', duration: '3:00' },
];

export function CalibrationIntroScreen() {
  const navigate = useNavigate();

  return (
    <div className={styles.screen}>
      <svg
        className={styles.bgArt}
        viewBox="0 0 390 844"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        fill="none"
      >
        <circle cx="195" cy="280" r="200" stroke="#0d0d22" strokeWidth="0.5" />
        <circle cx="195" cy="280" r="140" stroke="#0d0d22" strokeWidth="0.5" />
        <line x1="195" y1="0" x2="195" y2="280" stroke="#0d0d22" strokeWidth="0.4" />
      </svg>
      <div className={styles.scanOverlay} />
      <CornerBrackets color="#00b8ff" />

      <div className={styles.content}>
        <p className={styles.sysTag}>Assessment - Protocol Alpha</p>
        <h1 className={styles.heading}>Three-test calibration</h1>
        <p className={styles.sub}>
          The system will measure your physical baseline across three core performance dimensions.
          Give maximum effort. The results determine your starting rank.
        </p>

        <div className={styles.testList}>
          {TESTS.map((test, index) => (
            <div key={test.id} className={styles.testCard}>
              <div className={styles.testAccent} style={{ background: test.color }} />
              <div
                className={styles.testIcon}
                style={{ background: `${test.color}1a`, border: `1px solid ${test.color}40` }}
              >
                {test.icon}
              </div>
              <div className={styles.testInfo}>
                <p className={styles.testName}>{index + 1}. {test.name}</p>
                <p className={styles.testDesc}>{test.desc}</p>
              </div>
              <span className={styles.testDuration}>{test.duration}</span>
            </div>
          ))}
        </div>

        <button
          className={styles.startBtn}
          onClick={() => navigate('/onboarding/calibration/strength')}
        >
          Begin assessment
        </button>
      </div>
    </div>
  );
}
