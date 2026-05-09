import type {
  AuthGateway,
  AssessmentEngine,
  ProgressionRepository,
  MissionRepository,
  FatigueRepository,
  SocialRepository,
  PremiumRepository,
  SystemOverlayRepository,
  PrescriptionEngine,
} from '../domain/contracts';
import { supabaseAuthGateway } from './supabaseAuth';
import { runtimeAssessmentEngine } from './runtimeAssessment';
import { supabaseFatigueRepository } from './supabaseFatigue';
import { supabaseMissionRepository } from './supabaseMissions';
import { supabaseProgressionRepository } from './supabaseProgression';
import { supabaseSocialRepository } from './supabaseSocial';
import { supabasePremiumRepository } from './supabasePremium';
import { supabaseSystemOverlayRepository } from './supabaseSystemOverlay';
import { supabasePrescriptionEngine } from './supabasePrescription';

export interface Services {
  auth: AuthGateway;
  assessment: AssessmentEngine;
  progression: ProgressionRepository;
  missions: MissionRepository;
  fatigue: FatigueRepository;
  social: SocialRepository;
  premium: PremiumRepository;
  systemOverlay: SystemOverlayRepository;
  prescription: PrescriptionEngine;
}

export const services: Services = {
  auth: supabaseAuthGateway,
  assessment: runtimeAssessmentEngine,
  progression: supabaseProgressionRepository,
  missions: supabaseMissionRepository,
  fatigue: supabaseFatigueRepository,
  social: supabaseSocialRepository,
  premium: supabasePremiumRepository,
  systemOverlay: supabaseSystemOverlayRepository,
  prescription: supabasePrescriptionEngine,
};
