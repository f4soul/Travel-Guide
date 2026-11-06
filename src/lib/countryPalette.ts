/**
 * Умный подбор гармоничного акцентного цвета путеводителя (light / dark пары)
 * и стартовых городов маршрута по национальному флагу и культурному коду страны.
 *
 * Все оттенки адаптированы под редакционную палитру Nomadic:
 * - light: глубокий, контрастный тон для тёплой бумажной темы (#faf8f5)
 * - dark: осветлённый, насыщенный тон для тёмной темы (#171412)
 */

export interface CountryPaletteMatch {
  country: string;
  paletteName: string;
  light: string;
  dark: string;
  defaultCities: string[];
}

interface CountryPaletteEntry {
  country: string;
  paletteName: string;
  light: string;
  dark: string;
  defaultCities: string[];
  /**
   * Токены названия страны (рус/англ).
   * - Короткие токены (<= 4 символов, например 'сша', 'оаэ', 'куба', 'перу', 'кипр') проверяются на точное совпадение слова.
   * - Длинные префиксы (>= 5 символов, например 'доминикан', 'сингапур', 'япони') проверяются строго с НАЧАЛА слова (word.startsWith),
   *   чтобы исключить ложные срабатывания внутри других слов.
   */
  countryTokens: string[];
  /**
   * Однозначные названия столиц/ключевых регионов для резервного распознавания из заголовка файла,
   * если в H1 указан только город (например, "# Стамбул" или "# Токио и Киото").
   */
  cityTokens?: string[];
}

