import { Navigate, Outlet, createBrowserRouter } from 'react-router-dom';
import { useAuthStore } from '../stores/useAuthStore';
import { SplashScreen } from '../screens/splash/SplashScreen';
import { WelcomeScreen } from '../screens/welcome/WelcomeScreen';
import { SignupScreen } from '../screens/auth/SignupScreen';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { ResetPasswordScreen } from '../screens/auth/ResetPasswordScreen';
import { AuthCallbackScreen } from '../screens/auth/AuthCallbackScreen';
import { MobileAuthHandoffScreen } from '../screens/auth/MobileAuthHandoffScreen';
import { ProfileSetupScreen } from '../screens/onboarding/ProfileSetupScreen';
import { TrainingHistoryScreen } from '../screens/onboarding/TrainingHistoryScreen';
import { EquipmentSelectScreen } from '../screens/onboarding/EquipmentSelectScreen';
import { CalibrationIntroScreen } from '../screens/onboarding/CalibrationIntroScreen';
import { CalibrationActiveScreen } from '../screens/onboarding/CalibrationActiveScreen';
import { CalibrationResultsScreen } from '../screens/onboarding/CalibrationResultsScreen';
import { RankAssignmentScreen } from '../screens/onboarding/RankAssignmentScreen';
import { FirstMissionScreen } from '../screens/onboarding/FirstMissionScreen';
import { HomeScreen } from '../screens/home/HomeScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { TitlesEmotesScreen } from '../screens/profile/TitlesEmotesScreen';
import { EditProfileScreen } from '../screens/profile/EditProfileScreen';
import { MissionBoardScreen } from '../screens/missions/MissionBoardScreen';
import { MissionDetailScreen } from '../screens/missions/MissionDetailScreen';
import { ActiveSessionScreen } from '../screens/session/ActiveSessionScreen';
import { SessionSummaryScreen } from '../screens/session/SessionSummaryScreen';
import { FocusSelectScreen } from '../screens/session/FocusSelectScreen';
import { SkillTreeScreen } from '../screens/skills/SkillTreeScreen';
import { SkillDetailScreen } from '../screens/skills/SkillDetailScreen';
import { IdentitySkillDetailScreen } from '../screens/skills/IdentitySkillDetailScreen';
import { RankExamIntroScreen } from '../screens/exam/RankExamIntroScreen';
import { ExamActiveScreen } from '../screens/exam/ExamActiveScreen';
import { ExamFailScreen } from '../screens/exam/ExamFailScreen';
import { RankUpCinematicScreen } from '../screens/exam/RankUpCinematicScreen';
import { SettingsScreen } from '../screens/settings/SettingsScreen';
import { StatsScreen } from '../screens/stats/StatsScreen';
import { AdvancedAnalyticsScreen } from '../screens/stats/AdvancedAnalyticsScreen';
import { LevelXPScreen } from '../screens/level/LevelXPScreen';
import { FatigueDetailScreen } from '../screens/fatigue/FatigueDetailScreen';
import { LogRestDayScreen } from '../screens/fatigue/LogRestDayScreen';
import { LogSleepScreen } from '../screens/fatigue/LogSleepScreen';
import { ReturnProtocolScreen } from '../screens/fatigue/ReturnProtocolScreen';
import { InjuryModeScreen } from '../screens/fatigue/InjuryModeScreen';
import { ClanBrowserScreen } from '../screens/social/ClanBrowserScreen';
import { MyClanScreen } from '../screens/social/MyClanScreen';
import { ClanProfileScreen } from '../screens/social/ClanProfileScreen';
import { ClanCreationScreen } from '../screens/social/ClanCreationScreen';
import { LeaderboardScreen } from '../screens/social/LeaderboardScreen';
import { FriendProfileScreen } from '../screens/social/FriendProfileScreen';
import { OtherHunterProfileScreen } from '../screens/social/OtherHunterProfileScreen';
import { ShareCardScreen } from '../screens/social/ShareCardScreen';
import { ClanRankScreen } from '../screens/social/ClanRankScreen';
import { ClanRankUpScreen } from '../screens/social/ClanRankUpScreen';
import { GlobalActivityFeedScreen } from '../screens/social/GlobalActivityFeedScreen';
import { HallOfFameScreen } from '../screens/social/HallOfFameScreen';
import { ClanWarsScreen } from '../screens/social/ClanWarsScreen';
import { PremiumScreen } from '../screens/premium/PremiumScreen';
import { CosmeticsStoreScreen } from '../screens/premium/CosmeticsStoreScreen';
import { PurchaseConfirmScreen } from '../screens/premium/PurchaseConfirmScreen';
import { PermissionsScreen } from '../screens/overlays/PermissionsScreen';
import { TrustBadgeScreen } from '../screens/overlays/TrustBadgeScreen';
import { LevelUpScreen } from '../screens/overlays/LevelUpScreen';
import { AchievementUnlockScreen } from '../screens/overlays/AchievementUnlockScreen';
import { EmptyStateScreen } from '../screens/overlays/EmptyStateScreen';
import { ErrorOfflineScreen } from '../screens/overlays/ErrorOfflineScreen';
import { NotificationCenterScreen } from '../screens/overlays/NotificationCenterScreen';
import { RecalibrationScreen } from '../screens/onboarding/RecalibrationScreen';
import { StaminaOptionScreen } from '../screens/onboarding/StaminaOptionScreen';
import { StaminaHighKneesScreen } from '../screens/onboarding/StaminaHighKneesScreen';
import { StaminaOutdoorRunScreen } from '../screens/onboarding/StaminaOutdoorRunScreen';
import { StaminaStepTestScreen } from '../screens/onboarding/StaminaStepTestScreen';
import { SRankPreviewScreen } from '../screens/onboarding/SRankPreviewScreen';
import { TitleModifierScreen } from '../screens/profile/TitleModifierScreen';
import { StoreScreen } from '../screens/store/StoreScreen';
import { MainAppLayout } from './MainAppLayout';

