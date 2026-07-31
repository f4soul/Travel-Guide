const fs = require('fs');
let content = fs.readFileSync('app.js', 'utf8');

const replacement = `    downloadAttachment: async (fileId, name, type) => {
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
            console.error(e);
            appLogic.showToast('Ошибка при открытии файла');
        }
    },`;

content = content.replace(/downloadAttachment: async \(fileId, name, type\) => \{[\s\S]*?\},(?=\s*closeLightbox:)/, replacement);

fs.writeFileSync('app.js', content);