const COUNTRY_PALETTES: CountryPaletteEntry[] = [
  // ================= АЗИЯ И БЛИЖНИЙ ВОСТОК =================
  {
    country: 'Япония',
    paletteName: 'Хиномару кармин',
    light: '#B8293D',
    dark: '#E24E63',
    defaultCities: ['Токио', 'Камакура', 'Киото', 'Осака'],
    countryTokens: ['япони', 'japan'],
    cityTokens: ['токио', 'tokyo', 'киото', 'kyoto', 'осак', 'osaka', 'саппоро', 'хоккайдо', 'окинав'],
  },
  {
    country: 'Китай',
    paletteName: 'Императорская киноварь',
    light: '#C1440E',
    dark: '#E35A1C',
    defaultCities: ['Пекин', 'Сиань', 'Чэнду', 'Шанхай'],
    countryTokens: ['китай', 'китая', 'китае', 'китаю', 'кнр', 'china'],
    cityTokens: ['пекин', 'beijing', 'шанха', 'shanghai', 'сиань', 'чунцин', 'чэнду', 'цзючжайгоу', 'гуанчжоу', 'шэньчжэн', 'чжанцзяцзе', 'гонконг'],
  },
  {
    country: 'Сингапур',
    paletteName: 'Алая орхидея',
    light: '#C83745',
    dark: '#E85A68',
    defaultCities: ['Марина-Бэй', 'Чайнатаун', 'Сентоза'],
    countryTokens: ['сингапур', 'singapore'],
    cityTokens: ['сентоз', 'марина-бэй'],
  },
  {
    country: 'Таиланд',
    paletteName: 'Королевский индиго',
    light: '#3A5284',
    dark: '#6380C2',
    defaultCities: ['Бангкок', 'Чиангмай', 'Пхукет'],
    countryTokens: ['таиланд', 'тайланд', 'thailand'],
    cityTokens: ['бангкок', 'bangkok', 'пхукет', 'phuket', 'чиангма', 'самуи', 'краби', 'паттай'],
  },
  {
    country: 'Вьетнам',
    paletteName: 'Красный лотос',
    light: '#B83B2A',
    dark: '#E05A47',
    defaultCities: ['Ханой', 'Бухта Халонг', 'Хойан', 'Хошимин'],
    countryTokens: ['вьетнам', 'vietnam'],
    cityTokens: ['ханой', 'ханое', 'hanoi', 'хошимин', 'сайгон', 'дананг', 'хойан', 'нячанг', 'фукуок'],
  },
  {
    country: 'Индонезия',
    paletteName: 'Тропическая терракота',
    light: '#A84432',
    dark: '#D4624E',
    defaultCities: ['Убуд', 'Чангу', 'Улувату', 'Нуса-Пенида'],
    countryTokens: ['индонези', 'indonesia', 'бали', 'bali'],
    cityTokens: ['убуд', 'ubud', 'чангу', 'семиньяк', 'джакарт', 'ломбок', 'нуса-пенид'],
  },
  {
    country: 'Малайзия',
    paletteName: 'Королевский сапфир',
    light: '#284E8A',
    dark: '#527BC0',
    defaultCities: ['Куала-Лумпур', 'Пенанг', 'Лангкави'],
    countryTokens: ['малайзи', 'malaysia'],
    cityTokens: ['куала-лумпур', 'лангкав', 'пенанг', 'кота-кинабалу'],
  },
  {
    country: 'Филиппины',
    paletteName: 'Тихоокеанский лазурит',
    light: '#1D6896',
    dark: '#4293C4',
    defaultCities: ['Манила', 'Эль-Нидо', 'Корон', 'Боракай'],
    countryTokens: ['филиппин', 'philippines'],
    cityTokens: ['манил', 'борака', 'палаван', 'эль-нидо', 'себу', 'бохол'],
  },
  {
    country: 'Южная Корея',
    paletteName: 'Сеульский индиго',
    light: '#2F558A',
    dark: '#5682BF',
    defaultCities: ['Сеул', 'Кёнджу', 'Пусан', 'Чеджу'],
    countryTokens: ['корея', 'кореи', 'корею', 'корее', 'южная корея', 'korea'],
    cityTokens: ['сеул', 'seoul', 'пусан', 'busan', 'чеджу', 'jeju', 'кёнджу'],
  },
  {
    country: 'Индия',
    paletteName: 'Индийский шафран',
    light: '#C4601B',
    dark: '#E68038',
    defaultCities: ['Дели', 'Агра', 'Джайпур', 'Варанаси'],
    countryTokens: ['индия', 'индии', 'индию', 'индией', 'india', 'гоа', 'goa'],
    cityTokens: ['дели', 'нью-дели', 'delhi', 'мумбаи', 'джайпур', 'варанаси', 'керал', 'ришикеш'],
  },
  {
    country: 'Шри-Ланка',
    paletteName: 'Цейлонская корица',
    light: '#A85523',
    dark: '#D4753E',
    defaultCities: ['Сигирия', 'Канди', 'Элла', 'Мирисса'],
    countryTokens: ['шри-ланк', 'шри ланк', 'цейлон', 'sri lanka'],
    cityTokens: ['коломбо', 'канди', 'сигири', 'мирисс', 'унаватун', 'галле'],
  },
  {
    country: 'Мальдивы',
    paletteName: 'Океанская лагуна',
    light: '#177E89',
    dark: '#34A8B5',
    defaultCities: ['Мале', 'Тодду', 'Дигура', 'Баа Атолл'],
    countryTokens: ['мальдив', 'maldives'],
    cityTokens: ['маафуш', 'тодду', 'дигур'],
  },
  {
    country: 'Непал',
    paletteName: 'Гималайский кармин',
    light: '#A62B38',
    dark: '#D6505E',
    defaultCities: ['Катманду', 'Покхара', 'Нагаркот'],
    countryTokens: ['непал', 'nepal'],
    cityTokens: ['катманду', 'покхар', 'аннапурн', 'эверест'],
  },
  {
    country: 'Камбоджа',
    paletteName: 'Кхмерский сапфир',
    light: '#294D82',
    dark: '#527BB8',
    defaultCities: ['Сиемреап', 'Ангкор-Ват', 'Пномпень'],
    countryTokens: ['камбодж', 'cambodia'],
    cityTokens: ['сиемреап', 'ангкор', 'пномпен'],
  },
  {
    country: 'Монголия',
    paletteName: 'Вечное синее небо',
    light: '#225991',
    dark: '#4A86C4',
    defaultCities: ['Улан-Батор', 'Пустыня Гоби', 'Каракорум'],
    countryTokens: ['монголи', 'mongolia'],
    cityTokens: ['улан-батор'],
  },
  {
    country: 'ОАЭ',
    paletteName: 'Золото пустыни',
    light: '#B5832A',
    dark: '#DCA442',
    defaultCities: ['Дубай', 'Абу-Даби', 'Хатта'],
    countryTokens: ['оаэ', 'эмират', 'uae', 'emirates'],
    cityTokens: ['дубай', 'дубае', 'дубая', 'dubai', 'абу-даб', 'шардж', 'рас-эль-хайм'],
  },
  {
    country: 'Катар',
    paletteName: 'Катарский марун',
    light: '#8A2442',
    dark: '#C24A6C',
    defaultCities: ['Доха', 'Лусаил', 'Аль-Вакра'],
    countryTokens: ['катар', 'qatar'],
    cityTokens: ['доха', 'дохе', 'doha'],
  },
  {
    country: 'Оман',
    paletteName: 'Аравийский ладан',
    light: '#AD422D',
    dark: '#D9664E',
    defaultCities: ['Маскат', 'Низва', 'Вахиба', 'Сур'],
    countryTokens: ['оман', 'омана', 'омане', 'оману', 'оманск', 'oman'],
    cityTokens: ['маскат', 'muscat', 'низва'],
  },
  {
    country: 'Саудовская Аравия',
    paletteName: 'Изумруд пустыни',
    light: '#1E6E47',
    dark: '#3C9E6E',
    defaultCities: ['Эр-Рияд', 'Аль-Ула', 'Джидда'],
    countryTokens: ['саудовск', 'saudi'],
    cityTokens: ['эр-рияд', 'аль-ул', 'джидд'],
  },
  {
    country: 'Иордания',
    paletteName: 'Розовый камень Петры',
    light: '#B04636',
    dark: '#DB6958',
    defaultCities: ['Амман', 'Петра', 'Вади-Рам', 'Акаба'],
    countryTokens: ['иордани', 'jordan'],
    cityTokens: ['амман', 'вади-рам', 'акаб'],
  },
  {
    country: 'Израиль',
    paletteName: 'Белый город и лазурь',
    light: '#1E5B94',
    dark: '#4688C7',
    defaultCities: ['Тель-Авив', 'Иерусалим', 'Хайфа'],
    countryTokens: ['израил', 'israel'],
    cityTokens: ['тель-авив', 'иерусалим', 'эйлат'],
  },

  // ================= КАВКАЗ, СНГ И ЦЕНТРАЛЬНАЯ АЗИЯ =================
  {
    country: 'Грузия',
    paletteName: 'Саперави и гранат',
    light: '#9E2A3A',
    dark: '#D45062',
    defaultCities: ['Тбилиси', 'Казбеги', 'Кахетия', 'Батуми'],
    countryTokens: ['грузи', 'georgia', 'сакартвел'],
    cityTokens: ['тбилис', 'tbilisi', 'казбег', 'степанцминд', 'батум', 'batumi', 'кутаис', 'сигнах', 'кахети', 'мцхет', 'сванети', 'боржом'],
  },
  {
    country: 'Армения',
    paletteName: 'Армянский туф и абрикос',
    light: '#C25925',
    dark: '#E57942',
    defaultCities: ['Ереван', 'Гарни и Гегард', 'Севан', 'Дилижан'],
    countryTokens: ['армени', 'armenia'],
    cityTokens: ['ереван', 'yerevan', 'гюмр', 'дилижан', 'севан', 'татев', 'гегард'],
  },
  {
    country: 'Азербайджан',
    paletteName: 'Каспийская лазурь',
    light: '#1F6C8C',
    dark: '#3E96BA',
    defaultCities: ['Баку', 'Гобустан', 'Шеки', 'Габала'],
    countryTokens: ['азербайджан', 'azerbaijan'],
    cityTokens: ['баку', 'baku', 'гобустан', 'шахдаг', 'габал'],
  },
  {
    country: 'Узбекистан',
    paletteName: 'Самаркандская лазурь',
    light: '#1B7A8C',
    dark: '#38A4B8',
    defaultCities: ['Ташкент', 'Самарканд', 'Бухара', 'Хива'],
    countryTokens: ['узбекистан', 'uzbekistan'],
    cityTokens: ['ташкент', 'tashkent', 'самарканд', 'samarkand', 'бухар', 'bukhara', 'хива', 'хиве'],
  },
  {
    country: 'Казахстан',
    paletteName: 'Небо степи',
    light: '#1A7891',
    dark: '#39A0BD',
    defaultCities: ['Алматы', 'Чарынский каньон', 'Озёра Кольсай'],
    countryTokens: ['казахстан', 'kazakhstan'],
    cityTokens: ['алмат', 'almaty', 'астан', 'astana', 'чарын', 'кольса', 'мангистау', 'актау', 'бозжир'],
  },
  {
    country: 'Кыргызстан',
    paletteName: 'Алый Тянь-Шань',
    light: '#B3362A',
    dark: '#DE594B',
    defaultCities: ['Бишкек', 'Иссык-Куль', 'Каракол', 'Сон-Куль'],
    countryTokens: ['кыргызстан', 'киргизи', 'kyrgyzstan'],
    cityTokens: ['бишкек', 'иссык-кул', 'каракол', 'сон-куль', 'ала-арча'],
  },
  {
    country: 'Таджикистан',
    paletteName: 'Памирский бирюзовый',
    light: '#1B756D',
    dark: '#3BA39A',
    defaultCities: ['Душанбе', 'Фанские горы', 'Искандеркуль'],
    countryTokens: ['таджикистан', 'tajikistan'],
    cityTokens: ['душанбе', 'памир', 'искандеркул', 'худжанд'],
  },
  {
    country: 'Абхазия',
    paletteName: 'Пицундская сосна',
    light: '#266B4E',
    dark: '#449C76',
    defaultCities: ['Гагра', 'Пицунда', 'Озеро Рица', 'Новый Афон'],
    countryTokens: ['абхази', 'abkhazia'],
    cityTokens: ['гагр', 'пицунд', 'новый афон', 'сухум'],
  },
  {
    country: 'Беларусь',
    paletteName: 'Беловежский изумруд',
    light: '#2E6B4E',
    dark: '#4A9974',
    defaultCities: ['Минск', 'Мир и Несвиж', 'Брест', 'Гродно'],
    countryTokens: ['беларус', 'белорусси', 'belarus'],
    cityTokens: ['минск', 'брест', 'гродно', 'витебск', 'несвиж'],
  },
  {
    country: 'Россия',
    paletteName: 'Северный кобальт',
    light: '#29568F',
    dark: '#5282C2',
    defaultCities: ['Москва', 'Санкт-Петербург', 'Казань'],
    countryTokens: ['росси', 'рф', 'russia'],
    cityTokens: [
      'москв', 'санкт-петербург', 'петербург', 'казан', 'сочи', 'байкал',
      'иркутск', 'алтай', 'алтае', 'камчатк', 'калининград', 'владивосток',
      'мурманск', 'териберк', 'дагестан', 'карели', 'осети', 'эльбрус', 'суздал',
    ],
  },

  // ================= ЕВРОПА И СРЕДИЗЕМНОМОРЬЕ =================
  {
    country: 'Турция',
    paletteName: 'Анатолийский кармин',
    light: '#B33232',
    dark: '#DF5656',
    defaultCities: ['Стамбул', 'Каппадокия', 'Анталья', 'Каш'],
    countryTokens: ['турци', 'turkey', 'turkiye'],
    cityTokens: ['стамбул', 'istanbul', 'каппадоки', 'cappadocia', 'анталь', 'бодрум', 'фетхие', 'измир', 'памуккале', 'алань', 'кемер'],
  },
  {
    country: 'Италия',
    paletteName: 'Тосканский кипарис',
    light: '#2D6E4E',
    dark: '#489E73',
    defaultCities: ['Рим', 'Флоренция', 'Венеция', 'Милан'],
    countryTokens: ['итали', 'italy', 'italia'],
    cityTokens: [
      'флоренци', 'florence', 'венеци', 'venice', 'милан', 'milan',
      'доломит', 'больцано', 'кортина', 'верон', 'неапол', 'амальф', 'тоскан', 'сицили', 'чинкве-терре', 'болонь',
    ],
  },
  {
    country: 'Испания',
    paletteName: 'Испанский шафран',
    light: '#C4621A',
    dark: '#E68235',
    defaultCities: ['Барселона', 'Мадрид', 'Севилья', 'Гранада'],
    countryTokens: ['испани', 'spain', 'espana'],
    cityTokens: ['барселон', 'barcelona', 'мадрид', 'madrid', 'севиль', 'валенси', 'гранад', 'малаг', 'майорк', 'тенериф', 'андалуси'],
  },
  {
    country: 'Франция',
    paletteName: 'Французский сапфир',
    light: '#2C4E80',
    dark: '#547CB5',
    defaultCities: ['Париж', 'Лион', 'Ницца', 'Прованс'],
    countryTokens: ['франци', 'france'],
    cityTokens: ['париж', 'paris', 'ницц', 'марсел', 'бордо', 'прованс', 'страсбург', 'шамони', 'норманди'],
  },
  {
    country: 'Португалия',
    paletteName: 'Азулежу и океан',
    light: '#266652',
    dark: '#42967C',
    defaultCities: ['Лиссабон', 'Синтра', 'Порту', 'Мадейра'],
    countryTokens: ['португали', 'portugal'],
    cityTokens: ['лиссабон', 'lisbon', 'порту', 'porto', 'синтр', 'алгарв', 'мадейр'],
  },
  {
    country: 'Греция',
    paletteName: 'Эгейский синий',
    light: '#1F6396',
    dark: '#458EC4',
    defaultCities: ['Афины', 'Санторини', 'Крит', 'Метеоры'],
    countryTokens: ['греци', 'greece'],
    cityTokens: ['афин', 'athens', 'санторин', 'santorini', 'крит', 'родос', 'салоник', 'корфу', 'миконос'],
  },
  {
    country: 'Кипр',
    paletteName: 'Средиземноморская медь',
    light: '#C46D29',
    dark: '#E38D47',
    defaultCities: ['Ларнака', 'Айя-Напа', 'Лимассол', 'Пафос'],
    countryTokens: ['кипр', 'кипра', 'кипре', 'кипру', 'cyprus'],
    cityTokens: ['лимассол', 'айя-нап', 'ларнак', 'пафос', 'никоси', 'протарас'],
  },
  {
    country: 'Черногория',
    paletteName: 'Адриатический гранат',
    light: '#A62C38',
    dark: '#D6505D',
    defaultCities: ['Котор', 'Будва', 'Пераст', 'Дурмитор'],
    countryTokens: ['черногори', 'montenegro'],
    cityTokens: ['котор', 'будв', 'дурмитор', 'херцег-нов', 'тиват', 'пераст'],
  },
  {
    country: 'Хорватия',
    paletteName: 'Далматинский кобальт',
    light: '#24598F',
    dark: '#4C85BF',
    defaultCities: ['Загреб', 'Плитвицкие озёра', 'Сплит', 'Дубровник'],
    countryTokens: ['хорвати', 'croatia'],
    cityTokens: ['дубровник', 'сплит', 'загреб', 'пула', 'ровинь'],
  },
  {
    country: 'Сербия',
    paletteName: 'Балканский кармин',
    light: '#A8323B',
    dark: '#D65660',
    defaultCities: ['Белград', 'Нови-Сад', 'Суботица', 'Златибор'],
    countryTokens: ['серби', 'serbia'],
    cityTokens: ['белград', 'нови-сад', 'златибор'],
  },
  {
    country: 'Албания',
    paletteName: 'Ионический рубин',
    light: '#A82E34',
    dark: '#D6545B',
    defaultCities: ['Тирана', 'Берат', 'Влёра', 'Ксамиль'],
    countryTokens: ['албани', 'albania'],
    cityTokens: ['тиран', 'саранд', 'ксамил'],
  },
  {
    country: 'Босния и Герцеговина',
    paletteName: 'Мостарский лазурит',
    light: '#26588C',
    dark: '#4E85BF',
    defaultCities: ['Сараево', 'Мостар', 'Благай', 'Яйце'],
    countryTokens: ['босни', 'герцеговин', 'bosnia'],
    cityTokens: ['сараев', 'мостар'],
  },
  {
    country: 'Исландия',
    paletteName: 'Ледниковый кобальт',
    light: '#245C94',
    dark: '#4B89C7',
    defaultCities: ['Рейкьявик', 'Вик', 'Йокульсарлон', 'Акюрейри'],
    countryTokens: ['исланди', 'iceland'],
    cityTokens: ['рейкьявик', 'reykjavik', 'акюрейр', 'акурейр', 'скоугафосс', 'йокульсарлон'],
  },
  {
    country: 'Норвегия',
    paletteName: 'Северный фьорд',
    light: '#255080',
    dark: '#4B7CB3',
    defaultCities: ['Осло', 'Берген', 'Гейрангер', 'Лофотены'],
    countryTokens: ['норвеги', 'norway'],
    cityTokens: ['осло', 'oslo', 'берген', 'тромсё', 'лофотен', 'ставангер', 'гейрангер'],
  },
  {
    country: 'Швеция',
    paletteName: 'Скандинавский кобальт',
    light: '#235B8C',
    dark: '#4A88BF',
    defaultCities: ['Стокгольм', 'Гётеборг', 'Мальмё'],
    countryTokens: ['швеци', 'sweden'],
    cityTokens: ['стокгольм', 'гётеборг'],
  },
  {
    country: 'Финляндия',
    paletteName: 'Озёрный ультрамарин',
    light: '#1E5487',
    dark: '#4682BA',
    defaultCities: ['Хельсинки', 'Турку', 'Рованиеми'],
    countryTokens: ['финлянди', 'finland'],
    cityTokens: ['хельсинк', 'лапланди', 'рованиеми'],
  },
  {
    country: 'Дания',
    paletteName: 'Датский кармин',
    light: '#AD2E39',
    dark: '#D9525E',
    defaultCities: ['Копенгаген', 'Оденсе', 'Орхус'],
    countryTokens: ['дания', 'дании', 'данию', 'дани', 'датск', 'denmark'],
    cityTokens: ['копенгаген', 'copenhagen'],
  },
  {
    country: 'Швейцария',
    paletteName: 'Альпийский кармин',
    light: '#B52B33',
    dark: '#DF4E56',
    defaultCities: ['Цюрих', 'Люцерн', 'Интерлакен', 'Церматт'],
    countryTokens: ['швейцари', 'switzerland'],
    cityTokens: ['цюрих', 'zurich', 'женев', 'люцерн', 'интерлакен', 'церматт', 'лаутербруннен', 'маттерхорн'],
  },
  {
    country: 'Германия',
    paletteName: 'Баварский янтарь',
    light: '#B37820',
    dark: '#DB9B3B',
    defaultCities: ['Берлин', 'Мюнхен', 'Замок Нойшванштайн'],
    countryTokens: ['германи', 'germany', 'deutschland'],
    cityTokens: ['берлин', 'berlin', 'мюнхен', 'munich', 'гамбург', 'франкфурт', 'дрезден', 'нойшванштайн', 'бавари'],
  },
  {
    country: 'Австрия',
    paletteName: 'Венский кармин',
    light: '#A82E3A',
    dark: '#D65260',
    defaultCities: ['Вена', 'Зальцбург', 'Гальштат', 'Инсбрук'],
    countryTokens: ['австри', 'austria'],
    cityTokens: ['вена', 'вене', 'вену', 'vienna', 'зальцбург', 'salzburg', 'инсбрук', 'гальштат', 'халльштатт', 'тироль'],
  },
  {
    country: 'Чехия',
    paletteName: 'Пражский гранат',
    light: '#A62E38',
    dark: '#D4525D',
    defaultCities: ['Прага', 'Чески-Крумлов', 'Карловы Вары'],
    countryTokens: ['чехия', 'чехии', 'чехию', 'чехи', 'чешск', 'czech'],
    cityTokens: ['прага', 'праге', 'прагу', 'prague', 'карловы вары', 'крумлов'],
  },
  {
    country: 'Венгрия',
    paletteName: 'Дунайский изумруд',
    light: '#2E6E52',
    dark: '#4B9B78',
    defaultCities: ['Будапешт', 'Сентендре', 'Озеро Балатон'],
    countryTokens: ['венгри', 'hungary'],
    cityTokens: ['будапешт', 'budapest', 'балатон'],
  },
  {
    country: 'Нидерланды',
    paletteName: 'Голландский кобальт',
    light: '#265385',
    dark: '#4D7FB8',
    defaultCities: ['Амстердам', 'Роттердам', 'Гаага', 'Утрехт'],
    countryTokens: ['нидерланд', 'голланди', 'netherlands'],
    cityTokens: ['амстердам', 'amsterdam', 'роттердам', 'гааг'],
  },
  {
    country: 'Бельгия',
    paletteName: 'Фламандский янтарь',
    light: '#B06D22',
    dark: '#D99141',
    defaultCities: ['Брюссель', 'Брюгге', 'Гент', 'Антверпен'],
    countryTokens: ['бельги', 'belgium'],
    cityTokens: ['брюссел', 'брюгге', 'антверпен'],
  },
  {
    country: 'Великобритания',
    paletteName: 'Королевский нэви',
    light: '#264B7A',
    dark: '#4D77AD',
    defaultCities: ['Лондон', 'Оксфорд', 'Эдинбург'],
    countryTokens: ['великобритани', 'англи', 'шотланди', 'британи', 'england', 'scotland'],
    cityTokens: ['лондон', 'london', 'эдинбург', 'оксфорд', 'кембридж', 'манчестер'],
  },

  // ================= АМЕРИКА И КАРИБЫ =================
  {
    country: 'Доминикана',
    paletteName: 'Карибский ультрамарин',
    light: '#1E6091',
    dark: '#4389BD',
    defaultCities: ['Санто-Доминго', 'Пунта-Кана', 'Самана'],
    countryTokens: ['доминикан', 'dominican'],
    cityTokens: ['пунта-кан', 'санто-доминг', 'саман', 'ла-роман', 'бока-чик', 'байяибе'],
  },
  {
    country: 'Куба',
    paletteName: 'Гаванский кобальт',
    light: '#235789',
    dark: '#4A82B8',
    defaultCities: ['Гавана', 'Варадеро', 'Тринидад', 'Виньялес'],
    countryTokens: ['куба', 'кубы', 'кубе', 'кубу', 'кубой', 'cuba'],
    cityTokens: ['гаван', 'havana', 'варадеро', 'тринидад', 'кайо-коко'],
  },
  {
    country: 'Мексика',
    paletteName: 'Изумрудная агава',
    light: '#266E52',
    dark: '#439C79',
    defaultCities: ['Мехико', 'Оахака', 'Канкун', 'Тулум'],
    countryTokens: ['мексик', 'mexico'],
    cityTokens: ['мехико', 'канкун', 'тулум', 'оахак', 'юкатан', 'чичен-ица'],
  },
  {
    country: 'США',
    paletteName: 'Атлантический синий',
    light: '#2B4C7E',
    dark: '#5378B0',
    defaultCities: ['Нью-Йорк', 'Лос-Анджелес', 'Сан-Франциско'],
    countryTokens: ['сша', 'америк', 'usa', 'america'],
    cityTokens: ['нью-йорк', 'new york', 'лос-анджелес', 'сан-франциско', 'майам', 'лас-вегас', 'чикаго', 'вашингтон', 'гавай', 'калифорни'],
  },
  {
    country: 'Канада',
    paletteName: 'Кленовый кармин',
    light: '#B52B36',
    dark: '#DF4F5B',
    defaultCities: ['Торонто', 'Монреаль', 'Ванкувер', 'Банф'],
    countryTokens: ['канад', 'canada'],
    cityTokens: ['торонто', 'ванкувер', 'монреал', 'банф'],
  },
  {
    country: 'Коста-Рика',
    paletteName: 'Тропический сельва',
    light: '#246E4E',
    dark: '#429E77',
    defaultCities: ['Сан-Хосе', 'Ла-Фортуна', 'Монтеверде', 'Мануэль-Антонио'],
    countryTokens: ['коста-рик', 'коста рик', 'costa rica'],
    cityTokens: ['монтеверде', 'ла-фортун'],
  },
  {
    country: 'Бразилия',
    paletteName: 'Изумруд Амазонии',
    light: '#297349',
    dark: '#46A36E',
    defaultCities: ['Рио-де-Жанейро', 'Водопады Игуасу', 'Сан-Паулу'],
    countryTokens: ['бразили', 'brazil'],
    cityTokens: ['рио-де-жанейро', 'сан-паулу', 'игуасу', 'копакабан'],
  },
  {
    country: 'Аргентина',
    paletteName: 'Небо Патагонии',
    light: '#296E9E',
    dark: '#4E9AD1',
    defaultCities: ['Буэнос-Айрес', 'Эль-Калафате', 'Ушуайя'],
    countryTokens: ['аргентин', 'argentina', 'патагони'],
    cityTokens: ['буэнос-айрес', 'ушуай', 'мендос', 'эль-калафате', 'барилоче'],
  },
  {
    country: 'Чили',
    paletteName: 'Тихоокеанский индиго',
    light: '#255285',
    dark: '#4C7FB8',
    defaultCities: ['Сантьяго', 'Атакама', 'Торрес-дель-Пайне'],
    countryTokens: ['чили', 'chile'],
    cityTokens: ['сантьяго', 'атакам', 'торрес-дель-пайне', 'вальпараисо'],
  },
  {
    country: 'Перу',
    paletteName: 'Андский кармин',
    light: '#AD3232',
    dark: '#D95555',
    defaultCities: ['Лима', 'Куско', 'Священная долина', 'Мачу-Пикчу'],
    countryTokens: ['перу', 'peru'],
    cityTokens: ['лима', 'лиме', 'куско', 'мачу-пикчу', 'арекип'],
  },
  {
    country: 'Колумбия',
    paletteName: 'Золото Эльдорадо',
    light: '#B57922',
    dark: '#DC9D3E',
    defaultCities: ['Богота', 'Медельин', 'Картахена'],
    countryTokens: ['колумби', 'colombia'],
    cityTokens: ['богот', 'медельин', 'картахен'],
  },

  // ================= АФРИКА И ОКЕАНИЯ =================
  {
    country: 'Египет',
    paletteName: 'Золото фараонов',
    light: '#B07C28',
    dark: '#D9A145',
    defaultCities: ['Каир и Гиза', 'Луксор', 'Асуан', 'Шарм-эль-Шейх'],
    countryTokens: ['египет', 'египт', 'egypt'],
    cityTokens: ['каир', 'cairo', 'луксор', 'асуан', 'хургад', 'шарм-эль-шейх', 'дахаб'],
  },
  {
    country: 'Марокко',
    paletteName: 'Глина Марракеша',
    light: '#A8382B',
    dark: '#D65749',
    defaultCities: ['Марракеш', 'Фес', 'Шефшауэн', 'Эс-Сувейра'],
    countryTokens: ['марокко', 'мароккан', 'morocco'],
    cityTokens: ['марракеш', 'marrakesh', 'касабланк', 'шефшауэн', 'рабат', 'эс-сувейр'],
  },
  {
    country: 'Тунис',
    paletteName: 'Карфагенский пурпур',
    light: '#AD2E39',
    dark: '#D9525E',
    defaultCities: ['Тунис и Карфаген', 'Сиди-Бу-Саид', 'Хаммамет', 'Джерба'],
    countryTokens: ['тунис', 'tunisia'],
    cityTokens: ['хаммамет', 'сусс', 'джерб', 'карфаген'],
  },
  {
    country: 'ЮАР',
    paletteName: 'Охра саванны',
    light: '#B56A24',
    dark: '#DC8C40',
    defaultCities: ['Кейптаун', 'Мыс Доброй Надежды', 'Парк Крюгера'],
    countryTokens: ['юар', 'южная африк', 'south africa'],
    cityTokens: ['кейптаун', 'йоханнесбург'],
  },
  {
    country: 'Танзания',
    paletteName: 'Лазурь Занзибара',
    light: '#1B758A',
    dark: '#3CA0B8',
    defaultCities: ['Аруша', 'Серенгети', 'Нгоронгоро', 'Занзибар'],
    countryTokens: ['танзани', 'занзибар', 'tanzania', 'zanzibar'],
    cityTokens: ['серенгет', 'килиманджаро', 'нгоронгоро', 'стоун-таун'],
  },
  {
    country: 'Кения',
    paletteName: 'Саванна Масаи-Мара',
    light: '#AD3D2B',
    dark: '#D9604C',
    defaultCities: ['Найроби', 'Масаи-Мара', 'Амбосели', 'Момбаса'],
    countryTokens: ['кения', 'кении', 'кению', 'кенией', 'кени', 'кенийск', 'kenya'],
    cityTokens: ['найроб', 'масаи-мар', 'момбас'],
  },
  {
    country: 'Маврикий',
    paletteName: 'Лагуна Ле-Морн',
    light: '#1A7885',
    dark: '#3AA3B2',
    defaultCities: ['Порт-Луи', 'Ле-Морн', 'Шамарель', 'Гранд-Бэй'],
    countryTokens: ['маврики', 'mauritius'],
    cityTokens: ['порт-луи', 'ле-морн', 'шамарел'],
  },
  {
    country: 'Сейшелы',
    paletteName: 'Гранитный океан',
    light: '#1B6E8C',
    dark: '#3C99BA',
    defaultCities: ['Маэ', 'Праслин', 'Ла-Диг'],
    countryTokens: ['сейшел', 'seychelles'],
    cityTokens: ['праслин', 'ла-диг'],
  },
  {
    country: 'Австралия',
    paletteName: 'Океанский кобальт',
    light: '#23538A',
    dark: '#4A80BF',
    defaultCities: ['Сидней', 'Мельбурн', 'Большой Барьерный риф'],
    countryTokens: ['австрали', 'australia'],
    cityTokens: ['сидне', 'sydney', 'мельбурн', 'melbourne', 'брисбен'],
  },
  {
    country: 'Новая Зеландия',
    paletteName: 'Изумрудный фьорд',
    light: '#216956',
    dark: '#3E9981',
    defaultCities: ['Окленд', 'Роторуа', 'Квинстаун', 'Милфорд-Саунд'],
    countryTokens: ['новая зеланди', 'зеланди', 'new zealand'],
    cityTokens: ['окленд', 'квинстаун', 'милфорд-саунд'],
  },
];

