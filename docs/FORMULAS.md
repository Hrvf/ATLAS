# Formules utilisées par ATLAS

Conventions : taux décimaux (0,05 = 5 %), 252 séances par an, rendements simples quotidiens `rₜ = Pₜ/Pₜ₋₁ − 1` sauf mention. Code : `src/fin/`. Tests : `tests/unit/fin.test.ts`.

## Indicateurs techniques (`indicators.ts`)

| Indicateur | Définition |
|---|---|
| SMA(n) | moyenne arithmétique des n dernières clôtures |
| EMA(n) | α = 2/(n+1) ; amorcée par la SMA des n premières valeurs ; EMAₜ = α·Pₜ + (1−α)·EMAₜ₋₁ |
| Lissage de Wilder | α = 1/n, amorcé par la moyenne des n premières valeurs |
| RSI(14) | gains/pertes lissés Wilder ; RS = gain moyen / perte moyenne ; RSI = 100 − 100/(1+RS) (validé contre l'exemple StockCharts) |
| MACD | EMA12 − EMA26 ; signal = EMA9 du MACD ; histogramme = MACD − signal |
| Bollinger | SMA20 ± 2 × écart-type (population) sur 20 |
| True Range | max(H−L, |H−Cₜ₋₁|, |L−Cₜ₋₁|) ; ATR = Wilder(TR, 14) |
| ADX | +DM/−DM, lissage Wilder, +DI = 100·+DM/ATR, DX = 100·|+DI − −DI|/(+DI + −DI), ADX = Wilder(DX) |
| Stochastique lent | %K brut = 100·(C − Lₙ)/(Hₙ − Lₙ) sur 14, %K = SMA3, %D = SMA3 de %K |
| VWAP | Σ(prix typique × volume)/Σ volume, cumulé depuis le début de la fenêtre affichée (ancré) ; indisponible sans volume |
| OBV | cumul de ±volume selon le sens de la clôture |
| ROC(n) | 100·(Pₜ/Pₜ₋ₙ − 1) ; Momentum(n) = Pₜ − Pₜ₋ₙ |
| Ichimoku | Tenkan = (H9+L9)/2 ; Kijun = (H26+L26)/2 ; SSA = (Tenkan+Kijun)/2 décalé +26 ; SSB = (H52+L52)/2 décalé +26 ; Chikou = clôture décalée −26 |
| Fibonacci | niveaux 0 ; 23,6 ; 38,2 ; 50 ; 61,8 ; 78,6 ; 100 % entre plus haut et plus bas |

## Performance et risque (`stats.ts`)

| Mesure | Formule |
|---|---|
| Rendement annualisé | (Π(1+rₜ))^(252/N) − 1 ; TCAM = (V_fin/V_début)^(1/années) − 1 |
| Volatilité | écart-type (n−1) des rₜ × √252 |
| Sharpe | moyenne(rₜ − r_f,j)/écart-type(rₜ − r_f,j) × √252, avec r_f,j = (1+r_f)^(1/252) − 1 |
| Sortino | moyenne(excès) / √(Σ min(excès,0)²/N) × √252 |
| Drawdown | Vₜ / max(V₀…Vₜ) − 1 ; perte maximale = min |
| Calmar | rendement annualisé / |perte maximale| |
| Bêta | Cov(rᵢ, r_m)/Var(r_m) sur dates communes |
| Corrélation | Pearson |
| VaR historique (95 %) | −quantile₅%(rₜ) (interpolation linéaire) |
| Expected Shortfall | −moyenne des rₜ ≤ quantile₅% |
| VaR paramétrique | −(μ + z₅%·σ), z par l'approximation d'Acklam |

## Valeur temps de l'argent (`tvm.ts`)

| Calcul | Formule |
|---|---|
| Intérêts simples | C·r·n |
| Valeur future | VA(1+r/m)^(mn) + PMT·[((1+r/m)^(mn) − 1)/(r/m)] |
| Valeur actuelle | VF/(1+r/m)^(mn) |
| VAN | Σ CFₜ/(1+r)^t, t = 0…n |
| TRI | VAN(TRI) = 0 (Newton, repli par dichotomie) |
| XIRR | Σ CFᵢ/(1+r)^((dᵢ−d₀)/365) = 0 (dichotomie ; validé contre Excel : 37,34 %) |
| Mensualité | K·i/(1 − (1+i)^−n), i = r/12 |
| Prix d'obligation | Σ C/(1+y/f)^t + N/(1+y/f)^n |
| Duration de Macaulay | Σ t·VA(CFₜ)/P (en années) ; modifiée = Macaulay/(1+y/f) |
| Convexité | Σ t(t+1)·VA(CFₜ)/(P(1+y/f)²)/f² ; ΔP/P ≈ −D_mod·Δy + ½·C·Δy² |
| MEDAF | r_f + β(E(R_m) − r_f) |
| WACC | E/V·k_E + D/V·k_D·(1 − t) |
| Seuil de rentabilité | Coûts fixes/(Prix − Coût variable unitaire) |
| Taux réel (Fisher) | (1+nominal)/(1+inflation) − 1 |
| Versement pour objectif | (Objectif − VA(1+i)^n)·i/((1+i)^n − 1) |

## États financiers et ratios (`statements.ts`)

Les champs **déclarés** viennent du dépôt (SEC/Yahoo). Les champs **calculés** sont marqués « calc. » avec leur formule :

| Élément calculé | Formule (si non déclaré) |
|---|---|
| Marge brute | CA − Coût des ventes |
| EBIT | EBIT déclaré, sinon résultat opérationnel déclaré |
| EBITDA | EBIT + D&A |
| FCF | CFO − CAPEX |
| Dette nette | Dette financière − Trésorerie |
| BFR opérationnel | Stocks + Créances − Dettes fournisseurs |
| Taux d'impôt effectif | Impôt / Résultat avant impôt |

| Ratio | Formule |
|---|---|
| PER | Capitalisation / Résultat net (si > 0) |
| EV/EBITDA, EV/EBIT | (Capitalisation + Dette nette) / EBITDA (EBIT) |
| P/B, P/S, P/FCF | Capitalisation / Capitaux propres, CA, FCF |
| ROE | Résultat net / Capitaux propres moyens (N, N−1) |
| ROA | Résultat net / Actif total moyen |
| ROIC | EBIT(1 − t) / (Capitaux propres + Dette nette) ; t effectif, 25 % par défaut |
| Marges | brute, opérationnelle, nette, EBITDA / CA |
| Current / Quick ratio | Actif courant (− Stocks) / Passif courant |
| D/E | Dette financière / Capitaux propres |
| Dette nette / EBITDA | |
| Couverture des intérêts | EBIT / Charges d'intérêts |
| Rendement du dividende | Dividendes versés / Capitalisation |
| Taux de distribution | Dividendes versés / Résultat net |
| Rotation de l'actif | CA / Actif total moyen |
| Cycle de conversion | DSO + DIO − DPO (jours, base 365) |

Les multiples ne sont calculés que si la devise de reporting est celle de cotation.

## Valorisation (`valuation.ts`)

| Méthode | Formule |
|---|---|
| FCFF projeté | CAₜ = CAₜ₋₁(1+g) ; EBIT = CA·marge ; FCFF = EBIT(1 − t) + D&A − CAPEX − ΔBFR |
| Valeur terminale (Gordon) | FCFFₙ(1+g∞)/(WACC − g∞), exige g∞ < WACC |
| Valeur d'entreprise | Σ FCFFₜ/(1+WACC)^t + VT/(1+WACC)^n (convention fin d'année) |
| Valeur par action | (VE − Dette nette) / Actions diluées |
| Contrôles | g∞ < WACC (bloquant), g∞ ≤ 5 %, WACC entre 0 et 50 %, horizon 1-15 ans ; part de la VT > 80 %, FCFF terminal négatif et CAPEX < amortissements signalés ; multiple EV/EBITDA de sortie implicite affiché |
| DCF inversé | croissance g telle que valeur/action = cours (dichotomie) |
| FCFE | Σ FCFEₜ/(1+k_E)^t + VT ; valeur directe des fonds propres |
| Gordon | D₀(1+g)/(r − g) ; DDM 2 phases : dividendes à g₁ pendant n ans puis Gordon |
| Multiples | médiane des multiples des pairs × agrégat de la société (VE → − dette nette) |
| Somme des parties | Σ agrégatᵢ × multipleᵢ × (1 − décote holding) − dette nette |

