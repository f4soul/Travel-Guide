import type { Transition, TargetAndTransition } from 'framer-motion';

export type MotionPreset = {
  initial: TargetAndTransition;
  animate: TargetAndTransition;
  exit: TargetAndTransition;
  transition: Transition;
};

export const backdropFade: MotionPreset = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.2, ease: 'easeOut' },
};

export const modalSpring: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 32,
  mass: 0.8,
};

export const modalPanel: MotionPreset = {
  initial: { opacity: 0, y: 32 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: 20,
    transition: { duration: 0.16, ease: 'easeInOut' },
  },
  transition: modalSpring,
};

export const popoverTop: MotionPreset = {
  initial: { opacity: 0, y: -16, scale: 0.95 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: {
    opacity: 0,
    y: -12,
    scale: 0.95,
    transition: { duration: 0.18, ease: 'easeInOut' },
  },
  transition: { type: 'spring', stiffness: 450, damping: 32, mass: 0.8 },
};

export const popoverBottom: MotionPreset = {
  initial: { opacity: 0, y: 24, scale: 0.95 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: {
    opacity: 0,
    y: 16,
    scale: 0.95,
    transition: { duration: 0.18, ease: 'easeInOut' },
  },
  transition: { type: 'spring', stiffness: 450, damping: 32, mass: 0.8 },
};

export const bannerTop: MotionPreset = {
  initial: { opacity: 0, y: -24, scale: 0.95 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: {
    opacity: 0,
    y: -16,
    scale: 0.95,
    transition: { duration: 0.18, ease: 'easeInOut' },
  },
  transition: { type: 'spring', stiffness: 450, damping: 32, mass: 0.8 },
};

export const selectList: MotionPreset = {
  initial: { opacity: 0, y: -6 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.14, ease: 'easeInOut' },
  },
  transition: { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
};

export const segmentedSpring: Transition = {
  type: 'spring',
  stiffness: 400,
  damping: 30,
  mass: 0.8,
};

export const sheetExpandOverlay: MotionPreset = {
  initial: { opacity: 0, y: 36, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: {
    opacity: 0,
    y: 24,
    scale: 0.98,
    transition: { duration: 0.18, ease: 'easeInOut' },
  },
  transition: modalSpring,
};

export const cardItem: MotionPreset = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: 12,
    transition: { duration: 0.16, ease: 'easeInOut' },
  },
  transition: { type: 'spring', stiffness: 450, damping: 32, mass: 0.8 },
};

export const fabPop: MotionPreset = {
  initial: { scale: 0, opacity: 0 },
  animate: { scale: 1, opacity: 1 },
  exit: {
    scale: 0,
    opacity: 0,
    transition: { duration: 0.16, ease: 'easeInOut' },
  },
  transition: { type: 'spring', stiffness: 450, damping: 28, mass: 0.8 },
};

export const screenOverlay: MotionPreset = {
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: 16,
    transition: { duration: 0.18, ease: 'easeInOut' },
  },
  transition: modalSpring,
};

export const panelSectionFade: MotionPreset = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.1, ease: 'easeIn' },
  },
  transition: { duration: 0.16, ease: 'easeOut' },
};

export const noteMessageItem: MotionPreset = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    scale: 0.95,
    transition: { duration: 0.15, ease: 'easeInOut' },
  },
  transition: { type: 'spring', stiffness: 420, damping: 32, mass: 0.8 },
};

export const toastBottom: MotionPreset = {
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: 20,
    transition: { duration: 0.15, ease: 'easeIn' },
  },
  transition: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 },
};

export const toastTop: MotionPreset = {
  initial: { opacity: 0, y: -24 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: -16,
    transition: { duration: 0.15, ease: 'easeIn' },
  },
  transition: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 },
};

export const headerBadgeToast: MotionPreset = {
  initial: { opacity: 0, scale: 0.65 },
  animate: { opacity: 1, scale: 1 },
  exit: {
    opacity: 0,
    scale: 0.65,
    transition: { duration: 0.13, ease: 'easeOut' },
  },
  transition: { type: 'spring', stiffness: 500, damping: 30, mass: 0.7 },
};

export const mobileActionTray: MotionPreset = {
  initial: { opacity: 0, y: 10, scale: 0.95 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: {
    opacity: 0,
    y: 6,
    scale: 0.95,
    transition: { duration: 0.14, ease: 'easeIn' },
  },
  transition: { type: 'spring', stiffness: 450, damping: 32, mass: 0.8 },
};

export const tabCrossfade: MotionPreset = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.16, ease: 'easeOut' },
};



