import { describe, expect, it } from "vitest";
import { adx, atr, bollinger, ema, fibonacciLevels, ichimoku, macd, obv, roc, rsi, sma, stochastic, vwap, type Bar } from "../../src/fin/indicators";
import { annualizedReturn, beta, correlation, drawdowns, expectedShortfall, historicalVaR, normInv, sharpe, sortino, stdev, totalReturn } from "../../src/fin/stats";
import { bondDuration, bondPrice, bondYield, breakEven, capm, futureValue, irr, loanPayment, npv, presentValue, realRate, savingsGoalContribution, wacc, xirr } from "../../src/fin/tvm";
import { dcfFcff, dcfSensitivity, ddmTwoStage, gordon, multiplesValuation, reverseDcf, validateDcf, type DcfAssumptions } from "../../src/fin/valuation";
import { computeRatios, derived, type FiscalYear } from "../../src/fin/statements";
import { mwr, replay, twr, type Transaction } from "../../src/fin/portfolio";
import { monteCarlo, runRebalance, runSingleAsset } from "../../src/fin/backtest";
import { matchOrder, newAccount, processOrders } from "../../src/fin/paper";
import { PRESETS, screen, type ScreenRow } from "../../src/fin/screener";

function close(x: number | null, y: number, d = 2) {
  expect(x).not.toBeNull();
  expect(x as number).toBeCloseTo(y, d);
}

describe("moving averages", () => {
  it("SMA", () => expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]));
  it("EMA seeded with SMA", () => expect(ema([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]));
  it("EMA of a constant is the constant", () => expect(ema(new Array(30).fill(7), 10).slice(9).every((v) => Math.abs((v as number) - 7) < 1e-12)).toBe(true));
  it("rejects invalid periods", () => expect(() => sma([1], 0)).toThrow());
});

describe("RSI — Wilder reference example (StockCharts)", () => {
  // Full-precision closes from the StockCharts "RSI" ChartSchool spreadsheet.
  const closes = [44.3389, 44.0902, 44.1497, 43.6124, 44.2779, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931, 46.0328, 45.614, 46.282, 46.282, 46.0028, 46.0328, 46.4116, 46.2222, 45.6439];
  const r = rsi(closes, 14);
  it("is undefined during warm-up", () => expect(r.slice(0, 14).every((v) => v === null)).toBe(true));
  it("first value 70.53", () => close(r[14], 70.53, 1));
  it("following values", () => {
    close(r[15], 66.32, 1);
    close(r[16], 66.55, 1);
    close(r[17], 69.41, 1);
    close(r[18], 66.36, 1);
    close(r[19], 57.97, 1);
  });
});

const mkBars = (closes: number[], spread = 1, vol = 1000): Bar[] =>
  closes.map((c, i) => ({ time: `2024-01-${String(i + 1).padStart(2, "0")}`.slice(0, 10), open: c, high: c + spread, low: c - spread, close: c, volume: vol }));

describe("other indicators", () => {
  const trend = Array.from({ length: 80 }, (_, i) => 100 + i);
  const bars = trend.map((c, i) => ({ time: `d${String(i).padStart(3, "0")}`, open: c - 0.5, high: c + 1, low: c - 1, close: c, volume: 100 }));
  it("Bollinger collapses on constant prices", () => {
    const b = bollinger(new Array(25).fill(10), 20);
    expect(b.upper[24]).toBe(10);
    expect(b.lower[24]).toBe(10);
  });
  it("MACD positive in an uptrend", () => {
    const m = macd(trend);
    expect((m.macd[79] as number) > 0).toBe(true);
    expect(m.signal[33]).not.toBeNull();
    expect(m.signal[32]).toBeNull();
  });
  it("ATR equals constant true range", () => close(atr(bars, 14)[30], 2, 6));
  it("ADX high in a clean trend, +DI > −DI", () => {
    const a = adx(bars, 14);
    expect((a.adx[79] as number) > 50).toBe(true);
    expect((a.plusDI[79] as number) > (a.minusDI[79] as number)).toBe(true);
  });
  it("Stochastic near top in an uptrend", () => expect((stochastic(bars).k[79] as number) > 80).toBe(true));
  it("VWAP of constant typical price", () => expect(vwap(mkBars([10, 10, 10]))[2]).toBeCloseTo(10));
  it("VWAP null without volume", () => expect(vwap([{ time: "a", open: 1, high: 1, low: 1, close: 1, volume: null }])[0]).toBeNull());
  it("OBV", () => expect(obv(mkBars([1, 2, 1, 1]))).toEqual([0, 1000, 0, 0]));
  it("ROC", () => expect(roc([100, 110], 1)[1]).toBeCloseTo(10));
  it("Ichimoku tenkan = mid of 9-period range", () => close(ichimoku(bars).tenkan[20], (bars[20].high + bars[12].low) / 2, 6));
  it("Fibonacci 61.8 %", () => expect(fibonacciLevels(200, 100)[4].price).toBeCloseTo(138.2));
});

