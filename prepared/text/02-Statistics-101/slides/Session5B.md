<!-- page 1 -->

SESSION 5B: MORE ON REGRESSION APPLICATIONS Session 5 Looking for links!

<!-- page 2 -->

# 1. Building a Regression

- ¨ While the mechanics of a simple or multiple regression always involve finding independent variables to explain/predict a dependent variable, the process by which you find those variables is important.

- ¨ In general, you can find the independent variables statistically by scanning the data and finding variables purely based upon correlations with the dependent variable.

   - ¤ While this approach works statistically, it has key problems. If you have enough data and variables to work with, data mining can lead you to variables that provide high R-squared and statistical significance, but there is little you are learning about the past or gaining in terms of predictive value.

- ¨ A better approach is to start with intuition and/or a model that links the independent variables to the dependent variable, and then running regressions to see if the model holds. The plus is that if you find statistical significance, you have a much better basis for analysis and prediction. The minus is that the data might not back up your model, either because the model does not hold or because the independent variables that you picked at not good proxies.

2

<!-- page 3 -->

# An Example: PE Ratio Determinants

**<mark>3</mark>**

¨ To understand the fundamentals, start with a basic equity discounted cash flow model.

¤ With the dividend discount model,

P0 <mark>=</mark><sup>DPS1</sup> r − gn

¤ Dividing both sides by the current earnings per share,

P0 <mark>=</mark> PE <mark>=</mark><sup>Pa</sup><sup><mark>y</mark>out Ratio*</sup><sup><mark>(</mark>1+</sup><sup><mark>g</mark>n</sup><sup><mark>)</mark></sup> EPS0 r-gn

¨ If this model is right, the PE ratio for a company should be determined by three variables:

¤ Payout ratio, with higher payout ratios leading to higher PE

¤ Growth rate, with higher growth rates leading to higher PE

¤ Risk, with higher discount rates (r) leading to lower PE

Aswath Damodaran

3

<!-- page 4 -->

## Checking Linearity:  PE versus Expected EPS Growth in January 2021

**<mark>4</mark>**

Aswath Damodaran

4

<!-- page 5 -->

## PE Ratio: Standard Regression for US stocks - January 2021

**5**

The regression is run with growth and payout entered as absolute, i.e., 25% is entered as 25)

Aswath Damodaran

5

<!-- page 6 -->

# Don’t fight the data: If a coefficient is not significant, take it out…

**6**

Aswath Damodaran

6

<!-- page 7 -->

# If a coefficient has the wrong sign: The Multicollinearity Problem

**<mark>7</mark>**

Aswath Damodaran

7

<!-- page 8 -->

# Improving R-Squared?

- ¨ <u>Look for better proxies: In the regression, the variables used for</u> growth, risk and payout (the expected growth rate in earnings per share, 2-year regression beta and a payout ratio from the most recent year) may not be the best proxies for future values of each.

- ¨ <u>Add more independent variables: You can add more independent</u> variables, but in doing so, you should start with a common sense model of why. Otherwise, you run the risk of kitchen sink regressions.

- ¨ <u>Review outliers: In some cases, a few extreme outliers can alter</u> your R-squared, even with large samples. Capping the values or removing the observations can help, with the caveat that you are “messing” with the data.

- ¨ <u>Change to a weighted least square regression: If there are some</u> observations that you believe should count for more than others in your regression, you can try a weighted least square regression.

8

<!-- page 9 -->

# Data Mining, P-hacking and Other Practices…

- ¨ **Data mining** refers to the practice of going through data looking for variables that have high explanatory power and presenting this as evidence of co-movement. While there is nothing statistically wrong with this practice, researchers should not attach economic or investing significance to nonsense variables.

- ¨ **P-hacking** refers to game playing with the data, changing time periods or variable measurement modes, with the intent of delivering p values and t statistics that are significant.

- ¨ Finally, with large samples, **statistical significance does not always translate into economic significance** . There are a lot more ways of making money on paper (based on research and statistical studies) than there are in practice.

9

<!-- page 10 -->

# 2. A Non-linear Relationship: PEG Ratios versus Growth

