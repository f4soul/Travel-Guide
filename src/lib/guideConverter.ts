/**
 * Универсальный конвертер документов и буфера обмена в структурный Markdown формата Nomadic.
 * Поддерживает:
 * - .md / .markdown (нормализация и проверка заголовка)
 * - .docx (нативный разбор ZIP + WordprocessingML document.xml через DecompressionStream без внешних воркеров)
 * - .pdf (извлечение текста, потоков FlateDecode, ToUnicode CMap и распознавание структуры)
 * - .html / .htm и богатый буфер обмена (Google Docs, Notion, веб-страницы, ответы ИИ)
 * - .txt и неразмеченный плоский текст (умная эвристика заголовков, дней, дат, маршрутов и списков)
 */

export type SupportedFormat = 'md' | 'docx' | 'pdf' | 'html' | 'txt';

export interface ConversionResult {
  markdown: string;
  format: SupportedFormat;
  detectedTitle: string | null;
  sectionsCount: number;
  warnings?: string[];
}

const SUPPORTED_EXTENSIONS = ['.md', '.markdown', '.docx', '.pdf', '.txt', '.html', '.htm'];

export function isSupportedGuideFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  if (SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext))) return true;
  const type = (file.type || '').toLowerCase();
  return (
    type.includes('markdown') ||
    type.includes('text/plain') ||
    type.includes('text/html') ||
    type.includes('pdf') ||
    type.includes('wordprocessingml') ||
    type.includes('msword')
  );
}

function detectFileFormat(file: File): SupportedFormat {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.txt')) return 'txt';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md';

  const type = (file.type || '').toLowerCase();
  if (type.includes('wordprocessingml')) return 'docx';
  if (type.includes('pdf')) return 'pdf';
  if (type.includes('html')) return 'html';
  if (type.includes('plain')) return 'txt';
  return 'md';
}

