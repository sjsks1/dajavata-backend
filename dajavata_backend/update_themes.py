import asyncio
import aiohttp
from bs4 import BeautifulSoup
import json
import time
import os
import re
import requests
import pandas as pd
import FinanceDataReader as fdr
import numpy as np
import math
import datetime

def clean_nan(obj):
    if isinstance(obj, dict):
        return {k: clean_nan(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [clean_nan(v) for v in obj]
    elif isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj)):
        return None
    return obj

# Create data directory if not exists
os.makedirs("data", exist_ok=True)

def safe_float(v):
    try:
        return float(str(v).replace(',', '').replace('%', '').replace('+', ''))
    except:
        return np.nan

async def fetch_themes_cursor(session, cursor=None):
    url = "https://stock.naver.com/api/stockSecurity/rankings/v2/domestic/themes?sortType=changeRate&size=100&period=daily"
    if cursor:
        url += f"&cursor={cursor}"
    headers = {'User-Agent': 'Mozilla/5.0'}
    
    try:
        async with session.get(url, headers=headers, timeout=10) as res:
            data = await res.json()
            themes = []
            for item in data.get('items', []):
                themes.append({
                    'id': str(item['code']),
                    'name': item['name'],
                    'day1Pos': float(item.get('changeRate', 0))
                })
            next_cursor = data.get('cursor')
            return themes, next_cursor
    except Exception as e:
        print(f"Error fetching themes: {e}")
        return [], None

async def fetch_theme_stocks(session, theme_no, semaphore):
    headers = {'User-Agent': 'Mozilla/5.0'}
    stocks = []
    cursor = None
    async with semaphore:
        for _ in range(5):
            url = f"https://stock.naver.com/api/domestic/market/theme/{theme_no}/stocklist?size=100"
            if cursor:
                url += f"&cursor={cursor}"
            try:
                async with session.get(url, headers=headers, timeout=10) as res:
                    if res.status != 200:
                        break
                    data = await res.json()
                    items = data.get('items', []) if isinstance(data, dict) else (data if isinstance(data, list) else [])
                    for item in items:
                        c = item.get('itemCode') or item.get('itemcode')
                        if c:
                            stocks.append(str(c))
                    if isinstance(data, dict) and data.get('hasNext') and data.get('cursor'):
                        cursor = data.get('cursor')
                    else:
                        break
            except Exception as e:
                print(f"Failed to fetch theme stocks for {theme_no}: {e}")
                break
    return [s for s in stocks if s]

async def fetch_stock_integration(session, code, semaphore):
    url = f"https://m.stock.naver.com/api/stock/{code}/integration"
    headers = {'User-Agent': 'Mozilla/5.0'}
    
    async with semaphore:
        try:
            async with session.get(url, headers=headers, timeout=5) as res:
                data = await res.json()
                result = {'code': code, 'PER': np.nan, 'PBR': np.nan, 'EPS': np.nan}
                if 'totalInfos' in data:
                    for info in data['totalInfos']:
                        info_code = (info.get('code') or '').lower()
                        info_key = (info.get('key') or '').upper()
                        val_str = str(info.get('value', '')).replace('배', '').replace('원', '').replace(',', '').strip()
                        if info_code == 'per' or info_key == 'PER':
                            result['PER'] = safe_float(val_str)
                        elif info_code == 'pbr' or info_key == 'PBR':
                            result['PBR'] = safe_float(val_str)
                        elif info_code == 'eps' or info_key == 'EPS':
                            result['EPS'] = safe_float(val_str)
                return result
        except Exception as e:
            return {'code': code, 'PER': np.nan, 'PBR': np.nan, 'EPS': np.nan}

