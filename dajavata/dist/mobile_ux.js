/* ============================================================================
 * DAJAVATA MOBILE UX ENHANCER (ZERO-REGRESSION NON-INVASIVE WRAPPER)
 * - PC (> 768px) 화면/로직에 일체 영향을 주지 않고 모바일 UX만 보강합니다.
 * - 1) 모바일 하단 고정 퀵바 (홈 · 테마 · AI차트 · 퀀트 · 전체메뉴)
 * - 2) 모바일 상단바 로고 홈 이동 & 통합검색 퀵 버튼
 * - 3) AI 차트 스캐너 모바일 접이식 [종목 변경/검색] & [지표·구름대] 서랍
 * ============================================================================ */
(function () {
    'use strict';

    const MOBILE_BP = 768;
    const isMobileView = () => window.innerWidth <= MOBILE_BP;

    function triggerSidebarAction(selector) {
        const target = document.querySelector(selector);
        if (!target) return false;
        const link = target.querySelector('a');
        if (link) link.click();
        else target.click();
        return true;
    }

    function closeMobileSidebar() {
        if (typeof window.closeMobileSidebarDrawer === 'function') {
            window.closeMobileSidebarDrawer(false);
            if (document.body) document.body.style.overflow = '';
            return;
        }
        const sb = document.getElementById('sidebar');
        const ov = document.getElementById('sidebar-overlay');
        if (sb) sb.classList.remove('open');
        if (ov) {
            ov.classList.remove('visible');
            ov.classList.remove('active');
        }
        if (document.body) document.body.style.overflow = '';
    }

    function syncBottomNavActive() {
        const nav = document.getElementById('mobile-bottom-nav');
        if (!nav) return;

        const sidebar = document.getElementById('sidebar');
        const isSidebarOpen = !!(sidebar && sidebar.classList.contains('open'));

        const isVisible = (id) => {
            const el = document.getElementById(id);
            return !!(el && getComputedStyle(el).display !== 'none');
        };

        let activeKey = 'home';
        if (isSidebarOpen) {
            activeKey = 'menu';
        } else if (isVisible('chart-scanner-container')) {
            activeKey = 'scanner';
        } else if (isVisible('quant-hub-container')) {
            activeKey = 'quant';
        } else if (isVisible('default-view-container')) {
            const mainHome = document.getElementById('main-home-dashboard');
            const homeVisible = !!(mainHome && getComputedStyle(mainHome).display !== 'none');
            activeKey = homeVisible ? 'home' : 'themes';
        } else {
            // trader / pro / community 등 기타 메뉴 활성화 시 메뉴 탭 강조
            activeKey = 'menu';
        }

        nav.querySelectorAll('.mobile-bnav-btn').forEach((btn) => {
            const key = btn.getAttribute('data-bnav');
            const active = key === activeKey;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-current', active ? 'page' : 'false');
        });
    }

    function initMobileTopbarEnhancements() {
        // 1. 모바일 상단바 로고 터치 시 메인 홈으로 즉시 이동
        const mobileLogo = document.querySelector('.mobile-topbar .mobile-logo');
        if (mobileLogo && !mobileLogo.dataset.mobileHomeBound) {
            mobileLogo.dataset.mobileHomeBound = '1';
            mobileLogo.addEventListener('click', () => {
                closeMobileSidebar();
                triggerSidebarAction('#home-menu-list li[data-action="main-home"]');
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });
        }

        // 2. 모바일 상단바 통합검색 퀵 버튼 연결
        const mobileSearchBtn = document.getElementById('mobile-quick-search-btn');
        if (mobileSearchBtn && !mobileSearchBtn.dataset.bound) {
            mobileSearchBtn.dataset.bound = '1';
            mobileSearchBtn.addEventListener('click', () => {
                closeMobileSidebar();
                if (window.DajavataPro && typeof window.DajavataPro.openCommandPalette === 'function') {
                    window.DajavataPro.openCommandPalette();
                } else {
                    const hdrBtn = document.getElementById('pro-cmdk-header-btn');
                    if (hdrBtn) hdrBtn.click();
                }
            });
        }
    }

    function initBottomQuickNav() {
        const nav = document.getElementById('mobile-bottom-nav');
        if (!nav || nav.dataset.bound) return;
        nav.dataset.bound = '1';

        nav.addEventListener('click', (e) => {
            const btn = e.target.closest('.mobile-bnav-btn');
            if (!btn) return;
            const action = btn.getAttribute('data-bnav');

            if (action === 'menu') {
                const sb = document.getElementById('sidebar');
                if (sb && sb.classList.contains('open')) {
                    closeMobileSidebar();
                } else {
                    const toggleBtn = document.getElementById('menu-toggle-btn');
                    if (toggleBtn) toggleBtn.click();
                }
                setTimeout(syncBottomNavActive, 60);
                return;
            }

            closeMobileSidebar();
            if (action === 'home') {
                triggerSidebarAction('#home-menu-list li[data-action="main-home"]');
            } else if (action === 'themes') {
                triggerSidebarAction('#theme-menu-list li[data-action="all"]');
            } else if (action === 'scanner') {
                triggerSidebarAction('#scanner-menu-list li[data-action="chart-scanner"]');
            } else if (action === 'quant') {
                triggerSidebarAction('#quant-menu-list li[data-action="quant-rising"]');
            }

            window.scrollTo({ top: 0, behavior: 'smooth' });
            setTimeout(syncBottomNavActive, 100);
        });

        // 6개 메인 뷰 컨테이너 + 사이드바 변화 감지 -> 하단 퀵바 active 자동 동기화
        const watchIds = [
            'default-view-container',
            'main-home-dashboard',
            'chart-scanner-container',
            'quant-hub-container',
            'trader-workspace-container',
            'pro-workspace-container',
            'community-hub-container',
            'market-note-container',
            'news-wire-container',
            'formula-vault-container',
            'sidebar'
        ];
        const observer = new MutationObserver(() => {
            syncBottomNavActive();
            if (isMobileView()) {
                ensureScannerMobileDrawer();
            }
        });
        watchIds.forEach((id) => {
            const el = document.getElementById(id);
            if (el) {
                observer.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
            }
        });

        syncBottomNavActive();
    }

    function ensureScannerMobileDrawer() {
        const scannerRoot = document.getElementById('chart-scanner-container');
        if (!scannerRoot) return;
        const mainBody = scannerRoot.querySelector('#cs-main-body');
        if (!mainBody) return;

        // 이미 주입되어 있으면 스킵
        if (!scannerRoot.querySelector('#cs-mobile-drawer-bar')) {
            const bar = document.createElement('div');
            bar.id = 'cs-mobile-drawer-bar';
            bar.className = 'cs-mobile-drawer-bar';
            bar.innerHTML = `
                <button type="button" class="cs-mob-toggle-btn" id="cs-mob-btn-stocks" aria-expanded="false">
                    <i class="ph-bold ph-magnifying-glass"></i>
                    <span>종목 변경 · 검색</span>
                </button>
                <button type="button" class="cs-mob-toggle-btn" id="cs-mob-btn-indicators" aria-expanded="false">
                    <i class="ph-bold ph-sliders-horizontal"></i>
                    <span>지표 · 퀀트랩</span>
                </button>
            `;
            mainBody.parentNode.insertBefore(bar, mainBody);

            const btnStocks = bar.querySelector('#cs-mob-btn-stocks');
            const btnInd = bar.querySelector('#cs-mob-btn-indicators');
            const syncIndCount = () => {
                const st = (window.ChartQuantLab && typeof window.ChartQuantLab.getState === 'function')
                    ? window.ChartQuantLab.getState()
                    : null;
                const v1Cnt = st ? [
                    st.showVcp, st.showOneil, st.showStockbee, st.showScorecard,
                    st.showAutoFib, st.showVolSr, st.showSmc, st.showKlc,
                    st.showMtf, st.showAcp, st.showTop5, st.showClassic, st.showAvwap,
                    st.showMl, st.showCipher, st.showMdiv, st.showAtrend, st.showNw,
                ].filter(Boolean).length : 0;
                const v2Cnt = (window.ChartQuantLabV2 && typeof window.ChartQuantLabV2.getActiveKeys === 'function')
                    ? window.ChartQuantLabV2.getActiveKeys().length
                    : 0;
                const v3Cnt = (window.ChartQuantLabV3 && typeof window.ChartQuantLabV3.getActiveKeys === 'function')
                    ? window.ChartQuantLabV3.getActiveKeys().length
                    : 0;
                const cfCnt = (window.ChartFormulaVault && typeof window.ChartFormulaVault.getActiveFormulas === 'function')
                    ? window.ChartFormulaVault.getActiveFormulas().length
                    : 0;
                const activeCnt = v1Cnt + v2Cnt + v3Cnt + cfCnt;
                const sp = btnInd.querySelector('span');
                if (sp) sp.textContent = activeCnt > 0 ? `지표 · 퀀트랩 (${activeCnt})` : '지표 · 퀀트랩';
            };
            syncIndCount();
            if (!window._dajavataMobIndVaultBound) {
                window._dajavataMobIndVaultBound = true;
                window.addEventListener('dajavata:formula-vault-changed', () => setTimeout(syncIndCount, 30));
                window.addEventListener('dajavata:ql2-changed', () => setTimeout(syncIndCount, 30));
                window.addEventListener('dajavata:ql3-changed', () => setTimeout(syncIndCount, 30));
            }
            const legendBarWatch = scannerRoot.querySelector('.cs-chart-legend-bar');
            if (legendBarWatch && !legendBarWatch.dataset.mobCntBound) {
                legendBarWatch.dataset.mobCntBound = '1';
                legendBarWatch.addEventListener('change', () => setTimeout(syncIndCount, 40));
                legendBarWatch.addEventListener('click', () => setTimeout(syncIndCount, 60));
            }

            btnStocks.addEventListener('click', () => {
                const stockPanel = scannerRoot.querySelector('#cs-stock-panel');
                if (!stockPanel) return;
                const open = stockPanel.classList.toggle('mobile-open');
                btnStocks.classList.toggle('active', open);
                btnStocks.setAttribute('aria-expanded', open ? 'true' : 'false');
                if (open) {
                    const searchInput = stockPanel.querySelector('#cs-search-input');
                    if (searchInput) setTimeout(() => searchInput.focus(), 120);
                }
                setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
            });

            btnInd.addEventListener('click', () => {
                const legendBar = scannerRoot.querySelector('.cs-chart-legend-bar');
                if (!legendBar) return;
                const open = legendBar.classList.toggle('mobile-open');
                btnInd.classList.toggle('active', open);
                btnInd.setAttribute('aria-expanded', open ? 'true' : 'false');
                setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
            });

            // 모바일에서 종목 리스트 항목 터치 시 서랍 자동 닫고 차트 즉시 표시
            const stockList = scannerRoot.querySelector('#cs-stock-list');
            if (stockList && !stockList.dataset.mobileAutoClose) {
                stockList.dataset.mobileAutoClose = '1';
                stockList.addEventListener('click', (e) => {
                    if (!isMobileView()) return;
                    const item = e.target.closest('.cs-stock-item, [data-code]');
                    if (!item) return;
                    const stockPanel = scannerRoot.querySelector('#cs-stock-panel');
                    if (stockPanel && stockPanel.classList.contains('mobile-open')) {
                        stockPanel.classList.remove('mobile-open');
                        btnStocks.classList.remove('active');
                        btnStocks.setAttribute('aria-expanded', 'false');
                        setTimeout(() => {
                            window.dispatchEvent(new Event('resize'));
                            const hdr = scannerRoot.querySelector('#cs-stock-header');
                            if (hdr) hdr.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 160);
                    }
                });
            }
        }

        // 모바일 전용 원터치 차트 퀵 컨트롤 바 (확대/축소 · 맞춤 · 깔끔 차트 · 작도바 · 전체화면)
        const chartWrapper = scannerRoot.querySelector('#cs-chart-wrapper');
        if (chartWrapper && !scannerRoot.querySelector('#cs-mob-chart-controls')) {
            const ctrlBar = document.createElement('div');
            ctrlBar.id = 'cs-mob-chart-controls';
            ctrlBar.className = 'cs-mob-chart-controls';
            ctrlBar.innerHTML = `
                <button type="button" class="cs-mctrl-btn" data-mact="zoom-out" aria-label="차트 축소">－</button>
                <button type="button" class="cs-mctrl-btn" data-mact="zoom-in" aria-label="차트 확대">＋</button>
                <button type="button" class="cs-mctrl-btn" data-mact="fit">⟲ 맞춤</button>
                <button type="button" class="cs-mctrl-btn" data-mact="clean">👁️ 깔끔</button>
                <button type="button" class="cs-mctrl-btn" data-mact="drawbar">✏️ 작도</button>
                <button type="button" class="cs-mctrl-btn primary" data-mact="fullscreen" aria-expanded="false">⛶ 전체</button>
            `;
            chartWrapper.parentNode.insertBefore(ctrlBar, chartWrapper);

            // 전체화면 시 상단에 노출되는 플로팅 바 (chartWrapper 내부 최상단)
            if (!chartWrapper.querySelector('#cs-mob-fs-bar')) {
                const fsBar = document.createElement('div');
                fsBar.id = 'cs-mob-fs-bar';
                fsBar.className = 'cs-mob-fs-bar';
                fsBar.innerHTML = `
                    <span class="cs-mob-fs-title" id="cs-mob-fs-title">차트 전체화면</span>
                    <div class="cs-mob-fs-actions">
                        <button type="button" class="cs-mctrl-btn" data-mact="zoom-out" aria-label="차트 축소">－</button>
                        <button type="button" class="cs-mctrl-btn" data-mact="zoom-in" aria-label="차트 확대">＋</button>
                        <button type="button" class="cs-mctrl-btn" data-mact="fit" aria-label="차트 맞춤">⟲</button>
                        <button type="button" class="cs-mctrl-btn" data-mact="clean" aria-label="깔끔 차트 토글">👁️</button>
                        <button type="button" class="cs-mctrl-btn danger" data-mact="exit-fs">✕ 닫기</button>
                    </div>
                `;
                chartWrapper.insertBefore(fsBar, chartWrapper.firstChild);
            }

            const syncCleanButtons = (isClean) => {
                scannerRoot.querySelectorAll('[data-mact="clean"]').forEach((b) => {
                    b.classList.toggle('active', !!isClean);
                    b.setAttribute('aria-pressed', isClean ? 'true' : 'false');
                });
            };

            const updateFsTitle = () => {
                const titleEl = chartWrapper.querySelector('#cs-mob-fs-title');
                if (!titleEl) return;
                // [v234 B09] 블라인드 리플레이 중 모바일 전체화면 상단 바 종목명/가격 마스킹
                if (document.body && document.body.classList.contains('tv2-replay-blind')) {
                    titleEl.textContent = '🙈 블라인드 리플레이';
                    return;
                }
                const stockNameEl = scannerRoot.querySelector('.cs-sh-name');
                const stockPxEl = scannerRoot.querySelector('.cs-sh-price');
                if (stockNameEl) {
                    const nm = (stockNameEl.textContent || '').trim();
                    const px = stockPxEl ? (stockPxEl.textContent || '').trim() : '';
                    titleEl.textContent = (px ? `${nm} · ${px}` : nm || '차트 전체화면').slice(0, 30);
                }
            };
            if (!chartWrapper.dataset.mobBlindBound) {
                chartWrapper.dataset.mobBlindBound = '1';
                window.addEventListener('dajavata:blind-changed', updateFsTitle);
            }

            const stockHeaderEl = scannerRoot.querySelector('#cs-stock-header');
            if (stockHeaderEl && !stockHeaderEl.dataset.mobFsTitleWatched) {
                stockHeaderEl.dataset.mobFsTitleWatched = '1';
                new MutationObserver(() => updateFsTitle()).observe(stockHeaderEl, {
                    childList: true,
                    subtree: true,
                    characterData: true
                });
            }

            const setFullscreen = (on) => {
                const active = !!on;
                chartWrapper.classList.toggle('cs-mobile-fullscreen', active);
                if (document.body) {
                    document.body.classList.toggle('cs-mob-fs-lock', active);
                }
                updateFsTitle();
                const fsBtn = ctrlBar.querySelector('[data-mact="fullscreen"]');
                if (fsBtn) {
                    fsBtn.classList.toggle('active', active);
                    fsBtn.setAttribute('aria-expanded', active ? 'true' : 'false');
                }
                setTimeout(() => {
                    if (window.ChartScanner && typeof window.ChartScanner.resizeChart === 'function') {
                        window.ChartScanner.resizeChart();
                    }
                    window.dispatchEvent(new Event('resize'));
                }, 80);
            };

            const handleAction = (act, btnEl) => {
                const api = window.ChartScanner;
                if (act === 'zoom-in' && api && typeof api.zoomBy === 'function') {
                    api.zoomBy(0.68);
                } else if (act === 'zoom-out' && api && typeof api.zoomBy === 'function') {
                    api.zoomBy(1.42);
                } else if (act === 'fit' && api && typeof api.resetMobileFit === 'function') {
                    api.resetMobileFit();
                } else if (act === 'clean' && api && typeof api.toggleCleanView === 'function') {
                    const isClean = api.toggleCleanView();
                    syncCleanButtons(isClean);
                } else if (act === 'drawbar') {
                    const open = chartWrapper.classList.toggle('mobile-drawbar-open');
                    if (btnEl) btnEl.classList.toggle('active', open);
                    setTimeout(() => {
                        if (api && typeof api.resizeChart === 'function') api.resizeChart();
                        window.dispatchEvent(new Event('resize'));
                    }, 80);
                } else if (act === 'fullscreen') {
                    setFullscreen(!chartWrapper.classList.contains('cs-mobile-fullscreen'));
                } else if (act === 'exit-fs') {
                    setFullscreen(false);
                }
            };

            ctrlBar.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-mact]');
                if (btn) handleAction(btn.getAttribute('data-mact'), btn);
            });

            const fsBarEl = chartWrapper.querySelector('#cs-mob-fs-bar');
            if (fsBarEl) {
                fsBarEl.addEventListener('click', (e) => {
                    const btn = e.target.closest('[data-mact]');
                    if (btn) handleAction(btn.getAttribute('data-mact'), btn);
                });
            }

            if (!window._csMobFsEscBound) {
                window._csMobFsEscBound = true;
                document.addEventListener('keydown', (e) => {
                    if (e.key === 'Escape') {
                        const fsWrap = document.querySelector('#cs-chart-wrapper.cs-mobile-fullscreen');
                        if (fsWrap) {
                            fsWrap.classList.remove('cs-mobile-fullscreen');
                            if (document.body) document.body.classList.remove('cs-mob-fs-lock');
                            const fsBtn = document.querySelector('#cs-mob-chart-controls [data-mact="fullscreen"]');
                            if (fsBtn) {
                                fsBtn.classList.remove('active');
                                fsBtn.setAttribute('aria-expanded', 'false');
                            }
                            setTimeout(() => {
                                if (window.ChartScanner && typeof window.ChartScanner.resizeChart === 'function') {
                                    window.ChartScanner.resizeChart();
                                }
                                window.dispatchEvent(new Event('resize'));
                            }, 60);
                        }
                    }
                });
            }
        }
    }

    function watchScannerMount() {
        const scannerRoot = document.getElementById('chart-scanner-container');
        if (!scannerRoot) return;
        const obs = new MutationObserver(() => {
            ensureScannerMobileDrawer();
        });
        obs.observe(scannerRoot, { childList: true });
        ensureScannerMobileDrawer();
    }

    function boot() {
        initMobileTopbarEnhancements();
        initBottomQuickNav();
        watchScannerMount();

        window.addEventListener('popstate', () => {
            // [v138 P0-08] Release mobile fullscreen scroll lock on browser Back/Forward navigation
            if (document.body) document.body.classList.remove('cs-mob-fs-lock');
            const fsWrap = document.querySelector('#cs-chart-wrapper.cs-mobile-fullscreen');
            if (fsWrap) fsWrap.classList.remove('cs-mobile-fullscreen');
            const fsBtn = document.querySelector('#cs-mob-chart-controls [data-mact="fullscreen"]');
            if (fsBtn) {
                fsBtn.classList.remove('active');
                fsBtn.setAttribute('aria-expanded', 'false');
            }
            setTimeout(syncBottomNavActive, 120);
        });
        window.addEventListener('orientationchange', () => {
            setTimeout(() => {
                if (window.ChartScanner && typeof window.ChartScanner.resizeChart === 'function') {
                    window.ChartScanner.resizeChart();
                }
                window.dispatchEvent(new Event('resize'));
            }, 180);
        });
        window.addEventListener('resize', () => {
            const isTrueDesktop = Math.min(window.innerWidth, window.innerHeight) > MOBILE_BP;
            if (!isMobileView()) {
                // PC 해상도로 돌아오면 모바일 서랍 상태 안전 초기화
                const stockPanel = document.querySelector('#cs-stock-panel.mobile-open');
                const legendBar = document.querySelector('.cs-chart-legend-bar.mobile-open');
                if (stockPanel) stockPanel.classList.remove('mobile-open');
                if (legendBar) legendBar.classList.remove('mobile-open');
                const btnStocks = document.getElementById('cs-mob-btn-stocks');
                if (btnStocks) {
                    btnStocks.classList.remove('active');
                    btnStocks.setAttribute('aria-expanded', 'false');
                }
                const btnInd = document.getElementById('cs-mob-btn-indicators');
                if (btnInd) {
                    btnInd.classList.remove('active');
                    btnInd.setAttribute('aria-expanded', 'false');
                }
            }
            if (isTrueDesktop) {
                // 폰 가로 회전(min(w,h) <= 768)에서는 전체화면을 강제 종료하지 않음
                const fsWrap = document.querySelector('#cs-chart-wrapper.cs-mobile-fullscreen');
                if (fsWrap) {
                    fsWrap.classList.remove('cs-mobile-fullscreen');
                    if (document.body) document.body.classList.remove('cs-mob-fs-lock');
                    const fsBtn = document.querySelector('#cs-mob-chart-controls [data-mact="fullscreen"]');
                    if (fsBtn) {
                        fsBtn.classList.remove('active');
                        fsBtn.setAttribute('aria-expanded', 'false');
                    }
                }
            }
        });
    }

    // [v229 UP-3] Mobile 1-tap Display Quick Bar (Light/Dark · OLED Pure Black · Global Color Flip) inside mobile sidebar drawer
    function mountMobileSidebarUxBar() {
        const sb = document.getElementById('sidebar');
        if (!sb || document.getElementById('dj-mob-ux-bar')) return;
        const bar = document.createElement('div');
        bar.id = 'dj-mob-ux-bar';
        bar.style.display = 'none';
        bar.innerHTML = `
            <button type="button" class="dj-mob-ux-chip" id="dj-mob-ux-theme">☀️ 라이트</button>
            <button type="button" class="dj-mob-ux-chip" id="dj-mob-ux-oled">🖤 OLED</button>
            <button type="button" class="dj-mob-ux-chip" id="dj-mob-ux-flip">🌐 녹↑적↓</button>
        `;
        const hdr = sb.querySelector('.sidebar-header');
        if (hdr && hdr.nextSibling) sb.insertBefore(bar, hdr.nextSibling);
        else sb.insertBefore(bar, sb.firstChild);

        const syncBar = () => {
            const isL = document.body.classList.contains('light-theme');
            const isO = document.body.classList.contains('oled-black-theme') && !isL;
            const isG = document.body.classList.contains('global-colors-theme');
            const bT = document.getElementById('dj-mob-ux-theme');
            const bO = document.getElementById('dj-mob-ux-oled');
            const bG = document.getElementById('dj-mob-ux-flip');
            if (bT) bT.textContent = isL ? '🌙 다크' : '☀️ 라이트';
            if (bO) { bO.classList.toggle('is-on', isO); bO.setAttribute('aria-pressed', isO ? 'true' : 'false'); }
            if (bG) { bG.classList.toggle('is-on', isG); bG.setAttribute('aria-pressed', isG ? 'true' : 'false'); }
        };
        bar.querySelector('#dj-mob-ux-theme').addEventListener('click', () => {
            const orig = document.getElementById('footer-theme-toggle');
            if (orig) orig.click();
            setTimeout(syncBar, 30);
        });
        bar.querySelector('#dj-mob-ux-oled').addEventListener('click', () => {
            if (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.toggleOled === 'function') {
                window.DajavataWorkspaceUX.toggleOled();
            }
            setTimeout(syncBar, 30);
        });
        bar.querySelector('#dj-mob-ux-flip').addEventListener('click', () => {
            if (window.DajavataWorkspaceUX && typeof window.DajavataWorkspaceUX.toggleGlobalColors === 'function') {
                window.DajavataWorkspaceUX.toggleGlobalColors();
            }
            setTimeout(syncBar, 30);
        });
        syncBar();
        new MutationObserver(syncBar).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => { boot(); mountMobileSidebarUxBar(); });
    } else {
        boot();
        mountMobileSidebarUxBar();
    }
})();