export function countMarkdownSections(markdown: string): number {
  if (!markdown) return 0;
  const matches = markdown.match(/^#{2,3}\s+.+$/gm);
  return matches ? matches.length : 0;
}

function fallbackTitleFromFilename(filename: string): string {
  return filename
    .replace(/\.(md|markdown|docx|pdf|txt|html|htm)$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/^\d+\s*/, '')
    .trim();
}

function ensureTopHeading(markdown: string, fallbackTitle?: string): string {
  const normalized = markdown
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^\uFEFF/, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();

  if (!normalized) return fallbackTitle ? `# ${fallbackTitle}\n` : '';

  const hasH1 = /^#\s+.+$/m.test(normalized);
  if (hasH1 || !fallbackTitle) {
    return normalized + '\n';
  }
  return `# ${fallbackTitle}\n\n${normalized}\n`;
}

function extractFirstH1(markdown: string): string | null {
  const m = markdown.match(/^#\s+(.+)$/m);
  return m && m[1] ? m[1].replace(/[`*_~]/g, '').trim() : null;
}

// ============================================================================
// 1. HTML -> Markdown (для .html файлов, Google Docs, Notion, Web и Smart Paste)
// ============================================================================

function convertHtmlToMarkdown(html: string, fallbackTitle?: string): string {
  if (typeof DOMParser === 'undefined') {
    return smartFormatPlainText(html.replace(/<[^>]+>/g, ' '), fallbackTitle);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Удаляем служебные теги
  doc.querySelectorAll('script, style, noscript, meta, link, svg, iframe').forEach((el) => el.remove());

  function processInline(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').replace(/\s+/g, ' ');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') return '\n';

    const childrenText = Array.from(el.childNodes).map(processInline).join('');
    const trimmed = childrenText.trim();
    if (!trimmed && tag !== 'img') return childrenText;

    // Проверка inline-стилей Google Docs (font-weight: 700 / bold, font-style: italic)
    const style = (el.getAttribute('style') || '').toLowerCase();
    const isStyleBold = /font-weight\s*:\s*(bold|700|800|900)/.test(style);
    const isStyleItalic = /font-style\s*:\s*italic/.test(style);
    const isStyleMono = /font-family\s*:[^;]*(monospace|courier|consolas|menlo)/.test(style);

    if (tag === 'strong' || tag === 'b' || (tag === 'span' && isStyleBold)) {
      return ` **${trimmed}** `;
    }
    if (tag === 'em' || tag === 'i' || (tag === 'span' && isStyleItalic)) {
      return ` *${trimmed}* `;
    }
    if (tag === 'code' || (tag === 'span' && isStyleMono)) {
      return ` \`${trimmed}\` `;
    }
    if (tag === 'a') {
      const href = el.getAttribute('href') || '';
      if (!href || href.startsWith('javascript:') || href === '#') return childrenText;
      return `[${trimmed || href}](${href})`;
    }
    if (tag === 'img') {
      const src = el.getAttribute('src') || '';
      const alt = el.getAttribute('alt') || 'Изображение';
      if (!src || src.startsWith('data:image/svg')) return '';
      return `\n\n![${alt}](${src})\n\n`;
    }

    return childrenText;
  }

  function convertTable(tableEl: HTMLElement): string {
    const rows = Array.from(tableEl.querySelectorAll('tr'));
    if (rows.length === 0) return '';

    const matrix: string[][] = [];
    let maxCols = 0;

    for (const tr of rows) {
      const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) =>
        processInline(cell)
          .replace(/\n+/g, ' ')
          .replace(/\s+/g, ' ')
          .replace(/\|/g, '\\|')
          .trim()
      );
      if (cells.some((c) => c.length > 0)) {
        matrix.push(cells);
        if (cells.length > maxCols) maxCols = cells.length;
      }
    }

    if (matrix.length === 0 || maxCols === 0) return '';

    const normalizedRows = matrix.map((r) => {
      const copy = [...r];
      while (copy.length < maxCols) copy.push('');
      return copy;
    });

    const header = `| ${normalizedRows[0].join(' | ')} |`;
    const divider = `| ${normalizedRows[0].map(() => '---').join(' | ')} |`;
    const body = normalizedRows
      .slice(1)
      .map((r) => `| ${r.join(' | ')} |`)
      .join('\n');

    return `\n\n${header}\n${divider}${body ? '\n' + body : ''}\n\n`;
  }

  function processBlock(node: Node, listDepth = 0): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent || '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
      const level = Math.min(4, parseInt(tag[1], 10));
      const hashes = '#'.repeat(level);
      const text = processInline(el).replace(/\s+/g, ' ').trim();
      if (!text) return '';
      return `\n\n${hashes} ${text}\n\n`;
    }

    if (tag === 'hr') {
      return '\n\n---\n\n';
    }

    if (tag === 'pre') {
      const code = (el.textContent || '').trim();
      return code ? `\n\n\`\`\`\n${code}\n\`\`\`\n\n` : '';
    }

    if (tag === 'blockquote') {
      const inner = processInline(el)
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => `> ${l}`)
        .join('\n');
      return inner ? `\n\n${inner}\n\n` : '';
    }

    if (tag === 'table') {
      return convertTable(el);
    }

    if (tag === 'ul' || tag === 'ol') {
      const isOrdered = tag === 'ol';
      const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
      const lines = items.map((li, idx) => {
        const indent = '  '.repeat(listDepth);
        const prefix = isOrdered ? `${idx + 1}. ` : '- ';
        const inlineParts: string[] = [];
        const nestedLists: string[] = [];

        Array.from(li.childNodes).forEach((child) => {
          if (
            child.nodeType === Node.ELEMENT_NODE &&
            ['ul', 'ol'].includes((child as HTMLElement).tagName.toLowerCase())
          ) {
            nestedLists.push(processBlock(child, listDepth + 1));
          } else {
            inlineParts.push(processInline(child));
          }
        });

        const itemText = inlineParts.join('').replace(/\s+/g, ' ').trim();
        const nested = nestedLists.join('');
        return `${indent}${prefix}${itemText}${nested ? '\n' + nested.trimEnd() : ''}`;
      });

      return `\n\n${lines.join('\n')}\n\n`;
    }

    if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'header') {
      // Если внутри блочные дочерние элементы, обходим их рекурсивно
      const hasBlockChildren = Array.from(el.children).some((c) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'table', 'blockquote', 'pre', 'hr', 'section', 'article'].includes(
          c.tagName.toLowerCase()
        )
      );

      if (hasBlockChildren) {
        return Array.from(el.childNodes)
          .map((c) => processBlock(c, listDepth))
          .join('');
      }

      const text = processInline(el)
        .replace(/[ \t]+/g, ' ')
        .replace(/ *\n */g, '\n')
        .trim();
      if (!text) return '';
      return `\n\n${text}\n\n`;
    }

    return Array.from(el.childNodes)
      .map((c) => processBlock(c, listDepth))
      .join('');
  }

  const rawMd = processBlock(doc.body || doc.documentElement)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\*\* +/g, '**')
    .replace(/ +\*\*/g, '**')
    .trim();

  // Если HTML не содержал тегов заголовков H1-H3 (например, скопирован плоский блок),
  // прогоняем через умный форматер структуры
  if (!/^#{1,3}\s+/m.test(rawMd)) {
    return smartFormatPlainText(rawMd, fallbackTitle);
  }

  return ensureTopHeading(rawMd, fallbackTitle);
}