/**
 * Разбивает строку на отдельные слова в нижнем регистре (включая дефисные составные слова,
 * а также их части), чтобы проверять совпадения СТРОГО с начала слова и исключить
 * срабатывания внутри чужих слов (например, "агр" внутри "загранпаспорт" или "дели" внутри "недели").
 */
function extractCleanWords(text: string): string[] {
  const lower = text.toLowerCase().replace(/ё/g, 'е');
  const hyphenatedTokens = lower
    .split(/[^а-яa-z0-9-]+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length >= 2);

  const allWords = new Set<string>();
  for (const token of hyphenatedTokens) {
    allWords.add(token);
    if (token.includes('-')) {
      for (const part of token.split('-')) {
        if (part.length >= 2) allWords.add(part);
      }
    }
  }
  return Array.from(allWords);
}

/**
 * Строгая проверка совпадения токена со списком слов и нормализованной фразой:
 * - Многословные токены (например "шри ланк", "коста рик") проверяются по границе слова в строке.
 * - Короткие токены (<= 4 букв: "сша", "оаэ", "юар", "гоа", "бали", "перу", "куба", "кипр", "чили")
 *   требуют точного совпадения слова.
 * - Длинные префиксы (>= 5 букв: "доминикан", "сингапур", "япони") проверяются через word.startsWith(token).
 */