10

<!-- page 11 -->

## PEG versus ln(Expected Growth)

**<mark>11</mark>**

Aswath Damodaran

11

<!-- page 12 -->

## PEG Ratio Regression - US stocks January 2020

### **<mark>12</mark>**

Aswath Damodaran

12

<!-- page 13 -->

# 3. Sample sizes and Regressions

¨ In general, larger sample sizes are better than smaller ones, if you want statistical significance and explanatory power. ¨ In practice, there are times when you will have only small samples, no matter how hard you try.  If you try to run a multiple regression, and use ”too many” independent variables, you may get a regression that looks good (on R- squared) but are useless in either explaining or predicting the dependent variable.

- ¨ As a rule of thumb,

   - ¤ If your sample size is 10-15 observations, the best you can do is run a simple regression

   - ¤ For every additional 10-15 observations, you can add one more independent variable.

13

<!-- page 14 -->

# An Example

14

<!-- page 15 -->

# 4. Dummy Variable Regressions: Telecom ADRs in 1997

|CompanyName|PE|Growth|
|---|---|---|
|PT Indosat ADR|7.8|0.06|
|Telebras ADR|8.9|0.075|
|Telecom Corporation of New Zealand ADR|11.2|0.11|
|Telecom Argentina Stet - France Telecom SA ADR B|12.5|0.08|
|Hellenic Telecommunication Organization SA ADR|12.8|0.12|
|Telecomunicaciones de Chile ADR|16.6|0.08|
|Swisscom AG ADR|18.3|0.11|
|Asia Satellite Telecom Holdings ADR|19.6|0.16|
|Portugal Telecom SA ADR|20.8|0.13|
|Telefonos de Mexico ADR L|21.1|0.14|
|Matav RT ADR|21.5|0.22|
|Telstra ADR|21.7|0.12|
|Gilat Communications|22.7|0.31|
|Deutsche Telekom AG ADR|24.6|0.11|
|British Telecommunications PLC ADR|25.7|0.07|
|Tele Danmark AS ADR|27|0.09|
|Telekomunikasi Indonesia ADR|28.4|0.32|
|Cable & Wireless PLC ADR|29.8|0.14|
|APT Satellite Holdings ADR|31|0.33|
|Telefonica SA ADR|32.5|0.18|
|Royal KPN NV ADR|35.7|0.13|
|Telecom Italia SPA ADR|42.2|0.14|
|Nippon Telegraph & Telephone ADR|44.3|0.2|
|France Telecom SA ADR|45.2|0.19|
|Korea Telecom ADR|71.3|0.44|

15

<!-- page 16 -->

# The Lead In: Data Hypotheses

- ¨ <u>Growth and PE: Companies with higher expected growth</u> should have higher PE ratios. In the table, the companies with lower expected growth rates are trading at lower PE ratios.

- ¨ <u>Risk and PE: Companies that are riskier should trade at lower</u> PE ratios. While these are all telecom firms, some are in developed markets and others are in emerging markets, and in 1997, emerging market companies were viewed as much riskier than developed market  companies.

   - ¤ I used a dummy variable to capture this, with emerging market companies getting a value of one and developed market companies getting a value of zero.

   - ¤ Note that there are richer measures of country risk, like country risk scores and sovereign ratings, which allows for more variation, but they were not available in 1997.

16

<!-- page 17 -->

# PE, Growth and Risk

¨ Dependent variable is: PE ¨ R squared = **66.2%** R squared (adjusted) = **63.1%** _Variable Coefficient SE t-ratio Probability_ Constant **13.1151** 3.471 3.78 0.0010 Growth rate **121.223** 19.27 6.29 ≤ 0.0001 Emerging Market Dummy **-13.853** 3.606 -3.84 0.0009 ¨ You can use this regression to get predicted values for individual stocks. For instance, Indosat has an expected growth rate of 6% and is an emerging market company: PE = 13.13 + 121.22 (.06) -13.85 (1) = 6.55 At 7.8 times earnings, Indosat is expensive.

_Aswath Damodaran_

17