// ============================================================================
// 2. Умный форматер плоского текста (.txt и неразмеченная вставка)
// ============================================================================

const KNOWN_SECTION_HEADERS = /^(?:логистика|маршрут|проживание|отели|жильё|жилье|бюджет|расходы|финансы|транспорт|перелёты|перелеты|билеты|еда|рестораны|кафе|гастрономия|советы|важно|полезное|что посмотреть|достопримечательности|чек-лист|снаряжение|вещи|документы|виза|связь|интернет|безопасность|контакты|итоги)(?:\s+и\s+[\p{L}\s]+)?\s*:?$/iu;

const DAY_HEADER_REGEX = /^(?:день|day|этап|часть)\s*(\d{1,2})(?:\s*[-–—:·.]\s*(.+))?$/iu;
const NUMBERED_SECTION_REGEX = /^(\d{1,2})\.\s+([А-ЯЁA-Z][\p{L}\p{N}\s,–—-]{2,65})$/u;

function smartFormatPlainText(rawText: string, fallbackTitle?: string): string {
  const cleaned = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/^\uFEFF/, '')
    .trim();

  if (!cleaned) return fallbackTitle ? `# ${fallbackTitle}\n` : '';

  // Если текст уже является валидным Markdown с заголовками H1/H2, просто нормализуем его
  if (/^#{1,3}\s+.+$/m.test(cleaned)) {
    return ensureTopHeading(cleaned, fallbackTitle);
  }

  const rawLines = cleaned.split('\n');
  const outLines: string[] = [];
  let hasTitle = false;
  let hasRouteFormatted = false;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line) {
      outLines.push('');
      continue;
    }

    // 1. Первая непустая строка становится главным заголовком # H1
    if (!hasTitle) {
      const titleText = line.replace(/^#+\s*/, '').replace(/\.$/, '').trim();
      outLines.push(`# ${titleText}`);
      outLines.push('');
      hasTitle = true;
      continue;
    }

    // 2. Распознавание цепочки маршрута (Город 1 → Город 2 → Город 3)
    if (
      !hasRouteFormatted &&
      /(?:→|->|↔|<->|⇄|\s—\s)/.test(line) &&
      line.split(/(?:→|->|↔|<->|⇄|\s—\s)/).length >= 2 &&
      line.length <= 120 &&
      !/[.!?]$/.test(line)
    ) {
      const normalizedRoute = line
        .replace(/\s*(?:->|—)\s*/g, ' → ')
        .replace(/^#+\s*/, '')
        .trim();
      outLines.push(`### ${normalizedRoute}`);
      outLines.push('');
      hasRouteFormatted = true;
      continue;
    }

    // 3. Распознавание строки с датами поездки в первых 12 строках
    if (
      i <= 12 &&
      /\b\d{1,2}\s*(?:[-–—]|по|\s+[а-яё]+)\s*\d{1,2}?\s*(?:январ|феврал|март|апрел|ма[яй]|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-яё]*\s+\d{4}\b/i.test(
        line
      ) &&
      line.length <= 90
    ) {
      const cleanDateLine = line.replace(/^(?:даты|период|время)\s*:\s*/i, '').replace(/\*\*/g, '').trim();
      outLines.push(`**${cleanDateLine}**`);
      outLines.push('');
      continue;
    }

    // 4. Заголовки дней: "День 1: Сиань", "День 2 — Терракотовая армия"
    const dayMatch = line.match(DAY_HEADER_REGEX);
    if (dayMatch) {
      const dayNum = dayMatch[1];
      const dayRest = dayMatch[2] ? ` · ${dayMatch[2].trim().replace(/\.$/, '')}` : '';
      outLines.push('');
      outLines.push(`## День ${dayNum}${dayRest}`);
      outLines.push('');
      continue;
    }

    // 5. Известные смысловые разделы ("Логистика и перелёты", "Отели:", "Бюджет")
    if (KNOWN_SECTION_HEADERS.test(line)) {
      const cleanHeader = line.replace(/:$/, '').trim();
      outLines.push('');
      outLines.push(`## ${cleanHeader.charAt(0).toUpperCase() + cleanHeader.slice(1)}`);
      outLines.push('');
      continue;
    }

    // 6. Нумерованные заголовки разделов ("1. Подготовка к поездке")
    const numMatch = line.match(NUMBERED_SECTION_REGEX);
    const prevEmpty = i === 0 || !rawLines[i - 1].trim();
    const nextEmpty = i === rawLines.length - 1 || !rawLines[i + 1].trim();
    if (numMatch && prevEmpty && !/[.!?]$/.test(line)) {
      outLines.push('');
      outLines.push(`## ${numMatch[2].trim()}`);
      outLines.push('');
      continue;
    }

    // 7. Короткая строка КАПСОМ или оканчивающаяся двоеточием перед списком
    const isAllCaps =
      line.length >= 4 &&
      line.length <= 55 &&
      line === line.toUpperCase() &&
      /[А-ЯЁA-Z]/.test(line);
    if (isAllCaps && prevEmpty) {
      const formatted = line.charAt(0) + line.slice(1).toLowerCase().replace(/:$/, '');
      outLines.push('');
      outLines.push(`## ${formatted}`);
      outLines.push('');
      continue;
    }

    if (
      prevEmpty &&
      nextEmpty &&
      line.length >= 4 &&
      line.length <= 52 &&
      !/[.!?,;]$/.test(line) &&
      /^[А-ЯЁA-Z\p{Extended_Pictographic}]/u.test(line)
    ) {
      outLines.push('');
      outLines.push(`### ${line.replace(/:$/, '')}`);
      outLines.push('');
      continue;
    }

    // 8. Буллиты списков (•, ●, ▪, —, *)
    if (/^(?:[•●▪◦‣]|\*|-|—)\s+/.test(line)) {
      outLines.push(`- ${line.replace(/^(?:[•●▪◦‣]|\*|-|—)\s+/, '').trim()}`);
      continue;
    }

    // 9. Строки вида "Важно: ..." или "Совет: ..." превращаем в цитату
    if (/^(?:важно|совет|лайфхак|обратите внимание|примечание)\s*:/i.test(line)) {
      outLines.push(`> ${line}`);
      continue;
    }

    outLines.push(line);
  }

  return ensureTopHeading(outLines.join('\n').replace(/\n{3,}/g, '\n\n'), fallbackTitle);
}

