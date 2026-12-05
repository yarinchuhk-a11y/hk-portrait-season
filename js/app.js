import { SPOTS, MONTH_THEMES, THEME_IMAGES, PACKING_LIST } from '../data/spots.js';
import { getHKSolarTimes, evaluateSpotTiming, getMonthlyHeatmap, formatCantoneseDate } from './solar.js';
import { HKMapController } from './map.js';

const STORAGE_KEYS = {
  SAVED: 'hk_portrait_saved_spots_v1',
  NOTES: 'hk_portrait_spot_notes_v1',
  CHECKLIST: 'hk_portrait_checklist_v1'
};

const MONTH_ABBR = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const MONTH_HERO_THEME = {
  1: 'winter',
  2: 'spring',
  3: 'spring',
  4: 'indoor',
  5: 'spring',
  6: 'summer',
  7: 'summer',
  8: 'summer',
  9: 'summer',
  10: 'autumn',
  11: 'autumn',
  12: 'winter'
};

const CATEGORY_LABEL = {
  nature: '季節自然景',
  urban: '城市文青／復古',
  indoor: '室內／落雨後備'
};

const todayReal = new Date();

const state = {
  view: 'timeline', // 'timeline' | 'map' | 'planner'
  refDate: new Date(todayReal.getFullYear(), todayReal.getMonth(), todayReal.getDate()),
  category: 'all',
  region: 'all',
  onlyFree: false,
  onlyMtr: false,
  onlyRainSafe: false,
  search: '',
  showOffSeason: false,
  savedIds: loadJSON(STORAGE_KEYS.SAVED, ['tai-tong-maple', 'hk-park-conservatory']),
  notes: loadJSON(STORAGE_KEYS.NOTES, {}),
  checkedItems: loadJSON(STORAGE_KEYS.CHECKLIST, []),
  openSpotId: null
};

let mapController = null;
let toastTimer = null;

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
}

function isSameDay(a, b) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
}

// ---------- Data Computation ----------

function getEnrichedSpots() {
  return SPOTS.map((spot) => ({
    spot,
    timing: evaluateSpotTiming(spot, state.refDate)
  }));
}

