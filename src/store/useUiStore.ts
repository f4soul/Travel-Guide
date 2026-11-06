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

export interface FloatingSectionData {
  id: string;
  title: string;
  level: number;
  legacyId?: string;
  flatId?: string;
  parentTitle?: string;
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
  notesNavDirection: 'direct' | 'from-list' | 'to-list';
  isGuideEditorOpen: boolean;
  editingGuideSection: { title: string; level?: number } | null;
  isAuthModalOpen: boolean;
  floatingSection: FloatingSectionData | null;
  tocFilterQuery: string;
  tocAreAllExpanded: boolean;
  tocExpandableCount: number;
  tocTotalChaptersCount: number;
  tocToggleAll: (() => void) | null;
  searchQuery: string;
  setFloatingSection: (data: FloatingSectionData | null) => void;
  setShowLibrary: (show: boolean) => void;
  setActivePanel: (panel: PanelType) => void;
  setActiveNoteSection: (section: ActiveNoteSection | null) => void;
  setNotesSortOrder: (order: 'guide' | 'recent') => void;
  setNotesSectionsCount: (count: number) => void;
  openNoteThread: (section: ActiveNoteSection, fromList?: boolean) => void;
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
  openGuideEditor: (section?: { title: string; level?: number } | null) => void;
  closeGuideEditor: () => void;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  setTocFilterQuery: (query: string) => void;
  setTocHeaderState: (state: {
    areAllExpanded: boolean;
    expandableCount: number;
    totalChaptersCount: number;
    toggleAll: (() => void) | null;
  }) => void;
  setSearchQuery: (query: string) => void;
}

export const useUiStore = create<UiState>((set, get) => ({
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
  notesNavDirection: 'direct',
  isGuideEditorOpen: false,
  editingGuideSection: null,
  isAuthModalOpen: false,
  floatingSection: null,
  tocFilterQuery: '',
  tocAreAllExpanded: false,
  tocExpandableCount: 0,
  tocTotalChaptersCount: 0,
  tocToggleAll: null,
  searchQuery: '',
  setFloatingSection: (data) => set({ floatingSection: data }),
  setShowLibrary: (show) => set({ showLibrary: show }),
  setActivePanel: (panel: PanelType) => set({ activePanel: panel }),
  setActiveNoteSection: (section) => set({ activeNoteSection: section }),
  setNotesSortOrder: (order) => set({ notesSortOrder: order }),
  setNotesSectionsCount: (count) => set({ notesSectionsCount: count }),
  openNoteThread: (section, fromList = false) =>
    set({
      activePanel: 'notes',
      activeNoteSection: section,
      notesNavDirection: fromList ? 'from-list' : 'direct',
    }),
  openNotesList: () => {
    if (typeof window !== 'undefined' && window.history.state?.panel === 'note-thread') {
      window.history.replaceState(null, '');
    }
    const wasInThread = get().activePanel === 'notes' && get().activeNoteSection !== null;
    set({
      activePanel: 'notes',
      activeNoteSection: null,
      notesNavDirection: wasInThread ? 'to-list' : 'direct',
    });
  },
  closePanel: () => {
    if (typeof window !== 'undefined' && window.history.state?.panel === 'note-thread') {
      window.history.replaceState(null, '');
    }
    set({ activePanel: null });
    // Clean up activeNoteSection after panel slide-down animation (300ms) completes to prevent flashing notes list
    setTimeout(() => {
      if (useUiStore.getState().activePanel === null) {
        set({ activeNoteSection: null, notesNavDirection: 'direct' });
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
  openGuideEditor: (section = null) => set({ isGuideEditorOpen: true, editingGuideSection: section }),
  closeGuideEditor: () => set({ isGuideEditorOpen: false, editingGuideSection: null }),
  openAuthModal: () => set({ isAuthModalOpen: true }),
  closeAuthModal: () => set({ isAuthModalOpen: false }),
  setTocFilterQuery: (tocFilterQuery) => set({ tocFilterQuery }),
  setTocHeaderState: (state) =>
    set({
      tocAreAllExpanded: state.areAllExpanded,
      tocExpandableCount: state.expandableCount,
      tocTotalChaptersCount: state.totalChaptersCount,
      tocToggleAll: state.toggleAll,
    }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
}));