// ============================================================================
// 3. Нативный парсер .docx (ZIP + WordprocessingML document.xml)
// ============================================================================

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Браузер не поддерживает распаковку архивов DecompressionStream');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressed as unknown as BufferSource).catch(() => {});
  writer.close().catch(() => {});

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let totalLen = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      totalLen += value.byteLength;
    }
  }

  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

async function extractZipFiles(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const files = new Map<string, Uint8Array>();
  const decoder = new TextDecoder('utf-8');

  // Ищем End of Central Directory (EOCD) сигнатуру 0x06054b50 с конца файла
  let eocdOffset = -1;
  const minEocdOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minEocdOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset !== -1) {
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    let ptr = cdOffset;

    for (let e = 0; e < totalEntries && ptr + 46 <= bytes.length; e++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const compressionMethod = view.getUint16(ptr + 10, true);
      const compressedSize = view.getUint32(ptr + 20, true);
      const fileNameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      const fileName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + fileNameLen));
      ptr += 46 + fileNameLen + extraLen + commentLen;

      if (localHeaderOffset + 30 <= bytes.length && view.getUint32(localHeaderOffset, true) === 0x04034b50) {
        const localNameLen = view.getUint16(localHeaderOffset + 26, true);
        const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const slice = bytes.subarray(dataStart, dataStart + compressedSize);

        if (compressionMethod === 0) {
          files.set(fileName, slice);
        } else if (compressionMethod === 8) {
          try {
            const inflated = await inflateRawBytes(slice);
            files.set(fileName, inflated);
          } catch {
            // Skip corrupted entry
          }
        }
      }
    }
  }

  return files;
}

