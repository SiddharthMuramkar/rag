<!-- page 1 -->

SESSION 4A: DATA DISTRIBUTIONS IN FINANCE Session 4 Accounting & Statistics

<!-- page 2 -->

# The Normal Distribution in Finance

¨ One of the critiques of finance is its dependence on the normal distribution in both developing theory and in empirical tests.

- ¨ The reason for that dependence is two-fold:

   - ¤ The normal distribution has properties that make it easy to work with, both in theory and in practice.

   - ¤ In financial markets, we have had access to large amounts of data (we had big data, before the rest of the world even discovered it), and with it came the temptation to use the normal distribution on almost every aspect of finance.

- ¨ The normal distribution assumption comes into play especially when it comes to returns that you can earn on investments (and stock prices).

2

<!-- page 3 -->

## An Individual Stock: Annual Returns on Disney from 1962 - 2021

**Histogram for "Disney Return"**

20 18 16 14 12 10 8 6 4 2 0 -0.8 To -0.6 -0.6 To -0.4 -0.4 To -0.2 -0.2 To 0 0 To 0.2 0.2 To 0.4 0.4 To 0.6 0.6 To 0.8 0.8 To 1 1 To 1.2 1.2 and over

3

<!-- page 4 -->

# Testing for Normality

### **Normal Q-Q Plot - Disney Return**

1

0.8

0.6 0.4

0.2

0

-0.2 -0.4 -0.6

-0.8

-1

-0.5

|_Test_|_Test Statistic_|_p-value_|_H0 (5%)_|
|---|---|---|---|
|_Shapiro-Wilk W_|0.97325|0.21842|Cannot reject|
|_Shapiro-Francia_|0.96709|0.10037|Cannot reject|
|_Anderson-Darling_|0.43169|0.29574|Cannot reject|
|_Cramer-von Mises_|0.06641|0.30641|Cannot reject|
|_Kolmogorov-Smirnov (Lilliefors)_|0.07741|0.51054|Cannot reject|
|_D'Agostino Skewness_|1.91885|0.055|Cannot reject|
|_D'Agostino Kurtosis_|1.84492|0.06505|Cannotreject|
|_D'Agostino Omnibus_|7.08571|0.02893|Rejected|
|_Jarque-Bera_|6.69582|0.03516|Rejected|
|0.5|1||1.5|

0 0.5

### **Disney Return**

4

<!-- page 5 -->

## Another Individual Stock: Annual Returns on Apple from 1981 to 2020

**Histogram for "Apple: Annual Return"**

16 14 12 10 8 6 4 2 0 -1 To -0.5 -0.5 To 0 0 To 0.5 0.5 To 1 1 To 1.5 1.5 To 2 2 and over

5

<!-- page 6 -->

# Testing for Normality

### **Normal Q-Q Plot - Apple: Annual Return**

2

1.5

1

0.5 0 -0.5 -1

-1.5 -1 -0.5 0

|_Test_|_Test Statistic_|_p-value_|_H0 (5%)_|
|---|---|---|---|
|_Shapiro-Wilk W_|0.93714|0.02771|Rejected|
|_Shapiro-Francia_|0.94023|0.03633|Rejected|
|_Anderson-Darling_|0.81707|0.03168|Rejected|
|_Cramer-von Mises_|0.13662|0.03405|Rejected|
|_Kolmogorov-Smirnov (Lilliefors)_|0.15089|0.02237|Rejected|
|_D'Agostino Skewness_|2.22967|0.02577|Rejected|
|_D'Agostino Kurtosis_|0.65787|0.51062|Cannot reject|
|_D'Agostino Omnibus_|5.40424|0.06706|Cannot reject|
|_Jarque-Bera_|4.60701|0.09991|Cannot reject|
|0.5<br>1|1.5|2|2.5|

**Apple: Annual Return**

6

<!-- page 7 -->

# Returns on S&P 500: Annual Returns from 1928 to 2020

**Histogram for "S&P 500 (includes dividends)"**

20

15

10

5

0

-0.5 To -0.4 -0.4 To -0.3 -0.3 To -0.2 -0.2 To -0.1 -0.1 To 0 0 To 0.1 0.1 To 0.2 0.2 To 0.3 0.3 To 0.4 0.4 To 0.5 0.5 and over

7

<!-- page 8 -->

# Testing for Normality

### **Normal Q-Q Plot - S&P 500 (includes dividends)**

0.6 0.5 0.4 0.3

0.2 0.1 0 -0.1 -0.2 -0.3 -0.4

-0.6 -0.4 -0.2 0

0 0.2 **S&P 500 (includes dividends)**

0.4 0.6

8

<!-- page 9 -->

# Returns on the S&P 500: Daily from 2016 to 2020

**Histogram for "S&P Daily Return"**

800 700 600 500 400 300 200 100 0 -0.12 To -0.1-0.1 To -0.08 -0.08 To - -0.06 To - -0.04 To - -0.02 To 0 0 To 0.02 0.02 To 0.04 0.04 To 0.06 0.06 To 0.08 0.08 and 0.06 0.04 0.02 over

