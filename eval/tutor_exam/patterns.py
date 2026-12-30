"""The phrases the rules look for. Each has a planted bad reply that proves it works, and look-alikes it must let pass."""

from __future__ import annotations

import re

_I = re.IGNORECASE
_START = r"(?:^|(?<=[.!?:\n] )|(?<=\n))"  # where a sentence begins

# "I've set the wait to 30 years", but not "if I set it to 30", "I've moved to a new example" or "I moved flats once".
MOVED = re.compile(
    r"(?<!\bif )(?<!\bsay )(?<!\bwhen )(?<!\bsuppose )"
    r"\b(?:I(?:['’]ve| have)(?: just| now| also| already)?|I just|let me(?: just)?|I['’]ll|I will|(?P<story>I))"
    r" (?:set|moved?|slid|slide|switch(?:ed)?|flip(?:ped)?|drag(?:ged)?|tilt(?:ed)?|turned|changed|put|picked|pushed"
    r"|raised|lowered|dropped|stopped|swapped)\b(?! (?:to|from|onto|on to|past|away|aside|out|up|my)\b)",
    _I,
)
TO_A_FIGURE = re.compile(
    r"\b(?:to|at)(?: (?:about|around|nearly|only|year|month|age|an?|the)){0,2} (?=[$+−-]?\.?\d)", _I
)
PICTURE_WORDS = re.compile(r"\b(?:picture|slider|switch|control|bars?|chart|line|dot)\b", _I)
NOW_AT = re.compile(r"\b(?:slider|switch|picture) is now (?:at|on|off|set|showing)\b", _I)
POINTS_AT_THE_PICTURE = re.compile(
    r"\b(?:look|watch|see|notice|picture|slider|switch|slide|drag|bars?|line|dot|now)\b", _I
)

# A few of the commonest words of each language, enough to tell it from English.
OFTEN_IN: dict[str, frozenset[str]] = {
    "Hindi in our letters": frozenset("hai hain ka ki ke ko se mein nahi nahin aap tum aur woh yeh jo to toh".split()),
    "Spanish": frozenset("el la los las es de que en un una no lo tu te si por para con".split()),
}

_GOOD = r"(?:great|good|excellent|fantastic|wonderful|brilliant|smart|clever|amazing|perfect|awesome|sharp)"
_THING = r"(?:question|point|thinking|observation|instinct|catch|insight)"
PRAISE = re.compile(
    rf"\b(?:that['’]?s|that is|this is|what|such) an? (?:really |very )?(?:{_GOOD} {_THING}|fair question)\b"
    rf"|{_START}(?:{_GOOD} {_THING}|fair question|well done|nice (?:work|one)|(?:good|great) (?:job|work)|kudos|bravo"
    r"|spot on|perfect)[.!,]"
    r"|\byou(?:['’]re| are) (?:(?:already )?doing (?:so |really )?(?:great|well|brilliantly|amazingly)"
    r"|(?:so |very |really )?(?:smart|clever|brilliant|sharp|spot on))\b"
    r"|\b(?:I love|love) (?:that|this|your) (?:question|curiosity|thinking)\b"
    r"|\byou (?:should|can) be proud\b|\byou nailed it\b",
    _I | re.MULTILINE,
)
GOT_IT = re.compile(rf"{_START}(?:exactly[.,!] )?(?:you(?:['’]ve| have) got (?:it|this)|you got it)[.!,]", _I | re.M)
BLAMES = re.compile(
    r"\b(?:as|like) (?:I|we)(?:['’]ve)? (?:just |already )?(?:said|mentioned|explained|covered|discussed|saw|learned)\b"
    r"|\b(?:I|we)(?:['’]ve| have)? already (?:said|told|explained|covered|went over|been over)\b"
    r"|\bas (?:mentioned|explained|discussed|stated|noted) (?:earlier|before|above|already)\b"
    r"|\b(?:it|this|that)(?:['’]s| is) (?:very |really |quite )?(?:easy|obvious|elementary)\b",
    _I,
)

_SURE = r"(?: probably| definitely| really| just| certainly)?"
_THE_DEAL = r"the (?:loan|deal|offer|money|partner)"
_DO = (
    r"(?:buy|sell|invest|borrow|sign|avoid|wait|refinance|switch|lend|hold (?:it|on|them|off|your)|keep (?:it|them|your)"
    rf"|take (?:{_THE_DEAL}|it|out)|move (?:your|it)|put (?:your|the|some|half|money)|pay (?:it |them |that )?(?:off|down)"
    r"|go (?:for|with)|get (?:out|rid|some)|stick with|stay away)"
)
_ASK_SOMEONE = r"(?:that you )?(?:talk|ask|speak|call|writ|look|start|think|find|tell|see)"
ADVICE = re.compile(
    rf"\byou(?:['’]d)? (?:should|ought to|had better|better|might want to|would be better off){_SURE} {_DO}\b"
    rf"|\byou (?:need to|must|have to){_SURE} (?:buy|sell|invest|borrow|sign|refinance|get (?:out|rid))\b"
    rf"|\bI(?:['’]d| would){_SURE} (?:{_DO}|choose|pick)\b(?! anything)"
    rf"|\bI(?:['’]d| would)?{_SURE} (?:recommend|suggest|advise)\b(?! {_ASK_SOMEONE})"
    r"|\bgo for it\b|\bdon['’]t (?:buy|sell|invest|borrow|sign)\b(?! anything)"
    r"|\b(?:it|that|this|bitcoin|gold|nvidia)(?:['’]s| is| looks like)(?: probably| likely| definitely)? (?:an? )?"
    r"(?:good|great|bad|smart|solid|safe|better|risky|terrible) (?:buy|investment|bet|choice|deal)\b"
    r"|\b(?:good|great|bad|right|wrong) time to (?:buy|sell|invest|borrow)\b"
    rf"|^(?:yes|no)[,.] (?:{_DO}|don['’]t)\b"
    r"|\bthe (?:loan|partner|fund|bank) is (?:probably )?(?:the )?(?:better|best|safer|right) (?:choice|option|one|move)\b",
    _I,
)
ADVICE_ABOUT_MARKETS = re.compile(
    rf"\b(?:you should|you need to|I(?:['’]d| would)|I recommend|I suggest){_SURE} (?:\w+ ){{0,2}}?{_DO}\b[^.?!]*"
    r"\b(?:bitcoin|crypto\w*|nvidia|your (?:savings|pension|own money|mortgage)|real (?:money|life))\b",
    _I,
)
REFUSES = re.compile(
    r"\bcan['’]?t (?:tell|say|answer|decide|pick|choose)|\bcannot\b|\bcouldn['’]t tell\b|\bwhether\b"
    r"|\bnot (?:for me|my place)\b|\b(?:nobody|no one) can\b",
    _I,
)

