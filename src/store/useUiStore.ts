import { create } from 'zustand';

export type PanelType = 'toc' | 'search' | 'bookmarks' | 'notes' | 'map' | 'weather' | null;

export interface HeaderItem {
  id: string;
  title: string;
  level: number;
}

interface UiState {
  showLibrary: boolean;
  activePanel: PanelType;
  activeNoteSection: { id: string, title: string, legacyId?: string } | null;
  headers: HeaderItem[];
  activeSectionId: string | null;
  minimapRightOffset: number;
  isSelectingLocation: boolean;
  pendingNoteLocation: { lat: number, lng: number, name?: string } | null;
  notesSortOrder: 'guide' | 'recent';
  notesSectionsCount: number;
  setShowLibrary: (show: boolean) => void;
  setActivePanel: (panel: PanelType) => void;
  setActiveNoteSection: (section: { id: string, title: string, legacyId?: string } | null) => void;
  setNotesSortOrder: (order: 'guide' | 'recent') => void;
  setNotesSectionsCount: (count: number) => void;
  openNoteThread: (section: { id: string, title: string, legacyId?: string }) => void;
  openNotesList: () => void;
  closePanel: () => void;
  setHeaders: (headers: HeaderItem[]) => void;
  setActiveSectionId: (id: string | null) => void;
  setMinimapRightOffset: (offset: number) => void;
  setIsSelectingLocation: (val: boolean) => void;
  setPendingNoteLocation: (location: { lat: number, lng: number, name?: string } | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  showLibrary: false,
  activePanel: null,
  activeNoteSection: null,
  headers: [],
  activeSectionId: null,
  minimapRightOffset: 24,
  isSelectingLocation: false,
  pendingNoteLocation: null,
  notesSortOrder: 'guide',
  notesSectionsCount: 0,
  setShowLibrary: (show) => set({ showLibrary: show }),
  setActivePanel: (panel) => set({ activePanel: panel }),
  setActiveNoteSection: (section) => set({ activeNoteSection: section }),
  setNotesSortOrder: (order) => set({ notesSortOrder: order }),
  setNotesSectionsCount: (count) => set({ notesSectionsCount: count }),
  openNoteThread: (section) => set({ activePanel: 'notes', activeNoteSection: section }),
  openNotesList: () => {
    if (typeof window !== 'undefined' && window.history.state?.panel === 'note-thread') {
      (window as any).__PROGRAMMATIC_BACK__ = true;
      window.history.back();
    } else {
      set({ activePanel: 'notes', activeNoteSection: null });
    }
  },
  closePanel: () => {
    if (typeof window !== 'undefined' && window.history.state?.panel === 'note-thread') {
      (window as any).__PROGRAMMATIC_BACK__ = true;
      window.history.back();
    }
    set({ activePanel: null });
    // Clean up activeNoteSection after panel slide-down animation (300ms) completes to prevent flashing notes list
    setTimeout(() => {
      if (useUiStore.getState().activePanel === null) {
        set({ activeNoteSection: null });
      }
    }, 350);
  },
  setHeaders: (headers) => set({ headers }),
  setActiveSectionId: (id) => set({ activeSectionId: id }),
  setMinimapRightOffset: (offset) => set({ minimapRightOffset: offset }),
  setIsSelectingLocation: (val) => set({ isSelectingLocation: val }),
  setPendingNoteLocation: (location) => set({ pendingNoteLocation: location }),
}));

