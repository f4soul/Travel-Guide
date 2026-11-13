// Офлайн-рендерер флагов стран (Regional Indicator Symbols U+1F1E6..U+1F1FF)
// Преобразует пары региональных индикаторов (например, 🇨🇳 -> CN) во встроенные векторные <svg class="inline-country-flag">.
// Почему инлайн-<svg>, а не <img> и не системный шрифт:
// 1. В .markdown-body тег <img> имеет блочные стили (display: block; margin: 1.5em auto), которые разрывают строку заголовка.
// 2. На Windows системный шрифт Segoe UI Emoji не содержит флагов вовсе и рендерит латинские буквы «CN».
// 3. Векторный инлайн-<svg> рендерится в одной строке с текстом на любой ОС и работает 100% офлайн.

const OFFLINE_FLAG_SVGS: Record<string, string> = {
  CN: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#de2910"/><polygon fill="#ffde00" points="5,2 6.1,5.5 9.8,5.5 6.8,7.7 7.9,11.2 5,9 2.1,11.2 3.2,7.7 0.2,5.5 3.9,5.5"/><circle fill="#ffde00" cx="11" cy="2.5" r="0.9"/><circle fill="#ffde00" cx="13" cy="4.5" r="0.9"/><circle fill="#ffde00" cx="13" cy="7.5" r="0.9"/><circle fill="#ffde00" cx="11" cy="9.5" r="0.9"/></svg>`,
  JP: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ffffff" stroke="#e5e0d8" stroke-width="1"/><circle cx="15" cy="10" r="6" fill="#bc002d"/></svg>`,
  IT: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ffffff"/><path d="M0,3 A3,3 0 0,1 3,0 H10 V20 H3 A3,3 0 0,1 0,17 Z" fill="#009246"/><path d="M20,0 H27 A3,3 0 0,1 30,3 V17 A3,3 0 0,1 27,20 H20 Z" fill="#ce2b37"/></svg>`,
  FR: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ffffff"/><path d="M0,3 A3,3 0 0,1 3,0 H10 V20 H3 A3,3 0 0,1 0,17 Z" fill="#002395"/><path d="M20,0 H27 A3,3 0 0,1 30,3 V17 A3,3 0 0,1 27,20 H20 Z" fill="#ed2939"/></svg>`,
  ES: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#aa151b"/><rect y="5" width="30" height="10" fill="#f1bf00"/></svg>`,
  DE: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ffce00"/><path d="M0,3 A3,3 0 0,1 3,0 H27 A3,3 0 0,1 30,3 V6.7 H0 Z" fill="#000000"/><rect y="6.7" width="30" height="6.7" fill="#dd0000"/></svg>`,
  TR: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#e30a17"/><circle cx="11.5" cy="10" r="5" fill="#ffffff"/><circle cx="12.8" cy="10" r="4" fill="#e30a17"/><polygon fill="#ffffff" points="16.5,10 19.5,11 18.3,8.5 20.2,10.5 18.3,11.5"/></svg>`,
  TH: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#a51931"/><rect y="3.3" width="30" height="13.4" fill="#f4f5f8"/><rect y="6.6" width="30" height="6.8" fill="#2d2a4a"/></svg>`,
  VN: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#da251d"/><polygon fill="#ffff00" points="15,4 16.8,9.2 22.2,9.2 17.8,12.4 19.5,17.6 15,14.4 10.5,17.6 12.2,12.4 7.8,9.2 13.2,9.2"/></svg>`,
  AE: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ffffff"/><rect width="30" height="6.7" fill="#00732f"/><rect y="13.3" width="30" height="6.7" fill="#000000"/><path d="M0,3 A3,3 0 0,1 3,0 H8 V20 H3 A3,3 0 0,1 0,17 Z" fill="#ff0000"/></svg>`,
  GE: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ffffff" stroke="#e5e0d8" stroke-width="1"/><rect x="13" width="4" height="20" fill="#ff0000"/><rect y="8" width="30" height="4" fill="#ff0000"/></svg>`,
  AM: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#f2a800"/><rect width="30" height="6.7" fill="#d90012"/><rect y="6.7" width="30" height="6.7" fill="#0033a0"/></svg>`,
  UZ: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#1eb53a"/><rect width="30" height="6.5" fill="#0099b5"/><rect y="6.5" width="30" height="7" fill="#ffffff"/><rect y="6.2" width="30" height="0.6" fill="#ce1126"/><rect y="13.2" width="30" height="0.6" fill="#ce1126"/></svg>`,
  KZ: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#00afca"/><circle cx="15" cy="10" r="4.2" fill="#fec50c"/></svg>`,
  RU: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#d52b1e"/><rect width="30" height="6.7" fill="#ffffff"/><rect y="6.7" width="30" height="6.7" fill="#0039a6"/></svg>`,
  KR: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ffffff" stroke="#e5e0d8" stroke-width="1"/><circle cx="15" cy="10" r="5" fill="#cd2e3a"/><path d="M10,10 A5,5 0 0,0 20,10 A2.5,2.5 0 0,0 15,10 A2.5,2.5 0 0,1 10,10 Z" fill="#0047a0"/></svg>`,
  ID: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ffffff" stroke="#e5e0d8" stroke-width="1"/><path d="M0,3 A3,3 0 0,1 3,0 H27 A3,3 0 0,1 30,3 V10 H0 Z" fill="#ce1126"/></svg>`,
  IN: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#138808"/><rect width="30" height="6.7" fill="#ff9933"/><rect y="6.7" width="30" height="6.7" fill="#ffffff"/><circle cx="15" cy="10" r="2.4" fill="#000080"/></svg>`,
  EG: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#000000"/><rect width="30" height="6.7" fill="#ce1126"/><rect y="6.7" width="30" height="6.7" fill="#ffffff"/><circle cx="15" cy="10" r="1.8" fill="#c09300"/></svg>`,
  PT: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ff0000"/><path d="M0,3 A3,3 0 0,1 3,0 H12 V20 H3 A3,3 0 0,1 0,17 Z" fill="#006600"/><circle cx="12" cy="10" r="3.5" fill="#ffff00"/></svg>`,
  GR: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#0d5eaf"/><rect y="2.2" width="30" height="2.2" fill="#ffffff"/><rect y="6.6" width="30" height="2.2" fill="#ffffff"/><rect y="11" width="30" height="2.2" fill="#ffffff"/><rect y="15.4" width="30" height="2.2" fill="#ffffff"/><rect width="11" height="11" fill="#0d5eaf"/><rect x="4.4" width="2.2" height="11" fill="#ffffff"/><rect y="4.4" width="11" height="2.2" fill="#ffffff"/></svg>`,
  CH: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#d52b1e"/><rect x="13" y="4" width="4" height="12" fill="#ffffff"/><rect x="9" y="8" width="12" height="4" fill="#ffffff"/></svg>`,
  AT: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#ed2939"/><rect y="6.7" width="30" height="6.7" fill="#ffffff"/></svg>`,
  GB: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#012169"/><path d="M0,0 L30,20 M30,0 L0,20" stroke="#ffffff" stroke-width="3.5"/><rect x="12.5" width="5" height="20" fill="#ffffff"/><rect y="7.5" width="30" height="5" fill="#ffffff"/><rect x="13.5" width="3" height="20" fill="#c8102e"/><rect y="8.5" width="30" height="3" fill="#c8102e"/></svg>`,
  US: `<svg class="inline-country-flag" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" rx="3" fill="#b22234"/><rect y="3" width="30" height="2.5" fill="#ffffff"/><rect y="8" width="30" height="2.5" fill="#ffffff"/><rect y="13" width="30" height="2.5" fill="#ffffff"/><rect width="13" height="10.5" fill="#3c3b6e"/></svg>`,
};

const REGIONAL_PAIR_REGEX = /([\u{1F1E6}-\u{1F1FF}]{2})/gu;

export function formatFlagsInHtml(html: string): string {
  if (!html) return html;

  return html.replace(REGIONAL_PAIR_REGEX, (match) => {
    const chars = Array.from(match);
    if (chars.length !== 2) return match;
    const code = chars
      .map((ch) => String.fromCharCode((ch.codePointAt(0) ?? 0) - 0x1f1e6 + 65))
      .join('')
      .toUpperCase();

    const svg = OFFLINE_FLAG_SVGS[code];
    if (svg) {
      return svg;
    }

    return `<span class="inline-country-code-badge">${code}</span>`;
  });
}
