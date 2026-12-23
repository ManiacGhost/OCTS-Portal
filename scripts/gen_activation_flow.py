"""Campaign activation flowcharts (from the hand-drawn draft): docs/activation/

    A-demo-vs-real.png    Campaigns → Demo (BizInsights runs its own campaign, no CM360) or Real
    B-real-scenario.png   Real: Path 1 (CM tool makes the ad tag) vs Path 2 (Tagging360 makes it), with challenges

Run from the project root:  python scripts/gen_activation_flow.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from diagram_kit import Diagram  # noqa: E402

OUT = 'docs/activation'
SUB = 'Tagging360 (DCTM) · campaign activation · December 2026'

# ==================================================================================================== A. demo vs real
d = Diagram(1600, 900, 'Campaign activation: Demo vs Real', SUB, ['both', 'system', 'note', 'output', 'decision', 'terminal'])
d.box('cmp', 800, 150, 'Campaigns\n(created in Tagging360)', 'terminal', w=300)
d.panel(30, 230, 900, 645, 'DEMO · BIZINSIGHTS RUNS ITS OWN CAMPAIGN')
d.panel(950, 230, 620, 645, 'REAL · CLIENT CAMPAIGNS')
d.arrow([(650, 150), (480, 150), (480, 222)], label='Demo', at=(520, 140))
d.arrow([(950, 150), (1260, 150), (1260, 222)], label='Real', at=(1080, 140))

# demo flow
X = 290
d.box('who', X, 330, 'BizInsights wants to run\nand activate its campaign', 'both', w=330)
d.box('s1', X, 455, 'Step 1 · Tagging360\ncampaign → tactic → UTM link', 'both', w=330)
d.box('s2', X, 590, 'Step 2 · Upload the creative straight\nto the channel / DSP; click-through\n= the Tagging360 UTM link', 'both', w=330)
d.box('live', X, 715, 'Ad live on the channel\ne.g. LinkedIn Ads', 'output', w=330)
d.box('track', X, 820, 'Clicks tracked in analytics\nunder Tagging360 campaign IDs', 'system', w=330)
for a, b in (('who', 's1'), ('s1', 's2'), ('s2', 'live'), ('live', 'track')):
    d.link(a, 'b', b, 't')
d.box('why', 695, 345, 'CM360 is not needed for a demo\nIt adds value when ads run across\nmany publishers and DSPs', 'note', w=360)
d.box('cost', 695, 545, 'Demo costing\nLinkedIn Ads: from about $10 / day\nA 2-week test: about $300–700\nCM360: $0 (not used)', 'note', w=360, bold_first=True)
d.box('cm', 695, 745, 'If CM360 is added later\ncontract minimum fee (Google\'s own\nexample figure: $1,500; real one by quote)\n+ a fee per 1,000 impressions', 'note', w=360, bold_first=True)

# real flow
R = 1260
d.box('det', R, 320, 'Campaign details\nfrom Tagging360', 'both', w=260)
d.diamond('how', R, 455, 'Who makes\nthe ad tag?', w=200, h=116)
d.box('p1', 1105, 610, 'Path 1\nCM tool (CM360)', 'both', w=220)
d.box('p2', 1415, 610, 'Path 2\nTagging360 itself', 'system', w=220)
d.box('next', R, 790, 'Details: "Real scenario"\n(next chart)', 'terminal', w=300)
d.link('det', 'b', 'how', 't')
d.link('how', 'l', 'p1', 't', via=[(1105, 455)])
d.link('how', 'r', 'p2', 't', via=[(1415, 455)])
d.link('p1', 'b', 'next', 'l', via=[(1105, 790)])
d.link('p2', 'b', 'next', 'r', via=[(1415, 790)])
d.save('A-demo-vs-real', OUT)

# ==================================================================================================== B. real scenario
d = Diagram(1600, 900, 'Real scenario: two paths to the DSP', SUB, ['both', 'system', 'output', 'decision', 'terminal', 'note'])
d.panel(30, 115, 1050, 760, 'FLOW')
d.panel(1100, 115, 470, 760, 'CHALLENGES')
C = 555
d.box('cmp', C, 215, 'Campaign details\n(Tagging360: campaign, tactics,\nplacements, creatives, UTMs)', 'both', w=340)
d.box('p1', 300, 375, 'Path 1 · CM tool\nCM360 (or Innovid, etc.)\nmakes the ad tag', 'both', w=320)
d.box('p2', 810, 375, 'Path 2 · Tagging360\nmakes the ad tag itself\n(no CM tool)', 'system', w=320)
d.box('tag', C, 520, 'Ad tag generated\n(display tag / VAST for video)', 'output', w=360)
d.diamond('buy', C, 645, 'How is the\nad bought?', w=200, h=110)
d.box('bid', 270, 645, 'Bidding\nprogrammatic: the DSP bids\nin real-time auctions', 'both', w=280)
d.box('dir', 840, 645, 'Direct\ndeal booked with the\npublisher / DSP', 'both', w=280)
d.box('show', C, 810, 'Ad shown on the publisher webpage\n(served through the DSP)', 'terminal', w=440)
d.link('cmp', 'b', 'p1', 't', via=[(C, 300), (300, 300)])
d.link('cmp', 'b', 'p2', 't', via=[(C, 300), (810, 300)])
d.link('p1', 'b', 'tag', 'l', via=[(300, 520)])
d.link('p2', 'b', 'tag', 'r', via=[(810, 520)])
d.link('tag', 'b', 'buy', 't')
d.link('buy', 'l', 'bid', 'r')
d.link('buy', 'r', 'dir', 'l')
d.link('bid', 'b', 'show', 'l', via=[(270, 810)])
d.link('dir', 'b', 'show', 'r', via=[(840, 810)])

K = 1335
d.tag(K, 180, 'PATH 1 · CM TOOL', 420)
d.box('c1', K, 275, '1. CM360 access\nNeeds a sales contract with a minimum fee\n(or a seat on an agency\'s CM360 account)\n→ Solvable: contract or agency seat', 'note', w=430, bold_first=True)
d.box('c2', K, 405, '2. Ongoing cost\nMinimum fee + a fee per 1,000 impressions\n→ Solvable: priced by quote, predictable', 'note', w=430, bold_first=True)
d.tag(K, 500, 'PATH 2 · TAGGING360 TAGS', 420)
d.box('c3', K, 605, '3. Ad tag rejected ("no confidence")\nBig DSPs accept only certified, accredited\nad servers; our counts are not billing-grade\n→ Partly: self-serve DSPs yes; DV360 / TTD no', 'note', w=430, bold_first=True)
d.box('c4', K, 760, '4. Server cost handling\nWe serve and count every impression;\ncost grows with traffic, and we run it 24/7\n→ Solvable: CDN / serverless + a budget', 'note', w=430, bold_first=True)
d.save('B-real-scenario', OUT)