async function convertDocxToMarkdown(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const zipEntries = await extractZipFiles(buffer);

  const docXmlBytes = zipEntries.get('word/document.xml');
  if (!docXmlBytes) {
    throw new Error('Файл .docx не содержит документа word/document.xml');
  }

  const decoder = new TextDecoder('utf-8');
  const docXml = decoder.decode(docXmlBytes);

  // Читаем гиперссылки из word/_rels/document.xml.rels (если есть)
  const relsMap = new Map<string, string>();
  const relsBytes = zipEntries.get('word/_rels/document.xml.rels');
  if (relsBytes && typeof DOMParser !== 'undefined') {
    const relsXml = decoder.decode(relsBytes);
    const relsDoc = new DOMParser().parseFromString(relsXml, 'application/xml');
    Array.from(relsDoc.getElementsByTagName('Relationship')).forEach((rel) => {
      const id = rel.getAttribute('Id');
      const target = rel.getAttribute('Target');
      if (id && target) relsMap.set(id, target);
    });
  }

  const xmlDoc = new DOMParser().parseFromString(docXml, 'application/xml');
  const body = xmlDoc.getElementsByTagName('w:body')[0] || xmlDoc.documentElement;

  function parseRun(rNode: Element): string {
    const rPr = rNode.getElementsByTagName('w:rPr')[0];
    let isBold = false;
    let isItalic = false;
    let isCode = false;

    if (rPr) {
      const bEl = rPr.getElementsByTagName('w:b')[0];
      if (bEl && bEl.getAttribute('w:val') !== '0' && bEl.getAttribute('w:val') !== 'false') {
        isBold = true;
      }
      const iEl = rPr.getElementsByTagName('w:i')[0];
      if (iEl && iEl.getAttribute('w:val') !== '0' && iEl.getAttribute('w:val') !== 'false') {
        isItalic = true;
      }
      const rFonts = rPr.getElementsByTagName('w:rFonts')[0];
      const fontAscii = (rFonts?.getAttribute('w:ascii') || '').toLowerCase();
      if (fontAscii.includes('mono') || fontAscii.includes('consolas') || fontAscii.includes('courier')) {
        isCode = true;
      }
    }

    let text = '';
    Array.from(rNode.childNodes).forEach((child) => {
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const el = child as Element;
      if (el.tagName === 'w:t') {
        text += el.textContent || '';
      } else if (el.tagName === 'w:tab') {
        text += ' ';
      } else if (el.tagName === 'w:br' || el.tagName === 'w:cr') {
        text += '\n';
      }
    });

    if (!text) return '';
    if (isCode && text.trim()) return `\`${text.trim()}\``;
    if (isBold && isItalic && text.trim()) return `***${text.trim()}***`;
    if (isBold && text.trim()) return `**${text.trim()}**`;
    if (isItalic && text.trim()) return `*${text.trim()}*`;
    return text;
  }

  function parseParagraph(pNode: Element): string {
    const pPr = pNode.getElementsByTagName('w:pPr')[0];
    let headingLevel = 0;
    let isListItem = false;
    let isQuote = false;

    if (pPr) {
      const pStyle = pPr.getElementsByTagName('w:pStyle')[0];
      const styleVal = (pStyle?.getAttribute('w:val') || '').toLowerCase();

      if (styleVal === 'title' || styleVal === 'heading1' || styleVal === '1' || styleVal.includes('заголовок1')) {
        headingLevel = 1;
      } else if (styleVal === 'heading2' || styleVal === '2' || styleVal.includes('заголовок2')) {
        headingLevel = 2;
      } else if (
        styleVal === 'subtitle' ||
        styleVal === 'heading3' ||
        styleVal === '3' ||
        styleVal.includes('заголовок3')
      ) {
        headingLevel = 3;
      } else if (styleVal === 'heading4' || styleVal === '4') {
        headingLevel = 4;
      } else if (styleVal.includes('quote') || styleVal.includes('цитата')) {
        isQuote = true;
      }

      const outlineLvl = pPr.getElementsByTagName('w:outlineLvl')[0];
      if (!headingLevel && outlineLvl) {
        const lvl = parseInt(outlineLvl.getAttribute('w:val') || '', 10);
        if (!isNaN(lvl) && lvl >= 0 && lvl <= 3) {
          headingLevel = lvl + 1;
        }
      }

      if (pPr.getElementsByTagName('w:numPr').length > 0) {
        isListItem = true;
      }
    }

    // Проверка размера шрифта первого run-элемента (если заголовки выделены просто крупным кеглем)
    if (!headingLevel && !isListItem) {
      const firstSz = pNode.getElementsByTagName('w:sz')[0];
      const halfPoints = parseInt(firstSz?.getAttribute('w:val') || '0', 10);
      if (halfPoints >= 36) headingLevel = 1; // >= 18pt
      else if (halfPoints >= 28) headingLevel = 2; // >= 14pt
      else if (halfPoints >= 25) headingLevel = 3; // >= 12.5pt
    }

    const parts: string[] = [];
    Array.from(pNode.childNodes).forEach((child) => {
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const el = child as Element;
      if (el.tagName === 'w:r') {
        parts.push(parseRun(el));
      } else if (el.tagName === 'w:hyperlink') {
        const rId = el.getAttribute('r:id') || '';
        const href = relsMap.get(rId);
        const linkText = Array.from(el.getElementsByTagName('w:r'))
          .map(parseRun)
          .join('')
          .replace(/\*\*/g, '')
          .trim();
        if (href && linkText) {
          parts.push(`[${linkText}](${href})`);
        } else {
          parts.push(linkText);
        }
      }
    });

    const rawText = parts
      .join('')
      .replace(/\*\*\*\*/g, '')
      .replace(/\*\* \*\*/g, ' ')
      .trim();

    if (!rawText) return '';

    if (headingLevel > 0) {
      const cleanHeading = rawText.replace(/\*\*/g, '').trim();
      return `\n\n${'#'.repeat(headingLevel)} ${cleanHeading}\n\n`;
    }
    if (isListItem) {
      return `- ${rawText}\n`;
    }
    if (isQuote) {
      return `\n> ${rawText.replace(/\n+/g, '\n> ')}\n`;
    }
    return `\n\n${rawText}\n\n`;
  }

  function parseTable(tblNode: Element): string {
    const rows = Array.from(tblNode.getElementsByTagName('w:tr'));
    if (rows.length === 0) return '';

    const matrix: string[][] = [];
    let maxCols = 0;

    for (const tr of rows) {
      const cells = Array.from(tr.getElementsByTagName('w:tc')).map((tc) => {
        const pTexts = Array.from(tc.getElementsByTagName('w:p'))
          .map((p) =>
            Array.from(p.getElementsByTagName('w:r'))
              .map(parseRun)
              .join('')
              .trim()
          )
          .filter(Boolean);
        return pTexts.join(' ').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
      });

      if (cells.some((c) => c.length > 0)) {
        matrix.push(cells);
        if (cells.length > maxCols) maxCols = cells.length;
      }
    }

    if (matrix.length === 0 || maxCols === 0) return '';

    const normalized = matrix.map((r) => {
      const copy = [...r];
      while (copy.length < maxCols) copy.push('');
      return copy;
    });

    const header = `| ${normalized[0].join(' | ')} |`;
    const divider = `| ${normalized[0].map(() => '---').join(' | ')} |`;
    const body = normalized
      .slice(1)
      .map((r) => `| ${r.join(' | ')} |`)
      .join('\n');

    return `\n\n${header}\n${divider}${body ? '\n' + body : ''}\n\n`;
  }

  const blocks: string[] = [];
  Array.from(body.childNodes).forEach((node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    if (el.tagName === 'w:p') {
      blocks.push(parseParagraph(el));
    } else if (el.tagName === 'w:tbl') {
      blocks.push(parseTable(el));
    }
  });

  const combined = blocks
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const fallbackTitle = fallbackTitleFromFilename(file.name);
  if (!/^#{1,3}\s+/m.test(combined)) {
    return smartFormatPlainText(combined, fallbackTitle);
  }
  return ensureTopHeading(combined, fallbackTitle);
}

