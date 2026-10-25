import type { Transition, TargetAndTransition } from 'framer-motion';

type Preset = { initial: TargetAndTransition; animate: TargetAndTransition; exit: TargetAndTransition; transition: Transition };

export const backdropFade: Preset = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.2 } };

export const popoverTop: Preset = { initial: { opacity: 0, y: -16, scale: 0.95 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -12, scale: 0.95, transition: { duration: 0.18, ease: 'easeInOut' } }, transition: { type: 'spring', stiffness: 450, damping: 32, mass: 0.8 } };

export const popoverBottom: Preset = { initial: { opacity: 0, y: 24, scale: 0.95 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 16, scale: 0.95, transition: { duration: 0.18, ease: 'easeInOut' } }, transition: { type: 'spring', stiffness: 450, damping: 32, mass: 0.8 } };

export const selectList: Preset = { initial: { opacity: 0, scale: 0.95, y: -5 }, animate: { opacity: 1, scale: 1, y: 0 }, exit: { opacity: 0, scale: 0.95, y: -5 }, transition: { duration: 0.15 } };

export const segmentedSpring: Transition = { type: 'spring', bounce: 0.15, duration: 0.5 };

export const sheetExpandOverlay: Preset = { 
  initial: { opacity: 0, y: 36 }, 
  animate: { opacity: 1, y: 0 }, 
  exit: { 
    opacity: 0, 
    y: 28, 
    transition: { type: 'spring', stiffness: 340, damping: 28, mass: 0.8 } 
  }, 
  transition: { type: 'spring', stiffness: 350, damping: 28, mass: 0.8 } 
};