function matchesTokenStrictly(normalizedText: string, words: string[], rawToken: string): boolean {
  const token = rawToken.toLowerCase().replace(/ё/g, 'е').trim();
  if (!token) return false;

  if (token.includes(' ')) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^а-яa-z0-9])${escaped}`, 'i');
    return re.test(normalizedText);
  }

  // Короткие аббревиатуры и 2-3 буквенные коды (сша, оаэ, юар, рф, кнр, гоа)
  // требуют строгого равенства отдельного слова
  if (token.length <= 3) {
    return words.some((w) => w === token);
  }

  // Для слов и основ от 4 букв (кени -> кения/кении, дани -> дания, чехи -> чехия, оман -> омана)
  // сопоставляем по началу слова или полному совпадению
  return words.some((w) => w.startsWith(token) || w === token);
}

function findEntryInText(text: string, includeCities: boolean): CountryPaletteEntry | null {
  const normalized = text.toLowerCase().replace(/ё/g, 'е').trim();
  if (!normalized) return null;

  const words = extractCleanWords(normalized);
  if (words.length === 0) return null;

  // Проход 1: Точное совпадение по названию страны (максимальный приоритет)
  for (const entry of COUNTRY_PALETTES) {
    if (entry.countryTokens.some((tok) => matchesTokenStrictly(normalized, words, tok))) {
      return entry;
    }
  }

  // Проход 2: Совпадение по ключевым городам (только когда разрешено, например при разборе H1/маршрута из файла)
  if (includeCities) {
    for (const entry of COUNTRY_PALETTES) {
      if (entry.cityTokens?.some((tok) => matchesTokenStrictly(normalized, words, tok))) {
        return entry;
      }
    }
  }

  return null;
}

/**
 * Распознаёт страну назначения и возвращает цветовую пару (light / dark) и стартовые города.
 * Приоритет отдаётся строго полю `title` (Страна), чтобы служебный текст шаблонов никогда не сбивал палитру.
 */
export function detectCountryPalette(input: {
  title?: string | null;
  route?: string[] | null;
}): CountryPaletteMatch | null {
  const cleanTitle = (input.title || '').trim();

  // 1. Сначала ищем по названию страны в поле title
  if (cleanTitle) {
    const byTitleCountry = findEntryInText(cleanTitle, false);
    if (byTitleCountry) {
      return {
        country: byTitleCountry.country,
        paletteName: byTitleCountry.paletteName,
        light: byTitleCountry.light,
        dark: byTitleCountry.dark,
        defaultCities: byTitleCountry.defaultCities,
      };
    }

    // Если в заголовке указан крупный город (например "Стамбул" или "Токио")
    const byTitleCity = findEntryInText(cleanTitle, true);
    if (byTitleCity) {
      return {
        country: byTitleCity.country,
        paletteName: byTitleCity.paletteName,
        light: byTitleCity.light,
        dark: byTitleCity.dark,
        defaultCities: byTitleCity.defaultCities,
      };
    }

    // Если пользователь явно ввёл другое название страны, которого нет в словаре,
    // НЕ гадаем по второстепенным полям, чтобы избежать неверных стран
    return null;
  }

  // 2. Только если поле title ещё пустое (например, при первичном парсинге маршрута из файла)
  if (input.route && input.route.length > 0) {
    const routeStr = input.route.join(' ');
    const byRoute = findEntryInText(routeStr, true);
    if (byRoute) {
      return {
        country: byRoute.country,
        paletteName: byRoute.paletteName,
        light: byRoute.light,
        dark: byRoute.dark,
        defaultCities: byRoute.defaultCities,
      };
    }
  }

  return null;
}
