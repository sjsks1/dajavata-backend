import os
import time
import requests
from bs4 import BeautifulSoup
from datetime import datetime
from dotenv import load_dotenv
import pandas as pd
from google import genai
from google.genai import types
from playwright.sync_api import sync_playwright
import io

# Load environment variables
load_dotenv()

import FinanceDataReader as fdr
import json
import socket
socket.setdefaulttimeout(10)
from generate_dashboard_images import generate_sector_list_image, generate_market_dashboard_image

def get_today_str(custom_date=None):
    if custom_date:
        clean = str(custom_date).replace("-", "").replace(".", "").strip()
        if len(clean) == 8 and clean.isdigit():
            return clean

    # 1. Try Naver Index Integration API for exact latest market bizdate
    try:
        headers = {'User-Agent': 'Mozilla/5.0'}
        r = requests.get('https://m.stock.naver.com/api/index/KOSPI/integration', headers=headers, timeout=5)
        if r.ok:
            bizdate = r.json().get('dealTrendInfo', {}).get('bizdate')
            if bizdate and len(str(bizdate)) == 8:
                return str(bizdate)
    except Exception:
        pass

    # 2. Fallback: If before 15:30 KST, use previous day; adjust weekends to Friday
    now = datetime.now()
    if now.hour < 15 or (now.hour == 15 and now.minute < 30):
        now = now - pd.Timedelta(days=1)
    if now.weekday() == 5:  # Saturday
        now = now - pd.Timedelta(days=1)
    elif now.weekday() == 6:  # Sunday
        now = now - pd.Timedelta(days=2)
    return now.strftime("%Y%m%d")

def fetch_top_bottom_stocks(date_str, top_n=30, bottom_n=15):
    print(f"[{date_str}] 코스피, 코스닥 등락률 데이터를 가져오는 중...")
    
    try:
        # FinanceDataReader is much more stable than pykrx for listing
        from fdr_fallback import StockListing
        krx = StockListing('KRX')
        
        # Filter only KOSPI and KOSDAQ, exclude KONEX
        combined = krx[krx['Market'].isin(['KOSPI', 'KOSDAQ'])].copy()
        
        # Filter out missing ChagesRatio (note the typo in FDR: ChagesRatio)
        combined = combined.dropna(subset=['ChagesRatio'])
        
        # Remove empty changes
        combined = combined[combined['ChagesRatio'] != 0.0]
        
        # Sort by fluctuation rate
        sorted_df = combined.sort_values(by='ChagesRatio', ascending=False)
        
        top_stocks = sorted_df.head(top_n)
        bottom_stocks = sorted_df.tail(bottom_n)
        
        return top_stocks, bottom_stocks, krx
    except Exception as e:
        print(f"데이터 수집 에러: {e}")
        return pd.DataFrame(), pd.DataFrame(), None

def fetch_after_hours_stocks(krx_df):
    print("시간외 거래 데이터를 수집합니다...")
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(user_agent="Mozilla/5.0")
        
        def get_tables_for_market(market):
            url = f"https://finance.daum.net/domestic/after_hours?market={market}"
            page.goto(url, wait_until="domcontentloaded", timeout=30000)
            time.sleep(2)
            
            # Rise (Default)
            html = page.content()
            rise_df = pd.DataFrame()
            try:
                dfs = pd.read_html(io.StringIO(html))
                for df in dfs:
                    if not df.empty and len(df) > 5 and "종목명" in df.columns[0]:
                        rise_df = df.copy()
                        break
            except Exception:
                pass
                
            # Click Fall
            try:
                page.click('a[href="javascript:void(0)"]:has-text("하락")')
                time.sleep(1)
            except Exception:
                pass
            html = page.content()
            fall_df = pd.DataFrame()
            try:
                dfs = pd.read_html(io.StringIO(html))
                for df in dfs:
                    if not df.empty and len(df) > 5 and "종목명" in df.columns[0]:
                        fall_df = df.copy()
                        break
            except Exception:
                pass
                
            return rise_df, fall_df

        kospi_rise, kospi_fall = get_tables_for_market("KOSPI")
        kosdaq_rise, kosdaq_fall = get_tables_for_market("KOSDAQ")
        browser.close()
        
        # Combine
        def process_df(df):
            if df.empty: return pd.DataFrame()
            df = df.iloc[:, [0, 1, 3]].copy()
            df.columns = ["Name", "Price", "ChangeRate"]
            # Convert ChangeRate "+9.97%" to 9.97
            df["ChangeRate"] = df["ChangeRate"].astype(str).str.replace("%", "").str.replace("+", "").astype(float)
            
            # Lookup ticker from krx_df
            def get_ticker(name):
                if krx_df is not None:
                    matches = krx_df[krx_df['Name'] == name]['Code'].values
                    if len(matches) > 0:
                        return matches[0]
                return "000000"
            df["Code"] = df["Name"].apply(get_ticker)
            return df

        kr = process_df(kospi_rise)
        kf = process_df(kospi_fall)
        qr = process_df(kosdaq_rise)
        qf = process_df(kosdaq_fall)
        
        all_rise = pd.concat([kr, qr]).drop_duplicates(subset=["Name"]).sort_values(by="ChangeRate", ascending=False).head(20)
        all_fall = pd.concat([kf, qf]).drop_duplicates(subset=["Name"]).sort_values(by="ChangeRate", ascending=True)
        all_fall = all_fall[all_fall["ChangeRate"] < 0].head(10)
        
        return all_rise, all_fall