// ============================================================================
// 4. Нативный парсер .pdf (FlateDecode потоки, UTF-16BE / UTF-8 / Literal текст)
// ============================================================================

async function inflateZlibBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') return compressed;
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const writer = ds.writable.getWriter();
      writer.write(compressed as unknown as BufferSource).catch(() => {});
      writer.close().catch(() => {});

      const reader = ds.readable.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          total += value.byteLength;
        }
      }
      if (total > 0) {
        const out = new Uint8Array(total);
        let offset = 0;
        for (const c of chunks) {
          out.set(c, offset);
          offset += c.byteLength;
        }
        return out;
      }
    } catch {
      // Try next format
    }
  }
  return compressed;
}

function decodePdfLiteralString(raw: string): string {
  // Раскодирование восьмеричных \ddd и управляющих последовательностей в (...)
  const bytes: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next >= '0' && next <= '7') {
        const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || next;
        bytes.push(parseInt(oct, 8));
        i += oct.length;
        continue;
      }
      if (next === 'n') {
        bytes.push(10);
        i++;
        continue;
      }
      if (next === 'r') {
        bytes.push(13);
        i++;
        continue;
      }
      if (next === 't') {
        bytes.push(9);
        i++;
        continue;
      }
      bytes.push(next.charCodeAt(0));
      i++;
      continue;
    }
    bytes.push(ch.charCodeAt(0));
  }

  const u8 = new Uint8Array(bytes);
  // Проверка BOM UTF-16BE
  if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(u8.subarray(2));
  }
  // Пробуем UTF-8, если валидно
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(u8);
  } catch {
    return new TextDecoder('windows-1251').decode(u8);
  }
}