function filterEnrichedSpots(items) {
  const q = state.search.trim().toLowerCase();
  return items.filter(({ spot, timing }) => {
    if (state.category !== 'all' && spot.category !== state.category) return false;
    if (state.region !== 'all' && spot.region !== state.region) return false;
    if (state.onlyFree && !spot.isFree) return false;
    if (state.onlyMtr && !spot.mtrDirect) return false;
    if (state.onlyRainSafe && !spot.rainSafe) return false;

    if (q) {
      const haystack = [
        spot.name,
        spot.subtitle,
        spot.region,
        spot.district,
        CATEGORY_LABEL[spot.category],
        timing.seasonLabel,
        ...spot.tags,
        spot.outfitRec,
        spot.transport
      ].join(' ').toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function hasActiveFilters() {
  return state.category !== 'all' ||
    state.region !== 'all' ||
    state.onlyFree ||
    state.onlyMtr ||
    state.onlyRainSafe ||
    state.search.trim().length > 0;
}

// ---------- Rendering: Calendar & Hero ----------

function renderCalendarBar() {
  const m = state.refDate.getMonth() + 1;
  const d = state.refDate.getDate();
  const isToday = isSameDay(state.refDate, todayReal);

  document.getElementById('ref-date-display').textContent = formatCantoneseDate(state.refDate);
  const todayPill = document.getElementById('today-indicator');
  todayPill.classList.toggle('hidden', !isToday);

  // Period segmented control (上旬 1-10 / 中旬 11-20 / 下旬 21-31)
  const activePeriod = d <= 10 ? 5 : d <= 20 ? 15 : 25;
  document.querySelectorAll('#period-segment .seg-btn').forEach((btn) => {
    btn.classList.toggle('is-active', Number(btn.dataset.day) === activePeriod);
  });

  // 12-Month Ribbon
  const strip = document.getElementById('month-strip');
  const currentRealMonth = todayReal.getMonth() + 1;

  strip.innerHTML = Array.from({ length: 12 }, (_, idx) => {
    const monthNum = idx + 1;
    const isSelected = monthNum === m;
    const isThisMonth = monthNum === currentRealMonth;
    return `
      <button
        class="month-pill ${isSelected ? 'is-active' : ''} ${isThisMonth ? 'is-real-current' : ''}"
        data-month="${monthNum}"
        role="tab"
        aria-selected="${isSelected}"
      >
        <span class="month-zh">${monthNum}月</span>
        <span class="month-en">${MONTH_ABBR[idx]}</span>
        ${isThisMonth ? '<span class="real-dot" title="本月"></span>' : ''}
      </button>
    `;
  }).join('');

  strip.querySelectorAll('.month-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetMonth = Number(btn.dataset.month);
      const targetDay = targetMonth === currentRealMonth ? todayReal.getDate() : 10;
      state.refDate = new Date(todayReal.getFullYear(), targetMonth - 1, targetDay);
      renderAll();
    });
  });
}

function renderHero(allEnriched) {
  const m = state.refDate.getMonth() + 1;
  const themeInfo = MONTH_THEMES[m];
  const visual = THEME_IMAGES[MONTH_HERO_THEME[m]];
  const solar = getHKSolarTimes(state.refDate);

  const heroBg = document.getElementById('hero-bg');
  heroBg.style.backgroundImage = `url('${visual.src}')`;

  document.getElementById('hero-issue-tag').textContent =
    `${MONTH_ABBR[m - 1]} · ${m}月及未來 4 週私影預報`;
  document.getElementById('hero-title').textContent = themeInfo.title;
  document.getElementById('hero-subtitle').textContent = themeInfo.subtitle;

  document.getElementById('hero-tags').innerHTML = themeInfo.highlightTags
    .map((t) => `<span class="hero-tag">#${t}</span>`)
    .join('');

  // Dynamic Counts (unfiltered for selected date)
  const peakCount = allEnriched.filter((x) => x.timing.bucket === 'peak_now').length;
  const soonCount = allEnriched.filter((x) => x.timing.bucket === 'soon_1_2w' || x.timing.bucket === 'soon_3_4w').length;
  const rainCount = allEnriched.filter((x) => x.spot.rainSafe === true).length;

  document.getElementById('stat-peak').textContent = peakCount;
  document.getElementById('stat-soon').textContent = soonCount;
  document.getElementById('stat-rain').textContent = rainCount;

  // Solar times
  document.getElementById('solar-am-golden').textContent = solar.morningGolden;
  document.getElementById('solar-pm-golden').textContent = solar.eveningGolden;
  document.getElementById('solar-sunset').textContent = solar.sunset;
  document.getElementById('solar-blue').textContent = solar.blueHour;
  document.getElementById('solar-weather-tip').textContent = themeInfo.weatherTip;
}

// ---------- Rendering: Spot Card Component ----------

function renderCrowdDots(level) {
  return Array.from({ length: 5 }, (_, i) =>
    `<i class="crowd-dot ${i < level ? 'is-filled' : ''}"></i>`
  ).join('');
}

function renderSpotCard({ spot, timing }) {
  const isSaved = state.savedIds.includes(spot.id);
  const visual = THEME_IMAGES[spot.theme] || THEME_IMAGES.urban;
  const rainBadge = spot.rainSafe === true
    ? '<span class="mini-pill is-rain">☔ 落雨無憂</span>'
    : spot.rainSafe === 'partial'
      ? '<span class="mini-pill is-partial">🌂 有蓋避雨</span>'
      : '';

  const jumpMonthBtn = timing.bucket === 'later' && spot.seasons?.[0]?.start
    ? `<button class="card-jump-month" data-jump-month="${spot.seasons[0].start[0]}" title="切換至開季月份預覽">跳至 ${spot.seasons[0].start[0]} 月預覽 →</button>`
    : '';

  return `
    <article class="spot-card" data-spot-id="${spot.id}">
      <div class="card-media" style="background-image:${visual.gradient};">
        <img src="${visual.src}" alt="${spot.name}" loading="lazy" class="card-img" />
        <div class="card-media-overlay"></div>

        <!-- Viewfinder editorial corners -->
        <span class="vf-corner tl" aria-hidden="true"></span>
        <span class="vf-corner br" aria-hidden="true"></span>

        <div class="card-top-badges">
          <span class="status-badge status-${timing.statusType}">${timing.badgeText}</span>
          <button
            class="bookmark-btn ${isSaved ? 'is-saved' : ''}"
            data-toggle-save="${spot.id}"
            aria-label="${isSaved ? '從心水清單移除' : '加入心水清單'}"
            title="${isSaved ? '已收藏至外拍清單' : '收藏至外拍清單'}"
          >
            ${isSaved ? '★' : '☆'}
          </button>
        </div>

        <div class="card-bottom-meta">
          <span class="card-region-pill">${spot.region} · ${spot.district}</span>
          <span class="card-cat-pill">${CATEGORY_LABEL[spot.category]}</span>
        </div>
      </div>

      <div class="card-body">
        <div class="card-head">
          <h3 class="card-title">${spot.name}</h3>
          <p class="card-subtitle">${spot.subtitle}</p>
        </div>

        <div class="card-specs">
          <div class="spec-row">
            <span class="spec-icon">☀</span>
            <span class="spec-text">${spot.bestLight}</span>
          </div>
          <div class="spec-row">
            <span class="spec-icon">🚇</span>
            <span class="spec-text">${spot.walkingTime}</span>
          </div>
          <div class="spec-row">
            <span class="spec-icon">📷</span>
            <span class="spec-text mono-inline">${spot.lensRec.split('（')[0]}</span>
          </div>
        </div>

        <div class="card-tags">
          ${rainBadge}
          ${spot.isFree ? '<span class="mini-pill">免費</span>' : `<span class="mini-pill is-paid">${spot.cost.split('（')[0]}</span>`}
          ${spot.tags.slice(0, 2).map((t) => `<span class="mini-pill">#${t}</span>`).join('')}
        </div>

        <div class="card-footer">
          <div class="crowd-meter" title="預計人流熱度 ${spot.crowdLevel}/5">
            <span class="crowd-label">人流</span>
            <span class="crowd-dots">${renderCrowdDots(spot.crowdLevel)}</span>
          </div>

          ${jumpMonthBtn || `<span class="card-cta">拍攝攻略 →</span>`}
        </div>
      </div>
    </article>
  `;
}

// ---------- Rendering: Timeline View ----------

function renderTimelineView(filtered) {
  const container = document.getElementById('timeline-container');

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📷</div>
        <h3>暫時搵唔到符合條件嘅私影地點</h3>
        <p>試下放寬篩選條件、清除關鍵字，或者切換其他月份探索香港四季秘境。</p>
        <button class="btn-primary" id="empty-reset-btn">重設全部篩選</button>
      </div>
    `;
    container.querySelector('#empty-reset-btn')?.addEventListener('click', resetFilters);
    return;
  }

  const peakNow = filtered
    .filter((x) => x.timing.bucket === 'peak_now')
    .sort((a, b) => a.timing.priority - b.timing.priority || (a.timing.daysRemaining ?? 99) - (b.timing.daysRemaining ?? 99));

  const soon12 = filtered
    .filter((x) => x.timing.bucket === 'soon_1_2w')
    .sort((a, b) => a.timing.daysUntilStart - b.timing.daysUntilStart);

  const soon34 = filtered
    .filter((x) => x.timing.bucket === 'soon_3_4w')
    .sort((a, b) => a.timing.daysUntilStart - b.timing.daysUntilStart);

  const yearRound = filtered.filter((x) => x.timing.bucket === 'year_round');

  const offSeason = filtered
    .filter((x) => x.timing.bucket === 'later')
    .sort((a, b) => a.timing.daysUntilStart - b.timing.daysUntilStart);

  const sections = [];

  if (peakNow.length > 0) {
    sections.push(renderBucketSection({
      id: 'bucket-peak',
      kicker: 'NOW · PEAK WINDOW',
      accentClass: 'accent-peak',
      title: '🔥 本週當造・即刻出發最正',
      desc: '正值花期、紅葉或最佳光影時令窗口，本週約拍出片率最高。',
      items: peakNow
    }));
  }

  if (soon12.length > 0) {
    sections.push(renderBucketSection({
      id: 'bucket-soon-1-2',
      kicker: 'NEXT 1–2 WEEKS',
      accentClass: 'accent-soon',
      title: '⏳ 嚟緊 1–2 週預告・準備約 Model 夾衫',
      desc: '未來兩星期內陸續進入最佳狀態，啱晒提早夾時間同揀穿搭色系。',
      items: soon12
    }));
  }

  if (soon34.length > 0) {
    sections.push(renderBucketSection({
      id: 'bucket-soon-3-4',
      kicker: 'NEXT 3–4 WEEKS',
      accentClass: 'accent-soon-soft',
      title: '🗓️ 嚟緊 3–4 週預告・下月頭焦點搶先睇',
      desc: '一個月內即將登場嘅限定季節美景，提早收藏入外拍清單。',
      items: soon34
    }));
  }

  if (yearRound.length > 0) {
    sections.push(renderBucketSection({
      id: 'bucket-year-round',
      kicker: 'ALL-SEASON & RAINY BACKUP',
      accentClass: 'accent-year',
      title: '🏛️ 全年城市文青 ＆ ☔ 落雨室內後備',
      desc: '唔受花期限制，隨時可以出動嘅港風街景、建築光影同雨天 Plan B。',
      items: yearRound
    }));
  }

  // Show off-season automatically when searching, or behind a clean expandable toggle
  const forceShowOff = state.search.trim().length > 0 || state.showOffSeason;
  if (offSeason.length > 0) {
    if (forceShowOff) {
      sections.push(renderBucketSection({
        id: 'bucket-later',
        kicker: 'OTHER SEASONS',
        accentClass: 'accent-off',
        title: `🌸 其他月份季節限定（共 ${offSeason.length} 個）`,
        desc: '非目前月份當造，可點擊卡片快速切換至開季月份預覽。',
        items: offSeason
      }));
    } else {
      sections.push(`
        <div class="offseason-teaser">
          <span>仲有 <strong>${offSeason.length}</strong> 個其他月份嘅季節限定私影地點（如櫻花、向日葵、芒草等）</span>
          <button class="btn-ghost btn-sm" id="btn-expand-offseason">展開全部季節影點 ↓</button>
        </div>
      `);
    }
  }

  container.innerHTML = sections.join('');

  // Bind card clicks, bookmark buttons, jump-month buttons
  bindCardInteractions(container);

  container.querySelector('#btn-expand-offseason')?.addEventListener('click', () => {
    state.showOffSeason = true;
    renderAll();
  });
}

