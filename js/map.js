// 互動香港私影地圖模組：支援 Leaflet 實景地圖 ＋ 離線／切換用「香港分區美學簡圖」

const STATUS_COLORS = {
  peak: '#C85A32',
  active: '#D97B38',
  'soon-1-2': '#3B7A5E',
  'soon-3-4': '#5A8F76',
  'year-round': '#3D5270',
  later: '#9A9389'
};

export class HKMapController {
  constructor({ leafletEl, svgEl, onSelectSpot, onModeChange }) {
    this.leafletEl = leafletEl;
    this.svgEl = svgEl;
    this.onSelectSpot = onSelectSpot;
    this.onModeChange = onModeChange;

    this.map = null;
    this.markersLayer = null;
    this.markersById = new Map();
    this.mode = typeof window.L !== 'undefined' ? 'leaflet' : 'svg';
    this.currentItems = [];
    this.activeSpotId = null;

    if (this.mode === 'leaflet') {
      this.initLeaflet();
    }
    this.applyModeVisibility();
  }

  initLeaflet() {
    if (this.map || typeof window.L === 'undefined') return;
    try {
      this.map = window.L.map(this.leafletEl, {
        center: [22.345, 114.125],
        zoom: 11,
        minZoom: 10,
        maxZoom: 16,
        zoomControl: true
      });

      const tileLayer = window.L.tileLayer(
        'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
        {
          attribution: '&copy; OpenStreetMap &copy; CARTO',
          subdomains: 'abcd',
          maxZoom: 18
        }
      );

      let tileErrorCount = 0;
      tileLayer.on('tileerror', () => {
        tileErrorCount += 1;
        // 若網絡受限導致地圖圖磚無法載入，自動優雅切換至本地高質感香港分區簡圖
        if (tileErrorCount >= 4 && this.mode === 'leaflet') {
          this.setMode('svg');
        }
      });

      tileLayer.addTo(this.map);
      this.markersLayer = window.L.layerGroup().addTo(this.map);
    } catch {
      this.mode = 'svg';
    }
  }

  setMode(newMode) {
    if (newMode === 'leaflet' && typeof window.L === 'undefined') {
      newMode = 'svg';
    }
    this.mode = newMode;
    if (newMode === 'leaflet' && !this.map) {
      this.initLeaflet();
    }
    this.applyModeVisibility();
    this.render(this.currentItems);
    if (this.mode === 'leaflet' && this.map) {
      setTimeout(() => this.map.invalidateSize(), 120);
    }
    if (this.onModeChange) this.onModeChange(this.mode);
  }

  applyModeVisibility() {
    if (this.mode === 'leaflet') {
      this.leafletEl.classList.remove('hidden');
      this.svgEl.classList.add('hidden');
    } else {
      this.leafletEl.classList.add('hidden');
      this.svgEl.classList.remove('hidden');
    }
  }

  invalidate() {
    if (this.mode === 'leaflet' && this.map) {
      setTimeout(() => this.map.invalidateSize(), 80);
    }
  }

  focusSpot(spot) {
    this.activeSpotId = spot.id;
    if (this.mode === 'leaflet' && this.map) {
      this.map.flyTo(spot.coords, 13, { duration: 0.65 });
      const marker = this.markersById.get(spot.id);
      if (marker) {
        marker.openPopup();
      }
    } else {
      this.renderSVG(this.currentItems);
    }
  }

  render(enrichedSpots) {
    this.currentItems = enrichedSpots;
    if (this.mode === 'leaflet' && this.map) {
      this.renderLeaflet(enrichedSpots);
    } else {
      this.renderSVG(enrichedSpots);
    }
  }

