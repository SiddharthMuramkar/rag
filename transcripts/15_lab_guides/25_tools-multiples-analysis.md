---
playlist: Lab Guides — In-Practice & Tools Webcasts
playlist_id: damodaran-webcasts-lab-guides
index: 25
title: "Valuation Tools Webcast #12: Analyzing data for multiples"
video_id: ttBmW0Dg0nQ
url: https://www.youtube.com/watch?v=ttBmW0Dg0nQ
duration: 16:03
language: en
---

# Valuation Tools Webcast #12: Analyzing data for multiples

## Transcript (timestamped)

[00:02] If the key to doing intrinsic value
[00:02] right is understanding businesses and
[00:04] estimating cash flows and coming up with
[00:06] discount rates. The key to doing
[00:08] relative valuation is a little different
[00:10] at least in my view. Here's what you
[00:12] face in relative valuation. You're asked
[00:13] to value a company and you're given 50
[00:15] other companies with a lot of multiples
[00:17] and a lot of data pulling you in
[00:19] different directions. Now you could tell
[00:21] stories about individual companies but
[00:23] because the data is disparit and pulling
[00:25] you in different directions it's tough
[00:26] to tell a coherent story. And I think
[00:28] statistics can help you here. So what
[00:31] I'd like to do today is actually take
[00:32] you through a sector with in in this
[00:35] case the banking sector with a specific
[00:37] multiple price to book ratios and a
[00:39] bunch of variables that might or might
[00:41] not be useful in explaining the multiple
[00:43] and talk about the steps in data
[00:45] analysis. I have to tell you up front
[00:47] though that there are there are a few of
[00:49] you know far more statistics than I do.
[00:52] So if I if this comes across as
[00:54] insulting, please turn off the webcast
[00:56] and do something else. So here's what
[00:58] I'm what I'm going to start with. Here's
[01:00] my agenda. I want to assess banks in the
[01:03] US. And the multiple I'm going to use is
[01:05] pricetobook ratios. Why do I pick that?
[01:07] Well, to begin with, I know that price
[01:09] to book ratios work particularly well
[01:11] for financial service companies. If I
[01:13] hadn't known that, then I'd have had to
[01:15] explore the different multiples to see
[01:17] which one would work best for banks. But
[01:18] in this case, I decided even before I
[01:21] did the analysis that the multiple I was
[01:23] going to use was price to book ratios.
[01:25] Now, before I actually started to
[01:26] collect the data, I sat down and thought
[01:28] about the variables that should drive
[01:29] price to book ratios. And that's not too
[01:31] difficult to do, right? All you need to
[01:33] do is go back to that stable growth
[01:35] dividend discount model. And if you
[01:37] break down the model and you do the
[01:38] algebra, here are the four variables
[01:40] that should drive the price to book
[01:41] ratio. The return equity measuring the
[01:44] quality of growth, the cost of equity,
[01:46] measuring the risk in that in the equity
[01:49] investment, the expected growth in
[01:50] earnings per share, and the payout
[01:52] ratio. In fact, the payout ratio,
[01:53] return, and equity are flip sides of
[01:55] each other because they're connected. If
[01:57] you have a high return in equity, you
[01:58] can afford to pay out a lot more for a
[02:00] given growth rate. So, breaking down the
[02:03] variables that drive price to book, here
[02:04] are the three groupings of variables I
[02:06] came up with. I need a proxy for quality
[02:08] of growth. I need a proxy for expected
[02:10] growth. I need a proxy for risk. So,
[02:13] before I sat down and pulled the data, I
[02:15] thought about some of the variables I
[02:16] could use to measure each of these each
[02:18] of these different factors. For the
[02:21] quality of growth, I decided ROE
[02:23] definitely made sense and I said I'd
[02:24] pull out the payout ratio, too. I
[02:26] couldn't think of too many other
[02:27] variables, at least in the context of
[02:28] banks that would measure quality of
[02:30] growth. For expected growth, I looked
[02:32] for expected growth in earnings per
[02:33] share, growth in revenues doesn't make
[02:35] any sense for a bank. So, I didn't even
[02:36] think about that. I also thought about
[02:39] using historical growth, but given that
[02:40] we're in 2013 and the historical growth
[02:43] would be from 2008 or 2009 on, I wasn't
[02:47] sure how useful that was going to be for
[02:50] risk measures. I laid out for remember
[02:51] we're not doing intrinsic valuation. So,
[02:53] so we could be m much broader in our
[02:56] definition of risk and much more, you
[02:58] know, much more creative. I thought
[03:00] about the conventional measure of risk
[03:01] in a discounted cash flow model beta. I
[03:03] also looked at the standard deviation of
[03:05] the stock price. I thought about the
[03:06] standard deviation the stock price but
[03:08] then I came up with two variables that
[03:10] are specific to banks and you can come
[03:12] up with your own proxies for risk in
[03:13] other sectors. One is the regulatory
[03:16] capital that they maintain the tier one
[03:18] capital as a percentage of risk adjusted
[03:20] assets and the other is the
[03:22] non-performing loans as a percentage of
[03:24] total loans. Again the the the what I'm
[03:27] looking for is what measure of risk will
[03:29] work in the market. I I'm going to enter
[03:31] in with complete with a completely blank
[03:34] slate as to what I think will work
[03:36] because initially I'm just going to go
[03:37] collect the data. So the database that I
[03:39] used was Capital IQ which is the
[03:41] database I use for for most sector
[03:43] analysis. I screen for companies with
[03:46] banks with a market cap greater than a
[03:48] billion which is a pretty low cutoff but
[03:51] I didn't really I didn't really want
[03:53] small banks or really small banks in my
[03:56] sample because they play almost by a
[03:58] different set of rules. I included only
[04:00] US banks in this analysis. I could have
[04:02] done a global banking assessment, but
[04:04] because of the differences in regulation
[04:06] across countries, I thought I'd stay
[04:08] with just US banks and I included only
[04:11] those banks for which I could get tier
[04:13] one capital and risk adjusted assets. I
[04:16] have to tell you that that cut out about
[04:18] half my sample, but because I really
[04:20] wanted to see tier one capital and risk
[04:22] adjusted assets, I stuck with that
[04:24] screen. None of these screens were
[04:26] tweaked after I got the data and and
[04:28] assessed the data. So I did the tweaking
[04:30] up front. That way if if there's bias,
[04:32] it's restricted to this stage in the
[04:34] process. My sample contained 36 banks.
[04:37] Incidentally, if I had had only seven
[04:39] banks come through these screens, I'd
[04:41] have gone back and loosened criteria
[04:43] dropped market cap 100 mill. I might not
[04:46] have used your capital risk adjusted
[04:48] assets. So there's a back and forth here
[04:50] to make sure your final sample is enough
[04:52] firms, 25, 30, 35 firms, maybe even 15
[04:55] firms you can get away with, but if only
[04:57] six or seven, you really need to tweak
[04:59] the variables you're using. So I
[05:01] collected the data and I'll show you
[05:02] what the data looks like. So the so this
[05:05] is the raw data and you can download the
[05:07] data and see it. Basically, there's the
[05:08] bank name, the exchange ticker, the
[05:10] price to book return, equity, tier one,
[05:12] capital ratio as a percentage of risk
[05:14] adjusted assets, non-performing loans,
[05:16] beta, standard deviation, payout ratio,
[05:19] expected growth, predicted price to
[05:20] book. I'll come back and talk about the
[05:22] last column, but those are the variables
[05:24] that I chosen even before I sat down
[05:26] looking at the data. One suggestion
[05:28] before you sit down with a database like
[05:30] Capital IQ, make up your mind on the
[05:32] listing of variables you'd like in your
[05:34] final assessment. Because if you go into
[05:37] that database, there's so much data in
[05:39] there. You'll be finding yourself
[05:40] downloading data and then wondering what
[05:42] to do about it. So that's that was the
[05:45] so that basically was the raw data. Now
[05:49] let's start talking about doing the
[05:50] analysis. As I see the first step once I
[05:53] got the Excel spreadsheet with all the
[05:55] data on my companies was look at the
[05:57] descriptive statistics. You know the
[05:59] standard nuns, right? What's the
[06:00] average? What's the standard deviation?
[06:01] I start started there. But I also wanted
[06:03] to get a sense of the distribution. I
[06:04] looked at the high number, the maximum
[06:06] number, the minimum number, the median,
[06:08] the 25th, the 75th percentile. You're
[06:10] saying, why bother? A couple of things
[06:12] I'm learning by doing this. One is I'm
[06:15] learning about what's a what a high
[06:16] number is. So, if you ask me what a what
[06:18] a high price to book ratio for a bank
[06:20] is, I might not know until I look at
[06:21] these statistics what a typical price to
[06:23] book is or what a typical beta is. I
[06:26] want to get a sense of the distribution.
[06:27] This will also alert me if there are
[06:29] strange looking numbers. A bank with a
[06:31] price to book of 400 might not belong in
[06:33] your sample. something strange is going
[06:35] on. A price to book ratio that's
[06:37] negative, you might want to throw out of
[06:39] your sample. In fact, if you see
[06:40] negative numbers where there are none
[06:42] that no numbers that should be negative,
[06:44] you might. So, this is actually a good
[06:46] way to alert yourself to potential
[06:47] problems down the road. So, for the
[06:50] moment though, don't do anything. Don't
[06:51] do anything rash. Don't start throwing
[06:53] the data out. So, this is just to get a
[06:55] sense of the descriptive statistics. So,
[06:57] let me show you again what those numbers
[06:59] look like for this particular sample.
[07:03] So these are the descriptive statistics
[07:05] and you can see that you know that for
[07:07] each one this I' I've used a statistic
[07:11] statistics add-on to Excel and there
[07:13] quite a few of these run you can
[07:14] download your own for each variable and
[07:16] for all the variables in my data I've
[07:18] computed all the statistics I've in red
[07:21] highlighted the numbers that I kept a
[07:23] particular focus on the lowest number
[07:25] the highest number the median the 25th
[07:27] and the 75th percentile and I'm doing
[07:29] that for all of the variables including
[07:31] return in equity, tier one capital
[07:33] ratios, betas, non-performing loans. In
[07:36] fact, every variable that I might work
[07:38] with, I'm getting a sense of what the
[07:39] data looks like at this stage. Okay, so
[07:42] that's the first step is get a sense of
[07:43] the descriptive statistics. So, don't
[07:45] start running regressions right off the
[07:46] bat bat. Don't do scatter plots. Don't
[07:49] do anything till you've seen what the
[07:52] data looks like at the individual
[07:54] variable level. Okay, so that's the
[07:55] first step. Now, here's the second step.
[07:58] Before I even decide what to regress
[08:01] against whatnum, I I decide to run a
[08:03] correlation matrix again across all the
[08:06] variables in my data. This gives me a
[08:07] big picture perspective on what's
[08:10] related to what. And in particular, I'm
[08:11] focused on price to book, right? That's
[08:13] my key variable that I'm trying to
[08:14] explain. That's my dependent variable. I
[08:16] look across the correlation matrix and I
[08:20] look to see what variables seem to have
[08:22] the highest correlation. Now, these are
[08:25] bariate correlations. Basically, I'm
[08:26] looking at price to book and return
[08:28] equity. Price to book and tier one
[08:29] ratios. So, I'm getting a sense of which
[08:31] variables are going to fit best in my
[08:33] regression. And already you can see
[08:35] return equity is going to be a pretty
[08:36] good variable to throw in there. Beta,
[08:38] surprisingly, is a pretty good variable.
[08:40] So does standard deviation. Dividend
[08:43] payout ratios look pretty weak and um so
[08:46] does the the expected growth rate. So,
[08:48] I'm getting a sense of what the
[08:50] variables are that might best work in my
[08:51] regression are even before I sit down to
[08:53] run the regression. The other thing that
[08:55] this correlation matrix is useful for is
[08:57] to see how my independent variables, the
[09:01] variables that I'm going to throw into
[09:02] my regression are related with each
[09:04] other. So for instance, if I'm throw
[09:06] going to plan I'm planning to throw in
[09:08] return and equity into my regression, I
[09:10] want you can see return equity is very
[09:13] highly correlated with tier one with a
[09:15] tier one ratio. It is also very highly
[09:18] correlated with betas. So if I throw
[09:20] those three variables in, those
[09:22] variables are going to be highly
[09:23] correlated with each other. And you can
[09:25] see beta and and the tier one ratio is
[09:28] very highly correlated. So again, a red
[09:30] flag might go off somewhere along
[09:32] saying, "Hey, watch out for those
[09:34] variables in the regression. So after
[09:36] you've got the descriptive statistics
[09:38] and the correlations, you're almost
[09:40] ready. But before you run the
[09:41] regressions, run some scatter plots."
[09:43] Now, don't get do don't do
[09:45] three-dimensional, four-dimensional
[09:47] scatter plots. just to the standard one
[09:48] on one variable. So price to book versus
[09:50] return equity, price to book versus
[09:52] beta, price to book versus growth. I
[09:54] won't bore I actually run ran the square
[09:55] scatter plots in all eight. You're
[09:57] saying what does this tell me? In
[09:58] addition to showing me that the
[10:00] correlation I saw on the previous page
[10:02] actually is still there and you can see
[10:04] it in the R squ that you see there. It's
[10:06] also giving me a sense of whether the
[10:08] relationship is linear or not. You say
[10:10] how the heck would I know? Well, you
[10:12] might be able to eyeball the data
[10:13] sometimes if the nonlinearity is obvious
[10:16] or in many statistics packages there are
[10:18] little diagnostics you can run to see if
[10:20] the relationship is linear. So I ran
[10:23] these for each of the variables. So at
[10:25] this stage in the process I have the
[10:26] descriptive statistics on my independent
[10:28] variables. I have the correlation matrix
[10:30] across my variables. I have the scatter
[10:32] plots across you know the the scatter
[10:36] plots across each of the variables and
[10:38] price to bar.
[10:40] Now I start running the regression. My
[10:42] first regression is to stay with the
[10:44] theory. Theory so to speak, which is if
[10:46] you think about doing the the discounted
[10:49] cash flow model, the three variables
[10:50] that are supposed to matter are return
[10:52] and equity, beta, and growth. You're
[10:53] saying where's the payout ratio? Well,
[10:55] generally if you throw in return,
[10:56] equity, beta, and growth. You probably
[10:58] don't even need payout ratio because
[10:59] it's implicit there. But you can throw
[11:00] in the payout ratio as well. Now, why am
[11:02] I doing this? Well, in theory, those are
[11:04] the variables that should drive the
[11:06] price to book. I'm just checking to see
[11:07] whether it works in this case. And you
[11:09] can already see that while return equity
[11:12] and beta have the right sign. Higher
[11:15] return equity translates to higher price
[11:17] to book. Higher beta translates into
[11:18] lower price to book. Expected growth not
[11:21] only has a wrong sign, but it has a t
[11:23] statistic that's not statistically
[11:25] significant. Now my I use the standard
[11:28] stat class off of two. But clearly this
[11:31] number gets to 1.5. I can still live
[11:33] with it. demon 1.3 but 377 I'm well
[11:36] below a number that I can live with. So
[11:39] I took out the variable that did not
[11:40] matter. In this case staying with the
[11:42] theory I you know I started pruning the
[11:44] variables that was supposed to matter
[11:45] but did not and took them out.
[11:47] Incidentally at this stage in the
[11:49] process you might find that even though
[11:51] you have a significant tstistic that the
[11:53] coefficient doesn't have the right sign.
[11:56] Part of the reason for that is the
[11:57] multiolinearity. We talked about two
[11:59] independent variables correlated with
[12:00] each other. In fact, return equity and
[12:02] beta are very highly correlated, which
[12:04] makes this a little dicey as a
[12:06] regression because you got two
[12:07] independent variables that are highly
[12:08] correlated. What can you do? You can try
[12:11] try a different proxy for risk. You can
[12:12] try non-performing loans if you don't
[12:14] think beta is a good proxy or if you if
[12:17] you think that's less correlated, but go
[12:18] back and use the correlation matrix to
[12:20] make some judgments. So, if I were to
[12:22] stop, I would stop right there. But but
[12:25] there are some ways you can tweak the
[12:27] regression. You can try different
[12:29] proxies for growth and risk and quality
[12:31] of growth. After all, you're running a
[12:32] regression. You're not stuck with the
[12:34] variables you used in a discounted cash
[12:36] flow valuation. You don't have to use
[12:37] beta for for risk. You don't have to use
[12:40] expected growth and earnings per share
[12:41] for growth. You don't have to use return
[12:43] equity for quality of growth. So, if you
[12:45] have five or six different proxies, I
[12:47] had four for risk. I can try each of
[12:49] them to see if one of them works better.
[12:50] This is after all a data analysis. It's
[12:53] not a a ev a valuation exercise as much
[12:56] a statistics exercise as it is a
[12:58] valuation exercise. If you have
[13:00] outliers, you can consider removing
[13:02] them. But I usually try to follow a very
[13:04] simple rule. If I remove an outlier for
[13:06] being too high, I try to remove an
[13:10] outlier that's too low. In other words,
[13:12] I'm not going to start pruning just one
[13:13] side of the data because that leads to
[13:15] bias. I I want to try to be as fair as I
[13:18] can. And finally, if at the end of this
[13:20] process the regression is not working,
[13:22] you can't fight the data. The data
[13:24] doesn't give any kind of relationship.
[13:25] You can't make it up. You can't say in
[13:27] theory it's supposed to work this way
[13:29] because in theory doesn't really matter.
[13:31] So here was my final regression of price
[13:33] to book against return equity beta and
[13:35] tier one ratio. The caveat is these
[13:37] three are very highly correlated with
[13:39] each other. So there's a multiolinearity
[13:40] problem. The constant is a positive
[13:43] which is a good thing because remember
[13:44] if you get an intercept which is
[13:46] negative, you can have some problems.
[13:47] the predicted values, the t statistics
[13:50] two are are are above two, so I'm happy
[13:53] with them. The tier one ratio is
[13:54] marginal. I might, you know, maybe you
[13:57] could you might you might say it's too
[13:58] low and take it out. I've decided to
[14:00] leave it in here. Here's the final step,
[14:02] right? You got the regression, you got
[14:04] the companies in your original sample,
[14:06] you can plug in the numbers for your
[14:07] company to get predicted values for each
[14:09] company. And I'll pull up the predicted
[14:12] values so you can see what the predicted
[14:13] values look like. Okay.
[14:20] And that's what you see in the last in
[14:20] the second to last column is basically
[14:22] I've taken the regression. So you see I
[14:24] I've taken the regression equation and
[14:26] put and put it in there and got a
[14:27] predicted value. If you compare the
[14:29] actual price to book to the predicted,
[14:31] I've actually computed as a percentage
[14:33] difference. That gives me the percentage
[14:35] under or overvalued. One thing that
[14:38] worries me about this regression is the
[14:40] fact that my undervalued companies are
[14:43] all bunched up at the top and my
[14:45] overvalued companies are all bunched up
[14:47] towards the bottom. What does that mean?
[14:49] Well, it might mean that I'm fitting a
[14:51] linear regression through something
[14:52] that's nonlinear. So one thing you could
[14:55] probably try to do is go back to the
[14:56] regression and try to transform the
[14:58] variables taking the log of you know of
[15:01] of the tier one ratio or the something
[15:04] to see if you can make that relationship
[15:06] work better. But it's usually good to
[15:08] look at your predicted values to make
[15:10] sure there's no bunching up. So let me
[15:12] review again. When you're sitting there
[15:13] with data on comparables and multiples
[15:16] don't run directly to the regression tab
[15:18] and start running the regression. Start
[15:19] off by looking at the data descriptives.
[15:21] Okay? Run the correlation matrix. run
[15:24] the scatter plots. Only then should you
[15:26] start running the regressions. And
[15:28] remember, at the end of the process, a
[15:29] regression doesn't tell you what's
[15:31] cheap, what's expensive. It is a tool.
[15:33] It's a tool that you can choose to use,
[15:35] choose not to use, but it's a good tool
[15:38] to have in your arsenal. One final
[15:40] suggestion, Excel doesn't have the
[15:42] greatest statistical capabilities, at
[15:44] least when it comes to regressions. So,
[15:46] try to use a statistical package. I use
[15:48] SPSS, but it's not necessarily. There
[15:51] are lots of different statistics
[15:53] packages out there. Pick one that works
[15:55] for you. Pick one that you can get at a
[15:57] reasonable cost. And I think it's going
[15:59] to be well worth the investment. Thank
[16:01] you very much for listening.

