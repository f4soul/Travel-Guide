# Migration Blueprint: Travel Guide PWA

This document provides a comprehensive breakdown of the Travel Guide PWA architecture, features, data models, and UI patterns. It is designed to be passed to an AI model (or a developer) to facilitate a 1:1 functional rewrite into a modern web framework (e.g., React, Vue, Svelte) with a modern styling solution (e.g., Tailwind CSS), preserving all existing logic while allowing for future scalability.

## 1. Project Context & Philosophy
- **App Type:** PWA reader for a personal travel guide (`public/guide.md`).
- **Core Use Case:** Independent trips with real-time collaborative notes and bookmarks shared between two (or more) travel companions via Firebase.
- **Access Model:** No complex registration. Users enter a 6-character `tripCode` (acts as a shared password) and a display name. Knowing the code grants read access to the entire trip data.
- **Offline-First:** Must work without an internet connection (e.g., in roaming). The guide text is always accessible; Firestore data syncs when connectivity returns.

## 2. Current Tech Stack (To be replaced)
- **Framework:** Vanilla JavaScript (no framework).
- **Build Tool:** Vite.
- **Styling:** Vanilla CSS with CSS Variables for theming (Light/Dark).
- **Backend:** Firebase (Firestore, Anonymous Auth).
- **Markdown:** `marked.js` for rendering the guide content.
- **Fonts:** Inter (UI) and Literata (Reading content).
- **PWA:** Vanilla Service Worker (`sw.js`) for static asset caching.

## 3. Core Features & Mechanics
1. **Markdown Guide Rendering:**
   - Fetches `guide.md` (or a file specified in `trip-config.json`) and renders it to HTML.
   - Automatically parses headings to generate a Table of Contents (TOC).
   - Injects UI elements (bookmark button, add note button) next to each section header.
2. **Real-time Collaboration:**
   - Uses Firestore real-time listeners (`onSnapshot`) to sync notes and bookmarks across companions instantly.
3. **Bookmarks:**
   - Users can bookmark specific sections of the guide.
   - Differentiates between "my bookmarks" and "companion's bookmarks" visually (e.g., different border, author label).
4. **Notes & Attachments:**
   - Notes are attached to specific guide sections.
   - Support for text and file attachments (images, etc.).
   - Includes a thread-like UI per section.
5. **Search:**
   - Client-side search through the rendered markdown text, highlighting results and jumping to sections.
6. **Customization:**
   - Light/Dark theme toggle.
   - Reading font size adjustment (Small, Normal, Large, Extra Large).
7. **Offline Mode:**
   - Reads notes/bookmarks from Firestore offline cache.
   - Queues writes while offline and syncs automatically upon reconnection.
   - PWA caching for the app shell and markdown file.

## 4. Data Architecture (Firestore)
**Data Ownership Rule (CRITICAL):**
Users can view everyone's content in the shared trip, but can **only modify or delete their own**.
All user-generated documents MUST include `authorId: auth.currentUser?.uid || null`.

**Firestore Paths & Schema:**
```json
trips/{tripCode}/
  meta/info        — { createdAt, author, authorId }
  notes/{noteId}   — { sectionId, title, text, authorId, authorName, createdAt, updatedAt, attachments: Array<{name, type, fileId, url, thumbnail, isFirestore}> }
  bookmarks/{id}   — { sectionId, title, authorId, authorName, createdAt }
  files/{fileId}   — { name, type, size, numChunks, authorId }
    └ chunks/{chunkId} — { data: "base64_string", authorId }
```
*(Note: See `firestore.rules` and `firebase-blueprint.json` in the original repo for the exact security rules implementing the ownership validation).*

## 5. File & Attachment Handling (The Chunking Pattern)
Due to Firestore's 1MB document limit, attachments are NOT stored via Firebase Storage (to keep setup simple). Instead, they are stored directly in Firestore using a chunking mechanism:
- **Images:** Scaled down client-side to generate a max 100x100 base64 thumbnail.
- **Upload:** The original file is read as base64. If large, it is split into ~800KB chunks.
- **Storage:** A parent `files/{fileId}` doc tracks metadata + `numChunks`. Child docs `files/{fileId}/chunks/{index}` store the base64 strings.
- **Download:** The client fetches the parent, then fetches all chunks, concatenates the base64 string, and converts it to a Blob for downloading or displaying via a lightbox.

## 6. Layout & UI/UX Guidelines
**Structure:**
- **Top Header:** App title, active trip code badge, network status indicator, font-size toggle, theme toggle.
- **Main Content:** Centered, readable markdown content.
- **Navigation:**
  - **Mobile:** Bottom Tab Navigation (TOC, Search, Bookmarks, Notes).
  - **Desktop:** Left Sidebar Navigation (`@media (min-width: 768px)`).
- **Panels/Drawers:** Sliding panels for TOC, Search, Bookmarks, and Notes lists. Slide up on mobile, slide in from the left on desktop.

**Mobile Responsiveness Quirks (Must be preserved):**
- Text inputs and textareas MUST have `font-size: 16px` to prevent automatic zoom on focus in iOS Safari.
- Account for safe areas: `env(safe-area-inset-bottom)`.
- Use specific max-width constraints (e.g., testing at 360px-390px widths).

**Theming:**
- CSS Variables drive the theme (e.g., `--bg-color`, `--text-color`, `--accent-color`).
- `public/trip-config.json` allows overriding the primary accent color per trip (e.g., orange for China, blue for Japan).

## 7. App State & Logic Flow
1. **Startup:** Initialize Firebase. Check IndexedDB persistence.
2. **Auth:** `signInAnonymously()`.
3. **Session Check:** Look for `tripCode` and `username` in `localStorage`.
   - If missing: Show the Login Panel (prompts for Name and Trip Code, or allows generating a new random 6-character code).
   - If present: Initialize trip (set up Firestore `onSnapshot` listeners for notes and bookmarks).
4. **Rendering:** Load `trip-config.json` (apply accent colors to CSS variables) -> Load `guide.md` -> Parse to HTML -> Setup DOM listeners.

## 8. Specific Migration Requirements (For the Next Model)
When rewriting this application to a modern stack (e.g., React + Tailwind):
1. **Do not lose the offline-first capability.** Configure Vite PWA (or similar) to cache the UI shell and the `guide.md` file. Ensure Firestore offline persistence is enabled.
2. **Keep the "authorId" security model intact.** The UI must only show "Delete" or "Edit" buttons for items where `item.authorId === currentUser.uid`.
3. **Retain the chunked base64 file upload.** Do not migrate to Firebase Storage unless explicitly requested; the current system uses Firestore chunks to remain self-contained within standard DB limits.
4. **Keep the UI simple and native-feeling.** Avoid heavy component libraries if they break the lightweight PWA feel. Use Tailwind for precise, responsive styling, mapping the existing CSS variables to Tailwind configuration.
5. **Componentize properly:** Break down the massive `app.js` into logical components: `Header`, `MarkdownContent`, `BottomNav`, `TocPanel`, `SearchPanel`, `NotesPanel`, `BookmarkList`, `LoginModal`, etc.
