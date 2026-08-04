import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/literata/400.css';
import '@fontsource/literata/400-italic.css';
import '@fontsource/literata/600.css';
import '@fontsource/literata/600-italic.css';
import '@fontsource/literata/900-italic.css';

import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getFirestore, enableIndexedDbPersistence, collection, doc, onSnapshot, setDoc, addDoc, updateDoc, arrayUnion, deleteDoc, getDoc } from 'firebase/firestore';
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
const auth = getAuth(fbApp);

const getBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = error => reject(error);
});

const getThumbnailBase64 = (file) => new Promise((resolve) => {
    if (!file.type.startsWith('image/')) {
        resolve(null);
        return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const maxW = 100, maxH = 100;
            let width = img.width, height = img.height;
            if (width > height) {
                if (width > maxW) { height *= maxW / width; width = maxW; }
            } else {
                if (height > maxH) { width *= maxH / height; height = maxH; }
            }
            canvas.width = width; canvas.height = height;
            canvas.getContext('2d').drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL(file.type, 0.7));
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
});

enableIndexedDbPersistence(db).catch((err) => {
    console.error("Firebase persistence error:", err);
});

// Application State
const appState = {
    username: localStorage.getItem('guide_username') || '',
    tripCode: localStorage.getItem('guide_tripcode') || '',
    bookmarks: [], 
    notes: {}, 
    pendingAttachments: [],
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
    escapeHtml: (str) => {
        if (!str) return '';
        const div = document.createElement('div');
        div.innerText = str;
        return div.innerHTML;
    },

    toggleFontSizePopup: (e) => {
        if (e) {
            e.stopPropagation();
            e.preventDefault();
        }
        const popup = document.getElementById('fontsize-popup');
        popup.classList.toggle('active');
    },

    setFontSize: (size) => {
        document.documentElement.style.setProperty('--reading-font-size', size);
        localStorage.setItem('guide_fontsize', size);
        
        // Update selected state in UI
        const options = document.querySelectorAll('.fontsize-option');
        options.forEach(opt => {
            if (opt.dataset.size === size) {
                opt.classList.add('selected');
            } else {
                opt.classList.remove('selected');
            }
        });
        
        // Close popup
        document.getElementById('fontsize-popup').classList.remove('active');
    },

    initFontSize: () => {
        const savedSize = localStorage.getItem('guide_fontsize') || '17px';
        appLogic.setFontSize(savedSize);
        
        // Setup outside click listener
        document.addEventListener('click', (e) => {
            const popup = document.getElementById('fontsize-popup');
            const toggle = document.getElementById('fontsize-toggle');
            if (popup && popup.classList.contains('active') && !popup.contains(e.target) && e.target !== toggle && !e.target.closest('#fontsize-toggle')) {
                popup.classList.remove('active');
            }
            const tripPopup = document.getElementById('trip-menu-popup');
            if (tripPopup && tripPopup.classList.contains('active') && !e.target.closest('#trip-menu-popup') && !e.target.closest('#trip-code-display')) {
                tripPopup.classList.remove('active');
            }
        });
    },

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

    pluralize: (n, forms) => {
        n = Math.abs(n) % 100;
        const n1 = n % 10;
        if (n > 10 && n < 20) return forms[2];
        if (n1 > 1 && n1 < 5) return forms[1];
        if (n1 === 1) return forms[0];
        return forms[2];
    },

    init: async () => {
        try {
            await signInAnonymously(auth);
        } catch(e) {
            console.error('Auth error', e);
            setTimeout(() => {
                if (e.code === 'auth/admin-restricted-operation') {
                    appLogic.showToast('Для работы заметок включите Anonymous (Анонимный) провайдер в Firebase Console -> Authentication');
                } else {
                    appLogic.showToast('Ошибка авторизации: ' + e.message);
                }
            }, 1000);
        }
        await appLogic.loadConfig();
        appLogic.initTheme();
        appLogic.initFontSize();
        appLogic.setupNetworkIndicator();

        // Setup outside click listener for panels (desktop support)
        document.addEventListener('click', (e) => {
            if (appState.currentPanel && window.innerWidth >= 768) {
                const activePanel = document.getElementById(appState.currentPanel + '-panel');
                if (activePanel) {
                    const container = activePanel.querySelector('.panel-container') || activePanel;
                    // If click is not inside the panel container, and not on a nav button
                    if (!container.contains(e.target) && !e.target.closest('.nav-item') && !e.target.closest('.header-actions')) {
                        appLogic.closeAllPanels();
                    }
                }
            }
        });

        await appLogic.loadContent();
        appLogic.setupEventListeners();
        appLogic.initGestures();
        appLogic.registerServiceWorker();
        
        const authModal = document.getElementById('auth-modal');
        if (!appState.username || !appState.tripCode) {
            authModal.classList.add('active');
            document.body.classList.add('no-scroll'); document.documentElement.classList.add('no-scroll');
            
            if (!navigator.onLine) {
                const authDesc = document.getElementById('auth-description');
                if (authDesc) {
                    authDesc.innerHTML = '<strong>Нет связи.</strong> Путеводитель доступен, но совместные заметки появятся, когда будет интернет.<br><br>Вы можете задать имя и код поездки прямо сейчас.';
                }
            }
        } else {
            authModal.classList.remove('active');
            if (auth.currentUser?.uid) {
                appLogic.registerAuthor(appState.username, appState.tripCode);
            }
            appLogic.setupFirebaseListeners();
            document.getElementById('trip-code-display').style.display = 'inline-flex';
            document.getElementById('logout-btn').style.display = 'flex';
        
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

    startTrip: async (isNew) => {
        const nameInput = document.getElementById('auth-username').value.trim();
        let codeInput = document.getElementById('auth-tripcode').value.trim().toUpperCase();
        
        if (!nameInput) {
            alert('Пожалуйста, введите ваше имя');
            return;
        }
        
        if (isNew) {
            codeInput = generateTripCode();
            try {
                const infoRef = doc(db, 'trips', codeInput, 'meta', 'info');
                await setDoc(infoRef, { createdAt: Date.now(), author: nameInput, authorId: auth.currentUser?.uid || null });
            } catch (e) {
                console.error("Error creating trip meta:", e);
                // We'll proceed anyway or handle it
            }
        } else if (!codeInput) {
            alert('Пожалуйста, введите код поездки');
            return;
        } else {
            try {
                const infoRef = doc(db, 'trips', codeInput, 'meta', 'info');
                const infoSnap = await getDoc(infoRef);
                if (!infoSnap.exists()) {
                    appLogic.showToast('Поездка не найдена, входим...');
                    
                    // Create meta info just in case
                    try {
                        await setDoc(infoRef, { createdAt: Date.now(), author: nameInput, authorId: auth.currentUser?.uid || null });
                    } catch(e) {
                        console.warn("Could not create meta for old trip", e);
                    }
                }
            } catch (e) {
                console.error("Error checking trip meta:", e);
                if (navigator.onLine) {
                    alert('Ошибка при проверке кода поездки. Попробуйте еще раз.');
                    return;
                }
            }
        }
        
        appState.username = nameInput;
        appState.tripCode = codeInput;
        localStorage.setItem('guide_username', nameInput);
        localStorage.setItem('guide_tripcode', codeInput);

        if (auth.currentUser?.uid) {
            appLogic.registerAuthor(nameInput, codeInput);
        }
        
        document.getElementById('auth-modal').classList.remove('active');
        document.body.classList.remove('no-scroll'); document.documentElement.classList.remove('no-scroll');
        document.getElementById('trip-code-display').style.display = 'inline-flex';
            document.getElementById('logout-btn').style.display = 'flex';
        
        document.getElementById('trip-code-text').textContent = appState.tripCode;
        
        appLogic.setupFirebaseListeners();
    },

    registerAuthor: async (name, code) => {
        if (!auth.currentUser?.uid || !name || !code) return false;
        try {
            const authorKey = name.trim().toLowerCase();
            const authorRef = doc(db, 'trips', code, 'authors', authorKey);
            await setDoc(authorRef, {
                name: name.trim(),
                uids: arrayUnion(auth.currentUser.uid)
            }, { merge: true });
            localStorage.removeItem('authorLinkPending');
            return true;
        } catch (e) {
            console.error("AUTH_UID_ERROR", e);
            localStorage.setItem('authorLinkPending', 'true');
            return false;
        }
    },
    
    logout: () => {
        localStorage.removeItem('guide_tripcode');
        window.location.reload();
    },
    toggleTripMenu: (e) => {
        if (e) { e.preventDefault(); e.stopPropagation(); }
        const popup = document.getElementById('trip-menu-popup');
        if (popup) {
            popup.classList.toggle('active');
            if (popup.classList.contains('active')) {
                // Update theme text and icon in popup
                const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
                popup.querySelector('.sun-icon').style.display = isDark ? 'none' : 'block';
                popup.querySelector('.moon-icon').style.display = isDark ? 'block' : 'none';
                popup.querySelector('#theme-text').textContent = isDark ? 'Светлая тема' : 'Темная тема';
            }
        }
    },
    
    _lastTap: 0,
    handleTripCodeClick: (e) => {
        if (window.innerWidth >= 768) {
            appLogic.copyTripCode();
            return;
        }
        
        const currentTime = new Date().getTime();
        const tapLength = currentTime - appLogic._lastTap;
        appLogic._lastTap = currentTime;
        
        if (tapLength < 300 && tapLength > 0) {
            // Double tap
            appLogic.copyTripCode();
            const popup = document.getElementById('trip-menu-popup');
            if (popup) popup.classList.remove('active');
        } else {
            // Single tap: toggle menu
            setTimeout(() => {
                const now = new Date().getTime();
                if (now - appLogic._lastTap >= 300) {
                    appLogic.toggleTripMenu(e);
                }
            }, 300);
        }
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
                const data = doc.data();
                const sectionId = data.sectionId || doc.id;
                if (!appState.notes[sectionId]) appState.notes[sectionId] = [];
                appState.notes[sectionId].push({ id: doc.id, ...data });
            });
            appLogic.renderNotesList();
            appLogic.syncHeaderActionIcons();
            const modal = document.getElementById('notes-stack');
            if (modal && modal.classList.contains('pushed')) {
                const sectionId = modal.dataset.currentId;
                const legacyId = modal.dataset.legacyId;
                if (sectionId && appLogic.refreshModalFeed) {
                    appLogic.refreshModalFeed(sectionId, legacyId);
                }
            }
        });
    },

    initTheme: () => {
        const theme = localStorage.getItem('guide_theme') || 'light';
        const body = document.documentElement;
        if (theme === 'dark') {
            body.setAttribute('data-theme', 'dark');
            document.querySelectorAll('.sun-icon').forEach(el => el.style.display = 'none');
            document.querySelectorAll('.moon-icon').forEach(el => el.style.display = 'block');
            const themeText = document.getElementById('theme-text');
            if (themeText) themeText.textContent = 'Светлая тема';
            document.getElementById('theme-color-meta').content = '#171412';
        }
    },

    toggleTheme: () => {
        const body = document.documentElement;
        const isDark = body.getAttribute('data-theme') === 'dark';
        
        if (isDark) {
            body.removeAttribute('data-theme');
            localStorage.setItem('guide_theme', 'light');
            document.querySelectorAll('.sun-icon').forEach(el => el.style.display = 'block');
            document.querySelectorAll('.moon-icon').forEach(el => el.style.display = 'none');
            const themeText = document.getElementById('theme-text');
            if (themeText) themeText.textContent = 'Темная тема';
            document.getElementById('theme-color-meta').content = '#faf8f5';
        } else {
            body.setAttribute('data-theme', 'dark');
            localStorage.setItem('guide_theme', 'dark');
            document.querySelectorAll('.sun-icon').forEach(el => el.style.display = 'none');
            document.querySelectorAll('.moon-icon').forEach(el => el.style.display = 'block');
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
            
            // Calculate reading time
            const textOnly = markdownText
                .replace(/<[^>]*>?/gm, '') // remove HTML tags
                .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // replace Markdown links with just text
                .replace(/[#*`_~>-]/g, '') // remove markdown symbols
                .trim();
            const wordCount = textOnly.split(/\s+/).filter(w => w.length > 0).length;
            const readingTime = Math.max(1, Math.ceil(wordCount / 220));
            
            const readingTimeHtml = `<div style="display: flex; align-items: center; gap: 8px; color: var(--text-muted); font-size: 14px; margin-bottom: 24px;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                <span>Время чтения: ~${readingTime} мин</span>
            </div>`;
            
            document.getElementById('content').innerHTML = readingTimeHtml + htmlContent;
            
            
            appLogic.processHeaders();
            appLogic.setupImageLightbox();
            appLogic.processChineseCharacters();

            
            // Срабатывание скролла, чтобы обновить прогресс чтения
            setTimeout(() => window.dispatchEvent(new Event('scroll')), 100);
        } catch (e) {
            document.getElementById('content').innerHTML = '<div class="empty-state" style="display:block">Не удалось загрузить путеводитель. Проверьте подключение, если вы зашли впервые.</div>';
            console.error("Firestore error in catch block:", e);
        }
    },


    processChineseCharacters: () => {
        const content = document.getElementById('content');
        if (!content) return;

        const walk = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, null, false);
        let node;
        const nodesToProcess = [];

        while (node = walk.nextNode()) {
            nodesToProcess.push(node);
        }

        const cnRegex = /([\p{Script=Han}]+)/gu;

        nodesToProcess.forEach(textNode => {
            const parent = textNode.parentNode;
            if (!parent) return;
            const tag = parent.tagName.toLowerCase();
            if (['code', 'a', 'button', 'script', 'style'].includes(tag) || parent.closest('.cn-copy')) {
                return;
            }

            const text = textNode.nodeValue;
            if (cnRegex.test(text)) {
                const fragment = document.createDocumentFragment();
                let lastIndex = 0;
                cnRegex.lastIndex = 0;
                let match;

                while ((match = cnRegex.exec(text)) !== null) {
                    const before = text.substring(lastIndex, match.index);
                    if (before) fragment.appendChild(document.createTextNode(before));
                    
                    const span = document.createElement('span');
                    span.className = 'cn-copy';
                    span.dataset.copy = match[1];
                    span.textContent = match[1];
                    fragment.appendChild(span);
                    
                    lastIndex = cnRegex.lastIndex;
                }
                
                const after = text.substring(lastIndex);
                if (after) fragment.appendChild(document.createTextNode(after));
                
                parent.replaceChild(fragment, textNode);
            }
        });
        
        if (!content.dataset.cnCopyListener) {
            content.addEventListener('click', (e) => {
                const cnTarget = e.target.closest('.cn-copy');
                if (cnTarget && cnTarget.dataset.copy) {
                    navigator.clipboard.writeText(cnTarget.dataset.copy).then(() => {
                        appLogic.showToast('Скопировано: ' + cnTarget.dataset.copy);
                    });
                }
            });
            content.dataset.cnCopyListener = "true";
        }
    },

    setupImageLightbox: () => {
        const content = document.getElementById('content');
        const images = content.querySelectorAll('img');
        
        if (images.length === 0) return;
        
        // Create lightbox container if it doesn't exist
        let lightbox = document.getElementById('image-lightbox');
        if (!lightbox) {
            lightbox = document.createElement('div');
            lightbox.id = 'image-lightbox';
            lightbox.style.cssText = `
                position: fixed; top: 0; left: 0; right: 0; bottom: 0;
                background: rgba(0,0,0,0.9); z-index: 1000;
                display: flex; align-items: center; justify-content: center;
                opacity: 0; visibility: hidden; transition: all 0.3s;
                cursor: zoom-out;
            `;
            const imgEl = document.createElement('img');
            imgEl.style.cssText = 'max-width: 90%; max-height: 90%; object-fit: contain; border-radius: 8px; transform: scale(0.95); transition: transform 0.3s cubic-bezier(0.32, 0.72, 0, 1);';
            lightbox.appendChild(imgEl);
            document.body.appendChild(lightbox);
            
            lightbox.addEventListener('click', () => {
                lightbox.style.opacity = '0';
                lightbox.style.visibility = 'hidden';
                imgEl.style.transform = 'scale(0.95)';
            });
        }
        
        const lightboxImg = lightbox.querySelector('img');
        
        images.forEach(img => {
            img.style.cursor = 'zoom-in';
            img.addEventListener('click', () => {
                lightboxImg.src = img.src;
                lightbox.style.opacity = '1';
                lightbox.style.visibility = 'visible';
                setTimeout(() => lightboxImg.style.transform = 'scale(1)', 50);
            });
        });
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

        // Keep a map of seen slugs to handle duplicate headers
        const slugCounts = {};
        
        headers.forEach((h, index) => {
            const title = h.textContent.trim();
            
            // Generate a stable ID based on the header text to prevent shifting when content changes
            let baseSlug = title.toLowerCase()
                .replace(/[^a-z0-9а-яё]/gi, '-')
                .replace(/-+/g, '-')
                .replace(/^-|-$/g, '');
            
            if (!baseSlug) baseSlug = 'section';
            
            let id = baseSlug;
            if (slugCounts[baseSlug]) {
                id = baseSlug + '-' + slugCounts[baseSlug];
                slugCounts[baseSlug]++;
            } else {
                slugCounts[baseSlug] = 1;
            }
            
            // Fallback for backward compatibility (using index for existing notes if needed)
            // But we'll primarily use the stable slug.
            h.id = id;
            h.dataset.legacyId = 'section-' + index;
            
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
                <button class="action-btn btn-bookmark" data-id="${id}" data-legacy-id="section-${index}" onclick="app.toggleBookmark('${id}', '${title.replace(/'/g, "\\'")}', 'section-${index}')" aria-label="Закладка">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>
                </button>
                <button class="action-btn btn-note" data-id="${id}" data-legacy-id="section-${index}" onclick="app.openNoteModal('${id}', '${title.replace(/'/g, "\\'")}', false, 'section-${index}')" aria-label="Заметка">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                </button>
            `;
            h.appendChild(actions);
            
            appLogic.headerObserver.observe(h);
        });

        appLogic.syncHeaderActionIcons();
        setTimeout(() => appLogic.renderMinimap(), 300); // Give layout time to settle
    },

    syncHeaderActionIcons: () => {
        document.querySelectorAll('.btn-bookmark').forEach(btn => {
            const isBookmarked = appState.bookmarks.some(b => {
                const bId = b.sectionId || b.id.split('_')[0];
                return bId === btn.dataset.id || bId === btn.dataset.legacyId;
            });
            btn.classList.toggle('active-bookmark', isBookmarked);
        });
        
        document.querySelectorAll('.btn-note').forEach(btn => {
            const hasNote = !!(
                (appState.notes[btn.dataset.id] && appState.notes[btn.dataset.id].length > 0) ||
                (btn.dataset.legacyId && appState.notes[btn.dataset.legacyId] && appState.notes[btn.dataset.legacyId].length > 0)
            );
            btn.classList.toggle('active-note', hasNote);
        });
    },

    renderMinimap: () => {
        const markersContainer = document.getElementById('minimap-markers');
        if (!markersContainer) return;
        markersContainer.innerHTML = '';
        
        const docHeight = document.documentElement.scrollHeight;
        if (docHeight <= 0) return;
        
        const minimap = document.getElementById('minimap');
        let tooltip = document.getElementById('minimap-tooltip');
        if (!tooltip) {
            tooltip = document.createElement('div');
            tooltip.id = 'minimap-tooltip';
            tooltip.className = 'minimap-tooltip';
            document.body.appendChild(tooltip);
        }
        
        appState.headersData.forEach(headerInfo => {
            const el = document.getElementById(headerInfo.id);
            if (!el) return;
            
            const offsetTop = el.getBoundingClientRect().top + window.scrollY;
            const percentage = (offsetTop / docHeight) * 100;
            
            const marker = document.createElement('div');
            marker.className = `minimap-marker ${headerInfo.level}`;
            marker.style.top = `${percentage}%`;
            marker.dataset.title = headerInfo.title;
            
            // Interaction for tooltip
            let tooltipTimeout;
            const showTooltip = (e) => {
                const rect = marker.getBoundingClientRect();
                tooltip.textContent = headerInfo.title;
                tooltip.style.top = `${rect.top + rect.height / 2}px`;
                tooltip.style.right = (parseFloat(minimap.style.right) || 24) + minimap.getBoundingClientRect().width + 8 + 'px';
                tooltip.classList.add('show');
            };
            const hideTooltip = () => {
                tooltip.classList.remove('show');
            };
            
            marker.addEventListener('mouseenter', showTooltip);
            marker.addEventListener('mouseleave', hideTooltip);
            marker.addEventListener('touchstart', (e) => {
                tooltipTimeout = setTimeout(() => showTooltip(e), 300);
            }, {passive: true});
            marker.addEventListener('touchend', () => {
                clearTimeout(tooltipTimeout);
                setTimeout(hideTooltip, 1000);
            }, {passive: true});
            
            markersContainer.appendChild(marker);
        });
        appLogic.updateMinimapViewport();
        appLogic.positionMinimap();
    },

    updateMinimapViewport: () => {
        const viewport = document.getElementById('minimap-viewport');
        if (!viewport) return;
        const docHeight = document.documentElement.scrollHeight;
        const winHeight = window.innerHeight;
        const scrollTop = window.scrollY;
        
        if (docHeight <= 0) return;
        
        const heightPercent = (winHeight / docHeight) * 100;
        const topPercent = (scrollTop / docHeight) * 100;
        
        viewport.style.height = `${heightPercent}%`;
        viewport.style.top = `${topPercent}%`;
    },

    positionMinimap: () => {
        const minimap = document.getElementById('minimap');
        const scrollToTopBtn = document.getElementById('scroll-to-top');
        if (!minimap) return;
        if (window.innerWidth >= 768) {
            const markdownBody = document.querySelector('.markdown-body');
            if (markdownBody) {
                const textRight = markdownBody.getBoundingClientRect().right;
                const computedRight = window.innerWidth - textRight - 24;
                minimap.style.right = Math.max(4, computedRight) + 'px';
                
                if (scrollToTopBtn) {
                    const minimapRight = parseFloat(minimap.style.right) || 24;
                    const minimapWidth = minimap.getBoundingClientRect().width;
                    scrollToTopBtn.style.right = (minimapRight + minimapWidth + 12) + 'px';
                }
            }
        } else {
            minimap.style.right = ''; // clear inline style to let CSS handle it
            if (scrollToTopBtn) scrollToTopBtn.style.right = '';
        }
    },

    initMinimap: () => {
        const minimap = document.getElementById('minimap');
        if (!minimap) return;
        
        let isDragging = false;
        
        const scrollToY = (clientY) => {
            const rect = minimap.getBoundingClientRect();
            let y = clientY - rect.top;
            y = Math.max(0, Math.min(y, rect.height));
            const percentage = y / rect.height;
            const targetScroll = percentage * document.documentElement.scrollHeight;
            window.scrollTo({
                top: targetScroll - (window.innerHeight / 2),
                behavior: isDragging ? 'auto' : 'smooth'
            });
            
            if (isDragging) {
                const markers = Array.from(document.querySelectorAll('.minimap-marker'));
                let closestMarker = null;
                let minDistance = Infinity;
                
                markers.forEach(marker => {
                    const markerRect = marker.getBoundingClientRect();
                    const markerY = markerRect.top + markerRect.height / 2;
                    const distance = Math.abs(clientY - markerY);
                    if (distance < minDistance) {
                        minDistance = distance;
                        closestMarker = marker;
                    }
                });
                
                const tooltip = document.getElementById('minimap-tooltip');
                if (tooltip && closestMarker) {
                    const markerRect = closestMarker.getBoundingClientRect();
                    tooltip.textContent = closestMarker.dataset.title;
                    tooltip.style.top = `${markerRect.top + markerRect.height / 2}px`;
                    tooltip.style.right = (parseFloat(minimap.style.right) || 24) + rect.width + 8 + 'px';
                    tooltip.classList.add('show');
                } else if (tooltip) {
                    tooltip.classList.remove('show');
                }
            }
        };
        
        minimap.addEventListener('mousedown', (e) => {
            isDragging = true;
            minimap.classList.add('active');
            scrollToY(e.clientY);
        });
        
        window.addEventListener('mousemove', (e) => {
            if (isDragging) {
                e.preventDefault();
                scrollToY(e.clientY);
            }
        }, {passive: false});
        
        window.addEventListener('mouseup', () => {
            if (isDragging) {
                isDragging = false;
                minimap.classList.remove('active');
                const tooltip = document.getElementById('minimap-tooltip');
                if (tooltip) tooltip.classList.remove('show');
            }
        });
        
        minimap.addEventListener('touchstart', (e) => {
            isDragging = true;
            minimap.classList.add('active');
            scrollToY(e.touches[0].clientY);
        }, {passive: true});
        
        window.addEventListener('touchmove', (e) => {
            if (isDragging) {
                e.preventDefault();
                scrollToY(e.touches[0].clientY);
            }
        }, {passive: false});
        
        window.addEventListener('touchend', () => {
            if (isDragging) {
                isDragging = false;
                setTimeout(() => { minimap.classList.remove('active'); }, 500);
                const tooltip = document.getElementById('minimap-tooltip');
                if (tooltip) tooltip.classList.remove('show');
            }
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

            let scrollTimeout;
            const onScroll = () => {
                clearTimeout(scrollTimeout);
                scrollTimeout = setTimeout(() => {
                    window.removeEventListener('scroll', onScroll);
                    el.classList.add('highlight-flash');
                    setTimeout(() => el.classList.remove('highlight-flash'), 2000);
                }, 100);
            };
            window.addEventListener('scroll', onScroll);
            
            // Fallback if no scroll occurs (already at position)
            scrollTimeout = setTimeout(() => {
                window.removeEventListener('scroll', onScroll);
                el.classList.add('highlight-flash');
                setTimeout(() => el.classList.remove('highlight-flash'), 2000);
            }, 150);
        }
    },

    initGestures: () => {
        let touchStartX = 0;
        let touchStartY = 0;
        const threshold = 50;

        document.addEventListener('touchstart', e => {
            touchStartX = e.changedTouches[0].screenX;
            touchStartY = e.changedTouches[0].screenY;
        }, {passive: true});

        document.addEventListener('touchend', e => {
            const touchEndX = e.changedTouches[0].screenX;
            const touchEndY = e.changedTouches[0].screenY;
            const diffX = touchEndX - touchStartX;
            const diffY = touchEndY - touchStartY;
            
            // Horizontal swipe
            if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > threshold) {
                if (diffX > 0) {
                    // Swipe right
                    if (touchStartX < 40) {
                        const noteModal = document.getElementById('notes-stack');
                        if (noteModal && noteModal.classList.contains('pushed')) {
                            // If they came from list, go back to list, else just close
                            const backBtn = document.getElementById('note-back-btn');
                            if (backBtn && backBtn.style.display !== 'none') {
                                appLogic.backToNotesList();
                            } else {
                                appLogic.closeNoteModal();
                            }
                        } else if (!appState.currentPanel) {
                            appLogic.togglePanel('toc'); // Swipe right from edge opens TOC
                        }
                    }
                } else {
                    // Swipe left
                    if (appState.currentPanel) {
                        appLogic.closeAllPanels(); // Swipe left closes side panels
                    }
                }
            } else if (Math.abs(diffY) > Math.abs(diffX) && Math.abs(diffY) > threshold) {
                // Vertical swipe down to close bottom panels and modals
                if (diffY > 0) {
                    const noteModal = document.getElementById('notes-stack');
                    if (noteModal && noteModal.classList.contains('pushed')) {
                        // Only close if not scrolling the notes container (or if it's already at the top)
                        const container = document.getElementById('other-notes-container');
                        const textarea = document.getElementById('note-textarea');
                        const containerAtTop = !container || container.scrollTop <= 0;
                        const textareaAtTop = !textarea || textarea.scrollTop <= 0;
                        if (containerAtTop && textareaAtTop) {
                            appLogic.closeNoteModal();
                        }
                    } else if (appState.currentPanel !== 'toc' && appState.currentPanel) {
                        appLogic.closeAllPanels(); 
                    }
                }
            }
        }, {passive: true});

        // Tap top header to scroll to top (if not clicking on a specific button)
        const header = document.querySelector('.top-header');
        if (header) {
            header.addEventListener('click', (e) => {
                // If they clicked the trip code badge or its children, ignore
                if (e.target.closest('#trip-code-display') || e.target.closest('button')) {
                    return;
                }
                window.scrollTo({top: 0, behavior: 'smooth'});
            });
        }
    },

    setupEventListeners: () => {
        appLogic.initMinimap();
        
        let resizeTimeout;
        const handleResize = () => {
            clearTimeout(resizeTimeout);
            resizeTimeout = setTimeout(() => {
                appLogic.positionMinimap();
            }, 100);
        };
        window.addEventListener('resize', handleResize);
        window.addEventListener('orientationchange', handleResize);

        window.addEventListener('popstate', (e) => {
            if (!e.state || e.state.panel !== 'note-thread') {
                const stack = document.getElementById('notes-stack');
                if (stack && stack.classList.contains('pushed')) {
                    stack.classList.remove('pushed');
                }
            }
        });
        
        let isReadingProgressTicking = false;
        const scrollToTopBtn = document.getElementById('scroll-to-top');
        let minimapScrollTimeout;
        const updateReadingProgress = () => {
            const scrollTop = window.scrollY;
            const docHeight = document.documentElement.scrollHeight - window.innerHeight;
            const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
            const bar = document.getElementById('reading-progress-bar');
            if (bar) bar.style.width = Math.min(100, Math.max(0, progress)) + '%';
            
            appLogic.updateMinimapViewport();
            const minimap = document.getElementById('minimap');
            if (minimap && window.innerWidth < 768) {
                minimap.classList.add('visible');
                clearTimeout(minimapScrollTimeout);
                minimapScrollTimeout = setTimeout(() => {
                    if (!minimap.classList.contains('active')) {
                        minimap.classList.remove('visible');
                    }
                }, 1500);
            }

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

        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                const textarea = document.getElementById('note-textarea');
                if (document.activeElement === textarea) {
                    appLogic.saveNote();
                }
            }
            
            if (e.key === 'Escape') {
                const lightbox = document.querySelector('.lightbox-overlay');
                if (lightbox && lightbox.style.opacity === '1') {
                    lightbox.style.opacity = '0';
                    lightbox.style.visibility = 'hidden';
                    const imgEl = lightbox.querySelector('img');
                    if (imgEl) imgEl.style.transform = 'scale(0.95)';
                    return;
                }
                
                const stack = document.getElementById('notes-stack');
                if (stack && stack.classList.contains('pushed')) {
                    appLogic.backToNotesList();
                    return;
                }
                
                if (appState.currentPanel) {
                    appLogic.closeAllPanels();
                }
            }
        });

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
        const searchClearBtn = document.getElementById('search-clear-btn');
        const searchCount = document.getElementById('search-count');
        
        const escapeRegExp = (string) => {
            return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        };

        if (searchClearBtn) {
            searchClearBtn.addEventListener('click', () => {
                searchInput.value = '';
                searchResults.innerHTML = '';
                searchClearBtn.style.display = 'none';
                searchCount.style.display = 'none';
                searchInput.focus();
            });
        }
        
        let searchTimeout;
        searchInput.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            const query = e.target.value.toLowerCase().trim();
            
            if (searchClearBtn) {
                searchClearBtn.style.display = e.target.value.length > 0 ? 'flex' : 'none';
            }
            
            if (query.length < 2) {
                searchResults.innerHTML = '';
                searchCount.style.display = 'none';
                return;
            }

            searchTimeout = setTimeout(() => {
                searchResults.innerHTML = '';
                
                const elements = document.getElementById('content').querySelectorAll('p, li, blockquote, td, th');
                let matchCount = 0;
                let hasMore = false;
                
                const escapedQuery = escapeRegExp(query);
                const highlightRegex = new RegExp(`(${escapedQuery})`, 'gi');

                elements.forEach(el => {
                    if (matchCount >= 30) {
                        hasMore = true;
                        return;
                    }
                    const text = el.textContent || '';
                    
                    if (text.toLowerCase().includes(query)) {
                        matchCount++;
                        
                        let current = el;
                        let sectionPath = [];
                        let lastLevel = 4;
                        
                        while (current && current.id !== 'content') {
                            let prev = current.previousElementSibling;
                            while (prev) {
                                if (prev.tagName && prev.tagName.match(/^H[1-3]$/i)) {
                                    let level = parseInt(prev.tagName.substring(1));
                                    if (level < lastLevel) {
                                        let title = prev.childNodes[0] ? prev.childNodes[0].textContent : prev.textContent;
                                        sectionPath.unshift({ title, level });
                                        lastLevel = level;
                                        if (level === 1) break;
                                    }
                                }
                                prev = prev.previousElementSibling;
                            }
                            if (lastLevel === 1) break;
                            current = current.parentElement;
                        }

                        const div = document.createElement('div');
                        div.className = 'search-result-item';
                        
                        const index = text.toLowerCase().indexOf(query);
                        const start = Math.max(0, index - 40);
                        const end = Math.min(text.length, index + query.length + 40);
                        let snippet = text.substring(start, end);
                        if (start > 0) snippet = '...' + snippet;
                        if (end < text.length) snippet = snippet + '...';

                        snippet = snippet.replace(highlightRegex, '<strong style="color:var(--accent-color)">$1</strong>');

                        let pathHtml = '';
                        if (sectionPath.length === 0) {
                            pathHtml = '<span style="color:var(--text-color); font-weight:600; font-size:14px;">Раздел</span>';
                        } else {
                            pathHtml = sectionPath.map((item, idx) => {
                                if (idx === sectionPath.length - 1) {
                                    return `<span style="color:var(--accent-color); font-weight:600; font-size:14px;">${item.title}</span>`;
                                } else {
                                    return `<span style="color:var(--text-muted); font-size:13px;">${item.title}</span>`;
                                }
                            }).join('<span style="color:var(--border-color); margin: 0 4px;">›</span>');
                        }

                        div.innerHTML = `
                            <div class="search-result-title" style="margin-bottom:6px; display:flex; align-items:center; flex-wrap:wrap;">${pathHtml}</div>
                            <div class="search-result-text">${snippet}</div>
                        `;
                        
                        div.onclick = () => {
                            appLogic.closeAllPanels();
                            const headerOffset = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--header-height')) + 10;
                            const elementPosition = el.getBoundingClientRect().top;
                            const offsetPosition = elementPosition + window.pageYOffset - headerOffset;
                            
                            window.scrollTo({
                                 top: offsetPosition,
                                 behavior: 'smooth'
                            });

                            let scrollTimeout;
                            const onScroll = () => {
                                clearTimeout(scrollTimeout);
                                scrollTimeout = setTimeout(() => {
                                    window.removeEventListener('scroll', onScroll);
                                    el.classList.add('search-flash');
                                    setTimeout(() => el.classList.remove('search-flash'), 1500);
                                }, 100);
                            };
                            window.addEventListener('scroll', onScroll);
                            
                            // Fallback if no scroll occurs (already at position)
                            scrollTimeout = setTimeout(() => {
                                window.removeEventListener('scroll', onScroll);
                                el.classList.add('search-flash');
                                setTimeout(() => el.classList.remove('search-flash'), 1500);
                            }, 150);
                        };
                        searchResults.appendChild(div);
                    }
                });
                
                if (searchCount) {
                    if (matchCount === 0) {
                        searchCount.style.display = 'none';
                    } else {
                        searchCount.style.display = 'block';
                        searchCount.textContent = `${matchCount} ${appLogic.pluralize(matchCount, ['совпадение', 'совпадения', 'совпадений'])}`;
                    }
                }
                
                if (matchCount === 0) {
                    searchResults.innerHTML = '<div class="empty-state" style="display:block; padding: 20px;">Ничего не найдено</div>';
                } else if (hasMore) {
                    const moreDiv = document.createElement('div');
                    moreDiv.style.cssText = 'text-align: center; color: var(--text-muted); font-size: 13px; padding: 12px; margin-top: 8px; border-top: 1px solid var(--border-color);';
                    moreDiv.textContent = 'Показаны первые 30 результатов, уточните запрос';
                    searchResults.appendChild(moreDiv);
                }
            }, 150);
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
            document.body.classList.add('no-scroll'); document.documentElement.classList.add('no-scroll');
            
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
        const stack = document.getElementById('notes-stack');
        if (stack && stack.classList.contains('pushed')) {
            stack.classList.remove('pushed');
            if (history.state && history.state.panel === 'note-thread') {
                history.back(); // Pop state so hardware back button stays consistent
            }
        }
        document.querySelectorAll('.panel, .side-panel').forEach(p => p.classList.remove('open'));
        document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
        const overlay = document.getElementById('toc-overlay');
        if(overlay) overlay.classList.remove('active');
        appState.currentPanel = null;
        document.body.classList.remove('no-scroll'); document.documentElement.classList.remove('no-scroll');
    },

    toggleBookmark: async (idOrSectionId, title, legacyId = null) => {
        if (!appState.tripCode) return;
            if (!auth.currentUser) {
                appLogic.showToast('Вы не авторизованы. Проверьте настройки Firebase.');
                return;
            }
        
        const uid = auth.currentUser.uid;
        const sectionId = idOrSectionId.split('_')[0];
        const newId = sectionId + '_' + uid;
        
        const existing = appState.bookmarks.find(b => 
            b.authorId === uid && (
                b.id === newId || 
                b.id === sectionId || 
                (legacyId && b.id === legacyId)
            )
        );
        
        try {
            if (existing) {
                await deleteDoc(doc(db, 'trips', appState.tripCode, 'bookmarks', existing.id));
                appLogic.showToast('Удалено из закладок');
            } else {
                await setDoc(doc(db, 'trips', appState.tripCode, 'bookmarks', newId), {
                    sectionId: sectionId,
                    title,
                    authorName: appState.username,
                    authorKey: appState.username.trim().toLowerCase(),
                    authorId: uid,
                    updatedAt: Date.now()
                });
                appLogic.showToast('Добавлено в закладки');
            }
        } catch (e) {
            console.error("Firestore error in catch block:", e);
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
            const isOwner = b.authorId === auth.currentUser?.uid || (b.authorName && appState.username && b.authorName.trim().toLowerCase() === appState.username.trim().toLowerCase());
            const isSomeoneElse = !isOwner;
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
            li.onclick = () => appLogic.scrollToSection(b.sectionId || b.id.split('_')[0]);
            if (!isOwner) { li.querySelector('.delete-list-btn').style.display = 'none'; }
            li.querySelector('.delete-list-btn').onclick = (e) => {
                e.stopPropagation();
                li.classList.add('list-item-removing');
                setTimeout(() => {
                    appLogic.toggleBookmark(b.sectionId || b.id.split('_')[0], b.title, b.id);
                }, 250);
            };
            list.appendChild(li);
        });
    },

    
    openNoteModal: (id, title, isReadOnly = false, legacyId = null, fromList = false) => {
        let notesList = appState.notes[id] || [];
        if (legacyId && appState.notes[legacyId]) {
            notesList = [...notesList, ...appState.notes[legacyId]];
        }
        
        // Sort all notes by createdAt ascending (fallback to updatedAt)
        const sortedNotes = [...notesList].sort((a, b) => (a.createdAt || a.updatedAt || 0) - (b.createdAt || b.updatedAt || 0));
        
        document.getElementById('note-textarea').readOnly = false;
        
        const attachBtn = document.getElementById('note-file-input').parentNode;
        if (attachBtn) attachBtn.style.display = 'block';
        
        const saveBtn = document.getElementById('btn-save-note');
        if (saveBtn) saveBtn.style.display = 'block';
        
        appState.isModalReadOnly = false;
        document.getElementById('note-modal-title').textContent = title || 'Заметки';
        
        const stack = document.getElementById('notes-stack');
        stack.dataset.currentId = id;
        if (legacyId) {
            stack.dataset.legacyId = legacyId;
        } else {
            delete stack.dataset.legacyId;
        }
        
        appLogic.refreshModalFeed(id, legacyId);
        
        if (isReadOnly) {
            document.getElementById('note-textarea').readOnly = true;
            if (attachBtn) attachBtn.style.display = 'none';
            if (saveBtn) saveBtn.style.display = 'none';
            appState.isModalReadOnly = true;
        }
        
        appState.pendingAttachments = [];
        appLogic.renderNoteAttachments();
        appLogic.cancelNoteEdit();
        
        if (!appState.currentPanel || appState.currentPanel !== 'notes') {
            appLogic.togglePanel('notes');
            
            const listScreen = stack.querySelector('.notes-screen-list');
            const threadScreen = stack.querySelector('.notes-screen-thread');
            
            if (listScreen) listScreen.style.transition = 'none';
            if (threadScreen) threadScreen.style.transition = 'none';
            
            stack.classList.add('pushed');
            void stack.offsetWidth; // force reflow
            
            if (listScreen) listScreen.style.transition = '';
            if (threadScreen) threadScreen.style.transition = '';
        } else {
            stack.classList.add('pushed');
        }
        
        history.pushState({panel: 'note-thread'}, '');
    },
    editNoteInFeed: (noteId) => {
        const modal = document.getElementById('notes-stack');
        const sectionId = modal.dataset.currentId;
        const note = (appState.notes[sectionId] || []).find(n => n.id === noteId);
        
        if (note) {
            modal.dataset.editId = noteId;
            document.getElementById('note-textarea').value = note.text;
            appState.pendingAttachments = note.attachments ? [...note.attachments] : [];
            appLogic.renderNoteAttachments();
            
            document.getElementById('edit-indicator').style.display = 'flex';
            document.getElementById('btn-save-note').textContent = 'Сохранить';
            document.getElementById('note-textarea').focus();
        }
    },
        refreshModalFeed: (id, legacyId = null) => {
        let notesList = appState.notes[id] || [];
        if (legacyId && appState.notes[legacyId]) {
            notesList = [...notesList, ...appState.notes[legacyId]];
        }
        const sortedNotes = [...notesList].sort((a, b) => (a.createdAt || a.updatedAt || 0) - (b.createdAt || b.updatedAt || 0));
        const othersContainer = document.getElementById('other-notes-container');
        if (sortedNotes.length > 0) {
            othersContainer.style.display = 'flex';
            othersContainer.innerHTML = sortedNotes.map(n => {
                let attHtml = '';
                if (n.attachments && n.attachments.length > 0) {
                    attHtml = '<div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">' + n.attachments.map(att => {
                        if (att.type && att.type.startsWith('image/')) {
                            return `<img src="${att.thumbnail || att.url}" style="width:40px;height:40px;object-fit:cover;border-radius:4px;cursor:pointer;" onclick="app.openLightbox('${att.url}')">`;
                        } else {
                            const action = att.isFirestore ? `onclick="app.downloadAttachment('${att.fileId}', '${att.name}', '${att.type}')"` : `href="${att.url}" target="_blank" onclick="event.stopPropagation()"`;
                            const tag = att.isFirestore ? 'div' : 'a';
                            return `<${tag} ${action} style="font-size:11px;padding:2px 4px;background:var(--bg-color);border:1px solid var(--border-color);border-radius:4px;cursor:pointer;text-decoration:none;color:var(--text-color);">📎 ${att.name}</${tag}>`;
                        }
                    }).join('') + '</div>';
                }
                const isOwner = n.authorId === auth.currentUser?.uid || (n.authorName && appState.username && n.authorName.trim().toLowerCase() === appState.username.trim().toLowerCase());
                const borderStyle = !isOwner ? 'border-left: 3px solid var(--accent-color);' : '';
                let actionsHtml = '';
                if (isOwner) {
                    actionsHtml = `
                        <div style="display: flex; gap: 8px; margin-top: 8px;">
                            <button onclick="app.editNoteInFeed('${n.id}')" style="background:none; border:none; padding:0; color:var(--text-muted); cursor:pointer; font-size:12px; display:flex; align-items:center; gap:4px;">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg> Изменить
                            </button>
                            <button onclick="app.deleteNoteDirectly('${n.id}')" style="background:none; border:none; padding:0; color:var(--text-muted); cursor:pointer; font-size:12px; display:flex; align-items:center; gap:4px;">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg> Удалить
                            </button>
                        </div>
                    `;
                }
                return `<div style="display: flex; gap: 12px; align-items: flex-start; ${borderStyle} padding-left: ${!isOwner ? '8px' : '0'}; width: 100%; position: relative;">
                    ${getAvatarHtml(n.authorName)}
                    <div style="flex: 1; min-width: 0; background: var(--card-bg); padding: 12px; border-radius: 8px; position: relative;">
                        <div style="font-size: 12px; color: var(--text-muted); margin-bottom: 6px; display: flex; justify-content: space-between;">
                            <strong>${n.authorName}</strong>
                            <span>${timeAgo(n.createdAt || n.updatedAt)}</span>
                        </div>
                        <div style="white-space: pre-wrap; word-wrap: break-word; font-size: 14px;">${appLogic.escapeHtml(n.text)}</div>
                        ${attHtml}
                        ${actionsHtml}
                    </div>
                </div>`;
            }).join('');
        } else {
            othersContainer.style.display = 'none';
            othersContainer.innerHTML = '';
        }
    },
    cancelNoteEdit: () => {
        const modal = document.getElementById('notes-stack');
        delete modal.dataset.editId;
        
        document.getElementById('note-textarea').value = '';
        appState.pendingAttachments = [];
        appLogic.renderNoteAttachments();
        
        const ind = document.getElementById('edit-indicator');
        if (ind) ind.style.display = 'none';
        
        const btn = document.getElementById('btn-save-note');
        if (btn) btn.textContent = 'Отправить';
    },

    renderNoteAttachments: () => {
        const container = document.getElementById('note-attachments');
        if (!container) return;
        
        if (appState.pendingAttachments.length === 0) {
            container.innerHTML = '';
            return;
        }
        
        container.innerHTML = appState.pendingAttachments.map((att, index) => {
            if (att.uploading) {
                return `<div style="display: flex; align-items: center; gap: 4px; padding: 4px 8px; background: var(--surface-color); border: 1px solid var(--border-color); border-radius: 4px; font-size: 12px; color: var(--text-muted);">
                    <svg class="spinner" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="animation: spin 1s linear infinite;"><line x1="12" y1="2" x2="12" y2="6"></line><line x1="12" y1="18" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line><line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="6" y2="12"></line><line x1="18" y1="12" x2="22" y2="12"></line><line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line><line x1="16.24" y1="4.93" x2="19.07" y2="7.76"></line></svg>
                    Загрузка...
                </div>`;
            }
            
            const isImage = att.type && att.type.startsWith('image/');
            const clickAction = att.isFirestore ? `onclick="app.downloadAttachment('${att.fileId}', '${att.name}', '${att.type}')"` : `href="${att.url}" target="_blank"`;
            const wrapperTag = att.isFirestore ? 'div' : 'a';

            if (isImage) {
                const imgSrc = att.thumbnail || att.url;
                return `
                <div style="position: relative; display: inline-block; height: 48px;">
                    <${wrapperTag} ${clickAction} style="cursor: pointer; display: block; height: 48px;"><img src="${imgSrc}" style="width: 48px; height: 48px; object-fit: cover; border-radius: 6px; border: 1px solid var(--border-color); box-sizing: border-box;"></${wrapperTag}>
                    ${appState.isModalReadOnly ? '' : `<button type="button" onclick="event.stopPropagation(); app.removeAttachment(${index})" style="position: absolute; top: -6px; right: -6px; background: var(--bg-color); border: 1px solid var(--border-color); color: var(--text-color); border-radius: 50%; width: 20px; height: 20px; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; box-shadow: 0 2px 5px rgba(0,0,0,0.2);">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>`}
                </div>`;
            } else {
                return `
                <div style="display: flex; align-items: center; gap: 6px; padding: 0 8px 0 12px; height: 48px; box-sizing: border-box; background: var(--surface-color); border: 1px solid var(--border-color); border-radius: 6px; font-size: 12px; color: var(--text-color);">
                    <${wrapperTag} ${clickAction} style="display: flex; align-items: center; gap: 6px; color: inherit; text-decoration: none; cursor: pointer;">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path></svg>
                        <span style="max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${att.name}</span>
                    </${wrapperTag}>
                    ${appState.isModalReadOnly ? '' : `<button type="button" onclick="event.stopPropagation(); app.removeAttachment(${index})" style="background: none; border: none; color: var(--text-muted); cursor: pointer; padding: 4px; display: flex;">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>`}
                </div>`;
            }
        }).join('');
    },

    removeAttachment: (index) => {
        if (appState.isModalReadOnly) return;
        appState.pendingAttachments.splice(index, 1);
        appLogic.renderNoteAttachments();
    },

    handleFileUpload: async (event) => {
        const files = event.target.files;
        if (!files || files.length === 0 || !appState.tripCode) return;
        
        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            if (file.size > 10 * 1024 * 1024) {
                appLogic.showToast('Файл слишком большой, максимум 10 МБ');
                continue;
            }
            const attObj = { name: file.name, type: file.type, uploading: true, localFile: file };
            appState.pendingAttachments.push(attObj);
        }
        appLogic.renderNoteAttachments();
        
        for (let i = 0; i < appState.pendingAttachments.length; i++) {
            const att = appState.pendingAttachments[i];
            if (att.uploading) {
                try {
                    const fileId = Date.now() + '_' + Math.random().toString(36).substr(2, 5);
                    const base64 = await getBase64(att.localFile);
                    const thumbnail = await getThumbnailBase64(att.localFile);
                    const chunkSize = 800000;
                    const numChunks = Math.ceil(base64.length / chunkSize);
                    
                    const fileRef = doc(db, 'trips', appState.tripCode, 'files', fileId);
                    
                    for (let c = 0; c < numChunks; c++) {
                        const chunkRef = doc(db, 'trips', appState.tripCode, 'files', fileId, 'chunks', c.toString());
                        await setDoc(chunkRef, { 
                            data: base64.substring(c * chunkSize, (c + 1) * chunkSize), 
                            authorId: auth.currentUser?.uid || null,
                            authorName: appState.username,
                            authorKey: appState.username.trim().toLowerCase()
                        });
                    }
                    
                    await setDoc(fileRef, {
                        name: att.name,
                        type: att.type,
                        numChunks: numChunks,
                        size: att.localFile.size,
                        authorId: auth.currentUser?.uid || null,
                        authorName: appState.username,
                        authorKey: appState.username.trim().toLowerCase()
                    });
                    
                    appState.pendingAttachments[i] = { name: att.name, type: att.type, fileId: fileId, thumbnail: thumbnail, isFirestore: true };
                } catch (e) {
                    console.error("Upload failed", e);
                    appState.pendingAttachments.splice(i, 1);
                    i--; // adjust index since we removed an item
                    appLogic.showToast('Ошибка загрузки файла');
                }
            }
        }
        appLogic.renderNoteAttachments();
        event.target.value = ''; // reset input
    },

            downloadAttachment: async (fileId, name, type) => {
        if (!appState.tripCode) return;
        appLogic.showToast('Открытие файла...');
        try {
            const fileRef = doc(db, 'trips', appState.tripCode, 'files', fileId);
            const fileDoc = await getDoc(fileRef);
            if (!fileDoc.exists()) {
                appLogic.showToast('Файл не найден');
                return;
            }
            const numChunks = fileDoc.data().numChunks;
            let base64 = '';
            for (let i = 0; i < numChunks; i++) {
                const chunkDoc = await getDoc(doc(db, 'trips', appState.tripCode, 'files', fileId, 'chunks', i.toString()));
                if (chunkDoc.exists()) {
                    base64 += chunkDoc.data().data;
                }
            }
            
            if (type.startsWith('image/')) {
                // Show in lightbox
                let lightbox = document.getElementById('image-lightbox');
                if (lightbox) {
                    const imgEl = lightbox.querySelector('img');
                    imgEl.src = base64;
                    lightbox.style.opacity = '1';
                    lightbox.style.visibility = 'visible';
                    setTimeout(() => imgEl.style.transform = 'scale(1)', 50);
                }
            } else {
                // For PDFs and other files, use blob to avoid base64 URL length limits
                const res = await fetch(base64);
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                
                const a = document.createElement('a');
                a.style.display = 'none';
                a.href = url;
                a.download = name;
                
                // If it's a PDF, trying to open in new tab can be blocked by popup blockers in async context.
                // We will force download by using the download attribute, which is more reliable across devices.
                // Adding target _blank helps on some mobile browsers (like iOS Safari) to handle blobs better.
                a.target = '_blank';
                
                document.body.appendChild(a);
                a.click();
                setTimeout(() => {
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                }, 1000);
            }
            appLogic.showToast('Готово');
        } catch (e) {
            console.error("Firestore error in catch block:", e);
            appLogic.showToast('Ошибка при открытии файла');
        }
    },
    
    closeLightbox: () => {
        const lightbox = document.getElementById("image-lightbox");
        if (lightbox) {
            lightbox.style.opacity = "0";
            lightbox.style.visibility = "hidden";
            const img = lightbox.querySelector("img");
            if (img) img.style.transform = "scale(0.9)";
        }
    },

    backToNotesList: () => {
        history.back();
    },

    closeNoteModal: () => {
        const stack = document.getElementById('notes-stack');
        if (stack && stack.classList.contains('pushed')) {
            stack.classList.remove('pushed');
        }
    },

    deleteNoteDirectly: async (id, isRetry = false) => {
        if (!appState.tripCode) return;
        const noteRef = doc(db, 'trips', appState.tripCode, 'notes', id);
        try {
            await deleteDoc(noteRef);
            appLogic.showToast('Заметка удалена');
            const modal = document.getElementById('notes-stack');
            if (modal && modal.dataset.editId === id) {
                appLogic.cancelNoteEdit();
            }
        } catch(e) {
            if (!isRetry && e.code === 'permission-denied') {
                console.log("Permission denied on delete, retrying author registration...");
                await appLogic.registerAuthor(appState.username, appState.tripCode);
                return appLogic.deleteNoteDirectly(id, true);
            }
            console.error("Firestore error in catch block:", e);
            appLogic.showToast('Ошибка при удалении. Проверьте интернет.');
        }
    },

    saveNote: async () => {
        try {
            const modal = document.getElementById('notes-stack');
            const sectionId = modal.dataset.currentId;
            const editId = modal.dataset.editId;
            
            const text = document.getElementById('note-textarea').value.trim();
            const headerData = appState.headersData.find(h => h.id === sectionId);
            
            if (!appState.tripCode) return;
            
            // Wait if there are still uploading attachments
            if (appState.pendingAttachments.some(a => a.uploading)) {
                appLogic.showToast('Пожалуйста, дождитесь окончания загрузки файлов');
                return;
            }
            
            const validAttachments = appState.pendingAttachments.filter(a => a.fileId || a.url);
            
            if (!text && validAttachments.length === 0) {
                if (editId) {
                    await appLogic.deleteNoteDirectly(editId);
                    appLogic.cancelNoteEdit();
                }
                return;
            }
            
            if (editId) {
                const noteRef = doc(db, 'trips', appState.tripCode, 'notes', editId);
                try {
                    await updateDoc(noteRef, {
                        text: text,
                        attachments: validAttachments,
                        updatedAt: Date.now()
                    });
                } catch(e) {
                    if (e.code === 'permission-denied') {
                        console.log("Permission denied on update, retrying author registration...");
                        await appLogic.registerAuthor(appState.username, appState.tripCode);
                        await updateDoc(noteRef, {
                            text: text,
                            attachments: validAttachments,
                            updatedAt: Date.now()
                        });
                    } else {
                        throw e;
                    }
                }
                appLogic.showToast('Заметка обновлена');
                appLogic.cancelNoteEdit();
            } else {
                const notesCol = collection(db, 'trips', appState.tripCode, 'notes');
                await addDoc(notesCol, {
                    sectionId: sectionId,
                    text: text,
                    title: headerData ? headerData.title : 'Раздел',
                    authorName: appState.username,
                    authorKey: appState.username.trim().toLowerCase(),
                    authorId: auth.currentUser?.uid || null,
                    attachments: validAttachments,
                    createdAt: Date.now(),
                    updatedAt: Date.now()
                });
                appLogic.showToast('Заметка отправлена');
                appLogic.cancelNoteEdit();
            }
        } catch(e) {
            console.error("Firestore error in catch block:", e);
            appLogic.showToast('Ошибка: ' + e.message);
        }
    },

    renderNotesList: () => {
        const list = document.getElementById('notes-list');
        const empty = document.getElementById('notes-empty');
        list.innerHTML = '';
        
        let sections = Object.keys(appState.notes).filter(k => appState.notes[k].length > 0);
        
        if (sections.length === 0) {
            empty.style.display = 'block';
            return;
        }
        
        empty.style.display = 'none';
        
        let sectionsData = sections.map(sectionId => {
            const notes = [...appState.notes[sectionId]].sort((a, b) => (b.createdAt || b.updatedAt || 0) - (a.createdAt || a.updatedAt || 0));
            const lastNote = notes[0];
            return {
                sectionId: sectionId,
                title: lastNote.title || 'Раздел',
                lastNote: lastNote,
                notesCount: notes.length,
                lastTime: lastNote.createdAt || lastNote.updatedAt || 0
            };
        });
        
        sectionsData.sort((a, b) => b.lastTime - a.lastTime);
        
        sectionsData.forEach(data => {
            const lastNote = data.lastNote;
            const timeStr = timeAgo(data.lastTime);
            
            let previewText = lastNote.text || '';
            if (!previewText && lastNote.attachments && lastNote.attachments.length > 0) {
                previewText = '📎 ' + lastNote.attachments.length + ' файл(ов)';
            }
            if (previewText.length > 60) {
                previewText = previewText.substring(0, 60) + '…';
            }
            
            const getPlural = (n, forms) => {
                const n10 = n % 10;
                const n100 = n % 100;
                if (n10 === 1 && n100 !== 11) return forms[0];
                if ([2, 3, 4].includes(n10) && ![12, 13, 14].includes(n100)) return forms[1];
                return forms[2];
            };
            const notesLabel = `${data.notesCount} ${getPlural(data.notesCount, ['заметка', 'заметки', 'заметок'])}`;
            
            const badgeHtml = data.notesCount > 1 
                ? `<div style="background: var(--surface-color); border: 1px solid var(--border-color); color: var(--text-muted); font-size: 11px; padding: 2px 8px; border-radius: 12px; margin-left: 8px; white-space: nowrap;">${notesLabel}</div>` 
                : '';
            
            const li = document.createElement('li');
            li.style.cursor = 'pointer';
            li.innerHTML = `
                <div style="display: flex; gap: 12px; align-items: center; width: 100%;">
                    ${getAvatarHtml(lastNote.authorName)}
                    <div style="flex: 1; min-width: 0;">
                        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <h4 style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin: 0; font-size: 14px; font-weight: 600;">${data.title}</h4>
                            <span style="font-size: 11px; color: var(--text-muted); flex-shrink: 0; margin-left: 8px;">${timeStr}</span>
                        </div>
                        <div style="display: flex; align-items: center; justify-content: space-between;">
                            <p style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin: 0; font-size: 13px; color: var(--text-muted); flex: 1;">${previewText}</p>
                            ${badgeHtml}
                        </div>
                    </div>
                </div>
            `;
            li.onclick = () => {
                appLogic.openNoteModal(data.sectionId, data.title, false, null, true);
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
                    
                    // Check for updates
                    registration.addEventListener('updatefound', () => {
                        const newWorker = registration.installing;
                        if (!newWorker) return;
                        
                        newWorker.addEventListener('statechange', () => {
                            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                                // New version available
                                const banner = document.getElementById('update-banner');
                                const btnUpdate = document.getElementById('update-banner-btn');
                                const btnClose = document.getElementById('update-banner-close');
                                
                                banner.style.display = 'flex';
                                
                                btnUpdate.onclick = () => {
                                    newWorker.postMessage({ type: 'SKIP_WAITING' });
                                };
                                
                                btnClose.onclick = () => {
                                    banner.style.display = 'none';
                                };
                            }
                        });
                    });
                }).catch(err => {
                    console.log('SW registration failed: ', err);
                });
                
                let refreshing;
                navigator.serviceWorker.addEventListener('controllerchange', () => {
                    if (refreshing) return;
                    refreshing = true;
                    window.location.reload();
                });
                
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible') {
                        navigator.serviceWorker.ready.then(registration => {
                            registration.update();
                        });
                    }
                });
            });
        }
    }
};

// Export to global scope for HTML inline handlers
window.app = appLogic;

// Boot
document.addEventListener('DOMContentLoaded', appLogic.init);
