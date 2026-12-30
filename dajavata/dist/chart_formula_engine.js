/* ============================================================================
 * DAJAVATA Custom Formula Engine (chart_formula_engine.js) — v1.0.0
 * Zero-eval safe Tokenizer + Recursive-Descent AST Parser + Vectorized Series
 * Executor supporting Kiwoom HTS (영웅문 수식관리자) syntax + TradingView Pine
 * Core aliases, User Functions, Execution Budget Guard & Memoization Cache.
 * ============================================================================ */
(function () {
    'use strict';

    const MAX_AST_NODES = 2200;
    const MAX_CALL_DEPTH = 8;
    const MAX_EVAL_STEPS = 450000;
    const MAX_CACHE_ENTRIES = 160;

    // ------------------------------------------------------------------------
    // 1. Function Documentation Catalog (for in-editor 함수설명 panel)
    // ------------------------------------------------------------------------
    const FUNCTION_DOCS = [
        { cat: '기본 시계열', sig: 'O, H, L, C, V, amount', desc: '시가·고가·저가·종가·거래량·거래대금(백만원) (소문자 및 Open/Close 등 지원)' },
        { cat: '기본 시계열', sig: 'C(n) 또는 close[n]', desc: 'n봉 전 과거값 참조 (예: C(1) = 직전 봉 종가)' },
        { cat: '기본 시계열', sig: 'date, time, Today', desc: '봉 일자(YYYYMMDD), 봉 시각(HHMMSS), 오늘 날짜 (예: date != date(1))' },
        { cat: '기본 시계열', sig: 'M, TP, PreDayOpen/High/Low/Close', desc: '중심가 (H+L)/2, 대표가 (H+L+C)/3, 전일 시·고·저·종가' },
        { cat: '이동평균', sig: 'ma(src, n, m) / avg(src, n, m) / 평균', desc: '단순이동평균 (3번째 인자 m=m봉 전 값, 별칭: sma, ta.sma)' },
        { cat: '이동평균', sig: 'eavg(src, n, m) / ema / 지수평균', desc: '지수이동평균 (3번째 인자 m 지원, 별칭: ta.ema)' },
        { cat: '이동평균', sig: 'wavg(src, n, m) / wma / 가중평균', desc: '가중이동평균 (3번째 인자 m 지원, 별칭: ta.wma)' },
        { cat: '이동평균', sig: 'rma(src, n) / wilder(src, n)', desc: 'Wilder 평활 이동평균 (별칭: ta.rma)' },
        { cat: '이동평균', sig: 'dema(src, n), tema(src, n), hma(src, n)', desc: '이중/삼중 지수이동평균 및 Hull 이동평균' },
        { cat: '이동평균', sig: 't3(src, n, v), vidya(src, n)', desc: 'Tillson T3 저지연 이평 / CMO 변동성 적응형 VIDYA' },
        { cat: '이동평균', sig: 'vwma(src, n), kama(src, n)', desc: '거래량 가중 이동평균 / Kaufman 적응형 이동평균' },
        { cat: '모멘텀', sig: 'rsi(n) 또는 rsi(src, n)', desc: 'Wilder RSI (키움 1인자·파인 2인자 모두 지원, 별칭: ta.rsi)' },
        { cat: '모멘텀', sig: 'macd(s, l), signal(s, l, sig)', desc: 'MACD선 및 MACD 시그널선 (eavg(MACD, sig))' },
        { cat: '모멘텀', sig: 'cci(n), mfi(n), roc(src, n), mom(src, n)', desc: 'CCI · 자금흐름지수 MFI · 변화율 ROC · 모멘텀' },
        { cat: '모멘텀', sig: 'stochasticsFast(n), stochasticsSlow(n, m), stochRsi(r, s)', desc: '스토캐스틱 Fast/Slow %K·%D 및 StochRSI' },
        { cat: '모멘텀', sig: 'williamsR(n), cmo(src, n), dpo(src, n), trix(src, n)', desc: 'Williams %R · Chande Momentum · DPO · TRIX' },
        { cat: '모멘텀', sig: 'disparity(n), psycho(n), rmi(n, m)', desc: '이격도(%) · 투자심리도(0~100) · 상대모멘텀지수 RMI' },
        { cat: '변동성·추세', sig: 'atr(n), tr(), rvi(n)', desc: '평균진폭 ATR(Wilder) · True Range · 상대변동성지수 RVI' },
        { cat: '변동성·추세', sig: 'stdev(src, n, m) / 표준편차', desc: '표준편차 (3번째 인자 m 지원, 별칭: std, ta.stdev)' },
        { cat: '변동성·추세', sig: 'lrl(n), lrs(n), stdError(src, n)', desc: '선형회귀선 LRL(LinearRegressionValue) · 회귀 기울기 LRS(LinearRegressionSlope) · 표준오차' },
        { cat: '변동성·추세', sig: 'bbandsUp(n, k) / bbandsDown(n, k) / bbandsC(n)', desc: '볼린저밴드 상단·하단·중심선 (src 지정 3인자 지원)' },
        { cat: '변동성·추세', sig: 'envelopeUp(n, pct) / envelopeDown(n, pct)', desc: '엔벨로프 상·하단 채널 (MA ± pct%)' },
        { cat: '변동성·추세', sig: 'keltnerUp(n, k) / keltnerDown(n, k)', desc: '켈트너 채널 상단·하단 (EMA ± k*ATR)' },
        { cat: '변동성·추세', sig: 'adx(n), diplus(n), diminus(n)', desc: '방향성 지표 ADX · +DI · -DI' },
        { cat: '변동성·추세', sig: 'supertrend(n, mult), sar(step, max)', desc: '슈퍼트렌드 추세선 · Parabolic SAR' },
        { cat: '거래량·자금', sig: 'OBV / obv(), vwap(), AD / ad(), wad(), pvt()', desc: '누적 거래량 OBV · VWAP · A/D · 래리 윌리엄스 WAD() · 등락률 거래량 PVT()' },
        { cat: '거래량·자금', sig: 'sessionVwap(mult)', desc: '분봉 일별/일봉 월별 자동 리셋 세션 VWAP (mult=0 중심, ±1/±2 표준편차 밴드)' },
        { cat: '트레이딩뷰 퀀트', sig: 'zlema(src, n), varma(src, n), ott(src, n, pct)', desc: '초저지연 ZLEMA · 변동성 적응 VAR · 노이즈 차단 추적손절 OTT' },
        { cat: '트레이딩뷰 퀀트', sig: 'rangeFilter(src, n, mult), mama(f, s), fama(f, s)', desc: '횡보 침묵 계단식 필터(DW) · 힐베르트 위상 적응 MAMA/FAMA' },
        { cat: '트레이딩뷰 퀀트', sig: 'crsi(r, st, rk), stc(f, s, cyc), kvo(f, s)', desc: '단기 평균회귀 CRSI · 초고속 사이클 STC · 기관 자금력 KVO' },
        { cat: '트레이딩뷰 퀀트', sig: 'halfTrend(amp, dev), predRange(n, mult, lvl)', desc: '진폭 래칫 평탄 추세 HalfTrend · 비리페인팅 구조 레인지 선반' },
        { cat: '거래량·자금', sig: 'vr(n), cmf(n), cho(s, l), forceIndex(n), eom(n)', desc: '거래량비율 VR · 차이킨 CMF/CHO · 엘더 ForceIndex · EOM' },
        { cat: '캔들 패턴', sig: 'WhiteLine, BlackLine, Doji, LongCandle, Marubozu', desc: '양봉·음봉·도지·장대봉·마루보즈 (과거 참조 BlackLine(1) 지원)' },
        { cat: '캔들 패턴', sig: 'Body, UpShadow, DownShadow, Height', desc: '몸통·윗꼬리·아랫꼬리·전체 길이 (예: DownShadow > Body * 2)' },
        { cat: '캔들 패턴', sig: 'Engulfing, Harami', desc: '장악형 · 잉태형 패턴 (예: BlackLine(1) and WhiteLine and Engulfing)' },
        { cat: '시계열·이벤트', sig: 'highest(src, n, m) / 최고값, lowest(src, n, m) / 최저값', desc: '최근 n봉 최고·최저값 (3번째 인자 m봉 전 지원)' },
        { cat: '시계열·이벤트', sig: 'sum(src, n, m) / 합계, cum(src)', desc: '최근 n봉 합계(m봉 전 지원) / 전체 누적합' },
        { cat: '시계열·이벤트', sig: 'crossup(a, b) / crossdown(a, b)', desc: '상향 돌파 / 하향 돌파 (별칭: ta.crossover, ta.crossunder)' },
        { cat: '시계열·이벤트', sig: 'valueWhen(nth, cond, src)', desc: 'cond가 참이었던 최근 nth번째(1=가장 최근) 시점의 src 값' },
        { cat: '시계열·이벤트', sig: 'barsSince(cond)', desc: '마지막으로 cond가 참이었던 이후 경과 봉 수' },
        { cat: '시계열·이벤트', sig: 'highestSince(nth, cond, src) / lowestSince(...)', desc: '최근 nth번째 cond 발생 이후의 최고값 / 최저값' },
        { cat: '시계열·이벤트', sig: 'shift(src, n) / ref(src, n)', desc: '과거(+n) 또는 미래(-n, 경고표시) 봉 이동' },
        { cat: '시계열·이벤트', sig: 'rising(src, n), falling(src, n), countIf(cond, n), countSince(reset, cond)', desc: 'n봉 연속 상승/하락, 최근 n봉 중 참 횟수, reset 이후 cond 발생 횟수' },
        { cat: '조건·수학', sig: 'if(cond, a, b) / 만일(cond, a, b) 또는 cond ? a : b', desc: '조건이 참이면 a, 거짓이면 b 반환 (별칭: iff, 만일)' },
        { cat: '조건·수학', sig: 'abs, max, min, sqrt, pow, log, exp, round, nz, na, clamp', desc: '표준 수학 함수 · NaN 대체 nz(x, 0) · 빈 값 na()' }
    ];

    // ------------------------------------------------------------------------
    // 2. Tokenizer (Lexer) — tracks line & column for precise error feedback
    // ------------------------------------------------------------------------
    const KEYWORDS = new Set(['and', 'or', 'not', 'true', 'false']);

    function isIdentStart(ch) {
        if (!ch) return false;
        const code = ch.charCodeAt(0);
        return (
            (code >= 65 && code <= 90) ||
            (code >= 97 && code <= 122) ||
            ch === '_' ||
            (code >= 0xAC00 && code <= 0xD7A3) ||
            (code >= 0x3131 && code <= 0x318E)
        );
    }

    function isIdentPart(ch) {
        if (!ch) return false;
        const code = ch.charCodeAt(0);
        return isIdentStart(ch) || (code >= 48 && code <= 57) || ch === '.';
    }

    function tokenize(src) {
        const s = String(src || '');
        const tokens = [];
        let i = 0;
        let line = 1;
        let col = 1;
        const n = s.length;

        while (i < n) {
            const ch = s[i];

            // Whitespace
            if (ch === ' ' || ch === '\t' || ch === '\r') {
                i++;
                col++;
                continue;
            }
            if (ch === '\n') {
                i++;
                line++;
                col = 1;
                continue;
            }

            // Line comment //
            if (ch === '/' && s[i + 1] === '/') {
                while (i < n && s[i] !== '\n') { i++; col++; }
                continue;
            }
            // Block comment /* ... */
            if (ch === '/' && s[i + 1] === '*') {
                const startLine = line;
                i += 2; col += 2;
                let closed = false;
                while (i < n) {
                    if (s[i] === '*' && s[i + 1] === '/') {
                        i += 2; col += 2; closed = true; break;
                    }
                    if (s[i] === '\n') { line++; col = 1; i++; }
                    else { i++; col++; }
                }
                if (!closed) {
                    throw makeSyntaxError(`주석(/* ... */)이 닫히지 않았습니다.`, startLine, 1);
                }
                continue;
            }

            const startCol = col;

            // Number literal (supports decimals and scientific notation e.g. 1e-3, 2.5E+4)
            if ((ch >= '0' && ch <= '9') || (ch === '.' && s[i + 1] >= '0' && s[i + 1] <= '9')) {
                let numStr = '';
                let hasDot = false;
                while (i < n && ((s[i] >= '0' && s[i] <= '9') || (!hasDot && s[i] === '.'))) {
                    if (s[i] === '.') hasDot = true;
                    numStr += s[i];
                    i++; col++;
                }
                if (i < n && (s[i] === 'e' || s[i] === 'E')) {
                    const nextCh = s[i + 1];
                    const next2 = s[i + 2];
                    const hasExpDigits = (nextCh >= '0' && nextCh <= '9') ||
                        ((nextCh === '+' || nextCh === '-') && next2 >= '0' && next2 <= '9');
                    if (hasExpDigits) {
                        numStr += s[i]; i++; col++;
                        if (s[i] === '+' || s[i] === '-') { numStr += s[i]; i++; col++; }
                        while (i < n && s[i] >= '0' && s[i] <= '9') {
                            numStr += s[i]; i++; col++;
                        }
                    }
                }
                const val = Number(numStr);
                if (!Number.isFinite(val)) {
                    throw makeSyntaxError(`올바르지 않은 숫자 '${numStr}'입니다.`, line, startCol);
                }
                tokens.push({ type: 'NUM', value: val, line, col: startCol });
                continue;
            }

            // Identifier / Keyword
            if (isIdentStart(ch)) {
                let id = '';
                while (i < n && isIdentPart(s[i])) {
                    id += s[i];
                    i++; col++;
                }
                const low = id.toLowerCase();
                if (KEYWORDS.has(low)) {
                    if (low === 'true' || low === 'false') {
                        tokens.push({ type: 'NUM', value: low === 'true' ? 1 : 0, line, col: startCol });
                    } else {
                        tokens.push({ type: 'OP', value: low, line, col: startCol });
                    }
                } else {
                    tokens.push({ type: 'IDENT', value: id, line, col: startCol });
                }
                continue;
            }

            // Two-character operators
            const two = s.slice(i, i + 2);
            if (two === '=>' || two === '=<') {
                throw makeSyntaxError(`비교 연산자 순서 오류('${two}'): '${two === '=>' ? '>=' : '<='}' 형태로 입력해 주세요.`, line, startCol);
            }
            if (two === ':=' || two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||' || two === '<>') {
                const normOp = two === '&&' ? 'and' : (two === '||' ? 'or' : (two === '<>' ? '!=' : two));
                tokens.push({ type: 'OP', value: normOp, line, col: startCol });
                i += 2; col += 2;
                continue;
            }
            if (ch === '&' || ch === '|') {
                throw makeSyntaxError(`논리 연산자 '${ch}'는 두 글자('${ch}${ch}' 또는 '${ch === '&' ? 'and' : 'or'}')로 입력해 주세요.`, line, startCol);
            }

            // Single-character operators & punctuation
            if ('+-*/%<>=!?'.includes(ch)) {
                const normOp = ch === '!' ? 'not' : ch;
                tokens.push({ type: 'OP', value: normOp, line, col: startCol });
                i++; col++;
                continue;
            }
            if ('()[],;:'.includes(ch)) {
                tokens.push({ type: 'PUNC', value: ch, line, col: startCol });
                i++; col++;
                continue;
            }

            throw makeSyntaxError(`인식할 수 없는 문자 '${ch}'입니다.`, line, startCol);
        }

        tokens.push({ type: 'EOF', value: '', line, col });
        return tokens;
    }

    function makeSyntaxError(msg, line, col) {
        const err = new Error(line ? `${line}번째 줄: ${msg}` : msg);
        err.line = line || 1;
        err.col = col || 1;
        return err;
    }

    // ------------------------------------------------------------------------
    // 3. Recursive-Descent AST Parser
    // ------------------------------------------------------------------------
    function parse(tokens) {
        let pos = 0;
        let nodeCount = 0;

        function bumpNode() {
            nodeCount++;
            if (nodeCount > MAX_AST_NODES) {
                throw makeSyntaxError(`수식이 너무 복잡합니다 (최대 ${MAX_AST_NODES}개 노드 초과).`, peek().line, peek().col);
            }
        }

        function peek(offset = 0) {
            return tokens[Math.min(pos + offset, tokens.length - 1)];
        }

        function consume() {
            const t = peek();
            if (pos < tokens.length - 1) pos++;
            return t;
        }

        function match(type, value) {
            const t = peek();
            if (t.type === type && (value === undefined || t.value === value)) {
                consume();
                return t;
            }
            return null;
        }

        function expect(type, value, label) {
            const t = peek();
            if (t.type === type && (value === undefined || t.value === value)) {
                return consume();
            }
            throw makeSyntaxError(`'${label || value}' 위치가 올바르지 않습니다 (발견: '${t.value || '끝'}').`, t.line, t.col);
        }

        function parseProgram() {
            const stmts = [];
            while (peek().type !== 'EOF') {
                while (match('PUNC', ';')) { /* skip empty statements */ }
                if (peek().type === 'EOF') break;
                stmts.push(parseStatement());
                if (peek().type !== 'EOF') {
                    // Allow semicolon separator or implicit newline statement boundary
                    if (!match('PUNC', ';')) {
                        // Only allow implicit break when next token starts a new line
                        const prev = tokens[Math.max(0, pos - 1)];
                        const next = peek();
                        if (!prev || next.line <= prev.line) {
                            throw makeSyntaxError(`문장 끝에 세미콜론(;)이 필요합니다 (발견: '${next.value}').`, next.line, next.col);
                        }
                    }
                }
            }
            return { type: 'Program', body: stmts };
        }

        function parseStatement() {
            const t0 = peek(0);
            const t1 = peek(1);
            if (t0.type === 'IDENT' && t1.type === 'OP' && (t1.value === '=' || t1.value === ':=')) {
                consume(); // ident
                consume(); // = or :=
                const expr = parseExpr();
                bumpNode();
                return { type: 'Assign', name: t0.value, value: expr, line: t0.line };
            }
            return parseExpr();
        }

        function parseExpr() {
            return parseTernary();
        }

        function parseTernary() {
            let cond = parseOr();
            if (match('OP', '?')) {
                const whenTrue = parseExpr();
                expect('PUNC', ':', ':');
                const whenFalse = parseExpr();
                bumpNode();
                return { type: 'Call', name: 'if', args: [cond, whenTrue, whenFalse], line: cond.line };
            }
            return cond;
        }

        function parseOr() {
            let left = parseAnd();
            while (match('OP', 'or')) {
                const right = parseAnd();
                bumpNode();
                left = { type: 'Binary', op: 'or', left, right, line: left.line };
            }
            return left;
        }

        function parseAnd() {
            let left = parseEquality();
            while (match('OP', 'and')) {
                const right = parseEquality();
                bumpNode();
                left = { type: 'Binary', op: 'and', left, right, line: left.line };
            }
            return left;
        }

        function parseEquality() {
            let left = parseRelational();
            while (true) {
                const op = match('OP', '==') || match('OP', '!=');
                if (!op) break;
                const right = parseRelational();
                bumpNode();
                left = { type: 'Binary', op: op.value, left, right, line: op.line };
            }
            return left;
        }

        function parseRelational() {
            let left = parseAdd();
            while (true) {
                const op = match('OP', '<') || match('OP', '<=') || match('OP', '>') || match('OP', '>=');
                if (!op) break;
                const right = parseAdd();
                bumpNode();
                left = { type: 'Binary', op: op.value, left, right, line: op.line };
            }
            return left;
        }

        function parseAdd() {
            let left = parseMul();
            while (true) {
                const op = match('OP', '+') || match('OP', '-');
                if (!op) break;
                const right = parseMul();
                bumpNode();
                left = { type: 'Binary', op: op.value, left, right, line: op.line };
            }
            return left;
        }

        function parseMul() {
            let left = parseUnary();
            while (true) {
                const op = match('OP', '*') || match('OP', '/') || match('OP', '%');
                if (!op) break;
                const right = parseUnary();
                bumpNode();
                left = { type: 'Binary', op: op.value, left, right, line: op.line };
            }
            return left;
        }

        function parseUnary() {
            const op = match('OP', '-') || match('OP', '+') || match('OP', 'not');
            if (op) {
                const arg = parseUnary();
                bumpNode();
                return { type: 'Unary', op: op.value, arg, line: op.line };
            }
            return parsePostfix();
        }

        function parsePostfix() {
            let node = parsePrimary();
            while (match('PUNC', '[')) {
                const idx = parseExpr();
                expect('PUNC', ']', ']');
                bumpNode();
                node = { type: 'Index', target: node, offset: idx, line: node.line };
            }
            return node;
        }

        function parsePrimary() {
            const t = peek();
            if (t.type === 'NUM') {
                consume();
                bumpNode();
                return { type: 'Number', value: t.value, line: t.line };
            }
            if (t.type === 'IDENT') {
                consume();
                if (match('PUNC', '(')) {
                    const args = [];
                    if (peek().type !== 'PUNC' || peek().value !== ')') {
                        do {
                            args.push(parseExpr());
                        } while (match('PUNC', ','));
                    }
                    expect('PUNC', ')', ')');
                    bumpNode();
                    return { type: 'Call', name: t.value, args, line: t.line };
                }
                bumpNode();
                return { type: 'Ident', name: t.value, line: t.line };
            }
            if (match('PUNC', '(')) {
                const expr = parseExpr();
                expect('PUNC', ')', ')');
                return expr;
            }
            throw makeSyntaxError(`예상치 못한 토큰 '${t.value || '수식 끝'}'입니다.`, t.line, t.col);
        }

        return parseProgram();
    }

    // ------------------------------------------------------------------------
    // 4. Vectorized Technical Analysis Primitives (Float64Array)
    // ------------------------------------------------------------------------
    function isSeries(v) {
        return v instanceof Float64Array;
    }

    function toSeries(v, len) {
        if (v instanceof Float64Array) return v;
        const out = new Float64Array(len);
        const num = Number.isFinite(v) ? v : NaN;
        out.fill(num);
        return out;
    }

    let _activeEvalCtx = null;

    function toScalar(v, fallback = 0) {
        if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
        if (v instanceof Float64Array) {
            let lastVal = fallback;
            let found = false;
            let varies = false;
            for (let i = v.length - 1; i >= 0; i--) {
                if (Number.isFinite(v[i])) {
                    if (!found) {
                        lastVal = v[i];
                        found = true;
                    } else if (v[i] !== lastVal) {
                        varies = true;
                        break;
                    }
                }
            }
            if (found && varies && _activeEvalCtx) {
                // [v135 P0-03] Collapsing a time-varying series to its final bar leaks future information
                _activeEvalCtx.hasLookahead = true;
            }
            return found ? lastVal : fallback;
        }
        return fallback;
    }

    function clampPeriod(v, minVal = 1, maxVal = 1000) {
        const p = Math.round(toScalar(v, minVal));
        if (!Number.isFinite(p) || p < minVal) return minVal;
        return Math.min(maxVal, p);
    }

    function calcSma(src, period) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const p = clampPeriod(period, 1, 1000);
        let sum = 0;
        let valid = 0;
        for (let i = 0; i < n; i++) {
            const x = src[i];
            if (Number.isFinite(x)) { sum += x; valid++; }
            if (i >= p) {
                const old = src[i - p];
                if (Number.isFinite(old)) { sum -= old; valid--; }
            }
            if (i >= p - 1 && valid === p) {
                out[i] = sum / p;
            }
        }
        return out;
    }

    function calcEma(src, period) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const p = clampPeriod(period, 1, 1000);
        const k = 2 / (p + 1);
        let prev = NaN;
        let seedSum = 0;
        let seedCnt = 0;
        for (let i = 0; i < n; i++) {
            const x = src[i];
            if (!Number.isFinite(x)) continue;
            if (!Number.isFinite(prev)) {
                seedSum += x;
                seedCnt++;
                if (seedCnt === p) {
                    prev = seedSum / p;
                    out[i] = prev;
                }
            } else {
                prev = x * k + prev * (1 - k);
                out[i] = prev;
            }
        }
        return out;
    }

    function calcWma(src, period) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const p = clampPeriod(period, 1, 500);
        const denom = (p * (p + 1)) / 2;
        if (p === 1) {
            for (let i = 0; i < n; i++) if (Number.isFinite(src[i])) out[i] = src[i];
            return out;
        }
        // [v216 Q6] O(N) sliding recurrence with periodic/NaN exact recalc (20-50x faster on 10Y)
        let sum = 0, wSum = 0, validRun = 0, sinceRecalc = 0;
        for (let i = 0; i < n; i++) {
            const x = src[i];
            if (!Number.isFinite(x)) {
                sum = 0; wSum = 0; validRun = 0; sinceRecalc = 0;
                continue;
            }
            validRun++;
            if (validRun < p) {
                sum += x;
                wSum += x * validRun;
            } else if (validRun === p || sinceRecalc >= 128) {
                sum = 0; wSum = 0;
                for (let j = 0; j < p; j++) {
                    const v = src[i - j];
                    sum += v;
                    wSum += v * (p - j);
                }
                sinceRecalc = 0;
                out[i] = wSum / denom;
            } else {
                const old = src[i - p];
                wSum = wSum + p * x - sum;
                sum = sum + x - old;
                sinceRecalc++;
                out[i] = wSum / denom;
            }
        }
        return out;
    }

    function calcRma(src, period) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const p = clampPeriod(period, 1, 1000);
        let prev = NaN;
        let sum = 0;
        let cnt = 0;
        for (let i = 0; i < n; i++) {
            const x = src[i];
            if (!Number.isFinite(x)) continue;
            if (!Number.isFinite(prev)) {
                sum += x;
                cnt++;
                if (cnt === p) {
                    prev = sum / p;
                    out[i] = prev;
                }
            } else {
                prev = (prev * (p - 1) + x) / p;
                out[i] = prev;
            }
        }
        return out;
    }

    function calcStdev(src, period) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const p = clampPeriod(period, 2, 1000);
        // [v216 Q6] O(N) shifted sliding variance with periodic exact recalc (numerically stable + 20x faster on 10Y)
        let base = 0, s1 = 0, s2 = 0, validRun = 0, sinceRecalc = 0;
        for (let i = 0; i < n; i++) {
            const x = src[i];
            if (!Number.isFinite(x)) {
                s1 = 0; s2 = 0; validRun = 0; sinceRecalc = 0;
                continue;
            }
            if (validRun === 0) base = x;
            const dx = x - base;
            validRun++;
            if (validRun < p) {
                s1 += dx;
                s2 += dx * dx;
            } else if (validRun === p || sinceRecalc >= 128) {
                base = src[i - p + 1];
                s1 = 0; s2 = 0;
                for (let j = 0; j < p; j++) {
                    const d = src[i - j] - base;
                    s1 += d;
                    s2 += d * d;
                }
                sinceRecalc = 0;
                const mean = s1 / p;
                const v = (s2 / p) - mean * mean;
                out[i] = v > 0 ? Math.sqrt(v) : 0;
            } else {
                const oldD = src[i - p] - base;
                s1 += dx - oldD;
                s2 += dx * dx - oldD * oldD;
                sinceRecalc++;
                const mean = s1 / p;
                const v = (s2 / p) - mean * mean;
                out[i] = v > 0 ? Math.sqrt(v) : 0;
            }
        }
        return out;
    }

    function calcRsi(src, period) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const p = clampPeriod(period, 2, 500);
        const gains = new Float64Array(n);
        const losses = new Float64Array(n);
        gains.fill(NaN);
        losses.fill(NaN);
        for (let i = 1; i < n; i++) {
            const a = src[i], b = src[i - 1];
            if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
            const d = a - b;
            gains[i] = d > 0 ? d : 0;
            losses[i] = d < 0 ? -d : 0;
        }
        const avgG = calcRma(gains, p);
        const avgL = calcRma(losses, p);
        for (let i = 0; i < n; i++) {
            const g = avgG[i], l = avgL[i];
            if (!Number.isFinite(g) || !Number.isFinite(l)) continue;
            if (g === 0 && l === 0) out[i] = 50;
            else if (l === 0) out[i] = 100;
            else out[i] = 100 - 100 / (1 + g / l);
        }
        return out;
    }

    function calcTrueRange(H, L, C) {
        const n = C.length;
        const tr = new Float64Array(n);
        tr[0] = H[0] - L[0];
        for (let i = 1; i < n; i++) {
            const hl = H[i] - L[i];
            const hc = Math.abs(H[i] - C[i - 1]);
            const lc = Math.abs(L[i] - C[i - 1]);
            tr[i] = Math.max(hl, hc, lc);
        }
        return tr;
    }

    function calcHighest(src, period) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const p = clampPeriod(period, 1, 1000);
        // [v216 Q6] O(N) monotonic deque for highest(src, p) (bit-identical, 30-80x faster on 10Y)
        const dq = new Int32Array(n);
        let head = 0, tail = 0, validCnt = 0;
        for (let i = 0; i < n; i++) {
            const v = src[i];
            if (Number.isFinite(v)) {
                validCnt++;
                while (tail > head && src[dq[tail - 1]] <= v) tail--;
                dq[tail++] = i;
            }
            const winStart = i - p + 1;
            if (i >= p && Number.isFinite(src[i - p])) validCnt--;
            while (tail > head && dq[head] < winStart) head++;
            if (i >= p - 1 && validCnt >= p && tail > head) out[i] = src[dq[head]];
        }
        return out;
    }

    function calcLowest(src, period) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const p = clampPeriod(period, 1, 1000);
        // [v216 Q6 / v232 P3-4] O(N) monotonic deque with full p-sample finite warmup
        const dq = new Int32Array(n);
        let head = 0, tail = 0, validCnt = 0;
        for (let i = 0; i < n; i++) {
            const v = src[i];
            if (Number.isFinite(v)) {
                validCnt++;
                while (tail > head && src[dq[tail - 1]] >= v) tail--;
                dq[tail++] = i;
            }
            const winStart = i - p + 1;
            if (i >= p && Number.isFinite(src[i - p])) validCnt--;
            while (tail > head && dq[head] < winStart) head++;
            if (i >= p - 1 && validCnt >= p && tail > head) out[i] = src[dq[head]];
        }
        return out;
    }

    function calcSum(src, period) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const p = clampPeriod(period, 1, 1000);
        let s = 0, valid = 0;
        for (let i = 0; i < n; i++) {
            const x = src[i];
            if (Number.isFinite(x)) { s += x; valid++; }
            if (i >= p) {
                const old = src[i - p];
                if (Number.isFinite(old)) { s -= old; valid--; }
            }
            if (i >= p - 1 && valid === p) out[i] = s;
        }
        return out;
    }

    function calcShift(src, offset) {
        const n = src.length;
        const out = new Float64Array(n);
        out.fill(NaN);
        const off = Math.round(toScalar(offset, 0));
        for (let i = 0; i < n; i++) {
            const srcIdx = i - off;
            if (srcIdx >= 0 && srcIdx < n) out[i] = src[srcIdx];
        }
        return out;
    }

    function calcAdxBundle(H, L, C, period) {
        const n = C.length;
        const p = clampPeriod(period, 2, 200);
        const plusDM = new Float64Array(n);
        const minusDM = new Float64Array(n);
        for (let i = 1; i < n; i++) {
            const up = H[i] - H[i - 1];
            const dn = L[i - 1] - L[i];
            plusDM[i] = (up > dn && up > 0) ? up : 0;
            minusDM[i] = (dn > up && dn > 0) ? dn : 0;
        }
        const tr = calcTrueRange(H, L, C);
        const atr = calcRma(tr, p);
        const smP = calcRma(plusDM, p);
        const smM = calcRma(minusDM, p);
        const pdi = new Float64Array(n).fill(NaN);
        const mdi = new Float64Array(n).fill(NaN);
        const dx = new Float64Array(n).fill(NaN);
        for (let i = 0; i < n; i++) {
            if (!Number.isFinite(atr[i]) || atr[i] <= 0) continue;
            pdi[i] = 100 * smP[i] / atr[i];
            mdi[i] = 100 * smM[i] / atr[i];
            const denom = pdi[i] + mdi[i];
            dx[i] = denom > 0 ? 100 * Math.abs(pdi[i] - mdi[i]) / denom : 0;
        }
        const adx = calcRma(dx, p);
        return { adx, pdi, mdi };
    }

    function calcSupertrend(H, L, C, period, mult) {
        const n = C.length;
        const p = clampPeriod(period, 2, 200);
        const m = Math.max(0.2, toScalar(mult, 3));
        const atr = calcRma(calcTrueRange(H, L, C), p);
        const out = new Float64Array(n).fill(NaN);
        let upper = NaN, lower = NaN, dir = 1;
        for (let i = 0; i < n; i++) {
            if (!Number.isFinite(atr[i])) continue;
            const hl2 = (H[i] + L[i]) / 2;
            const bu = hl2 + m * atr[i];
            const bl = hl2 - m * atr[i];
            if (!Number.isFinite(upper)) {
                upper = bu; lower = bl; dir = 1;
                out[i] = lower;
                continue;
            }
            const prevC = C[i - 1];
            upper = (bu < upper || prevC > upper) ? bu : upper;
            lower = (bl > lower || prevC < lower) ? bl : lower;
            if (dir === 1 && C[i] < lower) dir = -1;
            else if (dir === -1 && C[i] > upper) dir = 1;
            out[i] = dir === 1 ? lower : upper;
        }
        return out;
    }

    function calcSar(H, L, stepVal, maxVal) {
        const n = H.length;
        const out = new Float64Array(n).fill(NaN);
        if (n < 2) return out;
        const step = Math.max(0.001, toScalar(stepVal, 0.02));
        const maxAf = Math.max(step, toScalar(maxVal, 0.2));
        // [v161 P2] Strictly causal bar-0 SAR initialization (zero bar-1 lookahead)
        let isLong = true;
        let af = step;
        let ep = H[0];
        let sar = L[0];
        out[0] = sar;
        for (let i = 1; i < n; i++) {
            sar = sar + af * (ep - sar);
            if (isLong) {
                sar = Math.min(sar, L[i - 1], i >= 2 ? L[i - 2] : L[i - 1]);
                if (L[i] < sar) {
                    isLong = false; sar = ep; ep = L[i]; af = step;
                } else if (H[i] > ep) {
                    ep = H[i]; af = Math.min(maxAf, af + step);
                }
            } else {
                sar = Math.max(sar, H[i - 1], i >= 2 ? H[i - 2] : H[i - 1]);
                if (H[i] > sar) {
                    isLong = true; sar = ep; ep = H[i]; af = step;
                } else if (L[i] < ep) {
                    ep = L[i]; af = Math.min(maxAf, af + step);
                }
            }
            out[i] = sar;
        }
        return out;
    }

    // ------------------------------------------------------------------------
    // 5. Built-in Function Registry (65+ Kiwoom HTS & Pine Core Aliases)
    // ------------------------------------------------------------------------
    function createBuiltins(ctx) {
        const { O, H, L, C, V, N } = ctx;
        const _memo = (ctx._memo = ctx._memo || Object.create(null));
        const _srcIdMap = new WeakMap();
        let _srcIdSeq = 0;
        const _sid = (arr) => {
            if (!arr || typeof arr !== 'object') return 's';
            let id = _srcIdMap.get(arr);
            if (!id) { id = ++_srcIdSeq; _srcIdMap.set(arr, id); }
            return id;
        };
        const map = Object.create(null);

        const reg = (names, fn) => {
            names.forEach(nm => { map[nm.toLowerCase()] = fn; });
        };

        const withOffset = (series, mArg) => {
            if (mArg === undefined) return series;
            const m = Math.round(toScalar(mArg, 0));
            if (m < 0) ctx.hasLookahead = true;
            return m !== 0 ? calcShift(series, m) : series;
        };

        // Moving Averages (support Kiwoom 3rd arg M = previous-bar offset + Korean aliases)
        reg(['ma', 'avg', 'sma', 'ta.sma', '평균'], (args) => withOffset(calcSma(toSeries(args[0], N), args[1]), args[2]));
        reg(['eavg', 'ema', 'ta.ema', '지수평균'], (args) => withOffset(calcEma(toSeries(args[0], N), args[1]), args[2]));
        reg(['wavg', 'wma', 'ta.wma', '가중평균'], (args) => withOffset(calcWma(toSeries(args[0], N), args[1]), args[2]));
        reg(['rma', 'wilder', 'ta.rma'], (args) => withOffset(calcRma(toSeries(args[0], N), args[1]), args[2]));
        reg(['dema'], (args) => {
            const s = toSeries(args[0], N);
            const e1 = calcEma(s, args[1]);
            const e2 = calcEma(e1, args[1]);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = 2 * e1[i] - e2[i];
            return withOffset(out, args[2]);
        });
        reg(['tema'], (args) => {
            const s = toSeries(args[0], N);
            const e1 = calcEma(s, args[1]);
            const e2 = calcEma(e1, args[1]);
            const e3 = calcEma(e2, args[1]);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = 3 * e1[i] - 3 * e2[i] + e3[i];
            return withOffset(out, args[2]);
        });
        reg(['t3'], (args) => {
            const s = toSeries(args[0], N);
            const p = clampPeriod(args[1] !== undefined ? args[1] : 8, 2, 300);
            const vf = toScalar(args[2], 0.7);
            const e1 = calcEma(s, p);
            const e2 = calcEma(e1, p);
            const e3 = calcEma(e2, p);
            const e4 = calcEma(e3, p);
            const e5 = calcEma(e4, p);
            const e6 = calcEma(e5, p);
            const c1 = -(vf * vf * vf);
            const c2 = 3 * vf * vf + 3 * vf * vf * vf;
            const c3 = -6 * vf * vf - 3 * vf - 3 * vf * vf * vf;
            const c4 = 1 + 3 * vf + vf * vf * vf + 3 * vf * vf;
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = c1 * e6[i] + c2 * e5[i] + c3 * e4[i] + c4 * e3[i];
            return out;
        });
        reg(['vidya'], (args) => {
            const s = toSeries(args[0], N);
            const p = clampPeriod(args[1] !== undefined ? args[1] : 14, 2, 300);
            const cmoP = clampPeriod(args[2] !== undefined ? args[2] : 9, 2, 200);
            const alpha = 2 / (p + 1);
            const up = new Float64Array(N), dn = new Float64Array(N);
            for (let i = 1; i < N; i++) {
                const d = s[i] - s[i - 1];
                if (d > 0) up[i] = d; else dn[i] = -d;
            }
            const su = calcSum(up, cmoP), sd = calcSum(dn, cmoP);
            const out = new Float64Array(N).fill(NaN);
            let prev = NaN;
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(s[i])) continue;
                const tot = (su[i] || 0) + (sd[i] || 0);
                const k = tot > 0 ? Math.abs((su[i] - sd[i]) / tot) : 0;
                prev = Number.isFinite(prev) ? (alpha * k * s[i] + (1 - alpha * k) * prev) : s[i];
                out[i] = prev;
            }
            return out;
        });
        reg(['hma', 'ta.hma'], (args) => {
            const s = toSeries(args[0], N);
            const p = clampPeriod(args[1], 2, 500);
            const half = calcWma(s, Math.max(1, Math.floor(p / 2)));
            const full = calcWma(s, p);
            const diff = new Float64Array(N);
            for (let i = 0; i < N; i++) diff[i] = 2 * half[i] - full[i];
            return calcWma(diff, Math.max(1, Math.round(Math.sqrt(p))));
        });
        reg(['vwma', 'ta.vwma'], (args) => {
            const s = toSeries(args[0], N);
            const p = clampPeriod(args[1], 1, 500);
            const smaFallback = calcSma(s, p);
            const out = new Float64Array(N);
            out.fill(NaN);
            // [v165 P3-01 / v216 Q1] Track exact posVolCount + periodic recalc so zero-volume windows never suffer Float64 drift (+42.5% phantom spike)
            let spv = 0, sv = 0, valid = 0, posVolCnt = 0, sinceRecalc = 0;
            for (let i = 0; i < N; i++) {
                const si = s[i], vi = V[i];
                if (Number.isFinite(si) && Number.isFinite(vi)) {
                    spv += si * vi;
                    sv += vi;
                    valid++;
                    if (vi > 0) posVolCnt++;
                }
                if (i >= p) {
                    const so = s[i - p], vo = V[i - p];
                    if (Number.isFinite(so) && Number.isFinite(vo)) {
                        spv -= so * vo;
                        sv -= vo;
                        valid--;
                        if (vo > 0) posVolCnt--;
                    }
                }
                if (i >= p - 1) {
                    if (valid === p && posVolCnt > 0) {
                        sinceRecalc++;
                        if (sinceRecalc >= 64 || sv <= 1e-9) {
                            spv = 0; sv = 0; posVolCnt = 0;
                            for (let j = i - p + 1; j <= i; j++) {
                                const sj = s[j], vj = V[j];
                                spv += sj * vj;
                                sv += vj;
                                if (vj > 0) posVolCnt++;
                            }
                            sinceRecalc = 0;
                        }
                        out[i] = (posVolCnt > 0 && sv > 1e-12) ? (spv / sv) : smaFallback[i];
                    } else {
                        out[i] = smaFallback[i];
                    }
                }
            }
            return out;
        });
        reg(['kama'], (args) => {
            const s = toSeries(args[0], N);
            const p = clampPeriod(args[1] !== undefined ? args[1] : 10, 2, 300);
            const fastSc = 2 / (2 + 1);
            const slowSc = 2 / (30 + 1);
            const out = new Float64Array(N).fill(NaN);
            let prev = NaN;
            for (let i = p; i < N; i++) {
                const change = Math.abs(s[i] - s[i - p]);
                let vol = 0;
                for (let j = 0; j < p; j++) vol += Math.abs(s[i - j] - s[i - j - 1]);
                const er = vol > 0 ? change / vol : 0;
                const sc = Math.pow(er * (fastSc - slowSc) + slowSc, 2);
                prev = Number.isFinite(prev) ? prev + sc * (s[i] - prev) : s[i];
                out[i] = prev;
            }
            return out;
        });

        // Momentum / Oscillators
        reg(['rsi', 'ta.rsi'], (args) => {
            if (args.length === 1) return calcRsi(C, args[0]);
            return calcRsi(toSeries(args[0], N), args[1]);
        });
        reg(['macd', 'ta.macd'], (args) => {
            let src = C, sP = 12, lP = 26;
            if (args.length >= 3) { src = toSeries(args[0], N); sP = args[1]; lP = args[2]; }
            else if (args.length === 2) { sP = args[0]; lP = args[1]; }
            const e1 = calcEma(src, sP);
            const e2 = calcEma(src, lP);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = e1[i] - e2[i];
            return out;
        });
        reg(['signal', 'macdsignal'], (args) => {
            let src = C, sP = 12, lP = 26, sigP = 9;
            if (args.length >= 4) { src = toSeries(args[0], N); sP = args[1]; lP = args[2]; sigP = args[3]; }
            else if (args.length === 3) { sP = args[0]; lP = args[1]; sigP = args[2]; }
            else if (args.length === 2) { src = toSeries(args[0], N); sigP = args[1]; return calcEma(src, sigP); }
            const e1 = calcEma(src, sP);
            const e2 = calcEma(src, lP);
            const macdLine = new Float64Array(N);
            for (let i = 0; i < N; i++) macdLine[i] = e1[i] - e2[i];
            return calcEma(macdLine, sigP);
        });
        reg(['disparity', '이격도'], (args) => {
            const src = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = clampPeriod(args.length >= 2 ? args[1] : args[0], 1, 500);
            const sm = calcSma(src, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) out[i] = (Number.isFinite(sm[i]) && sm[i] !== 0) ? (src[i] / sm[i]) * 100 : NaN;
            return out;
        });
        reg(['psycho', 'psychology', '투자심리도'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 12, 1, 300);
            const up = new Float64Array(N);
            for (let i = 1; i < N; i++) up[i] = C[i] > C[i - 1] ? 1 : 0;
            const su = calcSum(up, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) out[i] = Number.isFinite(su[i]) ? (su[i] / p) * 100 : NaN;
            return out;
        });
        reg(['rmi'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 14, 2, 300);
            const momP = clampPeriod(args[1] !== undefined ? args[1] : 5, 1, 100);
            // [v136 P2-06] Fill leading warmup bars with NaN instead of 0 to prevent RMA seed bias
            const gains = new Float64Array(N).fill(NaN), losses = new Float64Array(N).fill(NaN);
            for (let i = momP; i < N; i++) {
                const d = C[i] - C[i - momP];
                gains[i] = d > 0 ? d : 0;
                losses[i] = d < 0 ? -d : 0;
            }
            const ag = calcRma(gains, p), al = calcRma(losses, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(ag[i]) || !Number.isFinite(al[i])) continue;
                out[i] = al[i] === 0 ? (ag[i] === 0 ? 50 : 100) : 100 - 100 / (1 + ag[i] / al[i]);
            }
            return out;
        });
        reg(['stochrsi'], (args) => {
            const rP = clampPeriod(args[0] !== undefined ? args[0] : 14, 2, 300);
            const sP = clampPeriod(args[1] !== undefined ? args[1] : 14, 2, 300);
            const r = calcRsi(C, rP);
            const hh = calcHighest(r, sP), ll = calcLowest(r, sP);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                const rng = hh[i] - ll[i];
                if (!Number.isFinite(r[i]) || !Number.isFinite(rng)) continue;
                out[i] = rng > 0 ? ((r[i] - ll[i]) / rng) * 100 : 50;
            }
            return out;
        });
        reg(['cci', 'ta.cci'], (args) => {
            const p = clampPeriod(args.length >= 2 ? args[1] : args[0], 2, 500);
            const tp = args.length >= 2 ? toSeries(args[0], N) : ctx.TP;
            const sm = calcSma(tp, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = p - 1; i < N; i++) {
                if (!Number.isFinite(sm[i])) continue;
                let md = 0;
                for (let j = 0; j < p; j++) md += Math.abs(tp[i - j] - sm[i]);
                md /= p;
                out[i] = md > 0 ? (tp[i] - sm[i]) / (0.015 * md) : 0;
            }
            return out;
        });
        reg(['mfi', 'ta.mfi'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 14, 2, 500);
            const pos = new Float64Array(N), neg = new Float64Array(N);
            for (let i = 1; i < N; i++) {
                const mf = ctx.TP[i] * V[i];
                if (ctx.TP[i] > ctx.TP[i - 1]) pos[i] = mf;
                else if (ctx.TP[i] < ctx.TP[i - 1]) neg[i] = mf;
            }
            const sp = calcSum(pos, p), sn = calcSum(neg, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(sp[i]) || !Number.isFinite(sn[i])) continue;
                if (sp[i] === 0 && sn[i] === 0) out[i] = 50;
                else out[i] = sn[i] === 0 ? 100 : 100 - 100 / (1 + sp[i] / sn[i]);
            }
            return out;
        });
        reg(['roc', 'ta.roc'], (args) => {
            const s = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = clampPeriod(args.length >= 2 ? args[1] : args[0], 1, 500);
            const out = new Float64Array(N).fill(NaN);
            for (let i = p; i < N; i++) {
                out[i] = s[i - p] !== 0 ? ((s[i] - s[i - p]) / s[i - p]) * 100 : NaN;
            }
            return out;
        });
        reg(['mom', 'ta.mom'], (args) => {
            const s = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = clampPeriod(args.length >= 2 ? args[1] : args[0], 1, 500);
            const out = new Float64Array(N).fill(NaN);
            for (let i = p; i < N; i++) out[i] = s[i] - s[i - p];
            return out;
        });
        reg(['stochasticsfast', 'stochk', 'ta.stoch'], (args) => {
            const isPine4 = args.length >= 4;
            const src = isPine4 ? toSeries(args[0], N) : C;
            const hiS = isPine4 ? toSeries(args[1], N) : H;
            const loS = isPine4 ? toSeries(args[2], N) : L;
            const p = clampPeriod(isPine4 ? args[3] : (args[0] !== undefined ? args[0] : 14), 2, 500);
            const hh = calcHighest(hiS, p);
            const ll = calcLowest(loS, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(hh[i]) || !Number.isFinite(ll[i]) || !Number.isFinite(src[i])) continue;
                const rng = hh[i] - ll[i];
                out[i] = rng > 0 ? ((src[i] - ll[i]) / rng) * 100 : 50;
            }
            return out;
        });
        reg(['stochasticsslow', 'stochd'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 14, 2, 500);
            const m = clampPeriod(args[1] !== undefined ? args[1] : 3, 1, 100);
            const hh = calcHighest(H, p), ll = calcLowest(L, p);
            const fast = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(hh[i]) || !Number.isFinite(ll[i]) || !Number.isFinite(C[i])) continue;
                const rng = hh[i] - ll[i];
                fast[i] = rng > 0 ? ((C[i] - ll[i]) / rng) * 100 : 50;
            }
            return calcSma(fast, m);
        });
        reg(['williamsr', 'willr', 'ta.wpr'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 14, 2, 500);
            const hh = calcHighest(H, p), ll = calcLowest(L, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(hh[i]) || !Number.isFinite(ll[i]) || !Number.isFinite(C[i])) continue;
                const rng = hh[i] - ll[i];
                out[i] = rng > 0 ? ((hh[i] - C[i]) / rng) * -100 : -50;
            }
            return out;
        });
        reg(['cmo', 'ta.cmo'], (args) => {
            const s = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = clampPeriod(args.length >= 2 ? args[1] : args[0], 2, 500);
            const up = new Float64Array(N), dn = new Float64Array(N);
            for (let i = 1; i < N; i++) {
                const d = s[i] - s[i - 1];
                if (d > 0) up[i] = d; else dn[i] = -d;
            }
            const su = calcSum(up, p), sd = calcSum(dn, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(su[i]) || !Number.isFinite(sd[i])) continue;
                const tot = su[i] + sd[i];
                out[i] = tot > 0 ? ((su[i] - sd[i]) / tot) * 100 : 0;
            }
            return out;
        });
        reg(['dpo'], (args) => {
            const s = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = clampPeriod(args.length >= 2 ? args[1] : args[0], 2, 500);
            const sm = calcSma(s, p);
            const sh = Math.floor(p / 2) + 1;
            const out = new Float64Array(N).fill(NaN);
            for (let i = sh; i < N; i++) {
                if (Number.isFinite(s[i]) && Number.isFinite(sm[i - sh])) {
                    out[i] = s[i] - sm[i - sh];
                }
            }
            return out;
        });
        reg(['trix'], (args) => {
            const s = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = clampPeriod(args.length >= 2 ? args[1] : args[0], 2, 300);
            const e3 = calcEma(calcEma(calcEma(s, p), p), p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 1; i < N; i++) out[i] = e3[i - 1] !== 0 ? ((e3[i] - e3[i - 1]) / e3[i - 1]) * 100 : NaN;
            return out;
        });

        // Volatility / Bands / Trend / Volume
        reg(['tr', 'ta.tr'], () => calcTrueRange(H, L, C));
        reg(['atr', 'ta.atr'], (args) => calcRma(calcTrueRange(H, L, C), args[0] !== undefined ? args[0] : 14));
        reg(['stdev', 'std', 'ta.stdev', '표준편차'], (args) => withOffset(calcStdev(toSeries(args[0], N), args[1]), args[2]));
        reg(['rvi'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 14, 2, 300);
            const sdP = clampPeriod(args[1] !== undefined ? args[1] : 10, 2, 100);
            const sd = calcStdev(C, sdP);
            // [v136 P2-06] Fill leading warmup bars with NaN instead of 0 to prevent RMA seed bias
            const up = new Float64Array(N).fill(NaN), dn = new Float64Array(N).fill(NaN);
            for (let i = 1; i < N; i++) {
                if (!Number.isFinite(sd[i])) continue;
                up[i] = C[i] > C[i - 1] ? sd[i] : 0;
                dn[i] = C[i] < C[i - 1] ? sd[i] : 0;
            }
            const au = calcRma(up, p), ad = calcRma(dn, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                const tot = (au[i] || 0) + (ad[i] || 0);
                if (!Number.isFinite(au[i]) || !Number.isFinite(ad[i])) continue;
                out[i] = tot > 0 ? (au[i] / tot) * 100 : 50;
            }
            return out;
        });
        const calcLinReg = (src, pArg) => {
            const p = clampPeriod(pArg !== undefined ? pArg : 14, 2, 500);
            const lrl = new Float64Array(N).fill(NaN);
            const lrs = new Float64Array(N).fill(NaN);
            const se = new Float64Array(N).fill(NaN);
            const sumX = (p - 1) * p / 2;
            const sumX2 = (p - 1) * p * (2 * p - 1) / 6;
            const denom = p * sumX2 - sumX * sumX;
            for (let i = p - 1; i < N; i++) {
                let sumY = 0, sumXY = 0, valid = true;
                for (let j = 0; j < p; j++) {
                    const y = src[i - p + 1 + j];
                    if (!Number.isFinite(y)) { valid = false; break; }
                    sumY += y;
                    sumXY += j * y;
                }
                if (!valid || denom === 0) continue;
                const slope = (p * sumXY - sumX * sumY) / denom;
                const intercept = (sumY - slope * sumX) / p;
                lrs[i] = slope;
                lrl[i] = intercept + slope * (p - 1);
                let sse = 0;
                for (let j = 0; j < p; j++) {
                    const err = src[i - p + 1 + j] - (intercept + slope * j);
                    sse += err * err;
                }
                se[i] = p > 2 ? Math.sqrt(sse / (p - 2)) : 0;
            }
            return { lrl, lrs, se };
        };
        reg(['lrl', 'ta.linreg', 'linearregressionvalue'], (args) => {
            const src = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = args.length >= 2 ? args[1] : args[0];
            const res = calcLinReg(src, p).lrl;
            return args.length >= 3 ? withOffset(res, args[2]) : res;
        });
        reg(['lrs', 'linregslope', 'linearregressionslope'], (args) => {
            const src = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = args.length >= 2 ? args[1] : args[0];
            return calcLinReg(src, p).lrs;
        });
        reg(['stderror', 'stderr'], (args) => {
            const src = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = args.length >= 2 ? args[1] : args[0];
            return calcLinReg(src, p).se;
        });
        reg(['envelopeup', 'envup'], (args) => {
            const src = args.length >= 3 ? toSeries(args[0], N) : C;
            const p = args.length >= 3 ? args[1] : args[0];
            const pct = toScalar(args.length >= 3 ? args[2] : args[1], 5);
            const sm = calcSma(src, p);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = sm[i] * (1 + pct / 100);
            return out;
        });
        reg(['envelopedown', 'envdown'], (args) => {
            const src = args.length >= 3 ? toSeries(args[0], N) : C;
            const p = args.length >= 3 ? args[1] : args[0];
            const pct = toScalar(args.length >= 3 ? args[2] : args[1], 5);
            const sm = calcSma(src, p);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = sm[i] * (1 - pct / 100);
            return out;
        });
        reg(['bbandsup', 'bbup'], (args) => {
            const src = args.length >= 3 ? toSeries(args[0], N) : C;
            const p = args.length >= 3 ? args[1] : args[0];
            const k = toScalar(args.length >= 3 ? args[2] : args[1], 2);
            const mid = calcSma(src, p), sd = calcStdev(src, p);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = mid[i] + k * sd[i];
            return out;
        });
        reg(['bbandsdown', 'bbdown'], (args) => {
            const src = args.length >= 3 ? toSeries(args[0], N) : C;
            const p = args.length >= 3 ? args[1] : args[0];
            const k = toScalar(args.length >= 3 ? args[2] : args[1], 2);
            const mid = calcSma(src, p), sd = calcStdev(src, p);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = mid[i] - k * sd[i];
            return out;
        });
        reg(['bbandsc', 'bbmid'], (args) => {
            const src = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = args.length >= 2 ? args[1] : args[0];
            return calcSma(src, p);
        });
        reg(['keltnerup', 'kcup'], (args) => {
            const p = args[0] !== undefined ? args[0] : 20;
            const k = toScalar(args[1], 1.5);
            const mid = calcEma(C, p), a = calcRma(calcTrueRange(H, L, C), p);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = mid[i] + k * a[i];
            return out;
        });
        reg(['keltnerdown', 'kcdown'], (args) => {
            const p = args[0] !== undefined ? args[0] : 20;
            const k = toScalar(args[1], 1.5);
            const mid = calcEma(C, p), a = calcRma(calcTrueRange(H, L, C), p);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = mid[i] - k * a[i];
            return out;
        });
        reg(['adx'], (args) => calcAdxBundle(H, L, C, args[0] !== undefined ? args[0] : 14).adx);
        reg(['diplus', 'pdi'], (args) => calcAdxBundle(H, L, C, args[0] !== undefined ? args[0] : 14).pdi);
        reg(['diminus', 'mdi'], (args) => calcAdxBundle(H, L, C, args[0] !== undefined ? args[0] : 14).mdi);
        reg(['supertrend'], (args) => calcSupertrend(H, L, C, args[0], args[1]));
        reg(['sar', 'ta.sar'], (args) => calcSar(H, L, args[0], args[1]));
        reg(['obv', 'ta.obv'], () => ctx.ObvSeries);
        reg(['ad', 'ta.accdist'], () => ctx.AdSeries);
        reg(['cho', 'chaikinosc'], (args) => {
            const sP = clampPeriod(args[0] !== undefined ? args[0] : 3, 1, 200);
            const lP = clampPeriod(args[1] !== undefined ? args[1] : 10, 2, 300);
            const e1 = calcEma(ctx.AdSeries, sP), e2 = calcEma(ctx.AdSeries, lP);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = e1[i] - e2[i];
            return out;
        });
        reg(['cmf'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 20, 2, 300);
            const mfv = new Float64Array(N);
            for (let i = 0; i < N; i++) {
                const rng = H[i] - L[i];
                const mfm = rng > 0 ? ((C[i] - L[i]) - (H[i] - C[i])) / rng : 0;
                mfv[i] = mfm * V[i];
            }
            const smfv = calcSum(mfv, p), sv = calcSum(V, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(smfv[i]) || !Number.isFinite(sv[i])) continue;
                out[i] = sv[i] > 0 ? smfv[i] / sv[i] : 0;
            }
            return out;
        });
        reg(['vr'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 20, 2, 300);
            const upV = new Float64Array(N), dnV = new Float64Array(N), eqV = new Float64Array(N);
            for (let i = 1; i < N; i++) {
                if (C[i] > C[i - 1]) upV[i] = V[i];
                else if (C[i] < C[i - 1]) dnV[i] = V[i];
                else eqV[i] = V[i];
            }
            const su = calcSum(upV, p), sd = calcSum(dnV, p), se = calcSum(eqV, p);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                const den = (sd[i] || 0) + (se[i] || 0) * 0.5;
                if (!Number.isFinite(su[i]) || !Number.isFinite(sd[i])) continue;
                out[i] = den > 0 ? ((su[i] + (se[i] || 0) * 0.5) / den) * 100 : (su[i] > 0 ? 1000 : 100);
            }
            return out;
        });
        reg(['forceindex', 'fi'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 13, 1, 300);
            const raw = new Float64Array(N);
            for (let i = 1; i < N; i++) raw[i] = (C[i] - C[i - 1]) * V[i];
            return p === 1 ? raw : calcEma(raw, p);
        });
        reg(['eom'], (args) => {
            const p = clampPeriod(args[0] !== undefined ? args[0] : 14, 1, 300);
            const raw = new Float64Array(N).fill(NaN);
            for (let i = 1; i < N; i++) {
                const dist = (H[i] + L[i]) * 0.5 - (H[i - 1] + L[i - 1]) * 0.5;
                const rng = H[i] - L[i];
                const boxRatio = (rng > 0 && V[i] > 0) ? ((V[i] / 1e6) / rng) : NaN;
                raw[i] = Number.isFinite(boxRatio) && boxRatio !== 0 ? dist / boxRatio : 0;
            }
            return calcSma(raw, p);
        });
        reg(['vwap', 'ta.vwap'], () => {
            const out = new Float64Array(N).fill(NaN);
            let cpv = 0, cv = 0;
            for (let i = 0; i < N; i++) {
                const vol = Number.isFinite(V[i]) && V[i] > 0 ? V[i] : 0;
                cpv += ctx.TP[i] * vol;
                cv += vol;
                out[i] = cv > 0 ? cpv / cv : ctx.TP[i];
            }
            return out;
        });
        reg(['wad'], () => {
            const out = new Float64Array(N);
            out[0] = 0;
            for (let i = 1; i < N; i++) {
                const prevC = C[i - 1];
                let d = 0;
                if (Number.isFinite(C[i]) && Number.isFinite(prevC)) {
                    if (C[i] > prevC) d = C[i] - Math.min(L[i], prevC);
                    else if (C[i] < prevC) d = C[i] - Math.max(H[i], prevC);
                }
                out[i] = out[i - 1] + (Number.isFinite(d) ? d : 0);
            }
            return out;
        });
        reg(['pvt'], () => {
            const out = new Float64Array(N);
            out[0] = 0;
            for (let i = 1; i < N; i++) {
                const prevC = C[i - 1];
                const vol = Number.isFinite(V[i]) && V[i] > 0 ? V[i] : 0;
                const d = (Number.isFinite(prevC) && prevC > 0 && Number.isFinite(C[i]))
                    ? ((C[i] - prevC) / prevC) * vol : 0;
                out[i] = out[i - 1] + d;
            }
            return out;
        });
        reg(['sessionvwap'], (args) => {
            const mult = args[0] !== undefined ? toScalar(args[0], 0) : 0;
            const out = new Float64Array(N).fill(NaN);
            const D = ctx.DateArr;
            let sameDayPairs = 0;
            for (let i = 1; i < N; i++) {
                if (D[i] > 0 && D[i] === D[i - 1]) sameDayPairs++;
            }
            const isIntraday = N > 3 && sameDayPairs > N * 0.15;
            // [v211 P1-11] Weighted Welford online variance prevents Float64 cancellation on 1e8+ KRW-BTC
            let wMean = 0, wM2 = 0, cv = 0;
            for (let i = 0; i < N; i++) {
                const reset = i === 0 || (
                    isIntraday
                        ? (D[i] !== D[i - 1])
                        : (Math.floor(D[i] / 100) !== Math.floor(D[i - 1] / 100))
                );
                if (reset) { wMean = 0; wM2 = 0; cv = 0; }
                const tp = ctx.TP[i];
                const vol = Number.isFinite(V[i]) && V[i] > 0 ? V[i] : 0;
                if (Number.isFinite(tp) && vol > 0) {
                    cv += vol;
                    const delta = tp - wMean;
                    wMean += (vol / cv) * delta;
                    wM2 += vol * delta * (tp - wMean);
                }
                if (cv > 0) {
                    if (mult === 0) {
                        out[i] = wMean;
                    } else {
                        const variance = Math.max(0, wM2 / cv);
                        out[i] = wMean + mult * Math.sqrt(variance);
                    }
                } else {
                    out[i] = tp;
                }
            }
            return out;
        });

        // [v146] TradingView Top-15 Causal Builtins (0% repainting, strictly causal)
        reg(['zlema'], (args) => {
            const s = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = clampPeriod(args.length >= 2 ? args[1] : (args[0] !== undefined ? args[0] : 20), 2, 500);
            const lag = Math.max(1, Math.floor((p - 1) / 2));
            const adj = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(s[i])) continue;
                adj[i] = (i >= lag && Number.isFinite(s[i - lag])) ? (s[i] + (s[i] - s[i - lag])) : s[i];
            }
            return calcEma(adj, p);
        });
        reg(['percentrank', 'ta.percentrank'], (args) => {
            const s = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = clampPeriod(args.length >= 2 ? args[1] : (args[0] !== undefined ? args[0] : 100), 2, 500);
            const out = new Float64Array(N).fill(NaN);
            for (let i = p; i < N; i++) {
                const cur = s[i];
                if (!Number.isFinite(cur)) continue;
                let le = 0, valid = 0;
                for (let j = i - p; j < i; j++) {
                    if (Number.isFinite(s[j])) {
                        valid++;
                        if (s[j] <= cur) le++;
                    }
                }
                if (valid > 0) out[i] = (le / valid) * 100;
            }
            return out;
        });
        reg(['streak'], (args) => {
            const s = args[0] !== undefined ? toSeries(args[0], N) : C;
            const out = new Float64Array(N);
            out[0] = 0;
            for (let i = 1; i < N; i++) {
                if (!Number.isFinite(s[i]) || !Number.isFinite(s[i - 1])) { out[i] = 0; continue; }
                if (s[i] > s[i - 1]) out[i] = out[i - 1] > 0 ? out[i - 1] + 1 : 1;
                else if (s[i] < s[i - 1]) out[i] = out[i - 1] < 0 ? out[i - 1] - 1 : -1;
                else out[i] = 0;
            }
            return out;
        });
        reg(['crsi'], (args) => {
            const rsiLen = clampPeriod(args[0] !== undefined ? args[0] : 3, 2, 100);
            const streakLen = clampPeriod(args[1] !== undefined ? args[1] : 2, 2, 100);
            const rankLen = clampPeriod(args[2] !== undefined ? args[2] : 100, 5, 500);
            const r1 = calcRsi(C, rsiLen);
            const st = new Float64Array(N);
            for (let i = 1; i < N; i++) {
                if (C[i] > C[i - 1]) st[i] = st[i - 1] > 0 ? st[i - 1] + 1 : 1;
                else if (C[i] < C[i - 1]) st[i] = st[i - 1] < 0 ? st[i - 1] - 1 : -1;
                else st[i] = 0;
            }
            const r2 = calcRsi(st, streakLen);
            const roc1 = new Float64Array(N).fill(NaN);
            for (let i = 1; i < N; i++) {
                roc1[i] = (Number.isFinite(C[i - 1]) && C[i - 1] !== 0) ? ((C[i] - C[i - 1]) / C[i - 1]) * 100 : 0;
            }
            const out = new Float64Array(N).fill(NaN);
            // [v149 P1-03] Fixed causal warmup start (0% dependence on total N)
            const crsiStart = Math.min(rankLen, 10);
            for (let i = crsiStart; i < N; i++) {
                const win = Math.min(rankLen, i);
                const cur = roc1[i];
                if (!Number.isFinite(r1[i]) || !Number.isFinite(r2[i]) || !Number.isFinite(cur) || win < 2) continue;
                let le = 0, valid = 0;
                for (let j = i - win; j < i; j++) {
                    if (Number.isFinite(roc1[j])) {
                        valid++;
                        if (roc1[j] <= cur) le++;
                    }
                }
                const pr = valid > 0 ? (le / valid) * 100 : 50;
                out[i] = (r1[i] + r2[i] + pr) / 3;
            }
            return out;
        });
        reg(['stc'], (args) => {
            const fast = clampPeriod(args[0] !== undefined ? args[0] : 23, 2, 200);
            const slow = clampPeriod(args[1] !== undefined ? args[1] : 50, 3, 400);
            const cyc = clampPeriod(args[2] !== undefined ? args[2] : 10, 2, 200);
            const smArg = args[3] !== undefined ? toScalar(args[3], 0.5) : 0.5;
            const factor = smArg > 1 ? (2 / (smArg + 1)) : Math.max(0.05, Math.min(0.95, smArg));
            const ef = calcEma(C, fast), es = calcEma(C, slow);
            const macdArr = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (Number.isFinite(ef[i]) && Number.isFinite(es[i])) macdArr[i] = ef[i] - es[i];
            }
            const lo1 = calcLowest(macdArr, cyc), hi1 = calcHighest(macdArr, cyc);
            const f1 = new Float64Array(N).fill(NaN);
            const pf = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(macdArr[i]) || !Number.isFinite(lo1[i]) || !Number.isFinite(hi1[i])) continue;
                const rng = hi1[i] - lo1[i];
                f1[i] = rng > 0 ? ((macdArr[i] - lo1[i]) / rng) * 100 : (i > 0 && Number.isFinite(f1[i - 1]) ? f1[i - 1] : 50);
                pf[i] = (i > 0 && Number.isFinite(pf[i - 1])) ? (pf[i - 1] + factor * (f1[i] - pf[i - 1])) : f1[i];
            }
            const lo2 = calcLowest(pf, cyc), hi2 = calcHighest(pf, cyc);
            const f2 = new Float64Array(N).fill(NaN);
            const pff = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(pf[i]) || !Number.isFinite(lo2[i]) || !Number.isFinite(hi2[i])) continue;
                const rng = hi2[i] - lo2[i];
                f2[i] = rng > 0 ? ((pf[i] - lo2[i]) / rng) * 100 : (i > 0 && Number.isFinite(f2[i - 1]) ? f2[i - 1] : 50);
                const val = (i > 0 && Number.isFinite(pff[i - 1])) ? (pff[i - 1] + factor * (f2[i] - pff[i - 1])) : f2[i];
                pff[i] = Math.max(0, Math.min(100, val));
            }
            return pff;
        });
        reg(['kvo'], (args) => {
            const fast = clampPeriod(args[0] !== undefined ? args[0] : 34, 2, 200);
            const slow = clampPeriod(args[1] !== undefined ? args[1] : 55, 3, 400);
            const vf = new Float64Array(N);
            let prevHlc = NaN, prevTrend = 1, prevDm = 0, cm = 0;
            for (let i = 0; i < N; i++) {
                const hlc = ctx.TP[i];
                const dm = Math.max(0, H[i] - L[i]);
                const trend = (i === 0 || !Number.isFinite(prevHlc)) ? 1 : (hlc > prevHlc ? 1 : -1);
                if (i === 0) cm = dm;
                else cm = (trend === prevTrend) ? (cm + dm) : (prevDm + dm);
                const vol = Number.isFinite(V[i]) && V[i] > 0 ? V[i] : 0;
                const ratio = cm > 0 ? Math.abs(2 * (dm / cm) - 1) : 0;
                vf[i] = vol * ratio * trend * 100;
                prevHlc = hlc;
                prevTrend = trend;
                prevDm = dm;
            }
            const ef = calcEma(vf, fast), es = calcEma(vf, slow);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (Number.isFinite(ef[i]) && Number.isFinite(es[i])) out[i] = ef[i] - es[i];
            }
            return out;
        });
        const computeVarMa = (src, lenArg) => {
            const p = clampPeriod(lenArg !== undefined ? lenArg : 2, 1, 200);
            const valpha = 2 / (p + 1);
            const ud = new Float64Array(N), dd = new Float64Array(N);
            for (let i = 1; i < N; i++) {
                const d = src[i] - src[i - 1];
                if (d > 0) ud[i] = d;
                else if (d < 0) dd[i] = -d;
            }
            const sumUd = calcSum(ud, 9), sumDd = calcSum(dd, 9);
            const out = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                if (!Number.isFinite(src[i])) continue;
                const su = Number.isFinite(sumUd[i]) ? sumUd[i] : 0;
                const sd = Number.isFinite(sumDd[i]) ? sumDd[i] : 0;
                const tot = su + sd;
                const cmo = tot > 0 ? Math.abs((su - sd) / tot) : 0;
                const prev = (i > 0 && Number.isFinite(out[i - 1])) ? out[i - 1] : src[i];
                out[i] = valpha * cmo * src[i] + (1 - valpha * cmo) * prev;
            }
            return out;
        };
        reg(['varma'], (args) => {
            const s = args.length >= 2 ? toSeries(args[0], N) : C;
            const p = args.length >= 2 ? args[1] : (args[0] !== undefined ? args[0] : 2);
            return computeVarMa(s, p);
        });
        reg(['ott'], (args) => {
            const s = args.length >= 3 ? toSeries(args[0], N) : C;
            const lenArg = args.length >= 3 ? args[1] : (args[0] !== undefined ? args[0] : 2);
            const pct = Math.max(0.1, Math.min(20, toScalar(args.length >= 3 ? args[2] : (args[1] !== undefined ? args[1] : 1.4), 1.4)));
            const ma = computeVarMa(s, lenArg);
            const rawOtt = new Float64Array(N).fill(NaN);
            let longStopPrev = NaN, shortStopPrev = NaN, dir = 1;
            for (let i = 0; i < N; i++) {
                const m = ma[i];
                if (!Number.isFinite(m)) continue;
                const fark = m * pct * 0.01;
                let ls = m - fark;
                if (Number.isFinite(longStopPrev) && m > longStopPrev) ls = Math.max(ls, longStopPrev);
                let ss = m + fark;
                if (Number.isFinite(shortStopPrev) && m < shortStopPrev) ss = Math.min(ss, shortStopPrev);
                if (dir === -1 && Number.isFinite(shortStopPrev) && m > shortStopPrev) dir = 1;
                else if (dir === 1 && Number.isFinite(longStopPrev) && m < longStopPrev) dir = -1;
                const mt = dir === 1 ? ls : ss;
                rawOtt[i] = m > mt ? mt * (200 + pct) / 200 : mt * (200 - pct) / 200;
                longStopPrev = ls;
                shortStopPrev = ss;
            }
            const out = new Float64Array(N).fill(NaN);
            for (let i = 2; i < N; i++) out[i] = rawOtt[i - 2];
            return out;
        });
        const computeRangeFilterObj = (src, lenArg, multArg) => {
            const p = clampPeriod(lenArg !== undefined ? lenArg : 100, 2, 500);
            const mult = Math.max(0.2, Math.min(20, toScalar(multArg !== undefined ? multArg : 3.0, 3.0)));
            const _mk = `rf|${_sid(src)}|${p}|${mult}`;
            if (_memo[_mk]) return _memo[_mk];
            const diff = new Float64Array(N);
            for (let i = 1; i < N; i++) {
                diff[i] = (Number.isFinite(src[i]) && Number.isFinite(src[i - 1])) ? Math.abs(src[i] - src[i - 1]) : 0;
            }
            // Progressive causal EMA seeding (matches Pine ta.ema on short 6M windows as well as 3Y charts)
            const a1 = 2 / (p + 1);
            const avrng = new Float64Array(N);
            for (let i = 0; i < N; i++) avrng[i] = i === 0 ? diff[0] : (a1 * diff[i] + (1 - a1) * avrng[i - 1]);
            const wper = Math.max(2, p * 2 - 1);
            const a2 = 2 / (wper + 1);
            const smrng = new Float64Array(N);
            for (let i = 0; i < N; i++) smrng[i] = i === 0 ? avrng[0] : (a2 * avrng[i] + (1 - a2) * smrng[i - 1]);
            const filt = new Float64Array(N).fill(NaN);
            const upper = new Float64Array(N).fill(NaN);
            const lower = new Float64Array(N).fill(NaN);
            const dir = new Float64Array(N);
            let curDir = 0;
            for (let i = 0; i < N; i++) {
                const x = src[i];
                const r = Number.isFinite(smrng[i]) ? smrng[i] * mult : 0;
                if (!Number.isFinite(x)) continue;
                const prev = (i > 0 && Number.isFinite(filt[i - 1])) ? filt[i - 1] : x;
                let f = prev;
                if (x > prev) f = (x - r < prev) ? prev : (x - r);
                else f = (x + r > prev) ? prev : (x + r);
                filt[i] = f;
                upper[i] = f + r;
                lower[i] = f - r;
                if (i > 0 && Number.isFinite(filt[i - 1])) {
                    if (f > filt[i - 1]) curDir = 1;
                    else if (f < filt[i - 1]) curDir = -1;
                }
                dir[i] = curDir;
            }
            return (_memo[_mk] = { filt, upper, lower, dir });
        };
        reg(['rangefilter'], (args) => {
            const s = args.length >= 3 ? toSeries(args[0], N) : C;
            const p = args.length >= 3 ? args[1] : args[0];
            const m = args.length >= 3 ? args[2] : args[1];
            return computeRangeFilterObj(s, p, m).filt;
        });
        reg(['rangefilterup'], (args) => {
            const s = args.length >= 3 ? toSeries(args[0], N) : C;
            const p = args.length >= 3 ? args[1] : args[0];
            const m = args.length >= 3 ? args[2] : args[1];
            return computeRangeFilterObj(s, p, m).upper;
        });
        reg(['rangefilterdn'], (args) => {
            const s = args.length >= 3 ? toSeries(args[0], N) : C;
            const p = args.length >= 3 ? args[1] : args[0];
            const m = args.length >= 3 ? args[2] : args[1];
            return computeRangeFilterObj(s, p, m).lower;
        });
        reg(['rangefilterdir'], (args) => {
            const s = args.length >= 3 ? toSeries(args[0], N) : C;
            const p = args.length >= 3 ? args[1] : args[0];
            const m = args.length >= 3 ? args[2] : args[1];
            return computeRangeFilterObj(s, p, m).dir;
        });
        const computeMamaFamaObj = (fastLimArg, slowLimArg) => {
            const fastLim = Math.max(0.05, Math.min(0.95, toScalar(fastLimArg !== undefined ? fastLimArg : 0.5, 0.5)));
            const slowLim = Math.max(0.01, Math.min(fastLim, toScalar(slowLimArg !== undefined ? slowLimArg : 0.05, 0.05)));
            const _mk = `mf|${fastLim}|${slowLim}`;
            if (_memo[_mk]) return _memo[_mk];
            const price = ctx.M;
            const smooth = new Float64Array(N);
            const detrender = new Float64Array(N);
            const Q1 = new Float64Array(N), I1 = new Float64Array(N);
            const I2 = new Float64Array(N), Q2 = new Float64Array(N);
            const Re = new Float64Array(N), Im = new Float64Array(N);
            const period = new Float64Array(N);
            const smoothPeriod = new Float64Array(N);
            const phase = new Float64Array(N);
            const mamaArr = new Float64Array(N).fill(NaN);
            const famaArr = new Float64Array(N).fill(NaN);
            for (let i = 0; i < N; i++) {
                const p0 = Number.isFinite(price[i]) ? price[i] : C[i];
                if (i < 6) {
                    smooth[i] = p0;
                    period[i] = 10;
                    smoothPeriod[i] = 10;
                    mamaArr[i] = p0;
                    famaArr[i] = p0;
                    continue;
                }
                smooth[i] = (4 * p0 + 3 * price[i - 1] + 2 * price[i - 2] + price[i - 3]) / 10;
                const adj = 0.075 * period[i - 1] + 0.54;
                detrender[i] = (0.0962 * smooth[i] + 0.5769 * smooth[i - 2] - 0.5769 * smooth[i - 4] - 0.0962 * smooth[i - 6]) * adj;
                Q1[i] = (0.0962 * detrender[i] + 0.5769 * detrender[i - 2] - 0.5769 * detrender[i - 4] - 0.0962 * detrender[i - 6]) * adj;
                I1[i] = detrender[i - 3];
                const jI = (0.0962 * I1[i] + 0.5769 * I1[i - 2] - 0.5769 * I1[i - 4] - 0.0962 * I1[i - 6]) * adj;
                const jQ = (0.0962 * Q1[i] + 0.5769 * Q1[i - 2] - 0.5769 * Q1[i - 4] - 0.0962 * Q1[i - 6]) * adj;
                I2[i] = 0.2 * (I1[i] - jQ) + 0.8 * I2[i - 1];
                Q2[i] = 0.2 * (Q1[i] + jI) + 0.8 * Q2[i - 1];
                Re[i] = 0.2 * (I2[i] * I2[i - 1] + Q2[i] * Q2[i - 1]) + 0.8 * Re[i - 1];
                Im[i] = 0.2 * (I2[i] * Q2[i - 1] - Q2[i] * I2[i - 1]) + 0.8 * Im[i - 1];
                let per = period[i - 1];
                if (Im[i] !== 0 && Re[i] !== 0) {
                    const ang = Math.atan(Im[i] / Re[i]);
                    if (Math.abs(ang) > 1e-6) per = (2 * Math.PI) / Math.abs(ang);
                }
                per = Math.min(1.5 * period[i - 1], Math.max(0.67 * period[i - 1], per));
                per = Math.min(50, Math.max(6, per));
                period[i] = 0.2 * per + 0.8 * period[i - 1];
                smoothPeriod[i] = 0.33 * period[i] + 0.67 * smoothPeriod[i - 1];
                phase[i] = I1[i] !== 0 ? (Math.atan(Q1[i] / I1[i]) * 180 / Math.PI) : phase[i - 1];
                let dp = phase[i - 1] - phase[i];
                if (dp < 1) dp = 1;
                const alpha = Math.max(slowLim, Math.min(fastLim, fastLim / dp));
                mamaArr[i] = alpha * p0 + (1 - alpha) * mamaArr[i - 1];
                famaArr[i] = 0.5 * alpha * mamaArr[i] + (1 - 0.5 * alpha) * famaArr[i - 1];
                // [v149 P1-06] Guard flat-price IEEE-754 rounding noise from triggering phantom MAMA/FAMA crosses
                const eps = Math.max(1e-12, Math.abs(mamaArr[i]) * 1e-10);
                if (Math.abs(mamaArr[i] - famaArr[i]) <= eps) {
                    famaArr[i] = mamaArr[i];
                }
            }
            return (_memo[_mk] = { mama: mamaArr, fama: famaArr });
        };
        reg(['mama'], (args) => computeMamaFamaObj(args[0], args[1]).mama);
        reg(['fama'], (args) => computeMamaFamaObj(args[0], args[1]).fama);
        // [v149 P2-01] Strictly causal progressive RMA (0% dependence on total series length N)
        const calcCausalProgressiveRma = (src, len) => {
            const p = Math.max(1, Math.round(len));
            const out = new Float64Array(N);
            let sum = 0;
            for (let i = 0; i < N; i++) {
                const v = Number.isFinite(src[i]) ? src[i] : 0;
                if (i < p) {
                    sum += v;
                    out[i] = sum / (i + 1);
                } else {
                    out[i] = (out[i - 1] * (p - 1) + v) / p;
                }
            }
            return out;
        };
        const computeHalfTrendObj = (ampArg, devArg) => {
            const amp = clampPeriod(ampArg !== undefined ? ampArg : 2, 1, 50);
            const dev = Math.max(0.2, Math.min(10, toScalar(devArg !== undefined ? devArg : 2.0, 2.0)));
            const _mk = `ht|${amp}|${dev}`;
            if (_memo[_mk]) return _memo[_mk];
            const atr100 = calcCausalProgressiveRma(calcTrueRange(H, L, C), 100);
            const hiP = calcHighest(H, amp), loP = calcLowest(L, amp);
            const hiMa = calcSma(H, amp), loMa = calcSma(L, amp);
            const ht = new Float64Array(N).fill(NaN);
            const upArr = new Float64Array(N).fill(NaN);
            const dnArr = new Float64Array(N).fill(NaN);
            const dirArr = new Float64Array(N);
            let trend = 0, nextTrend = 0;
            let maxLowPrice = L[0] || C[0] || 0;
            let minHighPrice = H[0] || C[0] || 0;
            let up = maxLowPrice, down = minHighPrice;
            for (let i = 0; i < N; i++) {
                const lp = Number.isFinite(loP[i]) ? loP[i] : L[i];
                const hp = Number.isFinite(hiP[i]) ? hiP[i] : H[i];
                const hma = Number.isFinite(hiMa[i]) ? hiMa[i] : H[i];
                const lma = Number.isFinite(loMa[i]) ? loMa[i] : L[i];
                const prevL = i > 0 ? L[i - 1] : L[i];
                const prevH = i > 0 ? H[i - 1] : H[i];
                const prevTrend = trend;
                if (nextTrend === 1) {
                    maxLowPrice = Math.max(lp, maxLowPrice);
                    if (hma < maxLowPrice && C[i] < prevL) {
                        trend = 1;
                        nextTrend = 0;
                        minHighPrice = hp;
                    }
                } else {
                    minHighPrice = Math.min(hp, minHighPrice);
                    if (lma > minHighPrice && C[i] > prevH) {
                        trend = 0;
                        nextTrend = 1;
                        maxLowPrice = lp;
                    }
                }
                const atr2 = Number.isFinite(atr100[i]) ? (atr100[i] * 0.5) : ((H[i] - L[i]) * 0.5);
                const dVal = dev * atr2;
                if (trend === 0) {
                    up = (i > 0 && prevTrend !== 0) ? down : Math.max(maxLowPrice, up);
                    ht[i] = up;
                    upArr[i] = up + dVal;
                    dnArr[i] = up - dVal;
                    dirArr[i] = 1;
                } else {
                    down = (i > 0 && prevTrend !== 1) ? up : Math.min(minHighPrice, down);
                    ht[i] = down;
                    upArr[i] = down + dVal;
                    dnArr[i] = down - dVal;
                    dirArr[i] = -1;
                }
            }
            return (_memo[_mk] = { ht, upper: upArr, lower: dnArr, dir: dirArr });
        };
        reg(['halftrend'], (args) => computeHalfTrendObj(args[0], args[1]).ht);
        reg(['halftrendup'], (args) => computeHalfTrendObj(args[0], args[1]).upper);
        reg(['halftrenddn'], (args) => computeHalfTrendObj(args[0], args[1]).lower);
        reg(['halftrenddir'], (args) => computeHalfTrendObj(args[0], args[1]).dir);
        reg(['predrange'], (args) => {
            const len = clampPeriod(args[0] !== undefined ? args[0] : 200, 10, 500);
            const mult = Math.max(0.5, Math.min(20, toScalar(args[1] !== undefined ? args[1] : 6.0, 6.0)));
            const lvl = Math.round(toScalar(args[2] !== undefined ? args[2] : 0, 0));
            // [v149 P2-01] Strictly causal progressive RMA (0% dependence on total N)
            const atrArr = calcCausalProgressiveRma(calcTrueRange(H, L, C), len);
            const out = new Float64Array(N).fill(NaN);
            let avg = C[0];
            let hold = 0;
            for (let i = 0; i < N; i++) {
                const rawAtr = Number.isFinite(atrArr[i]) && atrArr[i] > 0 ? atrArr[i] : Math.max(1e-6, H[i] - L[i]);
                const r = rawAtr * mult;
                if (i === 0 || !Number.isFinite(avg)) {
                    avg = C[i];
                    hold = r;
                } else {
                    if (C[i] - avg > hold) { avg = avg + hold; hold = r; }
                    else if (avg - C[i] > hold) { avg = avg - hold; hold = r; }
                }
                if (lvl === 0) out[i] = avg;
                else if (lvl === 1) out[i] = avg + hold * 0.5;
                else if (lvl === 2) out[i] = avg + hold;
                else if (lvl === -1) out[i] = avg - hold * 0.5;
                else if (lvl === -2) out[i] = avg - hold;
                else out[i] = avg + hold * 0.5 * lvl;
            }
            return out;
        });

        // Lookback / Events / State (support Kiwoom 3rd arg M + Korean aliases)
        reg(['highest', 'ta.highest', '최고값'], (args) => {
            if (args.length === 1) return calcHighest(H, args[0]);
            return withOffset(calcHighest(toSeries(args[0], N), args[1]), args[2]);
        });
        reg(['lowest', 'ta.lowest', '최저값'], (args) => {
            if (args.length === 1) return calcLowest(L, args[0]);
            return withOffset(calcLowest(toSeries(args[0], N), args[1]), args[2]);
        });
        reg(['sum', 'math.sum', '합계'], (args) => withOffset(calcSum(toSeries(args[0], N), args[1]), args[2]));
        reg(['cum', 'ta.cum'], (args) => {
            const s = toSeries(args[0], N);
            const out = new Float64Array(N);
            let acc = 0;
            for (let i = 0; i < N; i++) {
                if (Number.isFinite(s[i])) acc += s[i];
                out[i] = acc;
            }
            return out;
        });
        reg(['crossup', 'ta.crossover'], (args) => {
            const a = toSeries(args[0], N), b = toSeries(args[1], N);
            const out = new Float64Array(N);
            for (let i = 1; i < N; i++) {
                out[i] = (a[i - 1] <= b[i - 1] && a[i] > b[i]) ? 1 : 0;
            }
            return out;
        });
        reg(['crossdown', 'ta.crossunder'], (args) => {
            const a = toSeries(args[0], N), b = toSeries(args[1], N);
            const out = new Float64Array(N);
            for (let i = 1; i < N; i++) {
                out[i] = (a[i - 1] >= b[i - 1] && a[i] < b[i]) ? 1 : 0;
            }
            return out;
        });
        const runValueWhen = (nth, cond, src) => {
            const out = new Float64Array(N).fill(NaN);
            const ring = [];
            for (let i = 0; i < N; i++) {
                if (cond[i] !== 0 && Number.isFinite(cond[i])) {
                    ring.push(src[i]);
                    if (ring.length > nth + 4) ring.shift();
                }
                if (ring.length >= nth) out[i] = ring[ring.length - nth];
            }
            return out;
        };
        reg(['valuewhen'], (args) => {
            // Kiwoom: valueWhen(nth, cond, src) (1-based nth)
            const nth = Math.max(1, Math.round(toScalar(args[0], 1)));
            const cond = toSeries(args[1], N);
            const src = toSeries(args[2], N);
            return runValueWhen(nth, cond, src);
        });
        reg(['ta.valuewhen'], (args) => {
            // Pine: ta.valuewhen(cond, src, occ) (0-based occ)
            const cond = toSeries(args[0], N);
            const src = toSeries(args[1], N);
            const nth = Math.max(1, Math.round(toScalar(args[2], 0)) + 1);
            return runValueWhen(nth, cond, src);
        });
        reg(['barssince', 'ta.barssince'], (args) => {
            const cond = toSeries(args[0], N);
            const out = new Float64Array(N).fill(NaN);
            let last = -1;
            for (let i = 0; i < N; i++) {
                if (cond[i] !== 0 && Number.isFinite(cond[i])) last = i;
                if (last >= 0) out[i] = i - last;
            }
            return out;
        });
        reg(['highestsince'], (args) => {
            const nth = Math.max(1, Math.round(toScalar(args[0], 1)));
            const cond = toSeries(args[1], N);
            const src = toSeries(args[2], N);
            const out = new Float64Array(N).fill(NaN);
            if (nth === 1) {
                let runMax = -Infinity;
                let active = false;
                for (let i = 0; i < N; i++) {
                    if (cond[i] !== 0 && Number.isFinite(cond[i])) {
                        active = true;
                        runMax = Number.isFinite(src[i]) ? src[i] : -Infinity;
                    } else if (active && Number.isFinite(src[i]) && src[i] > runMax) {
                        runMax = src[i];
                    }
                    if (active && runMax > -Infinity) out[i] = runMax;
                }
                return out;
            }
            const starts = [];
            for (let i = 0; i < N; i++) {
                if (cond[i] !== 0 && Number.isFinite(cond[i])) {
                    starts.push(i);
                    if (starts.length > nth + 2) starts.shift();
                }
                if (starts.length >= nth) {
                    const st = starts[starts.length - nth];
                    ctx.steps += Math.ceil((i - st + 1) / 4);
                    if (ctx.steps > MAX_EVAL_STEPS) {
                        throw makeSyntaxError(`수식 연산 한도(${MAX_EVAL_STEPS.toLocaleString()} 스텝)를 초과했습니다.`, 1, 1);
                    }
                    let mx = -Infinity;
                    for (let j = st; j <= i; j++) {
                        if (Number.isFinite(src[j]) && src[j] > mx) mx = src[j];
                    }
                    if (mx > -Infinity) out[i] = mx;
                }
            }
            return out;
        });
        reg(['lowestsince'], (args) => {
            const nth = Math.max(1, Math.round(toScalar(args[0], 1)));
            const cond = toSeries(args[1], N);
            const src = toSeries(args[2], N);
            const out = new Float64Array(N).fill(NaN);
            if (nth === 1) {
                let runMin = Infinity;
                let active = false;
                for (let i = 0; i < N; i++) {
                    if (cond[i] !== 0 && Number.isFinite(cond[i])) {
                        active = true;
                        runMin = Number.isFinite(src[i]) ? src[i] : Infinity;
                    } else if (active && Number.isFinite(src[i]) && src[i] < runMin) {
                        runMin = src[i];
                    }
                    if (active && runMin < Infinity) out[i] = runMin;
                }
                return out;
            }
            const starts = [];
            for (let i = 0; i < N; i++) {
                if (cond[i] !== 0 && Number.isFinite(cond[i])) {
                    starts.push(i);
                    if (starts.length > nth + 2) starts.shift();
                }
                if (starts.length >= nth) {
                    const st = starts[starts.length - nth];
                    ctx.steps += Math.ceil((i - st + 1) / 4);
                    if (ctx.steps > MAX_EVAL_STEPS) {
                        throw makeSyntaxError(`수식 연산 한도(${MAX_EVAL_STEPS.toLocaleString()} 스텝)를 초과했습니다.`, 1, 1);
                    }
                    let mn = Infinity;
                    for (let j = st; j <= i; j++) {
                        if (Number.isFinite(src[j]) && src[j] < mn) mn = src[j];
                    }
                    if (mn < Infinity) out[i] = mn;
                }
            }
            return out;
        });
        reg(['shift', 'ref'], (args) => {
            const off = Math.round(toScalar(args[1], 0));
            if (off < 0) ctx.hasLookahead = true;
            return calcShift(toSeries(args[0], N), off);
        });
        reg(['change', 'ta.change'], (args) => {
            const s = toSeries(args[0], N);
            const p = clampPeriod(args[1] !== undefined ? args[1] : 1, 1, 500);
            const out = new Float64Array(N).fill(NaN);
            for (let i = p; i < N; i++) out[i] = s[i] - s[i - p];
            return out;
        });
        reg(['rising', 'ta.rising'], (args) => {
            const s = toSeries(args[0], N);
            const p = clampPeriod(args[1] !== undefined ? args[1] : 1, 1, 200);
            const out = new Float64Array(N);
            for (let i = p; i < N; i++) {
                let ok = 1;
                for (let j = 0; j < p; j++) {
                    if (!(s[i - j] > s[i - j - 1])) { ok = 0; break; }
                }
                out[i] = ok;
            }
            return out;
        });
        reg(['falling', 'ta.falling'], (args) => {
            const s = toSeries(args[0], N);
            const p = clampPeriod(args[1] !== undefined ? args[1] : 1, 1, 200);
            const out = new Float64Array(N);
            for (let i = p; i < N; i++) {
                let ok = 1;
                for (let j = 0; j < p; j++) {
                    if (!(s[i - j] < s[i - j - 1])) { ok = 0; break; }
                }
                out[i] = ok;
            }
            return out;
        });
        reg(['countif'], (args) => {
            const cond = toSeries(args[0], N);
            const p = clampPeriod(args[1] !== undefined ? args[1] : 10, 1, 500);
            const out = new Float64Array(N);
            let cnt = 0;
            for (let i = 0; i < N; i++) {
                if (cond[i] !== 0 && Number.isFinite(cond[i])) cnt++;
                if (i >= p && cond[i - p] !== 0 && Number.isFinite(cond[i - p])) cnt--;
                out[i] = cnt;
            }
            return out;
        });
        reg(['countsince'], (args) => {
            const resetCond = toSeries(args[0], N);
            const targetCond = toSeries(args[1], N);
            const out = new Float64Array(N);
            let active = false;
            let cnt = 0;
            for (let i = 0; i < N; i++) {
                if (resetCond[i] !== 0 && Number.isFinite(resetCond[i])) {
                    active = true;
                    cnt = 0;
                }
                if (active && targetCond[i] !== 0 && Number.isFinite(targetCond[i])) {
                    cnt++;
                }
                out[i] = cnt;
            }
            return out;
        });

        // Conditional & Math
        reg(['if', 'iff', '만일'], (args) => {
            const cond = args[0], a = args[1], b = args[2];
            if (!isSeries(cond) && !isSeries(a) && !isSeries(b)) {
                return (cond !== 0 && Number.isFinite(cond)) ? a : b;
            }
            const cS = toSeries(cond, N), aS = toSeries(a, N), bS = toSeries(b, N);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) {
                out[i] = (cS[i] !== 0 && Number.isFinite(cS[i])) ? aS[i] : bS[i];
            }
            return out;
        });

        const regUnaryMath = (names, fn) => {
            reg(names, (args) => {
                const v = args[0];
                if (!isSeries(v)) return fn(v);
                const out = new Float64Array(N);
                for (let i = 0; i < N; i++) out[i] = fn(v[i]);
                return out;
            });
        };
        regUnaryMath(['abs', 'math.abs'], Math.abs);
        regUnaryMath(['sqrt', 'math.sqrt'], (x) => (x >= 0 ? Math.sqrt(x) : NaN));
        regUnaryMath(['log', 'math.log'], (x) => (x > 0 ? Math.log(x) : NaN));
        regUnaryMath(['exp', 'math.exp'], Math.exp);
        regUnaryMath(['round', 'math.round'], Math.round);
        regUnaryMath(['floor', 'math.floor'], Math.floor);
        regUnaryMath(['ceil', 'math.ceil'], Math.ceil);
        regUnaryMath(['sign', 'math.sign'], Math.sign);

        reg(['max', 'math.max'], (args) => {
            if (args.length < 2) return args[0];
            let acc = args[0];
            for (let k = 1; k < args.length; k++) {
                const b = args[k];
                if (!isSeries(acc) && !isSeries(b)) acc = Math.max(acc, b);
                else {
                    const aS = toSeries(acc, N), bS = toSeries(b, N);
                    const out = new Float64Array(N);
                    for (let i = 0; i < N; i++) out[i] = Math.max(aS[i], bS[i]);
                    acc = out;
                }
            }
            return acc;
        });
        reg(['min', 'math.min'], (args) => {
            if (args.length < 2) return args[0];
            let acc = args[0];
            for (let k = 1; k < args.length; k++) {
                const b = args[k];
                if (!isSeries(acc) && !isSeries(b)) acc = Math.min(acc, b);
                else {
                    const aS = toSeries(acc, N), bS = toSeries(b, N);
                    const out = new Float64Array(N);
                    for (let i = 0; i < N; i++) out[i] = Math.min(aS[i], bS[i]);
                    acc = out;
                }
            }
            return acc;
        });
        reg(['pow', 'math.pow'], (args) => {
            const a = args[0], b = args[1];
            if (!isSeries(a) && !isSeries(b)) return Math.pow(a, b);
            const aS = toSeries(a, N), bS = toSeries(b, N);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = Math.pow(aS[i], bS[i]);
            return out;
        });
        reg(['nz'], (args) => {
            const v = args[0];
            const repArg = args[1];
            // [v135 P0-03] Per-bar causal replacement when args[1] is a series (prevents leaking final bar into bar 0)
            if (!isSeries(v) && !isSeries(repArg)) {
                const rep = repArg !== undefined ? toScalar(repArg, 0) : 0;
                return Number.isFinite(v) ? v : rep;
            }
            const vS = toSeries(v, N);
            const rS = isSeries(repArg) ? repArg : null;
            const rNum = rS ? 0 : (repArg !== undefined ? toScalar(repArg, 0) : 0);
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) {
                if (Number.isFinite(vS[i])) out[i] = vS[i];
                else out[i] = rS ? (Number.isFinite(rS[i]) ? rS[i] : 0) : rNum;
            }
            return out;
        });
        reg(['na'], (args) => {
            const v = args[0];
            if (v === undefined) return NaN;
            if (!isSeries(v)) return Number.isFinite(v) ? 0 : 1;
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = Number.isFinite(v[i]) ? 0 : 1;
            return out;
        });
        reg(['clamp'], (args) => {
            const v = args[0], lo = toScalar(args[1], -Infinity), hi = toScalar(args[2], Infinity);
            if (!isSeries(v)) return Math.min(hi, Math.max(lo, v));
            const out = new Float64Array(N);
            for (let i = 0; i < N; i++) out[i] = Number.isFinite(v[i]) ? Math.min(hi, Math.max(lo, v[i])) : NaN;
            return out;
        });

        return map;
    }

    // ------------------------------------------------------------------------
    // 6. AST Evaluator (Zero-eval, Vectorized, Budget-Guarded)
    // ------------------------------------------------------------------------
    const _nyDateTimeFmt = (typeof Intl !== 'undefined' && Intl.DateTimeFormat)
        ? new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false
        })
        : null;

    function parseBarDateTime(t, isOverseas) {
        if (t && typeof t === 'object' && t.year) {
            return { ymd: t.year * 10000 + (t.month || 1) * 100 + (t.day || 1), hms: 0 };
        }
        if (typeof t === 'string') {
            const m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
            if (m) return { ymd: Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]), hms: 0 };
        }
        if (typeof t === 'number' && Number.isFinite(t)) {
            if (isOverseas && _nyDateTimeFmt) {
                try {
                    const parts = _nyDateTimeFmt.formatToParts(new Date(t * 1000));
                    let yr = 0, mo = 1, dy = 1, hr = 0, mn = 0, sc = 0;
                    for (let i = 0; i < parts.length; i++) {
                        const p = parts[i];
                        if (p.type === 'year') yr = Number(p.value);
                        else if (p.type === 'month') mo = Number(p.value);
                        else if (p.type === 'day') dy = Number(p.value);
                        else if (p.type === 'hour') hr = Number(p.value) % 24;
                        else if (p.type === 'minute') mn = Number(p.value);
                        else if (p.type === 'second') sc = Number(p.value);
                    }
                    return { ymd: yr * 10000 + mo * 100 + dy, hms: hr * 10000 + mn * 100 + sc };
                } catch (e) {}
            }
            // Convert epoch seconds to KST (UTC+9)
            const d = new Date((t + 9 * 3600) * 1000);
            const ymd = d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
            const hms = d.getUTCHours() * 10000 + d.getUTCMinutes() * 100 + d.getUTCSeconds();
            return { ymd, hms };
        }
        return { ymd: 0, hms: 0 };
    }

    function buildCandleContext(candles, isOverseas) {
        const N = candles.length;
        const O = new Float64Array(N);
        const H = new Float64Array(N);
        const L = new Float64Array(N);
        const C = new Float64Array(N);
        const V = new Float64Array(N);
        const Amount = new Float64Array(N);
        const DateArr = new Float64Array(N);
        const TimeArr = new Float64Array(N);
        const M = new Float64Array(N);
        const TP = new Float64Array(N);
        const OHLC4 = new Float64Array(N);
        const BarIdx = new Float64Array(N);
        const PreO = new Float64Array(N);
        const PreH = new Float64Array(N);
        const PreL = new Float64Array(N);
        const PreC = new Float64Array(N);
        const ObvSeries = new Float64Array(N);
        const AdSeries = new Float64Array(N);
        const Body = new Float64Array(N);
        const UpShadow = new Float64Array(N);
        const DownShadow = new Float64Array(N);
        const Height = new Float64Array(N);
        const WhiteLine = new Float64Array(N);
        const BlackLine = new Float64Array(N);
        const Doji = new Float64Array(N);
        const Marubozu = new Float64Array(N);
        const Engulfing = new Float64Array(N);
        const Harami = new Float64Array(N);

        let curDay = -1, dO = NaN, dH = -Infinity, dL = Infinity, dC = NaN;
        let pO = NaN, pH = NaN, pL = NaN, pC = NaN;

        for (let i = 0; i < N; i++) {
            const bar = candles[i] || {};
            const o = Number(bar.open), h = Number(bar.high), l = Number(bar.low), c = Number(bar.close);
            const v = Number(bar.volume || 0);
            const fv = Number.isFinite(v) ? v : 0;
            O[i] = o; H[i] = h; L[i] = l; C[i] = c; V[i] = fv;
            Amount[i] = (Number.isFinite(c) ? c : 0) * fv / 1e6; // 백만원 단위 (키움 표준)
            const dt = parseBarDateTime(bar.time, isOverseas);
            DateArr[i] = dt.ymd;
            TimeArr[i] = dt.hms;
            M[i] = (h + l) * 0.5;
            TP[i] = (h + l + c) / 3;
            OHLC4[i] = (o + h + l + c) * 0.25;
            BarIdx[i] = i;

            if (dt.ymd !== curDay) {
                if (curDay !== -1) { pO = dO; pH = dH; pL = dL; pC = dC; }
                else { pO = o; pH = h; pL = l; pC = o; }
                curDay = dt.ymd;
                dO = o; dH = h; dL = l; dC = c;
            } else {
                if (h > dH) dH = h;
                if (l < dL) dL = l;
                dC = c;
            }
            PreO[i] = pO; PreH[i] = pH; PreL[i] = pL; PreC[i] = pC;

            // OBV & A/D
            if (i > 0) {
                if (c > C[i - 1]) ObvSeries[i] = ObvSeries[i - 1] + fv;
                else if (c < C[i - 1]) ObvSeries[i] = ObvSeries[i - 1] - fv;
                else ObvSeries[i] = ObvSeries[i - 1];
            }
            const rng = h - l;
            const mfm = rng > 0 ? ((c - l) - (h - c)) / rng : 0;
            AdSeries[i] = (i > 0 ? AdSeries[i - 1] : 0) + mfm * fv;

            // Candlestick primitives
            const bd = Math.abs(c - o);
            const mx = Math.max(c, o), mn = Math.min(c, o);
            Body[i] = bd;
            UpShadow[i] = Math.max(0, h - mx);
            DownShadow[i] = Math.max(0, mn - l);
            Height[i] = Math.max(0, rng);
            WhiteLine[i] = c > o ? 1 : 0;
            BlackLine[i] = c < o ? 1 : 0;
            Doji[i] = rng > 0 ? (bd <= rng * 0.05 ? 1 : 0) : (c === o ? 1 : 0);
            Marubozu[i] = (rng > 0 && bd >= rng * 0.85) ? 1 : 0;
            if (i > 0) {
                const bullEng = WhiteLine[i] && BlackLine[i - 1] && c >= O[i - 1] && o <= C[i - 1];
                const bearEng = BlackLine[i] && WhiteLine[i - 1] && o >= C[i - 1] && c <= O[i - 1];
                Engulfing[i] = (bullEng || bearEng) ? 1 : 0;
                const bullHar = WhiteLine[i] && BlackLine[i - 1] && c <= O[i - 1] && o >= C[i - 1];
                const bearHar = BlackLine[i] && WhiteLine[i - 1] && o <= C[i - 1] && c >= O[i - 1];
                Harami[i] = (bullHar || bearHar) ? 1 : 0;
            }
        }
        const avgBody10 = calcSma(Body, 10);
        const LongCandle = new Float64Array(N);
        for (let i = 0; i < N; i++) {
            LongCandle[i] = (Number.isFinite(avgBody10[i]) && Body[i] > avgBody10[i] * 1.5) ? 1 : 0;
        }
        const nowKst = new Date(Date.now() + 9 * 3600 * 1000);
        let TodayVal = nowKst.getUTCFullYear() * 10000 + (nowKst.getUTCMonth() + 1) * 100 + nowKst.getUTCDate();
        if (isOverseas && _nyDateTimeFmt) {
            try {
                const nyParts = _nyDateTimeFmt.formatToParts(new Date());
                let yr = 0, mo = 1, dy = 1;
                for (let k = 0; k < nyParts.length; k++) {
                    if (nyParts[k].type === 'year') yr = Number(nyParts[k].value);
                    else if (nyParts[k].type === 'month') mo = Number(nyParts[k].value);
                    else if (nyParts[k].type === 'day') dy = Number(nyParts[k].value);
                }
                if (yr > 2000) TodayVal = yr * 10000 + mo * 100 + dy;
            } catch (e) {}
        }

        return {
            O, H, L, C, V, Amount, DateArr, TimeArr, TodayVal,
            M, TP, OHLC4, BarIdx, PreO, PreH, PreL, PreC,
            ObvSeries, AdSeries,
            Body, UpShadow, DownShadow, Height, WhiteLine, BlackLine, Doji, LongCandle, Marubozu, Engulfing, Harami,
            N, hasLookahead: false, steps: 0
        };
    }

    function applyBinary(op, left, right, N) {
        const lIsS = isSeries(left), rIsS = isSeries(right);
        if (!lIsS && !rIsS) {
            switch (op) {
                case '+': return left + right;
                case '-': return left - right;
                case '*': return left * right;
                case '/': return right !== 0 ? left / right : NaN;
                case '%': return right !== 0 ? left % right : NaN;
                case '>': return left > right ? 1 : 0;
                case '>=': return left >= right ? 1 : 0;
                case '<': return left < right ? 1 : 0;
                case '<=': return left <= right ? 1 : 0;
                case '==': return left === right ? 1 : 0;
                case '!=': return (Number.isFinite(left) && Number.isFinite(right) && left !== right) ? 1 : 0;
                case 'and': return (left !== 0 && Number.isFinite(left) && right !== 0 && Number.isFinite(right)) ? 1 : 0;
                case 'or': return ((left !== 0 && Number.isFinite(left)) || (right !== 0 && Number.isFinite(right))) ? 1 : 0;
                default: return NaN;
            }
        }
        const out = new Float64Array(N);
        const aS = lIsS ? left : null;
        const bS = rIsS ? right : null;
        const aNum = lIsS ? 0 : left;
        const bNum = rIsS ? 0 : right;

        for (let i = 0; i < N; i++) {
            const a = aS ? aS[i] : aNum;
            const b = bS ? bS[i] : bNum;
            switch (op) {
                case '+': out[i] = a + b; break;
                case '-': out[i] = a - b; break;
                case '*': out[i] = a * b; break;
                case '/': out[i] = b !== 0 ? a / b : NaN; break;
                case '%': out[i] = b !== 0 ? a % b : NaN; break;
                case '>': out[i] = a > b ? 1 : 0; break;
                case '>=': out[i] = a >= b ? 1 : 0; break;
                case '<': out[i] = a < b ? 1 : 0; break;
                case '<=': out[i] = a <= b ? 1 : 0; break;
                case '==': out[i] = a === b ? 1 : 0; break;
                case '!=': out[i] = (Number.isFinite(a) && Number.isFinite(b) && a !== b) ? 1 : 0; break;
                case 'and': out[i] = (a !== 0 && Number.isFinite(a) && b !== 0 && Number.isFinite(b)) ? 1 : 0; break;
                case 'or': out[i] = ((a !== 0 && Number.isFinite(a)) || (b !== 0 && Number.isFinite(b))) ? 1 : 0; break;
                default: out[i] = NaN;
            }
        }
        return out;
    }

    function applyUnary(op, val, N) {
        if (!isSeries(val)) {
            if (op === '-') return -val;
            if (op === '+') return +val;
            if (op === 'not') return (val === 0 || !Number.isFinite(val)) ? 1 : 0;
            return val;
        }
        const out = new Float64Array(N);
        for (let i = 0; i < N; i++) {
            const x = val[i];
            if (op === '-') out[i] = -x;
            else if (op === '+') out[i] = +x;
            else if (op === 'not') out[i] = (x === 0 || !Number.isFinite(x)) ? 1 : 0;
            else out[i] = x;
        }
        return out;
    }

    function createBaseEnv(ctx, params) {
        const env = Object.create(null);
        env.o = env.open = env.dayopen = ctx.O;
        env.h = env.high = env.dayhigh = ctx.H;
        env.l = env.low = env.daylow = ctx.L;
        env.c = env.close = env.dayclose = ctx.C;
        env.v = env.volume = ctx.V;
        env.amount = ctx.Amount;
        env.date = ctx.DateArr;
        env.time = ctx.TimeArr;
        env.today = ctx.TodayVal;
        env.m = env.hl2 = ctx.M;
        env.tp = env.hlc3 = ctx.TP;
        env.ohlc4 = ctx.OHLC4;
        env.barindex = env.bar_index = ctx.BarIdx;
        env.predayopen = ctx.PreO;
        env.predayhigh = ctx.PreH;
        env.predaylow = ctx.PreL;
        env.predayclose = ctx.PreC;
        env.obv = ctx.ObvSeries;
        env.ad = ctx.AdSeries;
        env.body = ctx.Body;
        env.upshadow = ctx.UpShadow;
        env.downshadow = ctx.DownShadow;
        env.height = ctx.Height;
        env.whiteline = ctx.WhiteLine;
        env.blackline = ctx.BlackLine;
        env.doji = ctx.Doji;
        env.longcandle = ctx.LongCandle;
        env.marubozu = ctx.Marubozu;
        env.engulfing = ctx.Engulfing;
        env.harami = ctx.Harami;
        if (params && typeof params === 'object') {
            Object.keys(params).forEach(k => {
                const v = Number(params[k]);
                if (Number.isFinite(v)) env[k.toLowerCase()] = v;
            });
        }
        return env;
    }

    function evalAst(ast, ctx, builtins, env, userFuncMap, depth) {
        if (depth > MAX_CALL_DEPTH) {
            throw makeSyntaxError(`일반함수 호출 깊이가 최대치(${MAX_CALL_DEPTH}단계)를 초과했습니다 (순환 호출 의심).`, 1, 1);
        }

        function step(cost = 1) {
            ctx.steps += cost;
            if (ctx.steps > MAX_EVAL_STEPS) {
                throw makeSyntaxError(`수식 연산 한도(${MAX_EVAL_STEPS.toLocaleString()} 스텝)를 초과했습니다.`, 1, 1);
            }
        }

        function exec(node) {
            step(1);
            switch (node.type) {
                case 'Program': {
                    let last = NaN;
                    for (let i = 0; i < node.body.length; i++) {
                        last = exec(node.body[i]);
                    }
                    return last;
                }
                case 'Assign': {
                    const val = exec(node.value);
                    env[node.name.toLowerCase()] = val;
                    return val;
                }
                case 'Number':
                    return node.value;
                case 'Ident': {
                    const key = node.name.toLowerCase();
                    if (key in env) return env[key];
                    throw makeSyntaxError(`정의되지 않은 변수 '${node.name}'입니다. 지표변수 탭에 등록하거나 먼저 대입하세요.`, node.line, 1);
                }
                case 'Unary':
                    step(Math.ceil(ctx.N / 20));
                    return applyUnary(node.op, exec(node.arg), ctx.N);
                case 'Binary':
                    step(Math.ceil(ctx.N / 15));
                    return applyBinary(node.op, exec(node.left), exec(node.right), ctx.N);
                case 'Index': {
                    const target = exec(node.target);
                    const off = Math.round(toScalar(exec(node.offset), 0));
                    if (off < 0) ctx.hasLookahead = true;
                    step(Math.ceil(ctx.N / 15));
                    return calcShift(toSeries(target, ctx.N), off);
                }
                case 'Call': {
                    const low = node.name.toLowerCase();
                    const evalArgs = node.args.map(a => exec(a));

                    // 1) Built-in function
                    if (builtins[low]) {
                        step(Math.ceil(ctx.N / 4));
                        return builtins[low](evalArgs);
                    }
                    // 2) User-defined function (일반함수)
                    if (userFuncMap && userFuncMap[low]) {
                        const uf = userFuncMap[low];
                        const ufParams = Array.isArray(uf.argNames) ? uf.argNames : [];
                        const childEnv = createBaseEnv(ctx, uf.params || {});
                        for (let i = 0; i < ufParams.length; i++) {
                            if (i < evalArgs.length) {
                                childEnv[String(ufParams[i]).toLowerCase()] = evalArgs[i];
                            }
                        }
                        const ufAst = uf._ast || resolveAst(uf.code, uf.ir);
                        return evalAst(ufAst, ctx, builtins, childEnv, userFuncMap, depth + 1);
                    }
                    // 3) Kiwoom past-bar reference on variable/series: C(1), H(2), BlackLine(1), or 0-arg DayClose()
                    if (low in env && evalArgs.length === 0) {
                        return env[low];
                    }
                    if (low in env && evalArgs.length === 1) {
                        const off = Math.round(toScalar(evalArgs[0], 0));
                        if (off < 0) ctx.hasLookahead = true;
                        step(Math.ceil(ctx.N / 15));
                        return calcShift(toSeries(env[low], ctx.N), off);
                    }
                    throw makeSyntaxError(`알 수 없는 함수 '${node.name}()'입니다. [함수설명]에서 지원 함수를 확인하세요.`, node.line, 1);
                }
                default:
                    return NaN;
            }
        }

        const prevCtx = _activeEvalCtx;
        _activeEvalCtx = ctx;
        try {
            return exec(ast);
        } finally {
            _activeEvalCtx = prevCtx;
        }
    }

    // ------------------------------------------------------------------------
    // 6.5. [v198 F01] Pre-Compiled Compact AST/IR Codec (Zero Raw Source Text)
    //   Node tuple tags:
    //     0: Program [0, body[]]
    //     1: Assign  [1, name, value]   (local temp vars anonymized to _0, _1, ...)
    //     2: Number  [2, value]
    //     3: Ident   [3, name]
    //     4: Unary   [4, op, arg]
    //     5: Binary  [5, op, left, right]
    //     6: Call    [6, name, args[]]
    //     7: Index   [7, target, offset]
    // ------------------------------------------------------------------------
    const _irDecodeCache = new WeakMap();

    function encodeAstToIr(ast, keepNames) {
        const keep = new Set();
        if (keepNames && typeof keepNames[Symbol.iterator] === 'function') {
            for (const k of keepNames) keep.add(String(k || '').toLowerCase());
        }
        const localMap = new Map();
        let nextSlot = 0;
        const mapLocal = (rawName) => {
            const low = String(rawName || '').toLowerCase();
            if (keep.has(low)) return low;
            if (!localMap.has(low)) localMap.set(low, `_v${nextSlot++}`);
            return localMap.get(low);
        };
        const enc = (node) => {
            if (!node || typeof node !== 'object') return [2, 0];
            switch (node.type) {
                case 'Program':
                    return [0, (node.body || []).map(enc)];
                case 'Assign': {
                    const valIr = enc(node.value);
                    const slot = mapLocal(node.name);
                    return [1, slot, valIr];
                }
                case 'Number':
                    return [2, node.value];
                case 'Ident': {
                    const low = String(node.name || '').toLowerCase();
                    return [3, localMap.has(low) ? localMap.get(low) : node.name];
                }
                case 'Unary':
                    return [4, node.op, enc(node.arg)];
                case 'Binary':
                    return [5, node.op, enc(node.left), enc(node.right)];
                case 'Call': {
                    const low = String(node.name || '').toLowerCase();
                    const fnRef = localMap.has(low) ? localMap.get(low) : node.name;
                    return [6, fnRef, (node.args || []).map(enc)];
                }
                case 'Index':
                    return [7, enc(node.target), enc(node.offset)];
                default:
                    return [2, 0];
            }
        };
        return enc(ast);
    }

    function compileExpressionToIr(code, keepNames) {
        const s = String(code || '').trim();
        if (!s) return null;
        return encodeAstToIr(parse(tokenize(s)), keepNames);
    }

    function decodeIrToAst(ir) {
        if (!Array.isArray(ir)) return { type: 'Program', body: [] };
        if (_irDecodeCache.has(ir)) return _irDecodeCache.get(ir);
        // [v216 Q2] Depth & node-count DoS guard prevents stack overflow on deeply nested tampered IR
        const MAX_IR_DEPTH = 96;
        let nodeCount = 0;
        const dec = (n, depth) => {
            const d = depth || 0;
            if (d > MAX_IR_DEPTH) throw makeSyntaxError('IR 중첩 깊이 한도(96)를 초과했습니다.', 1);
            if (++nodeCount > MAX_AST_NODES) throw makeSyntaxError(`IR 노드 수 한도(${MAX_AST_NODES})를 초과했습니다.`, 1);
            if (!Array.isArray(n)) return { type: 'Number', value: 0, line: 1 };
            switch (n[0]) {
                case 0: return { type: 'Program', body: Array.isArray(n[1]) ? n[1].map(x => dec(x, d + 1)) : [] };
                case 1: return { type: 'Assign', name: String(n[1] || '_v0'), value: dec(n[2], d + 1), line: 1 };
                case 2: return { type: 'Number', value: Number(n[1]), line: 1 };
                case 3: return { type: 'Ident', name: String(n[1] || ''), line: 1 };
                case 4: return { type: 'Unary', op: String(n[1] || '+'), arg: dec(n[2], d + 1), line: 1 };
                case 5: return { type: 'Binary', op: String(n[1] || '+'), left: dec(n[2], d + 1), right: dec(n[3], d + 1), line: 1 };
                case 6: return { type: 'Call', name: String(n[1] || ''), args: Array.isArray(n[2]) ? n[2].map(x => dec(x, d + 1)) : [], line: 1 };
                case 7: return { type: 'Index', target: dec(n[1], d + 1), offset: dec(n[2], d + 1), line: 1 };
                default: return { type: 'Number', value: 0, line: 1 };
            }
        };
        const ast = dec(ir, 0);
        _irDecodeCache.set(ir, ast);
        return ast;
    }

    function resolveAst(code, ir) {
        if (Array.isArray(ir) && ir.length >= 2) return decodeIrToAst(ir);
        return parse(tokenize(code || ''));
    }

    function hasCompiledOrRawExpr(code, ir) {
        return (Array.isArray(ir) && ir.length >= 2) || !!String(code || '').trim();
    }

    function extractReferencedFunctionsFromIr(ir) {
        const names = new Set();
        const walk = (n) => {
            if (!Array.isArray(n)) return;
            const tag = n[0];
            if (tag === 0 && Array.isArray(n[1])) n[1].forEach(walk);
            else if (tag === 1) walk(n[2]);
            else if (tag === 4) walk(n[2]);
            else if (tag === 5) { walk(n[2]); walk(n[3]); }
            else if (tag === 6) {
                if (typeof n[1] === 'string' && n[1]) names.add(n[1].toLowerCase());
                if (Array.isArray(n[2])) n[2].forEach(walk);
            } else if (tag === 7) { walk(n[1]); walk(n[2]); }
        };
        walk(ir);
        return Array.from(names);
    }

    function extractIdentNamesFromIr(ir) {
        const names = new Set();
        const walk = (n) => {
            if (!Array.isArray(n)) return;
            const tag = n[0];
            if (tag === 0 && Array.isArray(n[1])) n[1].forEach(walk);
            else if (tag === 1) walk(n[2]);
            else if (tag === 3 && typeof n[1] === 'string') names.add(n[1].toLowerCase());
            else if (tag === 4) walk(n[2]);
            else if (tag === 5) { walk(n[2]); walk(n[3]); }
            else if (tag === 6 && Array.isArray(n[2])) n[2].forEach(walk);
            else if (tag === 7) { walk(n[1]); walk(n[2]); }
        };
        walk(ir);
        return names;
    }

    function extractReferencedFunctionsFromFormula(f) {
        if (!f || typeof f !== 'object') return [];
        const out = new Set();
        const addCode = (c) => { if (c) extractReferencedFunctions(c).forEach(x => out.add(x)); };
        const addIr = (ir) => { if (Array.isArray(ir)) extractReferencedFunctionsFromIr(ir).forEach(x => out.add(x)); };
        if (f.kind === 'indicator') {
            (f.plots || []).forEach(p => { if (p) { addCode(p.code); addIr(p.ir); } });
            addCode(f.buySignalCode); addIr(f.buySignalIr);
            addCode(f.sellSignalCode); addIr(f.sellSignalIr);
        } else if (f.kind === 'barcolor') {
            (f.rules || []).forEach(r => { if (r) { addCode(r.code); addIr(r.ir); } });
        } else if (f.kind === 'shading') {
            addCode(f.bullCode); addIr(f.bullIr);
            addCode(f.bearCode); addIr(f.bearIr);
        } else {
            addCode(f.code); addIr(f.ir);
        }
        return Array.from(out);
    }

    // ------------------------------------------------------------------------
    // 7. Public Validation, Dependency Extraction & Memoized Execution API
    // ------------------------------------------------------------------------
    const evalCache = new Map();

    function buildUserFuncMap(userFuncsList) {
        const map = Object.create(null);
        if (!Array.isArray(userFuncsList)) return map;
        userFuncsList.forEach(uf => {
            if (!uf || !uf.name || (!uf.code && !Array.isArray(uf.ir))) return;
            const key = String(uf.name).trim().toLowerCase();
            if (!key) return;
            map[key] = uf;
        });
        return map;
    }

    function extractReferencedFunctions(code) {
        const names = new Set();
        try {
            const toks = tokenize(code);
            for (let i = 0; i < toks.length - 1; i++) {
                if (toks[i].type === 'IDENT' && toks[i + 1].type === 'PUNC' && toks[i + 1].value === '(') {
                    names.add(toks[i].value.toLowerCase());
                }
            }
        } catch (e) {}
        return Array.from(names);
    }

    function makeDummyCandles(count = 60) {
        const arr = [];
        let p = 10000;
        for (let i = 0; i < count; i++) {
            const d = Math.sin(i * 0.25) * 220 + (i % 3 === 0 ? 90 : -45);
            const o = p;
            const c = Math.max(1000, p + d);
            const h = Math.max(o, c) + 120;
            const l = Math.max(500, Math.min(o, c) - 110);
            arr.push({ time: 1700000000 + i * 86400, open: o, high: h, low: l, close: c, volume: 100000 + (i % 7) * 25000 });
            p = c;
        }
        return arr;
    }

    function collectSmartWarnings(ast, scale) {
        const warnings = [];
        const RESERVED_OHLCV = new Set(['o', 'h', 'l', 'c', 'v', 'open', 'high', 'low', 'close', 'volume']);
        const body = (ast && ast.type === 'Program' && Array.isArray(ast.body)) ? ast.body : [];
        let warnedRes = false;
        body.forEach(stmt => {
            if (!warnedRes && stmt && stmt.type === 'Assign' && RESERVED_OHLCV.has(String(stmt.name || '').toLowerCase())) {
                warnedRes = true;
                warnings.push(`예약어 '${stmt.name}'에 값을 대입하면 기본 캔들 값이 덮어써집니다. 다른 변수명을 권장합니다.`);
            }
        });
        if (scale === 'price' && body.length) {
            const last = body[body.length - 1];
            const expr = (last && last.type === 'Assign') ? last.value : last;
            if (expr && expr.type === 'Call' && ['if', 'iff', '만일'].includes(String(expr.name || '').toLowerCase()) && expr.args && expr.args.length === 3) {
                const falseArg = expr.args[2];
                if (falseArg && falseArg.type === 'Number' && falseArg.value === 0) {
                    warnings.push(`가격 스케일에서 if(조건, 값, 0)은 거짓 구간이 0에 그려져 차트가 눌릴 수 있습니다. 0 대신 na() 사용을 권장합니다.`);
                }
            }
        }
        return warnings;
    }

    function validateExpression(code, params, userFuncsList, scale) {
        const trimmed = String(code || '').trim();
        if (!trimmed) return { ok: false, error: '수식이 비어 있습니다.', line: 1 };
        try {
            const toks = tokenize(trimmed);
            const ast = parse(toks);
            const dummy = makeDummyCandles(80);
            const ctx = buildCandleContext(dummy);
            const builtins = createBuiltins(ctx);
            const env = createBaseEnv(ctx, params);
            const ufMap = buildUserFuncMap(userFuncsList);
            const res = evalAst(ast, ctx, builtins, env, ufMap, 0);
            const series = toSeries(res, ctx.N);
            let finiteCnt = 0;
            for (let i = 0; i < series.length; i++) if (Number.isFinite(series[i])) finiteCnt++;
            return {
                ok: true,
                hasLookahead: !!ctx.hasLookahead,
                warnings: collectSmartWarnings(ast, scale),
                finiteCount: finiteCnt,
                sampleLast: series[series.length - 1]
            };
        } catch (err) {
            return {
                ok: false,
                error: err && err.message ? err.message : String(err),
                line: (err && err.line) || 1
            };
        }
    }

    function validateFormula(formula, userFuncsList) {
        if (!formula || typeof formula !== 'object') {
            return { ok: false, error: '유효하지 않은 수식 객체입니다.' };
        }
        const params = formula.params || {};
        if (formula.kind === 'indicator') {
            const plots = Array.isArray(formula.plots) ? formula.plots : [];
            const hasIr = (p) => !!(p && p.ir && typeof p.ir === 'object');
            const nonEmpty = plots.filter(p => p && (String(p.code || '').trim() || hasIr(p)));
            if (!nonEmpty.length) {
                return { ok: false, error: '최소 1개 이상의 수식을 입력해 주세요.' };
            }
            let hasLookahead = false;
            const warnings = [];
            for (let i = 0; i < plots.length; i++) {
                const p = plots[i];
                if (!p || (!String(p.code || '').trim() && !hasIr(p))) continue;
                if (!String(p.code || '').trim() && hasIr(p)) continue;
                const r = validateExpression(p.code, params, userFuncsList, formula.scale === 'osc' ? 'osc' : 'price');
                if (!r.ok) {
                    return { ok: false, error: `[수식 ${i + 1}${p.name ? ` · ${p.name}` : ''}] ${r.error}`, plotIndex: i, line: r.line };
                }
                if (r.hasLookahead) hasLookahead = true;
                if (r.warnings && r.warnings.length) r.warnings.forEach(w => { if (!warnings.includes(w)) warnings.push(w); });
            }
            // [v150 P2-05] Also validate embedded buySignalCode / sellSignalCode on indicator formulas
            if (String(formula.buySignalCode || '').trim()) {
                const rb = validateExpression(formula.buySignalCode, params, userFuncsList, 'osc');
                if (!rb.ok) return { ok: false, error: `[내장 매수신호] ${rb.error}`, line: rb.line };
                if (rb.hasLookahead) hasLookahead = true;
            }
            if (String(formula.sellSignalCode || '').trim()) {
                const rs = validateExpression(formula.sellSignalCode, params, userFuncsList, 'osc');
                if (!rs.ok) return { ok: false, error: `[내장 매도신호] ${rs.error}`, line: rs.line };
                if (rs.hasLookahead) hasLookahead = true;
            }
            return { ok: true, hasLookahead, warnings, plotCount: nonEmpty.length };
        }
        if (formula.kind === 'signal') {
            if (!String(formula.code || '').trim() && formula.ir && typeof formula.ir === 'object') {
                return { ok: true, hasLookahead: false, warnings: [] };
            }
            return validateExpression(formula.code, params, userFuncsList);
        }
        if (formula.kind === 'shading') {
            const bCode = String(formula.bullCode || '').trim();
            const rCode = String(formula.bearCode || '').trim();
            const hasBIr = !!(formula.bullIr && typeof formula.bullIr === 'object');
            const hasRIr = !!(formula.bearIr && typeof formula.bearIr === 'object');
            if (!bCode && !rCode && !hasBIr && !hasRIr) return { ok: false, error: '강세 수식 또는 약세 수식을 최소 1개 입력하세요.' };
            let hasLookahead = false;
            if (bCode) {
                const rb = validateExpression(bCode, params, userFuncsList);
                if (!rb.ok) return { ok: false, error: `[강세 패턴] ${rb.error}`, line: rb.line };
                if (rb.hasLookahead) hasLookahead = true;
            }
            if (rCode) {
                const rr = validateExpression(rCode, params, userFuncsList);
                if (!rr.ok) return { ok: false, error: `[약세 패턴] ${rr.error}`, line: rr.line };
                if (rr.hasLookahead) hasLookahead = true;
            }
            return { ok: true, hasLookahead };
        }
        if (formula.kind === 'barcolor') {
            const rules = Array.isArray(formula.rules) ? formula.rules : [];
            const nonEmpty = rules.filter(r => r && String(r.code || '').trim());
            if (!nonEmpty.length) {
                return { ok: false, error: '최소 1개 이상의 캔들 색칠 조건식을 입력해 주세요.' };
            }
            let hasLookahead = false;
            const warnings = [];
            for (let i = 0; i < rules.length; i++) {
                const rl = rules[i];
                if (!rl || !String(rl.code || '').trim()) continue;
                const rv = validateExpression(rl.code, params, userFuncsList, 'osc');
                if (!rv.ok) {
                    return { ok: false, error: `[조건 ${i + 1}${rl.name ? ` · ${rl.name}` : ''}] ${rv.error}`, ruleIndex: i, line: rv.line };
                }
                if (rv.hasLookahead) hasLookahead = true;
                if (rv.warnings && rv.warnings.length) rv.warnings.forEach(w => { if (!warnings.includes(w)) warnings.push(w); });
            }
            return { ok: true, hasLookahead, warnings, ruleCount: nonEmpty.length };
        }
        if (formula.kind === 'function') {
            const nm = String(formula.name || '').trim();
            if (!nm || !/^[A-Za-z_\uAC00-\uD7A3][A-Za-z0-9_\uAC00-\uD7A3]*$/.test(nm)) {
                return { ok: false, error: '함수명은 영문/한글/밑줄로 시작해야 하며 공백이 없어야 합니다.' };
            }
            const cyc = detectFunctionCycles(nm, formula.code || '', (userFuncsList || []).filter(u => u.id !== formula.id));
            if (cyc) {
                return { ok: false, error: `순환 호출이 감지되었습니다: ${cyc}` };
            }
            const mockParams = { ...(params || {}) };
            (formula.argNames || []).forEach(a => { if (!(a in mockParams)) mockParams[a] = 14; });
            const vRes = validateExpression(formula.code, mockParams, (userFuncsList || []).filter(u => u.id !== formula.id));
            if (vRes.ok) {
                const testBuiltins = createBuiltins(buildCandleContext(makeDummyCandles(5)));
                if (Object.prototype.hasOwnProperty.call(testBuiltins, nm.toLowerCase())) {
                    vRes.warnings = Array.isArray(vRes.warnings) ? vRes.warnings.slice() : [];
                    vRes.warnings.push(`'${nm}'은(는) 내장 함수와 이름이 같아 내장 함수가 우선 호출됩니다. 'f_${nm}'처럼 고유한 이름을 권장합니다.`);
                }
            }
            return vRes;
        }
        return { ok: false, error: `지원하지 않는 수식 종류(${formula.kind})입니다.` };
    }

    const _candleFpWeak = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    const _irSigWeak = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

    function computeCandlesFingerprint(candles) {
        if (!Array.isArray(candles) || !candles.length) return '0';
        const lastB = candles[candles.length - 1];
        const lastTimeKey = lastB
            ? (typeof lastB.time === 'object' && lastB.time !== null
                ? `${lastB.time.year || ''}-${lastB.time.month || ''}-${lastB.time.day || ''}`
                : String(lastB.time ?? ''))
            : '';
        const snapSig = `${candles.length}|${lastB ? `${lastTimeKey}:${lastB.open}:${lastB.high}:${lastB.low}:${lastB.close}:${lastB.volume}` : ''}`;
        if (_candleFpWeak) {
            const hit = _candleFpWeak.get(candles);
            if (hit && hit.snap === snapSig) return hit.fp;
        }
        let h1 = 2166136261 >>> 0;
        let h2 = 33554467 >>> 0;
        for (let i = 0; i < candles.length; i++) {
            const b = candles[i];
            if (!b) continue;
            const t = typeof b.time === 'number' ? b.time : (typeof b.time === 'string' ? b.time.length + (b.time.charCodeAt(b.time.length - 1) || 0) * 31 : 0);
            const o = Number(b.open) || 0;
            const hi = Number(b.high) || 0;
            const lo = Number(b.low) || 0;
            const cl = Number(b.close) || 0;
            const vo = Number(b.volume) || 0;
            const mix = ((Math.round(o * 100) ^ Math.round(cl * 131)) + (Math.round(hi * 17) ^ Math.round(lo * 53)) + Math.round(vo) + Math.round(t)) | 0;
            h1 = Math.imul(h1 ^ mix, 16777619) >>> 0;
            h2 = Math.imul(h2 ^ ((mix >>> 16) + i), 2246822519) >>> 0;
        }
        const fpRes = `${h1.toString(36)}_${h2.toString(36)}`;
        if (_candleFpWeak) _candleFpWeak.set(candles, { snap: snapSig, fp: fpRes });
        return fpRes;
    }

    function computeCacheSignature(formula, candles, datasetKey, userFuncsList, isOverseas) {
        const n = candles ? candles.length : 0;
        const last = n > 0 ? candles[n - 1] : null;
        const first = n > 0 ? candles[0] : null;
        const fp = computeCandlesFingerprint(candles);
        const fVer = formula.updatedAt || formula.id || '';
        const pStr = JSON.stringify(formula.params || {});
        const exprSig = (c, ir) => {
            if (!Array.isArray(ir)) return String(c || '');
            if (_irSigWeak) {
                const hit = _irSigWeak.get(ir);
                if (hit !== undefined) return hit;
                const s = JSON.stringify(ir);
                _irSigWeak.set(ir, s);
                return s;
            }
            return JSON.stringify(ir);
        };
        const codeStr = formula.kind === 'indicator'
            ? `${formula.scale || 'price'}|` + (formula.plots || []).map(p => (p && p.enabled !== false ? `${p.name || ''}:${p.style || ''}:${p.color || ''}:${p.negColor || ''}:${p.width || ''}:${exprSig(p.code, p.ir)}` : '')).join('|') + `|BS:${exprSig(formula.buySignalCode, formula.buySignalIr)}|SS:${exprSig(formula.sellSignalCode, formula.sellSignalIr)}|BL:${formula.buyLabel || ''}|SL:${formula.sellLabel || ''}`
            : (formula.kind === 'barcolor'
                ? `${formula.alpha || 0.9}|` + (formula.rules || []).map(r => (r && r.enabled !== false ? `${r.name || ''}:${r.color || ''}:${r.tip || ''}:${exprSig(r.code, r.ir)}` : '')).join('|')
                : (formula.kind === 'shading'
                    ? `${formula.bullColor || ''}:${formula.bearColor || ''}:${formula.alpha || ''}|${exprSig(formula.bullCode, formula.bullIr)}|${exprSig(formula.bearCode, formula.bearIr)}`
                    : `${formula.side || ''}:${formula.shape || ''}:${formula.color || ''}|${exprSig(formula.code, formula.ir)}`));
        const ufSig = Array.isArray(userFuncsList) && userFuncsList.length
            ? userFuncsList.map(u => {
                const es = exprSig(u.code, u.ir);
                return `${u.name || ''}:${(u.argNames || []).join(',')}:${u.updatedAt || ''}:${es.length}:${es}`;
            }).join(';')
            : '';
        return `${datasetKey || ''}|${isOverseas ? 'US' : 'KR'}|${n}|${fp}|${first ? first.time : ''}|${last ? `${last.time}:${last.open}:${last.close}:${last.high}:${last.low}:${last.volume}` : ''}|${fVer}|${pStr}|${codeStr.length}:${codeStr}|UF:${ufSig.length}:${ufSig}`;
    }

    function evaluateFormula(formula, candles, userFuncsList, datasetKey, opts) {
        if (!formula || !Array.isArray(candles) || !candles.length) {
            return { ok: false, error: '캔들 데이터 없음' };
        }
        const isOverseas = !!(opts && opts.isOverseas);
        const skipCache = !!(opts && opts.skipCache);
        const sig = skipCache ? '' : computeCacheSignature(formula, candles, datasetKey, userFuncsList, isOverseas);
        if (!skipCache && evalCache.has(sig)) {
            return evalCache.get(sig);
        }

        const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        try {
            const ctx = buildCandleContext(candles, isOverseas);
            const builtins = createBuiltins(ctx);
            const ufMap = buildUserFuncMap(userFuncsList);
            const params = formula.params || {};
            let out;

            if (formula.kind === 'indicator') {
                const plotsOut = [];
                const plots = Array.isArray(formula.plots) ? formula.plots : [];
                for (let i = 0; i < plots.length; i++) {
                    const p = plots[i];
                    if (!p || p.enabled === false || !hasCompiledOrRawExpr(p.code, p.ir)) continue;
                    const ast = resolveAst(p.code, p.ir);
                    const env = createBaseEnv(ctx, params);
                    const raw = evalAst(ast, ctx, builtins, env, ufMap, 0);
                    const values = toSeries(raw, ctx.N);
                    plotsOut.push({
                        index: i,
                        name: p.name || `수식 ${i + 1}`,
                        values,
                        style: p.style || 'line',
                        color: p.color || ['#38bdf8', '#f59e0b', '#a78bfa', '#10b981', '#f43f5e', '#22d3ee', '#fb923c', '#e879f9', '#4ade80', '#fb7185', '#60a5fa', '#facc15'][i % 12],
                        negColor: p.negColor || '',
                        width: Number(p.width) || 1.6
                    });
                }
                let buyIndices = null, sellIndices = null;
                if (hasCompiledOrRawExpr(formula.buySignalCode, formula.buySignalIr)) {
                    const astBuy = resolveAst(formula.buySignalCode, formula.buySignalIr);
                    const serBuy = toSeries(evalAst(astBuy, ctx, builtins, createBaseEnv(ctx, params), ufMap, 0), ctx.N);
                    buyIndices = [];
                    for (let i = 0; i < ctx.N; i++) {
                        if (serBuy[i] !== 0 && Number.isFinite(serBuy[i])) buyIndices.push(i);
                    }
                }
                if (hasCompiledOrRawExpr(formula.sellSignalCode, formula.sellSignalIr)) {
                    const astSell = resolveAst(formula.sellSignalCode, formula.sellSignalIr);
                    const serSell = toSeries(evalAst(astSell, ctx, builtins, createBaseEnv(ctx, params), ufMap, 0), ctx.N);
                    sellIndices = [];
                    for (let i = 0; i < ctx.N; i++) {
                        if (serSell[i] !== 0 && Number.isFinite(serSell[i])) sellIndices.push(i);
                    }
                }
                out = {
                    ok: true,
                    kind: 'indicator',
                    scale: formula.scale === 'osc' ? 'osc' : 'price',
                    plots: plotsOut,
                    buyIndices,
                    sellIndices,
                    buyLabel: formula.buyLabel || '',
                    sellLabel: formula.sellLabel || '',
                    hasLookahead: !!ctx.hasLookahead
                };
            } else if (formula.kind === 'signal') {
                const ast = resolveAst(formula.code, formula.ir);
                const env = createBaseEnv(ctx, params);
                const raw = evalAst(ast, ctx, builtins, env, ufMap, 0);
                const series = toSeries(raw, ctx.N);
                const indices = [];
                for (let i = 0; i < ctx.N; i++) {
                    if (series[i] !== 0 && Number.isFinite(series[i])) indices.push(i);
                }
                out = {
                    ok: true,
                    kind: 'signal',
                    indices,
                    series,
                    side: formula.side === 'sell' ? 'sell' : 'buy',
                    shape: formula.shape || 'arrow',
                    color: formula.color || (formula.side === 'sell' ? '#ef4444' : '#3b82f6'),
                    hasLookahead: !!ctx.hasLookahead
                };
            } else if (formula.kind === 'shading') {
                let bull = null, bear = null;
                if (hasCompiledOrRawExpr(formula.bullCode, formula.bullIr)) {
                    const astB = resolveAst(formula.bullCode, formula.bullIr);
                    bull = toSeries(evalAst(astB, ctx, builtins, createBaseEnv(ctx, params), ufMap, 0), ctx.N);
                }
                if (hasCompiledOrRawExpr(formula.bearCode, formula.bearIr)) {
                    const astR = resolveAst(formula.bearCode, formula.bearIr);
                    bear = toSeries(evalAst(astR, ctx, builtins, createBaseEnv(ctx, params), ufMap, 0), ctx.N);
                }
                out = {
                    ok: true,
                    kind: 'shading',
                    bull,
                    bear,
                    bullColor: formula.bullColor || '#38bdf8',
                    bearColor: formula.bearColor || '#f472b6',
                    alpha: Number.isFinite(Number(formula.alpha)) ? Number(formula.alpha) : 0.14,
                    hasLookahead: !!ctx.hasLookahead
                };
            } else if (formula.kind === 'barcolor') {
                const rulesOut = [];
                const rules = Array.isArray(formula.rules) ? formula.rules : [];
                const bcPal = ['#10b981', '#86efac', '#e11d48', '#fbbf24', '#38bdf8', '#a78bfa', '#fb923c', '#22d3ee', '#e879f9', '#94a3b8'];
                for (let i = 0; i < rules.length; i++) {
                    const rl = rules[i];
                    if (!rl || rl.enabled === false || !hasCompiledOrRawExpr(rl.code, rl.ir)) continue;
                    const astR = resolveAst(rl.code, rl.ir);
                    const vals = toSeries(evalAst(astR, ctx, builtins, createBaseEnv(ctx, params), ufMap, 0), ctx.N);
                    rulesOut.push({
                        index: i,
                        name: rl.name || `조건 ${i + 1}`,
                        color: rl.color || bcPal[i % bcPal.length],
                        tip: rl.tip || '',
                        values: vals
                    });
                }
                out = {
                    ok: true,
                    kind: 'barcolor',
                    rules: rulesOut,
                    alpha: Number.isFinite(Number(formula.alpha)) ? Math.max(0.2, Math.min(1.0, Number(formula.alpha))) : 0.9,
                    hasLookahead: !!ctx.hasLookahead
                };
            } else {
                out = { ok: false, error: '실행 대상이 아닌 수식 종류입니다.' };
            }

            const t1 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            out.computeMs = Math.round((t1 - t0) * 100) / 100;

            if (!skipCache) {
                if (evalCache.size >= MAX_CACHE_ENTRIES) {
                    const firstKey = evalCache.keys().next().value;
                    evalCache.delete(firstKey);
                }
                evalCache.set(sig, out);
            }
            return out;
        } catch (err) {
            return {
                ok: false,
                error: err && err.message ? err.message : String(err),
                line: (err && err.line) || 1
            };
        }
    }

    function detectFunctionCycles(rootName, rootCode, userFuncsList) {
        const rootLow = String(rootName || '').trim().toLowerCase();
        if (!rootLow) return null;
        const graph = new Map();
        graph.set(rootLow, extractReferencedFunctions(rootCode));
        (userFuncsList || []).forEach(uf => {
            if (!uf || !uf.name) return;
            graph.set(String(uf.name).trim().toLowerCase(), extractReferencedFunctionsFromFormula(uf));
        });
        // 3-color DFS: 0=unvisited, 1=in-stack, 2=done (catches both root cycles A->B->A and sub-cycles A->B->C->B)
        const color = new Map();
        const dfs = (node, path) => {
            color.set(node, 1);
            const nexts = graph.get(node) || [];
            for (let i = 0; i < nexts.length; i++) {
                const nx = nexts[i];
                if (!graph.has(nx)) continue;
                const st = color.get(nx) || 0;
                if (st === 1) {
                    const idx = path.indexOf(nx);
                    return [...path.slice(idx >= 0 ? idx : 0), nx].join(' → ');
                }
                if (st === 0) {
                    const hit = dfs(nx, [...path, nx]);
                    if (hit) return hit;
                }
            }
            color.set(node, 2);
            return null;
        };
        return dfs(rootLow, [rootLow]);
    }

    function splitTopLevelArgs(str) {
        const parts = [];
        let cur = '';
        let depth = 0;
        let quote = '';
        for (let i = 0; i < str.length; i++) {
            const ch = str[i];
            if (quote) {
                cur += ch;
                if (ch === quote && str[i - 1] !== '\\') quote = '';
                continue;
            }
            if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
            if (ch === '(' || ch === '[' || ch === '{') { depth++; cur += ch; continue; }
            if (ch === ')' || ch === ']' || ch === '}') { depth = Math.max(0, depth - 1); cur += ch; continue; }
            if (ch === ',' && depth === 0) {
                parts.push(cur.trim());
                cur = '';
                continue;
            }
            cur += ch;
        }
        if (cur.trim()) parts.push(cur.trim());
        return parts;
    }

    function parsePinePlotCall(ln) {
        const m = ln.match(/^plot\s*\(([\s\S]+)\)\s*;?$/i);
        if (!m) return null;
        const args = splitTopLevelArgs(m[1]);
        if (!args.length) return null;
        const expr = args[0].replace(/^series\s*=\s*/i, '').trim();
        let name = '';
        for (let i = 1; i < args.length; i++) {
            const tm = args[i].match(/^(?:title\s*=\s*)?["']([^"']+)["']$/i);
            if (tm) { name = tm[1].trim(); break; }
        }
        return expr ? { expr, name } : null;
    }

    function convertPineCoreToFormula(pineSrc) {
        const raw = String(pineSrc || '').trim();
        if (!raw) return { ok: false, error: '변환할 Pine Script 코드를 붙여넣어 주세요.' };
        const lines = raw.split(/\r?\n/);
        const params = {};
        const bodyLines = [];
        const plotExprs = [];
        const warnings = [];
        let title = 'Pine 변환 커스텀 지표';
        let scale = 'price';

        for (let i = 0; i < lines.length; i++) {
            const ln = lines[i].trim();
            if (!ln || ln.startsWith('//')) continue;
            if (/^\/\/@version/i.test(ln)) continue;
            const indM = ln.match(/^(?:indicator|study)\s*\((.*)\)/i);
            if (indM) {
                const nmM = indM[1].match(/["']([^"']+)["']/);
                if (nmM) title = nmM[1].slice(0, 60);
                if (/overlay\s*=\s*false/i.test(indM[1])) scale = 'osc';
                else if (/overlay\s*=\s*true/i.test(indM[1])) scale = 'price';
                continue;
            }
            if (/\b(?:request\.security|box\.new|line\.new|table\.new|matrix\.|map\.|type\s+)\b/.test(ln)) {
                warnings.push(`${i + 1}줄 고급 Pine 문법은 단순화 또는 생략되었습니다.`);
                continue;
            }
            const inpCallM = ln.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*input(?:\.(?:int|float))?\s*\(([\s\S]+)\)\s*;?$/i);
            if (inpCallM) {
                const inpArgs = splitTopLevelArgs(inpCallM[2]);
                const rawDef = (inpArgs[0] || '').replace(/^defval\s*=\s*/i, '').trim();
                if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(rawDef)) {
                    const numVal = Number(rawDef);
                    if (Number.isFinite(numVal)) {
                        params[inpCallM[1]] = numVal;
                        continue;
                    }
                }
                warnings.push(`${i + 1}줄 input('${rawDef}')은 숫자 상수가 아니어서 수동 확인이 필요합니다.`);
                continue;
            }
            const plotParsed = parsePinePlotCall(ln);
            if (plotParsed) {
                plotExprs.push({ name: plotParsed.name || `수식 ${plotExprs.length + 1}`, expr: plotParsed.expr });
                continue;
            }
            const cleanLn = ln.replace(/\b(?:var|varip)\s+/g, '').replace(/:=/g, '=').replace(/;$/, '');
            bodyLines.push(`${cleanLn};`);
        }

        const prefix = bodyLines.join('\n');
        const plots = [];
        const cols = ['#38bdf8', '#f59e0b', '#a78bfa', '#10b981', '#f43f5e', '#22d3ee', '#fb923c', '#e879f9', '#4ade80', '#fb7185', '#60a5fa', '#facc15'];
        if (plotExprs.length) {
            plotExprs.slice(0, 20).forEach((pe, idx) => {
                plots.push({
                    name: pe.name,
                    code: prefix ? `${prefix}\n${pe.expr}` : pe.expr,
                    style: 'line',
                    color: cols[idx % cols.length],
                    width: 1.6,
                    enabled: true
                });
            });
        } else if (bodyLines.length) {
            const last = bodyLines.pop().replace(/;$/, '');
            plots.push({
                name: '수식 1',
                code: bodyLines.length ? `${bodyLines.join('\n')}\n${last}` : last,
                style: 'line',
                color: cols[0],
                width: 1.6,
                enabled: true
            });
        } else {
            return { ok: false, error: '변환 가능한 수식 줄을 찾지 못했습니다.' };
        }
        return { ok: true, name: title, kind: 'indicator', scale, params, plots, warnings };
    }

    function clearCache() {
        evalCache.clear();
    }

    window.ChartFormulaEngine = {
        VERSION: '2.3.0',
        FUNCTION_DOCS,
        tokenize,
        parse,
        encodeAstToIr,
        compileExpressionToIr,
        decodeIrToAst,
        extractReferencedFunctionsFromIr,
        extractReferencedFunctionsFromFormula,
        extractIdentNamesFromIr,
        validateExpression,
        validateFormula,
        evaluateFormula,
        extractReferencedFunctions,
        detectFunctionCycles,
        convertPineCoreToFormula,
        clearCache
    };
})();
