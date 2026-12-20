---
playlist: Lab Guides — In-Practice & Tools Webcasts
playlist_id: damodaran-webcasts-lab-guides
index: 16
title: "In Practice Webcast #4: Reading a Regression Beta Page"
video_id: c21W1nKkq3Y
url: https://www.youtube.com/watch?v=c21W1nKkq3Y
duration: 15:14
language: en
---

# In Practice Webcast #4: Reading a Regression Beta Page

## Transcript (timestamped)

[00:03] hi uh this week we talked about
[00:03] using a regression of returns in your
[00:05] stock against returns on the market
[00:06] index to learn something about your
[00:08] company and in fact i emphasize when you
[00:10] run this regression there are three
[00:12] pieces of
[00:12] output that are worth examining the
[00:15] first is the intercept of the regression
[00:16] that tells you
[00:17] how good or bad your stock was as an
[00:20] investment
[00:20] during the period of your aggression key
[00:22] word is was it's a postmodern
[00:24] but you can get a risk adjusted market
[00:27] adjusted measure of whether your stock
[00:29] was a good or a bad investment
[00:31] market adjust in the sense if you stole
[00:32] it the market went up 35 percent you
[00:35] you'd want your stock to not go up just
[00:37] three percent of five percent you might
[00:38] want to go up 40 or 50 percent
[00:40] and risk adjusted in the sense that if
[00:42] you have a risky company you wanted to
[00:44] go up more than the market
[00:45] so the market went up 35 percent if
[00:47] you're a really risky company you'd want
[00:48] it to go up 60 70
[00:51] so the intercept tells you something
[00:53] about performance and we went through
[00:54] that process in in of breaking down
[00:57] how to compare the intercept to the
[00:59] risk-free rate times 1 minus beta
[01:02] the second piece of output from the
[01:03] regression of course is the slope of the
[01:04] regression which is the beta
[01:06] and that beta comes with a standard
[01:07] error there's a range around that beta
[01:09] estimate and the third is the r squared
[01:11] that tells you something about where the
[01:12] risk in this company is coming from
[01:15] so given that the mechanics are fairly
[01:17] straightforward what i thought i would
[01:19] do
[01:19] in this webcast is actually take you
[01:21] through how to
[01:23] read a regression output and convert it
[01:26] into that
[01:27] into being a into those judgments we're
[01:29] trying to make about the company
[01:30] um for simplicity i'm going to use the
[01:33] bloomberg beta page for disney
[01:35] but let's face it if you don't have
[01:37] access to a bloomberg it's not the end
[01:38] of the world in fact
[01:40] i have i ran an actual excel regression
[01:44] using exactly the same two years of
[01:46] weekly returns at bloomberg used
[01:48] and all you need is the following
[01:50] information you need the stock price
[01:51] every month for disney for 104 months
[01:54] it's two years of weekly data and
[01:58] and i was able to get that you can get
[01:59] that on yahoo finance you can get in
[02:00] lots of different places
[02:02] you need dividends if any on the stock
[02:05] during those 104 weeks
[02:08] the case of disney it's going to be very
[02:09] simple because they pay dividends only
[02:11] once a year i just had to find out when
[02:13] the dividend was which happened to be in
[02:14] december of
[02:16] each of the years what week it happened
[02:18] in how much it was and put it just in
[02:20] that week so
[02:20] it's actually very simple i've just put
[02:22] it in the third
[02:24] column you can actually ignore because
[02:25] most of the data services actually
[02:28] adjust stock prices
[02:29] for split so if you go to yahoo and you
[02:31] look up past prices if there's been a
[02:32] split they give you the adjusted price
[02:34] you can ignore this
[02:35] this is in case that doesn't happen if
[02:37] you have a data service that does not
[02:39] adjust for splits which is very unusual
[02:42] this allows you to make that adjustment
[02:43] by putting in the month of the split and
[02:45] only in that month
[02:46] what the split factor is what i mean by
[02:48] that is we have a 241 split you'll put
[02:50] in two if you have a five for one split
[02:51] and you put in five
[02:52] so that allows you to convert the prices
[02:55] in that month
[02:56] then come two columns that are a little
[02:58] more difficult to get the first column
[02:59] actually is easy the s p
[03:01] 500 every month every week for those 104
[03:04] weeks
[03:05] that actually you can get from lots of
[03:07] different sources and you should be able
[03:09] to get again yahoo finance should have
[03:11] that going back 104 weeks
[03:13] the other the second column is a little
[03:16] little more difficult those are the
[03:17] dividends
[03:18] per month for the s p 500.
[03:21] i was able to pull them from bloomberg
[03:23] and you can also get them i think from
[03:25] the s p
[03:26] website itself but my suggestion is if
[03:28] you cannot find it just leave it at zero
[03:30] i know it's not the right thing to do
[03:32] but it's not going to throw off your
[03:33] beta by an incredible amount
[03:35] so essentially that if you have the the
[03:37] week by week dividends put that number
[03:39] in if you don't just ignore it
[03:41] the rest of the numbers are basically
[03:43] the regressions if you look at the
[03:44] bottom of this page
[03:46] i've essentially created the equivalent
[03:48] of the bloomberg beta page maybe it
[03:49] doesn't look as nice
[03:51] but i have the intercept which is what
[03:52] the bloomberg calls yeah so keep
[03:54] in keeping with the bloomberg you know
[03:57] definition of interceptors alpha i've
[03:59] called it that
[04:00] you have the slope then i also do the
[04:02] the the risk free rate of y
[04:04] times 1 minus beta the intercept minus
[04:06] the risk free rate times 1 minus beta so
[04:08] my point is
[04:09] even if you do not have access to a
[04:11] bloomberg terminal
[04:12] you can run this regression on your own
[04:14] or if you don't trust the bloomberg beta
[04:16] pitch for whatever reason you can do
[04:18] this yourself
[04:19] and remember we did say that the
[04:20] bloomberg beta page has one flaw in it
[04:23] it doesn't include dividends in the
[04:25] stock returns
[04:26] when you do it yourself you can do it
[04:27] right so you don't have to do this
[04:30] obviously i'll be fine with using the
[04:31] bloomberg beta page but if you choose to
[04:33] do it it's easy to do you can use this
[04:35] spreadsheet and i'll
[04:36] i'll link it up and you can download it
[04:38] you can use it
[04:40] for any any stock and it and i allow you
[04:42] to enter up to 104 weeks 60 months you
[04:45] can do weekly monthly whatever you want
[04:46] to do
[04:47] so i you have that option if you wanted
[04:50] so let me close it up
[04:51] and here's what i'm going to do i'm
[04:52] going to take the bloomberg beta page
[04:54] and actually if
[04:55] you know one thing the the the numbers
[04:57] on the bloomberg beta page and the
[04:59] numbers i got on my
[05:01] in my regression are very close my beta
[05:03] was 1.1877 bloomberg's beta is 1.192
[05:08] my intercept is 0.06 percent bloomberg's
[05:11] is point zero seven eight percent and
[05:13] that's
[05:13] the little difference is because of the
[05:15] dividend effect my r squared i don't
[05:17] report it but the r squared that
[05:18] bloomberg is reporting is
[05:20] no i do report it's now 70 point and
[05:23] bloomberg's
[05:24] r squared is a little higher 71.1
[05:26] percent the standard error of the beta
[05:28] is 0.076
[05:30] now do with it what you can so here's
[05:33] what i'm going to do i'm going to take
[05:35] the bloomberg beta page and use it
[05:37] to kind of disentangle things that i'd
[05:40] like to know about disney
[05:42] so this is the spreadsheet and this is
[05:43] another spreadsheet i'll
[05:45] add on that you can download that allows
[05:47] you to take the regression beta page
[05:49] or the bloomberg beta page and convert
[05:52] those raw numbers
[05:53] into output so the first the first item
[05:56] so i'll make this a little bigger so
[05:57] it's easier to read so the first item i
[05:59] ask you is are you using
[06:00] weekly or monthly returns so you can
[06:02] enter m or w for obvious reasons
[06:04] w will make it weekly that's just so
[06:06] that i know what to convert your risk
[06:08] free rate then i ask you for the current
[06:09] risk free rate this is the current
[06:11] 10-year t-bond rate
[06:13] this is to get the expected return so
[06:15] this should be as of today what is the
[06:17] long-term default free rate let me take
[06:20] that back it might not be the t-bond
[06:21] rate if you're working with some other
[06:23] currency
[06:24] it should be the long-term risk-free
[06:26] rate in that currency if you remember
[06:27] last week's webcast was about getting
[06:29] that number
[06:30] and asking for a risk premium right
[06:32] remember there were two ways of getting
[06:33] risk premiums in the u.s you could use a
[06:35] historical premium which is about 4.2
[06:37] in in february 2013 or an implied
[06:40] premium which is closer to five and a
[06:42] half percent
[06:43] but then you have this added
[06:44] complication of what if you're in
[06:46] riskier markets because the risk premium
[06:48] you should be using here shouldn't just
[06:49] reflect the country
[06:50] in which your company is incorporated
[06:52] but also the regions of the world it
[06:54] operates it
[06:55] now that's not difficult to get most
[06:57] companies break it down and in fact this
[06:59] spreadsheet in my attempt to be helpful
[07:01] and might or might not be
[07:03] it's a worksheet which allows you to do
[07:05] this so again let me blow this up a
[07:06] little
[07:07] bigger so you can see it and what this
[07:09] allows you to do is if you know where
[07:11] your revenues are either by country
[07:13] or by broad region then i have built
[07:17] into the spreadsheet the country risk
[07:19] premiums
[07:20] by country and by region so here's what
[07:23] you need to do
[07:24] for your company if you can find out
[07:26] where the revenues are
[07:28] in fact i give you a choice of either
[07:30] using revenues assets or earnings just
[07:31] be consistent if you choose one stick
[07:33] with it
[07:33] i prefer to use revenues because i trust
[07:36] them more than i trust accounting
[07:37] earnings or assets
[07:39] but here's what you need to do you need
[07:41] to find out how much revenue
[07:42] your company gets by country so for
[07:45] instance if i had a latin american
[07:46] company which had
[07:47] which broke down its revenues in
[07:49] argentina brazil chile honduras mexico
[07:51] and it had some revenues in the us you'd
[07:53] enter the revenues
[07:54] then i compute the weights based on
[07:56] those revenues there's a lookup table
[07:58] built into the spreadsheet where i will
[08:00] look up
[08:00] the country the total risk premium by
[08:02] country and computer weighted average
[08:04] i'm really helpful that way
[08:06] or if you can't get the country if you
[08:08] can get only by region which is often
[08:10] more common with big multinationals i
[08:12] can use that
[08:13] so let me as an illustration take disney
[08:16] as of 2013. actually
[08:19] it's interesting because i did you i
[08:21] have been using disney in class but
[08:23] there i've treated it as
[08:25] just a developed market company and in
[08:27] 2009 i could have gotten away with it
[08:29] in 2013 if you look down look at the
[08:32] breakdown of revenues for disney and
[08:34] this comes out of the 2012
[08:36] annual reports it just came out a week
[08:37] ago this is what the breakdown looks
[08:40] like 31.77 billion the u.s and canada
[08:42] which are mature markets with no country
[08:44] risk
[08:45] 623 million in europe which is part
[08:48] mature part who knows
[08:50] uh 2.99 billion in asia pacific and
[08:53] 1.295 billion in latin america and they
[08:55] don't break it down by country
[08:56] so here's your second choice if you can
[08:58] go by region and that's what i've done
[09:00] so essentially you go and
[09:01] all the other numbers you don't have to
[09:02] touch just go in and enter the numbers
[09:04] by region which is what i've done for
[09:05] disney
[09:06] again a computer weighted average by
[09:08] region and built into the spreadsheet
[09:10] and the the last worksheet to the right
[09:13] are the weighted average equity risk
[09:15] premiums by region weighted by their gdp
[09:17] so basically latin america is going to
[09:18] be heavily weighted by brazil asia is
[09:20] going to be weighted with
[09:21] china a lot and maybe india the second
[09:23] most but it's a weighted average
[09:26] of these regions so the risk premium
[09:29] i would use for disney which is what i'm
[09:31] looking at right now the
[09:32] the bloomberg sheet that i'm going to be
[09:34] using is for disney
[09:36] is 6.18 so here's what i'll do i'm going
[09:39] to take
[09:41] the disney to the most updated disney
[09:44] bloombug beta page and use it
[09:46] to kind of update the information on
[09:48] disney and i'm going to use excel
[09:50] spreadsheet to do it okay so this is
[09:52] disney
[09:53] 2011 through 2013. the last
[09:57] two years a weekly it's exactly the same
[09:58] numbers you'll see in the excel
[10:00] spreadsheet that i had
[10:01] so let's start at the top are you using
[10:04] weekly or monthly returns
[10:06] the default i left it and in this
[10:07] particular case i left the defaulted
[10:09] weekly if you remember in class i use
[10:11] monthly five years here i decide to
[10:12] leave it at weekly so
[10:14] now i'm going to enter w then it asks
[10:16] for the current risk free rate i'm going
[10:17] to enter the 10-year t-bond rate as of
[10:19] right now okay
[10:21] you know what that is i think it's
[10:22] pretty close to two percent nice round
[10:24] number so let me pick two
[10:26] then the risk premium of course i just
[10:27] showed you is a weighted average risk
[10:29] premium of the different regions of the
[10:30] world that disney operates and i got
[10:32] that out of the annual report try doing
[10:34] that for your company
[10:35] for the beta i'm going to enter the
[10:36] bloomberg beta the raw beta not the
[10:38] adjusted beta because remember we said
[10:40] the adjusted bait is kind of useless it
[10:41] just moves the raw beta towards one
[10:43] so entered 1.192 for the standard error
[10:46] of the beta i'm going to use the 0.076
[10:49] that you see over here so 0.076
[10:52] the intercept and i told you that
[10:53] bloomberg was incredibly sloppy about
[10:55] the way
[10:56] it reports intercepts in r squared the
[10:59] intercept is already in percent so it's
[11:00] point
[11:01] zero seven eight percent and here's the
[11:03] final number and this is a little tricky
[11:06] i asked you what the risk-free rate was
[11:09] over the two-year period of the
[11:11] regression not right now but the
[11:12] two-year period and i want a table rate
[11:14] not a t bond rate because what i'm
[11:15] trying to compute here is what i'd have
[11:17] made on one month return intervals over
[11:20] the last two years so this is not a long
[11:21] term
[11:22] risk free rate it's a short-term rate
[11:24] it's a backward-looking number
[11:25] that's how you explain why it's not two
[11:27] percent it's point two five percent is
[11:29] the average table rate over the last two
[11:31] years for
[11:31] the u.s uh if you're working with some
[11:34] other currency i have a few currencies
[11:36] listed here if you don't find your
[11:38] currency here just enter four percent as
[11:39] your annual risk free rate many emerging
[11:41] markets are going to get a pretty high
[11:42] short-term rate even
[11:43] that's pretty much it the rest is all
[11:45] output so here's what i do i take your
[11:47] risk-free rate of 0.25 percent
[11:49] i look to see whether you entered
[11:50] monthly or weekly if you entered weekly
[11:53] i divide by 52 if we entered monthly
[11:56] i'll divide by 12 in fact if you want to
[11:57] see the change let's go ahead and change
[11:59] this to monthly and you'll see my
[12:00] numbers start to change there you go
[12:02] so basically let me go back and fix this
[12:04] because this is weekly but if you enter
[12:06] monthly i divide by 12.
[12:07] so that's my risk free rate times 1
[12:09] minus beta my jensen's alpha is the
[12:11] difference between my
[12:12] intercept and my risk free rate times 1
[12:14] minus beta so on a monthly basis over
[12:16] the last two years
[12:17] disney's done 0.079 better than expected
[12:21] i annualize it and the way i annualize
[12:23] it is i take one plus that monthly
[12:25] or weekly you know jensen's alpha and
[12:27] here again that's where i check to see
[12:29] whether you're ending weekly or monthly
[12:31] and you analyze annualize it by raising
[12:33] to the power of 52. if you want to take
[12:34] a shortcut multiply by 52 you're going
[12:36] to get a number fairly close but as the
[12:38] larger the jensen's alpha becomes the
[12:40] more the annualization matters
[12:42] for the 67 range i just add and subtract
[12:45] one standard error to my
[12:47] 1.192 so there's 60 so you see the range
[12:50] between 1.27 and 1.12
[12:53] for the 95 range it's two standard
[12:55] errors
[12:56] for my expected return i take your risk
[12:58] free rate
[12:59] whatever currency you've chosen plus
[13:01] your beta 1.192
[13:03] times the 6.18 percent that reflects
[13:05] where you operate
[13:06] and you got your expected return that as
[13:08] i said as we talked about
[13:10] is not just your expected return as an
[13:12] investor investing in disney stock
[13:14] it's disney's cost of equity if you
[13:16] trust the regression beta
[13:19] now i did mention that i don't trust
[13:20] regression betas we'll talk about what
[13:22] you might be able to replace it with but
[13:23] even if you replace it the structure of
[13:25] what we just did is going to stay the
[13:27] same
[13:28] so let's review the first step in this
[13:30] process
[13:31] is to get that regression output you can
[13:33] either do it yourself in an excel
[13:34] spreadsheet entering prices for your
[13:36] stock the dividends on your stock
[13:38] the levels of the index and the
[13:40] dividends in the index and running the
[13:41] regression
[13:42] yourself which is easy to do in excel
[13:44] it's just a little bit of grunt work it
[13:45] took me 25 minutes to do that excel
[13:47] spreadsheet so it wasn't a lot of time
[13:49] or you can go to if you can find a
[13:51] bloomberg and you can find your company
[13:53] and you type in beta you'll get that
[13:54] beta page
[13:55] and you take the outputs from the from
[13:57] the beta page and you either use my
[13:58] spreadsheet which isn't rocket science
[14:00] you could do the same thing yourself
[14:02] or build your own to essentially look at
[14:04] how good or bad
[14:06] your stock was as an investment in using
[14:07] disney for the last two years it's been
[14:09] a pretty good investment not a great
[14:10] investment
[14:11] but 4.19 is not bad it's a pretty risk
[14:15] it's been a pretty risky investment 1.19
[14:18] and but there's a range even around that
[14:20] beta the interesting thing though is we
[14:22] look at the output from the regression
[14:23] is that r squared of 71.1 percent if you
[14:26] remember the regression we did in class
[14:27] for disney
[14:28] 2004 through 2008 the r squared is 41
[14:31] percent you see what's changed
[14:33] what's changed was 2008 that crisis in a
[14:36] sense has
[14:37] created this this long-term impact on
[14:40] our squads
[14:40] greater proportions of risk and more
[14:42] companies come from macroeconomic
[14:44] factors now market factors than they
[14:46] used to
[14:47] maybe this too shall pass but that's
[14:49] what you're seeing in the r squared is a
[14:51] greater proportion the risk in disney
[14:52] and most of the companies
[14:54] is market risk now which makes it a
[14:56] little more difficult to do evaluation
[14:58] because it means that the macro is going
[15:00] to overwhelm the micro
[15:02] but that's for another day i hope you
[15:04] found this webcast useful
[15:05] and i hope you get to work on your
[15:07] regression beta page because that's
[15:08] really what this is all about is
[15:10] getting your hands dirty by working on
[15:12] the numbers that's it