function renderBucketSection({ id, kicker, accentClass, title, desc, items }) {
  return `
    <section class="timeline-bucket ${accentClass}" id="${id}">
      <div class="bucket-header">
        <div class="bucket-title-group">
          <span class="mono-label">${kicker} · ${items.length} 個地點</span>
          <h2 class="bucket-title">${title}</h2>
          <p class="bucket-desc">${desc}</p>
        </div>
      </div>
      <div class="spots-grid">
        ${items.map(renderSpotCard).join('')}
      </div>
    </section>
  `;
}

function bindCardInteractions(root) {
  root.querySelectorAll('[data-toggle-save]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSaveSpot(btn.getAttribute('data-toggle-save'));
    });
  });

  root.querySelectorAll('[data-jump-month]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetM = Number(btn.getAttribute('data-jump-month'));
      state.refDate = new Date(todayReal.getFullYear(), targetM - 1, 10);
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast(`已切換至 ${targetM} 月時令預報`);
    });
  });

  root.querySelectorAll('.spot-card').forEach((card) => {
    card.addEventListener('click', () => {
      openSpotModal(card.getAttribute('data-spot-id'));
    });
  });
}

// ---------- Rendering: Interactive Map View ----------

function renderMapView(filtered) {
  const sorted = [...filtered].sort((a, b) => a.timing.priority - b.timing.priority);
  document.getElementById('map-result-count').textContent = `${sorted.length} 個地點`;

  if (!mapController) {
    mapController = new HKMapController({
      leafletEl: document.getElementById('leaflet-map'),
      svgEl: document.getElementById('svg-map'),
      onSelectSpot: (id) => openSpotModal(id),
      onModeChange: (mode) => updateMapModeButtons(mode)
    });
    updateMapModeButtons(mapController.mode);
  }

  mapController.render(sorted);
  mapController.invalidate();

  const listEl = document.getElementById('map-spot-list');
  if (sorted.length === 0) {
    listEl.innerHTML = `<div class="map-empty">沒有符合篩選條件嘅影點，請放寬上方篩選。</div>`;
    return;
  }

  listEl.innerHTML = sorted.map(({ spot, timing }) => {
    const isSaved = state.savedIds.includes(spot.id);
    return `
      <div class="map-list-item" data-map-focus="${spot.id}">
        <div class="map-item-top">
          <span class="status-badge-sm status-${timing.statusType}">${timing.badgeText}</span>
          <button class="icon-star ${isSaved ? 'is-saved' : ''}" data-toggle-save="${spot.id}" title="收藏">
            ${isSaved ? '★' : '☆'}
          </button>
        </div>
        <h3 class="map-item-title">${spot.name}</h3>
        <p class="map-item-meta">${spot.region} · ${spot.district} · ${spot.cost.split('（')[0]}</p>
        <div class="map-item-actions">
          <span class="map-item-light">☀ ${spot.bestLight.split('（')[0]}</span>
          <button class="btn-link btn-xs" data-open-modal="${spot.id}">詳細攻略 →</button>
        </div>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-toggle-save]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleSaveSpot(btn.getAttribute('data-toggle-save'));
    });
  });

  listEl.querySelectorAll('[data-open-modal]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openSpotModal(btn.getAttribute('data-open-modal'));
    });
  });

  listEl.querySelectorAll('.map-list-item').forEach((item) => {
    item.addEventListener('click', () => {
      const id = item.getAttribute('data-map-focus');
      const target = SPOTS.find((s) => s.id === id);
      if (target && mapController) {
        mapController.focusSpot(target);
        listEl.querySelectorAll('.map-list-item').forEach((el) => el.classList.remove('is-focused'));
        item.classList.add('is-focused');
      }
    });
  });
}

function updateMapModeButtons(mode) {
  document.querySelectorAll('[data-map-mode]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.getAttribute('data-map-mode') === mode);
  });
}

// ---------- Rendering: Planner View ----------

function renderPlannerView() {
  const savedSpots = state.savedIds
    .map((id) => SPOTS.find((s) => s.id === id))
    .filter(Boolean)
    .map((spot) => ({ spot, timing: evaluateSpotTiming(spot, state.refDate) }));

  const listEl = document.getElementById('planner-spots-list');

  if (savedSpots.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state compact">
        <div class="empty-icon">🔖</div>
        <h3>你嘅外拍心水清單仲係空嘅</h3>
        <p>瀏覽「時令時間軸」或「互動地圖」，點擊卡片右上角 ★ 即可加入外拍計劃。</p>
        <button class="btn-primary" id="planner-go-explore">去搵今個月影點 →</button>
      </div>
    `;
    listEl.querySelector('#planner-go-explore')?.addEventListener('click', () => switchView('timeline'));
  } else {
    listEl.innerHTML = savedSpots.map(({ spot, timing }) => {
      const note = state.notes[spot.id] || { date: '', text: '' };
      const visual = THEME_IMAGES[spot.theme] || THEME_IMAGES.urban;
      return `
        <div class="planner-card" data-planner-id="${spot.id}">
          <div class="planner-thumb" style="background-image:url('${visual.src}')">
            <span class="status-badge-sm status-${timing.statusType}">${timing.badgeText}</span>
          </div>
          <div class="planner-content">
            <div class="planner-card-head">
              <div>
                <h3 class="planner-title" data-open-modal="${spot.id}">${spot.name}</h3>
                <div class="planner-meta">${spot.region} · ${spot.district} · 最佳光線 ${spot.bestLight.split('（')[0]}</div>
              </div>
              <div class="planner-head-btns">
                <button class="btn-ghost btn-xs" data-open-modal="${spot.id}">攻略</button>
                <button class="btn-ghost btn-xs danger" data-remove-save="${spot.id}">移除</button>
              </div>
            </div>

            <div class="planner-quick-info">
              <span>🚇 ${spot.transport.split('。')[0]}</span>
            </div>

            <div class="planner-note-row">
              <label class="note-field date-field">
                <span>預計外拍日期</span>
                <input type="date" value="${note.date || ''}" data-note-date="${spot.id}" />
              </label>
              <label class="note-field text-field">
                <span>拍檔／穿搭／道具備忘</span>
                <input type="text" placeholder="例：約咗 Yuki、米白大衣＋85mm f/1.4..." value="${escapeAttr(note.text || '')}" data-note-text="${spot.id}" />
              </label>
            </div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-open-modal]').forEach((el) => {
      el.addEventListener('click', () => openSpotModal(el.getAttribute('data-open-modal')));
    });

    listEl.querySelectorAll('[data-remove-save]').forEach((btn) => {
      btn.addEventListener('click', () => toggleSaveSpot(btn.getAttribute('data-remove-save')));
    });

    listEl.querySelectorAll('[data-note-date]').forEach((input) => {
      input.addEventListener('change', () => {
        const id = input.getAttribute('data-note-date');
        state.notes[id] = { ...(state.notes[id] || {}), date: input.value };
        saveJSON(STORAGE_KEYS.NOTES, state.notes);
      });
    });

    listEl.querySelectorAll('[data-note-text]').forEach((input) => {
      input.addEventListener('input', () => {
        const id = input.getAttribute('data-note-text');
        state.notes[id] = { ...(state.notes[id] || {}), text: input.value };
        saveJSON(STORAGE_KEYS.NOTES, state.notes);
      });
    });
  }

  // Render Packing Checklist
  const checklistEl = document.getElementById('packing-checklist');
  checklistEl.innerHTML = PACKING_LIST.map((item) => {
    const checked = state.checkedItems.includes(item.id);
    return `
      <li class="checklist-row ${checked ? 'is-checked' : ''}">
        <label>
          <input type="checkbox" ${checked ? 'checked' : ''} data-check-item="${item.id}" />
          <span>${item.text}</span>
        </label>
      </li>
    `;
  }).join('');

  document.getElementById('checklist-progress').textContent =
    `${state.checkedItems.length}/${PACKING_LIST.length}`;

  checklistEl.querySelectorAll('[data-check-item]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const id = cb.getAttribute('data-check-item');
      if (cb.checked) {
        if (!state.checkedItems.includes(id)) state.checkedItems.push(id);
      } else {
        state.checkedItems = state.checkedItems.filter((x) => x !== id);
      }
      saveJSON(STORAGE_KEYS.CHECKLIST, state.checkedItems);
      renderPlannerView();
    });
  });
}

function escapeAttr(str) {
  return String(str).replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// ---------- Rendering: Spot Detail Magazine Modal ----------

function openSpotModal(spotId) {
  const spot = SPOTS.find((s) => s.id === spotId);
  if (!spot) return;
  state.openSpotId = spotId;

  const timing = evaluateSpotTiming(spot, state.refDate);
  const visual = THEME_IMAGES[spot.theme] || THEME_IMAGES.urban;
  const heatmap = getMonthlyHeatmap(spot);
  const isSaved = state.savedIds.includes(spot.id);
  const currentMonthIdx = state.refDate.getMonth();
  const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${spot.coords[0]},${spot.coords[1]}`;

  const modalBody = document.getElementById('modal-body');
  modalBody.innerHTML = `
    <div class="modal-hero" style="background-image:url('${visual.src}')">
      <div class="modal-hero-scrim"></div>
      <div class="modal-hero-content">
        <div class="modal-badges">
          <span class="status-badge status-${timing.statusType}">${timing.badgeText}</span>
          <span class="card-region-pill">${spot.region} · ${spot.district}</span>
          <span class="card-cat-pill">${CATEGORY_LABEL[spot.category]}</span>
        </div>
        <h2 class="modal-title" id="modal-title">${spot.name}</h2>
        <p class="modal-subtitle">${spot.subtitle}</p>
      </div>
    </div>

    <div class="modal-inner">
      <!-- Action Strip -->
      <div class="modal-actions-bar">
        <button class="btn-primary ${isSaved ? 'is-saved-btn' : ''}" id="modal-save-btn">
          ${isSaved ? '★ 已收藏至外拍清單' : '☆ 加入外拍心水清單'}
        </button>
        <a class="btn-ghost" href="${gmapsUrl}" target="_blank" rel="noopener noreferrer">
          📍 Google Maps 導航
        </a>
        <button class="btn-ghost" id="modal-copy-btn">📋 複製攻略俾拍檔</button>
      </div>

      <!-- 12-Month Seasonality Calendar Heatmap -->
      <div class="detail-block">
        <div class="detail-block-head">
          <h3>📅 全年最佳拍攝月份熱度</h3>
          <span class="mono-label">${timing.seasonLabel}（${timing.seasonRangeText}）</span>
        </div>
        <div class="heatmap-strip">
          ${heatmap.map((lvl, idx) => `
            <div class="heatmap-cell lvl-${lvl} ${idx === currentMonthIdx ? 'is-current-ref' : ''}" title="${idx + 1}月：${lvl === 2 ? '盛放高峰' : lvl === 1 ? '適合拍攝' : '非主要花季'}">
              <span class="hm-bar"></span>
              <span class="hm-m">${idx + 1}月</span>
            </div>
          `).join('')}
        </div>
        <div class="heatmap-legend">
          <span><i class="hm-dot lvl-2"></i>巔峰最佳</span>
          <span><i class="hm-dot lvl-1"></i>適合前往</span>
          <span><i class="hm-dot lvl-0"></i>非主要花季</span>
        </div>
      </div>

      <!-- Practical 2-Column Info Grid -->
      <div class="detail-grid">
        <div class="info-card">
          <h4>☀ 最佳光線與黃金時間</h4>
          <p class="info-strong">${spot.bestLight}</p>
          <p class="info-note">${spot.goldenHourNote}</p>
        </div>

        <div class="info-card">
          <h4>🚇 交通路線與步程</h4>
          <p class="info-strong">${spot.transport}</p>
          <p class="info-note">步程：${spot.walkingTime} · 費用：${spot.cost}</p>
        </div>

        <div class="info-card">
          <h4>📷 推薦鏡頭與器材</h4>
          <p class="info-strong">${spot.lensRec}</p>
          <p class="info-note">
            ${spot.rainSafe === true ? '☔ 室內／有蓋場地，落雨天都可以放心拍！' : spot.rainSafe === 'partial' ? '🌂 部分區域有蓋，微雨仍可靈活應變。' : '☀ 戶外露天影點，建議出發前確認天文台天氣預報。'}
          </p>
        </div>

        <div class="info-card">
          <h4>👥 人流熱度與避坑貼士</h4>
          <div class="crowd-row-lg">
            <span class="crowd-dots">${renderCrowdDots(spot.crowdLevel)}</span>
            <span class="mono-label">${spot.crowdLevel} / 5 熱度</span>
          </div>
          <p class="info-note">${spot.crowdTip}</p>
        </div>
      </div>

      <!-- Outfit & Color Palette -->
      <div class="detail-block outfit-block">
        <div class="detail-block-head">
          <h3>👗 推薦穿搭風格與配色色卡</h3>
        </div>
        <p class="outfit-desc">${spot.outfitRec}</p>
        <div class="palette-row">
          ${spot.palette.map((c) => `
            <div class="swatch-item">
              <span class="swatch-circle" style="background:${c.hex};"></span>
              <span class="swatch-name">${c.name}</span>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- Insider Pro Tips -->
      <div class="detail-block tips-block">
        <div class="detail-block-head">
          <h3>✨ 香港攝影師實戰貼士</h3>
        </div>
        <ul class="pro-tips-list">
          ${spot.proTips.map((tip) => `<li>${tip}</li>`).join('')}
        </ul>
      </div>
    </div>
  `;

  document.getElementById('spot-modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  document.getElementById('modal-save-btn').addEventListener('click', () => {
    toggleSaveSpot(spot.id);
    openSpotModal(spot.id); // refresh button state
  });

  document.getElementById('modal-copy-btn').addEventListener('click', () => {
    const text = formatSpotWhatsApp(spot, timing);
    copyToClipboard(text, `已複製「${spot.name}」私影攻略，可以直接貼去 WhatsApp！`);
  });
}

function closeSpotModal() {
  state.openSpotId = null;
  document.getElementById('spot-modal').classList.add('hidden');
  document.body.style.overflow = '';
}

// ---------- Bookmarks & Export Helpers ----------

function toggleSaveSpot(id) {
  const spot = SPOTS.find((s) => s.id === id);
  if (!spot) return;
  if (state.savedIds.includes(id)) {
    state.savedIds = state.savedIds.filter((x) => x !== id);
    showToast(`已從清單移除「${spot.name}」`);
  } else {
    state.savedIds.push(id);
    showToast(`已收藏「${spot.name}」至外拍清單 ★`);
  }
  saveJSON(STORAGE_KEYS.SAVED, state.savedIds);
  renderAll();
}

function formatSpotWhatsApp(spot, timing) {
  const gmaps = `https://maps.google.com/?q=${spot.coords[0]},${spot.coords[1]}`;
  return [
    `📷【香港私影地點推介】${spot.name}`,
    `📍 地區：${spot.region}・${spot.district}（${timing.badgeText}）`,
    `☀ 最佳光線：${spot.bestLight}`,
    `🚇 交通：${spot.transport}`,
    `👗 建議穿搭：${spot.outfitRec}`,
    `📷 建議鏡頭：${spot.lensRec}`,
    `💡 貼士：${spot.proTips[0]}`,
    `🗺 地圖：${gmaps}`
  ].join('\n');
}

function exportPlannerToWhatsApp() {
  if (state.savedIds.length === 0) {
    showToast('外拍清單仲係空嘅，先收藏 1 個影點啦！');
    return;
  }
  const lines = [
    `📷【我的香港私影外拍計劃】`,
    `參考月份：${state.refDate.getMonth() + 1}月`,
    `——————————————`
  ];
  state.savedIds.forEach((id, idx) => {
    const spot = SPOTS.find((s) => s.id === id);
    if (!spot) return;
    const timing = evaluateSpotTiming(spot, state.refDate);
    const note = state.notes[id] || {};
    lines.push(`${idx + 1}. ${spot.name}（${spot.district}｜${timing.badgeText}）`);
    if (note.date) lines.push(`   📅 預計日期：${note.date}`);
    if (note.text) lines.push(`   📝 備忘：${note.text}`);
    lines.push(`   ☀ 光線：${spot.bestLight.split('（')[0]}`);
    lines.push(`   🚇 交通：${spot.transport.split('。')[0]}`);
    lines.push(`   👗 穿搭：${spot.outfitRec.split('。')[0]}`);
    lines.push('');
  });
  copyToClipboard(lines.join('\n'), '已複製完整外拍行程，可以直接 Paste 去 WhatsApp 夾拍檔！');
}

async function copyToClipboard(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    // Fallback textarea copy
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(successMsg);
  }
}

// ---------- View & Filter Control ----------

function switchView(viewName) {
  state.view = viewName;
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.classList.toggle('is-active', tab.dataset.view === viewName);
  });

  document.getElementById('view-timeline').classList.toggle('hidden', viewName !== 'timeline');
  document.getElementById('view-map').classList.toggle('hidden', viewName !== 'map');
  document.getElementById('view-planner').classList.toggle('hidden', viewName !== 'planner');

  // Hide hero & filter bar on Planner view for cleaner workspace focus
  const isExplore = viewName !== 'planner';
  document.getElementById('hero-section').classList.toggle('hidden', viewName !== 'timeline');
  document.getElementById('filter-toolbar').classList.toggle('hidden', !isExplore);

  renderAll();
}

function resetFilters() {
  state.category = 'all';
  state.region = 'all';
  state.onlyFree = false;
  state.onlyMtr = false;
  state.onlyRainSafe = false;
  state.search = '';
  document.getElementById('search-input').value = '';
  syncFilterUI();
  renderAll();
}

function syncFilterUI() {
  document.querySelectorAll('#category-filters .filter-pill').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.category === state.category);
  });
  document.querySelectorAll('#region-filters .chip').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.region === state.region);
  });
  document.getElementById('toggle-free').classList.toggle('is-active', state.onlyFree);
  document.getElementById('toggle-mtr').classList.toggle('is-active', state.onlyMtr);
  document.getElementById('toggle-rain').classList.toggle('is-active', state.onlyRainSafe);
  document.getElementById('search-clear').classList.toggle('hidden', state.search.length === 0);
  document.getElementById('btn-reset-filters').classList.toggle('hidden', !hasActiveFilters());
}