def fetch_daily_candles(code):
    try:
        url = f"https://fchart.stock.naver.com/sise.nhn?symbol={code}&timeframe=day&count=750&requestType=0"
        res = requests.get(url, headers={'User-Agent': 'Mozilla/5.0'}, timeout=4)
        if res.status_code != 200 or not res.text:
            return pd.DataFrame()
        raw_items = re.findall(r'<item data=[\'"](.*?)[\'"]', res.text)
        if not raw_items:
            return pd.DataFrame()
        records = []
        for it in raw_items:
            parts = it.split('|')
            if len(parts) >= 6:
                records.append({
                    'Date': parts[0],
                    'Open': float(parts[1]),
                    'High': float(parts[2]),
                    'Low': float(parts[3]),
                    'Close': float(parts[4]),
                    'Volume': float(parts[5])
                })
        if not records:
            return pd.DataFrame()
        df = pd.DataFrame(records)
        df['Date'] = pd.to_datetime(df['Date'], format='%Y%m%d', errors='coerce')
        df.set_index('Date', inplace=True)
        return df
    except Exception:
        return pd.DataFrame()

def calculate_stock_metrics(code, df_krx):
    try:
        # Fast direct fetch with 4s timeout (avoid hanging)
        df = fetch_daily_candles(code)
        
        # Fallback to fdr if direct fails
        if df.empty or len(df) < 5:
            try:
                end_date = pd.Timestamp.today()
                start_date = end_date - pd.DateOffset(years=3)
                df = fdr.DataReader(code, start_date.strftime('%Y-%m-%d'), end_date.strftime('%Y-%m-%d'))
            except Exception:
                pass
        
        if df.empty or len(df) < 5:
            return None
            
        current_price = df['Close'].iloc[-1]
        try:
            current_price_f = float(current_price)
        except Exception:
            return None
        if not math.isfinite(current_price_f) or current_price_f <= 0:
            return None
        current_price = current_price_f
        
        # 1일 등락률
        day1 = ((current_price / df['Close'].iloc[-2]) - 1) * 100 if len(df) >= 2 and df['Close'].iloc[-2] > 0 else 0
        
        # 3일 합산
        day3 = ((current_price / df['Close'].iloc[-4]) - 1) * 100 if len(df) >= 4 and df['Close'].iloc[-4] > 0 else 0
        
        # 52주 (거래정지/무거래일의 High=0, Low=0 이상치 제외 + 유효 종가 및 현재가 포함)
        if len(df) > 250:
            cutoff = df.index.max() - pd.DateOffset(weeks=52)
            df_52w = df[df.index >= cutoff]
        else:
            df_52w = df
        valid_h52 = df_52w.loc[df_52w['High'] > 0, 'High']
        valid_l52 = df_52w.loc[df_52w['Low'] > 0, 'Low']
        valid_c52 = df_52w.loc[df_52w['Close'] > 0, 'Close']
        h52_pool = [*valid_h52.tolist(), *valid_c52.tolist(), float(current_price)]
        l52_pool = [*valid_l52.tolist(), *valid_c52.tolist(), float(current_price)]
        high52 = max(h52_pool)
        low52 = min(l52_pool)
        high52_change = max(0.0, ((high52 / current_price) - 1) * 100)
        low52_change = min(0.0, ((low52 / current_price) - 1) * 100)
        # [v134 P0-6] 52주 소외지수 통일: 52주 저점(바닥·소외)=100, 52주 고점(강세)=0
        neglect52 = max(0.0, min(100.0, ((high52 - current_price) / (high52 - low52)) * 100)) if high52 > low52 else 0.0
        
        # 3년 (거래정지/무거래일의 High=0, Low=0 이상치 제외 + 유효 종가 및 현재가 포함)
        valid_h3y = df.loc[df['High'] > 0, 'High']
        valid_l3y = df.loc[df['Low'] > 0, 'Low']
        valid_c3y = df.loc[df['Close'] > 0, 'Close']
        h3y_pool = [*valid_h3y.tolist(), *valid_c3y.tolist(), float(current_price)]
        l3y_pool = [*valid_l3y.tolist(), *valid_c3y.tolist(), float(current_price)]
        high3y = max(h3y_pool)
        low3y = min(l3y_pool)
        high3y_change = max(0.0, ((high3y / current_price) - 1) * 100)
        low3y_change = min(0.0, ((low3y / current_price) - 1) * 100)
        neglect3y = max(0.0, min(100.0, ((high3y - current_price) / (high3y - low3y)) * 100)) if high3y > low3y else 0.0
        
        # 기대수익률 (단순 예시)
        exp_return = max(0.0, high52_change)
        
        # Market Cap & Market (KOSPI/KOSDAQ/KONEX) from KRX ([v140 P2-05] O(1) dict lookup instead of O(N) DataFrame scan)
        marcap = 0
        market_val = ''
        krx_map = getattr(df_krx, '_dajavata_code_map', None)
        if krx_map is None:
            try:
                krx_map = {str(r['Code']): r for r in df_krx.to_dict('records')}
                df_krx._dajavata_code_map = krx_map
            except Exception:
                krx_map = {}
        krx_rec = krx_map.get(str(code))
        if krx_rec is not None:
            raw_mc = krx_rec.get('Marcap', 0)
            try:
                _mc_f = float(raw_mc) if raw_mc is not None else 0.0
                marcap = _mc_f if math.isfinite(_mc_f) and _mc_f >= 0 else 0.0
            except Exception:
                marcap = 0.0
            name = krx_rec.get('Name', code)
            raw_m = krx_rec.get('Market')
            if raw_m is not None and pd.notna(raw_m):
                raw_mkt = str(raw_m).strip().upper()
                if 'KOSPI' in raw_mkt:
                    market_val = 'KOSPI'
                elif 'KOSDAQ' in raw_mkt:
                    market_val = 'KOSDAQ'
                elif 'KONEX' in raw_mkt:
                    market_val = 'KONEX'
                else:
                    market_val = raw_mkt
        else:
            name = code
            
        return {
            'code': code,
            'name': name,
            'market': market_val or 'KRX',
            'current_price': float(current_price),
            'day1': float(day1),
            'day3': float(day3),
            'high52': float(high52_change),
            'low52': float(low52_change),
            'neglect52': float(neglect52),
            'high3y': float(high3y_change),
            'low3y': float(low3y_change),
            'neglect3y': float(neglect3y),
            'expReturn': float(exp_return),
            'marcap': float(marcap),
            '_high52_px': float(high52),
            '_low52_px': float(low52),
            '_high3y_px': float(high3y),
            '_low3y_px': float(low3y),
        }
    except Exception as e:
        return None