## Transcript (plain)

If the key to doing intrinsic value right is understanding businesses and estimating cash flows and coming up with discount rates. The key to doing relative valuation is a little different at least in my view. Here's what you face in relative valuation. You're asked to value a company and you're given 50 other companies with a lot of multiples and a lot of data pulling you in different directions. Now you could tell stories about individual companies but because the data is disparit and pulling you in different directions it's tough to tell a coherent story. And I think statistics can help you here. So what I'd like to do today is actually take you through a sector with in in this case the banking sector with a specific multiple price to book ratios and a bunch of variables that might or might not be useful in explaining the multiple and talk about the steps in data analysis. I have to tell you up front though that there are there are a few of you know far more statistics than I do. So if I if this comes across as insulting, please turn off the webcast and do something else. So here's what I'm what I'm going to start with. Here's my agenda. I want to assess banks in the US. And the multiple I'm going to use is pricetobook ratios. Why do I pick that? Well, to begin with, I know that price to book ratios work particularly well for financial service companies. If I hadn't known that, then I'd have had to explore the different multiples to see which one would work best for banks. But in this case, I decided even before I did the analysis that the multiple I was going to use was price to book ratios. Now, before I actually started to collect the data, I sat down and thought about the variables that should drive price to book ratios. And that's not too difficult to do, right? All you need to do is go back to that stable growth dividend discount model. And if you break down the model and you do the algebra, here are the four variables that should drive the price to book ratio. The return equity measuring the quality of growth, the cost of equity, measuring the risk in that in the equity investment, the expected growth in earnings per share, and the payout ratio. In fact, the payout ratio, return, and equity are flip sides of each other because they're connected. If you have a high return in equity, you can afford to pay out a lot more for a given growth rate. So, breaking down the variables that drive price to book, here are the three groupings of variables I came up with. I need a proxy for quality of growth. I need a proxy for expected growth. I need a proxy for risk. So, before I sat down and pulled the data, I thought about some of the variables I could use to measure each of these each of these different factors. For the quality of growth, I decided ROE definitely made sense and I said I'd pull out the payout ratio, too. I couldn't think of too many other variables, at least in the context of banks that would measure quality of growth. For expected growth, I looked for expected growth in earnings per share, growth in revenues doesn't make any sense for a bank. So, I didn't even think about that. I also thought about using historical growth, but given that we're in 2013 and the historical growth would be from 2008 or 2009 on, I wasn't sure how useful that was going to be for risk measures. I laid out for remember we're not doing intrinsic valuation. So, so we could be m much broader in our definition of risk and much more, you know, much more creative. I thought about the conventional measure of risk in a discounted cash flow model beta. I also looked at the standard deviation of the stock price. I thought about the standard deviation the stock price but then I came up with two variables that are specific to banks and you can come up with your own proxies for risk in other sectors. One is the regulatory capital that they maintain the tier one capital as a percentage of risk adjusted assets and the other is the non-performing loans as a percentage of total loans. Again the the the what I'm looking for is what measure of risk will work in the market. I I'm going to enter in with complete with a completely blank slate as to what I think will work because initially I'm just going to go collect the data. So the database that I used was Capital IQ which is the database I use for for most sector analysis. I screen for companies with banks with a market cap greater than a billion which is a pretty low cutoff but I didn't really I didn't really want small banks or really small banks in my sample because they play almost by a different set of rules. I included only US banks in this analysis. I could have done a global banking assessment, but because of the differences in regulation across countries, I thought I'd stay with just US banks and I included only those banks for which I could get tier one capital and risk adjusted assets. I have to tell you that that cut out about half my sample, but because I really wanted to see tier one capital and risk adjusted assets, I stuck with that screen. None of these screens were tweaked after I got the data and and assessed the data. So I did the tweaking up front. That way if if there's bias, it's restricted to this stage in the process. My sample contained 36 banks. Incidentally, if I had had only seven banks come through these screens, I'd have gone back and loosened criteria dropped market cap 100 mill. I might not have used your capital risk adjusted assets. So there's a back and forth here to make sure your final sample is enough firms, 25, 30, 35 firms, maybe even 15 firms you can get away with, but if only six or seven, you really need to tweak the variables you're using. So I collected the data and I'll show you what the data looks like. So the so this is the raw data and you can download the data and see it. Basically, there's the bank name, the exchange ticker, the price to book return, equity, tier one, capital ratio as a percentage of risk adjusted assets, non-performing loans, beta, standard deviation, payout ratio, expected growth, predicted price to book. I'll come back and talk about the last column, but those are the variables that I chosen even before I sat down looking at the data. One suggestion before you sit down with a database like Capital IQ, make up your mind on the listing of variables you'd like in your final assessment. Because if you go into that database, there's so much data in there. You'll be finding yourself downloading data and then wondering what to do about it. So that's that was the so that basically was the raw data. Now let's start talking about doing the analysis. As I see the first step once I got the Excel spreadsheet with all the data on my companies was look at the descriptive statistics. You know the standard nuns, right? What's the average? What's the standard deviation? I start started there. But I also wanted to get a sense of the distribution. I looked at the high number, the maximum number, the minimum number, the median, the 25th, the 75th percentile. You're saying, why bother? A couple of things I'm learning by doing this. One is I'm learning about what's a what a high number is. So, if you ask me what a what a high price to book ratio for a bank is, I might not know until I look at these statistics what a typical price to book is or what a typical beta is. I want to get a sense of the distribution. This will also alert me if there are strange looking numbers. A bank with a price to book of 400 might not belong in your sample. something strange is going on. A price to book ratio that's negative, you might want to throw out of your sample. In fact, if you see negative numbers where there are none that no numbers that should be negative, you might. So, this is actually a good way to alert yourself to potential problems down the road. So, for the moment though, don't do anything. Don't do anything rash. Don't start throwing the data out. So, this is just to get a sense of the descriptive statistics. So, let me show you again what those numbers look like for this particular sample. So these are the descriptive statistics and you can see that you know that for each one this I' I've used a statistic statistics add-on to Excel and there quite a few of these run you can download your own for each variable and for all the variables in my data I've computed all the statistics I've in red highlighted the numbers that I kept a particular focus on the lowest number the highest number the median the 25th and the 75th percentile and I'm doing that for all of the variables including return in equity, tier one capital ratios, betas, non-performing loans. In fact, every variable that I might work with, I'm getting a sense of what the data looks like at this stage. Okay, so that's the first step is get a sense of the descriptive statistics. So, don't start running regressions right off the bat bat. Don't do scatter plots. Don't do anything till you've seen what the data looks like at the individual variable level. Okay, so that's the first step. Now, here's the second step. Before I even decide what to regress against whatnum, I I decide to run a correlation matrix again across all the variables in my data. This gives me a big picture perspective on what's related to what. And in particular, I'm focused on price to book, right? That's my key variable that I'm trying to explain. That's my dependent variable. I look across the correlation matrix and I look to see what variables seem to have the highest correlation. Now, these are bariate correlations. Basically, I'm looking at price to book and return equity. Price to book and tier one ratios. So, I'm getting a sense of which variables are going to fit best in my regression. And already you can see return equity is going to be a pretty good variable to throw in there. Beta, surprisingly, is a pretty good variable. So does standard deviation. Dividend payout ratios look pretty weak and um so does the the expected growth rate. So, I'm getting a sense of what the variables are that might best work in my regression are even before I sit down to run the regression. The other thing that this correlation matrix is useful for is to see how my independent variables, the variables that I'm going to throw into my regression are related with each other. So for instance, if I'm throw going to plan I'm planning to throw in return and equity into my regression, I want you can see return equity is very highly correlated with tier one with a tier one ratio. It is also very highly correlated with betas. So if I throw those three variables in, those variables are going to be highly correlated with each other. And you can see beta and and the tier one ratio is very highly correlated. So again, a red flag might go off somewhere along saying, "Hey, watch out for those variables in the regression. So after you've got the descriptive statistics and the correlations, you're almost ready. But before you run the regressions, run some scatter plots." Now, don't get do don't do three-dimensional, four-dimensional scatter plots. just to the standard one on one variable. So price to book versus return equity, price to book versus beta, price to book versus growth. I won't bore I actually run ran the square scatter plots in all eight. You're saying what does this tell me? In addition to showing me that the correlation I saw on the previous page actually is still there and you can see it in the R squ that you see there. It's also giving me a sense of whether the relationship is linear or not. You say how the heck would I know? Well, you might be able to eyeball the data sometimes if the nonlinearity is obvious or in many statistics packages there are little diagnostics you can run to see if the relationship is linear. So I ran these for each of the variables. So at this stage in the process I have the descriptive statistics on my independent variables. I have the correlation matrix across my variables. I have the scatter plots across you know the the scatter plots across each of the variables and price to bar. Now I start running the regression. My first regression is to stay with the theory. Theory so to speak, which is if you think about doing the the discounted cash flow model, the three variables that are supposed to matter are return and equity, beta, and growth. You're saying where's the payout ratio? Well, generally if you throw in return, equity, beta, and growth. You probably don't even need payout ratio because it's implicit there. But you can throw in the payout ratio as well. Now, why am I doing this? Well, in theory, those are the variables that should drive the price to book. I'm just checking to see whether it works in this case. And you can already see that while return equity and beta have the right sign. Higher return equity translates to higher price to book. Higher beta translates into lower price to book. Expected growth not only has a wrong sign, but it has a t statistic that's not statistically significant. Now my I use the standard stat class off of two. But clearly this number gets to 1.5. I can still live with it. demon 1.3 but 377 I'm well below a number that I can live with. So I took out the variable that did not matter. In this case staying with the theory I you know I started pruning the variables that was supposed to matter but did not and took them out. Incidentally at this stage in the process you might find that even though you have a significant tstistic that the coefficient doesn't have the right sign. Part of the reason for that is the multiolinearity. We talked about two independent variables correlated with each other. In fact, return equity and beta are very highly correlated, which makes this a little dicey as a regression because you got two independent variables that are highly correlated. What can you do? You can try try a different proxy for risk. You can try non-performing loans if you don't think beta is a good proxy or if you if you think that's less correlated, but go back and use the correlation matrix to make some judgments. So, if I were to stop, I would stop right there. But but there are some ways you can tweak the regression. You can try different proxies for growth and risk and quality of growth. After all, you're running a regression. You're not stuck with the variables you used in a discounted cash flow valuation. You don't have to use beta for for risk. You don't have to use expected growth and earnings per share for growth. You don't have to use return equity for quality of growth. So, if you have five or six different proxies, I had four for risk. I can try each of them to see if one of them works better. This is after all a data analysis. It's not a a ev a valuation exercise as much a statistics exercise as it is a valuation exercise. If you have outliers, you can consider removing them. But I usually try to follow a very simple rule. If I remove an outlier for being too high, I try to remove an outlier that's too low. In other words, I'm not going to start pruning just one side of the data because that leads to bias. I I want to try to be as fair as I can. And finally, if at the end of this process the regression is not working, you can't fight the data. The data doesn't give any kind of relationship. You can't make it up. You can't say in theory it's supposed to work this way because in theory doesn't really matter. So here was my final regression of price to book against return equity beta and tier one ratio. The caveat is these three are very highly correlated with each other. So there's a multiolinearity problem. The constant is a positive which is a good thing because remember if you get an intercept which is negative, you can have some problems. the predicted values, the t statistics two are are are above two, so I'm happy with them. The tier one ratio is marginal. I might, you know, maybe you could you might you might say it's too low and take it out. I've decided to leave it in here. Here's the final step, right? You got the regression, you got the companies in your original sample, you can plug in the numbers for your company to get predicted values for each company. And I'll pull up the predicted values so you can see what the predicted values look like. Okay. And that's what you see in the last in the second to last column is basically I've taken the regression. So you see I I've taken the regression equation and put and put it in there and got a predicted value. If you compare the actual price to book to the predicted, I've actually computed as a percentage difference. That gives me the percentage under or overvalued. One thing that worries me about this regression is the fact that my undervalued companies are all bunched up at the top and my overvalued companies are all bunched up towards the bottom. What does that mean? Well, it might mean that I'm fitting a linear regression through something that's nonlinear. So one thing you could probably try to do is go back to the regression and try to transform the variables taking the log of you know of of the tier one ratio or the something to see if you can make that relationship work better. But it's usually good to look at your predicted values to make sure there's no bunching up. So let me review again. When you're sitting there with data on comparables and multiples don't run directly to the regression tab and start running the regression. Start off by looking at the data descriptives. Okay? Run the correlation matrix. run the scatter plots. Only then should you start running the regressions. And remember, at the end of the process, a regression doesn't tell you what's cheap, what's expensive. It is a tool. It's a tool that you can choose to use, choose not to use, but it's a good tool to have in your arsenal. One final suggestion, Excel doesn't have the greatest statistical capabilities, at least when it comes to regressions. So, try to use a statistical package. I use SPSS, but it's not necessarily. There are lots of different statistics packages out there. Pick one that works for you. Pick one that you can get at a reasonable cost. And I think it's going to be well worth the investment. Thank you very much for listening.