## Portefeuille (`portfolio.ts`)

| Mesure | Méthode |
|---|---|
| Prix de revient (PRU/PMP) | coût moyen pondéré, frais inclus ; une vente réalise (prix − PRU)·quantité − frais |
| Split | quantité × ratio, coût total inchangé |
| Devises | montants convertis au taux de la transaction (`fxToBase`) ; valorisation au taux BCE courant |
| Apports implicites | achat sans liquidités suffisantes = apport externe à la date de l'achat |
| TWR | rₜ = Vₜ/(Vₜ₋₁ + Fₜ) − 1 (flux en début de journée), chaînés |
| MWR | XIRR des flux externes (apports négatifs, valeur finale positive) |
| Concentration | indice Herfindahl Σwᵢ² ; nombre effectif = 1/HHI |
| Stress test | choc de marché × bêta de chaque ligne (bêta 1 si inconnu) |

## Backtest (`backtest.ts`)

Signal calculé avec les données jusqu'à la clôture t, **exécuté à l'ouverture t+1** (clôture t+1 si pas d'ouverture). Prix d'exécution × (1 ± slippage) ; frais = notionnel × frais (pb). Rendements de la stratégie corrigés des apports (DCA). Monte-Carlo : bootstrap par blocs de 5 jours des rendements de la stratégie, 2 000 trajectoires, graine fixe (reproductible).