  renderLeaflet(items) {
    if (!this.markersLayer) return;
    this.markersLayer.clearLayers();
    this.markersById.clear();

    items.forEach(({ spot, timing }) => {
      const color = STATUS_COLORS[timing.statusType] || STATUS_COLORS.later;
      const isPeak = timing.statusType === 'peak' || timing.statusType === 'active';
      const size = isPeak ? 16 : 13;

      const icon = window.L.divIcon({
        className: 'hk-map-pin-wrapper',
        html: `
          <div class="hk-map-pin ${isPeak ? 'is-peak' : ''} ${this.activeSpotId === spot.id ? 'is-selected' : ''}"
               style="--pin-color:${color}; width:${size}px; height:${size}px;">
            ${isPeak ? '<span class="hk-pin-pulse"></span>' : ''}
          </div>
        `,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2]
      });

      const marker = window.L.marker(spot.coords, { icon });
      const popupHtml = `
        <div class="map-popup">
          <div class="map-popup-badge" style="color:${color}">${timing.badgeText}</div>
          <div class="map-popup-title">${spot.name}</div>
          <div class="map-popup-meta">${spot.region} · ${spot.district} · ${spot.cost}</div>
          <div class="map-popup-light">☀ ${spot.bestLight.split('（')[0]}</div>
          <button class="map-popup-btn" data-open-spot="${spot.id}">查看詳細攻略 →</button>
        </div>
      `;

      marker.bindPopup(popupHtml, { maxWidth: 250, className: 'editorial-popup' });
      marker.on('popupopen', (e) => {
        const el = e.popup.getElement();
        const btn = el?.querySelector(`[data-open-spot="${spot.id}"]`);
        if (btn) {
          btn.onclick = () => this.onSelectSpot(spot.id);
        }
      });

      marker.addTo(this.markersLayer);
      this.markersById.set(spot.id, marker);
    });
  }

  renderSVG(items) {
    // 簡約美學版香港地理輪廓 SVG（高辨識度：新界、九龍、港島、大嶼山、長洲、坪洲、南丫島、西貢半島）
    const pinsHtml = items
      .map(({ spot, timing }) => {
        const color = STATUS_COLORS[timing.statusType] || STATUS_COLORS.later;
        const isPeak = timing.statusType === 'peak' || timing.statusType === 'active';
        const isSelected = this.activeSpotId === spot.id;
        const x = spot.mapPos?.x ?? 50;
        const y = spot.mapPos?.y ?? 50;

        return `
          <button
            class="svg-pin ${isPeak ? 'is-peak' : ''} ${isSelected ? 'is-selected' : ''}"
            style="left:${x}%; top:${y}%; --pin-color:${color};"
            data-spot-id="${spot.id}"
            title="${spot.name} (${timing.badgeText})"
          >
            <span class="svg-pin-dot"></span>
            <span class="svg-pin-label">${spot.name.split('（')[0].slice(0, 7)}</span>
          </button>
        `;
      })
      .join('');

    this.svgEl.innerHTML = `
      <div class="svg-map-stage">
        <svg viewBox="0 0 1000 720" class="hk-stylized-svg" preserveAspectRatio="xMidYMid meet" aria-label="香港私影地圖">
          <defs>
            <pattern id="grid-pattern" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#E5DFD3" stroke-width="0.6" />
            </pattern>
          </defs>
          <!-- 海域背景與經緯格 -->
          <rect width="1000" height="720" fill="#EAEFE9" />
          <rect width="1000" height="720" fill="url(#grid-pattern)" opacity="0.55" />

          <!-- 新界主體與九龍半島 -->
          <path d="M 155,145 L 210,110 L 295,85 L 395,78 L 520,68 L 650,55 L 745,88 L 780,145 L 885,155 L 905,220 L 845,275 L 865,335 L 810,395 L 755,410 L 725,355 L 690,340 L 665,390 L 635,410 L 585,398 L 545,415 L 505,395 L 485,345 L 430,335 L 355,348 L 280,320 L 200,255 L 155,190 Z"
                fill="#F7F4EC" stroke="#C8C1B4" stroke-width="2" />

          <!-- 吐露港海域凹位視覺強調 -->
          <path d="M 650,185 C 700,165 760,165 815,155 C 795,205 745,230 680,235 Z"
                fill="#E3EAE4" stroke="#C8C1B4" stroke-width="1.2" />

          <!-- 塔門 -->
          <ellipse cx="918" cy="128" rx="18" ry="12" fill="#F7F4EC" stroke="#C8C1B4" stroke-width="1.8" />

          <!-- 大嶼山 -->
          <path d="M 68,470 L 135,410 L 245,380 L 345,358 L 380,382 L 355,435 L 295,485 L 220,510 L 130,525 L 78,510 Z"
                fill="#F7F4EC" stroke="#C8C1B4" stroke-width="2" />

          <!-- 赤鱲角機場 -->
          <path d="M 150,398 L 205,375 L 225,395 L 175,415 Z"
                fill="#F0ECE1" stroke="#C8C1B4" stroke-width="1.5" />

          <!-- 青衣 & 馬灣 -->
          <ellipse cx="458" cy="312" rx="22" ry="16" fill="#F7F4EC" stroke="#C8C1B4" stroke-width="1.6" />
          <circle cx="395" cy="324" r="10" fill="#F7F4EC" stroke="#C8C1B4" stroke-width="1.5" />

          <!-- 港島 -->
          <path d="M 455,430 L 535,412 L 625,408 L 710,432 L 765,495 L 745,548 L 675,555 L 615,525 L 555,535 L 495,505 L 458,468 Z"
                fill="#F7F4EC" stroke="#C8C1B4" stroke-width="2" />

          <!-- 坪洲、長洲、南丫島 -->
          <circle cx="352" cy="422" r="9" fill="#F7F4EC" stroke="#C8C1B4" stroke-width="1.5" />
          <path d="M 332,535 C 344,532 348,552 336,562 C 325,556 324,540 332,535 Z" fill="#F7F4EC" stroke="#C8C1B4" stroke-width="1.6" />
          <path d="M 465,555 L 495,545 L 508,600 L 485,622 L 460,595 Z" fill="#F7F4EC" stroke="#C8C1B4" stroke-width="1.6" />

          <!-- 分區水墨字標 -->
          <text x="415" y="180" class="svg-region-text">新 界  NEW TERRITORIES</text>
          <text x="565" y="372" class="svg-region-text">九 龍</text>
          <text x="580" y="476" class="svg-region-text">香 港 島</text>
          <text x="205" y="458" class="svg-region-text">大 嶼 山</text>
          <text x="795" y="295" class="svg-region-text">西 貢</text>
          <text x="300" y="582" class="svg-region-sub">長洲</text>
          <text x="525" y="405" class="svg-water-text">維多利亞港</text>
        </svg>
        <div class="svg-pins-layer">${pinsHtml}</div>
      </div>
    `;

    this.svgEl.querySelectorAll('.svg-pin').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-spot-id');
        this.activeSpotId = id;
        this.onSelectSpot(id);
      });
    });
  }
}