_NEWS_CACHE = {}

def scrape_recent_info(ticker, stock_name, limit=2):
    """
    구글 뉴스 RSS 및 네이버 금융 전자공시(NOTICE)를 수집하고, 
    기사 및 공시 본문을 스크래핑하여 정확성을 높입니다 (토큰 비용 없음).
    """
    if ticker in _NEWS_CACHE:
        return _NEWS_CACHE[ticker]
    headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
    info_list = []
    
    # 1. Fetch Google News (특징주 / 상한가 / 급락) 본문 추출
    try:
        import urllib.parse
        import trafilatura
        from googlenewsdecoder import new_decoderv1
        
        query = urllib.parse.quote(f'"{stock_name}"')
        url_news = f"https://news.google.com/rss/search?q={query}&hl=ko&gl=KR&ceid=KR:ko"
        res = requests.get(url_news, headers=headers, timeout=5)
        soup = BeautifulSoup(res.text, 'xml')
        for item in soup.find_all('item')[:limit]:
            title = item.title.text if item.title else ""
            gn_link = item.link.text if item.link else ""
            
            body_text = "내용 추출 불가"
            if gn_link:
                try:
                    decoded = new_decoderv1(gn_link)
                    if decoded.get("status"):
                        real_url = decoded.get("decoded_url")
                        downloaded = trafilatura.fetch_url(real_url)
                        if downloaded:
                            extracted = trafilatura.extract(downloaded)
                            if extracted:
                                clean_text = ' '.join(extracted.split())
                                body_text = clean_text[:400] + "..." if len(clean_text) > 400 else clean_text
                except Exception as ex:
                    print(f"Trafilatura error for {stock_name}: {ex}")
                    
            info_list.append(f"[뉴스] 제목: {title.strip()} | 본문 요약: {body_text}")
    except Exception as e:
        print(f"Google News Fetch Error for {stock_name}: {e}")
        pass
        
    # 2. Fetch Notices (공시) 본문 추출
    try:
        import trafilatura
        url_notice = f"https://finance.naver.com/item/news_notice.naver?code={ticker}&page=1"
        res = requests.get(url_notice, headers=headers, timeout=5)
        soup = BeautifulSoup(res.content.decode('euc-kr', 'replace'), 'html.parser')
        for a in soup.select('.title a')[:limit]:
            title = a.text.strip()
            link_href = a.get('href')
            
            body_text = "공시 내용 추출 불가"
            if link_href:
                try:
                    full_link = "https://finance.naver.com" + link_href
                    downloaded = trafilatura.fetch_url(full_link)
                    if downloaded:
                        extracted = trafilatura.extract(downloaded)
                        if extracted:
                            clean_text = ' '.join(extracted.split())
                            body_text = clean_text[:300] + "..." if len(clean_text) > 300 else clean_text
                except Exception:
                    pass
            
            info_list.append(f"[공시] 제목: {title} | 주요내용: {body_text}")
    except Exception:
        pass
        
    _NEWS_CACHE[ticker] = info_list
    return info_list

