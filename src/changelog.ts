export interface ChangelogEntry {
  version: string;
  date: string;
  title: {
    uk: string;
    en: string;
  };
  changes: {
    uk: string[];
    en: string[];
  };
}

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: '2.1.0',
    date: '2026-12-14',
    title: {
      uk: 'Патч 2.1: Виправлення списання їжі після сну, прохідних труб та анти-афк зливи в укриттях',
      en: 'Patch 2.1: Post-Sleep Food Deduction, Fixed Buried Pipes & Anti-Stall Shelter Flooding',
    },
    changes: {
      uk: [
        'Виправлено баг із ячейками їжі: тепер після успішної гібернації (сну в укритті) обовʼязкові ячейки їжі завжди коректно списуються і в одиночній грі, і в мультиплеєрі.',
        'Виправлено геометрію труб-переходів між кімнатами (в Окраїнах та Сніжній долині, зокрема SD_B01 → SD_H01), які раніше спавнилися всередині твердих платформ чи схилів і до них неможливо було дістатися, а також перенесено закопані предмети на відкриту поверхню.',
        'Механіка проти затягування циклу на першій локації (Окраїни): через 60 секунд після завершення таймера циклу смертельна злива починає затоплювати укриття та лігва і топить несплячих гравців (тих, хто вже спить у сплячці, це не стосується).',
        'Покращено адаптацію верхньої панелі на мобільних екранах, щоб назви кімнати й підказки не накладалися одна на одну.',
      ],
      en: [
        'Fixed post-hibernation food consumption: required food pips are now consistently deducted after sleeping in both singleplayer and multiplayer.',
        'Relocated transit pipe portals, paired spawns, and buried items out of solid platforms and hills across Outskirts and Snow Valley rooms (including SD_B01 → SD_H01).',
        'Anti-stall Overtime Flooding in Region 1 (Outskirts): 60 seconds after the cycle timer reaches 0, torrential rain breaches shelters and lizard dens to drown awake players stalling the cycle (hibernating/sleeping players remain completely safe).',
        'Improved mobile top-bar flex layout to prevent room badges and status tickers from overlapping.',
      ],
    },
  },
  {
    version: '2.0.0',
    date: '2026-12-14',
    title: {
      uk: 'Реліз 2.0: Новорічне оновлення, Сніжна долина (SD), 60 FPS та оптимізація для телефонів',
      en: 'Release 2.0: New Year Update, Snow Valley (SD), 60 FPS Lock & Mobile Optimization',
    },
    changes: {
      uk: [
        'Публічний реліз версії 2.0.0: усе зимово-новорічне оновлення, Сніжна долина, оновлений саундтрек та Новорічна арена тепер доступні всім гравцям без тестового префікса.',
        'Обмеження частоти кадрів до стабільних 60 FPS у грі та головному меню: на екранах із 90/120/144/240 Гц гра більше не йде у прискореному режимі.',
        'Боти в Новорічному режимі тепер кидають сніжки строго горизонтально (ліворуч або праворуч), так само як гравець, замість діагональних кидків під кутом.',
        'Значна оптимізація продуктивності на телефонах і слабких пристроях: прибрано розмиття поверх канвасу, додано відсікання невидимої геометрії за межами камери, батчинг частинок снігу, усунуто зайві щокадрові оновлення HUD та автоматично налаштовано оптимальний масштаб рендеру на сенсорних екранах.',
        'Зимове головне меню: замість дощу падає сніг, труба прикрашена святковим зимовим оточенням та гірляндою, а замість слимакокота на ній сидить інтерактивний сніговик із морквяним носом, шарфом і відром.',
        'Повне оновлення саундтреку та аудіо-рушія: підключено нові композиції у категоріях меню, гри й бою з плавними кросфейдами та метаданими (HindSightOST та Karl_Casey на екрані завантаження), старі треки винесено у вкладку «Стара музика» в Налаштуваннях.',
        'Додано Новорічний режим («Сраження з ботами» та «Мультиплеєр»): велика снігова арена з ялинкою, безкінечним циклом (∞), автореспавном і сніжками (0.5 урону та 3 с оглушення); бойова музика вмикається при будь-якому отриманні чи нанесенні урону.',
        'Праворуч від SU_E01 додано Браму Карми V та регіон «Сніжна долина» (SD): 12 засніжених кімнат, незалежний цикл із безперервним снігом, хуртовина, механіка холоду/тепла з ліхтарями у стилі Rain World, вивантаження неактивного регіону та міграція мультиплеєрного сервера при переході.',
      ],
      en: [
        'Public Version 2.0.0 Release: the New Year Update, Snow Valley (SD), refreshed soundtrack, and New Year Arena are now live for all players without the private test suffix.',
        '60 FPS Frame Rate Cap across gameplay and main menu: prevents physics and animations from running in fast-forward on 90Hz/120Hz/144Hz/240Hz displays.',
        'Arena bots now throw snowballs strictly horizontally (left or right) matching player throw physics instead of throwing at diagonal angles.',
        'Major Mobile & Low-End Optimization: removed expensive compositor backdrop blurs over the live canvas, added camera frustum culling for large rooms, batched snowflake draw calls, eliminated redundant per-frame HUD re-renders, and tuned default touch-screen render scaling.',
        'Winter Main Menu: replaced storm rain with falling snow, added festive garlands and frost to the pipe scene, and placed an interactive Snowman on the pipe.',
        'Soundtrack & Music Engine upgrade: loaded the new menu, exploration, and combat soundtrack with crossfading & ID3 support (crediting HindSightOST & Karl_Casey on the loading screen), with a dedicated "Legacy OST" tab inside Settings.',
        'Added New Year Mode ("Bot Battle" and "Multiplayer"): giant snowy arena with a holiday tree, infinite cycle (∞), infinite respawn, active FFA bot combat, snowballs (0.5 dmg / 3s stun), and immediate battle music on any damage taken or dealt.',
        'Added a Karma V Region Gate east of SU_E01 into Snow Valley (SD): 12 snowy rooms, independent cycle with snowfall and blizzard overtime, shared warmth/cold mechanics with Rain World-style lanterns, strict region unloading, and multiplayer region server migration.',
      ],
    },
  },
  {
    version: '1.9.0',
    date: '2026-11-29',
    title: {
      uk: 'Єдина локація Окраїни, Величезна зала, розумний ШІ та тактична мінікарта для Сафарі',
      en: 'Unified Outskirts Region, Great Hall, Smarter AI & Safari Tactical Mini-Map',
    },
    changes: {
      uk: [
        'Усі кімнати обʼєднано в одну цілісну локацію «Окраїни» (19 звʼязаних кімнат: 10 житлових секторів, 6 укриттів і 3 лігва ящерів), включаючи нову величезну кімнату «Велика зала» (SU_H01) та динамічну популяцію від 2 до 6 рожевих ящерів за цикл.',
        'Суттєво покращено ШІ слимакокотів і ящерів: додано балістичне прицілювання списом із урахуванням гравітації та перевіркою стін, витягування списів із оглушених чи мертвих ящерів для повторного кидка, вихід із укриттів на старті циклу, пошук ягід і повернення в укриття на сон, а також спавн ящерів безпосередньо з їхніх лігв.',
        'Виправлено пошук шляху ШІ: усунуто застрягання й стрибки біля вихідних труб укриттів та зациклення на високих вертикальних шестах.',
        'Виправлено тривалість шторму та смертельної зливи наприкінці циклу в режимі Сафарі — цикл більше не перезапускається миттєво з перших крапель дощу.',
        'Оновлено мінікарту (доступна виключно в режимі Сафарі): кожна кімната на карті світу та компактний HUD-радар у куті екрана тепер відображають реальні платформи, стіни, шест-драбини, труби, лігва, рамку камери, ягоди, списи й точні позиції слимакокотів і ящерів у реальному часі, а також додано вкладку детального огляду кімнати.',
      ],
      en: [
        'Consolidated all rooms into one seamless connected "Outskirts" region (19 linked rooms: 10 habitat sectors, 6 shelters, and 3 lizard dens), including the massive new "Great Hall" (SU_H01) and 2–6 dynamic pink lizards per cycle.',
        'Overhauled AI Slugcat & Pink Lizard behavior: added gravity-compensated spear throwing with wall line-of-sight checks, pulling stuck spears out of stunned/dead lizards for follow-up throws, full shelter-forage-shelter sleep cycles, and lizards emerging directly from their dens.',
        'Fixed AI navigation edge cases including jumping endlessly near shelter exit pipes and oscillating on tall vertical poles.',
        'Fixed Safari mode storm duration so cycles no longer reset immediately as rain begins.',
        'Upgraded the Safari-exclusive Mini-Map: both the World Map room nodes and the compact on-screen corner radar now render actual room platforms, walls, poles, pipes, dens, camera viewport box, items, and live Slugcat/Lizard coordinates in real time, plus a detailed single-room view tab.',
      ],
    },
  },
  {
    version: '1.8.0',
    date: '2026-11-24',
    title: {
      uk: 'Режим Сафарі, ШІ Слимакокоти, Міні-карта світу та повна переробка бойової системи ящерів',
      en: 'Safari Mode, AI Slugcats, World Mini-Map & Full Lizard Combat/Hitbox Overhaul',
    },
    changes: {
      uk: [
        'Прибрано смужки здоровʼя та стану над ящерами — тепер їхній стан видно природно за пораненнями й поведінкою.',
        'Додано універсальну систему поранень для всіх теперішніх і майбутніх видів ящерів: чим менше HP, тим сильніше падає швидкість руху (аж до 30% уповільнення), а при ≤ 30% HP щосекунди з шансом 60% ящер може спіткнутися та отримати стан на 0.5 с.',
        'Реалізовано зональні хітбокси по всьому тілу ящерів: снаряди й вибухи тепер влучають у голову, тулуб і хвіст — найбільші урон і оглушення в голову (1.25× / 1.35×) та тулуб (1.0×), найменші у хвіст (0.45× / 0.40×).',
        'Виправлено укус ящера та 20-секундне захоплення: ящер більше не вбиває Вижившого миттєво замість хвату (укус 0.25–0.50 урону з чесним захопленням у пащу), а порятунок за 20-секундним таймером або влучання зброї тепер коректно оглушують ящера на 5 с і повністю знімають стан зі звільненого слимакокота. Також виправлено відсутній 5-секундний стан ящера при захопленні Монаха.',
        'Додано режим «Сафарі» у головному меню: гравець стає спостерігачем із вільною камерою або стеженням, може вибрати будь-якого ящера чи слимакокота прямо на екрані й узяти його під пряме керування (або відпустити назад у будь-який момент).',
        'Додано ШІ Слимакокотів (Виживший та Монах), які самостійно досліджують кімнати, лазять по шестах і трубах, шукають їжу та кидають зброю; вони зʼявляються виключно в режимі Сафарі.',
        'Прибрано стару кнопку телепортації по кімнатах; натомість у режимі Сафарі додано кнопку мінімалістичної Міні-карти світу, де в реальному часі видно всі 13 кімнат, зʼєднання та активність істот із швидким переходом камери.',
      ],
      en: [
        'Removed overhead lizard HP and stun bars for a cleaner, diegetic combat feel.',
        'Added universal injury debuffs shared across all current and future lizard types: missing HP slows movement proportionally up to a 30% speed penalty, and below 30% HP a 1.0s stumble timer triggers a 0.5s stun with a 60% chance each tick.',
        'Implemented full-body sectional lizard hitboxes (Head, Body, Tail) for projectiles and blasts: Head deals maximum damage & stun (1.25× / 1.35×), Body deals standard impact (1.0×), and Tail takes reduced damage & stun (0.45× / 0.40×).',
        'Fixed lizard bite damage & the 20s grab/rescue bug: Survivor is no longer insta-killed on bite (bite damage tuned to 0.25–0.50 so grabs occur properly), Monk grab resistance now reliably stuns the lizard for 5s, and 20s struggle or weapon rescues cleanly stun the lizard and clear the freed slugcat stun.',
        'Added Safari Mode to the main menu: play as a world observer with free camera or creature follow, click any creature to inspect it, and take direct control (or release control anytime via button or ESC).',
        'Added autonomous AI Slugcats (Survivor & Monk) with pole climbing, pipe travel, foraging, and weapon combat that spawn exclusively in Safari Mode.',
        'Removed the room-teleport button/modal and added a minimalist Safari World Mini-Map showing all 13 rooms, pipe links, and live creature activity with instant observer camera switching.',
      ],
    },
  },
  {
    version: '1.7.0',
    date: '2026-11-24',
    title: {
      uk: 'Автопошук музики, вінілова пластинка, 10 рівнів карми та стартове передзавантаження',
      en: 'Auto Music Discovery, Spinning Vinyl Toast, 10 Karma Levels & Startup Preloader',
    },
    changes: {
      uk: [
        'Перероблено систему музики під автоматичне сканування папок (Main_menu, In_game, In_battle): нові треки підхоплюються автоматично без редагування коду, разом з ID3-назвою, автором та обкладинкою (або сусіднім зображенням). У Налаштуваннях додано кнопку оновлення списку та мініатюри обкладинок.',
        'Додано анімовану вінілову пластинку зліва зверху: при старті кожного треку вона виїжджає, крутиться кілька секунд з обкладинкою, категорією, назвою та автором, і плавно заїжджає назад.',
        'Розширено систему карми з 5 до 10 рівнів (I–X): додано нові символи VI «Зречення», VII «Пробудження», VIII «Гармонія», IX «Поріг» та X «Вознесіння» із золотистим сяйвом, оновлено підказки HUD та сітку 1–10 на екрані завершення циклу.',
        'Додано стартовий екран завантаження при відкритті сторінки з миттєвим передзавантаженням музики, реальним прогресом у відсотках і мегабайтах (МБ) та кнопкою «Пропустити», яка зʼявляється через 6 секунд і одразу відкриває меню вибору мови.',
      ],
      en: [
        'Refactored music loading into automatic folder discovery (Main_menu, In_game, In_battle): new audio files are detected automatically without code edits, complete with ID3 title, artist, and embedded/sidecar cover art plus a Settings rescan button.',
        'Added a top-left spinning vinyl record notification toast that slides in whenever a track starts playing, displaying its cover artwork, category badge, title, and artist before smoothly retracting.',
        'Expanded the Karma system from 5 to 10 levels (I–X) with sacred glyphs for VI Detachment, VII Awakening, VIII Harmony, IX Threshold, and X Ascension, updated HUD tooltips, and upgraded the Cycle End screen to a 10-slot progression grid.',
        'Added an immediate startup loading screen that preloads game music on page load with real-time byte/MB percentage tracking and a bottom "Skip" button after 6 seconds that jumps straight to the language selection menu.',
      ],
    },
  },
  {
    version: '1.6.1',
    date: '2026-11-22',
    title: {
      uk: 'Спавн після смерті в новому циклі, видимість у спостереженні й адаптивні мобільні кнопки',
      en: 'Post-Death Cycle Respawn, Spectator Entity Sync & Responsive Mobile Controls',
    },
    changes: {
      uk: [
        'Виправлено спавн у новому циклі після смерті: очищено старі стани смерті/сну перед переходом, усунено гонку відновлення між хостом і клієнтом, а також скинуто транзит по трубах і таймер шторму при старті нового циклу.',
        'Виправлено видимість істот і предметів у режимі спостерігача: розділено запит предметів кімнати та відновлення позиції гравця, тож при спостереженні за іншим гравцем синхронізуються живі предмети, мухи-кажани, застряглі списи та ящери саме тієї локації.',
        'Перероблено сенсорні кнопки керування на телефонах: зменшено зайві нижні відступи, ігрова сцена коректно масштабується під висоту екрана, а права панель переведена у компактну 3-колонкову сітку з окремим верхнім рядом для дій («ЇСТИ», «НА СПИНУ»), щоб кнопки ніколи не виходили за межі екрана.',
      ],
      en: [
        'Fixed respawning into a new cycle after death by clearing old cycle peer states early, blocking stale restore/lizard-grab packets across cycle transitions, and resetting pipe transit and storm timers synchronously.',
        'Fixed invisible creatures, batflies, and items in spectator mode: separated room item requests from reconnect state-restoration and added continuous multi-room authoritative item & batfly syncing for occupied and spectated rooms.',
        'Redesigned mobile touch controls into a compact 3-column grid with a stacked contextual strip ("EAT", "PIGGYBACK") and proper viewport scaling so buttons stay comfortably inside both portrait and landscape phone screens.',
      ],
    },
  },
  {
    version: '1.6.0',
    date: '2026-11-22',
    title: {
      uk: 'Виправлення сну та спостереження, збереження тіла хостом, значки карми й новий екран циклу',
      en: 'Sleep & Spectator Fixes, Host State Persistence, Karma Symbols & Cycle End Screen',
    },
    changes: {
      uk: [
        'Виправлено баг телепортації під час спостереження: коли гравець спить в укритті та стежить за іншим гравцем, перемикається лише камера — його слимакокіт фізично залишається у своєму укритті.',
        'Повністю заблоковано рух, дії та переходи між локаціями під час сну, а сам слимакокіт тепер виразно скручується клубочком, підгинає лапки, заплющує очі й показує анімацію «z Z» і значок 💤 біля ніку.',
        'Покращено підключення в мультиплеєрному лобі: виправлено помилкове створення окремої кімнати при вході, збільшено таймаути сигналінгу, додано повторну перевірку списку кімнат та вхід по кліку на всю картку кімнати.',
        'Додано збереження стану гравців у хоста на весь цикл: якщо гравець вийшов або перезавантажив сторінку, його слимакокіт залишається фізично на своєму місці (видимий іншим), а при поверненні відновлюється позиція, кімната, здоровʼя та смерть (не можна ожити перезаходом).',
        'Урон від штормового дощу тепер рахується як загроза та автоматично вмикає музику небезпеки.',
        'Прискорено завершення циклу в мультиплеєрі та одиночній грі, коли всі живі гравці сплять або всі загинули.',
        'Оновлено дизайн значків карми (1–5 рівні) у HUD та додано новий кінематографічний екран завершення циклу з підсумком карми, їжі, збережених перлин і списком виживших/загиблих.',
      ],
      en: [
        'Fixed the sleep-spectating teleport bug: spectating another player now switches only the spectator camera while your slugcat stays physically inside your shelter.',
        'Locked all movement, actions, and manual room transitions while sleeping, and added a curled sleeping pose with tucked arms, soft glow, animated rising "z Z" FX, and a 💤 nametag indicator.',
        'Fixed lobby matchmaking/room joining randomly spawning a separate room: increased signaling timeouts, added list retry & concurrency guards, and made full room cards clickable.',
        'Added host-side cycle state persistence: disconnected or reloaded players leave their slugcat physically at their last spot in the world and automatically restore their room, position, health, and death state on rejoin (preventing death-relog exploits).',
        'Lethal storm rain damage now counts as active danger and triggers danger/battle music.',
        'Made cycles end quickly once all living players are asleep or all players are dead (both multiplayer and singleplayer).',
        'Upgraded Karma 1–5 geometric symbols in the HUD and added a new Cycle End overlay showing karma progression, food tally, stored pearls, and survivors/fallen.',
      ],
    },
  },
  {
    version: '1.5.0',
    date: '2026-11-22',
    title: {
      uk: 'Списи у стінах, Перлини, Вибухівка, Мухи-кажани та копіювання ченджлогу',
      en: 'Wall-Stuck Spears, Pearls, Explosives, Batflies & Copyable Changelog',
    },
    changes: {
      uk: [
        'Списи тепер застрягають горизонтально у бетонних стінах, утворюючи перекладини для лазіння й стрибків, а від металевих стін і платформ — рикошетять з іскрами та дзвоном.',
        'Додано Перлини (4 кольорові варіанти), які можна принести в укриття та зберігати там між циклами і перезавантаженнями.',
        'Додано Вибуховий спис та Бомбу-рослину (Cherrybomb): при кидку й влучанні детонують з ударною хвилею, відкиданням, тремтінням камери й тривалим оглушенням ящерів.',
        'Додано живих Мух-кажанів: вони вільно літають по локаціях, лякаються гравців та ящерів, їх можна спіймати у польоті або збити каменем/списом і зʼїсти для поповнення їжі (+1 комірка).',
        'Усі нові предмети додані в Редактор локацій, а у вікні Ченджлогу зʼявилась кнопка «КОПІЮВАТИ» для кожного запису.',
      ],
      en: [
        'Spears now embed horizontally into concrete walls to form climbable footholds, while ricocheting off metal surfaces with bright sparks and metallic clang SFX.',
        'Added collectible iridescent Pearls (4 variants) that can be carried into shelters and persisted safely across cycles and reloads.',
        'Added Explosive Spears and Cherrybombs: arming on throw/impact with shockwave blasts, heavy lizard knockback/stun, camera shake, and spark FX.',
        'Added live Batflies that flutter across rooms, evade predators, can be caught mid-air or knocked down with a thrown rock/spear, and eaten for +1 food pip.',
        'Added all new items to the Location Editor and added a one-click "COPY" button on every changelog entry card.',
      ],
    },
  },
  {
    version: '1.4.4',
    date: '2026-11-22',
    title: {
      uk: 'Налаштування, Ченджлог, Англійська мова та виправлення версії',
      en: 'Settings, Changelog, English Language & Version Fix',
    },
    changes: {
      uk: [
        'Виправлено відображення версії (більше не показується хеш коміту замість номера версії).',
        'Додано повноцінні Налаштування: графіка (якість, дощ, частинки, світіння, сканлайни, масштаб), перенастроювання клавіш та тестування музичних треків із гучністю.',
        'Зроблено постійний нікнейм, який зберігається після перезапуску і синхронізується між гравцями в мережі.',
        'Прибрано кнопки «НОВА ВКЛАДКА», а кнопку «ВКЛАДКА» замінено на «ВЕСЬ ЕКРАН».',
        'Додано кнопку «ЧЕНДЖЛОГ» з історією змін та повну підтримку англійської мови з вибором при першому вході.',
        'Слимакокіт на трубі у головному меню тепер змінюється на вибраного персонажа, а після завершення чи скасування їжі персонаж більше не залишається в присяді.',
      ],
      en: [
        'Fixed build version display (no longer overwritten by git commit hash).',
        'Added functional Settings: Graphics presets & toggles, Keybind remapping, Audio volume sliders, and Music Track Tester.',
        'Added persistent player nickname saved across reloads and synced in real time across multiplayer peers.',
        'Removed "New Tab" links and replaced the menu tab button with a Fullscreen toggle.',
        'Added Changelog modal with version notes and full English localization with a first-visit language selector.',
        'Main menu Slugcat now updates to reflect the selected character, and Slugcat stands up properly after finishing or cancelling eating.',
      ],
    },
  },
  {
    version: '1.4.3',
    date: '2026-11-16',
    title: {
      uk: 'Розумніший ШІ ящерів і безшумне автооновлення',
      en: 'Smarter Lizard AI & Silent Auto-Reload',
    },
    changes: {
      uk: [
        'Навчено рожевих ящерів спускатися вниз по жердинах і переслідувати гравця через переходи/труби.',
        'Збільшено памʼять ящерів про позицію здобичі (до 18 секунд).',
        'Замінено системне вікно оновлення на плавний екран «ПЕРЕЗАВАНТАЖЕННЯ...» без діалогів браузера.',
      ],
      en: [
        'Taught Pink Lizards to climb down poles and follow players through shortcut & transition pipes.',
        'Extended lizard prey memory up to 18 seconds.',
        'Replaced browser alert dialogs with a smooth in-game auto-reload overlay on updates.',
      ],
    },
  },
  {
    version: '1.4.2',
    date: '2026-11-14',
    title: {
      uk: 'Персонаж Монах, навігаційна сітка та версіонування кімнат',
      en: 'Monk Slugcat, NavGraph & Room Version Checks',
    },
    changes: {
      uk: [
        'Додано нового слимакокота «Монах» (2 HP, імунітет до хвату зі станом ящера на 5с, ослаблені кидки, 2+4 їжі).',
        'Додано невидиму навігаційну сітку платформ і жердин для пошуку шляху ящерами.',
        'Усунено накладання музики меню та гри, додано перевірку сумісності версій у мультиплеєрі.',
      ],
      en: [
        'Added playable Monk Slugcat (2 HP, bite-grab immunity with 5s attacker stun, weaker throws, 2+4 food pips).',
        'Added waypoint navigation graph along platforms and poles for lizard pathfinding.',
        'Prevented menu/game music overlap and added multiplayer client version checks.',
      ],
    },
  },
];
