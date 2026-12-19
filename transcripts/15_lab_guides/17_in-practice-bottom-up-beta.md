---
playlist: Lab Guides — In-Practice & Tools Webcasts
playlist_id: damodaran-webcasts-lab-guides
index: 17
title: "In-Practice Webcast #5: Estimating a bottom up beta"
video_id: G75Z1wb3o9Q
url: https://www.youtube.com/watch?v=G75Z1wb3o9Q
duration: 16:40
language: en
---

# In-Practice Webcast #5: Estimating a bottom up beta

## Transcript (timestamped)

[00:03] hi to estimate the cost of equity and
[00:03] cost of capital for a firm you need a
[00:05] measure of relative risk
[00:06] that's the way i think about betas betas
[00:08] measure relative risk
[00:09] a stock with a beta 1.5 is one and a
[00:12] half times more risky than the average
[00:14] stock in the market this webcast i don't
[00:16] want to go into the insides of betas
[00:18] obviously there's a lot of theory in
[00:20] there you might agree or disagree with
[00:21] the assumptions
[00:22] i want to talk about the the use of
[00:24] betas
[00:25] to come up with the cost of equity and
[00:28] in particular i take issue with the way
[00:30] most people estimate betas which is to
[00:32] run a regression of returns in a stock
[00:34] against returns on a market index and
[00:35] take the slope of the line
[00:37] as the beta to me that's asking for
[00:39] trouble one slice of history who knows
[00:41] what happens over that slice of history
[00:43] so i've always been a proponent of what
[00:45] i call bottom-up betas
[00:46] sounds fancy right but here's what i do
[00:48] i break a company down into businesses
[00:50] or actually i let the company tell me
[00:52] what businesses they're in
[00:54] then i try to estimate a beta for each
[00:57] business and i take a weighted average
[00:59] of those betas with the weights being
[01:00] specified by the values of each of these
[01:03] businesses to the company
[01:04] lots of estimation challenges here how
[01:06] am i going to get the betas for the
[01:07] businesses how am i going to get the
[01:09] weights
[01:10] what i'd like to do today is actually
[01:11] take you through the process of
[01:13] estimating bottom up betas
[01:14] for one company united technologies why
[01:17] did i pick united technologies it's a
[01:19] multi-business company
[01:20] in fact it might not be as big as ge but
[01:23] it is a conglomerate in five different
[01:25] businesses
[01:26] so here's where i started to get a
[01:28] bottom up beta for united technologies
[01:30] i went to that 10k and in that 10k and
[01:33] if you can't find a 10k go to the annual
[01:34] report and you should get pretty much
[01:36] the same information
[01:37] they broke themselves down into five
[01:39] divisions and here are the five
[01:40] divisions of united technologies
[01:42] the first is otis they make elevators
[01:44] escalators so basically it's a
[01:46] they've been around a long time so
[01:48] they're they're you know
[01:50] that's the first division the second one
[01:52] says climate controls and security it's
[01:54] primarily air conditioning and heating
[01:55] systems with a little bit of security
[01:57] systems thrown in there
[01:58] the third is pratt whitney which
[02:00] manufactures aircraft engines machinery
[02:03] and basically industrial machinery of
[02:05] all types
[02:06] the fourth is aerospace systems and
[02:08] united technology serves both commercial
[02:10] and defense aerospace and finally
[02:12] sikorsky which manufactures helicopters
[02:15] so if you leaf through the 10k and it's
[02:18] a long 10k it's about 141 pages long
[02:21] on page 117 you say a goldmine that page
[02:24] which is actually
[02:25] numbered as page 71. don't ask me why
[02:27] but it's actually the 117th page of the
[02:29] pdf
[02:30] file gives you a breakdown or at least
[02:34] gives united technologies breakdowns of
[02:36] these five divisions
[02:38] and we look at that page they actually
[02:39] give you five different variables
[02:41] relating to these divisions
[02:43] they give you revenues by division
[02:44] that's the net sales
[02:46] they give you operating profits by
[02:48] division so that's all profits before
[02:50] interest expenses earnings before
[02:51] interest and taxes
[02:52] they give you total assets at least as
[02:54] they see it across the divisions
[02:56] they give you capital expenditures and
[02:57] depreciation now i have to tell you that
[03:00] for most companies you will not get this
[03:02] rich in information based for most
[03:03] companies going to be lucky to get
[03:05] revenues and operating profits
[03:07] and for many companies all you're going
[03:08] to get is a revenue breakdown
[03:10] so the first thing i had to do was
[03:12] decide which of these five dimensions i
[03:15] was going to use to measure the weights
[03:16] for the five businesses
[03:18] ultimately remember i want values for
[03:20] the businesses and each of these
[03:21] variables is just
[03:23] a pathway for me to get to value i'm
[03:25] going to use sales
[03:26] partly because i don't trust accounting
[03:28] profits because that requires
[03:29] allocations across the divisions that i
[03:31] don't see and i don't know what they're
[03:33] what the allocations are
[03:35] total assets might be a competitive
[03:37] sales in this case i chose to go with
[03:38] sales because again
[03:40] i'm not sure how old these assets are
[03:42] what's been depreciated what's not been
[03:44] depreciated
[03:45] and the capex and depreciation numbers
[03:46] don't help me come up with value
[03:48] so the net sales is what i'm going to
[03:50] use to estimate the values of these
[03:52] businesses
[03:53] so my task is laid out for me i have
[03:55] five businesses i have to estimate the
[03:57] betas of each of these businesses
[03:59] now there's a long way to do it in a
[04:01] short way to do it i'm going to take you
[04:02] through the long way of doing it first
[04:04] and then i'll give you a shortcut to get
[04:05] to the same
[04:06] or or an equivalent result in the long
[04:09] way of doing it here's what i'm going to
[04:10] do i'm going to take each business each
[04:12] in this case each division i'm going to
[04:14] try to find publicly traded companies
[04:16] within that business
[04:18] that requires access to a large database
[04:21] if you're lucky and you have access to
[04:23] capital iq or a bloomberg terminal
[04:25] it's easy to do in fact i'm going to
[04:27] take you through the capital iq process
[04:29] you could even try yahoo finance or
[04:32] morningstar or one of those
[04:33] one of the less expensive data sets or
[04:35] freer data sets to
[04:36] to come to the same results but i'm
[04:39] going to take one division
[04:40] the climate controls and security and
[04:42] take you through the process of coming
[04:44] up with comparable firms
[04:46] on capital iq so i go on to
[04:49] on to my browser and i get into the
[04:52] capital iq website so
[04:54] you need to log in and and for this i'm
[04:57] i'm going to leave that up to you
[04:58] you need to you get the login and the
[05:00] password to get into capital iq but once
[05:02] you
[05:02] you get into capital iq you'll see the
[05:05] the choice is up on top i'm going to
[05:06] click on screening
[05:08] and this is the page that's going to
[05:09] open up i'm going to click on company
[05:10] screening
[05:11] and i'm going to start my search before
[05:13] i get before i get into the industry and
[05:15] the geographical areas the first thing
[05:17] i'm going to do is pick company type
[05:19] because
[05:19] i need publicly traded companies because
[05:21] i need regression beta so
[05:23] that's the first criteria i'm going to
[05:24] add is company type and that gives me 60
[05:28] 500 companies this is a very large
[05:30] database
[05:31] second step i go to industry
[05:32] classifications and i'll be quite honest
[05:35] when you first look at these
[05:36] classifications you might not know
[05:38] where your company goes you might have
[05:39] to do some exploring before you get
[05:40] there and i'll confess
[05:42] i didn't know where the air conditioning
[05:43] and heating went and i had to do the
[05:45] exploration and i finally found it
[05:47] it was under industrials under capital
[05:49] goods and
[05:50] under machinery took me about 15 minutes
[05:53] to get there but it was worth the
[05:54] trouble
[05:55] and if you click on construction and
[05:57] farm equipment you're not going to find
[05:58] anything but if you click on industrial
[06:00] machinery
[06:01] you'll notice that that one of the items
[06:04] that's there
[06:05] is industrial heating venting cooling
[06:07] and air conditioning let me click on the
[06:08] plus again
[06:09] and bingo i've got my sector industrial
[06:12] air conditioning and cooling equipment
[06:13] i'm going to add that criteria you'll
[06:16] see the spinning ball
[06:18] and you'll see the number of firms that
[06:19] pass through there are 58 companies
[06:21] globally that are in this business now
[06:24] i'd like to keep it isolated to the us
[06:26] at least initially because maybe there
[06:28] are differences between u.s companies
[06:30] and other com and
[06:31] other global companies so let me try
[06:33] adding geographic locations
[06:35] so i'm going to go in and add the u.s
[06:39] and if i go down and add that criteria
[06:42] let's see how many companies
[06:43] i get i have 11 companies that's a
[06:48] fairly small
[06:49] sample we can come back to that though
[06:51] so let me go back to the top
[06:52] and and let me view the results
[06:56] okay the results basically give me the
[06:58] 11 companies and i need some data on
[07:01] these companies
[07:02] if you go to add edit display columns
[07:04] you see the three criteria already
[07:06] listed there here are the other items i
[07:08] need
[07:08] i first need the market capitalization
[07:11] of each companies
[07:12] so if you don't want to browse through
[07:13] every column just click in what you want
[07:15] market capitalization
[07:17] i'm going to add that to my actually
[07:20] i'm going to add that to my display
[07:22] columns so now i'm market capitalization
[07:25] i also need total debt at these
[07:27] companies
[07:28] now there it is total debt
[07:32] lots of different places i can get that
[07:34] so let me use the total debt off the
[07:36] balance sheet it should be the same
[07:37] thing so
[07:38] no so i have market cap and total debt
[07:40] i'd also like to know how much cash
[07:42] these companies have there's total cash
[07:44] and equivalence from the balance sheet
[07:46] i'm going to add that on
[07:56] what else i also like to know sales
[07:56] total revenue and from the income
[07:59] statement i'm going to add that on that
[08:00] will help me for instance get the
[08:01] enterprise value to sales ratio
[08:03] so let's step back i have the market cap
[08:06] the debt that will allow me to get debt
[08:07] to equity ratio
[08:09] i have the cash that will give tell me
[08:10] how much cash these companies have as a
[08:12] person of firm value
[08:13] i have revenues in case i want to
[08:15] compute the enterprise value to sales
[08:16] ratio the final number i need of course
[08:18] is the beta
[08:19] and i'm going to use a two year beta
[08:21] partly because you go to five year beta
[08:22] you're going to lose more companies and
[08:24] because you have a larger sample you can
[08:25] afford to get away with it to your beta
[08:27] i'm going to add that to the screen
[08:29] that's it let's update the results
[08:36] okay so you're going to see the display
[08:36] and if you look at the bottom you
[08:37] basically see
[08:38] all of the numbers down here and use if
[08:41] you keep going down
[08:43] towards the bottom of the page you'll
[08:45] see the companies and you see the
[08:47] numbers that we've pulled up
[08:49] now let's say i and you'll notice that
[08:51] out of the 11 companies only
[08:52] five had data that's not enough so
[08:55] here's what i'm going to do
[08:56] i'm going to go back and this is one of
[08:58] the nice things about having a data set
[09:00] like
[09:00] the like capital iq is you can go back
[09:02] and modify your criteria
[09:04] i'm going to click on geographic
[09:06] locations and i'm going to click on
[09:08] everything so rather than make it just
[09:10] us remember we said you can compare
[09:12] betas across
[09:13] and i'm going to pick everything and i'm
[09:16] going to update
[09:22] there you go i've got 58 companies now i
[09:22] think i am okay
[09:23] so i update the results
[09:27] and i'm pretty much ready so i can
[09:30] go down and have 58 companies now here's
[09:33] what you need to do next
[09:35] you need to out output this so you can
[09:37] use it as an excel spreadsheet so you
[09:39] click go
[09:42] and you will effectively get an excel
[09:44] spreadsheet that contains
[09:45] all of the data that you have for 58
[09:47] companies you can then use that
[09:49] spreadsheet
[09:50] to do everything that we did in class
[09:52] come up with
[09:54] an average regression beta or a median
[09:56] regression beta median debt to equity
[09:57] median cash is a percent of firm value
[09:59] median
[10:00] enterprise value to sales ratio so
[10:02] that's what you need to do i'm not going
[10:04] to bore you by doing this for all five
[10:05] businesses but for each of the
[10:07] businesses your company is in
[10:09] that's how you can do it the long way is
[10:11] to come up with
[10:13] the average beta by sector by pulling up
[10:15] comparable firms
[10:16] and working to a beta for each business
[10:19] so remember
[10:20] once you get the betas for the sector
[10:22] you're going to unlever the beta first
[10:23] using the debt to equity then you're
[10:25] going to clean up for cash you're going
[10:26] to take out the effective cash which is
[10:27] going to give you a beta for the
[10:28] business a pure play beta
[10:30] and the last step in the process is you
[10:32] need weights for the businesses
[10:35] now here's what i'm going to do to kind
[10:36] of give you the shortcut i have a
[10:38] spreadsheet that i have
[10:40] that i'm going to attach to this webcast
[10:42] that's on my website as well
[10:44] and here's what the spreadsheet does i
[10:45] have industry averages i've already
[10:47] computed for very broad classes of
[10:49] business so this
[10:50] breakdown is not going to give you the
[10:52] fine level of detail you got on capital
[10:54] iq
[10:55] but it pretty much serves the purpose
[10:56] for most companies
[10:58] so this is my the data set i have on my
[11:00] website that lists by business for u.s
[11:02] companies what the average beta is what
[11:05] the average unlevered beta is what the
[11:07] average unlevered beta corrected for
[11:09] cash is and what the eb to sales is
[11:11] i have similar data sets for global
[11:13] companies european companies emerging
[11:15] market companies on my website
[11:17] so feel free to use any of them in this
[11:19] particular spreadsheet i've actually
[11:21] built in a table for me to use to come
[11:24] up with the unlevered beta
[11:26] for united technology so here's what i
[11:28] did
[11:29] i took each of the five divisions so i
[11:31] took otis and i put it into
[11:33] a business so if you look at this um so
[11:36] if you go down i give you the choice of
[11:38] business i picked
[11:38] engineering and construction because
[11:40] it's the closest i could get
[11:42] with broad categorizations of industry
[11:44] you have to pick something that fits
[11:46] i took the the air conditioning heating
[11:49] systems and security and put into
[11:50] building materials because when you're
[11:52] building new houses new
[11:53] commercial sites you're going to put
[11:55] that in i put pratt and whitney into
[11:57] machinery
[11:58] i put utc aerospace and aerospace and
[12:01] defense and i put the course into air
[12:03] transport
[12:04] it might not always fit perfectly but i
[12:06] had to make to my choices
[12:08] i then entered in if you look at the at
[12:10] my excel spreadsheet i just entered the
[12:12] revenues from the most recent year
[12:14] in into the first column the rest is
[12:17] like magic it's really not magic but i'm
[12:19] just using my lookup
[12:20] there so if you look at the green green
[12:23] sales those are all looked up so once
[12:24] you've given me your business and your
[12:26] revenues
[12:27] i go look up the enterprise value to
[12:29] sales ratio for that particular business
[12:31] by by going to the industry averages i
[12:34] multiply your revenues
[12:35] by that enterprise value to sales come
[12:37] up with an estimated value
[12:39] i use that estimated value to come up
[12:41] with weights and the weights for the
[12:42] operating businesses obviously have to
[12:44] add up to 100
[12:45] i look up the unlevered beta corrected
[12:47] for cash so we go to the industry
[12:49] average you see the unlevered beta
[12:50] corrected for cash
[12:51] that is my pure play beta i multiply the
[12:54] weight by the beta and bingo
[12:55] i have a weight or at least a weighted
[12:58] average
[12:58] unlevered beta for the operating
[13:00] businesses
[13:02] so that's a 1.0911 now it's true that
[13:05] united technologies is cash i got that
[13:07] right off the balance sheet
[13:08] you can pull that right off the 10 of
[13:10] the 10k as well from the balance sheet
[13:12] they have debt of 28 221.
[13:15] i've we haven't talked about lease
[13:17] commitments and how to convert them into
[13:18] debt but i've
[13:19] essentially built that flexibility in as
[13:20] well they have about 2.1 billion dollars
[13:22] in debt and lease commitments
[13:24] their total market capitalization is 84
[13:27] billion and this is the most recent
[13:29] number and you don't try to be
[13:31] consistently you want the most updated
[13:32] numbers you can for each input here the
[13:34] market capitalization reflects the stock
[13:36] price as of yesterday
[13:38] the cash the debt and the present value
[13:40] of lease commitments might come out of
[13:41] the
[13:42] last financial statements which in this
[13:43] case happened to be pretty recent
[13:45] because
[13:46] it's coming out of the 2012 10k which is
[13:49] about a month old right now
[13:51] but that number will get dated as you go
[13:53] through nothing you can do about it
[13:54] those are
[13:54] those are numbers coming out of
[13:56] accounting statements so here's what i
[13:58] do next i have the unlevered beta for
[13:59] the operating assets
[14:01] i also compute an unlevered beta for the
[14:03] company saying what's the difference
[14:04] well remember cash has a bait of zero so
[14:06] this is just a weighted average
[14:08] of the unlevered bait of the operating
[14:10] assets weighted by the
[14:12] the value i estimated for them plus the
[14:14] cash
[14:15] weighted by zero so basically the beta
[14:17] that i end up for the company with the
[14:19] cash
[14:20] is lower than the beta that i got for
[14:22] the operating assets
[14:23] i'm almost home i use the total debt
[14:26] which includes the present value of
[14:27] leases
[14:28] and i divide by the market cap to come
[14:30] up with a debt to equity ratio
[14:32] that debt to equity ratio is then used
[14:34] to lever up the beta
[14:36] okay the marginal tax rate i've used
[14:38] here is 40
[14:39] that is actually the tax rate for the
[14:41] u.s and if you're
[14:42] wondering what to do if you have a
[14:44] company in another country if you go to
[14:45] the
[14:46] last worksheet you'll see tax rates by
[14:48] country i'm a full service operation
[14:50] what can i say
[14:51] so that gives me an on a levitt beta for
[14:55] the operating assets which takes the
[14:56] unlevered bait and uses the debt to
[14:58] equity
[14:59] and i also take the unlevered beta for
[15:00] the company and estimate a levered beta
[15:03] that's pretty much it so as you can see
[15:06] this is
[15:07] this is quicker obviously using my
[15:08] spreadsheet but my suggestion is that
[15:10] you try the long way
[15:12] first before you give up that you try
[15:15] capital iq you have access to capital if
[15:17] you have access to capital iq or even
[15:18] yahoo finance so try to build up to a
[15:20] beta because it's a good exercise
[15:22] in understanding how to come up with an
[15:24] unlevered beta by business
[15:26] and how to build up the beta for a
[15:27] company so let's review
[15:29] the standard approach you run one
[15:31] regression you get one beta for the
[15:32] company
[15:33] with the approach that we've just
[15:34] created you get a beta for each business
[15:36] and you build up
[15:37] and it has two advantages one is not
[15:39] only is the the bottom of beta going to
[15:41] be more precise because you're averaging
[15:43] across lots of companies
[15:44] it's also going to give you a beta by
[15:46] business that you can use to come up
[15:48] with the cost of equity by business and
[15:49] remember we said that's important when
[15:51] you do
[15:52] when you do project analysis because to
[15:54] look at whether a project is good or bad
[15:56] within a business you need the beta and
[15:58] cost of equity and cost of capital for
[15:59] that business
[16:00] and this approach will give you that
[16:02] i've tried to estimate the value of each
[16:04] business by taking revenues and
[16:06] multiplying by eb by sales
[16:08] but if you can come up with a different
[16:10] way of estimating value all the more
[16:11] power to you
[16:12] just make sure the weights add up to 100
[16:14] for the operating assets
[16:15] compute two unlevered betas one for the
[16:17] operating assets one for the entire
[16:19] company with the cash
[16:20] compute two levered betas one for the
[16:22] just the operating assets
[16:24] and one it's confusing with all these
[16:26] betas floating around but there's a
[16:27] reason we need to
[16:28] keep track of all of these betas as we
[16:30] go through i hope you found this webcast
[16:33] useful
[16:34] but take the time out the best way to
[16:35] learn this process is to do it for your
[16:37] company
[16:38] thank you very much for listening