describe("statistics", () => {
  it("max drawdown", () => expect(drawdowns([100, 120, 90, 130]).maxDrawdown).toBeCloseTo(-0.25));
  it("total & annualised return", () => {
    expect(totalReturn([0.1, -0.1])).toBeCloseTo(-0.01);
    expect(annualizedReturn(new Array(252).fill(0.0003))).toBeCloseTo(1.0003 ** 252 - 1, 8);
  });
  it("sample stdev", () => expect(stdev([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.13809, 4));
  it("beta of a 2× levered series is 2, correlation 1", () => {
    const m = [0.01, -0.02, 0.015, 0.003, -0.007];
    expect(beta(m.map((x) => 2 * x), m)).toBeCloseTo(2);
    expect(correlation(m.map((x) => 2 * x), m)).toBeCloseTo(1);
  });
  it("VaR / ES ordering", () => {
    const r = Array.from({ length: 100 }, (_, i) => (i - 50) / 1000);
    expect(historicalVaR(r, 0.95)).toBeCloseTo(0.04505, 4);
    expect(expectedShortfall(r, 0.95)).toBeGreaterThan(historicalVaR(r, 0.95));
  });
  it("Sharpe / Sortino sign", () => {
    const r = [0.01, 0.02, -0.005, 0.015, 0.0];
    expect(sharpe(r)).toBeGreaterThan(0);
    expect(sortino(r)).toBeGreaterThan(sharpe(r));
  });
  it("normInv", () => expect(normInv(0.975)).toBeCloseTo(1.959964, 5));
});

describe("time value of money", () => {
  it("FV / PV", () => {
    expect(futureValue(1000, 0.05, 10)).toBeCloseTo(1628.89, 2);
    expect(presentValue(1628.89, 0.05, 10)).toBeCloseTo(1000, 1);
  });
  it("NPV & IRR", () => {
    expect(npv(0.1, [-100, 60, 60])).toBeCloseTo(4.1322, 3);
    expect(irr([-100, 60, 60])).toBeCloseTo(0.130662, 5);
    expect(irr([100, 50])).toBeNaN();
  });
  it("XIRR — Excel documentation example", () => {
    expect(
      xirr([
        { date: "2008-01-01", amount: -10000 },
        { date: "2008-03-01", amount: 2750 },
        { date: "2008-10-30", amount: 4250 },
        { date: "2009-02-15", amount: 3250 },
        { date: "2009-04-01", amount: 2750 },
      ]),
    ).toBeCloseTo(0.373362535, 5);
  });
  it("mortgage payment", () => expect(loanPayment(200000, 0.05, 30)).toBeCloseTo(1073.64, 2));
  it("bond at par, duration & yield round-trip", () => {
    expect(bondPrice(1000, 0.05, 0.05, 5)).toBeCloseTo(1000, 6);
    const d = bondDuration(1000, 0.05, 0.05, 5);
    expect(d.macaulay).toBeCloseTo(4.5460, 3);
    expect(d.modified).toBeCloseTo(4.3295, 3);
    expect(bondYield(bondPrice(100, 0.04, 0.06, 10, 2), 100, 0.04, 10, 2)).toBeCloseTo(0.06, 6);
  });
  it("CAPM, WACC, break-even, Fisher, savings", () => {
    expect(capm(0.03, 1.2, 0.08)).toBeCloseTo(0.09);
    expect(wacc({ equityValue: 600, debtValue: 400, costOfEquity: 0.1, costOfDebt: 0.05, taxRate: 0.25 })).toBeCloseTo(0.075);
    expect(breakEven(10000, 50, 30).units).toBeCloseTo(500);
    expect(realRate(0.05, 0.02)).toBeCloseTo(0.029412, 5);
    expect(savingsGoalContribution(futureValue(0, 0.06, 10, 12, 100), 0, 0.06, 10)).toBeCloseTo(100, 6);
  });
});

const baseDcf: DcfAssumptions = {
  baseRevenue: 1000,
  years: 5,
  revenueGrowth: 0,
  ebitMargin: 0.2,
  taxRate: 0.25,
  daPctRevenue: 0.05,
  capexPctRevenue: 0.05,
  nwcPctRevenue: 0,
  wacc: 0.1,
  terminalGrowth: 0,
  netDebt: 100,
  sharesOutstanding: 10,
};

describe("valuation", () => {
  it("zero-growth DCF equals perpetuity FCFF / WACC", () => {
    const r = dcfFcff(baseDcf);
    expect(r.enterpriseValue).toBeCloseTo(150 / 0.1, 6);
    expect(r.perShare).toBeCloseTo((1500 - 100) / 10, 6);
  });
  it("rejects g ≥ WACC", () => {
    expect(validateDcf({ ...baseDcf, terminalGrowth: 0.1 }).length).toBeGreaterThan(0);
    expect(() => dcfFcff({ ...baseDcf, terminalGrowth: 0.12 })).toThrow();
  });
  it("sensitivity grid has null where invalid and is monotonic in WACC", () => {
    const g = dcfSensitivity(baseDcf, [0.08, 0.1, 0.12], [0.0, 0.1]);
    expect(g[0][1]).toBeNull();
    expect((g[0][0] as number) > (g[2][0] as number)).toBe(true);
  });
  it("reverse DCF recovers the growth used", () => {
    const target = dcfFcff({ ...baseDcf, revenueGrowth: 0.07, terminalGrowth: 0.02 }).perShare;
    expect(reverseDcf({ ...baseDcf, terminalGrowth: 0.02 }, target)).toBeCloseTo(0.07, 5);
  });
  it("Gordon & two-stage DDM", () => {
    expect(gordon(2, 0.08, 0.03)).toBeCloseTo(41.2);
    expect(ddmTwoStage(2, 0.08, 0.03, 5, 0.03)).toBeCloseTo(41.2, 6);
  });
  it("multiples median", () => {
    const m = multiplesValuation(100, [{ name: "a", multiple: 8 }, { name: "b", multiple: 10 }, { name: "c", multiple: 12 }, { name: "d", multiple: null }], "ev", 200, 10);
    expect(m?.medianMultiple).toBe(10);
    expect(m?.perShare).toBe(80);
  });
});

describe("ratios", () => {
  const y: FiscalYear = { fy: 2024, periodEnd: "2024-12-31", currency: "USD", revenue: 1000, costOfRevenue: 600, operatingIncome: 200, da: 50, netIncome: 120, equity: 600, totalAssets: 1500, totalDebt: 300, cash: 100, currentAssets: 500, currentLiabilities: 250, inventory: 100, receivables: 150, payables: 120, interestExpense: 20, incomeTax: 40, pretaxIncome: 160, cfo: 220, capex: 70, dividendsPaid: 48 };
  const r = Object.fromEntries(computeRatios(y, undefined, { marketCap: 2400 }).map((x) => [x.key, x.value]));
  it("derived lines are flagged as calculated", () => {
    const d = derived(y);
    expect(d.grossProfit).toEqual({ value: 400, calculated: true, formula: "Revenue − Cost of revenue" });
    expect(d.ebitda.value).toBe(250);
    expect(d.fcf.value).toBe(150);
    expect(d.netDebt.value).toBe(200);
  });
  it("valuation & profitability", () => {
    expect(r.pe).toBeCloseTo(20);
    expect(r.evEbitda).toBeCloseTo(2600 / 250);
    expect(r.roe).toBeCloseTo(0.2);
    expect(r.roic).toBeCloseTo((200 * 0.75) / 800);
    expect(r.current).toBeCloseTo(2);
    expect(r.quick).toBeCloseTo(1.6);
    expect(r.ndEbitda).toBeCloseTo(0.8);
    expect(r.coverage).toBeCloseTo(10);
    expect(r.payout).toBeCloseTo(0.4);
    expect(r.ccc).toBeCloseTo((0.15 + 100 / 600 - 0.2) * 365);
  });
  it("PER is not computed for losses", () => {
    expect(computeRatios({ ...y, netIncome: -5 }, undefined, { marketCap: 100 }).find((x) => x.key === "pe")?.value).toBeNull();
  });
});

describe("portfolio", () => {
  const base = { portfolioId: "p", currency: "EUR", fxToBase: 1 } as const;
  const txs: Transaction[] = [
    { ...base, id: "1", date: "2024-01-02", type: "DEPOSIT", amount: 5000 },
    { ...base, id: "2", date: "2024-01-03", type: "BUY", symbol: "X", quantity: 10, price: 100 },
    { ...base, id: "3", date: "2024-02-01", type: "BUY", symbol: "X", quantity: 10, price: 120 },
    { ...base, id: "4", date: "2024-03-01", type: "SELL", symbol: "X", quantity: 5, price: 130, fees: 0 },
    { ...base, id: "5", date: "2024-04-01", type: "SPLIT", symbol: "X", quantity: 2 },
    { ...base, id: "6", date: "2024-05-01", type: "DIVIDEND", symbol: "X", amount: 30 },
  ];
  it("weighted average cost, realized P&L, split, dividends", () => {
    const st = replay(txs);
    const p = st.positions.get("X")!;
    expect(st.realizedBase).toBeCloseTo(100);
    expect(p.quantity).toBe(30);
    expect(p.avgCostLocal).toBeCloseTo(55);
    expect(st.dividendsBase).toBe(30);
    expect(st.cashBase).toBeCloseTo(5000 - 2200 + 650 + 30);
  });
  it("rejects selling more than held", () => {
    expect(replay([...txs, { ...base, id: "7", date: "2024-06-01", type: "SELL", symbol: "X", quantity: 999, price: 1 }]).errors.length).toBe(1);
  });
  it("foreign currency cost basis uses historical FX", () => {
    const st = replay([{ id: "a", portfolioId: "p", date: "2024-01-01", type: "BUY", symbol: "US", quantity: 1, price: 100, currency: "USD", fxToBase: 0.9 }]);
    expect(st.positions.get("US")!.costBase).toBeCloseTo(90);
    expect(st.implicitDeposits).toBeCloseTo(90);
  });
  it("TWR neutralises flows", () => {
    expect(twr([{ date: "a", value: 100, flow: 100 }, { date: "b", value: 110, flow: 0 }, { date: "c", value: 220, flow: 100 }])).toBeCloseTo(0.152381, 5);
  });
  it("MWR of a single deposit growing 10 % in one year", () => {
    const st = replay([{ ...base, id: "d", date: "2023-01-01", type: "DEPOSIT", amount: 1000 }]);
    expect(mwr(st, 1100, "2024-01-01")).toBeCloseTo(0.1, 3);
  });
});

describe("backtesting", () => {
  const closes = Array.from({ length: 300 }, (_, i) => 100 * (1 + 0.3 * Math.sin(i / 20)) + i * 0.1);
  const bars: Bar[] = closes.map((c, i) => ({ time: new Date(Date.UTC(2020, 0, 1) + i * 86400000).toISOString().slice(0, 10), open: c, high: c * 1.01, low: c * 0.99, close: c }));
  it("buy & hold without costs tracks the asset from the first open", () => {
    const r = runSingleAsset("T", bars, { strategy: "buyhold", params: {}, initialCapital: 1000, feeBps: 0, slippageBps: 0 });
    expect(r.equity[r.equity.length - 1]).toBeCloseTo((1000 * closes[299]) / bars[1].open, 6);
    expect(r.trades.length).toBe(1);
    expect(r.trades[0].date).toBe(bars[1].time);
  });
  it("no look-ahead: a signal on the last bar is never executed", () => {
    const r = runSingleAsset("T", bars, { strategy: "smaCross", params: { fast: 5, slow: 20 }, initialCapital: 1000, feeBps: 10, slippageBps: 5 });
    expect(r.trades.every((t) => t.date > bars[0].time)).toBe(true);
    expect(r.metrics.fees).toBeGreaterThan(0);
  });
  it("fees reduce performance", () => {
    const a = runSingleAsset("T", bars, { strategy: "rsi", params: {}, initialCapital: 1000, feeBps: 0, slippageBps: 0 });
    const b = runSingleAsset("T", bars, { strategy: "rsi", params: {}, initialCapital: 1000, feeBps: 50, slippageBps: 20 });
    expect(b.equity[299]).toBeLessThanOrEqual(a.equity[299]);
  });
  it("rebalancing keeps weights on common dates", () => {
    const r = runRebalance([{ symbol: "A", bars }, { symbol: "B", bars }], { strategy: "rebalance", params: { rebalanceEvery: "M" }, initialCapital: 1000, feeBps: 0, slippageBps: 0 });
    expect(r.equity[299]).toBeCloseTo(r.benchmark[299] * (bars[0].close / bars[1].open), 4);
  });
  it("Monte Carlo is reproducible and ordered", () => {
    const rets = closes.slice(1).map((c, i) => c / closes[i] - 1);
    const a = monteCarlo(rets, 50, 200);
    const b = monteCarlo(rets, 50, 200);
    expect(a.percentiles[2].path[50]).toBe(b.percentiles[2].path[50]);
    expect(a.percentiles[0].path[50]).toBeLessThanOrEqual(a.percentiles[4].path[50]);
  });
});

describe("paper trading", () => {
  const bars: Bar[] = [
    { time: "2024-01-02", open: 100, high: 102, low: 98, close: 101 },
    { time: "2024-01-03", open: 99, high: 100, low: 95, close: 96 },
    { time: "2024-01-04", open: 90, high: 92, low: 88, close: 91 },
  ];
  it("limit buy fills at the limit when touched, gap stop fills at the open", () => {
    expect(matchOrder({ id: "", symbol: "X", side: "BUY", type: "LIMIT", quantity: 1, limitPrice: 96, createdAt: "", status: "PENDING" }, bars[1])).toBe(96);
    expect(matchOrder({ id: "", symbol: "X", side: "SELL", type: "STOP", quantity: 1, triggerPrice: 93, createdAt: "", status: "PENDING" }, bars[2])).toBe(90);
  });
  it("orders only fill on bars after their creation date", () => {
    const acc = newAccount("a", "t", 1000, "USD", 0, 0);
    acc.orders.push({ id: "o", symbol: "X", side: "BUY", type: "MARKET", quantity: 5, createdAt: "2024-01-02", status: "PENDING" });
    const out = processOrders(acc, () => bars);
    expect(out.orders[0].fill).toEqual({ date: "2024-01-03", price: 99, fee: 0 });
    expect(out.cash).toBe(505);
  });
  it("rejects orders beyond available cash", () => {
    const acc = newAccount("a", "t", 10, "USD", 0, 0);
    acc.orders.push({ id: "o", symbol: "X", side: "BUY", type: "MARKET", quantity: 5, createdAt: "2024-01-01", status: "PENDING" });
    expect(processOrders(acc, () => bars).orders[0].status).toBe("REJECTED");
  });
});

describe("screener", () => {
  const rows: ScreenRow[] = [
    { symbol: "A", name: "A", cls: "equity", pe: 10, pb: 1, evEbitda: 6 },
    { symbol: "B", name: "B", cls: "equity", pe: 30, pb: 5, evEbitda: 20 },
    { symbol: "C", name: "C", cls: "equity", pe: null, pb: 1, evEbitda: 5 },
  ];
  it("value preset keeps only cheap names with data", () => {
    expect(screen(rows, PRESETS.find((p) => p.id === "value")!.query).map((r) => r.symbol)).toEqual(["A"]);
  });
});
