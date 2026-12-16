/**
 * AIMinds Charts — catalogue (250 charts), decision tree, sample data, shape adapters, prompt guide, parser,
 * and the "chart" archetype for <Visual>. Load after app/charts/core.js, r-compare.js and r-time.js.
 *
 *   AIM_CHARTS.CATALOG            250 entries { id, name, base, renderer, opts, goal, shape, when, use }
 *   AIM_CHARTS.TREE               "What do you want to show with your data?" decision tree
 *   AIM_CHARTS.cardHTML(spec)     themed card (title, subtitle, SVG) for any { type:"chart", chart, data }
 *   AIM_CHARTS.guide(opts)        prompt text: decision tree + data shapes + every chart id
 *   AIM_CHARTS.parse(text)        chart specs found in ```visual / ```chart blocks (lenient JSON)
 *   AIM_CHARTS.normalize(raw)     any visual block → validated chart spec (or the block unchanged)
 *   AIM_CHARTS.adapt(spec, id)    data converted for another chart, or null when only a model can do it
 */
(function boot() {
  "use strict";
  // Helmet scripts can run in any order: wait for core.js, which drains this queue when it is ready.
  if (!window.AIM_CHARTS || !window.AIM_CHARTS.coreReady) { (window.__aimChartsQ = window.__aimChartsQ || []).push(boot); return; }
  const C = window.AIM_CHARTS, { num, rng, hash, esc } = C;
  // [id, name, renderer, opts, goal, shape, when]
  const P = [
    ["bar", "Bar chart", "bars", { horizontal: 1 }, "Comparison", "cat", "Compare one value across categories; reads well with long labels."],
    ["column", "Column chart", "bars", {}, "Comparison", "cat", "Compare a few categories or ordered steps with short labels."],
    ["grouped-bar", "Grouped bar chart", "bars", { horizontal: 1 }, "Comparison", "multi", "Compare two or three series inside each category."],
    ["grouped-column", "Grouped column chart", "bars", {}, "Comparison", "multi", "Compare a few series across a few periods or categories."],
    ["lollipop", "Lollipop chart", "dots", { lollipop: 1 }, "Comparison", "cat", "Many categories where full bars would feel heavy."],
    ["dot-plot", "Dot plot", "dots", {}, "Comparison", "multi", "Several values per category on one shared track."],
    ["dumbbell", "Dumbbell chart", "pair", {}, "Comparison", "pair", "Show the gap between two values in each category."],
    ["range", "Range chart", "pair", { range: 1 }, "Comparison", "pair", "Show the span from low to high per category."],
    ["slope", "Slope chart", "pair", { slope: 1 }, "Comparison", "pair", "Change between two moments for each item."],
    ["bullet", "Bullet chart", "bullet", {}, "Comparison", "kpi", "Actual against target with qualitative ranges, compactly."],
    ["pictogram", "Pictogram", "units", { pictogram: 1 }, "Comparison", "cat", "Counts as rows of symbols; friendly for broad audiences."],
    ["icon-chart", "Icon chart (proportional area)", "areas", {}, "Comparison", "cat", "Values that differ by orders of magnitude."],
    ["radial-bar", "Radial bar chart", "polar", { radialbar: 1 }, "Comparison", "cat", "Eye-catching ranking when precision matters less."],
    ["parallel", "Parallel coordinates", "parallel", {}, "Comparison", "multi", "Compare records across many dimensions, each with its own scale."],
    ["radar", "Radar chart", "radar", {}, "Comparison", "multi", "Profile items across three or more attributes."],
    ["nightingale", "Nightingale rose", "polar", {}, "Comparison", "cat", "Cyclical categories such as months or directions."],
    ["waterfall", "Waterfall chart", "waterfall", {}, "Part-to-whole", "cat", "What moved a total from start to end, step by step."],
    ["matrix", "Matrix chart", "grid", { matrix: 1 }, "Comparison", "matrix", "Yes / no relationships between two sets of categories."],
    ["small-multiples", "Small multiples", "multiples", {}, "Comparison", "multi", "Too many series for one chart: one mini chart each."],
    ["word-cloud", "Word cloud", "words", {}, "Comparison", "words", "A rough feel for which words or topics dominate."],
    ["table-chart", "Table chart", "grid", { table: 1 }, "Comparison", "matrix", "Exact numbers with colour to guide the eye."],
    ["categorical-scatter", "Categorical scatter plot", "grid", { bubbles: 1 }, "Comparison", "matrix", "A value at each pair of categories, as bubbles."],
    ["quadrant", "Quadrant chart", "xy", { kind: "quadrant" }, "Comparison", "xy", "Sort items into four groups on two measures."],
    ["pareto", "Pareto chart", "pareto", {}, "Comparison", "cat", "Find the vital few causes behind most of a total."],
    ["marimekko", "Marimekko chart", "marimekko", {}, "Part-to-whole", "multi", "Two nested shares at once: size and mix."],
    ["scatter", "Scatter plot", "xy", {}, "Correlation", "xy", "Relationship between two numeric variables."],
    ["scatter-trend", "Scatter plot with trend line", "xy", { trend: 1 }, "Correlation", "xy", "Relationship plus the overall direction."],
    ["bubble", "Bubble chart", "xy", { kind: "bubble" }, "Correlation", "xy", "Three numeric variables: x, y and size."],
    ["connected-scatter", "Connected scatter plot", "xy", { kind: "connected" }, "Correlation", "xy", "How two variables moved together over time."],
    ["hexbin", "Hexagonal binning", "xy", { kind: "hexbin" }, "Correlation", "xy", "Thousands of overlapping points: show density."],
    ["contour", "Contour plot", "xy", { kind: "contour" }, "Correlation", "xy", "A smooth density surface over two variables."],
    ["heatmap", "Heatmap", "grid", {}, "Correlation", "matrix", "Patterns across a categorical and a numeric grid."],
    ["correlogram", "Correlogram", "grid", { corr: 1 }, "Correlation", "matrix", "Pairwise correlations (-1 to 1) between variables."],
    ["stacked-bar", "Stacked bar chart", "bars", { horizontal: 1, stacked: 1 }, "Part-to-whole", "multi", "Totals and their parts across categories."],
    ["stacked-column", "Stacked column chart", "bars", { stacked: 1 }, "Part-to-whole", "multi", "Totals and their parts over a few periods."],
    ["stacked-bar-100", "100% stacked bar chart", "bars", { horizontal: 1, normalize: 1 }, "Part-to-whole", "multi", "Compare shares, not totals."],
    ["stacked-column-100", "100% stacked column chart", "bars", { normalize: 1 }, "Part-to-whole", "multi", "Mix of parts across periods."],
    ["diverging", "Diverging bar chart", "opposed", { likert: 1 }, "Part-to-whole", "multi", "Survey sentiment around a neutral midpoint."],
    ["population-pyramid", "Population pyramid", "opposed", {}, "Part-to-whole", "pair", "Age bands split between two groups."],
    ["icon-array", "Icon array", "units", { dots: 1 }, "Part-to-whole", "cat", "A part-to-whole picture anyone can count."],
    ["waffle", "Waffle chart", "units", {}, "Part-to-whole", "cat", "Percentages as a 10 × 10 grid."],
    ["pie", "Pie chart", "pie", {}, "Part-to-whole", "cat", "Two to five parts of one whole, one dominant."],
    ["donut", "Donut chart", "pie", { donut: 1 }, "Part-to-whole", "cat", "Parts of a whole with a headline number in the centre."],
    ["semi-donut", "Semicircle donut chart", "pie", { semi: 1 }, "Part-to-whole", "cat", "Parts of a whole or progress, with room for labels."],
    ["treemap", "Treemap", "tree", { layout: "treemap" }, "Hierarchy", "tree", "Values within a hierarchy in one compact view."],
    ["circle-pack", "Circular treemap", "tree", { layout: "pack" }, "Hierarchy", "tree", "A hierarchy as nested circles; inviting overviews."],
    ["convex-treemap", "Convex treemap", "tree", { layout: "voronoi" }, "Hierarchy", "tree", "A hierarchy as organic polygons that fill any shape."],
    ["venn", "Venn diagram", "sets", {}, "Relationship", "sets", "Every possible overlap between two or three sets."],
    ["euler", "Euler diagram", "sets", { euler: 1 }, "Relationship", "sets", "Only the overlaps that really exist, sized."],
    ["gauge", "Circular gauge", "gauge", {}, "Numbers", "kpi", "One KPI against a target zone."],
    ["funnel", "Funnel chart", "funnel", {}, "Flow", "cat", "Decreasing values from stage to stage."],
    ["pyramid", "Pyramid chart", "funnel", { pyramid: 1 }, "Hierarchy", "cat", "Ordered levels from broad base to narrow top."],
    ["sunburst", "Sunburst chart", "tree", { layout: "sunburst" }, "Hierarchy", "tree", "Levels of a hierarchy as rings."],
    ["icicle", "Icicle chart", "tree", { layout: "icicle" }, "Hierarchy", "tree", "Hierarchy levels as stacked bands; easy to label."],
    ["dendrogram", "Dendrogram", "tree", {}, "Hierarchy", "tree", "Relationships and clusters in a tree."],
    ["org-chart", "Org chart", "tree", { layout: "org" }, "Hierarchy", "tree", "Reporting lines from the top down."],
    ["line", "Line chart", "lines", {}, "Data over time", "multi", "Trends over continuous time."],
    ["spline", "Spline chart", "lines", { smooth: 1 }, "Data over time", "multi", "Trends that change smoothly."],
    ["step-line", "Step line chart", "lines", { step: 1 }, "Data over time", "multi", "Values that change at specific moments (prices, stock)."],
    ["area", "Area chart", "lines", { area: 1 }, "Data over time", "multi", "How much, as well as which way."],
    ["stacked-area", "Stacked area chart", "lines", { stacked: 1 }, "Data over time", "multi", "A total over time and what makes it up."],
    ["stacked-area-100", "100% stacked area chart", "lines", { normalize: 1 }, "Data over time", "multi", "How the mix of a total shifts over time."],
    ["streamgraph", "Stream graph", "lines", { stream: 1 }, "Data over time", "multi", "Broad shifts in many series, organically."],
    ["bump", "Bump chart", "lines", { bump: 1 }, "Data over time", "multi", "Who leads and how rankings change."],
    ["bump-area", "Bump area chart", "bumparea", {}, "Data over time", "multi", "Rank and size together over time."],
    ["candlestick", "Candlestick chart", "ohlc", {}, "Data over time", "ohlc", "Open, high, low and close per period."],
    ["ohlc", "OHLC chart", "ohlc", { bars: 1 }, "Data over time", "ohlc", "Compact price ranges for dense timelines."],
    ["gantt", "Gantt chart", "gantt", {}, "Data over time", "tasks", "Tasks against time: start, length, overlap."],
    ["barcode", "Barcode chart", "dist", { kind: "barcode" }, "Distribution", "dist", "Many observations on one axis in little space."],
    ["timeline", "Timeline", "timeline", {}, "Data over time", "events", "Key moments in order."],
    ["calendar-heatmap", "Calendar heatmap", "calendar", {}, "Data over time", "calendar", "Daily values by week and weekday."],
    ["horizon", "Horizon chart", "horizon", {}, "Data over time", "multi", "Many time series in very little height."],
    ["control-chart", "Control chart", "lines", { control: 1 }, "Data over time", "multi", "Is a process stable? Mean and control limits."],
    ["combo", "Bar and line combo", "lines", { combo: 1 }, "Data over time", "multi", "A volume and a rate on one shared axis."],
    ["range-area", "Range area chart", "lines", { band: 1 }, "Data over time", "pair", "A band between low and high over time (forecast, min-max)."],
    ["cumulative", "Cumulative line chart", "lines", { cumulative: 1 }, "Data over time", "multi", "Running totals toward a goal."],
    ["moving-average", "Line with moving average", "lines", { ma: 3 }, "Data over time", "multi", "Noisy series with the underlying trend."],
    ["histogram", "Histogram", "dist", { kind: "histogram" }, "Distribution", "dist", "How often values fall into ranges."],
    ["radial-histogram", "Radial histogram", "dist", { kind: "radialhist" }, "Distribution", "dist", "A distribution with cyclical bins, eye-catching."],
    ["density", "Density plot", "dist", { kind: "density" }, "Distribution", "dist", "Compare the shape of a few distributions."],
    ["ridgeline", "Ridgeline plot", "dist", { kind: "ridgeline" }, "Distribution", "dist", "Many distributions stacked like a mountain range."],
    ["strip", "Strip plot", "dist", { kind: "strip" }, "Distribution", "dist", "Every data point per group, under ~30 each."],
    ["jitter", "Jitter plot", "dist", { kind: "jitter" }, "Distribution", "dist", "Strip plot with less overlap."],
    ["beeswarm", "Beeswarm chart", "dist", { kind: "beeswarm" }, "Distribution", "dist", "Every point visible, none overlapping."],
    ["box", "Box plot", "dist", { kind: "box" }, "Distribution", "dist", "Median, spread and outliers at a glance."],
    ["violin", "Violin plot", "dist", { kind: "violin" }, "Distribution", "dist", "Summary statistics and shape together."],
    ["stripes", "One-dimensional heatmap", "dist", { kind: "stripes" }, "Distribution", "dist", "One variable's evolution as coloured stripes."],
    ["sankey", "Sankey diagram", "flow", { kind: "sankey" }, "Flow", "flow", "Split and flow of quantities between stages."],
    ["flowchart", "Flow chart", "flowchart", {}, "Flow", "flowchart", "Steps and decisions in a process."],
    ["chord", "Chord diagram", "flow", { kind: "chord" }, "Relationship", "flow", "Two-way flows between groups."],
    ["arc", "Arc diagram", "flow", { kind: "arc" }, "Relationship", "flow", "Which items connect, along one axis."],
    ["network", "Network diagram", "flow", { kind: "network" }, "Relationship", "flow", "Clusters and hubs among individual nodes."],
    ["choropleth", "Choropleth map", "world", { kind: "choropleth" }, "Geospatial", "geo", "Rates by country, real-size regions."],
    ["geo-heatmap", "Geographic heatmap", "world", { kind: "geoheat" }, "Geospatial", "geopoints", "Hotspots without region borders."],
    ["bubble-map", "Bubble map", "world", { kind: "bubble" }, "Geospatial", "geopoints", "Amounts at places, sized."],
    ["tile-map", "Tile map", "tilemap", {}, "Geospatial", "geo", "US states as equal tiles so small states count."],
    ["kpi-cards", "KPI cards with sparklines", "kpis", {}, "Numbers", "kpis", "Headline numbers with direction and trend."],
    ["progress-rings", "Progress rings", "gauge", { rings: 1 }, "Numbers", "kpi", "Several goals as completion rings."],
    ["progress-bars", "Progress bars", "gauge", { bars: 1 }, "Numbers", "kpi", "Completion of several goals, easy to compare."],
  ];
  // Use-case charts: named, opinionated presets of a base chart. id|Name|base|opts JSON|when
  const U = `sorted-bar|Sorted bar chart|bar|{"sort":1}|Ranking from largest to smallest.
highlight-bar|Highlight bar chart|bar|{"highlight":0}|One category matters; the rest is context.
rounded-bar|Rounded bar chart|bar|{"rounded":1}|Friendly dashboards and product UIs.
thin-column|Thin column chart|column|{"thin":1}|Many periods in narrow space.
sorted-column|Sorted column chart|column|{"sort":1}|Ranked categories with short labels.
highlight-column|Highlight column chart|column|{"highlight":0}|Call out this year's or one region's result.
rounded-column|Rounded column chart|column|{"rounded":1}|Soft, app-like column charts.
grouped-rounded|Rounded grouped columns|grouped-column|{"rounded":1}|Side-by-side series, app style.
stacked-rounded|Rounded stacked columns|stacked-column|{"rounded":1}|Totals with parts, app style.
revenue-bridge|Revenue bridge|waterfall|{}|What moved revenue from last period to this one.
pnl-bridge|Profit and loss bridge|waterfall|{}|From revenue to profit through costs.
budget-variance|Budget variance waterfall|waterfall|{"total":false}|Over and under budget by line item.
cohort-heatmap|Cohort retention heatmap|heatmap|{"suffix":"%"}|Retention by signup cohort and month.
seasonality-heatmap|Seasonality heatmap|heatmap|{}|Monthly peaks by product or region.
activity-heatmap|Activity heatmap|heatmap|{}|Busy hours by weekday.
risk-heatmap|Risk heatmap|heatmap|{}|Likelihood by impact.
retention-curve|Retention curve|line|{"suffix":"%"}|Share of users still active over time.
burn-down|Burn-down chart|step-line|{}|Work remaining in a sprint.
burn-up|Burn-up chart|cumulative|{}|Work done toward scope.
signups-cumulative|Cumulative sign-ups|cumulative|{}|Running total toward a launch goal.
sales-funnel|Sales funnel|funnel|{}|Leads to closed deals by stage.
conversion-funnel|Conversion funnel|funnel|{}|Visit to purchase drop-off.
hiring-funnel|Hiring funnel|funnel|{}|Applicants to offers.
market-share-donut|Market share donut|donut|{}|Share of a market by company.
budget-donut|Budget split donut|donut|{}|Where the money goes.
progress-donut|Progress semicircle|semi-donut|{"thin":1}|Completion toward one goal.
budget-treemap|Budget treemap|treemap|{}|Spending by department and line.
market-map|Market map treemap|treemap|{}|Market size by segment and player.
portfolio-treemap|Portfolio treemap|treemap|{}|Holdings by sector and stock.
storage-sunburst|Storage sunburst|sunburst|{}|Disk use by folder level.
taxonomy-icicle|Taxonomy icicle|icicle|{}|Category trees with readable labels.
team-org|Team org chart|org-chart|{}|Who reports to whom.
cluster-dendrogram|Cluster dendrogram|dendrogram|{}|Results of hierarchical clustering.
customer-journey-sankey|Customer journey Sankey|sankey|{}|Paths between pages or stages.
energy-sankey|Energy flow Sankey|sankey|{}|Sources to uses with losses.
budget-sankey|Budget flow Sankey|sankey|{}|Income to spending categories.
migration-chord|Migration chord|chord|{}|Movement between regions both ways.
trade-chord|Trade flows chord|chord|{}|Imports and exports between partners.
likert-survey|Likert survey chart|diverging|{}|Agreement scales across questions.
sentiment-diverging|Sentiment diverging bars|diverging|{}|Positive versus negative mentions.
age-pyramid|Age pyramid|population-pyramid|{}|Age structure of two groups.
butterfly|Butterfly chart|population-pyramid|{}|Two groups mirrored across categories.
gender-gap-dumbbell|Gap dumbbell|dumbbell|{}|Pay or score gaps per category.
before-after-slope|Before and after slope chart|slope|{}|Each item's change between two dates.
min-max-range|Min-max range chart|range|{}|Daily or seasonal ranges.
price-candles|Price candlestick chart|candlestick|{}|Daily stock or crypto prices.
sprint-gantt|Sprint plan Gantt|gantt|{}|Tasks and owners across sprint weeks.
launch-gantt|Launch plan Gantt|gantt|{}|Workstreams to a launch date.
roadmap-timeline|Roadmap timeline|timeline|{}|Milestones by quarter.
history-timeline|History timeline|timeline|{}|Key events of a story.
commit-calendar|Contribution calendar|calendar-heatmap|{"style":"strip"}|Daily activity over months.
habit-calendar|Habit tracker calendar|calendar-heatmap|{"binary":1}|Streaks and gaps by day.
climate-stripes|Climate stripes|stripes|{}|Temperature anomalies by year.
feature-matrix|Feature comparison matrix|matrix|{}|Which product has which feature.
pricing-table|Pricing comparison table|table-chart|{}|Plans by price and limits.
scorecard-table|Scorecard table|table-chart|{}|Metrics by team with colour cues.
survey-bubbles|Survey bubble grid|categorical-scatter|{}|Answers by question and segment.
priority-matrix|Effort and impact matrix|quadrant|{}|What to do first.
bcg-matrix|Growth-share matrix|quadrant|{}|Products by market growth and share.
risk-return|Risk and return scatter|scatter-trend|{}|Assets by volatility and return.
skills-radar|Skills radar|radar|{}|Team or candidate skill profiles.
competitor-radar|Competitor radar|radar|{}|Products compared across attributes.
league-bump|League table bump chart|bump|{}|Standings week by week.
ranking-bump|Ranking bump chart|bump|{}|Brand or app rankings over time.
okr-progress|OKR progress bars|progress-bars|{}|Key results toward targets.
goal-rings|Goal progress rings|progress-rings|{}|Personal or team goals.
kpi-scorecard|KPI scorecard|kpi-cards|{}|Headline metrics for a review.
target-bullets|Targets bullet chart|bullet|{}|Several KPIs against targets.
speedometer|Speedometer gauge|gauge|{}|One score with zones.
wallet-waffle|Share-of-wallet waffle|waffle|{}|Where every 100 goes.
population-icons|Population icon array|icon-array|{"person":1}|Out of 100 people.
unit-pictogram|Unit pictogram|pictogram|{}|Each symbol is a fixed number of units.
keyword-cloud|Keyword cloud|word-cloud|{}|Most frequent keywords or tags.
topic-network|Topic network|network|{}|Topics linked by co-occurrence.
supply-network|Supply network|network|{}|Suppliers, plants and customers.
process-flow|Process flow chart|flowchart|{}|How a request moves through steps.
decision-flow|Decision flow chart|flowchart|{}|Yes / no branches to an outcome.
approval-flow|Approval workflow|flowchart|{}|Review and sign-off paths.
state-tiles|US state tile map|tile-map|{}|State results without size bias.
country-choropleth|Country choropleth|choropleth|{}|A rate per country.
store-bubbles|Locations bubble map|bubble-map|{}|Sales or users by city.
incident-hotspots|Hotspot map|geo-heatmap|{}|Where events cluster.
salary-box|Salary box plot|box|{}|Pay bands by role.
latency-violin|Latency violin plot|violin|{}|Response-time shape by service.
response-histogram|Response-time histogram|histogram|{"bins":18}|How long requests take.
nps-histogram|Score histogram|histogram|{"bins":10}|Spread of 0–10 scores.
ab-density|A/B test density|density|{}|Two variants' outcome distributions.
ratings-beeswarm|Ratings beeswarm|beeswarm|{}|Every rating, none hidden.
experiment-strip|Experiment strip plot|strip|{}|Each trial per group.
traffic-horizon|Traffic horizon chart|horizon|{}|Many servers' load in little space.
portfolio-marimekko|Portfolio Marimekko|marimekko|{}|Segment size and product mix.
defects-pareto|Defects Pareto|pareto|{}|The few causes behind most defects.
process-control|Process control chart|control-chart|{}|Spot runs outside control limits.
revenue-combo|Revenue and margin combo|combo|{}|Volume as bars, rate as a line.
forecast-band|Forecast band|range-area|{}|Forecast with its uncertainty band.
trend-smoothed|Smoothed trend|moving-average|{"ma":4}|Weekly noise with the trend line.
revenue-mix|Revenue mix stacked area|stacked-area|{}|Product lines adding up to the total.
channel-mix|Channel mix 100% area|stacked-area-100|{}|Share of traffic by channel.
genre-stream|Genre stream graph|streamgraph|{}|Listening by genre across years.
sales-lines|Regional sales lines|line|{"endLabels":1}|Several regions, labelled at the end.
smooth-area|Smooth area chart|area|{"smooth":1}|A soft volume trend.
stepped-area|Stepped area chart|step-line|{"area":1}|Levels held between changes.
spline-markers|Spline with markers|spline|{"markers":1}|Smooth trend with each data point.
zoomed-line|Zoomed line chart|line|{"zero":false}|Small changes on a large base.
heat-correlations|Correlation matrix|correlogram|{}|Which metrics move together.
density-contour|Density contour|contour|{}|Where two measures concentrate.
hexbin-density|Hexbin density|hexbin|{"radius":18}|Dense two-variable data.
growth-bubbles|Growth bubble chart|bubble|{}|Revenue, growth and size together.
path-scatter|Path over time|connected-scatter|{}|Two indicators' joint path by year.
nested-circles|Nested circles|circle-pack|{}|Organisation or catalogue overview.
voronoi-map|Voronoi treemap|convex-treemap|{}|Organic hierarchy for infographics.
audience-euler|Audience overlap Euler|euler|{}|Real overlap between audiences.
skills-venn|Skills Venn|venn|{}|Shared and unique skills.
stage-pyramid|Stage pyramid|pyramid|{}|Levels from base to top.
segment-columns|Segment columns|grouped-column|{}|Segments by quarter.
regional-bars|Regional grouped bars|grouped-bar|{}|Regions across two years.
mix-bars|Mix 100% bars|stacked-bar-100|{}|Share of each answer per group.
mix-columns|Mix 100% columns|stacked-column-100|{}|Share of each channel per month.
parts-bars|Parts stacked bars|stacked-bar|{}|Totals and parts per team.
ranking-lollipop|Ranking lollipop|lollipop|{}|Long ranked lists.
season-dots|Seasons dot plot|dot-plot|{}|Values per season on one track.
rose-months|Monthly rose|nightingale|{}|Months around a circle.
ring-ranking|Radial ranking|radial-bar|{}|A ranking as rings.
area-icons|Proportional circles|icon-chart|{}|Very different sizes side by side.
records-parallel|Records parallel plot|parallel|{}|Cars, phones or plans across specs.
multiples-bars|Small multiple bars|small-multiples|{"bars":1}|One mini bar chart per series.
flow-arcs|Connection arcs|arc|{}|Links along a sequence.
daily-bars|Daily volume barcode|barcode|{}|Each event as a tick.
mountain-ridges|Distribution ridges|ridgeline|{}|Monthly distributions stacked.
cyclic-histogram|Cyclical histogram|radial-histogram|{}|Hours or directions in a circle.
jittered-points|Jittered points|jitter|{}|Overlapping observations spread out.
kpi-trends|KPI trend tiles|kpi-cards|{}|Metrics with sparklines for a dashboard.
stock-ohlc|Stock OHLC|ohlc|{}|Dense price ranges.
crypto-candles|Crypto candles|candlestick|{}|Volatile prices per day.
project-timeline|Project timeline|timeline|{}|Phases and dates.
event-agenda|Event agenda timeline|timeline|{}|Sessions through a day.
wealth-waterfall|Net worth waterfall|waterfall|{}|What changed your net worth.
cash-flow-sankey|Cash-flow Sankey|sankey|{}|Where cash comes from and goes.
vote-tiles|Election tile map|tile-map|{}|Results by state.
co-occurrence-chord|Co-occurrence chord|chord|{}|Tags appearing together.
team-network|Team collaboration network|network|{}|Who works with whom.
pass-network|Passing network|network|{}|Passes between players.
grade-box|Grades box plot|box|{}|Scores by class.
waiting-violin|Wait-time violin|violin|{}|Wait times by clinic.
temperature-stripes|Temperature stripes|stripes|{}|Warming year by year.
portfolio-donut|Portfolio allocation donut|donut|{}|Asset allocation.
traffic-sources|Traffic sources pie|pie|{}|Where visitors come from.
nutrition-waffle|Nutrition waffle|waffle|{}|Macronutrient split.
crowd-icons|Survey respondents icon array|icon-array|{"person":1}|Answers out of 100 respondents.
stack-share|Stacked share columns|stacked-column|{}|Units by product per quarter.
attainment-bullets|Quota attainment bullets|bullet|{}|Reps against quota.
uptime-rings|Uptime rings|progress-rings|{}|Service uptime goals.
hours-calendar|Hours calendar|calendar-heatmap|{}|Hours logged per day.
reading-bump|Reading list ranks|bump-area|{}|Rank and size of categories over time.`;
  const byId = {};
  const CATALOG = P.map(([id, name, renderer, opts, goal, shape, when]) => (byId[id] = { id, name, base: id, renderer, opts, goal, shape, when, use: "" }));
  U.split("\n").forEach((line) => { const [id, name, base, opts, when] = line.split("|"), b = byId[base]; if (!b || byId[id]) return; CATALOG.push((byId[id] = { ...b, id, name, base, opts: { ...b.opts, ...JSON.parse(opts || "{}") }, when, use: when })); });
  const GOALS = ["Comparison", "Correlation", "Part-to-whole", "Data over time", "Hierarchy", "Distribution", "Flow", "Relationship", "Geospatial", "Numbers"];

  /* The decision tree (after Datylon's guide): [label, children | chart id]. */
  const TREE = [
    ["Comparison", [["One value per category", [["Ordered categories", [["Few categories", "bar"], ["Many categories", "lollipop"]]], ["No ordered categories", [["Few categories", "column"]]]]], ["Two values per category", [["No ordered values", [["Comparison", "dumbbell"], ["Range", "range"]]], ["Ordered values", "slope"], ["Value and target", "bullet"]]], ["Multiple values per category", [["Few values (2–3)", [["Compare values", "grouped-bar"], ["Spot patterns", "radar"]]], ["Many values (2–5)", "dot-plot"], ["Too many values for one chart", "small-multiples"]]]]],
    ["Correlation", [["Two numerical variables", "scatter"], ["Three numerical variables", "bubble"], ["Categorical / numerical", "heatmap"]]],
    ["Part-to-whole", [["One whole", [["Parts breakdown", "donut"], ["Grid-based breakdown", "waffle"], ["Step-by-step breakdown", "waterfall"]]], ["Multiple wholes", [["Stacked values", [["Two variables", "stacked-bar"], ["Three variables", "marimekko"]]], ["Opposing values", [["Sentiment", "diverging"], ["Demographics", "population-pyramid"]]]]]]],
    ["Data over time", [["Trend", [["Focus on change", "line"], ["Focus on quantity", [["Individual series", "area"], ["Parts of a whole", "stacked-area"]]]]], ["Ranking", "bump"], ["Flow", "streamgraph"], ["Planning", "gantt"]]],
    ["Hierarchy", [["Values within a hierarchy", "treemap"], ["Levels of the hierarchy", "sunburst"], ["Relationships", "dendrogram"]]],
    ["Distribution", [["Individual data points", "strip"], ["Summarized distribution", [["Summary statistics", "box"], ["Summary and shape", "violin"]]], ["Shape of distribution", [["Frequency", "histogram"], ["Spread", "density"]]]]],
    ["Flow", [["Quantities", [["Split and flow between multiple stages", "sankey"], ["Decreasing values from step to step", "funnel"]]], ["Steps in a process", "flowchart"]]],
    ["Relationship", [["Connections", [["Groups or categories", [["Two-dimensional", "chord"], ["One-dimensional", "arc"]]], ["Unique individuals or nodes", "network"]]], ["Overlap", "venn"]]],
    ["Geospatial", [["Hotspots without region borders", "geo-heatmap"], ["Specific geographic regions", [["Real-sized regions", "choropleth"], ["Equally sized regions", "tile-map"]]]]],
  ];
  const treeText = (nodes, depth) => nodes.map(([l, k]) => (Array.isArray(k) ? `${"  ".repeat(depth)}${l}\n${treeText(k, depth + 1)}` : `${"  ".repeat(depth)}${l} → ${k}`)).join("\n");

  /* Sample data per shape, deterministic per chart id (used for previews, the kitchensink and as a last resort). */
  const FRUIT = ["Grape", "Banana", "Blueberry", "Orange", "Apple", "Pineapple", "Mango", "Strawberry"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  /* Use cases get their own realistic samples, so variants of one chart look like the job they do. */
  const flowOf = (rows) => { const ns = []; rows.forEach(([s, t]) => { [s, t].forEach((x) => { if (!ns.includes(x)) ns.push(x); }); }); return { nodes: ns.map((n) => ({ id: n, name: n })), links: rows.map(([source, target, value]) => ({ source, target, value })) }; };
  const fcOf = (nodes, edges) => ({ nodes: nodes.map(([id, label, kind]) => ({ id, label, kind })), edges: edges.map(([from, to, label]) => ({ from, to, label })) });
  const daysFrom = (start, n, f) => ({ start, values: Array.from({ length: n }, (_, i) => f(i, new Date(new Date(`${start}T00:00:00`).getTime() + i * 864e5).getDay())) });
  const SAMPLE_BY_ID = {
    sankey: () => flowOf([["Search", "Product page", 520], ["Social", "Blog", 180], ["Social", "Product page", 120], ["Email", "Pricing", 180], ["Ads", "Product page", 300], ["Blog", "Product page", 120], ["Blog", "Left", 60], ["Product page", "Pricing", 610], ["Product page", "Left", 450], ["Pricing", "Sign-up", 360], ["Pricing", "Trial", 180], ["Pricing", "Left", 250]]),
    "customer-journey-sankey": () => flowOf([["Social media", "Blog", 700], ["Social media", "Product pages", 900], ["Social media", "Exit", 200], ["Organic search", "Blog", 1200], ["Organic search", "Pricing page", 800], ["Organic search", "Product pages", 600], ["Google Ads", "Pricing page", 1100], ["Google Ads", "Product pages", 1400], ["Google Ads", "Blog", 400], ["Email campaign", "Product pages", 500], ["Email campaign", "Pricing page", 400], ["Blog", "Product pages", 900], ["Blog", "Newsletter sign-up", 700], ["Blog", "Exit", 700], ["Pricing page", "Start trial", 1300], ["Pricing page", "Contact sales", 400], ["Pricing page", "Exit", 600], ["Product pages", "Add to cart", 1600], ["Product pages", "Start trial", 500], ["Product pages", "Exit", 2200], ["Start trial", "Paid conversion", 900], ["Start trial", "Churn", 900], ["Add to cart", "Purchase", 1000], ["Add to cart", "Exit", 600]]),
    "energy-sankey": () => flowOf([["Solar", "Electricity", 120], ["Wind", "Electricity", 180], ["Hydro", "Electricity", 90], ["Nuclear", "Electricity", 200], ["Natural gas", "Electricity", 140], ["Natural gas", "Heat", 120], ["Coal", "Electricity", 150], ["Electricity", "Homes", 260], ["Electricity", "Industry", 290], ["Electricity", "Commercial", 170], ["Electricity", "Transport", 60], ["Electricity", "Losses", 100], ["Heat", "Homes", 70], ["Heat", "Industry", 30], ["Heat", "Losses", 20]]),
    "budget-sankey": () => flowOf([["Salary", "Monthly budget", 4200], ["Freelance", "Monthly budget", 900], ["Interest", "Monthly budget", 150], ["Monthly budget", "Housing", 1600], ["Monthly budget", "Savings", 1100], ["Monthly budget", "Food", 650], ["Monthly budget", "Investments", 500], ["Monthly budget", "Fun", 450], ["Monthly budget", "Bills", 420], ["Monthly budget", "Transport", 300], ["Monthly budget", "Health", 230]]),
    "cash-flow-sankey": () => flowOf([["Subscriptions", "Cash in", 640], ["Services", "Cash in", 210], ["Licensing", "Cash in", 90], ["Cash in", "Payroll", 420], ["Cash in", "Marketing", 140], ["Cash in", "Cloud", 120], ["Cash in", "R&D tools", 110], ["Cash in", "Retained", 90], ["Cash in", "Taxes", 60]]),
    chord: () => flowOf([["Europe", "Asia", 42], ["Europe", "Americas", 36], ["Asia", "Americas", 51], ["Africa", "Europe", 28], ["Asia", "Oceania", 19], ["Americas", "Oceania", 11], ["Africa", "Asia", 14]]),
    "migration-chord": () => flowOf([["Europe", "Americas", 31], ["Asia", "Europe", 44], ["Asia", "Americas", 38], ["Africa", "Europe", 33], ["Americas", "Europe", 12], ["Asia", "Oceania", 21], ["Africa", "Asia", 9]]),
    "trade-chord": () => flowOf([["China", "United States", 58], ["EU", "United States", 52], ["EU", "China", 47], ["Japan", "China", 22], ["Mexico", "United States", 40], ["EU", "UK", 35], ["Japan", "United States", 18]]),
    "co-occurrence-chord": () => flowOf([["Design", "Research", 24], ["Design", "Code", 31], ["Code", "Data", 38], ["Data", "Research", 17], ["Marketing", "Design", 20], ["Marketing", "Data", 14]]),
    "process-flow": () => fcOf([["a", "Request", "start"], ["b", "Triage", "step"], ["c", "Urgent?", "decision"], ["d", "Page on-call", "step"], ["e", "Queue", "step"], ["f", "Resolved", "end"]], [["a", "b"], ["b", "c"], ["c", "d", "Yes"], ["c", "e", "No"], ["d", "f"], ["e", "f"]]),
    "decision-flow": () => fcOf([["a", "Refund request", "start"], ["b", "Within 30 days?", "decision"], ["c", "Item damaged?", "decision"], ["d", "Refund in full", "step"], ["e", "Offer exchange", "step"], ["f", "Store credit", "step"], ["g", "Closed", "end"]], [["a", "b"], ["b", "c", "Yes"], ["b", "f", "No"], ["c", "d", "Yes"], ["c", "e", "No"], ["d", "g"], ["e", "g"], ["f", "g"]]),
    "approval-flow": () => fcOf([["a", "Draft", "start"], ["b", "Manager review", "step"], ["c", "Approved?", "decision"], ["d", "Revise", "step"], ["e", "Finance check", "step"], ["f", "Over budget?", "decision"], ["g", "VP sign-off", "step"], ["h", "Published", "end"]], [["a", "b"], ["b", "c"], ["c", "e", "Yes"], ["c", "d", "No"], ["d", "b"], ["e", "f"], ["f", "g", "Yes"], ["f", "h", "No"], ["g", "h"]]),
    "sales-funnel": () => ({ labels: ["Leads", "Qualified", "Proposal", "Negotiation", "Closed won"], values: [4200, 2100, 980, 520, 310] }),
    "hiring-funnel": () => ({ labels: ["Applicants", "Screened", "Interviewed", "Final round", "Offers", "Hired"], values: [1800, 640, 210, 60, 24, 18] }),
    "commit-calendar": () => { const r = rng(91); return daysFrom("2025-11-03", 364, (i, wd) => (i > 52 && i < 66 ? 0 : wd === 0 || wd === 6 ? (r() > 0.75 ? Math.round(r() * 4) : 0) : r() > 0.12 ? 1 + Math.round(r() * r() * 11) : 0)); },
    "habit-calendar": () => { const r = rng(17); let run = 0; return daysFrom("2026-01-05", 126, () => { run = run > 0 ? run - 1 : r() > 0.84 ? 2 + Math.round(r() * 3) : 0; return run ? 0 : r() > 0.08 ? 1 + Math.round(r() * 2) : 0; }); },
    "hours-calendar": () => { const r = rng(5); return daysFrom("2026-01-05", 91, (i, wd) => (wd === 0 || wd === 6 ? (r() > 0.7 ? Math.round(r() * 3) : 0) : 4 + Math.round(r() * 5))); },
    "calendar-heatmap": () => { const r = rng(33); return daysFrom("2026-01-05", 182, (i, wd) => (r() > 0.18 ? Math.round((wd === 0 || wd === 6 ? 0.4 : 1) * (1 + r() * 11)) : 0)); },
    "wallet-waffle": () => ({ labels: ["Housing", "Savings", "Food", "Transport", "Fun", "Other", "Health"], values: [34, 18, 14, 12, 9, 7, 6] }),
    "nutrition-waffle": () => ({ labels: ["Carbohydrates", "Protein", "Fat"], values: [48, 27, 25] }),
    "population-icons": () => ({ labels: ["Urban", "Suburban", "Rural"], values: [57, 27, 16] }),
    "crowd-icons": () => ({ labels: ["Agree", "Neutral", "Disagree"], values: [46, 22, 32] }),
    "unit-pictogram": () => ({ labels: ["Amsterdam", "Copenhagen", "Utrecht", "Berlin", "Paris"], values: [1200, 960, 720, 480, 360] }),
    "supply-network": () => ({ nodes: ["Steel Co", "Chip Fab", "Glass Ltd", "Plant A", "Plant B", "Retail EU", "Retail US", "Online"].map((n, i) => ({ id: n, name: n, group: i < 3 ? 0 : i < 5 ? 1 : 2 })), links: [["Steel Co", "Plant A"], ["Steel Co", "Plant B"], ["Chip Fab", "Plant A"], ["Glass Ltd", "Plant B"], ["Plant A", "Retail EU"], ["Plant A", "Online"], ["Plant B", "Retail US"], ["Plant B", "Online"]].map(([source, target]) => ({ source, target, value: 1 })) }),
    "topic-network": () => ({ nodes: ["Pricing", "Onboarding", "Billing", "Mobile app", "Search", "Performance", "Dark mode", "Exports"].map((n, i) => ({ id: n, name: n, group: i % 3 })), links: [["Pricing", "Billing"], ["Pricing", "Onboarding"], ["Onboarding", "Mobile app"], ["Search", "Performance"], ["Mobile app", "Performance"], ["Mobile app", "Dark mode"], ["Exports", "Billing"], ["Search", "Exports"], ["Performance", "Dark mode"]].map(([source, target]) => ({ source, target, value: 1 })) }),
  };
  function sample(id) {
    if (SAMPLE_BY_ID[id]) return SAMPLE_BY_ID[id]();
    const e = byId[id] || byId.bar, r = rng(hash(id) + 3), rv = (a, b) => Math.round(a + r() * (b - a)), sh = e.shape;
    const normal = (m, s) => m + s * Math.sqrt(-2 * Math.log(r() || 1e-6)) * Math.cos(2 * Math.PI * r());
    if (sh === "cat") { if (e.renderer === "waterfall") return { labels: ["Start", "New sales", "Upsell", "Churn", "Discounts", "FX"], values: [420, 160, 80, -95, -40, 25], totalLabel: "End" }; if (e.renderer === "funnel") return { labels: ["Visits", "Sign-ups", "Trials", "Paid", "Renewed"], values: [12000, 4100, 1900, 760, 540] }; return { labels: FRUIT.slice(0, e.renderer === "pie" ? 5 : 8), values: FRUIT.map(() => rv(18, 96)).slice(0, e.renderer === "pie" ? 5 : 8) }; }
    if (sh === "multi") { const n = e.renderer === "lines" || e.renderer === "horizon" || e.renderer === "bumparea" ? 12 : e.renderer === "radar" || e.renderer === "parallel" ? 6 : 5, names = e.renderer === "opposed" ? ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"] : e.renderer === "multiples" || e.renderer === "horizon" ? ["North", "South", "East", "West", "Central", "Coast"] : ["North", "South", "West"];
      const labels = e.renderer === "lines" || e.renderer === "horizon" || e.renderer === "bumparea" ? MONTHS : e.renderer === "radar" || e.renderer === "parallel" ? ["Price", "Speed", "Quality", "Support", "Design", "Reach"] : e.renderer === "opposed" ? ["Pay", "Growth", "Culture", "Tools", "Balance"] : ["Q1", "Q2", "Q3", "Q4", "Q5"].slice(0, n);
      return { labels, series: names.map((name, k) => { let v = rv(30, 70); return { name, values: labels.map(() => (v = Math.max(4, v + rv(-12, 14) + (e.opts.bump ? 0 : k)))) }; }) }; }
    if (sh === "pair") { const labels = e.renderer === "opposed" ? ["80+", "70–79", "60–69", "50–59", "40–49", "30–39", "20–29", "10–19", "0–9"] : FRUIT.slice(0, 7); return { labels, series: [{ name: e.renderer === "opposed" ? "Women" : "2025", values: labels.map(() => rv(20, 70)) }, { name: e.renderer === "opposed" ? "Men" : "2026", values: labels.map(() => rv(30, 95)) }] }; }
    if (sh === "xy") { const n = e.opts.kind === "connected" ? 10 : e.opts.kind === "hexbin" || e.opts.kind === "contour" ? 260 : e.opts.kind === "quadrant" ? 10 : 46; return { xLabel: "Effort", yLabel: "Impact", points: Array.from({ length: n }, (_, i) => { const x = e.opts.kind === "connected" ? 10 + i * 8 + rv(-3, 3) : normal(50, 18), y = x * 0.8 + normal(10, 12); return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, size: rv(5, 100), group: i % 3 === 0 ? "B" : "A", label: e.opts.kind === "connected" ? String(2016 + i) : i < 10 ? FRUIT[i % 8] : "" }; }) }; }
    if (sh === "dist") return { groups: (e.opts.kind === "stripes" ? ["Anomaly"] : ["Team A", "Team B", "Team C"]).map((name, k) => ({ name, values: Array.from({ length: e.opts.kind === "stripes" ? 60 : 90 }, (_, i) => Math.round((e.opts.kind === "stripes" ? i * 0.03 + normal(0, 0.3) : normal(50 + k * 8, 10 + k * 2)) * 10) / 10) })) };
    if (sh === "matrix") { const rows = FRUIT.slice(0, 6), cols = e.opts.matrix ? ["Juice", "Smoothie", "Baking", "Jam", "Salad"] : e.opts.corr ? rows : MONTHS.slice(0, 8); return { rows, cols, values: rows.map((_, i) => cols.map((_, j) => (e.opts.matrix ? (r() > 0.35 ? 1 : 0) : e.opts.corr ? (i === j ? 1 : Math.round((r() * 2 - 1) * 100) / 100) : rv(40, 230)))) }; }
    if (sh === "tree") return { name: "Revenue", children: ["Apple", "Banana", "Orange", "Mango"].map((n) => ({ name: n, children: ["Bag", "Bulk", "Carton"].slice(0, rv(2, 3)).map((c) => ({ name: c, value: rv(20, 150) })) })) };
    if (sh === "flow") { if (e.opts.kind === "sankey") return { nodes: ["Search", "Social", "Email", "Product page", "Pricing", "Sign-up", "Left"].map((n) => ({ id: n, name: n })), links: [["Search", "Product page", 520], ["Social", "Product page", 260], ["Email", "Pricing", 180], ["Product page", "Pricing", 430], ["Product page", "Left", 350], ["Pricing", "Sign-up", 360], ["Pricing", "Left", 250]].map(([s, t, v]) => ({ source: s, target: t, value: v })) }; const ns = ["Ana", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hana"]; return { nodes: ns.map((n, i) => ({ id: n, name: n, group: i % 3 })), links: ns.flatMap((a, i) => ns.slice(i + 1).filter(() => r() > 0.62).map((b) => ({ source: a, target: b, value: rv(1, 9) }))) }; }
    if (sh === "sets") return { sets: [{ name: "Design", size: 120 }, { name: "Code", size: 160 }, { name: "Data", size: 90 }], overlaps: [{ sets: ["Design", "Code"], size: 40 }, { sets: ["Code", "Data"], size: 35 }, { sets: ["Design", "Data"], size: 12 }] };
    if (sh === "ohlc") { const labels = Array.from({ length: 26 }, (_, i) => `D${i + 1}`); let p = 100; const o = [], h = [], l = [], c = []; labels.forEach(() => { const a = p, b = p + rv(-6, 6); o.push(a); c.push(b); h.push(Math.max(a, b) + rv(1, 4)); l.push(Math.min(a, b) - rv(1, 4)); p = b; }); return { labels, open: o, high: h, low: l, close: c }; }
    if (sh === "tasks") return { unit: "W", today: 5, tasks: [["Research", 1, 3, "Discover"], ["Interviews", 2, 4, "Discover"], ["Design", 3, 6, "Build"], ["Build API", 4, 8, "Build"], ["Front end", 5, 9, "Build"], ["QA", 8, 10, "Ship"], ["Launch", 10, 11, "Ship"]].map(([name, start, end, group]) => ({ name, start, end, group })) };
    if (sh === "events") return { items: [["Q1", "Beta opens"], ["Q2", "1,000 teams"], ["Q3", "Mobile app"], ["Q4", "Series A"], ["Q1 27", "EU region"], ["Q2 27", "Marketplace"]].map(([when, title]) => ({ when, title })) };
    if (sh === "calendar") return { start: "2026-01-05", values: Array.from({ length: 140 }, () => (r() > 0.2 ? rv(1, 12) : 0)) };
    if (sh === "geo") return e.renderer === "tilemap" ? { regions: ["CA", "TX", "NY", "FL", "WA", "IL", "PA", "OH", "GA", "NC", "MI", "NJ", "VA", "AZ", "MA", "CO", "MN", "OR", "UT", "NV"].map((id) => ({ id, value: rv(10, 95) })) } : { regions: ["United States of America", "Canada", "Brazil", "United Kingdom", "France", "Germany", "India", "China", "Japan", "Australia", "South Africa", "Mexico", "Spain", "Italy", "Nigeria", "Indonesia", "Argentina", "Sweden"].map((name) => ({ name, value: rv(10, 95) })) };
    if (sh === "geopoints") return { points: [["New York", 40.7, -74], ["London", 51.5, -0.1], ["Tokyo", 35.7, 139.7], ["São Paulo", -23.5, -46.6], ["Lagos", 6.5, 3.4], ["Mumbai", 19.1, 72.9], ["Sydney", -33.9, 151.2], ["Berlin", 52.5, 13.4], ["Toronto", 43.7, -79.4], ["Singapore", 1.35, 103.8], ["Mexico City", 19.4, -99.1], ["Cairo", 30, 31.2]].map(([name, lat, lon]) => ({ name, lat, lon, value: rv(10, 100) })) };
    if (sh === "kpi") return { items: [["Revenue", 82, 90], ["Retention", 91, 88], ["NPS", 54, 60], ["Uptime", 99, 99.9]].slice(0, e.renderer === "gauge" && !e.opts.bars && !e.opts.rings ? 1 : 4).map(([label, value, target]) => ({ label, value, target, max: 100 })) };
    if (sh === "kpis") return { items: [["Revenue", "$4.2M", "+31%"], ["Churn", "3.1%", "-0.8pt"], ["NPS", "61", "+7"], ["Active teams", "1,284", "+12%"], ["ARPU", "$52", "+4%"], ["Tickets", "312", "-9%"]].map(([label, value, delta]) => ({ label, value, delta, trend: Array.from({ length: 8 }, () => rv(20, 90)) })) };
    if (sh === "words") return { words: ["growth", "pricing", "onboarding", "support", "speed", "design", "mobile", "AI", "reports", "security", "API", "export", "teams", "search", "billing", "dark mode", "charts", "templates", "sharing", "offline"].map((text) => ({ text, value: rv(5, 100) })) };
    if (sh === "flowchart") return { nodes: [["a", "Request", "start"], ["b", "Triage", "step"], ["c", "Urgent?", "decision"], ["d", "Page on-call", "step"], ["e", "Queue", "step"], ["f", "Resolved", "end"]].map(([id, label, kind]) => ({ id, label, kind })), edges: [["a", "b"], ["b", "c"], ["c", "d", "Yes"], ["c", "e", "No"], ["d", "f"], ["e", "f"]].map(([from, to, label]) => ({ from, to, label })) };
    return { labels: FRUIT.slice(0, 5), values: [5, 4, 3, 2, 1] };
  }

  /* Shapes: detect, describe, adapt. */
  const SHAPES = {
    cat: "{labels:[s], values:[n]}", multi: "{labels:[s], series:[{name, values:[n]}]}", pair: "{labels:[s], series:[{name,values},{name,values}]} (exactly two)", xy: "{points:[{x,y,size?,group?,label?}], xLabel?, yLabel?}", dist: "{groups:[{name, values:[n raw observations]}]}",
    matrix: "{rows:[s], cols:[s], values:[[n]]}", tree: "{name, children:[{name, value?, children?}]}", flow: "{nodes:[{id,name}], links:[{source,target,value}]}", sets: "{sets:[{name,size}], overlaps:[{sets:[a,b], size}]}", ohlc: "{labels:[s], open:[n], high:[n], low:[n], close:[n]}",
    tasks: "{tasks:[{name,start,end,group?}], unit?:\"W\", today?}", events: "{items:[{when,title}]}", calendar: "{start:\"YYYY-MM-DD\", values:[n per day]}", geo: "{regions:[{name:\"Brazil\", value}]} countries, or {regions:[{id:\"CA\", value}]} US states", geopoints: "{points:[{name,lat,lon,value}]}",
    kpi: "{items:[{label,value,target?,max?,ranges?}]}", kpis: "{items:[{label,value,delta,trend:[n]}]}", words: "{words:[{text,value}]}", flowchart: "{nodes:[{id,label,kind:\"start\"|\"step\"|\"decision\"|\"end\"}], edges:[{from,to,label?}]}",
  };
  function detect(d) {
    if (!d || typeof d !== "object") return null;
    if (Array.isArray(d.points)) return d.points.some((p) => p && p.lat != null) ? "geopoints" : "xy";
    if (Array.isArray(d.groups)) return "dist";
    if (Array.isArray(d.rows) && Array.isArray(d.cols)) return "matrix";
    if (Array.isArray(d.children)) return "tree";
    if (Array.isArray(d.nodes) && Array.isArray(d.links)) return "flow";
    if (Array.isArray(d.nodes) && Array.isArray(d.edges)) return "flowchart";
    if (Array.isArray(d.sets)) return "sets";
    if (Array.isArray(d.open) && Array.isArray(d.close)) return "ohlc";
    if (Array.isArray(d.tasks)) return "tasks";
    if (Array.isArray(d.regions)) return "geo";
    if (Array.isArray(d.words)) return "words";
    if (d.start && Array.isArray(d.values)) return "calendar";
    if (Array.isArray(d.items) && d.items.length) { const x = d.items[0]; return x.when != null || x.date != null ? "events" : x.trend ? "kpis" : "kpi"; }
    if (Array.isArray(d.series)) return d.series.length === 2 ? "pair" : "multi";
    if (Array.isArray(d.labels) && Array.isArray(d.values)) return "cat";
    return null;
  }
  const fits = (have, need) => have === need || (need === "multi" && (have === "pair" || have === "cat")) || (need === "pair" && have === "multi") || (need === "cat" && (have === "multi" || have === "pair"));
  function convert(d, from, to) {
    if (!d) return null;
    if (from === to || (from === "pair" && to === "multi")) return d;
    if (to === "multi" && from === "cat") return { labels: d.labels, series: [{ name: d.name || "Value", values: d.values }] };
    if (to === "pair" && (from === "multi")) return (d.series || []).length >= 2 ? { labels: d.labels, series: d.series.slice(0, 2) } : null;
    if (to === "cat" && (from === "multi" || from === "pair")) return { labels: d.labels, values: (d.series[0] || {}).values || [] };
    if (to === "words" && from === "cat") return { words: d.labels.map((t, i) => ({ text: t, value: num(d.values[i]) })) };
    if (to === "cat" && from === "words") return { labels: d.words.map((w) => w.text), values: d.words.map((w) => num(w.value)) };
    if (to === "tree" && from === "cat") return { name: "All", children: d.labels.map((n, i) => ({ name: n, value: num(d.values[i]) })) };
    if (to === "cat" && from === "tree") { const sum = (n) => (n.children && n.children.length ? n.children.reduce((a, c) => a + sum(c), 0) : num(n.value)); return { labels: d.children.map((c) => c.name), values: d.children.map(sum) }; }
    if (to === "kpi" && from === "cat") { const mx = Math.max(...d.values.map(num), 1) * 1.2; return { items: d.labels.map((l, i) => ({ label: l, value: num(d.values[i]), max: Math.round(mx) })) }; }
    if (to === "matrix" && (from === "multi" || from === "pair")) return { rows: d.series.map((s) => s.name), cols: d.labels, values: d.series.map((s) => s.values) };
    if ((to === "multi" || to === "pair") && from === "matrix") return { labels: d.cols, series: d.rows.map((r, i) => ({ name: r, values: d.values[i] || [] })) };
    if (to === "events" && from === "tasks") return { items: d.tasks.map((t) => ({ when: `${d.unit || "W"}${t.start}`, title: t.name })) };
    if (to === "calendar" && from === "cat") return { start: "2026-01-05", values: d.values };
    if (to === "dist" && from === "cat") return { groups: [{ name: d.name || "Values", values: d.values }] };
    return null;
  }
  function adapt(spec, toId) { const e = find(toId), d = spec && spec.data, from = detect(d); if (!e || !from) return null; const out = convert(d, from, e.shape) || (fits(from, e.shape) ? convert(d, from, e.shape === "pair" ? "pair" : e.shape) : null); return out ? { ...spec, type: "chart", chart: e.id, data: out } : null; }

  /* Lookup with fuzzy matching on ids, names and loose words. */
  const loose = (s) => String(s || "").toLowerCase().replace(/chart|plot|graph|diagram/g, "").replace(/[^a-z0-9]+/g, "");
  const LOOSE = {}; CATALOG.forEach((e) => { LOOSE[loose(e.id)] = LOOSE[loose(e.id)] || e; LOOSE[loose(e.name)] = LOOSE[loose(e.name)] || e; });
  Object.entries({ hbar: "bar", barh: "bar", columns: "column", vbar: "column", doughnut: "donut", stackcols: "stacked-column", stack: "stacked-bar", boxplot: "box", candles: "candlestick", bubbles: "bubble", polar: "nightingale", spider: "radar", gantt: "gantt", cohort: "cohort-heatmap", wordcloud: "word-cloud", sparkgrid: "kpi-cards", choropleth: "choropleth", likert: "diverging", mekko: "marimekko", splom: "scatter", sunburstchart: "sunburst" }).forEach(([k, v]) => { LOOSE[k] = byId[v]; });
  const find = (id) => (id ? byId[id] || LOOSE[loose(id)] || null : null);

  /* Validation: right chart for the data, numbers coerced, sizes capped. Falls back to the best chart for the data shape. */
  const FALLBACK = { cat: "column", multi: "line", pair: "dumbbell", xy: "scatter", dist: "box", matrix: "heatmap", tree: "treemap", flow: "sankey", sets: "venn", ohlc: "candlestick", tasks: "gantt", events: "timeline", calendar: "calendar-heatmap", geo: "choropleth", geopoints: "bubble-map", kpi: "progress-bars", kpis: "kpi-cards", words: "word-cloud", flowchart: "flowchart" };
  function validate(spec) {
    const s = { ...(spec || {}) }, errors = [];
    let e = find(s.chart || s.kind || s.type);
    const have = detect(s.data);
    if (!have) { errors.push("data shape not recognised"); return { ok: false, errors, spec: s }; }
    if (!e) { errors.push(`unknown chart "${s.chart}"`); e = byId[FALLBACK[have]]; }
    if (!fits(have, e.shape)) { const conv = convert(s.data, have, e.shape); if (conv) s.data = conv; else { errors.push(`${e.id} needs ${e.shape}, got ${have}`); e = byId[FALLBACK[have]]; } }
    if (Array.isArray(s.data.values) && Array.isArray(s.data.labels)) { s.data = { ...s.data, values: s.data.values.map(num).slice(0, 40), labels: s.data.labels.map(String).slice(0, 40) }; }
    if (Array.isArray(s.data.series)) s.data = { ...s.data, series: s.data.series.slice(0, 9).map((x) => ({ ...x, values: (x.values || []).map(num) })) };
    return { ok: !errors.length, errors, spec: { ...s, type: "chart", chart: e.id } };
  }
  const lenient = (txt) => { const t = String(txt || "").trim(); try { return JSON.parse(t); } catch (_) { /* repair below */ } try { return JSON.parse(t.replace(/\/\/[^\n]*/g, "").replace(/,\s*([}\]])/g, "$1").replace(/([{,]\s*)([A-Za-z_][\w]*)\s*:/g, '$1"$2":').replace(/'/g, '"')); } catch (_) { return null; } };
  /** Any visual block → a chart spec when it names a chart (or is a chart type the chat archetypes do not have). */
  function normalize(raw) {
    if (!raw || typeof raw !== "object") return raw;
    const V = window.AIMVisuals, known = V && V.CHAT_ARCHETYPES ? V.CHAT_ARCHETYPES : {};
    if (raw.type === "chart" || (raw.chart && !known[raw.type])) return validate(raw).spec;
    if (raw.type && !known[raw.type] && find(raw.type)) return validate({ ...raw, chart: raw.type }).spec;
    if (raw.type === "visual" || raw.type === "slide.visual") return raw;
    return raw;
  }
  function parse(text) { const out = [], re = /```(?:visual|chart)\s*([\s\S]*?)```/g; let m; while ((m = re.exec(String(text || "")))) { const j = lenient(m[1]); if (j) out.push(normalize(j)); } return out; }

  /* Prompt guide: decision tree, data shapes, every chart id by goal. */
  function guide(o) {
    const opts = o || {}, ids = GOALS.map((g) => `${g}: ${CATALOG.filter((e) => e.goal === g && (!opts.compact || e.base === e.id)).map((e) => e.id).join(", ")}`).join("\n");
    return `CHARTS (${CATALOG.length} types). For data, prefer a chart block over a generic visual:
\`\`\`visual
{"type":"chart","chart":"<id>","title":"Takeaway as a sentence","subtitle":"Unit · period · source or 'illustrative'","data":{…}}
\`\`\`
Pick the chart by answering "what do you want to show with your data?":
${treeText(TREE, 0)}
Data shapes: ${Object.entries(SHAPES).map(([k, v]) => `${k} ${v}`).join(" · ")}.
Chart ids by goal (${opts.compact ? "core set; variants exist" : "all"}):
${ids}
Rules: use the user's numbers, else mark them illustrative in the subtitle; 3–12 categories; one message per chart; never dual axes.`;
  }

  /* Rendering: a themed card around the SVG. */
  /** o.w / o.h: draw on exactly that canvas (fills the box; labels keep their pixel size). Without them: 640 × 360, scaled to the width. */
  function render(spec, o) {
    const v = validate(spec), s = v.spec, e = byId[s.chart], T = C.theme(s), fn = C.R[e.renderer], fill = !!(o && o.w && o.h);
    const draw = () => {
      let out;
      try { out = fn(s.data || {}, { ...e.opts, ...(s.opts || {}), __fill: fill }, T) || { svg: "" }; } catch (err) { out = { svg: C.tx(T, C.W / 2, C.H / 2, "This chart could not be drawn from that data.", { anchor: "middle", fill: T.ink }) }; }
      return { svg: C.frame(out.svg, T, out.h, s.title || e.name, { fill }), pending: !!out.pending };
    };
    const r = fill && C.withSize ? C.withSize(Math.max(150, Math.round(o.w)), Math.max(110, Math.round(o.h)), draw) : draw();
    return { svg: r.svg, entry: e, T, spec: s, pending: r.pending };
  }
  function cardHTML(spec, o) {
    const r = render(spec, o), T = r.T, s = r.spec, bare = o && o.bare, dark = T.dark;
    const head = s.title || s.subtitle ? `<div style="display:flex; flex-direction:column; gap:4px; margin-bottom:10px;"><span style="align-self:flex-start; height:20px; padding:0 8px; display:inline-flex; align-items:center; border-radius:999px; background:${dark ? "rgba(255,255,255,.08)" : "rgba(76,116,245,.1)"}; color:${dark ? "#C9D6FF" : "#2F55D4"}; font:600 11px/1 ${T.font};">${esc(r.entry.name)}</span>${s.title ? `<span style="font:650 17px/1.25 ${T.head || T.font}; letter-spacing:-0.01em; color:${T.ink};">${esc(s.title)}</span>` : ""}${s.subtitle ? `<span style="font:450 13px/1.35 ${T.font}; color:${T.mute};">${esc(s.subtitle)}</span>` : ""}</div>` : "";
    const foot = s.note || (s.data && s.data.source) ? `<div style="margin-top:8px; font:italic 400 12px/1.4 ${T.font}; color:${T.mute};">${esc(s.note || s.data.source)}</div>` : "";
    return bare ? r.svg : `<div data-chart="${esc(s.chart)}" style="padding:16px 18px 14px; border-radius:20px; background:${spec.ds ? T.surface : "var(--am-card, #FFFFFF)"}; box-shadow:inset 0 0 0 1px ${dark ? "rgba(255,255,255,.08)" : "rgba(15,21,34,.05)"}, 0 1px 2px rgba(20,32,60,.05), 0 24px 48px -34px rgba(30,60,130,.45); font-family:${T.font};">${head}${r.svg}${foot}</div>`;
  }
  function ChartView(props) {
    const R = window.React, [, force] = R.useState(0), spec = props.spec || {};
    const html = cardHTML(spec), pending = C.R && /Loading world map/.test(html);
    R.useEffect(() => { if (pending) { const f = () => force((x) => x + 1); C.geo.subs.push(f); C.loadWorld(); } }, [pending]);
    return R.createElement("div", { "data-visual": "chart", dangerouslySetInnerHTML: { __html: html } });
  }
  function install() { const V = window.AIMVisuals; if (!V) return false; if (!V.ARCHETYPES.chart) { V.ARCHETYPES.chart = ChartView; V.CHAT_ARCHETYPES.chart = ChartView; } return true; }
  let tries = 0; const t = setInterval(() => { if (install() || ++tries > 400) clearInterval(t); }, 100);
  /** Existing visuals that are charts (for the Charts tab of the visual picker): archetypes drawn as data graphics. */
  const CHART_ARCHETYPES = "bar hbar line area donut pie stackcols stack scatter radar heatmap treemap waterfall bullet slope dumbbell lollipop calendar waffle sankey bubbles candles histogram boxplot pictogram polar sparkgrid cohort funnel gantt gauge rings progress kpi stats meter arc".split(" ");
  Object.assign(C, { isReady: () => !!(C.CATALOG && C.R && C.R.bars && C.R.flow && C.R.flowchart && C.withSize), version: "1.0.0", CATALOG, GOALS, TREE, SHAPES, CHART_ARCHETYPES, byId, find, sample, detect, adapt, convert, validate, normalize, parse, lenient, guide, render, cardHTML, install, treeText: () => treeText(TREE, 0) });
})();
