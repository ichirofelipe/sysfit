import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  UserProfile,
  CalibrationInput,
  AssessmentResult,
  RankState,
  TrainingHistoryInput,
  EquipmentInventory,
  MovementRestriction,
  PrescriptionScore,
  WorkoutPrescription,
} from '../domain/types';

interface OnboardingState {
  /** Partial profile data being collected during setup. */
  profileInput: Partial<UserProfile> | null;
  /** V3: Training history answers. */
  trainingHistory: TrainingHistoryInput | null;
  /** V3: Equipment inventory. */
  equipment: EquipmentInventory | null;
  /** V3: Movement restrictions / injuries reported. */
  restrictions: MovementRestriction[];
  /** Calibration test results collected so far. */
  calibrationInputs: CalibrationInput[];
  /** Full assessment once all calibration is done. */
  assessmentResult: AssessmentResult | null;
  /** Assigned rank after calibration. */
  rankState: RankState | null;
  /** V3: Derived prescription score after calibration. */
  prescriptionScore: PrescriptionScore | null;
  /** V3: Generated first-session prescription. */
  prescription: WorkoutPrescription | null;
  /** Current step in the onboarding flow. */
  currentStep: 'profile' | 'training-history' | 'equipment' | 'calibration' | 'results' | 'rank' | 'mission' | 'complete';

  setProfileInput: (input: Partial<UserProfile>) => void;
  setTrainingHistory: (input: TrainingHistoryInput) => void;
  setEquipment: (input: EquipmentInventory) => void;
  addRestriction: (restriction: MovementRestriction) => void;
  setRestrictions: (restrictions: MovementRestriction[]) => void;
  addCalibrationInput: (input: CalibrationInput) => void;
  setAssessmentResult: (result: AssessmentResult) => void;
  setRankState: (rank: RankState) => void;
  setPrescriptionScore: (score: PrescriptionScore) => void;
  setPrescription: (rx: WorkoutPrescription) => void;
  setCurrentStep: (step: OnboardingState['currentStep']) => void;
  resetOnboarding: () => void;
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      profileInput: null,
      trainingHistory: null,
      equipment: null,
      restrictions: [],
      calibrationInputs: [],
      assessmentResult: null,
      rankState: null,
      prescriptionScore: null,
      prescription: null,
      currentStep: 'profile',

      setProfileInput: (input) => set({ profileInput: input }),
      setTrainingHistory: (input) => set({ trainingHistory: input }),
      setEquipment: (input) => set({ equipment: input }),
      addRestriction: (restriction) =>
        set((state) => ({ restrictions: [...state.restrictions, restriction] })),
      setRestrictions: (restrictions) => set({ restrictions }),
      addCalibrationInput: (input) =>
        set((state) => ({
          calibrationInputs: [
            ...state.calibrationInputs.filter(i => i.testId !== input.testId),
            input,
          ],
        })),
      setAssessmentResult: (result) => set({ assessmentResult: result }),
      setRankState: (rank) => set({ rankState: rank }),
      setPrescriptionScore: (score) => set({ prescriptionScore: score }),
      setPrescription: (rx) => set({ prescription: rx }),
      setCurrentStep: (step) => set({ currentStep: step }),
      resetOnboarding: () =>
        set({
          profileInput: null,
          trainingHistory: null,
          equipment: null,
          restrictions: [],
          calibrationInputs: [],
          assessmentResult: null,
          rankState: null,
          prescriptionScore: null,
          prescription: null,
          currentStep: 'profile',
        }),
    }),
    { name: 'sysfit-onboarding' },
  ),
);