def fetch_market_dashboard_data(krx, date_str=None):
    target_str = date_str if date_str else get_today_str()
    try:
        target_dt = datetime.strptime(target_str, '%Y%m%d')
    except Exception:
        target_dt = datetime.today()
    start_str = (target_dt - pd.Timedelta(days=10)).strftime('%Y-%m-%d')
    end_str = target_dt.strftime('%Y-%m-%d')

    market_data = {
        "date": target_dt.strftime('%Y년 %m월 %d일'),
        "summary_headline": "오늘의 시장 핵심 요약",
        "kospi": {"close": "0", "change_val": "+0", "change_pct": "0%", "volume": "0조", "up": 0, "down": 0, "flat": 0},
        "kosdaq": {"close": "0", "change_val": "+0", "change_pct": "0%", "volume": "0조", "up": 0, "down": 0, "flat": 0},
        "usd_krw": {"close": "0", "change_val": "+0", "change_pct": "0%"},
        "flow_kospi": {"retail": "0", "foreign": "0", "inst": "0"},
        "flow_kosdaq": {"retail": "0", "foreign": "0", "inst": "0"}
    }
    
    try:
        kospi = fdr.DataReader('KS11', start_str, end_str)
        if not kospi.empty:
            row = kospi.iloc[-1]
            val = float(row.get('Comp', 0)) if pd.notna(row.get('Comp', 0)) else 0.0
            sign = "+" if val > 0 else ""
            market_data['kospi'].update({
                "close": f"{row['Close']:,.2f}",
                "change_val": f"{sign}{val:,.2f}",
                "change_pct": f"{sign}{row.get('Change', 0)*100:.2f}%",
                "volume": f"{row.get('Amount', 0)/1000000000000:.2f}조"
            })
            
        kosdaq = fdr.DataReader('KQ11', start_str, end_str)
        if not kosdaq.empty:
            row = kosdaq.iloc[-1]
            val = float(row.get('Comp', 0)) if pd.notna(row.get('Comp', 0)) else 0.0
            sign = "+" if val > 0 else ""
            market_data['kosdaq'].update({
                "close": f"{row['Close']:,.2f}",
                "change_val": f"{sign}{val:,.2f}",
                "change_pct": f"{sign}{row.get('Change', 0)*100:.2f}%",
                "volume": f"{row.get('Amount', 0)/1000000000000:.2f}조"
            })
            
        usd = fdr.DataReader('USD/KRW', start_str)
        if not usd.empty:
            usd_filtered = usd[usd.index <= end_str]
            if usd_filtered.empty:
                usd_filtered = usd
            row = usd_filtered.iloc[-1]
            prev_close = float(usd_filtered.iloc[-2]['Close']) if len(usd_filtered) >= 2 else float(row['Open'])
            change = float(row['Close']) - prev_close if pd.notna(prev_close) else 0.0
            sign = "+" if change > 0 else ""
            pct = f"{(change/prev_close)*100:.2f}%" if pd.notna(prev_close) and prev_close != 0 else "0%"
            market_data['usd_krw'].update({
                "close": f"{row['Close']:,.2f}",
                "change_val": f"{sign}{change:,.2f}",
                "change_pct": f"{sign}{pct}"
            })
    except Exception as e:
        print("Index error:", e)

    def fmt_flow(val):
        if val is None:
            return "0억"
        s = str(val).strip()
        if not s or s == "0":
            return "0억"
        return s if s.endswith("억") or s.endswith("조") else f"{s}억"

    try:
        headers = {'User-Agent': 'Mozilla/5.0'}
        res_kp = requests.get("https://m.stock.naver.com/api/index/KOSPI/integration", headers=headers, timeout=5)
        if res_kp.ok:
            kp_json = res_kp.json()
            dt_kp = kp_json.get("dealTrendInfo") or {}
            if dt_kp:
                market_data['flow_kospi']['retail'] = fmt_flow(dt_kp.get('personalValue'))
                market_data['flow_kospi']['foreign'] = fmt_flow(dt_kp.get('foreignValue'))
                market_data['flow_kospi']['inst'] = fmt_flow(dt_kp.get('institutionalValue'))
            ud_kp = kp_json.get("upDownStockInfo") or {}
            if ud_kp:
                market_data['kospi']['up'] = int(str(ud_kp.get('upperCount', 0)).replace(',', '')) + int(str(ud_kp.get('riseCount', 0)).replace(',', ''))
                market_data['kospi']['down'] = int(str(ud_kp.get('lowerCount', 0)).replace(',', '')) + int(str(ud_kp.get('fallCount', 0)).replace(',', ''))

        res_kq = requests.get("https://m.stock.naver.com/api/index/KOSDAQ/integration", headers=headers, timeout=5)
        if res_kq.ok:
            kq_json = res_kq.json()
            dt_kq = kq_json.get("dealTrendInfo") or {}
            if dt_kq:
                market_data['flow_kosdaq']['retail'] = fmt_flow(dt_kq.get('personalValue'))
                market_data['flow_kosdaq']['foreign'] = fmt_flow(dt_kq.get('foreignValue'))
                market_data['flow_kosdaq']['inst'] = fmt_flow(dt_kq.get('institutionalValue'))
            ud_kq = kq_json.get("upDownStockInfo") or {}
            if ud_kq:
                market_data['kosdaq']['up'] = int(str(ud_kq.get('upperCount', 0)).replace(',', '')) + int(str(ud_kq.get('riseCount', 0)).replace(',', ''))
                market_data['kosdaq']['down'] = int(str(ud_kq.get('lowerCount', 0)).replace(',', '')) + int(str(ud_kq.get('fallCount', 0)).replace(',', ''))
    except Exception as e:
        print("Flow error:", e)
        
    try:
        if krx is not None and not krx.empty:
            if market_data['kospi']['up'] == 0:
                market_data['kospi']['up'] = len(krx[(krx['Market'] == 'KOSPI') & (krx['ChagesRatio'] > 0)])
            if market_data['kospi']['down'] == 0:
                market_data['kospi']['down'] = len(krx[(krx['Market'] == 'KOSPI') & (krx['ChagesRatio'] < 0)])
            if market_data['kosdaq']['up'] == 0:
                market_data['kosdaq']['up'] = len(krx[(krx['Market'] == 'KOSDAQ') & (krx['ChagesRatio'] > 0)])
            if market_data['kosdaq']['down'] == 0:
                market_data['kosdaq']['down'] = len(krx[(krx['Market'] == 'KOSDAQ') & (krx['ChagesRatio'] < 0)])
    except Exception as e:
        print("Up/Down error:", e)
        
    return market_data

