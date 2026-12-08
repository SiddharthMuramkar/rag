<!-- page 1 -->

# **Session 4A: Post Class Test Solutions**

1. A visual check of the normal distribution suggests that it is a good fit, and the same holds true for the Q-Q plot, where the points are close to the line. If you want more confirmation, you can run statistical tests to check to see whether you can reject the normality assumption:

Starting with the simplest tests, the skewness is close to zero and the kurtosis is close to three, conforming to the normal distribution. The other tests range the spectrum, but they all come to the same conclusion, which is that the data is close to normally distributed.

2. Applying the normality tests to software company operating margins, here is what I get:

|_Skewness_|-0.8159|_Fisher's Skewness G1_|-0.82096|
|---|---|---|---|
|_Kurtosis_|4.31006|||
|_Kurtosis Excess(-3)_|1.31006|_Fisher's Kurtosis G2_|1.36231|

|_Test_|_Test Statistic_|_p-value_|_H0(5%)_|
|---|---|---|---|
|_Shapiro-Wilk W_|0.95769|1.39558E-6|Rejected|
|_Shapiro-Francia_|0.95645|4.10772E-6|Rejected|
|_Anderson-Darling_|2.70102|8.00619E-7|Rejected|
|_Cramer-von Mises_|0.45021|8.08769E-6|Rejected|
|_Kolmogorov-Smirnov (Lilliefors)_|0.14616|0.00002|Rejected|
|_D'Agostino Skewness_|4.7588|1.94747E-6|Rejected|
|_D'Agostino Kurtosis_|3.00615|0.00265|Rejected|
|_D'Agostino Omnibus_|31.6831|1.31856E-7|Rejected|
|_Jarque-Bera_|44.52046|2.15033E-10|Rejected|

## **Histogram for "Pre-tax Operating Margin"**

<!-- Start of picture text -->
90<br>80<br>70<br>60<br>50<br>40<br>30<br>20<br>10<br>0<br>-1 To - -0.8 To - -0.6 To - -0.4 To - -0.2 To 0 0 To 0.2 0.2 To 0.4 To 0.6 and<br>0.8 0.6 0.4 0.2 0.4 0.6 over<br>No. of obs.<br><!-- End of picture text -->

<!-- page 2 -->

<!-- Start of picture text -->
Normal Q-Q Plot - Pre-tax Operating Margin<br>0.8<br>0.6<br>0.4<br>0.2<br>0<br>-0.2<br>-0.4<br>-0.6<br>-0.8<br>-1<br>-1 -0.8 -0.6 -0.4 -0.2 0 0.2 0.4 0.6 0.8<br>Pre-tax Operating Margin<br>Expected Value<br><!-- End of picture text -->

The distribution is too skewed (negatively) and has too many extreme values to fit the normal distribution. I would look for a distribution that allows for both features (negative skewness and fatter tails); the _minimum extreme value distribution_ , with a tweaking of the parameters may work.

3. Applying the normality tests to utility company dividend yields, here is what I get:

|_Skewness_|1.69002|_Fisher's Skewness G1_|1.73778|
|---|---|---|---|
|_Kurtosis_|10.16989|||
|_Kurtosis Excess(-3)_|7.16989|_Fisher's Kurtosis G2_|7.98467|

|_Test_|_Test Statistic_|_p-value_|_H0(5%)_|
|---|---|---|---|
|_Shapiro-Wilk W_|0.82099|1.1192E-6|Rejected|
|_Shapiro-Francia_|0.80864|3.15251E-6|Rejected|
|_Anderson-Darling_|2.06064|0.00003|Rejected|
|_Cramer-von Mises_|0.31065|0.00023|Rejected|
|_Kolmogorov-Smirnov (Lilliefors)_|0.15918|0.00136|Rejected|
|_D'Agostino Skewness_|4.31116|0.00002|Rejected|
|_D'Agostino Kurtosis_|4.24321|0.00002|Rejected|
|_D'Agostino Omnibus_|36.5909|1.13341E-8|Rejected|
|_Jarque-Bera_|143.99008|0|Rejected|

<!-- page 3 -->

## **Histogram for "Dividend Yield"**

<!-- Start of picture text -->
30<br>25<br>20<br>15<br>10<br>5<br>0<br>0 To 0.02 0.02 To 0.04 To 0.06 To 0.08 To 0.1 To 0.12 To 0.14 and<br>0.04 0.06 0.08 0.1 0.12 0.14 over<br>No. of obs.<br><!-- End of picture text -->