## Transcript (plain)

hi to estimate the cost of equity and cost of capital for a firm you need a measure of relative risk that's the way i think about betas betas measure relative risk a stock with a beta 1.5 is one and a half times more risky than the average stock in the market this webcast i don't want to go into the insides of betas obviously there's a lot of theory in there you might agree or disagree with the assumptions i want to talk about the the use of betas to come up with the cost of equity and in particular i take issue with the way most people estimate betas which is to run a regression of returns in a stock against returns on a market index and take the slope of the line as the beta to me that's asking for trouble one slice of history who knows what happens over that slice of history so i've always been a proponent of what i call bottom-up betas sounds fancy right but here's what i do i break a company down into businesses or actually i let the company tell me what businesses they're in then i try to estimate a beta for each business and i take a weighted average of those betas with the weights being specified by the values of each of these businesses to the company lots of estimation challenges here how am i going to get the betas for the businesses how am i going to get the weights what i'd like to do today is actually take you through the process of estimating bottom up betas for one company united technologies why did i pick united technologies it's a multi-business company in fact it might not be as big as ge but it is a conglomerate in five different businesses so here's where i started to get a bottom up beta for united technologies i went to that 10k and in that 10k and if you can't find a 10k go to the annual report and you should get pretty much the same information they broke themselves down into five divisions and here are the five divisions of united technologies the first is otis they make elevators escalators so basically it's a they've been around a long time so they're they're you know that's the first division the second one says climate controls and security it's primarily air conditioning and heating systems with a little bit of security systems thrown in there the third is pratt whitney which manufactures aircraft engines machinery and basically industrial machinery of all types the fourth is aerospace systems and united technology serves both commercial and defense aerospace and finally sikorsky which manufactures helicopters so if you leaf through the 10k and it's a long 10k it's about 141 pages long on page 117 you say a goldmine that page which is actually numbered as page 71. don't ask me why but it's actually the 117th page of the pdf file gives you a breakdown or at least gives united technologies breakdowns of these five divisions and we look at that page they actually give you five different variables relating to these divisions they give you revenues by division that's the net sales they give you operating profits by division so that's all profits before interest expenses earnings before interest and taxes they give you total assets at least as they see it across the divisions they give you capital expenditures and depreciation now i have to tell you that for most companies you will not get this rich in information based for most companies going to be lucky to get revenues and operating profits and for many companies all you're going to get is a revenue breakdown so the first thing i had to do was decide which of these five dimensions i was going to use to measure the weights for the five businesses ultimately remember i want values for the businesses and each of these variables is just a pathway for me to get to value i'm going to use sales partly because i don't trust accounting profits because that requires allocations across the divisions that i don't see and i don't know what they're what the allocations are total assets might be a competitive sales in this case i chose to go with sales because again i'm not sure how old these assets are what's been depreciated what's not been depreciated and the capex and depreciation numbers don't help me come up with value so the net sales is what i'm going to use to estimate the values of these businesses so my task is laid out for me i have five businesses i have to estimate the betas of each of these businesses now there's a long way to do it in a short way to do it i'm going to take you through the long way of doing it first and then i'll give you a shortcut to get to the same or or an equivalent result in the long way of doing it here's what i'm going to do i'm going to take each business each in this case each division i'm going to try to find publicly traded companies within that business that requires access to a large database if you're lucky and you have access to capital iq or a bloomberg terminal it's easy to do in fact i'm going to take you through the capital iq process you could even try yahoo finance or morningstar or one of those one of the less expensive data sets or freer data sets to to come to the same results but i'm going to take one division the climate controls and security and take you through the process of coming up with comparable firms on capital iq so i go on to on to my browser and i get into the capital iq website so you need to log in and and for this i'm i'm going to leave that up to you you need to you get the login and the password to get into capital iq but once you you get into capital iq you'll see the the choice is up on top i'm going to click on screening and this is the page that's going to open up i'm going to click on company screening and i'm going to start my search before i get before i get into the industry and the geographical areas the first thing i'm going to do is pick company type because i need publicly traded companies because i need regression beta so that's the first criteria i'm going to add is company type and that gives me 60 500 companies this is a very large database second step i go to industry classifications and i'll be quite honest when you first look at these classifications you might not know where your company goes you might have to do some exploring before you get there and i'll confess i didn't know where the air conditioning and heating went and i had to do the exploration and i finally found it it was under industrials under capital goods and under machinery took me about 15 minutes to get there but it was worth the trouble and if you click on construction and farm equipment you're not going to find anything but if you click on industrial machinery you'll notice that that one of the items that's there is industrial heating venting cooling and air conditioning let me click on the plus again and bingo i've got my sector industrial air conditioning and cooling equipment i'm going to add that criteria you'll see the spinning ball and you'll see the number of firms that pass through there are 58 companies globally that are in this business now i'd like to keep it isolated to the us at least initially because maybe there are differences between u.s companies and other com and other global companies so let me try adding geographic locations so i'm going to go in and add the u.s and if i go down and add that criteria let's see how many companies i get i have 11 companies that's a fairly small sample we can come back to that though so let me go back to the top and and let me view the results okay the results basically give me the 11 companies and i need some data on these companies if you go to add edit display columns you see the three criteria already listed there here are the other items i need i first need the market capitalization of each companies so if you don't want to browse through every column just click in what you want market capitalization i'm going to add that to my actually i'm going to add that to my display columns so now i'm market capitalization i also need total debt at these companies now there it is total debt lots of different places i can get that so let me use the total debt off the balance sheet it should be the same thing so no so i have market cap and total debt i'd also like to know how much cash these companies have there's total cash and equivalence from the balance sheet i'm going to add that on what else i also like to know sales total revenue and from the income statement i'm going to add that on that will help me for instance get the enterprise value to sales ratio so let's step back i have the market cap the debt that will allow me to get debt to equity ratio i have the cash that will give tell me how much cash these companies have as a person of firm value i have revenues in case i want to compute the enterprise value to sales ratio the final number i need of course is the beta and i'm going to use a two year beta partly because you go to five year beta you're going to lose more companies and because you have a larger sample you can afford to get away with it to your beta i'm going to add that to the screen that's it let's update the results okay so you're going to see the display and if you look at the bottom you basically see all of the numbers down here and use if you keep going down towards the bottom of the page you'll see the companies and you see the numbers that we've pulled up now let's say i and you'll notice that out of the 11 companies only five had data that's not enough so here's what i'm going to do i'm going to go back and this is one of the nice things about having a data set like the like capital iq is you can go back and modify your criteria i'm going to click on geographic locations and i'm going to click on everything so rather than make it just us remember we said you can compare betas across and i'm going to pick everything and i'm going to update there you go i've got 58 companies now i think i am okay so i update the results and i'm pretty much ready so i can go down and have 58 companies now here's what you need to do next you need to out output this so you can use it as an excel spreadsheet so you click go and you will effectively get an excel spreadsheet that contains all of the data that you have for 58 companies you can then use that spreadsheet to do everything that we did in class come up with an average regression beta or a median regression beta median debt to equity median cash is a percent of firm value median enterprise value to sales ratio so that's what you need to do i'm not going to bore you by doing this for all five businesses but for each of the businesses your company is in that's how you can do it the long way is to come up with the average beta by sector by pulling up comparable firms and working to a beta for each business so remember once you get the betas for the sector you're going to unlever the beta first using the debt to equity then you're going to clean up for cash you're going to take out the effective cash which is going to give you a beta for the business a pure play beta and the last step in the process is you need weights for the businesses now here's what i'm going to do to kind of give you the shortcut i have a spreadsheet that i have that i'm going to attach to this webcast that's on my website as well and here's what the spreadsheet does i have industry averages i've already computed for very broad classes of business so this breakdown is not going to give you the fine level of detail you got on capital iq but it pretty much serves the purpose for most companies so this is my the data set i have on my website that lists by business for u.s companies what the average beta is what the average unlevered beta is what the average unlevered beta corrected for cash is and what the eb to sales is i have similar data sets for global companies european companies emerging market companies on my website so feel free to use any of them in this particular spreadsheet i've actually built in a table for me to use to come up with the unlevered beta for united technology so here's what i did i took each of the five divisions so i took otis and i put it into a business so if you look at this um so if you go down i give you the choice of business i picked engineering and construction because it's the closest i could get with broad categorizations of industry you have to pick something that fits i took the the air conditioning heating systems and security and put into building materials because when you're building new houses new commercial sites you're going to put that in i put pratt and whitney into machinery i put utc aerospace and aerospace and defense and i put the course into air transport it might not always fit perfectly but i had to make to my choices i then entered in if you look at the at my excel spreadsheet i just entered the revenues from the most recent year in into the first column the rest is like magic it's really not magic but i'm just using my lookup there so if you look at the green green sales those are all looked up so once you've given me your business and your revenues i go look up the enterprise value to sales ratio for that particular business by by going to the industry averages i multiply your revenues by that enterprise value to sales come up with an estimated value i use that estimated value to come up with weights and the weights for the operating businesses obviously have to add up to 100 i look up the unlevered beta corrected for cash so we go to the industry average you see the unlevered beta corrected for cash that is my pure play beta i multiply the weight by the beta and bingo i have a weight or at least a weighted average unlevered beta for the operating businesses so that's a 1.0911 now it's true that united technologies is cash i got that right off the balance sheet you can pull that right off the 10 of the 10k as well from the balance sheet they have debt of 28 221. i've we haven't talked about lease commitments and how to convert them into debt but i've essentially built that flexibility in as well they have about 2.1 billion dollars in debt and lease commitments their total market capitalization is 84 billion and this is the most recent number and you don't try to be consistently you want the most updated numbers you can for each input here the market capitalization reflects the stock price as of yesterday the cash the debt and the present value of lease commitments might come out of the last financial statements which in this case happened to be pretty recent because it's coming out of the 2012 10k which is about a month old right now but that number will get dated as you go through nothing you can do about it those are those are numbers coming out of accounting statements so here's what i do next i have the unlevered beta for the operating assets i also compute an unlevered beta for the company saying what's the difference well remember cash has a bait of zero so this is just a weighted average of the unlevered bait of the operating assets weighted by the the value i estimated for them plus the cash weighted by zero so basically the beta that i end up for the company with the cash is lower than the beta that i got for the operating assets i'm almost home i use the total debt which includes the present value of leases and i divide by the market cap to come up with a debt to equity ratio that debt to equity ratio is then used to lever up the beta okay the marginal tax rate i've used here is 40 that is actually the tax rate for the u.s and if you're wondering what to do if you have a company in another country if you go to the last worksheet you'll see tax rates by country i'm a full service operation what can i say so that gives me an on a levitt beta for the operating assets which takes the unlevered bait and uses the debt to equity and i also take the unlevered beta for the company and estimate a levered beta that's pretty much it so as you can see this is this is quicker obviously using my spreadsheet but my suggestion is that you try the long way first before you give up that you try capital iq you have access to capital if you have access to capital iq or even yahoo finance so try to build up to a beta because it's a good exercise in understanding how to come up with an unlevered beta by business and how to build up the beta for a company so let's review the standard approach you run one regression you get one beta for the company with the approach that we've just created you get a beta for each business and you build up and it has two advantages one is not only is the the bottom of beta going to be more precise because you're averaging across lots of companies it's also going to give you a beta by business that you can use to come up with the cost of equity by business and remember we said that's important when you do when you do project analysis because to look at whether a project is good or bad within a business you need the beta and cost of equity and cost of capital for that business and this approach will give you that i've tried to estimate the value of each business by taking revenues and multiplying by eb by sales but if you can come up with a different way of estimating value all the more power to you just make sure the weights add up to 100 for the operating assets compute two unlevered betas one for the operating assets one for the entire company with the cash compute two levered betas one for the just the operating assets and one it's confusing with all these betas floating around but there's a reason we need to keep track of all of these betas as we go through i hope you found this webcast useful but take the time out the best way to learn this process is to do it for your company thank you very much for listening