def generate_ai_report(top_stocks, after_hours_rise, after_hours_fall, date_str):
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key or "입력" in api_key:
        print("GEMINI_API_KEY가 설정되지 않았습니다.")
        return None
        
    client = genai.Client(api_key=api_key)
    
    prompt_text = f"당일({date_str}) 주식 시장의 상한가 및 급등 종목 30개와, 시간외 특이종목 상승 20개, 하락 10개 종목입니다.\n"
    prompt_text += "제공된 각 종목별 최신 뉴스 헤드라인과 본문 요약, 공시 내용, 그리고 AI가 가진 주식 시장 지식을 총동원하여, 종목이 왜 상승/하락했는지 상세하게 분석해주세요.\n"
    prompt_text += "응답은 반드시 아래 형식의 순수 JSON 문자열로만 출력하세요 (```json 등의 마크다운을 포함하지 마세요).\n"
    prompt_text += "{\n"
    prompt_text += '  "sector_analysis": [\n'
    prompt_text += '    {\n'
    prompt_text += '      "title": "섹터명 (예: 제약/바이오, 희토류 등)",\n'
    prompt_text += '      "description": "해당 섹터의 상승 이유 및 테마 동향을 구체적 팩트 위주로 1~2줄 요약",\n'
    prompt_text += '      "stocks": "관련 종목명 나열 (예: 네오이뮨텍, 제넥신)"\n'
    prompt_text += '    }\n'
    prompt_text += '  ],\n'
    prompt_text += '  "top_bottom_text": "여기에 특징주 텍스트를 작성하세요. 포맷은 반드시 아래를 따르세요:\\n\\n☑️ [날짜] 상한가 및 급등주\\n\\n종목명\\n(종목코드)\\n(+등락률%)\\n상승 또는 하락 상세 이유\\n\\n(종목마다 한 줄씩 띄우고 위 4줄 포맷 반복)\\n\\n☑️ 시간외 특이종목\\n\\n종목명\\n(종목코드)\\n(+등락률%)\\n상승 또는 하락 상세 이유"\n'
    prompt_text += "}\n\n"
    
    # Prefetch all stock news in parallel (max_workers=10) for 5x speed
    from concurrent.futures import ThreadPoolExecutor
    unique_targets = {}
    for df_part in [top_stocks, after_hours_rise, after_hours_fall]:
        if df_part is not None and not df_part.empty:
            for _, row in df_part.iterrows():
                unique_targets[row['Code']] = row['Name']

    print(f"총 {len(unique_targets)}개 종목 뉴스 및 공시 병렬 수집 중...")
    with ThreadPoolExecutor(max_workers=10) as ex:
        list(ex.map(lambda item: scrape_recent_info(item[0], item[1]), unique_targets.items()))

    prompt_text += "--- [데이터] ---\n"
    prompt_text += "■ 상한가 및 급등 종목 30개\n"
    for _, row in top_stocks.iterrows():
        ticker = row['Code']
        stock_name = row['Name']
        change_rate = row['ChagesRatio']
        news = scrape_recent_info(ticker, stock_name)
        prompt_text += f"- {stock_name} ({ticker}): {change_rate:.2f}%\n"
        if news:
            prompt_text += f"  주요 데이터: {', '.join(news)}\n"
            
    prompt_text += "\n■ 시간외 상승 20개\n"
    for _, row in after_hours_rise.iterrows():
        ticker = row['Code']
        stock_name = row['Name']
        change_rate = row['ChangeRate']
        news = scrape_recent_info(ticker, stock_name)
        prompt_text += f"- {stock_name} ({ticker}): {change_rate:.2f}%\n"
        if news:
            prompt_text += f"  주요 데이터: {', '.join(news)}\n"

    prompt_text += "\n■ 시간외 하락 10개\n"
    for _, row in after_hours_fall.iterrows():
        ticker = row['Code']
        stock_name = row['Name']
        change_rate = row['ChangeRate']
        news = scrape_recent_info(ticker, stock_name)
        prompt_text += f"- {stock_name} ({ticker}): {change_rate:.2f}%\n"
        if news:
            prompt_text += f"  주요 데이터: {', '.join(news)}\n"

    print(f"Gemini AI에게 분석을 요청하는 중... (프롬프트 길이: {len(prompt_text)}자)")
    
    print("[AI 리포트 생성 시작]...")
    models_to_try = ['gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.7-flash']
    raw_text = None
    
    for model_name in models_to_try:
        try:
            print(f"[{model_name}] 모델로 생성을 시도합니다...")
            api_url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_name}:generateContent?key={api_key}"
            payload = {
                "contents": [{"parts": [{"text": prompt_text}]}],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "temperature": 0.7
                }
            }
            resp = requests.post(api_url, json=payload, timeout=75)
            if resp.ok:
                resp_json = resp.json()
                raw_text = resp_json["candidates"][0]["content"]["parts"][0]["text"]
                print(f"[{model_name}] 리포트 생성 완료!")
                break
            else:
                print(f"[{model_name}] API 에러 ({resp.status_code}): {resp.text[:200]}")
        except Exception as e:
            print(f"[{model_name}] 호출 에러: {e}")
        time.sleep(1)
            
    if raw_text is None:
        print("모든 모델에서 리포트 생성에 실패했습니다.")
        return None
        
    try:
        if "```json" in raw_text:
            raw_text = raw_text.split("```json")[1].split("```")[0].strip()
        elif "```" in raw_text:
            raw_text = raw_text.split("```")[1].strip()
            
        parsed_data = json.loads(raw_text)
        return parsed_data
    except Exception as e:
        print(f"JSON 파싱 에러: {e}")
        return None

