import React from 'react';
import LearnArticleView from './LearnArticleView';
import DrumLearnArticleView, { DrumViewTarget } from './DrumLearnArticleView';
import { AppLanguage, InstrumentMode } from '../types';

interface LearnGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  instrumentMode?: InstrumentMode;
  onSelectSubMode?: (mode: 'sheet' | 'falling' | 'fingering' | 'roblox' | 'theory', lessonId?: string) => void;
  onLaunchDrumPractice?: (
    lessonId: string,
    viewTarget: DrumViewTarget,
    bpm?: number,
    bars?: number,
    openModeSelection?: boolean,
  ) => void;
  onOpenMidiEditor?: () => void;
  appLanguage?: AppLanguage;
}

export const LearnGuideModal: React.FC<LearnGuideModalProps> = ({
  isOpen,
  onClose,
  instrumentMode = 'piano',
  onSelectSubMode,
  onLaunchDrumPractice,
  onOpenMidiEditor,
  appLanguage = 'en',
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 md:p-6 animate-fadeIn">
      {instrumentMode === 'drum' ? (
        <DrumLearnArticleView
          onBackToMainMenu={onClose}
          isModal={true}
          onCloseModal={onClose}
          appLanguage={appLanguage}
          onOpenMidiEditor={() => {
            if (onOpenMidiEditor) {
              onOpenMidiEditor();
            }
            onClose();
          }}
          onLaunchDrumPractice={(lessonId, viewTarget, bpm, bars, openModeSelection) => {
            if (onLaunchDrumPractice) {
              onLaunchDrumPractice(lessonId, viewTarget, bpm, bars, openModeSelection);
            }
            onClose();
          }}
        />
      ) : (
        <LearnArticleView
          onBackToMainMenu={onClose}
          isModal={true}
          onCloseModal={onClose}
          appLanguage={appLanguage}
          onOpenMidiEditor={() => {
            if (onOpenMidiEditor) {
              onOpenMidiEditor();
            }
            onClose();
          }}
          onLaunchInGamePractice={(lessonId, subMode) => {
            if (onSelectSubMode) {
              onSelectSubMode(subMode, lessonId);
            }
            onClose();
          }}
        />
      )}
    </div>
  );
};

export default LearnGuideModal;
