import FinanceDataReader as fdr
import pandas as pd
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))

def get_index_summary():
    """
    KOSPI, KOSDAQ, 환율 종가 및 등락률, 최근 20일 시세 데이터를 반환합니다.
    """
    end_date = datetime.now(KST)
    start_date = end_date - timedelta(days=60) # 주말 포함 넉넉히 60일 (거래일 기준 20일 확보 위해)
    
    start_str = start_date.strftime('%Y-%m-%d')
    end_str = end_date.strftime('%Y-%m-%d')
    
    indices = {
        'KOSPI': 'KS11',
        'KOSDAQ': 'KQ11',
        'USD_KRW': 'USD/KRW'
    }
    
    results = {}
    
    for key, symbol in indices.items():
        try:
            df = fdr.DataReader(symbol, start_str, end_str)
            if df.empty:
                continue
            
            # 최근 2일 데이터로 등락 계산
            last_close = float(df['Close'].iloc[-1])
            prev_close = float(df['Close'].iloc[-2]) if len(df) > 1 else last_close
            
            change_val = last_close - prev_close
            change_rate = (change_val / prev_close) * 100 if prev_close != 0 else 0
            
            # 거래대금 (환율은 거래대금 없음)
            volume = float(df['Volume'].iloc[-1]) if 'Volume' in df.columns else 0
            
            # 최근 20일 종가 리스트 (미니 차트용)
            recent_prices = df['Close'].tail(20).tolist()
            
            results[key] = {
                'close': last_close,
                'change_val': change_val,
                'change_rate': change_rate,
                'volume': volume,
                'recent_prices': recent_prices
            }
        except Exception as e:
            print(f"Error fetching {symbol}: {e}")

    # [v165 P2-08] Overlay official Naver Hana Bank FX_USDKRW for single-source USD/KRW parity
    try:
        import requests
        r_fx = requests.get("https://m.stock.naver.com/front-api/marketIndex/productDetail?category=exchange&reutersCode=FX_USDKRW", headers={"User-Agent": "Mozilla/5.0"}, timeout=6)
        if r_fx.status_code == 200:
            fx_res = (r_fx.json() or {}).get("result") or {}
            fx_close = float(str(fx_res.get("closePrice") or "0").replace(",", ""))
            fx_chg = float(str(fx_res.get("fluctuations") or "0").replace(",", ""))
            fx_pct = float(str(fx_res.get("fluctuationsRatio") or "0").replace(",", ""))
            # [v167 P1-11] Apply negative sign when Naver fluctuationsType.code indicates decline (4/5)
            ft_code = str((fx_res.get("fluctuationsType") or {}).get("code") or "")
            if ft_code in ("4", "5"):
                fx_chg = -abs(fx_chg)
                fx_pct = -abs(fx_pct)
            if fx_close > 500:
                prev_list = (results.get("USD_KRW") or {}).get("recent_prices") or [fx_close]
                results["USD_KRW"] = {
                    "close": fx_close,
                    "change_val": fx_chg,
                    "change_rate": fx_pct,
                    "volume": 0,
                    "recent_prices": prev_list[:-1] + [fx_close] if len(prev_list) >= 2 else [fx_close],
                }
    except Exception:
        pass
            
    return results

if __name__ == "__main__":
    print(get_index_summary())