## Transcript (plain)

hi uh this week we talked about using a regression of returns in your stock against returns on the market index to learn something about your company and in fact i emphasize when you run this regression there are three pieces of output that are worth examining the first is the intercept of the regression that tells you how good or bad your stock was as an investment during the period of your aggression key word is was it's a postmodern but you can get a risk adjusted market adjusted measure of whether your stock was a good or a bad investment market adjust in the sense if you stole it the market went up 35 percent you you'd want your stock to not go up just three percent of five percent you might want to go up 40 or 50 percent and risk adjusted in the sense that if you have a risky company you wanted to go up more than the market so the market went up 35 percent if you're a really risky company you'd want it to go up 60 70 so the intercept tells you something about performance and we went through that process in in of breaking down how to compare the intercept to the risk-free rate times 1 minus beta the second piece of output from the regression of course is the slope of the regression which is the beta and that beta comes with a standard error there's a range around that beta estimate and the third is the r squared that tells you something about where the risk in this company is coming from so given that the mechanics are fairly straightforward what i thought i would do in this webcast is actually take you through how to read a regression output and convert it into that into being a into those judgments we're trying to make about the company um for simplicity i'm going to use the bloomberg beta page for disney but let's face it if you don't have access to a bloomberg it's not the end of the world in fact i have i ran an actual excel regression using exactly the same two years of weekly returns at bloomberg used and all you need is the following information you need the stock price every month for disney for 104 months it's two years of weekly data and and i was able to get that you can get that on yahoo finance you can get in lots of different places you need dividends if any on the stock during those 104 weeks the case of disney it's going to be very simple because they pay dividends only once a year i just had to find out when the dividend was which happened to be in december of each of the years what week it happened in how much it was and put it just in that week so it's actually very simple i've just put it in the third column you can actually ignore because most of the data services actually adjust stock prices for split so if you go to yahoo and you look up past prices if there's been a split they give you the adjusted price you can ignore this this is in case that doesn't happen if you have a data service that does not adjust for splits which is very unusual this allows you to make that adjustment by putting in the month of the split and only in that month what the split factor is what i mean by that is we have a 241 split you'll put in two if you have a five for one split and you put in five so that allows you to convert the prices in that month then come two columns that are a little more difficult to get the first column actually is easy the s p 500 every month every week for those 104 weeks that actually you can get from lots of different sources and you should be able to get again yahoo finance should have that going back 104 weeks the other the second column is a little little more difficult those are the dividends per month for the s p 500. i was able to pull them from bloomberg and you can also get them i think from the s p website itself but my suggestion is if you cannot find it just leave it at zero i know it's not the right thing to do but it's not going to throw off your beta by an incredible amount so essentially that if you have the the week by week dividends put that number in if you don't just ignore it the rest of the numbers are basically the regressions if you look at the bottom of this page i've essentially created the equivalent of the bloomberg beta page maybe it doesn't look as nice but i have the intercept which is what the bloomberg calls yeah so keep in keeping with the bloomberg you know definition of interceptors alpha i've called it that you have the slope then i also do the the the risk free rate of y times 1 minus beta the intercept minus the risk free rate times 1 minus beta so my point is even if you do not have access to a bloomberg terminal you can run this regression on your own or if you don't trust the bloomberg beta pitch for whatever reason you can do this yourself and remember we did say that the bloomberg beta page has one flaw in it it doesn't include dividends in the stock returns when you do it yourself you can do it right so you don't have to do this obviously i'll be fine with using the bloomberg beta page but if you choose to do it it's easy to do you can use this spreadsheet and i'll i'll link it up and you can download it you can use it for any any stock and it and i allow you to enter up to 104 weeks 60 months you can do weekly monthly whatever you want to do so i you have that option if you wanted so let me close it up and here's what i'm going to do i'm going to take the bloomberg beta page and actually if you know one thing the the the numbers on the bloomberg beta page and the numbers i got on my in my regression are very close my beta was 1.1877 bloomberg's beta is 1.192 my intercept is 0.06 percent bloomberg's is point zero seven eight percent and that's the little difference is because of the dividend effect my r squared i don't report it but the r squared that bloomberg is reporting is no i do report it's now 70 point and bloomberg's r squared is a little higher 71.1 percent the standard error of the beta is 0.076 now do with it what you can so here's what i'm going to do i'm going to take the bloomberg beta page and use it to kind of disentangle things that i'd like to know about disney so this is the spreadsheet and this is another spreadsheet i'll add on that you can download that allows you to take the regression beta page or the bloomberg beta page and convert those raw numbers into output so the first the first item so i'll make this a little bigger so it's easier to read so the first item i ask you is are you using weekly or monthly returns so you can enter m or w for obvious reasons w will make it weekly that's just so that i know what to convert your risk free rate then i ask you for the current risk free rate this is the current 10-year t-bond rate this is to get the expected return so this should be as of today what is the long-term default free rate let me take that back it might not be the t-bond rate if you're working with some other currency it should be the long-term risk-free rate in that currency if you remember last week's webcast was about getting that number and asking for a risk premium right remember there were two ways of getting risk premiums in the u.s you could use a historical premium which is about 4.2 in in february 2013 or an implied premium which is closer to five and a half percent but then you have this added complication of what if you're in riskier markets because the risk premium you should be using here shouldn't just reflect the country in which your company is incorporated but also the regions of the world it operates it now that's not difficult to get most companies break it down and in fact this spreadsheet in my attempt to be helpful and might or might not be it's a worksheet which allows you to do this so again let me blow this up a little bigger so you can see it and what this allows you to do is if you know where your revenues are either by country or by broad region then i have built into the spreadsheet the country risk premiums by country and by region so here's what you need to do for your company if you can find out where the revenues are in fact i give you a choice of either using revenues assets or earnings just be consistent if you choose one stick with it i prefer to use revenues because i trust them more than i trust accounting earnings or assets but here's what you need to do you need to find out how much revenue your company gets by country so for instance if i had a latin american company which had which broke down its revenues in argentina brazil chile honduras mexico and it had some revenues in the us you'd enter the revenues then i compute the weights based on those revenues there's a lookup table built into the spreadsheet where i will look up the country the total risk premium by country and computer weighted average i'm really helpful that way or if you can't get the country if you can get only by region which is often more common with big multinationals i can use that so let me as an illustration take disney as of 2013. actually it's interesting because i did you i have been using disney in class but there i've treated it as just a developed market company and in 2009 i could have gotten away with it in 2013 if you look down look at the breakdown of revenues for disney and this comes out of the 2012 annual reports it just came out a week ago this is what the breakdown looks like 31.77 billion the u.s and canada which are mature markets with no country risk 623 million in europe which is part mature part who knows uh 2.99 billion in asia pacific and 1.295 billion in latin america and they don't break it down by country so here's your second choice if you can go by region and that's what i've done so essentially you go and all the other numbers you don't have to touch just go in and enter the numbers by region which is what i've done for disney again a computer weighted average by region and built into the spreadsheet and the the last worksheet to the right are the weighted average equity risk premiums by region weighted by their gdp so basically latin america is going to be heavily weighted by brazil asia is going to be weighted with china a lot and maybe india the second most but it's a weighted average of these regions so the risk premium i would use for disney which is what i'm looking at right now the the bloomberg sheet that i'm going to be using is for disney is 6.18 so here's what i'll do i'm going to take the disney to the most updated disney bloombug beta page and use it to kind of update the information on disney and i'm going to use excel spreadsheet to do it okay so this is disney 2011 through 2013. the last two years a weekly it's exactly the same numbers you'll see in the excel spreadsheet that i had so let's start at the top are you using weekly or monthly returns the default i left it and in this particular case i left the defaulted weekly if you remember in class i use monthly five years here i decide to leave it at weekly so now i'm going to enter w then it asks for the current risk free rate i'm going to enter the 10-year t-bond rate as of right now okay you know what that is i think it's pretty close to two percent nice round number so let me pick two then the risk premium of course i just showed you is a weighted average risk premium of the different regions of the world that disney operates and i got that out of the annual report try doing that for your company for the beta i'm going to enter the bloomberg beta the raw beta not the adjusted beta because remember we said the adjusted bait is kind of useless it just moves the raw beta towards one so entered 1.192 for the standard error of the beta i'm going to use the 0.076 that you see over here so 0.076 the intercept and i told you that bloomberg was incredibly sloppy about the way it reports intercepts in r squared the intercept is already in percent so it's point zero seven eight percent and here's the final number and this is a little tricky i asked you what the risk-free rate was over the two-year period of the regression not right now but the two-year period and i want a table rate not a t bond rate because what i'm trying to compute here is what i'd have made on one month return intervals over the last two years so this is not a long term risk free rate it's a short-term rate it's a backward-looking number that's how you explain why it's not two percent it's point two five percent is the average table rate over the last two years for the u.s uh if you're working with some other currency i have a few currencies listed here if you don't find your currency here just enter four percent as your annual risk free rate many emerging markets are going to get a pretty high short-term rate even that's pretty much it the rest is all output so here's what i do i take your risk-free rate of 0.25 percent i look to see whether you entered monthly or weekly if you entered weekly i divide by 52 if we entered monthly i'll divide by 12 in fact if you want to see the change let's go ahead and change this to monthly and you'll see my numbers start to change there you go so basically let me go back and fix this because this is weekly but if you enter monthly i divide by 12. so that's my risk free rate times 1 minus beta my jensen's alpha is the difference between my intercept and my risk free rate times 1 minus beta so on a monthly basis over the last two years disney's done 0.079 better than expected i annualize it and the way i annualize it is i take one plus that monthly or weekly you know jensen's alpha and here again that's where i check to see whether you're ending weekly or monthly and you analyze annualize it by raising to the power of 52. if you want to take a shortcut multiply by 52 you're going to get a number fairly close but as the larger the jensen's alpha becomes the more the annualization matters for the 67 range i just add and subtract one standard error to my 1.192 so there's 60 so you see the range between 1.27 and 1.12 for the 95 range it's two standard errors for my expected return i take your risk free rate whatever currency you've chosen plus your beta 1.192 times the 6.18 percent that reflects where you operate and you got your expected return that as i said as we talked about is not just your expected return as an investor investing in disney stock it's disney's cost of equity if you trust the regression beta now i did mention that i don't trust regression betas we'll talk about what you might be able to replace it with but even if you replace it the structure of what we just did is going to stay the same so let's review the first step in this process is to get that regression output you can either do it yourself in an excel spreadsheet entering prices for your stock the dividends on your stock the levels of the index and the dividends in the index and running the regression yourself which is easy to do in excel it's just a little bit of grunt work it took me 25 minutes to do that excel spreadsheet so it wasn't a lot of time or you can go to if you can find a bloomberg and you can find your company and you type in beta you'll get that beta page and you take the outputs from the from the beta page and you either use my spreadsheet which isn't rocket science you could do the same thing yourself or build your own to essentially look at how good or bad your stock was as an investment in using disney for the last two years it's been a pretty good investment not a great investment but 4.19 is not bad it's a pretty risk it's been a pretty risky investment 1.19 and but there's a range even around that beta the interesting thing though is we look at the output from the regression is that r squared of 71.1 percent if you remember the regression we did in class for disney 2004 through 2008 the r squared is 41 percent you see what's changed what's changed was 2008 that crisis in a sense has created this this long-term impact on our squads greater proportions of risk and more companies come from macroeconomic factors now market factors than they used to maybe this too shall pass but that's what you're seeing in the r squared is a greater proportion the risk in disney and most of the companies is market risk now which makes it a little more difficult to do evaluation because it means that the macro is going to overwhelm the micro but that's for another day i hope you found this webcast useful and i hope you get to work on your regression beta page because that's really what this is all about is getting your hands dirty by working on the numbers that's it
