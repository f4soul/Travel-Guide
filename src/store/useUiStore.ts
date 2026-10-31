import { create } from 'zustand';

export type PanelType = 'toc' | 'search' | 'bookmarks' | 'notes' | 'map' | 'weather' | null;

export interface HeaderItem {
  id: string;
  title: string;
  level: number;
  flatId?: string;
  legacyId?: string;
  parentTitle?: string;
  parentId?: string;
  breadcrumb?: string;
  isExplicitId?: boolean;
}

export interface ActiveNoteSection {
  id: string;
  title: string;
  legacyId?: string;
  flatId?: string;
  parentTitle?: string;
  breadcrumb?: string;
  isOrphan?: boolean;
}

interface UiState {
  showLibrary: boolean;
  activePanel: PanelType;
  activeNoteSection: ActiveNoteSection | null;
  headers: HeaderItem[];
  activeSectionId: string | null;
  minimapRightOffset: number;
  isMobileScrubbing: boolean;
  isSelectingLocation: boolean;
  isMapExpanded: boolean;
  pendingNoteLocation: { lat: number, lng: number, name?: string } | null;
  notesSortOrder: 'guide' | 'recent';
  notesSectionsCount: number;
  setShowLibrary: (show: boolean) => void;
  setActivePanel: (panel: PanelType) => void;
  setActiveNoteSection: (section: ActiveNoteSection | null) => void;
  setNotesSortOrder: (order: 'guide' | 'recent') => void;
  setNotesSectionsCount: (count: number) => void;
  openNoteThread: (section: ActiveNoteSection) => void;
  openNotesList: () => void;
  closePanel: () => void;
  setHeaders: (headers: HeaderItem[]) => void;
  setActiveSectionId: (id: string | null) => void;
  setMinimapRightOffset: (offset: number) => void;
  setIsMobileScrubbing: (val: boolean) => void;
  setIsSelectingLocation: (val: boolean) => void;
  setIsMapExpanded: (val: boolean) => void;
  toggleMapExpanded: () => void;
  setPendingNoteLocation: (location: { lat: number, lng: number, name?: string } | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  showLibrary: false,
  activePanel: null,
  activeNoteSection: null,
  headers: [],
  activeSectionId: null,
  minimapRightOffset: 24,
  isMobileScrubbing: false,
  isSelectingLocation: false,
  isMapExpanded: false,
  pendingNoteLocation: null,
  notesSortOrder: 'guide',
  notesSectionsCount: 0,
  setShowLibrary: (show) => set({ showLibrary: show }),
  setActivePanel: (panel: PanelType) => set({ activePanel: panel }),
  setActiveNoteSection: (section) => set({ activeNoteSection: section }),
  setNotesSortOrder: (order) => set({ notesSortOrder: order }),
  setNotesSectionsCount: (count) => set({ notesSectionsCount: count }),
  openNoteThread: (section) => set({ activePanel: 'notes', activeNoteSection: section }),
  openNotesList: () => {
    if (typeof window !== 'undefined' && window.history.state?.panel === 'note-thread') {
      window.history.replaceState(null, '');
    }
    set({ activePanel: 'notes', activeNoteSection: null });
  },
  closePanel: () => {
    if (typeof window !== 'undefined' && window.history.state?.panel === 'note-thread') {
      window.history.replaceState(null, '');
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
  setIsMobileScrubbing: (val) => set({ isMobileScrubbing: val }),
  setIsSelectingLocation: (val) => set({ isSelectingLocation: val }),
  setIsMapExpanded: (val) => set({ isMapExpanded: val }),
  toggleMapExpanded: () => set((s) => ({ isMapExpanded: !s.isMapExpanded })),
  setPendingNoteLocation: (location) => set({ pendingNoteLocation: location }),
}));

