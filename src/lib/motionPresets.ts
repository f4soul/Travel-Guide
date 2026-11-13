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
  initial: { opacity: 0, y: -8 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.14, ease: 'easeInOut' },
  },
  transition: { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
};

export const popoverBottom: MotionPreset = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: 8,
    transition: { duration: 0.14, ease: 'easeInOut' },
  },
  transition: { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
};

export const bannerTop: MotionPreset = {
  initial: { opacity: 0, y: -16 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: -12,
    transition: { duration: 0.16, ease: 'easeInOut' },
  },
  transition: { type: 'spring', stiffness: 450, damping: 34, mass: 0.8 },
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
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: 20,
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
    y: -4,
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
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: 4,
    transition: { duration: 0.14, ease: 'easeIn' },
  },
  transition: { duration: 0.16, ease: [0.16, 1, 0.3, 1] },
};

export const tabCrossfade: MotionPreset = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.16, ease: 'easeOut' },
};

/**
 * Directional Toast-Spring preset for an action button appearing at the left of a flex row
 * (e.g. "Отменить несохранённые правки / Сбросить" next to "Закрыть" and "Сохранить").
 * Spacing (pr-2.5) lives inside the overflow-hidden wrapper so width: 0 <-> 'auto' never snaps.
 */
export const inlineActionLeft: MotionPreset = {
  initial: { width: 0, opacity: 0, x: -10 },
  animate: { width: 'auto', opacity: 1, x: 0 },
  exit: {
    width: 0,
    opacity: 0,
    x: 12,
    transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] },
  },
  transition: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 },
};

/**
 * Directional Toast-Spring preset for auxiliary controls appearing at the right of a flex row
 * (e.g. Section Move Up/Down buttons, TOC Collapse/Expand All button).
 * Spacing (pl-1.5 / pl-2) lives inside the overflow-hidden wrapper so width: 0 <-> 'auto' never snaps.
 */
export const inlineActionRight: MotionPreset = {
  initial: { width: 0, opacity: 0 },
  animate: { width: 'auto', opacity: 1 },
  exit: {
    width: 0,
    opacity: 0,
    transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] },
  },
  transition: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 },
};

/**
 * Compact vertical toast-flip for status indicators ("Синхронизировано" <-> "Есть несохранённые правки").
 */
export const statusFlip: MotionPreset = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.12, ease: 'easeIn' },
  },
  transition: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 },
};

/**
 * Directional Toast-Spring preset for composer banners & attachments above an input field
 * (e.g. "Редактирование заметки", attached GPS location, attached file cards in NotesPanel).
 * Uses pure vertical height + y interpolation (no sideways x translation that clips borders in narrow panels).
 */
export const composerTrayItem: MotionPreset = {
  initial: { height: 0, opacity: 0, y: 6 },
  animate: { height: 'auto', opacity: 1, y: 0 },
  exit: {
    height: 0,
    opacity: 0,
    y: 6,
    transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] },
  },
  transition: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 },
};

/**
 * Directional Toast-Spring preset for clear ("×") buttons inside search/filter inputs.
 * Important: target button must use inset-y-0 my-auto (NOT top-1/2 -translate-y-1/2) so transform x never overwrites vertical centering.
 */
export const inputClearBtn: MotionPreset = {
  initial: { opacity: 0, x: 6 },
  animate: { opacity: 1, x: 0 },
  exit: {
    opacity: 0,
    x: 6,
    transition: { duration: 0.13, ease: 'easeIn' },
  },
  transition: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 },
};

/**
 * Directional Toast-Spring preset for inline status badges/icons in a horizontal row
 * (e.g. Offline, Lock, PIN badges in TripPassportCard).
 */
export const inlineBadgeChip: MotionPreset = {
  initial: { width: 0, opacity: 0, x: -6 },
  animate: { width: 'auto', opacity: 1, x: 0 },
  exit: {
    width: 0,
    opacity: 0,
    x: 6,
    transition: { duration: 0.16, ease: [0.32, 0.72, 0, 1] },
  },
  transition: { type: 'spring', stiffness: 460, damping: 34, mass: 0.8 },
};