def send_telegram_message(text=None, image_path=None, target_chat_id=None):
    bot_token = os.getenv("TELEGRAM_BOT_TOKEN")
    chat_id = target_chat_id if target_chat_id else os.getenv("TELEGRAM_CHAT_ID")
    
    if not bot_token or not chat_id or "입력" in bot_token:
        print("Telegram 설정이 완료되지 않았습니다.")
        return
        
    # Send Image if available
    images_to_send = []
    if image_path:
        if isinstance(image_path, list):
            images_to_send = image_path
        else:
            images_to_send = [image_path]
            
    for img in images_to_send:
        if img and os.path.exists(img):
            photo_url = f"https://api.telegram.org/bot{bot_token}/sendPhoto"
            try:
                with open(img, 'rb') as photo:
                    files = {'photo': photo}
                    data = {'chat_id': chat_id}
                    res = requests.post(photo_url, data=data, files=files)
                    if not res.ok:
                        print(f"Telegram 이미지 발송 실패 ({img}): {res.text}")
            except Exception as e:
                print(f"Telegram 이미지 에러 ({img}): {e}")
            time.sleep(1)
            
    # Send Text if available
    if text:
        text_url = f"https://api.telegram.org/bot{bot_token}/sendMessage"
        
        # Split text into chunks of 4000 characters to avoid Telegram's 4096 limit
        chunk_size = 4000
        chunks = [text[i:i+chunk_size] for i in range(0, len(text), chunk_size)]
        
        for chunk in chunks:
            payload = {
                "chat_id": chat_id,
                "text": chunk,
                "parse_mode": "Markdown"
            }
            try:
                response = requests.post(text_url, json=payload)
                if not response.ok:
                    # Fallback to plain text if Markdown entity parsing fails
                    payload.pop("parse_mode", None)
                    response2 = requests.post(text_url, json=payload)
                    if not response2.ok:
                        print(f"Telegram 텍스트 발송 실패: {response2.text}")
            except Exception as e:
                print(f"Telegram 텍스트 에러: {e}")
            time.sleep(1) # Sleep slightly between chunks