9

<!-- page 10 -->

# Testing for Normality

|0.05||**Normal Q-Q Plot - S&P Daily Return**<br> <br><br>|
|---|---|---|
||_Test_|_Test Statistic_<br>_p-value_<br>_H0 (5%)_|
||_Shapiro-Wilk W_|0.79259<br>0.<br>Rejected|
|0.04|_Shapiro-Francia_|0.78845<br>0<br>Rejected|
||_Anderson-Darling_|INF<br>0.<br>Rejected|
||_Cramer-von Mises_|9.87874<br>INF<br>Cannot reject|
|003|_Kolmogorov-Smirnov (Lilliefors)_<br>|0.52949<br>0.<br>Rejected<br><br><br>|
|.|_D'Agostino Skewness_|9.52908<br>0<br>Rejected|
||_D'Agostino Kurtosis_|18.04824<br>0<br>Rejected|
||_D'Agostino Omnibus_|416.5422<br>0<br>Rejected|
|0.02|_Jarque-Bera_|21,885.5861<br>0<br>Rejected|
|0.01<br>**Value**|||
|**d**|||
|0<br>**Expecte**|||
|-001|||
|-002<br>.|||
|-0.03<br>.|||
|-0.04|||
|-0.|15<br>-0.1|-0.05<br>0<br>0.05<br>0.1|
|||**S&P Daily Return**|

10

<!-- page 11 -->

# The perils of assuming normality, when the data is not…

¨ If returns follow a normal distribution, it is extremely unlikely that you will see returns that deviate more than two or three standard deviations from the average.

- ¨ Stock returns, especially for short term (daily, weekly) and on individual stocks (as opposed to portfolios) have fatter tails than you would expect to see in a normal distribution.

   - ¤ Simply put, you are going to see returns that can fall four, five or even six standard errors from the mean.

   - ¤ If your investment and risk management strategies are based upon normality, you will find yourself surprised (with catastrophic consequences), when this happens.

11

<!-- page 12 -->

# Stock prices are definitely not normally distributed… Apple Daily Stock Prices

**Histogram for "Apple Price"**

300

250

200

150

100

50

0

20 To 30 30 To 40 40 To 50 50 To 60 60 To 70 70 To 80 80 To 90 90 To 100 100 To 110 110 To 120 120 To 130 130 and

over

12

<!-- page 13 -->

# Normality Test

### **Normal Q-Q Plot - Apple Price**

140 120 100 80 60 40 20

0 -20 -40 20 40

|_Test_|_Test Statistic_|_p-value_|_H0 (5%)_|
|---|---|---|---|
|_Shapiro-Wilk W_|0.83661|0.|Rejected|
|_Shapiro-Francia_|0.83727|0|Rejected|
|_Anderson-Darling_|66.62125|0.|Rejected|
|_Cramer-von Mises_|11.22315|INF|Cannotreject|
|_Kolmogorov-Smirnov (Lilliefors)_|0.60675|0.|Rejected|
|_D'Agostino Skewness_|15.86412|0|Rejected|
|_D'Agostino Kurtosis_|6.4067|1.48707E-10|Rejected|
|_D'Agostino Omnibus_|292.71602|0|Rejected|
|_Jarque-Bera_|536.6154|0|Rejected|
|60<br>80|100|120|140|
|**Apple Price**||||

13

<!-- page 14 -->

# A Transformation: ln(Apple) Daily

**Histogram for "ln(Price)"**

300

250 200 150

100

50

0

3 To 3.2 3.2 To 3.4 3.4 To 3.6 3.6 To 3.8 3.8 To 4 4 To 4.2 4.2 To 4.4 4.4 To 4.6 4.6 To 4.8 4.8 and over

14

<!-- page 15 -->

# And normality tests…

|**Normal Q-Q Plot - ln(Price)**|||
|---|---|---|
|3.5<br>4<br>4.5<br>5<br>5.5<br>**pected Value**<br>|||
|**Ex**<br>_Test_|_Test Statistic_|_p-value_<br>_H0 (5%)_|
|<br>_Shapiro-Wilk W_|0.95291|0.<br>Rejected|
|_Shapiro-Francia_|0.9539|0<br>Rejected|
|3<br>_Anderson-Darling_|15.11905|0.<br>Rejected|
|_Cramer-von Mises_|2.08485|5.10957E-7<br>Rejected|
|_Kolmogorov-Smirnov (Lilliefors)_|0.27462|0.<br>Rejected|
|_D'Agostino Skewness_|7.21974|0.<br>Rejected|
|2.5<br>_D'Agostino Kurtosis_|-2.56624|0.01028<br>Rejected|
|_D'Agostino Omnibus_|58.71023|0.<br>Rejected|
|_Jarque-Bera_|63.02446|0.<br>Rejected|
|2|||
|3<br>3.2<br>3.4<br>3.6<br>3.8<br>4<br>4.2|4.4<br>4.6|4.8<br>5|
|**ln(Price)**|||

15
