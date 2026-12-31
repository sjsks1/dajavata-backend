/* ============================================================================
 * DAJAVATA Package 2 Visual & Interactive Engine (dajavata_visual_v157.js)
 * - B-01: Crisp self-hosted Lucide SVG terminal icons (zero external CDN)
 * - B-02: Lazy-loaded Apache ECharts 60fps RRG 4-Quadrant & Drill-Down Treemap
 * - B-03: uPlot 2x Retina interactive hover crosshair sparklines on Home indices
 * - B-06: Floating UI collision-free popover utilities
 * 100% Zero-Regression: preserves all existing SVG/DOM renderers as instant fallbacks.
 * ============================================================================ */
(function () {
    'use strict';

    let _echartsPromise = null;
    let _activeUplots = [];
    let _rrgChartInst = null;
    let _tmChartInst = null;
    let _rrgModeEcharts = false;
    let _tmModeEcharts = false;
    let _themeObserverBound = false;

    function isLight() {
        return !!(document.body && document.body.classList.contains('light-theme'));
    }

    function escHtml(v) {
        return String(v == null ? '' : v)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    // ------------------------------------------------------------------------
    // Lazy-Load Self-Hosted Apache ECharts (0 bytes on first paint until toggled)
    // ------------------------------------------------------------------------
    function ensureECharts() {
        if (window.echarts && typeof window.echarts.init === 'function') {
            return Promise.resolve(window.echarts);
        }
        if (_echartsPromise) return _echartsPromise;
        _echartsPromise = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'vendor/echarts.min.js?v=1';
            s.async = true;
            s.onload = () => {
                if (window.echarts && typeof window.echarts.init === 'function') resolve(window.echarts);
                else { _echartsPromise = null; reject(new Error('echarts init failed')); }
            };
            s.onerror = () => {
                _echartsPromise = null;
                reject(new Error('echarts load failed'));
            };
            document.head.appendChild(s);
        });
        return _echartsPromise;
    }

    // ------------------------------------------------------------------------
    // B-01: Crisp Lucide Financial Terminal SVG Icons (Non-Destructive Upgrade)
    // ------------------------------------------------------------------------
    const ICON_RULES = [
        { re: /🌍\s*/, icon: 'globe', color: 'var(--dj-ico-blue, #38bdf8)' },
        { re: /🌐\s*/, icon: 'globe', color: 'var(--dj-ico-blue, #38bdf8)' },
        { re: /🗺️?\s*/, icon: 'layout-grid', color: 'var(--dj-ico-blue, #38bdf8)' },
        { re: /🧭\s*/, icon: 'compass', color: 'var(--dj-ico-emerald, #10b981)' },
        { re: /🔥\s*/, icon: 'flame', color: 'var(--dj-ico-red, #f43f5e)' },
        { re: /⚡\s*/, icon: 'zap', color: 'var(--dj-ico-amber, #f59e0b)' },
        { re: /🔒\s*/, icon: 'lock', color: 'var(--dj-ico-amber, #f59e0b)' },
        { re: /📊\s*/, icon: 'bar-chart-3', color: 'var(--dj-ico-blue, #38bdf8)' },
        { re: /📈\s*/, icon: 'trending-up', color: 'var(--dj-ico-emerald, #10b981)' },
        { re: /🧬\s*/, icon: 'activity', color: 'var(--dj-ico-blue, #38bdf8)' },
        { re: /🛡️?\s*/, icon: 'shield-check', color: 'var(--dj-ico-emerald, #10b981)' },
        { re: /📰\s*/, icon: 'newspaper', color: 'var(--dj-ico-blue, #38bdf8)' },
        { re: /📚\s*/, icon: 'book-open', color: 'var(--dj-ico-amber, #f59e0b)' },
        { re: /⭐\s*/, icon: 'star', color: 'var(--dj-ico-amber, #f59e0b)' },
        { re: /📝\s*/, icon: 'sparkles', color: 'var(--dj-ico-emerald, #10b981)' },
    ];

    function upgradeElementLeadingEmoji(el, size) {
        if (!el || el.dataset.djLucideDone === '1' || !window.DajavataIcons) return;
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
        let firstText = null;
        while (walker.nextNode()) {
            const tn = walker.currentNode;
            if (tn.nodeValue && tn.nodeValue.trim().length > 0) {
                firstText = tn;
                break;
            }
        }
        if (!firstText) return;
        const raw = firstText.nodeValue;
        for (let i = 0; i < ICON_RULES.length; i++) {
            const rule = ICON_RULES[i];
            const m = raw.match(new RegExp('^(\\s*)' + rule.re.source));
            if (m) {
                const svgStr = window.DajavataIcons.svg(rule.icon, size || 15, 'dj-lucide-inline');
                if (!svgStr) return;
                const span = document.createElement('span');
                span.className = 'dj-lucide-wrap';
                span.style.color = rule.color;
                span.innerHTML = svgStr;
                firstText.nodeValue = raw.slice(m[0].length);
                firstText.parentNode.insertBefore(span, firstText);
                el.dataset.djLucideDone = '1';
                return;
            }
        }
    }

    function hydrateLucideIcons(root) {
        if (!window.DajavataIcons) return;
        const scope = root || document;
        scope.querySelectorAll('.mh-section-block h2, .mh-section-block h3, .mh-section-title, .mh-section-head h2, .mh-section-head h3, .dj-panel-title > span:first-child, .mh-hm-header h3, .mh-pulse-head').forEach(el => {
            upgradeElementLeadingEmoji(el, 16);
        });
        scope.querySelectorAll('[data-mh-hm-tab], #mh-rrg-echarts-toggle, #mh-tm-echarts-toggle, #mh-btn-my-highlight, #mh-btn-my-notes').forEach(el => {
            upgradeElementLeadingEmoji(el, 14);
        });
    }

    // ------------------------------------------------------------------------
    // B-03: uPlot 2x Retina Interactive Sparklines for Home Global Indices
    // ------------------------------------------------------------------------
    let _uplotResizeObs = null;

    function destroyUplots() {
        if (_uplotResizeObs) {
            try { _uplotResizeObs.disconnect(); } catch (e) {}
            _uplotResizeObs = null;
        }
        _activeUplots.forEach(item => {
            const u = item && item.u ? item.u : item;
            const host = item && item.host ? item.host : null;
            const svg = item && item.svg ? item.svg : null;
            try { if (u && typeof u.destroy === 'function') u.destroy(); } catch (e) {}
            try { if (host && host.parentNode) host.parentNode.removeChild(host); } catch (e) {}
            try { if (svg) svg.style.display = ''; } catch (e) {}
        });
        _activeUplots = [];
    }

    function hydrateIndexSparklines(root) {
        destroyUplots();
        if (typeof window.uPlot !== 'function') return;
        const scope = root || document;
        const wraps = scope.querySelectorAll('.mh-idx-svg-wrap[data-uplot-series]');
        if (!wraps.length) return;
        const light = isLight();
        const isGl = document.body.classList.contains('global-colors-theme');

        wraps.forEach(wrap => {
            // Remove any stale .mh-uplot-host left over from prior hydration
            wrap.querySelectorAll('.mh-uplot-host').forEach(el => el.remove());
            const rawSeries = wrap.getAttribute('data-uplot-series') || '';
            const pts = rawSeries.split(',').map(Number).filter(v => Number.isFinite(v));
            const rawTs = wrap.getAttribute('data-uplot-ts') || '';
            const tsPts = rawTs ? rawTs.split(',').map(Number).filter(v => Number.isFinite(v) && v > 0) : [];
            const sStart = Number(wrap.getAttribute('data-uplot-sstart') || '');
            const sEnd = Number(wrap.getAttribute('data-uplot-send') || '');
            const hasSessionScale = tsPts.length === pts.length && Number.isFinite(sStart) && sStart > 0 && Number.isFinite(sEnd) && sEnd > sStart;
            if (pts.length < (hasSessionScale ? 2 : 3)) return;
            const isUp = wrap.getAttribute('data-uplot-up') === '1';
            const strokeColor = isGl
                ? (isUp ? (light ? '#047857' : '#10b981') : (light ? '#b91c1c' : '#ef4444'))
                : (isUp ? (light ? '#dc2626' : '#f43f5e') : (light ? '#0369a1' : '#38bdf8'));
            const fillTop = isGl
                ? (isUp ? (light ? 'rgba(4, 120, 87, 0.22)' : 'rgba(16, 185, 129, 0.28)') : (light ? 'rgba(185, 28, 28, 0.22)' : 'rgba(239, 68, 68, 0.28)'))
                : (isUp ? (light ? 'rgba(220, 38, 38, 0.22)' : 'rgba(244, 63, 94, 0.30)') : (light ? 'rgba(3, 105, 161, 0.20)' : 'rgba(56, 189, 248, 0.28)'));
            const fillBot = isGl
                ? (isUp ? 'rgba(16, 185, 129, 0.01)' : 'rgba(239, 68, 68, 0.01)')
                : (isUp ? 'rgba(244, 63, 94, 0.01)' : 'rgba(56, 189, 248, 0.01)');

            const host = document.createElement('div');
            host.className = 'mh-uplot-host';
            host.style.cssText = 'position:relative; width:100%; height:54px;';

            const tip = document.createElement('div');
            tip.className = 'mh-uplot-tip';
            tip.style.display = 'none';
            host.appendChild(tip);

            const svgFallback = wrap.querySelector('svg');
            const rectW = Math.max(140, Math.floor((wrap.getBoundingClientRect().width || 190)));
            const xs = hasSessionScale ? tsPts : pts.map((_, idx) => idx);
            const firstV = pts[0];
            const isLiveProgress = hasSessionScale && (tsPts[tsPts.length - 1] < sEnd - 300);

            const fmtKstTip = (sec) => {
                try {
                    const parts = new Intl.DateTimeFormat('en-GB', {
                        timeZone: 'Asia/Seoul',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                    }).formatToParts(new Date(sec * 1000));
                    const hh = (parts.find(p => p.type === 'hour')?.value || '00').replace(/^24$/, '00');
                    const mm = parts.find(p => p.type === 'minute')?.value || '00';
                    return `${hh}:${mm} KST`;
                } catch (e) {
                    return '';
                }
            };

            const opts = {
                width: rectW,
                height: 54,
                padding: [6, 4, 4, 2],
                legend: { show: false },
                cursor: {
                    drag: { x: false, y: false },
                    points: {
                        size: 6,
                        fill: strokeColor,
                        stroke: light ? '#ffffff' : '#0f172a',
                        width: 1.5
                    }
                },
                scales: {
                    x: hasSessionScale ? { time: false, min: sStart, max: sEnd } : { time: false },
                    y: { auto: true }
                },
                axes: [
                    { show: false },
                    { show: false }
                ],
                series: [
                    {},
                    {
                        stroke: strokeColor,
                        width: 1.85,
                        fill: (u) => {
                            const g = u.ctx.createLinearGradient(0, 0, 0, u.bbox.height || 54);
                            g.addColorStop(0, fillTop);
                            g.addColorStop(1, fillBot);
                            return g;
                        }
                    }
                ],
                hooks: {
                    draw: [(u) => {
                        if (!isLiveProgress || !u || !u.ctx) return;
                        const lastX = u.valToPos(xs[xs.length - 1], 'x', true);
                        const lastY = u.valToPos(pts[pts.length - 1], 'y', true);
                        if (!Number.isFinite(lastX) || !Number.isFinite(lastY)) return;
                        const ctx = u.ctx;
                        const dpr = window.devicePixelRatio || 1;
                        ctx.save();
                        // Subtle vertical hairline separating elapsed live session from upcoming session
                        ctx.strokeStyle = light ? 'rgba(100,116,139,0.28)' : 'rgba(148,163,184,0.26)';
                        ctx.lineWidth = 1 * dpr;
                        ctx.setLineDash([2 * dpr, 2 * dpr]);
                        ctx.beginPath();
                        ctx.moveTo(lastX, u.bbox.top);
                        ctx.lineTo(lastX, u.bbox.top + u.bbox.height);
                        ctx.stroke();
                        ctx.setLineDash([]);
                        // Outer halo + crisp live terminal dot
                        ctx.fillStyle = strokeColor;
                        ctx.globalAlpha = 0.25;
                        ctx.beginPath();
                        ctx.arc(lastX, lastY, 6 * dpr, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.globalAlpha = 1;
                        ctx.beginPath();
                        ctx.arc(lastX, lastY, 3 * dpr, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.lineWidth = 1.4 * dpr;
                        ctx.strokeStyle = light ? '#ffffff' : '#0f172a';
                        ctx.stroke();
                        ctx.restore();
                    }],
                    setCursor: [(u) => {
                        const idx = u.cursor.idx;
                        if (idx == null || idx < 0 || idx >= pts.length) {
                            tip.style.display = 'none';
                            return;
                        }
                        const v = pts[idx];
                        const pct = firstV > 0 ? ((v - firstV) / firstV) * 100 : 0;
                        const fmtV = v >= 1000
                            ? v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
                            : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                        const tsLabel = hasSessionScale ? fmtKstTip(tsPts[idx]) : '';
                        tip.textContent = `${tsLabel ? tsLabel + ' · ' : ''}${fmtV} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
                        tip.style.display = 'block';
                        const cx = Number(u.cursor.left) || 0;
                        const curW = (u && u.width) || rectW;
                        tip.style.left = cx > curW * 0.55 ? '4px' : 'auto';
                        tip.style.right = cx > curW * 0.55 ? 'auto' : '4px';
                    }]
                }
            };

            try {
                const u = new window.uPlot(opts, [xs, pts], host);
                _activeUplots.push({ u, wrap, host, svg: svgFallback });
                if (svgFallback) svgFallback.style.display = 'none';
                wrap.insertBefore(host, wrap.firstChild);
            } catch (e) {
                if (svgFallback) svgFallback.style.display = 'block';
            }
        });
        if (_activeUplots.length && typeof ResizeObserver === 'function') {
            let rTimer = null;
            _uplotResizeObs = new ResizeObserver(() => {
                if (rTimer) clearTimeout(rTimer);
                rTimer = setTimeout(() => {
                    _activeUplots.forEach(item => {
                        if (!item || !item.u || !item.wrap || !document.body.contains(item.wrap)) return;
                        const w = Math.floor(item.wrap.getBoundingClientRect().width || 0);
                        if (w >= 100 && Math.abs(w - (item.u.width || 0)) >= 4) {
                            try { item.u.setSize({ width: w, height: 54 }); } catch (e) {}
                        }
                    });
                }, 90);
            });
            _activeUplots.forEach(item => {
                if (item.wrap) try { _uplotResizeObs.observe(item.wrap); } catch (e) {}
            });
        }
    }

    // ------------------------------------------------------------------------
    // B-02 (Part 1): Apache ECharts 60fps Home RRG 4-Quadrant Radar
    // ------------------------------------------------------------------------
    function disposeRrgChart() {
        if (_rrgChartInst) {
            try { _rrgChartInst.dispose(); } catch (e) {}
            _rrgChartInst = null;
        }
    }

    function renderRrgECharts(hostEl) {
        const data = window._dajavataLastRrgData;
        if (!hostEl || !data || !Array.isArray(data.pts) || !data.pts.length) return;
        ensureECharts().then(echarts => {
            if (!document.body.contains(hostEl)) return;
            disposeRrgChart();
            const light = isLight();
            const chart = echarts.init(hostEl, null, { renderer: 'canvas' });
            _rrgChartInst = chart;

            const qColors = {
                LEADING: '#10b981',
                IMPROVING: '#38bdf8',
                WEAKENING: '#f59e0b',
                LAGGING: '#94a3b8'
            };
            const qLabels = {
                LEADING: '🚀 선도 (Leading)',
                IMPROVING: '🌱 개선 (Improving)',
                WEAKENING: '⚠️ 약화 (Weakening)',
                LAGGING: '❄️ 침체 (Lagging)'
            };

            const byQ = { LEADING: [], IMPROVING: [], WEAKENING: [], LAGGING: [] };
            data.pts.forEach(p => {
                const arr = byQ[p.quad] || byQ.LAGGING;
                arr.push({
                    name: p.name,
                    value: [Number(p.xNorm.toFixed(2)), Number(p.yNorm.toFixed(2)), Number(p.d1 || 0), Number(p.d3 || 0), p.cnt || 0, p.quad],
                    symbolSize: p.isMajor ? 14 : 9
                });
            });

            const axisTxt = light ? '#334155' : '#94a3b8';
            const gridLine = light ? 'rgba(15,23,42,0.12)' : 'rgba(148,163,184,0.18)';
            const isOledRrg = !light && document.body.classList.contains('oled-black-theme');

            const option = {
                backgroundColor: light ? '#ffffff' : (isOledRrg ? '#000000' : 'rgba(11,15,25,0.92)'),
                animationDuration: 380,
                toolbox: {
                    right: 14,
                    top: 6,
                    feature: {
                        restore: { title: '줌 초기화' },
                        saveAsImage: { title: '고해상도 PNG 저장', pixelRatio: 2, name: 'dajavata_rrg_radar' }
                    },
                    iconStyle: { borderColor: axisTxt }
                },
                tooltip: {
                    trigger: 'item',
                    confine: true,
                    backgroundColor: light ? 'rgba(255,255,255,0.97)' : 'rgba(15,23,42,0.96)',
                    borderColor: light ? '#cbd5e1' : 'rgba(56,189,248,0.45)',
                    textStyle: { color: light ? '#0f172a' : '#f8fafc', fontSize: 12 },
                    formatter: (params) => {
                        const v = params.value || [];
                        const d1 = Number(v[2] || 0);
                        const d3 = Number(v[3] || 0);
                        const isGlRrg = document.body.classList.contains('global-colors-theme');
                        const c1 = isGlRrg
                            ? (d1 >= 0 ? (light ? '#047857' : '#10b981') : (light ? '#b91c1c' : '#ef4444'))
                            : (d1 >= 0 ? (light ? '#be123c' : '#f43f5e') : (light ? '#0369a1' : '#38bdf8'));
                        const cntPart = Number(v[4]) > 0 ? ` · ${v[4]}종목` : '';
                        return `<div style="font-variant-numeric:tabular-nums;">
                            <div style="font-weight:800; margin-bottom:4px;">${escHtml(params.name)}</div>
                            <div style="font-size:11px; opacity:0.85; margin-bottom:3px;">${escHtml(qLabels[v[5]] || v[5])}${cntPart}</div>
                            <div>당일 등락: <b style="color:${c1};">${d1 >= 0 ? '+' : ''}${d1.toFixed(2)}%</b> · 3일: <b>${d3 >= 0 ? '+' : ''}${d3.toFixed(2)}%</b></div>
                            <div style="font-size:11px; opacity:0.78; margin-top:2px;">상대강도 X: ${v[0]} · 모멘텀 Y: ${v[1]}</div>
                            <div style="font-size:10.5px; color:#38bdf8; margin-top:3px;">클릭 시 해당 테마 상세 이동 →</div>
                        </div>`;
                    }
                },
                legend: {
                    top: 6,
                    left: 14,
                    textStyle: { color: axisTxt, fontSize: 11.5, fontWeight: 700 }
                },
                grid: { left: 56, right: 28, top: 46, bottom: 48 },
                dataZoom: [
                    { type: 'inside', xAxisIndex: 0, filterMode: 'none' },
                    { type: 'inside', yAxisIndex: 0, filterMode: 'none' }
                ],
                xAxis: {
                    type: 'value',
                    min: 0,
                    max: 100,
                    name: '중기 상대강도 →',
                    nameLocation: 'middle',
                    nameGap: 26,
                    nameTextStyle: { color: axisTxt, fontWeight: 700, fontSize: 11.5 },
                    axisLabel: { color: axisTxt, fontSize: 11 },
                    splitLine: { lineStyle: { color: gridLine, type: 'dashed' } }
                },
                yAxis: {
                    type: 'value',
                    min: 0,
                    max: 100,
                    name: '단기 모멘텀 →',
                    nameLocation: 'middle',
                    nameGap: 36,
                    nameTextStyle: { color: axisTxt, fontWeight: 700, fontSize: 11.5 },
                    axisLabel: { color: axisTxt, fontSize: 11 },
                    splitLine: { lineStyle: { color: gridLine, type: 'dashed' } }
                },
                series: ['LEADING', 'IMPROVING', 'WEAKENING', 'LAGGING'].map((qk, sIdx) => ({
                    name: qLabels[qk],
                    type: 'scatter',
                    data: byQ[qk],
                    itemStyle: {
                        color: qColors[qk],
                        borderColor: light ? '#ffffff' : '#0b0f19',
                        borderWidth: 1.4,
                        shadowBlur: 6,
                        shadowColor: 'rgba(0,0,0,0.22)'
                    },
                    label: {
                        show: true,
                        position: 'top',
                        distance: 4,
                        formatter: (p) => (p.data && p.data.symbolSize >= 14) ? p.name : '',
                        color: light ? '#0f172a' : '#e2e8f0',
                        fontSize: 11,
                        fontWeight: 700
                    },
                    emphasis: {
                        scale: 1.45,
                        label: { show: true, formatter: '{b}' }
                    },
                    markLine: sIdx === 0 ? {
                        silent: true,
                        symbol: 'none',
                        lineStyle: { color: light ? '#64748b' : 'rgba(148,163,184,0.5)', type: 'dashed', width: 1.2 },
                        data: [{ xAxis: 50 }, { yAxis: 50 }]
                    } : undefined,
                    markArea: sIdx === 0 ? {
                        silent: true,
                        data: [
                            [{ xAxis: 50, yAxis: 50, itemStyle: { color: 'rgba(16,185,129,0.07)' } }, { xAxis: 100, yAxis: 100 }],
                            [{ xAxis: 0, yAxis: 50, itemStyle: { color: 'rgba(56,189,248,0.06)' } }, { xAxis: 50, yAxis: 100 }],
                            [{ xAxis: 50, yAxis: 0, itemStyle: { color: 'rgba(245,158,11,0.06)' } }, { xAxis: 100, yAxis: 50 }],
                            [{ xAxis: 0, yAxis: 0, itemStyle: { color: 'rgba(100,116,139,0.06)' } }, { xAxis: 50, yAxis: 50 }]
                        ]
                    } : undefined
                }))
            };
            chart.setOption(option);
            chart.on('click', (params) => {
                if (params && params.name && window.DajavataApp && typeof window.DajavataApp.openTheme === 'function') {
                    window.DajavataApp.openTheme(params.name);
                } else if (params && params.name) {
                    const rowBtn = document.querySelector(`.mh-rrg-list-row[data-rrg-theme="${CSS.escape(params.name)}"]`);
                    if (rowBtn) rowBtn.click();
                }
            });
            const onRes = () => { if (_rrgChartInst) try { _rrgChartInst.resize(); } catch (e) {} };
            window.removeEventListener('resize', window._djRrgEcResize);
            window._djRrgEcResize = onRes;
            window.addEventListener('resize', onRes);
        }).catch(() => {});
    }

    // ------------------------------------------------------------------------
    // B-02 (Part 2): Apache ECharts 60fps Drill-Down Financial Treemap
    // ------------------------------------------------------------------------
    function disposeTreemapChart() {
        if (_tmChartInst) {
            try { _tmChartInst.dispose(); } catch (e) {}
            _tmChartInst = null;
        }
    }

    function mapChangeToColor(chg, light) {
        const c = Number(chg) || 0;
        const isGl = document.body.classList.contains('global-colors-theme');
        if (isGl) {
            if (c >= 4) return '#059669';
            if (c >= 2) return '#10b981';
            if (c >= 0.5) return '#0f766e';
            if (c > 0.05) return '#115e59';
            if (c <= -4) return '#dc2626';
            if (c <= -2) return '#b91c1c';
            if (c <= -0.5) return '#991b1b';
            if (c < -0.05) return '#7f1d1d';
            return light ? '#475569' : '#334155';
        }
        if (c >= 4) return '#dc2626';
        if (c >= 2) return '#e11d48';
        if (c >= 0.5) return '#b91c1c';
        if (c > 0.05) return '#991b1b';
        if (c <= -4) return '#1d4ed8';
        if (c <= -2) return '#1e40af';
        if (c <= -0.5) return '#1e3a8a';
        if (c < -0.05) return '#172554';
        return light ? '#475569' : '#334155';
    }

    function renderTreemapECharts(hostEl) {
        const payload = window._dajavataLastTreemapData;
        if (!hostEl || !payload || !Array.isArray(payload.tree) || !payload.tree.length) return;
        ensureECharts().then(echarts => {
            if (!document.body.contains(hostEl)) return;
            disposeTreemapChart();
            const light = isLight();
            const chart = echarts.init(hostEl, null, { renderer: 'canvas' });
            _tmChartInst = chart;

            const isThemeTab = payload.tab === 'THEME';
            const searchQ = String(payload.searchQuery || '').trim().toLowerCase();
            const focusSec = String(payload.focusSector || '').trim().toLowerCase();
            const highlightMine = !!payload.highlightMine;
            const highlightNotes = !!payload.highlightNotes;
            const myCodeSet = new Set();
            if (highlightMine) {
                try {
                    // [v163 HOM-01] Read actual WATCHLIST_KEY ('dajavata_watchlist_v1')
                    const wl = JSON.parse(localStorage.getItem('dajavata_watchlist_v1') || '[]');
                    if (Array.isArray(wl)) wl.forEach(w => { if (w && w.code) myCodeSet.add(String(w.code).toUpperCase()); });
                    const trDb = JSON.parse(localStorage.getItem('dajavata_trader_db_v1') || '{}');
                    if (trDb && Array.isArray(trDb.plans)) trDb.plans.forEach(p => { if (p && !p.isSample && p.stockCode) myCodeSet.add(String(p.stockCode).toUpperCase()); });
                } catch (e) {}
            }
            if (highlightNotes) {
                try {
                    const notes = JSON.parse(localStorage.getItem('dajavata_stock_notes_v1') || '{}');
                    if (notes && typeof notes === 'object') {
                        Object.entries(notes).forEach(([k, v]) => {
                            const hasMemo = v && typeof v === 'object'
                                ? (String(v.memo || v.note || '').trim().length > 0 || (Array.isArray(v.tags) && v.tags.length > 0))
                                : String(v || '').trim().length > 0;
                            if (hasMemo) myCodeSet.add(String(k).toUpperCase());
                        });
                    }
                } catch (e) {}
            }
            const hasMineFilter = highlightMine || highlightNotes;
            const filteredTree = focusSec
                ? payload.tree.filter(sec => String(sec.sector || sec.name || '').toLowerCase().includes(focusSec))
                : payload.tree;
            const useTree = filteredTree.length ? filteredTree : payload.tree;
            const ecData = useTree.slice(0, 28).map(sec => {
                const secName = sec.sector || sec.name || '기타';
                const children = (sec.stocks || []).slice(0, 18).map(st => {
                    const chg = Number(st.chg ?? st.day1 ?? 0);
                    const cap = Math.max(1, Number(st.cap || st.marcap || st.weight || 10));
                    const codeUp = String(st.code || '').toUpperCase();
                    const nmLow = String(st.name || st.code || '').toLowerCase();
                    const isSearchHit = searchQ && (nmLow.includes(searchQ) || codeUp.toLowerCase().includes(searchQ) || secName.toLowerCase().includes(searchQ));
                    const isMineHit = hasMineFilter && myCodeSet.has(codeUp);
                    const isDimmed = (searchQ && !isSearchHit) || (hasMineFilter && myCodeSet.size > 0 && !isMineHit);
                    return {
                        name: st.name || st.code,
                        value: [cap, chg, Number(st.price || 0)],
                        code: st.code,
                        isTheme: !!(isThemeTab || st.isTheme),
                        stockObj: st,
                        itemStyle: {
                            color: mapChangeToColor(chg, light),
                            borderColor: (isSearchHit || isMineHit) ? '#fbbf24' : (light ? '#ffffff' : '#0b0f19'),
                            borderWidth: (isSearchHit || isMineHit) ? 2.6 : 1,
                            opacity: isDimmed ? 0.25 : 1
                        }
                    };
                });
                return {
                    name: secName,
                    children
                };
            }).filter(s => s.children.length > 0);

            const isOledTm = !light && document.body.classList.contains('oled-black-theme');
            const option = {
                backgroundColor: light ? '#f8fafc' : (isOledTm ? '#000000' : '#0b0f19'),
                tooltip: {
                    confine: true,
                    backgroundColor: light ? 'rgba(255,255,255,0.97)' : 'rgba(15,23,42,0.96)',
                    borderColor: light ? '#cbd5e1' : 'rgba(56,189,248,0.45)',
                    textStyle: { color: light ? '#0f172a' : '#f8fafc', fontSize: 12 },
                    formatter: (info) => {
                        const d = info.data || {};
                        if (!d.code) {
                            return `<b>${escHtml(info.name)}</b> <span style="opacity:0.75;">(클릭하여 업종 드릴다운 확대)</span>`;
                        }
                        const v = d.value || [];
                        const chg = Number(v[1] || 0);
                        const px = Number(v[2] || 0);
                        const isGlobalFlip = document.body.classList.contains('global-colors-theme');
                        const col = chg >= 0
                            ? (isGlobalFlip ? (light ? '#047857' : '#10b981') : (light ? '#be123c' : '#f43f5e'))
                            : (isGlobalFlip ? (light ? '#be123c' : '#f43f5e') : (light ? '#0369a1' : '#38bdf8'));
                        const isTh = !!(isThemeTab || d.isTheme);
                        const isUsNode = payload.tab === 'US' || (typeof window.dajavataIsUsStock === 'function' && window.dajavataIsUsStock({ code: d.code }));
                        const fmtPx = (typeof window.dajavataFormatAssetPrice === 'function')
                            ? window.dajavataFormatAssetPrice(px, { code: d.code, isUs: isUsNode })
                            : (isUsNode ? `$${px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: px < 1 ? 4 : 2 })}` : `${Math.round(px).toLocaleString()}원`);
                        return `<div style="font-variant-numeric:tabular-nums;">
                            <div style="font-weight:800;">${escHtml(d.name)}${!isTh ? ` <span style="opacity:0.7; font-size:11px;">${escHtml(d.code)}</span>` : ''}</div>
                            <div style="margin-top:3px;">등락률: <b style="color:${col};">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</b>${(!isTh && px > 0) ? ` · 현재가 <b>${escHtml(fmtPx)}</b>` : ''}</div>
                            <div style="font-size:10.5px; color:#38bdf8; margin-top:3px;">${isTh ? '클릭 시 테마 상세 종목 열기 →' : '클릭 시 종목 종합 브리핑 열기 →'}</div>
                        </div>`;
                    }
                },
                series: [{
                    name: payload.tab === 'US' ? '미국 섹터' : (payload.tab === 'THEME' ? '주도 테마' : '국내 업종'),
                    type: 'treemap',
                    roam: false,
                    nodeClick: 'zoomToNode',
                    breadcrumb: {
                        show: true,
                        height: 26,
                        bottom: 4,
                        itemStyle: {
                            color: light ? '#e2e8f0' : '#1e293b',
                            borderColor: light ? '#cbd5e1' : 'rgba(148,163,184,0.35)',
                            textStyle: { color: light ? '#0f172a' : '#f1f5f9', fontWeight: 700, fontSize: 11.5 }
                        }
                    },
                    label: {
                        show: true,
                        formatter: (p) => {
                            const d = p.data || {};
                            if (!d.code) return d.name;
                            const chg = Number((d.value && d.value[1]) || 0);
                            return `${d.name}\n${chg >= 0 ? '+' : ''}${chg.toFixed(1)}%`;
                        },
                        color: '#ffffff',
                        fontSize: 11.5,
                        fontWeight: 800,
                        lineHeight: 15
                    },
                    upperLabel: {
                        show: true,
                        height: 22,
                        color: '#f8fafc',
                        fontWeight: 800,
                        fontSize: 11.5,
                        backgroundColor: light ? '#1e293b' : '#0f172a',
                        padding: [2, 6]
                    },
                    itemStyle: {
                        borderColor: light ? '#ffffff' : '#0b0f19',
                        borderWidth: 1.5,
                        gapWidth: 2
                    },
                    levels: [
                        { itemStyle: { borderColor: light ? '#cbd5e1' : '#1e293b', borderWidth: 2, gapWidth: 3 } },
                        { itemStyle: { borderColor: light ? '#e2e8f0' : '#0f172a', borderWidth: 1, gapWidth: 1 } },
                        { nodeClick: false, itemStyle: { borderColor: light ? '#ffffff' : '#0b0f19', borderWidth: 1, gapWidth: 1 } }
                    ],
                    data: ecData
                }]
            };
            chart.setOption(option);
            chart.on('click', (params) => {
                const d = params && params.data;
                if (d && d.code) {
                    if (isThemeTab || d.isTheme) {
                        if (window.DajavataApp && typeof window.DajavataApp.openTheme === 'function') {
                            window.DajavataApp.openTheme(d.name);
                        }
                        return;
                    }
                    if (typeof window.openStockBriefingModal === 'function') {
                        window.openStockBriefingModal(d.stockObj || { code: d.code, name: d.name });
                    } else if (typeof window.openInDajavataScanner === 'function') {
                        window.openInDajavataScanner(d.code, d.name);
                    }
                }
            });
            const onRes = () => { if (_tmChartInst) try { _tmChartInst.resize(); } catch (e) {} };
            window.removeEventListener('resize', window._djTmEcResize);
            window._djTmEcResize = onRes;
            window.addEventListener('resize', onRes);
        }).catch(() => {});
    }

    // ------------------------------------------------------------------------
    // Unified Home Hydrator (called right after renderMainHomeDashboard)
    // ------------------------------------------------------------------------
    function bindHomeEChartsToggles(root) {
        const scope = root || document;
        // 1. RRG ECharts Toggle
        const rrgBtn = scope.querySelector('#mh-rrg-echarts-toggle');
        const rrgSvg = scope.querySelector('#mh-rrg-svg-scroll');
        const rrgEcBox = scope.querySelector('#mh-rrg-echarts-box');
        const rrgZoomBar = scope.querySelector('#mh-rrg-zoom-bar');
        if (rrgBtn && rrgSvg && rrgEcBox) {
            const syncRrgMode = () => {
                rrgBtn.classList.toggle('is-active', _rrgModeEcharts);
                rrgBtn.setAttribute('aria-pressed', _rrgModeEcharts ? 'true' : 'false');
                if (_rrgModeEcharts) {
                    rrgSvg.style.display = 'none';
                    if (rrgZoomBar) rrgZoomBar.style.display = 'none';
                    rrgEcBox.style.display = 'block';
                    renderRrgECharts(rrgEcBox);
                } else {
                    disposeRrgChart();
                    rrgEcBox.style.display = 'none';
                    rrgSvg.style.display = 'block';
                    if (rrgZoomBar) {
                        const fitBtn = scope.querySelector('#mh-rrg-fit-toggle');
                        const isFit = fitBtn && fitBtn.getAttribute('data-fit') === '1';
                        rrgZoomBar.style.display = isFit ? 'none' : 'flex';
                    }
                }
            };
            rrgBtn.addEventListener('click', () => {
                _rrgModeEcharts = !_rrgModeEcharts;
                syncRrgMode();
            });
            if (_rrgModeEcharts) syncRrgMode();
        } else {
            disposeRrgChart();
        }

        // 2. Treemap ECharts Toggle
        const tmBtn = scope.querySelector('#mh-tm-echarts-toggle');
        const tmDom = scope.querySelector('#mh-treemap-viewport');
        const tmEcBox = scope.querySelector('#mh-tm-echarts-box');
        if (tmBtn && tmDom && tmEcBox) {
            const syncTmMode = () => {
                tmBtn.classList.toggle('active', _tmModeEcharts);
                tmBtn.setAttribute('aria-pressed', _tmModeEcharts ? 'true' : 'false');
                if (_tmModeEcharts) {
                    tmDom.style.display = 'none';
                    tmEcBox.style.display = 'block';
                    renderTreemapECharts(tmEcBox);
                } else {
                    disposeTreemapChart();
                    tmEcBox.style.display = 'none';
                    tmDom.style.display = '';
                }
            };
            tmBtn.addEventListener('click', () => {
                _tmModeEcharts = !_tmModeEcharts;
                syncTmMode();
            });
            if (_tmModeEcharts) syncTmMode();
        } else {
            disposeTreemapChart();
        }
    }

    function bindThemeSyncObserver() {
        if (_themeObserverBound || !document.body || typeof MutationObserver === 'undefined') return;
        _themeObserverBound = true;
        let lastLight = isLight();
        let lastGlobal = document.body.classList.contains('global-colors-theme');
        let lastOled = document.body.classList.contains('oled-black-theme');
        let _rafThemeId = 0;
        const obs = new MutationObserver(() => {
            if (_rafThemeId) return;
            _rafThemeId = requestAnimationFrame(() => {
                _rafThemeId = 0;
                const nowLight = isLight();
                const nowGlobal = document.body.classList.contains('global-colors-theme');
                const nowOled = document.body.classList.contains('oled-black-theme');
                if (nowLight === lastLight && nowGlobal === lastGlobal && nowOled === lastOled) return;
                lastLight = nowLight;
                lastGlobal = nowGlobal;
                lastOled = nowOled;
                const homeRoot = document.getElementById('main-home-dashboard') || document;
                hydrateIndexSparklines(homeRoot);
                if (_rrgModeEcharts) {
                    const el = document.getElementById('mh-rrg-echarts-box');
                    if (el && el.style.display !== 'none') renderRrgECharts(el);
                }
                if (_tmModeEcharts) {
                    const el = document.getElementById('mh-tm-echarts-box');
                    if (el && el.style.display !== 'none') renderTreemapECharts(el);
                }
            });
        });
        obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    function hydrateHome(root) {
        const scope = root || document;
        hydrateLucideIcons(scope);
        hydrateIndexSparklines(scope);
        bindHomeEChartsToggles(scope);
        bindThemeSyncObserver();
    }

    window.DajavataVisualV157 = {
        VERSION: '1.1.0',
        ensureECharts,
        hydrateLucideIcons,
        hydrateIndexSparklines,
        renderTreemapECharts,
        hydrateHome,
        disposeAll: () => { destroyUplots(); disposeRrgChart(); disposeTreemapChart(); }
    };
})();
