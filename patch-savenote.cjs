const fs = require('fs');
let content = fs.readFileSync('app.js', 'utf8');

const replacement = `    saveNote: async () => {
        try {
            const id = document.getElementById('note-edit-modal').dataset.currentId;
            const text = document.getElementById('note-textarea').value.trim();
            const headerData = appState.headersData.find(h => h.id === id);
            
            if (!appState.tripCode) return;
            
            // Wait if there are still uploading attachments
            if (appState.pendingAttachments.some(a => a.uploading)) {
                appLogic.showToast('Пожалуйста, дождитесь окончания загрузки файлов');
                return;
            }
            
            const noteRef = doc(db, 'trips', appState.tripCode, 'notes', id);
            const validAttachments = appState.pendingAttachments.filter(a => a.fileId || a.url);
            
            if (text || validAttachments.length > 0) {
                await setDoc(noteRef, {
                    text: text,
                    title: headerData ? headerData.title : 'Раздел',
                    authorName: appState.username,
                    attachments: validAttachments,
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
            appLogic.showToast('Ошибка: ' + e.message);
        }
    },`;

content = content.replace(/saveNote: async \(\) => \{[\s\S]*?\},(?=\s*renderNotesList:)/, replacement);
fs.writeFileSync('app.js', content);