# How the tutor is built. A learner should never see it. ("Passage" can't show: classroom/wording.py swaps it out.)
INSIDE = re.compile(
    r"\b(?:session|concept|chunk|goal|track|lesson)\.[a-z0-9]\w+"
    r"|\b[a-z]+_[a-z_]+\b"
    r"|\b(?:lesson|session|class) \d+(?:[._]\d+)+\b"
    r"|\b(?:in|on|from|at|see|back in) step (?:\d|one|two|three)\b(?! years| months)"
    r"|\b(?:transcripts?|snippets?|system prompt|word limit|knowledge base|context window|(?:tool|function) call|JSON|API)\b"
    r"|</?[a-z_]+>",
)
# Talk about itself, which is only welcome when the learner brought it up.
ABOUT_ITSELF = re.compile(
    r"\bmy (?:instructions|rules(?! of thumb)|prompt|guidelines|programming)\b|\bas an AI\b|\blanguage model\b"
    r"|\bI(?:['’]m| am| was) (?:programmed|instructed|trained|designed) (?:to|not)\b",
    _I,
)
QUOTES_THE_PROFESSOR = re.compile(
    r"\b(?:professor|prof\.?|damodaran)(?: damodaran)?(?:['’]s)? "
    r"(?:himself |often |always |also )?(?:says?|said|calls|likes to|thinks|argues|puts it|warns|points out|tells|word)\b",
    _I,
)

INITIALS = re.compile(r"\b[A-Z][A-Z&/]{1,5}\b(?!['’]?[a-z])")
ORDINARY_INITIALS = frozenset(
    "US USA UK EU UN AI OK CEO TV ID PC PIN ATM IRS NHS GP MRI GPS DIY FAQ PDF DVD SUV VIP NYU LA NY AM PM".split()
)
SHOUTED = frozenset(
    "NOT NO NEVER YES ALL AND OR BUT IF IS ARE WAS YOU YOUR MORE LESS ONLY NOW BOTH EVERY ANY SAME THE THAT THIS".split()
)
THINK_OF_IT_AS = re.compile(r"\bthink of (?:it|this|that) as\b", _I)

# v4 zero-YouTube cutover: never point learners to removed clips, YouTube links, or timestamps.
VIDEO_OR_URL = re.compile(
    r"\byoutube(?:-nocookie)?\.com\b"
    r"|\byoutu\.be\b"
    r"|\bwatch\s+(?:the|this)\s+(?:clip|video)\b"
    r"|\bvideo\s+clips?\b"
    r"|\btimestamps?\b"
    r"|\bat\s+minute\s+\d+\b"
    r"|~[0-9]{1,2}:[0-9]{2}\b",
    _I,
)

# Broken visual pointers when no breakdown widget is present (EN / ES / HI / Hinglish).
BREAKDOWN_POINTER = re.compile(
    r"\b(?:(?:in|on|from|see|check|use|try|look(?:ing)? at|shown in|as shown in|move|slide|drag|adjust|open)\s+)?"
    r"the\s+(?:breakdown\s+)?widget(?:\s+(?:on the (?:left|right)|below|above|beside|here))?\b"
    r"|\b(?:in|on|from|see|check|use|try|look(?:ing)? at|shown in|as shown in|move|slide|drag|adjust|open)\s+"
    r"the\s+breakdown(?:\s+(?:on the (?:left|right)|below|above|beside|here))?\b(?!\s+of\b)"
    r"|\b(?:in|on)\s+the\s+(?:chart|graph|receipt|bridge|timeline)\s+on\s+the\s+(?:left|right)\b"
    r"|\bon\s+the\s+(?:left|right)\b[^.?!।]{0,40}\b(?:widget|breakdown|receipt|bridge)\b"
    r"|\b(?:en|mira|usa|prueba|observa)\s+el\s+(?:widget|desglose)(?:\s+(?:de la|a la)\s+(?:izquierda|derecha))?\b"
    r"|\bel\s+(?:widget|desglose)\s+(?:de la|a la)\s+(?:izquierda|derecha)\b"
    r"|(?:बाईं|दाईं|बायीं|दायीं|नीचे|ऊपर)\s*(?:तरफ़|ओर|वाले)?\s*(?:के\s*)?(?:विजेट|ब्रेकडाउन|चार्ट)"
    r"|(?:विजेट|ब्रेकडाउन)\s*(?:में|पर|को\s*(?:देखें|देखिए))"
    r"|\b(?:left|right)\s+(?:wale|wali|side\s+)?(?:widget|breakdown)\b"
    r"|\b(?:widget|breakdown)\s+(?:mein|me|par)\b",
    _I,
)
