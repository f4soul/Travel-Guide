import { initializeApp } from 'firebase/app';
import { getFirestore, enableIndexedDbPersistence, collection, doc, onSnapshot, setDoc, deleteDoc } from 'firebase/firestore';
import defaultFirebaseConfig from './firebase-applet-config.json';

const getFirebaseConfig = () => {
    return {
        projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || defaultFirebaseConfig.projectId,
        appId: import.meta.env.VITE_FIREBASE_APP_ID || defaultFirebaseConfig.appId,
        apiKey: import.meta.env.VITE_FIREBASE_API_KEY || defaultFirebaseConfig.apiKey,
        authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || defaultFirebaseConfig.authDomain,
        storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || defaultFirebaseConfig.storageBucket,
        messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || defaultFirebaseConfig.messagingSenderId,
        measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || defaultFirebaseConfig.measurementId,
        firestoreDatabaseId: import.meta.env.VITE_FIREBASE_DATABASE_ID || defaultFirebaseConfig.firestoreDatabaseId
    };
};

const fbApp = initializeApp(getFirebaseConfig());
const dbConfig = getFirebaseConfig();
const db = dbConfig.firestoreDatabaseId ? getFirestore(fbApp, dbConfig.firestoreDatabaseId) : getFirestore(fbApp);


enableIndexedDbPersistence(db).catch((err) => {
    console.error("Firebase persistence error:", err);
});

// Application State
const appState = {
    username: localStorage.getItem('guide_username') || '',
    tripCode: localStorage.getItem('guide_tripcode') || '',
    bookmarks: [], 
    notes: {}, 
    currentPanel: null,
    headersData: [],
    unsubBookmarks: null,
    unsubNotes: null,
    config: {
        title: "Путеводитель",
        shortTitle: "Путеводитель",
        subtitle: "",
        accentColor: "#c1440e",
        accentColorDark: "#e35a1c",
        guideFile: "/guide.md"
    }
};

function generateTripCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