function resolveAuthenticatedPath(
  onboardingComplete: boolean | undefined,
  hasSeenSRankPreview: boolean | undefined,
) {
  if (onboardingComplete) return '/home';
  if (!hasSeenSRankPreview) return '/onboarding/s-rank-preview';
  return '/onboarding/profile';
}

function AuthPendingScreen() {
  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--color-bg0)',
        color: 'var(--color-text-secondary)',
        fontFamily: 'var(--font-ui)',
        letterSpacing: '0.04em',
      }}
    >
      Syncing hunter session...
    </div>
  );
}

function PublicOnlyGate() {
  const isReady = useAuthStore((state) => state.isReady);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const onboardingComplete = useAuthStore((state) => state.currentUser?.onboardingComplete);
  const hasSeenSRankPreview = useAuthStore((state) => state.currentUser?.hasSeenSRankPreview);

  if (!isReady) {
    return <AuthPendingScreen />;
  }

  if (isAuthenticated) {
    return <Navigate to={resolveAuthenticatedPath(onboardingComplete, hasSeenSRankPreview)} replace />;
  }

  return <Outlet />;
}

function RequireAuthGate() {
  const isReady = useAuthStore((state) => state.isReady);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  if (!isReady) {
    return <AuthPendingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/welcome" replace />;
  }

  return <Outlet />;
}

function RequireCompletedOnboardingGate() {
  const isReady = useAuthStore((state) => state.isReady);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const onboardingComplete = useAuthStore((state) => state.currentUser?.onboardingComplete);
  const hasSeenSRankPreview = useAuthStore((state) => state.currentUser?.hasSeenSRankPreview);

  if (!isReady) {
    return <AuthPendingScreen />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/welcome" replace />;
  }

  if (!onboardingComplete) {
    return <Navigate to={hasSeenSRankPreview ? '/onboarding/profile' : '/onboarding/s-rank-preview'} replace />;
  }

  return <Outlet />;
}

