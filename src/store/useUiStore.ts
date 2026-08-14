import { create } from 'zustand';

export type PanelType = 'toc' | 'search' | 'bookmarks' | 'notes' | null;

export interface HeaderItem {
  id: string;
  title: string;
  level: number;
}

interface UiState {
  activePanel: PanelType;
  activeNoteSection: { id: string, title: string, legacyId?: string } | null;
  headers: HeaderItem[];
  activeSectionId: string | null;
  minimapRightOffset: number;
  setActivePanel: (panel: PanelType) => void;
  setActiveNoteSection: (section: { id: string, title: string, legacyId?: string } | null) => void;
  openNoteThread: (section: { id: string, title: string, legacyId?: string }) => void;
  openNotesList: () => void;
  closePanel: () => void;
  setHeaders: (headers: HeaderItem[]) => void;
  setActiveSectionId: (id: string | null) => void;
  setMinimapRightOffset: (offset: number) => void;
}

export const useUiStore = create<UiState>((set) => ({
  activePanel: null,
  activeNoteSection: null,
  headers: [],
  activeSectionId: null,
  minimapRightOffset: 24,
  setActivePanel: (panel) => set({ activePanel: panel }),
  setActiveNoteSection: (section) => set({ activeNoteSection: section }),
  openNoteThread: (section) => set({ activePanel: 'notes', activeNoteSection: section }),
  openNotesList: () => {
    if (typeof window !== 'undefined' && window.history.state?.panel === 'note-thread') {
      window.history.back();
    } else {
      set({ activePanel: 'notes', activeNoteSection: null });
    }
  },
  closePanel: () => {
    if (typeof window !== 'undefined' && window.history.state?.panel === 'note-thread') {
      window.history.back();
    }
    set({ activePanel: null, activeNoteSection: null });
  },
  setHeaders: (headers) => set({ headers }),
  setActiveSectionId: (id) => set({ activeSectionId: id }),
  setMinimapRightOffset: (offset) => set({ minimapRightOffset: offset }),
}));