function decodePdfHexString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 1 ? clean + '0' : clean;
  const u8 = new Uint8Array(padded.length / 2);
  for (let i = 0; i < padded.length; i += 2) {
    u8[i / 2] = parseInt(padded.slice(i, i + 2), 16);
  }

  if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(u8.subarray(2));
  }
  // Пробуем UTF-8, иначе UTF-16BE
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(u8);
  } catch {
    if (u8.length % 2 === 0) {
      return new TextDecoder('utf-16be').decode(u8);
    }
    return new TextDecoder('utf-8').decode(u8);
  }
}

async function convertPdfToMarkdown(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const latin1 = new TextDecoder('latin1').decode(bytes);
  const fallbackTitle = fallbackTitleFromFilename(file.name);

  const decodedStreams: string[] = [];

  // Находим все потоки stream ... endstream
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;

  while ((match = streamRegex.exec(latin1)) !== null) {
    const dict = match[1];
    const bodyLatin1 = match[2];
    const rawSlice = new Uint8Array(bodyLatin1.length);
    for (let i = 0; i < bodyLatin1.length; i++) {
      rawSlice[i] = bodyLatin1.charCodeAt(i) & 0xff;
    }

    let streamBytes: Uint8Array = rawSlice;
    if (/\/FlateDecode/.test(dict)) {
      streamBytes = await inflateZlibBytes(rawSlice);
    }

    const streamText = new TextDecoder('latin1').decode(streamBytes);
    if (streamText.includes('BT') && streamText.includes('ET')) {
      decodedStreams.push(streamText);
    }
  }

  if (decodedStreams.length === 0 && latin1.includes('BT')) {
    decodedStreams.push(latin1);
  }

  const lines: string[] = [];

  for (const stream of decodedStreams) {
    const btBlocks = stream.match(/BT[\s\S]*?ET/g) || [];
    for (const block of btBlocks) {
      let currentFontSize = 11;
      const lineParts: string[] = [];

      // Построчный разбор операторов внутри BT ... ET
      const tokenRegex =
        /\/F\d+\s+(\d+(?:\.\d+)?)\s+Tf|<([0-9A-Fa-f\s]+)>\s*Tj|\(((?:\\.|[^\\()])*)\)\s*Tj|\[([\s\S]*?)\]\s*TJ|(T\*|Td|TD)/g;
      let tok: RegExpExecArray | null;

      const flushLine = () => {
        const text = lineParts.join('').trim();
        lineParts.length = 0;
        if (!text) return;

        if (currentFontSize >= 18 && !text.startsWith('#')) {
          lines.push(`# ${text}`);
        } else if (currentFontSize >= 14 && !text.startsWith('#')) {
          lines.push(`## ${text}`);
        } else if (currentFontSize >= 12.5 && !text.startsWith('#')) {
          lines.push(`### ${text}`);
        } else {
          lines.push(text);
        }
      };

      while ((tok = tokenRegex.exec(block)) !== null) {
        if (tok[1] !== undefined) {
          currentFontSize = parseFloat(tok[1]);
        } else if (tok[2] !== undefined) {
          lineParts.push(decodePdfHexString(tok[2]));
        } else if (tok[3] !== undefined) {
          lineParts.push(decodePdfLiteralString(tok[3]));
        } else if (tok[4] !== undefined) {
          const arrContent = tok[4];
          const subRegex = /<([0-9A-Fa-f\s]+)>|\(((?:\\.|[^\\()])*)\)/g;
          let sub: RegExpExecArray | null;
          while ((sub = subRegex.exec(arrContent)) !== null) {
            if (sub[1] !== undefined) lineParts.push(decodePdfHexString(sub[1]));
            else if (sub[2] !== undefined) lineParts.push(decodePdfLiteralString(sub[2]));
          }
        } else if (tok[5] !== undefined) {
          flushLine();
        }
      }
      flushLine();
    }
  }

  const extractedText = lines.join('\n').trim();
  if (!extractedText) {
    throw new Error('Не удалось извлечь текстовый слой из PDF (возможно, это скан без OCR)');
  }

  return smartFormatPlainText(extractedText, fallbackTitle);
}