**Normal Q-Q Plot - Dividend Yield**

<!-- Start of picture text -->
0.09<br>0.08<br>0.07<br>0.06<br>0.05<br>0.04<br>0.03<br>0.02<br>0.01<br>0<br>0 0.02 0.04 0.06 0.08 0.1 0.12 0.14 0.16<br>Dividend Yield<br>Expected Value<br><!-- End of picture text -->

The distribution has too much of a positive skew, and much fatter tails than a normal distribution. The lognormal or gamma distributions both can be constructed to have positive skew, but the _log normal distribution_ allows for fatter tails.

4. Applying the normality tests to CPI data, here is what I get: _Skewness_ 0.35153 _Fisher's Skewness G1_ 0.35732 _Kurtosis_ 6.8239

<!-- page 4 -->

_Kurtosis Excess (-3)_ 3.8239 _Fisher's Kurtosis G2_

4.10514

|_Test_<br>_Test Statistic_<br>_p-value_|_H0(5%)_|
|---|---|
|_Shapiro-Wilk W_<br>087737<br>315312E-7|Rejected|
|<br>.<br>.<br>_Shapiro-Francia_<br>0.86581<br>7.72667E-7|<br>Rejected|
|_Anderson-Darling_<br>4.19658<br>1.64031E-10|Rejected|
|_Cramer-von Mises_<br>0.78171<br>1.72686E-8|Rejected|
|_Kolmogorov-Smirnov (Lilliefors)_<br>0.16694<br>9.87804E-7|Rejected|
|_D'Agostino Skewness_<br>1.44462<br>0.14856|Cannot reject|
|_D'Agostino Kurtosis_<br>3.80121<br>0.00014|Rejected|
|_D'Agostino Omnibus_<br>16.5361<br>0.00026|Rejected|
|_Jarque-Bera_<br>58.5765<br>0.|Rejected|
|60<br>70<br>**Histogram for "Actual Inflation Rate"**||
|0<br>10<br>20<br>30<br>40<br>50<br>-0.15 To -<br>0.1<br>-0.1 To -<br>0.05<br>-0.05 To 0<br>0 To 0.05<br>0.05 To 0.1 0.1 To 0.15<br>**No. of obs.**|0.15 and<br>over|
|-0.05<br>0<br>0.05<br>0.1<br>0.15<br>**Expected Value**<br>**Normal Q-Q Plot - Actual Inflation Rate**||
|-0.1<br>-0.15<br>-0.1<br>-0.05<br>0<br>0.05<br>0.1<br>0.15<br>**Actual Inflation Rate**|0.2|

<!-- page 5 -->

The distribution looks close to symmetric (skewness is close to zero), but it has fatter tails (and a more pronounced peak) than a normal distribution. A Cauchy distribution, which resembles a normal distribution but allows for fatter tails, may be a better fit.

5. Applying the normality tests to bank PBV data, here is what I get:

|_Skewness_|3.94228|_Fisher's Skewness G1_|3.95452|
|---|---|---|---|
|_Kurtosis_|31.25424|||
|_Kurtosis Excess(-3)_|28.25424|_Fisher's Kurtosis G2_|28.56017|

|_Test_|_Test Statistic_|_p-value_|_H0(5%)_|
|---|---|---|---|
|_Shapiro-Wilk W_|0.71032|0.|Rejected|
|_Shapiro-Francia_|0.70489|0|Rejected|
|_Anderson-Darling_|INF|0.|Rejected|
|_Cramer-von Mises_|5.18549|2.80957E+73|Cannot reject|
|_Kolmogorov-Smirnov (Lilliefors)_|0.36853|0.|Rejected|
|_D'Agostino Skewness_|17.19508|0|Rejected|
|_D'Agostino Kurtosis_|12.4563|0|Rejected|
|_D'Agostino Omnibus_|450.83024|0|Rejected|
|_Jarque-Bera_|17,388.62635|0|Rejected|

## **Histogram for "PBV"**

<!-- Start of picture text -->
300<br>250<br>200<br>150<br>100<br>50<br>0<br>0 To 0.5 0.5 To 1 1 To 1.5 1.5 To 2 2 To 2.5 2.5 To 3 3 To 3.5 3.5 To 4 4 To 4.5 4.5 and<br>over<br>Normal Q-Q Plot - PBV<br>2.5<br>2<br>1.5<br>1<br>0.5<br>0<br>-0.5<br>No. of obs.<br>Expected Value<br><!-- End of picture text -->