async def main():
    print("Starting theme data update pipeline...")
    
    # 1. Fetch KRX Listing for Market Cap and Names
    print("Fetching KRX listing...")
    from fdr_fallback import StockListing
    df_krx = StockListing('KRX')
    
    # 2. Fetch all themes
    print("Fetching themes list...")
    async with aiohttp.ClientSession() as session:
        all_themes = []
        cursor = None
        for i in range(5): # Safely limit to 5 pages
            themes, cursor = await fetch_themes_cursor(session, cursor)
            if not themes:
                break
            all_themes.extend(themes)
            if not cursor:
                break
            await asyncio.sleep(0.5)
            
    print(f"Found {len(all_themes)} themes.")
    
    # Use all themes
    themes_to_process = all_themes
    
    # 3. Fetch stocks for each theme
    print("Fetching stocks for each theme...")
    semaphore = asyncio.Semaphore(10)
    
    async with aiohttp.ClientSession() as session:
        tasks = [fetch_theme_stocks(session, t['id'], semaphore) for t in themes_to_process]
        theme_stocks_results = await asyncio.gather(*tasks)
        
        for theme, stocks in zip(themes_to_process, theme_stocks_results):
            theme['stock_codes'] = stocks
            
    unique_codes = {str(c).strip() for c in df_krx['Code'].tolist() if c and str(c).strip() and str(c).strip().lower() != 'nan'}
    for t in themes_to_process:
        unique_codes.update(str(c).strip() for c in t['stock_codes'] if c and str(c).strip())
        
    unique_codes = sorted(unique_codes)
    print(f"Found {len(unique_codes)} unique stocks.")
    
    # 4. Fetch PER/PBR/EPS for unique stocks
    print("Fetching PER/PBR/EPS...")
    async with aiohttp.ClientSession() as session:
        tasks = [fetch_stock_integration(session, c, semaphore) for c in unique_codes]
        integration_results = await asyncio.gather(*tasks)
        
    integration_dict = {r['code']: r for r in integration_results}
    
    # 5. Calculate historical metrics for unique stocks (Run in ThreadPool to avoid blocking)
    print("Calculating historical metrics with thread pool...")
    stock_metrics_dict = {}
    
    # Get current Korean Standard Time (KST)
    kst_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    kst_update_str = kst_now.strftime("%m.%d %H:%M")

    from concurrent.futures import ThreadPoolExecutor
    loop = asyncio.get_running_loop()

    with ThreadPoolExecutor(max_workers=20) as executor:
        batch_size = 100
        for i in range(0, len(unique_codes), batch_size):
            batch = unique_codes[i:i+batch_size]
            tasks = [loop.run_in_executor(executor, calculate_stock_metrics, code, df_krx) for code in batch]
            results = await asyncio.gather(*tasks)
            for code, metrics in zip(batch, results):
                if metrics:
                    metrics.update(integration_dict.get(code, {})) # merge PBR/PER
                    metrics['update'] = kst_update_str
                    stock_metrics_dict[code] = metrics
            if (i // batch_size) % 5 == 0 or (i + batch_size) >= len(unique_codes):
                print(f"Processed {min(i + batch_size, len(unique_codes))}/{len(unique_codes)} stocks...")

    print(f"Successfully calculated metrics for {len(stock_metrics_dict)}/{len(unique_codes)} stocks.")

    # 완료 시점 KST 타임스탬프 갱신
    kst_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    kst_update_str = kst_now.strftime("%m.%d %H:%M")

    # 5.5. 네이버 실시간 호가/현재가 일괄 동기화 (20개씩 안전 배치 호출 + 하락 부호 보정)
    print("Fetching live real-time prices & change rates from Naver Polling API...")
    async with aiohttp.ClientSession() as poll_session:
        batch_size = 20
        for i in range(0, len(unique_codes), batch_size):
            batch = unique_codes[i:i+batch_size]
            url = f"https://polling.finance.naver.com/api/realtime/domestic/stock/{','.join(batch)}"
            headers = {'User-Agent': 'Mozilla/5.0', 'Referer': 'https://finance.naver.com'}
            try:
                async with poll_session.get(url, headers=headers, timeout=aiohttp.ClientTimeout(total=10)) as p_res:
                    if p_res.status == 200:
                        p_data = await p_res.json()
                        for item in p_data.get('datas', []):
                            c = item.get('itemCode')
                            if not c:
                                continue
                            close_raw = item.get('closePriceRaw') or item.get('closePrice')
                            ratio_raw = item.get('fluctuationsRatioRaw') or item.get('fluctuationsRatio')
                            try:
                                live_price = float(str(close_raw).replace(',', ''))
                            except:
                                live_price = None
                            try:
                                live_day1 = float(str(ratio_raw).replace('%', '').replace('+', '').replace(',', ''))
                                cmp_code = str((item.get('compareToPreviousPrice') or {}).get('code') or item.get('rf') or '')
                                if cmp_code in ('4', '5') and live_day1 > 0:
                                    live_day1 = -live_day1
                            except:
                                live_day1 = None
                            
                            if c in stock_metrics_dict:
                                m_entry = stock_metrics_dict[c]
                                if live_price is not None and live_price > 0:
                                    m_entry['current_price'] = live_price
                                    # 실시간 현재가 오버레이 후 52주/3년 고점·저점·소외지수 정밀 재계산 및 클램프
                                    h52_px = max(float(m_entry.get('_high52_px') or live_price), live_price)
                                    raw_l52 = float(m_entry.get('_low52_px') or 0)
                                    l52_px = min(raw_l52, live_price) if raw_l52 > 0 else live_price
                                    h52_chg = max(0.0, ((h52_px / live_price) - 1.0) * 100.0)
                                    l52_chg = min(0.0, ((l52_px / live_price) - 1.0) * 100.0)
                                    neg52 = max(0.0, min(100.0, ((h52_px - live_price) / (h52_px - l52_px)) * 100.0)) if h52_px > l52_px else 0.0
                                    m_entry['high52'] = float(h52_chg)
                                    m_entry['low52'] = float(l52_chg)
                                    m_entry['neglect52'] = float(neg52)
                                    m_entry['expReturn'] = float(max(0.0, h52_chg))

                                    h3y_px = max(float(m_entry.get('_high3y_px') or h52_px), live_price)
                                    raw_l3y = float(m_entry.get('_low3y_px') or 0)
                                    l3y_px = min(raw_l3y, live_price) if raw_l3y > 0 else live_price
                                    h3y_chg = max(0.0, ((h3y_px / live_price) - 1.0) * 100.0)
                                    l3y_chg = min(0.0, ((l3y_px / live_price) - 1.0) * 100.0)
                                    neg3y = max(0.0, min(100.0, ((h3y_px - live_price) / (h3y_px - l3y_px)) * 100.0)) if h3y_px > l3y_px else 0.0
                                    m_entry['high3y'] = float(h3y_chg)
                                    m_entry['low3y'] = float(l3y_chg)
                                    m_entry['neglect3y'] = float(neg3y)
                                if live_day1 is not None:
                                    m_entry['day1'] = live_day1
                                m_entry['update'] = kst_update_str
                            else:
                                stock_name = item.get('stockName') or c
                                integ_fb = integration_dict.get(c, {})
                                mkt_fb = ''
                                mc_fb = None
                                try:
                                    krx_map_fb = getattr(df_krx, '_dajavata_code_map', None)
                                    if isinstance(krx_map_fb, dict) and c in krx_map_fb:
                                        rec_fb = krx_map_fb[c]
                                        mkt_fb = str(rec_fb.get('Market') or '')
                                        mc_num = float(rec_fb.get('Marcap') or 0)
                                        mc_fb = mc_num if mc_num > 0 else None
                                    else:
                                        _m_rows = df_krx.loc[df_krx['Code'] == c]
                                        if len(_m_rows) > 0:
                                            mkt_fb = str(_m_rows.iloc[0].get('Market') or '')
                                            mc_num = float(_m_rows.iloc[0].get('Marcap') or 0)
                                            mc_fb = mc_num if mc_num > 0 else None
                                except Exception:
                                    mkt_fb = ''
                                stock_metrics_dict[c] = {
                                    'code': c,
                                    'name': stock_name,
                                    'market': mkt_fb,
                                    'current_price': live_price if live_price is not None else 0,
                                    'day1': live_day1 if live_day1 is not None else 0,
                                    'day3': None,
                                    'high52': None,
                                    'low52': None,
                                    'neglect52': None,
                                    'high3y': None,
                                    'low3y': None,
                                    'neglect3y': None,
                                    'expReturn': None,
                                    'marcap': mc_fb,
                                    'PER': integ_fb.get('PER'),
                                    'PBR': integ_fb.get('PBR'),
                                    'EPS': integ_fb.get('EPS'),
                                    'update': kst_update_str
                                }
            except Exception as pe:
                print(f"Error fetching live batch {i}: {pe}")

    # 내부 임시 고점/저점 가격 키 제거 및 최종 클램프 보증
    for m_entry in stock_metrics_dict.values():
        for _pk in ('_high52_px', '_low52_px', '_high3y_px', '_low3y_px'):
            m_entry.pop(_pk, None)
        if m_entry.get('high52') is not None:
            m_entry['high52'] = float(max(0.0, float(m_entry['high52'])))
        if m_entry.get('low52') is not None:
            m_entry['low52'] = float(min(0.0, float(m_entry['low52'])))
        if m_entry.get('neglect52') is not None:
            m_entry['neglect52'] = float(max(0.0, min(100.0, float(m_entry['neglect52']))))
        if m_entry.get('high3y') is not None:
            m_entry['high3y'] = float(max(0.0, float(m_entry['high3y'])))
        if m_entry.get('low3y') is not None:
            m_entry['low3y'] = float(min(0.0, float(m_entry['low3y'])))
        if m_entry.get('neglect3y') is not None:
            m_entry['neglect3y'] = float(max(0.0, min(100.0, float(m_entry['neglect3y']))))
        if m_entry.get('expReturn') is not None:
            m_entry['expReturn'] = float(max(0.0, float(m_entry['expReturn'])))

    print("Aggregating theme metrics...")
    final_themes = []
    theme_details = {}
    
    for theme in themes_to_process:
        codes = theme['stock_codes']
        theme_stock_data = [stock_metrics_dict[c] for c in codes if c in stock_metrics_dict]
        
        if not theme_stock_data:
            continue
            
        df_theme = pd.DataFrame(theme_stock_data)
        
        # Average metrics
        day3_avg = df_theme['day3'].mean()
        high52_avg = df_theme['high52'].mean()
        low52_avg = df_theme['low52'].mean()
        neglect52_avg = df_theme['neglect52'].mean()
        high3y_avg = df_theme['high3y'].mean()
        low3y_avg = df_theme['low3y'].mean()
        neglect3y_avg = df_theme['neglect3y'].mean()
        exp_return_avg = df_theme['expReturn'].mean()
        
        # [v153 U-03] Real quantitative theme composite score (0-100: breadth 40% + 1D/3D momentum 40% + 52W strength 20%)
        try:
            d1_vals = [float(s.get('day1')) for s in theme_stock_data if s.get('day1') is not None]
            breadth_pct = (sum(1 for v in d1_vals if v > 0) / len(d1_vals)) if d1_vals else 0.5
            d1_num = float(theme.get('day1Pos') or 0.0)
            d3_num = float(day3_avg) if pd.notna(day3_avg) else 0.0
            neg52_num = float(neglect52_avg) if pd.notna(neglect52_avg) else 50.0
            mom_score = max(0.0, min(1.0, (d1_num * 0.65 + d3_num * 0.35 + 6.0) / 14.0))
            str52_score = max(0.0, min(1.0, (100.0 - neg52_num) / 100.0))
            comp_score = int(round(max(1.0, min(100.0, breadth_pct * 40.0 + mom_score * 40.0 + str52_score * 20.0))))
        except Exception:
            comp_score = 50

        final_themes.append({
            'name': theme['name'],
            'theme_id': theme['id'],
            'day1Pos': theme['day1Pos'],
            'day3Pos': float(day3_avg),
            'high52': float(high52_avg),
            'low52': float(low52_avg),
            'neglect52': float(neglect52_avg),
            'high3y': float(high3y_avg),
            'low3y': float(low3y_avg),
            'neglect3y': float(neglect3y_avg),
            'expReturn': float(exp_return_avg),
            'score': comp_score,
            'update': kst_update_str
        })
        
        # Save details
        theme_details[theme['name']] = theme_stock_data

    # 7. Save to JSON ([추가 06] 빈 데이터·급감률(-30%)·중복 코드·이상치 가드 적용)
    # 중복 종목코드 제거 및 가격/등락률 sanity 검증
    dedup_stocks = {}
    for st in stock_metrics_dict.values():
        if not isinstance(st, dict):
            continue
        code = str(st.get('code') or '').strip().upper()
        px = st.get('current_price')
        try:
            px_num = float(px) if px is not None else 0.0
        except Exception:
            px_num = 0.0
        if not code or not (px_num > 0):
            continue
        dedup_stocks[code] = st
    all_stocks_list = list(dedup_stocks.values())

    _script_dir = os.path.dirname(os.path.abspath(__file__))
    _base_dir = os.path.dirname(_script_dir) if os.path.basename(_script_dir) == 'dajavata_backend' else _script_dir
    target_dirs = [
        os.path.join(_base_dir, 'data'),
        os.path.join(_base_dir, 'dajavata_backend', 'data'),
        os.path.join(_base_dir, 'dajavata', 'dist', 'data'),
    ]

    def _load_prev_len(fname):
        for td in target_dirs:
            p = os.path.join(td, fname)
            if os.path.exists(p):
                try:
                    with open(p, 'r', encoding='utf-8') as f:
                        prev = json.load(f)
                    if isinstance(prev, (list, dict)):
                        return len(prev)
                except Exception:
                    continue
        return 0

    prev_themes_cnt = _load_prev_len('theme_cache.json')
    prev_stocks_cnt = _load_prev_len('all_stocks.json')
    themes_dropped = prev_themes_cnt >= 20 and len(final_themes) < int(prev_themes_cnt * 0.7)
    stocks_dropped = prev_stocks_cnt >= 100 and len(all_stocks_list) < int(prev_stocks_cnt * 0.7)

    if not final_themes or len(theme_details) == 0 or len(all_stocks_list) == 0:
        print("::warning::[Themes][QualityGuard] Empty theme/stock payload (0 items); skipping overwrite and preserving existing cache.")
        print("⚠️ 테마 또는 종목 상세 데이터가 비어있어(0건) 파일 덮어쓰기를 건너뜁니다 (기존 데이터 100% 보존).")
    elif themes_dropped or stocks_dropped:
        print(f"::warning::[Themes][QualityGuard] Abnormal drop themes {prev_themes_cnt}->{len(final_themes)}, stocks {prev_stocks_cnt}->{len(all_stocks_list)}; preserving existing cache.")
        print(
            f"⚠️ [QualityGuard] 비정상 급감 감지 — 테마 {prev_themes_cnt}->{len(final_themes)}, "
            f"종목 {prev_stocks_cnt}->{len(all_stocks_list)} (-30% 초과). 기존 정상 캐시 보존!"
        )
    else:
        print("Saving to JSON files...")
        # [P3-08 / v133 / v135 P1-15 / v136 P1-20] RRG 실제 과거 거래일 좌표 5거래일 롤링 누적
        # 주말은 직전 금요일 정규화 + 네이버 KOSPI bizdate 우선 사용 + 직전 거래일과 시그니처 완전 동일 시 평일 공휴일 중복 프레임 차단
        rrg_biz_dt = kst_now
        if rrg_biz_dt.weekday() == 5:  # Saturday -> Friday
            rrg_biz_dt = rrg_biz_dt - datetime.timedelta(days=1)
        elif rrg_biz_dt.weekday() == 6:  # Sunday -> Friday
            rrg_biz_dt = rrg_biz_dt - datetime.timedelta(days=2)
        rrg_date = rrg_biz_dt.strftime("%Y-%m-%d")
        try:
            import requests as _req_bz
            _bz_r = _req_bz.get("https://m.stock.naver.com/api/index/KOSPI/integration", headers={"User-Agent": "Mozilla/5.0"}, timeout=4)
            if _bz_r.status_code == 200:
                _bz_d = _bz_r.json() or {}
                _dt_raw = str(((_bz_d.get("dealTrendInfo") or {}).get("bizdate")) or "").strip()
                if len(_dt_raw) == 8 and _dt_raw.isdigit():
                    rrg_date = f"{_dt_raw[:4]}-{_dt_raw[4:6]}-{_dt_raw[6:8]}"
        except Exception:
            pass
        rrg_snap_themes = {}
        for th in final_themes:
            try:
                nm = th.get('name')
                if not nm:
                    continue
                raw_d1 = th.get('day1Pos') if th.get('day1Pos') is not None else th.get('day1')
                raw_d3 = th.get('day3Pos') if th.get('day3Pos') is not None else th.get('day3')
                raw_neg52 = th.get('neglect52')
                raw_rsi = th.get('rsi_d')
                d1 = float(raw_d1) if raw_d1 is not None and not (isinstance(raw_d1, float) and math.isnan(raw_d1)) else 0.0
                d3 = float(raw_d3) if raw_d3 is not None and not (isinstance(raw_d3, float) and math.isnan(raw_d3)) else 0.0
                # [v135 P2-04] neglect52=0.0은 52주 신고가 정상값 — falsy `or 50` 금지
                neg52 = float(raw_neg52) if raw_neg52 is not None and not (isinstance(raw_neg52, float) and math.isnan(raw_neg52)) else 50.0
                rsi_d = float(raw_rsi) if raw_rsi is not None and not (isinstance(raw_rsi, float) and math.isnan(raw_rsi)) else 0.0
                base_pos = 100.0 - neg52
                raw_x = round(base_pos * 0.65 + rsi_d * 0.35, 2) if rsi_d > 10 else round(base_pos, 2)
                raw_y = round(d1 * 0.6 + d3 * 0.4, 2)
                rrg_snap_themes[nm] = {'rawX': raw_x, 'rawY': raw_y, 'd1': round(d1, 2), 'd3': round(d3, 2)}
            except Exception:
                continue
        prev_rrg_hist = []
        for td in target_dirs:
            hp = os.path.join(td, 'rrg_history.json')
            if os.path.exists(hp):
                try:
                    with open(hp, 'r', encoding='utf-8') as f:
                        loaded = json.load(f)
                    if isinstance(loaded, list):
                        prev_rrg_hist = loaded
                    elif isinstance(loaded, dict) and isinstance(loaded.get('days'), list):
                        prev_rrg_hist = loaded['days']
                    break
                except Exception:
                    continue
        hist_by_date = {
            str(d.get('date') or ''): d
            for d in prev_rrg_hist
            if isinstance(d, dict) and len(str(d.get('date') or '')) == 10 and str(d.get('date') or '')[4:5] == '-' and str(d.get('date') or '')[7:8] == '-'
        }
        def _rrg_sig(th_map):
            if not isinstance(th_map, dict):
                return ()
            return tuple((k, round(float((v or {}).get('d1') or 0), 2), round(float((v or {}).get('d3') or 0), 2)) for k, v in sorted(th_map.items())[:20])

        latest_prev_date = max(hist_by_date.keys()) if hist_by_date else None
        is_holiday_dup = bool(
            latest_prev_date
            and latest_prev_date != rrg_date
            and _rrg_sig(hist_by_date[latest_prev_date].get('themes')) == _rrg_sig(rrg_snap_themes)
        )
        if not is_holiday_dup:
            hist_by_date[rrg_date] = {'date': rrg_date, 'themes': rrg_snap_themes}
        else:
            print(f"[RRG] Holiday/unchanged snapshot guard: skipped duplicate {rrg_date} matching {latest_prev_date}")
        sorted_dates = sorted(hist_by_date.keys())[-5:]
        rrg_history_payload = {
            'updated_at': kst_update_str,
            'days': [hist_by_date[dt] for dt in sorted_dates]
        }

        for t_dir in target_dirs:
            os.makedirs(t_dir, exist_ok=True)
            for fname, payload in [
                ('theme_cache.json', clean_nan(final_themes)),
                ('theme_details.json', clean_nan(theme_details)),
                ('all_stocks.json', clean_nan(all_stocks_list)),
                ('rrg_history.json', clean_nan(rrg_history_payload))
            ]:
                target_path = os.path.join(t_dir, fname)
                tmp_path = target_path + '.tmp'
                with open(tmp_path, 'w', encoding='utf-8') as f:
                    json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))
                if os.path.exists(target_path):
                    os.replace(tmp_path, target_path)
                else:
                    os.rename(tmp_path, target_path)
        print(f"Data saved successfully to {target_dirs} ({len(final_themes)} themes, {len(theme_details)} details, {len(all_stocks_list)} stocks).")

    if os.environ.get("SKIP_SUB_HOOKS") != "1":
        try:
            from update_market_indices import collect_market_snapshot, save_snapshot
            save_snapshot(collect_market_snapshot())
        except Exception as mie:
            print(f"[MarketIndices] Update warning: {mie}")
        
    print("Update complete! You can run this script daily.")

if __name__ == "__main__":
    asyncio.run(main())