// ============================================================================
// 5. Единая точка входа конвертации файла или вставки из буфера обмена
// ============================================================================

export async function convertFileToMarkdown(file: File): Promise<ConversionResult> {
  const format = detectFileFormat(file);
  const fallbackTitle = fallbackTitleFromFilename(file.name);

  let markdown = '';

  if (format === 'docx') {
    markdown = await convertDocxToMarkdown(file);
  } else if (format === 'pdf') {
    markdown = await convertPdfToMarkdown(file);
  } else if (format === 'html') {
    const htmlText = await file.text();
    markdown = convertHtmlToMarkdown(htmlText, fallbackTitle);
  } else if (format === 'txt') {
    const plainText = await file.text();
    markdown = smartFormatPlainText(plainText, fallbackTitle);
  } else {
    const mdText = await file.text();
    markdown = ensureTopHeading(mdText, fallbackTitle);
  }

  return {
    markdown,
    format,
    detectedTitle: extractFirstH1(markdown) || fallbackTitle || null,
    sectionsCount: countMarkdownSections(markdown),
  };
}

export function convertClipboardToMarkdown(
  htmlData: string | null | undefined,
  plainData: string | null | undefined,
  fallbackTitle?: string
): ConversionResult {
  const cleanHtml = (htmlData || '').trim();
  const cleanPlain = (plainData || '').trim();

  // Если вставлен уже готовый Markdown (например, из ответа ИИ), используем его напрямую
  if (cleanPlain && /^#{1,3}\s+.+$/m.test(cleanPlain)) {
    const markdown = ensureTopHeading(cleanPlain, fallbackTitle);
    return {
      markdown,
      format: 'md',
      detectedTitle: extractFirstH1(markdown),
      sectionsCount: countMarkdownSections(markdown),
    };
  }

  if (cleanHtml && /<(?:h[1-6]|table|ul|ol|blockquote|strong|b|p|div)/i.test(cleanHtml)) {
    const markdown = convertHtmlToMarkdown(cleanHtml, fallbackTitle);
    return {
      markdown,
      format: 'html',
      detectedTitle: extractFirstH1(markdown),
      sectionsCount: countMarkdownSections(markdown),
    };
  }

  const markdown = smartFormatPlainText(cleanPlain, fallbackTitle);
  return {
    markdown,
    format: 'txt',
    detectedTitle: extractFirstH1(markdown),
    sectionsCount: countMarkdownSections(markdown),
  };
}