if __name__ == "__main__":
    import sys
    import io
    # Fix console emoji encoding error on Windows
    sys.stdout = io.TextIOWrapper(sys.stdout.detach(), encoding='utf-8', line_buffering=True)
    
    target_chat_id = None
    custom_date = None
    for arg in sys.argv[1:]:
        clean_arg = arg.replace("-", "").replace(".", "").strip()
        if len(clean_arg) == 8 and clean_arg.isdigit() and clean_arg.startswith("20"):
            custom_date = clean_arg
        else:
            target_chat_id = arg
    
    today_str = get_today_str(custom_date)
    # 1. 오늘 날짜 및 등락률 랭킹 가져오기
    top_stocks, bottom_stocks, krx_df = fetch_top_bottom_stocks(today_str, top_n=30, bottom_n=15)
    
    if top_stocks.empty:
        print("데이터를 불러오지 못해 종료합니다.")
        sys.exit(1)
        
    print("시간외 데이터 수집 시작...")
    after_hours_rise, after_hours_fall = fetch_after_hours_stocks(krx_df)
    print("시간외 데이터 수집 완료.")
    
    print("관련 뉴스 수집 및 AI 리포트 생성 시작...")
    report_data = generate_ai_report(top_stocks, after_hours_rise, after_hours_fall, today_str)
    
    if report_data and isinstance(report_data, dict):
        print("\n[리포트 생성 성공. 이미지 렌더링 중...]\n")
        
        images = []
        market_data = None
        
        # 1. 마켓 대시보드 이미지
        try:
            print("마켓 대시보드 데이터 수집 중...")
            market_data = fetch_market_dashboard_data(krx_df, today_str)
            
            # AI 요약문 추출
            if "top_bottom_text" in report_data:
                first_line = report_data["top_bottom_text"].split('\n')[0][:50]
                market_data["summary_headline"] = first_line + "..."
                
            dashboard_img = generate_market_dashboard_image(market_data, "market_dashboard.png")
            if dashboard_img:
                images.append(dashboard_img)
                print(f"대시보드 이미지 생성 완료: {dashboard_img}")
        except Exception as e:
            print(f"대시보드 이미지 생성 실패: {e}")
            
        # 2. 섹터 이미지
        if "sector_analysis" in report_data:
            try:
                date_lbl = market_data.get("date") if market_data else None
                sector_img = generate_sector_list_image(report_data["sector_analysis"], "sector_list.png", date_label=date_lbl)
                if sector_img:
                    images.append(sector_img)
                    print(f"섹터 이미지 생성 완료: {sector_img}")
            except Exception as e:
                print(f"섹터 이미지 생성 실패: {e}")
                
        text_report = report_data.get("top_bottom_text", "")
        
        # 4. 텔레그램 발송
        send_telegram_message(text=text_report, image_path=images, target_chat_id=target_chat_id)

        # 5. 다자바타 홈페이지 메인 홈 AI 데일리 시황 카드용 JSON 자동 내보내기 (실패해도 텔레그램 발송에 무영향)
        try:
            date_lbl = (market_data.get("date") if market_data else "") or datetime.now().strftime("%Y-%m-%d")
            summary_lines = [ln.strip() for ln in str(text_report or "").splitlines() if ln.strip()]
            bullets = []
            sec_summaries = []
            for sec in (report_data.get("sector_analysis") or [])[:4]:
                if isinstance(sec, dict):
                    s_title = str(sec.get("title") or sec.get("name") or "").strip()
                    s_desc = str(sec.get("description") or sec.get("change") or sec.get("rate") or "").strip()
                    if s_title:
                        bullets.append(f"{s_title}: {s_desc[:70]}".strip(": "))
                        if s_desc:
                            sec_summaries.append(f"[{s_title}] {s_desc}")
            # [v215 B7] 상한가/급등주 텍스트는 전용 upper_limit_alert.json에 분리 저장하고,
            # daily_briefing.json에는 충분한 섹터 요약(summary >= 40자 & bullets >= 1)이 있을 때만 기록
            base_dir = os.path.dirname(os.path.abspath(__file__))
            upper_payload = {
                "date": date_lbl,
                "updated_at": datetime.now().strftime("%H:%M KST"),
                "headline": (summary_lines[0][:90] if summary_lines else f"{date_lbl} 상한가 및 급등주"),
                "summary": " ".join(summary_lines[1:12])[:280],
            }
            for rel_d in ["data", os.path.join("dajavata_backend", "data"), os.path.join("dajavata", "dist", "data")]:
                out_dir = os.path.join(base_dir, rel_d)
                os.makedirs(out_dir, exist_ok=True)
                with open(os.path.join(out_dir, "upper_limit_alert.json"), "w", encoding="utf-8") as uf:
                    json.dump(upper_payload, uf, ensure_ascii=False, indent=2)

            rich_summary = " ".join(sec_summaries)[:280]
            if len(rich_summary) >= 40 and bullets:
                headline = f"{date_lbl} 국내 증시 주도 섹터·특징주 AI 브리핑"
                briefing_payload = {
                    "date": date_lbl,
                    "updated_at": datetime.now().strftime("%H:%M KST"),
                    "headline": headline,
                    "summary": rich_summary,
                    "bullets": bullets
                }
                for rel_d in ["data", os.path.join("dajavata_backend", "data"), os.path.join("dajavata", "dist", "data")]:
                    out_dir = os.path.join(base_dir, rel_d)
                    os.makedirs(out_dir, exist_ok=True)
                    with open(os.path.join(out_dir, "daily_briefing.json"), "w", encoding="utf-8") as bf:
                        json.dump(briefing_payload, bf, ensure_ascii=False, indent=2)
                print("홈페이지 AI 데일리 시황 JSON(daily_briefing.json) 3개 디렉터리 동기화 완료.")
            else:
                print("홈페이지 daily_briefing.json 스키마 미달 — 기존 정상 시황 보존, upper_limit_alert.json만 갱신.")
        except Exception as be:
            print(f"홈페이지 daily_briefing.json 저장 경고 (무시됨): {be}")

        print("모든 작업이 완료되었습니다.")
    else:
        print("리포트 생성에 실패했습니다.")