function renderAll() {
  const allEnriched = getEnrichedSpots();
  const filtered = filterEnrichedSpots(allEnriched);

  document.getElementById('saved-count-badge').textContent = state.savedIds.length;
  renderCalendarBar();
  renderHero(allEnriched);
  syncFilterUI();

  if (state.view === 'timeline') {
    renderTimelineView(filtered);
  } else if (state.view === 'map') {
    renderMapView(filtered);
  } else if (state.view === 'planner') {
    renderPlannerView();
  }
}

// ---------- Event Listeners Setup ----------

function init() {
  // Primary Nav
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.getElementById('brand-home').addEventListener('click', () => {
    switchView('timeline');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Week Period Controls (上旬/中旬/下旬)
  document.querySelectorAll('#period-segment .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const day = Number(btn.dataset.day);
      state.refDate = new Date(state.refDate.getFullYear(), state.refDate.getMonth(), day);
      renderAll();
    });
  });

  document.getElementById('btn-reset-today').addEventListener('click', () => {
    state.refDate = new Date(todayReal.getFullYear(), todayReal.getMonth(), todayReal.getDate());
    renderAll();
    showToast('已返回今日時令日期');
  });

  // Hero Rainy Backup Quick Shortcut
  document.getElementById('quick-rain-shortcut').addEventListener('click', () => {
    state.category = 'all';
    state.onlyRainSafe = !state.onlyRainSafe;
    renderAll();
    if (state.onlyRainSafe) {
      document.getElementById('filter-toolbar').scrollIntoView({ behavior: 'smooth', block: 'start' });
      showToast('已為你篩選落雨照影得嘅室內／有蓋後備影點 ☔');
    }
  });

  // Category Filters
  document.querySelectorAll('#category-filters .filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.category = btn.dataset.category;
      renderAll();
    });
  });

  // Region Filters
  document.querySelectorAll('#region-filters .chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.region = btn.dataset.region;
      renderAll();
    });
  });

  // Toggle Chips
  document.getElementById('toggle-free').addEventListener('click', () => {
    state.onlyFree = !state.onlyFree;
    renderAll();
  });
  document.getElementById('toggle-mtr').addEventListener('click', () => {
    state.onlyMtr = !state.onlyMtr;
    renderAll();
  });
  document.getElementById('toggle-rain').addEventListener('click', () => {
    state.onlyRainSafe = !state.onlyRainSafe;
    renderAll();
  });

  // Search Input
  const searchInput = document.getElementById('search-input');
  searchInput.addEventListener('input', () => {
    state.search = searchInput.value;
    renderAll();
  });

  document.getElementById('search-clear').addEventListener('click', () => {
    state.search = '';
    searchInput.value = '';
    renderAll();
    searchInput.focus();
  });

  document.getElementById('btn-reset-filters').addEventListener('click', resetFilters);

  // Map Mode Switcher
  document.querySelectorAll('[data-map-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (mapController) {
        mapController.setMode(btn.getAttribute('data-map-mode'));
      }
    });
  });

  // Planner Actions
  document.getElementById('btn-export-whatsapp').addEventListener('click', exportPlannerToWhatsApp);
  document.getElementById('btn-clear-saved').addEventListener('click', () => {
    if (state.savedIds.length === 0) return;
    state.savedIds = [];
    saveJSON(STORAGE_KEYS.SAVED, state.savedIds);
    renderAll();
    showToast('已清空外拍心水清單');
  });
  document.getElementById('btn-reset-checklist').addEventListener('click', () => {
    state.checkedItems = [];
    saveJSON(STORAGE_KEYS.CHECKLIST, state.checkedItems);
    renderPlannerView();
  });

  // Modal Close
  document.getElementById('modal-close').addEventListener('click', closeSpotModal);
  document.getElementById('spot-modal').addEventListener('click', (e) => {
    if (e.target.id === 'spot-modal') closeSpotModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.openSpotId) closeSpotModal();
  });

  renderAll();
}

document.addEventListener('DOMContentLoaded', init);