function timeAgo(ts) {
    if (!ts) return '';
    const rtf = new Intl.RelativeTimeFormat('ru', { numeric: 'auto' });
    const diff = (ts - Date.now()) / 1000;
    if (Math.abs(diff) < 60) return 'только что';
    if (Math.abs(diff) < 3600) return rtf.format(Math.round(diff / 60), 'minute');
    if (Math.abs(diff) < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
    return rtf.format(Math.round(diff / 86400), 'day');
}

function getAvatarHtml(name) {
    const initial = (name || '?').charAt(0).toUpperCase();
    const colors = ['#c1440e', '#c9a24b', '#4b83c9', '#558763', '#a75b8a'];
    let hash = 0;
    for (let i = 0; i < (name || '').length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    const color = colors[Math.abs(hash) % colors.length];
    
    return `<div style="width: 24px; height: 24px; border-radius: 50%; background: ${color}; color: white; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: bold; flex-shrink: 0; margin-top: 2px;">${initial}</div>`;
}

const appLogic = {
    loadConfig: async () => {
        try {
            const response = await fetch('/trip-config.json');
            if (response.ok) {
                const configData = await response.json();
                appState.config = { ...appState.config, ...configData };
            }
        } catch (e) {
            console.warn('Failed to load trip-config.json, using defaults', e);
        }
        
        document.title = appState.config.title;
        const headerTitle = document.querySelector('.header-title');
        if (headerTitle) headerTitle.textContent = appState.config.shortTitle;
        
        document.documentElement.style.setProperty('--accent-color-light', appState.config.accentColor);
        document.documentElement.style.setProperty('--accent-color-dark', appState.config.accentColorDark);
    },

    init: async () => {
        await appLogic.loadConfig();
        appLogic.initTheme();
        appLogic.setupNetworkIndicator();
        await appLogic.loadContent();
        appLogic.setupEventListeners();
        appLogic.registerServiceWorker();
        
        const authModal = document.getElementById('auth-modal');
        if (!appState.username || !appState.tripCode) {
            authModal.classList.add('active');
            
            if (!navigator.onLine) {
                const authDesc = document.getElementById('auth-description');
                if (authDesc) {
                    authDesc.innerHTML = '<strong>Нет связи.</strong> Путеводитель доступен, но совместные заметки появятся, когда будет интернет.<br><br>Вы можете задать имя и код поездки прямо сейчас.';
                }
            }
        } else {
            authModal.classList.remove('active');
            appLogic.setupFirebaseListeners();
            document.getElementById('trip-code-display').style.display = 'inline-flex';
            document.getElementById('trip-code-text').textContent = appState.tripCode;
        }
    },

    setupNetworkIndicator: () => {
        const indicator = document.getElementById('network-indicator');
        if (!indicator) return;
        
        const updateStatus = () => {
            if (navigator.onLine) {
                indicator.style.backgroundColor = '#22c55e'; // Green
                indicator.title = 'В сети';
            } else {
                indicator.style.backgroundColor = '#9ca3af'; // Gray
                indicator.title = 'Офлайн';
            }
        };
        
        window.addEventListener('online', updateStatus);
        window.addEventListener('offline', updateStatus);
        updateStatus();
    },

    startTrip: (isNew) => {
        const nameInput = document.getElementById('auth-username').value.trim();
        let codeInput = document.getElementById('auth-tripcode').value.trim().toUpperCase();
        
        if (!nameInput) {
            alert('Пожалуйста, введите ваше имя');
            return;
        }
        
        if (isNew) {
            codeInput = generateTripCode();
        } else if (!codeInput) {
            alert('Пожалуйста, введите код поездки');
            return;
        }
        
        appState.username = nameInput;
        appState.tripCode = codeInput;
        localStorage.setItem('guide_username', nameInput);
        localStorage.setItem('guide_tripcode', codeInput);
        
        document.getElementById('auth-modal').classList.remove('active');
        document.getElementById('trip-code-display').style.display = 'inline-flex';
        document.getElementById('trip-code-text').textContent = appState.tripCode;
        
        appLogic.setupFirebaseListeners();
    },

    copyTripCode: () => {
        navigator.clipboard.writeText(appState.tripCode).then(() => {
            appLogic.showToast('Код скопирован: ' + appState.tripCode);
        });
    },

    setupFirebaseListeners: () => {
        if (appState.unsubBookmarks) appState.unsubBookmarks();
        if (appState.unsubNotes) appState.unsubNotes();
        
        const bookmarksRef = collection(db, 'trips', appState.tripCode, 'bookmarks');
        appState.unsubBookmarks = onSnapshot(bookmarksRef, (snapshot) => {
            appState.bookmarks = [];
            snapshot.forEach(doc => {
                appState.bookmarks.push({ id: doc.id, ...doc.data() });
            });
            appLogic.renderBookmarks();
            appLogic.syncHeaderActionIcons();
        });
        
        const notesRef = collection(db, 'trips', appState.tripCode, 'notes');
        appState.unsubNotes = onSnapshot(notesRef, (snapshot) => {
            appState.notes = {};
            snapshot.forEach(doc => {
                appState.notes[doc.id] = doc.data();
            });
            appLogic.renderNotesList();
            appLogic.syncHeaderActionIcons();
        });
    },

    initTheme: () => {
        const theme = localStorage.getItem('guide_theme') || 'light';
        const body = document.documentElement;
        if (theme === 'dark') {
            body.setAttribute('data-theme', 'dark');
            document.querySelector('.sun-icon').style.display = 'none';
            document.querySelector('.moon-icon').style.display = 'block';
            document.getElementById('theme-color-meta').content = '#171412';
        }
    },

    toggleTheme: () => {
        const body = document.documentElement;
        const isDark = body.getAttribute('data-theme') === 'dark';
        
        if (isDark) {
            body.removeAttribute('data-theme');
            localStorage.setItem('guide_theme', 'light');
            document.querySelector('.sun-icon').style.display = 'block';
            document.querySelector('.moon-icon').style.display = 'none';
            document.getElementById('theme-color-meta').content = '#faf8f5';
        } else {
            body.setAttribute('data-theme', 'dark');
            localStorage.setItem('guide_theme', 'dark');
            document.querySelector('.sun-icon').style.display = 'none';
            document.querySelector('.moon-icon').style.display = 'block';
            document.getElementById('theme-color-meta').content = '#171412';
        }
    },

    loadContent: async () => {
        try {
            const response = await fetch(appState.config.guideFile);
            if (!response.ok) throw new Error('Markdown load failed');
            const markdownText = await response.text();
            
            marked.setOptions({ breaks: true });
            const htmlContent = marked.parse(markdownText);
            document.getElementById('content').innerHTML = htmlContent;
            
            appLogic.processHeaders();
            
            // Срабатывание скролла, чтобы обновить прогресс чтения
            setTimeout(() => window.dispatchEvent(new Event('scroll')), 100);
        } catch (e) {
            document.getElementById('content').innerHTML = '<div class="empty-state" style="display:block">Не удалось загрузить путеводитель. Проверьте подключение, если вы зашли впервые.</div>';
            console.error(e);
        }
    },

    processHeaders: () => {
        const content = document.getElementById('content');
        const headers = content.querySelectorAll('h1, h2, h3');
        const tocList = document.getElementById('toc-list');
        
        appState.headersData = [];
        tocList.innerHTML = '';
        
        if (appLogic.headerObserver) {
            appLogic.headerObserver.disconnect();
        }
        
        appLogic.headerObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    document.querySelectorAll('.toc-list a').forEach(a => {
                        a.style.color = '';
                        a.style.backgroundColor = '';
                    });
                    const id = entry.target.id;
                    const link = document.querySelector(`.toc-list a[data-id="${id}"]`);
                    if (link) {
                        link.style.color = 'var(--accent-color)';
                        if (appState.currentPanel === 'toc') {
                            link.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }
                    }
                }
            });
        }, { rootMargin: '-10% 0px -80% 0px' });

        headers.forEach((h, index) => {
            const id = 'section-' + index;
            h.id = id;
            const title = h.textContent.trim();
            
            appState.headersData.push({ id, title, level: h.tagName.toLowerCase() });

            const li = document.createElement('li');
            li.className = `toc-${h.tagName.toLowerCase()}`;
            const a = document.createElement('a');
            a.href = 'javascript:void(0)';
            a.dataset.id = id;
            a.textContent = title;
            a.onclick = () => appLogic.scrollToSection(id);
            li.appendChild(a);
            tocList.appendChild(li);

            const actions = document.createElement('div');
            actions.className = 'header-actions';
            actions.innerHTML = `
                <button class="action-btn btn-bookmark" data-id="${id}" onclick="app.toggleBookmark('${id}', '${title.replace(/'/g, "\\'")}')" aria-label="Закладка">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>
                </button>
                <button class="action-btn btn-note" data-id="${id}" onclick="app.openNoteModal('${id}', '${title.replace(/'/g, "\\'")}')" aria-label="Заметка">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                </button>
            `;
            h.appendChild(actions);
            
            appLogic.headerObserver.observe(h);
        });

        appLogic.syncHeaderActionIcons();
    },

    syncHeaderActionIcons: () => {
        document.querySelectorAll('.btn-bookmark').forEach(btn => {
            const isBookmarked = appState.bookmarks.some(b => b.id === btn.dataset.id);
            btn.classList.toggle('active-bookmark', isBookmarked);
        });
        
        document.querySelectorAll('.btn-note').forEach(btn => {
            const hasNote = !!appState.notes[btn.dataset.id];
            btn.classList.toggle('active-note', hasNote);
        });
    },

    scrollToSection: (id) => {
        appLogic.closeAllPanels();
        const el = document.getElementById(id);
        if (el) {
            const headerOffset = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) + 10;
            const elementPosition = el.getBoundingClientRect().top;
            const offsetPosition = elementPosition + window.pageYOffset - headerOffset;
            
            window.scrollTo({
                 top: offsetPosition,
                 behavior: 'smooth'
            });

            el.classList.add('highlight-flash');
            setTimeout(() => el.classList.remove('highlight-flash'), 2000);
        }
    },

    setupEventListeners: () => {
        let isReadingProgressTicking = false;
        const scrollToTopBtn = document.getElementById('scroll-to-top');
        const updateReadingProgress = () => {
            const scrollTop = window.scrollY;
            const docHeight = document.documentElement.scrollHeight - window.innerHeight;
            const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
            const bar = document.getElementById('reading-progress-bar');
            if (bar) bar.style.width = Math.min(100, Math.max(0, progress)) + '%';
            
            if (scrollToTopBtn) {
                if (scrollTop > 300) {
                    scrollToTopBtn.classList.add('visible');
                } else {
                    scrollToTopBtn.classList.remove('visible');
                }
            }
            
            isReadingProgressTicking = false;
        };

        const onScroll = () => {
            if (!isReadingProgressTicking) {
                window.requestAnimationFrame(updateReadingProgress);
                isReadingProgressTicking = true;
            }
        };

        window.addEventListener('scroll', onScroll, { passive: true });
        setTimeout(updateReadingProgress, 100);

        if (scrollToTopBtn) {
            scrollToTopBtn.addEventListener('click', () => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        }

        document.getElementById('theme-toggle').addEventListener('click', appLogic.toggleTheme);
        
        let touchStartX = 0;
        let touchStartY = 0;
        
        document.addEventListener('touchstart', (e) => {
            touchStartX = e.changedTouches[0].screenX;
            touchStartY = e.changedTouches[0].screenY;
        }, {passive: true});
        
        document.addEventListener('touchend', (e) => {
            const touchEndX = e.changedTouches[0].screenX;
            const touchEndY = e.changedTouches[0].screenY;
            
            const deltaX = touchEndX - touchStartX;
            const deltaY = touchEndY - touchStartY;
            
            if (Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
                if (touchStartX < 30 && deltaX > 50) {
                    if (!appState.currentPanel) appLogic.togglePanel('toc');
                } else if (appState.currentPanel === 'toc' && deltaX < -50) {
                    appLogic.closeAllPanels();
                }
            }
        }, {passive: true});
        
        const searchInput = document.getElementById('search-input');
        const searchResults = document.getElementById('search-results');
        
        searchInput.addEventListener('input', (e) => {
            const query = e.target.value.toLowerCase().trim();
            searchResults.innerHTML = '';
            
            if (query.length < 2) return;

            const elements = document.getElementById('content').querySelectorAll('p, li, blockquote');
            let matchCount = 0;

            elements.forEach(el => {
                if (matchCount > 30) return;
                const text = el.textContent || '';
                
                if (text.toLowerCase().includes(query)) {
                    matchCount++;
                    
                    let prev = el.previousElementSibling;
                    let sectionTitle = 'Раздел';
                    let sectionId = '';
                    
                    while (prev) {
                        if (prev.tagName.match(/^H[1-3]$/)) {
                            sectionTitle = prev.childNodes[0].textContent;
                            sectionId = prev.id;
                            break;
                        }
                        prev = prev.previousElementSibling;
                    }

                    const div = document.createElement('div');
                    div.className = 'search-result-item';
                    
                    const index = text.toLowerCase().indexOf(query);
                    const start = Math.max(0, index - 40);
                    const end = Math.min(text.length, index + query.length + 40);
                    let snippet = text.substring(start, end);
                    if (start > 0) snippet = '...' + snippet;
                    if (end < text.length) snippet = snippet + '...';

                    const highlightRegex = new RegExp(`(${query})`, 'gi');
                    snippet = snippet.replace(highlightRegex, '<strong style="color:var(--accent-color)">$1</strong>');

                    div.innerHTML = `
                        <div class="search-result-title">${sectionTitle}</div>
                        <div class="search-result-text">${snippet}</div>
                    `;
                    
                    div.onclick = () => {
                        if (sectionId) {
                            appLogic.scrollToSection(sectionId);
                        } else {
                            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            appLogic.closeAllPanels();
                        }
                    };
                    searchResults.appendChild(div);
                }
            });
            
            if (matchCount === 0) {
                searchResults.innerHTML = '<div class="empty-state" style="display:block; padding: 20px;">Ничего не найдено</div>';
            }
        });
    },

    togglePanel: (panelId) => {
        const panel = document.getElementById(`${panelId}-panel`);
        const navItem = document.querySelector(`.nav-item[onclick*="${panelId}"]`);
        
        const isCurrentlyOpen = panel.classList.contains('open');
        appLogic.closeAllPanels();
        
        if (!isCurrentlyOpen) {
            panel.classList.add('open');
            navItem.classList.add('active');
            appState.currentPanel = panelId;
            
            if (panelId === 'toc') {
                document.getElementById('toc-overlay').classList.add('active');
                const activeLink = document.querySelector('.toc-list a[style*="color: var(--accent-color)"]');
                if (activeLink) activeLink.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
            if (panelId === 'search') {
                setTimeout(() => document.getElementById('search-input').focus(), 300);
            }
        }
    },

    closeAllPanels: () => {
        document.querySelectorAll('.panel, .side-panel').forEach(p => p.classList.remove('open'));
        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
        const overlay = document.getElementById('toc-overlay');
        if(overlay) overlay.classList.remove('active');
        appState.currentPanel = null;
    },

    toggleBookmark: async (id, title) => {
        if (!appState.tripCode) return;
        
        const bookmarkRef = doc(db, 'trips', appState.tripCode, 'bookmarks', id);
        const existing = appState.bookmarks.find(b => b.id === id);
        
        try {
            if (existing) {
                await deleteDoc(bookmarkRef);
                appLogic.showToast('Удалено из закладок');
            } else {
                await setDoc(bookmarkRef, {
                    title,
                    authorName: appState.username,
                    updatedAt: Date.now()
                });
                appLogic.showToast('Добавлено в закладки');
            }
        } catch (e) {
            console.error(e);
            appLogic.showToast('Ошибка при сохранении. Проверьте интернет.');
        }
    },

    renderBookmarks: () => {
        const list = document.getElementById('bookmarks-list');
        const empty = document.getElementById('bookmarks-empty');
        list.innerHTML = '';
        
        if (appState.bookmarks.length === 0) {
            empty.style.display = 'block';
            return;
        }
        
        empty.style.display = 'none';
        appState.bookmarks.forEach(b => {
            const isSomeoneElse = b.authorName !== appState.username;
            const borderStyle = isSomeoneElse ? 'border-left: 3px solid var(--accent-color); padding-left: 8px;' : '';
            const authorLabel = isSomeoneElse ? `<strong>${b.authorName}</strong>, ` : 'Вы, ';
            const timeStr = timeAgo(b.updatedAt);
            
            const li = document.createElement('li');
            li.innerHTML = `
                <div style="display: flex; gap: 12px; align-items: flex-start; ${borderStyle}; width: 100%;">
                    ${getAvatarHtml(b.authorName)}
                    <div style="flex: 1; min-width: 0;">
                        <h4 style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${b.title}</h4>
                        <div style="font-size: 11px; color: var(--text-muted); margin-top: 4px;">
                            ${authorLabel}${timeStr}
                        </div>
                    </div>
                    <button class="delete-list-btn" aria-label="Удалить закладку">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px; height:16px;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                </div>
            `;
            li.onclick = () => appLogic.scrollToSection(b.id);
            li.querySelector('.delete-list-btn').onclick = (e) => {
                e.stopPropagation();
                li.classList.add('list-item-removing');
                setTimeout(() => {
                    appLogic.toggleBookmark(b.id, b.title);
                }, 250);
            };
            list.appendChild(li);
        });
    },

    openNoteModal: (id, title) => {
        document.getElementById('note-modal-title').textContent = title;
        document.getElementById('note-textarea').value = appState.notes[id] ? appState.notes[id].text : '';
        document.getElementById('note-edit-modal').dataset.currentId = id;
        document.getElementById('note-edit-modal').classList.add('active');
        document.getElementById('note-textarea').focus();
    },

    closeNoteModal: () => {
        document.getElementById('note-edit-modal').classList.remove('active');
    },

    deleteNoteDirectly: async (id) => {
        if (!appState.tripCode) return;
        const noteRef = doc(db, 'trips', appState.tripCode, 'notes', id);
        try {
            await deleteDoc(noteRef);
            appLogic.showToast('Заметка удалена');
        } catch(e) {
            console.error(e);
            appLogic.showToast('Ошибка при удалении. Проверьте интернет.');
        }
    },

    saveNote: async () => {
        const id = document.getElementById('note-edit-modal').dataset.currentId;
        const text = document.getElementById('note-textarea').value.trim();
        const headerData = appState.headersData.find(h => h.id === id);
        
        if (!appState.tripCode) return;
        
        const noteRef = doc(db, 'trips', appState.tripCode, 'notes', id);
        
        try {
            if (text) {
                await setDoc(noteRef, {
                    text: text,
                    title: headerData ? headerData.title : 'Раздел',
                    authorName: appState.username,
                    updatedAt: Date.now()
                });
                appLogic.showToast('Заметка сохранена');
            } else {
                await deleteDoc(noteRef);
                appLogic.showToast('Заметка удалена');
            }
            appLogic.closeNoteModal();
        } catch(e) {
            console.error(e);
            appLogic.showToast('Ошибка при сохранении. Проверьте интернет.');
        }
    },

    renderNotesList: () => {
        const list = document.getElementById('notes-list');
        const empty = document.getElementById('notes-empty');
        list.innerHTML = '';
        
        const noteIds = Object.keys(appState.notes);
        if (noteIds.length === 0) {
            empty.style.display = 'block';
            return;
        }
        
        empty.style.display = 'none';
        
        noteIds.sort((a, b) => (appState.notes[b].updatedAt || 0) - (appState.notes[a].updatedAt || 0)).forEach(id => {
            const note = appState.notes[id];
            
            const isSomeoneElse = note.authorName !== appState.username;
            const borderStyle = isSomeoneElse ? 'border-left: 3px solid var(--accent-color); padding-left: 8px;' : '';
            const authorLabel = isSomeoneElse ? `<strong>${note.authorName}</strong>, ` : 'Вы, ';
            const timeStr = timeAgo(note.updatedAt);
            
            const li = document.createElement('li');
            li.innerHTML = `
                <div style="display: flex; gap: 12px; align-items: flex-start; ${borderStyle}; width: 100%;">
                    ${getAvatarHtml(note.authorName)}
                    <div style="flex: 1; min-width: 0;">
                        <h4 style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${note.title}</h4>
                        <p style="white-space: pre-wrap; word-break: break-word;">${note.text}</p>
                        <div style="font-size: 11px; color: var(--text-muted); margin-top: 6px;">
                            ${authorLabel}${timeStr}
                        </div>
                    </div>
                    <button class="delete-list-btn" aria-label="Удалить заметку">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px; height:16px;"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
                    </button>
                </div>
            `;
            li.onclick = () => {
                appLogic.closeAllPanels();
                appLogic.openNoteModal(id, note.title);
            };
            li.querySelector('.delete-list-btn').onclick = (e) => {
                e.stopPropagation();
                li.classList.add('list-item-removing');
                setTimeout(() => {
                    appLogic.deleteNoteDirectly(id);
                }, 250);
            };
            list.appendChild(li);
        });
    },

    showToast: (message) => {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        toast.classList.add('show');
        
        if (appLogic.toastTimeout) clearTimeout(appLogic.toastTimeout);
        appLogic.toastTimeout = setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    },

    registerServiceWorker: () => {
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/sw.js').then(registration => {
                    console.log('SW registered: ', registration.scope);
                }).catch(err => {
                    console.log('SW registration failed: ', err);
                });
            });
        }
    }
};

// Export to global scope for HTML inline handlers
window.app = appLogic;

// Boot
document.addEventListener('DOMContentLoaded', appLogic.init);