export const router = createBrowserRouter([
  { path: '/', element: <SplashScreen /> },
  { path: '/auth/callback', element: <AuthCallbackScreen /> },
  { path: '/auth/mobile-callback', element: <MobileAuthHandoffScreen /> },
  {
    element: <PublicOnlyGate />,
    children: [
      { path: '/welcome', element: <WelcomeScreen /> },
      { path: '/auth/signup', element: <SignupScreen /> },
      { path: '/auth/login', element: <LoginScreen /> },
      { path: '/auth/forgot-password', element: <ForgotPasswordScreen /> },
    ],
  },
  { path: '/auth/reset-password', element: <ResetPasswordScreen /> },
  {
    element: <RequireAuthGate />,
    children: [
      { path: '/onboarding/s-rank-preview', element: <SRankPreviewScreen /> },
      { path: '/onboarding/profile', element: <ProfileSetupScreen /> },
      { path: '/onboarding/training-history', element: <TrainingHistoryScreen /> },
      { path: '/onboarding/equipment', element: <EquipmentSelectScreen /> },
      { path: '/onboarding/calibration', element: <CalibrationIntroScreen /> },
      { path: '/onboarding/calibration/:testId', element: <CalibrationActiveScreen /> },
      { path: '/onboarding/stamina-option', element: <StaminaOptionScreen /> },
      { path: '/onboarding/stamina/high-knees', element: <StaminaHighKneesScreen /> },
      { path: '/onboarding/stamina/outdoor-run', element: <StaminaOutdoorRunScreen /> },
      { path: '/onboarding/stamina/step-test', element: <StaminaStepTestScreen /> },
      { path: '/onboarding/results', element: <CalibrationResultsScreen /> },
      { path: '/onboarding/rank', element: <RankAssignmentScreen /> },
      { path: '/onboarding/mission', element: <FirstMissionScreen /> },
      { path: '/onboarding/first-mission', element: <FirstMissionScreen /> },
      { path: '/permissions', element: <PermissionsScreen /> },
    ],
  },
  {
    element: <RequireCompletedOnboardingGate />,
    children: [
      {
        element: <MainAppLayout />,
        children: [
          { path: '/home', element: <HomeScreen /> },
          { path: '/store', element: <StoreScreen /> },
          { path: '/missions', element: <MissionBoardScreen /> },
          { path: '/missions/:id', element: <MissionDetailScreen /> },
          { path: '/session/focus', element: <FocusSelectScreen /> },
          { path: '/session/complete', element: <SessionSummaryScreen /> },
          { path: '/session/:missionId', element: <ActiveSessionScreen /> },
          { path: '/profile', element: <ProfileScreen /> },
          { path: '/profile/titles', element: <TitlesEmotesScreen /> },
          { path: '/profile/title-modifiers', element: <TitleModifierScreen /> },
          { path: '/profile/edit', element: <EditProfileScreen /> },
          { path: '/settings', element: <SettingsScreen /> },
          { path: '/skill-tree', element: <SkillTreeScreen /> },
          { path: '/skills', element: <SkillTreeScreen /> },
          { path: '/skills/identity/:skillId', element: <IdentitySkillDetailScreen /> },
          { path: '/skills/:id', element: <SkillDetailScreen /> },
          { path: '/exam/intro', element: <RankExamIntroScreen /> },
          { path: '/exam/active', element: <ExamActiveScreen /> },
          { path: '/exam/pass', element: <RankUpCinematicScreen /> },
          { path: '/exam/fail', element: <ExamFailScreen /> },
          { path: '/exam/cinematic', element: <RankUpCinematicScreen /> },
          { path: '/stats', element: <StatsScreen /> },
          { path: '/stats/analytics', element: <AdvancedAnalyticsScreen /> },
          { path: '/level', element: <LevelXPScreen /> },
          { path: '/fatigue', element: <FatigueDetailScreen /> },
          { path: '/fatigue/rest', element: <LogRestDayScreen /> },
          { path: '/fatigue/sleep', element: <LogSleepScreen /> },
          { path: '/fatigue/return', element: <ReturnProtocolScreen /> },
          { path: '/fatigue/injury', element: <InjuryModeScreen /> },
          { path: '/social/clans', element: <ClanBrowserScreen /> },
          { path: '/social/clan/create', element: <ClanCreationScreen /> },
          { path: '/social/my-clan', element: <MyClanScreen /> },
          { path: '/social/clan/:id', element: <ClanProfileScreen /> },
          { path: '/social/clan/:id/rank', element: <ClanRankScreen /> },
          { path: '/social/clan/:id/rank-up', element: <ClanRankUpScreen /> },
          { path: '/social/clan/:id/wars', element: <ClanWarsScreen /> },
          { path: '/social/leaderboard', element: <LeaderboardScreen /> },
          { path: '/social/feed', element: <GlobalActivityFeedScreen /> },
          { path: '/social/hall-of-fame', element: <HallOfFameScreen /> },
          { path: '/social/friend/:id', element: <FriendProfileScreen /> },
          { path: '/social/hunter/:id', element: <OtherHunterProfileScreen /> },
          { path: '/social/share', element: <ShareCardScreen /> },
          { path: '/premium', element: <PremiumScreen /> },
          { path: '/premium/store', element: <CosmeticsStoreScreen /> },
          { path: '/premium/confirm/:planId', element: <PurchaseConfirmScreen /> },
          { path: '/trust-badge', element: <TrustBadgeScreen /> },
          { path: '/level-up', element: <LevelUpScreen /> },
          { path: '/achievement', element: <AchievementUnlockScreen /> },
          { path: '/empty', element: <EmptyStateScreen /> },
          { path: '/error', element: <ErrorOfflineScreen /> },
          { path: '/notifications', element: <NotificationCenterScreen /> },
          { path: '/recalibration', element: <RecalibrationScreen /> },
        ],
      },
    ],
  },
]);
