// ── Constants ──────────────────────────────────────────────────────────────
// Deferred and Withdrawn removed for now — zero existing submissions used
// either, so this is a clean cut, not a data migration.
const DECISIONS = ['Accepted','Rejected','Waitlisted','Pending'];
const DECISION_ORDER = ['Accepted','Waitlisted','Rejected','Pending'];
// Colours are CSS custom properties (see app.css), one class per decision.
const PILL_CLASS = {Accepted:'dp-acc',Rejected:'dp-den',Waitlisted:'dp-wl',Pending:'dp-pnd'};
// Words for each outcome where they label a group of a student's colleges.
const DECISION_LABEL = { Accepted: 'Accepted', Waitlisted: 'Waitlisted', Rejected: 'Rejected', Pending: 'Pending' };

// Decisions were distinguished by colour alone, and green-vs-red is the exact
// pair red-green colourblind readers cannot separate — roughly 1 in 12 men. On
// a chart whose whole point is "who got in", that made it unreadable. Each
// decision now also has its own shape, so colour is reinforcement rather than
// the only signal. Colours themselves are pulled from a colorblind-validated
// categorical palette (dataviz skill), adjacent-pair checked in this exact
// legend order against both the light and dark chart surfaces.
const DECISION_SHAPE = {
  Accepted:'circle', Rejected:'square', Waitlisted:'triangle', Pending:'ring'
};

// Returns path geometry centred on (x,y). Absolute coordinates rather than a
// transform attribute, so the FLIP animation can own the CSS transform without
// the two fighting over the same property.
function shapePath(shape, x, y, r) {
  switch (shape) {
    case 'square': {
      const s = r * 0.9;
      return `M${x-s},${y-s}H${x+s}V${y+s}H${x-s}Z`;
    }
    case 'triangle': {
      const h = r * 1.15;
      return `M${x},${y-h}L${x+h},${y+h*0.75}L${x-h},${y+h*0.75}Z`;
    }
    case 'triangleDown': {
      const h = r * 1.15;
      return `M${x},${y+h}L${x+h},${y-h*0.75}L${x-h},${y-h*0.75}Z`;
    }
    case 'diamond': {
      const d = r * 1.25;
      return `M${x},${y-d}L${x+d},${y}L${x},${y+d}L${x-d},${y}Z`;
    }
    case 'star': {
      let p = '';
      for (let i = 0; i < 10; i++) {
        const rad = (i % 2 === 0) ? r * 1.35 : r * 0.55;
        const a = (-90 + i * 36) * Math.PI / 180;
        p += (i ? 'L' : 'M') + (x + Math.cos(a)*rad).toFixed(2) + ',' + (y + Math.sin(a)*rad).toFixed(2);
      }
      return p + 'Z';
    }
    default: return null;   // circle handled with <circle>
  }
}

// One dot, as the right shape for its decision.
// Pending is a hollow ring: not decided yet. A report saved without any
// decision is a small diamond, so it never looks like an acceptance.
function dotSvg(decision, x, y, r, attrs) {
  const shape = DECISION_SHAPE[decision] || 'diamond';
  if (shape === 'ring') return `<circle cx="${x}" cy="${y}" r="${(r * .86).toFixed(2)}" ${attrs}/>`;
  const d = shapePath(shape, +x, +y, r);
  return d
    ? `<path d="${d}" ${attrs}/>`
    : `<circle cx="${x}" cy="${y}" r="${r}" ${attrs}/>`;
}

// ── College categorization ─────────────────────────────────────────────────
const IVY_SET = new Set(['Harvard','Princeton','Yale','Columbia','Brown','Dartmouth','Cornell','Penn','University of Pennsylvania','UPenn']);
const T20_SET = new Set([
  'Harvard','Princeton','MIT','Stanford','Yale','Caltech','UChicago','Johns Hopkins',
  'Penn','UPenn','University of Pennsylvania','Duke','Northwestern','Columbia','Cornell',
  'Brown','Dartmouth','Vanderbilt','Rice','Notre Dame','WashU','UCLA','UC Berkeley',
]);
const LAC_SET = new Set([
  'Swarthmore','Amherst','Williams','Bowdoin','Middlebury','Colby','Bates','Hamilton',
  'Colgate','Vassar','Wesleyan','Haverford','Bryn Mawr','Wellesley','Barnard','Smith',
  'Mount Holyoke','Davidson','Oberlin','Kenyon','Grinnell','Carleton','Macalester','Reed',
  'Whitman','Bucknell','Lafayette','Dickinson','Skidmore','Trinity','Connecticut College',
  'Pomona','Claremont McKenna','Scripps','Pitzer','Harvey Mudd','Occidental',
]);
const UC_RE = /^UC |^University of California|^(UCLA|UCSD|UCSB|UCSC|UCI|UCR|UCM|UCD)\b|^Berkeley$/i;
const CSU_RE = /^CSU\b|\b(CSUMB|SJSU|SDSU|SFSU|CSULB|CSUN|CSUF)\b|San Diego State|Cal State|California State|San Jose State|San Francisco State|Fresno State|Sacramento State|Chico State|Humboldt State|Sonoma State|Cal Maritime|Cal Poly/i;
const PUBLIC_SET = new Set([
  'UC Berkeley','UCLA','UCSD','UC Santa Barbara','UC Davis','UC Irvine','UC Santa Cruz','UC Riverside','UC Merced',
  'Cal Poly SLO','Cal Poly Pomona','Cal State Long Beach','San Jose State','San Francisco State','Fresno State',
  'Sacramento State','Cal State Fullerton','Cal State Northridge','Sonoma State','Cal State East Bay','Chico State',
  'Cal State San Bernardino','Cal State Dominguez Hills','Cal State Los Angeles','Cal State Monterey Bay',
  'Cal State Channel Islands','Cal State San Marcos','Cal State Bakersfield','Humboldt State','Cal Maritime',
  'Michigan','UVA','UNC Chapel Hill','Georgia Tech','University of Florida','Wisconsin','Ohio State','Penn State',
  'UT Austin','UIUC','Purdue','University of Washington','University of Maryland','University of Georgia',
  'Michigan State','Indiana University','University of Iowa','Arizona State','University of Arizona',
  'Colorado State','University of Alabama','University of South Carolina','University of Tennessee',
  'University of Kentucky','University of Pittsburgh','Virginia Tech','Clemson','University of Delaware',
  'UConn','UMass Amherst','University of Vermont','UNH','Rutgers','Stony Brook','University at Buffalo',
  'George Mason','JMU','University of Oregon','Oregon State','Colorado','Texas A&M','UT Dallas',
]);
// Students type college names freely, so the same school arrives as "Gavilan
// college", "Gavilan" and "Gavillan", and school_type is whatever each student
// happened to pick — Gavilan is currently tagged Community by some and
// University by others. Classification therefore has to be derived from the
// name, not trusted from the row.
const JUCO_RE = /^mission$|gavil+an|gavillan|evergreen valley|de anza|west valley|mission college|foothill|san jose city|miramar|american river|lemoore|victor valley|hartnell|cabrillo|canada college|ohlone|chabot|las positas|community college|\bjc\b/i;

// Public 4-years students actually applied to that the whitelist misses.
const PUBLIC_EXTRA_RE = /nevada|reno|csumb|monterey bay|boise state|southern oregon|ohio state|texas at dallas|arizona state/i;

// Collapses "Gavilan college" / "Gavilan" / "Gavillan" and
// "CSUMB" / "Cal State Monterey Bay" onto one key.
// Escape text for insertion into HTML. Needed where a value can come from the
// URL (e.g. ?college=) rather than from server-cleaned submission data.
function escHtml(v) {
  return String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// "State" is dropped only as part of "Cal State", never on its own: it used to
// be, which would have counted "Arizona State" and "University of Arizona" (or
// the two San Francisco schools) as one college.
const COLLEGE_ALIASES = {
  csumb: 'cal state monterey bay', csulb: 'cal state long beach', csun: 'cal state northridge', csuf: 'cal state fullerton',
  sjsu: 'san jose state', sdsu: 'san diego state', sfsu: 'san francisco state',
  ucsd: 'uc san diego', ucsb: 'uc santa barbara', ucsc: 'uc santa cruz', uci: 'uc irvine', ucr: 'uc riverside', ucd: 'uc davis',
};
// "Cal State" becomes "csu" rather than nothing, so "Cal State Fullerton" and
// "Fullerton College" (or CSU and community college Bakersfield) stay apart,
// and Boston College is not Boston University.
function canonKey(name) {
  return String(name || '').toLowerCase()
    .replace(/\b[a-z]{3,5}\b/g, w => COLLEGE_ALIASES[w] || w)
    .replace(/\bsan luis obispo\b/g, 'slo')
    .replace(/\bboston college\b/g, 'boston bc')
    .replace(/\b(cal|california) state( university)?\b,?/g, 'csu')
    .replace(/\b(university|college|the|of|at)\b/g, '')
    .replace(/gavill?an/g, 'gavilan')
    .replace(/[^a-z]/g, '');
}

// Search text against a college name: plain substring, or the same words once
// abbreviations are expanded, so "SJSU" finds "San Jose State University".
function nameMatches(name, q) {
  name = String(name || '').toLowerCase();
  if (name.includes(q)) return true;
  const qk = canonKey(q);
  return qk.length >= 3 && canonKey(name).includes(qk);
}

// Free-text college names collect spelling variants ("Gavilan college" vs
// "Gavilan"); group rows by canonKey and pick each group's most common
// actual spelling as the display name. Shared by the scatter chart and the
// school-profile "top colleges" list so a school never fragments into
// multiple, individually-undercounted entries in one view but not the other.
// The display name is the best spelling on hand, not merely the most typed:
// a full name the site already knows ("Cal State Monterey Bay", not "CSUMB")
// wins, then the most common spelling, and a misspelling never wins a tie.
const PREFERRED_DISPLAY = { gavilan: 'Gavilan College', deanza: 'De Anza College', westvalley: 'West Valley College', evergreenvalley: 'Evergreen Valley College', sanjosecity: 'San Jose City College', cabrillo: 'Cabrillo College', hartnell: 'Hartnell College', foothill: 'Foothill College', mission: 'Mission College' };
function canonicalNames(data) {
  const nameCount = new Map();   // raw name -> occurrences
  const byKey = new Map();       // canonKey -> Set of raw names
  data.forEach(r => {
    if (!r.college_name || r.college_name.toLowerCase() === 'none') return;
    const k = canonKey(r.college_name);
    nameCount.set(r.college_name, (nameCount.get(r.college_name)||0)+1);
    if (!byKey.has(k)) byKey.set(k, new Set());
    byKey.get(k).add(r.college_name);
  });
  const canonical = new Map();   // canonKey -> display name
  byKey.forEach((names, k) => {
    if (PREFERRED_DISPLAY[k]) { canonical.set(k, PREFERRED_DISPLAY[k]); return; }
    const list = [...names];
    const known = list.filter(n => COLLEGE_ACCEPT_RATES[n]);
    const pool = known.length ? known : list;
    pool.sort((a, b) => (known.length ? b.length - a.length : 0) || (nameCount.get(b) - nameCount.get(a)) || b.length - a.length || a.localeCompare(b));
    canonical.set(k, pool[0]);
  });
  return canonical;
}

// Display only: the chart and statistics tidy capitals ("grand canyon
// university"). The student list keeps every name exactly as typed.
const SMALL_WORDS = new Set(['of', 'at', 'the', 'and', 'in', 'for']);
function prettyName(n) {
  return String(n || '').trim().replace(/\S+/g, (w, i) =>
    /^[a-z]{2,}$/.test(w) && (i === 0 || !SMALL_WORDS.has(w)) ? w[0].toUpperCase() + w.slice(1) : w);
}
function displayNamer(rows) {
  const map = canonicalNames(rows);
  return n => prettyName(map.get(canonKey(n)) || n);
}

function isOpenAdmission(row) {
  const name = row.college_name || '';
  if (JUCO_RE.test(name)) return true;
  // Trust an explicit Community tag only when nothing contradicts it.
  return (row.school_type === 'Community');
}

// Community colleges admit everyone, trade schools aren't four-year, and "None"
// isn't a college.
// A whole college reads as open admission only while its rows agree: a
// community college that turned someone down or waitlisted them was answering
// for a selective program (nursing, an honors or international program), so
// its rate is shown like any other, with a note.
const openCollege = rows => rows.length > 0 && rows.every(isOpenAdmission) && !rows.some(r => r.decision === 'Rejected' || r.decision === 'Waitlisted');
const programNo = rows => rows.length > 0 && rows.every(isOpenAdmission) && rows.some(r => r.decision === 'Rejected' || r.decision === 'Waitlisted');
const isFourYear = row => !isOpenAdmission(row) && row.school_type !== 'Trade' && !isNoCollege(row);

function isPublic(name) {
  if (IVY_SET.has(name)) return false;
  if (UC_RE.test(name)) return true;
  if (CSU_RE.test(name)) return true;
  if (PUBLIC_EXTRA_RE.test(name)) return true;
  if (JUCO_RE.test(name)) return true;          // community colleges are public
  // By merged name, so "University of Michigan" matches the list's "Michigan".
  return (isPublic.keys ||= new Set([...PUBLIC_SET].map(canonKey))).has(canonKey(name));
}
function matchesCollegeFilter(row, filter) {
  const name = row.college_name;
  const st = (row.school_type || 'University');
  if (filter === 'All') return true;
  if (filter === 'T20') return T20_SET.has(name);
  if (filter === 'Ivies') return IVY_SET.has(name);
  if (filter === 'LACs') return LAC_SET.has(name);
  if (filter === 'UCs') return UC_RE.test(name);
  if (filter === 'CSUs') return CSU_RE.test(name);
  // Community colleges are neither Public-4yr nor Private — they get their own
  // tab. Without this guard Gavilan lands in Private purely because it isn't on
  // the public whitelist.
  if (filter === 'Public')  return !isOpenAdmission(row) && st !== 'Trade' && isPublic(name);
  if (filter === 'Private') return !isOpenAdmission(row) && st !== 'Trade' && !isPublic(name);
  if (filter === 'Community') return isOpenAdmission(row);
  if (filter === 'Trade') return st === 'Trade';
  return true;
}
const COLLEGE_FILTER_TABS = ['All','UCs','CSUs','Public','Private','T20','Ivies','Community','Trade','LACs'];

const COLLEGE_ACCEPT_RATES = {
  'Harvard':3,'Princeton':4,'MIT':4,'Yale':5,'Columbia':4,'Stanford':4,'Caltech':4,
  'Penn':7,'UPenn':7,'University of Pennsylvania':7,'Brown':6,'Dartmouth':6,'Cornell':8,
  'Duke':7,'Northwestern':7,'Johns Hopkins':7,'Harvey Mudd':10,'Olin College':10,
  'Vanderbilt':7,'Rice':9,'WashU':11,'Notre Dame':13,'Georgetown':13,
  'Emory':14,'Carnegie Mellon':12,'Tufts':11,'Northeastern':6,'Tulane':13,
  'Wake Forest':25,'USC':13,'NYU':12,'Boston College':19,'Boston University':18,
  'Case Western':30,'University of Rochester':30,'Lehigh':34,'University of Miami':27,
  'Villanova':28,'University of Richmond':28,'William & Mary':37,'SMU':50,'TCU':48,'Baylor':45,
  'UC Berkeley':14,'UCLA':9,'UCSD':28,'UC Santa Barbara':38,'UC Davis':45,
  'UC Irvine':26,'UC Santa Cruz':73,'UC Riverside':57,'UC Merced':69,
  'Cal Poly SLO':30,'Cal Poly Pomona':55,'Cal State Long Beach':47,
  'San Jose State':85,'San Francisco State':58,'Fresno State':77,'Sacramento State':94,
  'Cal State Fullerton':67,'Cal State Northridge':92,'Sonoma State':90,'Cal State East Bay':73,
  'Chico State':93,'Cal State San Bernardino':75,'Cal State Dominguez Hills':63,
  'Cal State Los Angeles':64,'Cal State Monterey Bay':96,'Cal State Channel Islands':79,
  'Cal State San Marcos':79,'Cal State Bakersfield':78,'Humboldt State':92,'Cal Maritime':72,
  'LMU':50,'Santa Clara':48,'University of San Diego':52,'Pepperdine':37,
  'University of San Francisco':67,'Chapman':65,'Occidental':38,'University of the Pacific':60,
  'Whittier College':73,'Azusa Pacific':72,'Biola University':61,'Point Loma Nazarene':72,
  'Westmont':75,'Cal Lutheran':68,"Saint Mary's College of California":71,
  'Claremont McKenna':9,'Scripps':22,'Pitzer':14,'Pomona':8,
  'Michigan':16,'UVA':21,'UNC Chapel Hill':19,'Georgia Tech':13,'University of Florida':24,
  'Wisconsin':49,'Ohio State':61,'Penn State':55,'UT Austin':31,'UIUC':45,'Purdue':43,
  'University of Washington':48,'University of Maryland':44,'University of Georgia':42,
  'Michigan State':76,'Indiana University':80,'University of Iowa':85,'Arizona State':88,
  'University of Arizona':85,'Colorado State':90,'University of Alabama':80,
  'University of South Carolina':67,'University of Tennessee':67,'University of Kentucky':95,
  'University of Pittsburgh':49,'Virginia Tech':65,'Clemson':47,'University of Delaware':65,
  'UConn':56,'UMass Amherst':58,'University of Vermont':63,'UNH':80,'Rutgers':61,
  'Stony Brook':49,'University at Buffalo':58,'George Mason':82,'JMU':71,
  'University of Oregon':82,'Oregon State':77,'Colorado':77,'University of Denver':60,
  'Texas A&M':63,'UT Dallas':45,
  'Swarthmore':7,'Amherst':9,'Williams':9,'Bowdoin':9,'Middlebury':15,'Colby':11,
  'Bates':13,'Hamilton':14,'Colgate':22,'Vassar':24,'Wesleyan':17,'Haverford':15,
  'Bryn Mawr':31,'Wellesley':20,'Barnard':11,'Smith':33,'Mount Holyoke':52,
  'Davidson':19,'Oberlin':33,'Kenyon':36,'Grinnell':12,'Carleton':19,'Macalester':36,
  'Reed':35,'Whitman':42,'Bucknell':38,'Lafayette':36,'Dickinson':47,'Skidmore':42,
  'Trinity':34,'Connecticut College':35,
  'RPI':57,'RIT':57,'WPI':49,'Drexel':68,'Temple':68,'Syracuse':60,'Fordham':46,
  'American University':62,'GWU':41,'Howard':37,'Spelman':37,'Morehouse':48,
  'Elon':72,'Furman':65,'College of Charleston':79,'Gonzaga':72,
  'Loyola Chicago':68,'Marquette':82,'Butler':73,
};
const ALL_COLLEGES = Object.keys(COLLEGE_ACCEPT_RATES).sort();

const ALL_MAJORS = [
  'Accounting','Aerospace Engineering','African American Studies','Agriculture','Anthropology',
  'Architecture','Art','Art History','Biochemistry','Biology','Biomedical Engineering',
  'Business','Business Administration','Chemical Engineering','Chemistry','Civil Engineering',
  'Classics','Cognitive Science','Communication','Computer Engineering','Computer Science',
  'Creative Writing','Criminal Justice','Data Science','Economics','Education',
  'Electrical Engineering','English','Environmental Science','Environmental Studies',
  'Film','Finance','Fine Arts','French','Gender Studies','Geography','Geology',
  'Global Studies','Graphic Design','History','Human Biology','Humanities',
  'Industrial Engineering','Information Systems','International Business',
  'International Relations','Italian','Japanese','Journalism','Kinesiology',
  'Latin American Studies','Law','Linguistics','Management','Marine Biology',
  'Marketing','Mathematics','Mechanical Engineering','Media Studies','Medicine',
  'Music','Neuroscience','Nursing','Nutrition','Philosophy','Physics',
  'Political Science','Pre-Dental','Pre-Law','Pre-Med','Pre-Pharmacy','Pre-Veterinary',
  'Psychology','Public Health','Public Policy','Religious Studies','Russian',
  'Social Work','Sociology','Software Engineering','Spanish','Statistics',
  'Studio Art','Supply Chain','Sustainability','Theater','Undeclared',
  'Urban Studies','Women\'s Studies',
];

// Alternate names for schools already in the main table above, plus a few
// more Live Oak students applied to. Sourced individually — see note below.
Object.assign(COLLEGE_ACCEPT_RATES, {
  'UC San Diego': 28, 'University of Michigan': 16, 'Chapman University': 65,
  'CSUMB': 96,
  'University of Nevada Reno': 85, 'Boise State University': 84,
  'Southern Oregon University': 89, 'Grand Canyon University': 60,
  'Northwest Nazarene': 65, 'Cal Poly Humboldt': 92,
});
// NOTE (2026-08-23): the CSU and UC figures above were found to be stale by
// roughly 10-25 points in several cases — e.g. Cal State Long Beach was
// listed at 33% against a real ~47%, UC Santa Cruz at 47% against a real
// ~73%. Application volume at CSU/UC campuses shifted enough in the last two
// admissions cycles that these need occasional rechecking; the ~150 schools
// elsewhere in this table have not all been individually reverified.

// Exact name, or the same college once spelling variants are merged. It used to
// accept any partial match, which gave American River College (open admission)
// American University's rate.
function getAcceptRate(name) {
  if (COLLEGE_ACCEPT_RATES[name]) return COLLEGE_ACCEPT_RATES[name];
  if (JUCO_RE.test(name)) return null;
  getAcceptRate.byKey ||= new Map(Object.entries(COLLEGE_ACCEPT_RATES).map(([k, v]) => [canonKey(k), v]));
  return getAcceptRate.byKey.get(canonKey(name)) || null;
}

// ── Session ────────────────────────────────────────────────────────────────
const SESSION_ID = localStorage.getItem('cr_sid') || (()=>{
  const id = Math.random().toString(36).slice(2)+Date.now().toString(36);
  localStorage.setItem('cr_sid', id); return id;
})();
const HAS_SUBMITTED = () => localStorage.getItem('cr_submitted') === '1';

// ── Chart metrics ──────────────────────────────────────────────────────────────────
// One row per college, GPA (or SAT) left to right, one mark per decision.
// Colours come from CSS classes, so a theme change needs no redraw.
const METRICS = {
  uw:  { key: 'gpa',          label: 'unweighted GPA', title: 'Unweighted GPA', min: 1,   max: 4,    ticks: [1, 1.5, 2, 2.5, 3, 3.5, 4],       fmt: v => v.toFixed(1) },
  gpa: { key: 'gpa_weighted', label: 'weighted GPA',   title: 'Weighted GPA',   min: 1,   max: 5,    ticks: [1, 2, 3, 4, 5],                    fmt: v => v.toFixed(1) },
  sat: { key: 'sat',          label: 'SAT',            title: 'SAT score',      min: 400, max: 1600, ticks: [400, 700, 1000, 1300, 1600],       fmt: v => String(v) },
};
// The axis fits the data. It starts just below the lowest value anyone in the
// class reported (whatever the filters, so it doesn't jump as they change) and
// ends at the top of the scale. Position carries the value, so a trimmed start
// is honest, and the axis label says where it starts.
const DOMAIN_RULE = { uw: { step: .5, pad: .1, span: 1.5 }, gpa: { step: .5, pad: .1, span: 2 }, sat: { step: 100, pad: 50, span: 400 } };
function axisDomain(k) {
  const m = METRICS[k], rule = DOMAIN_RULE[k];
  const vals = allData.filter(r => r.grad_year == 2026).map(r => parseFloat(r[m.key])).filter(v => !isNaN(v) && v >= m.min && v <= m.max);
  const you = typeof slmFilter !== 'undefined' && slmFilter && slmFilter[YOU[k].kind];
  if (you && !_dragging) vals.push(you.v - you.range);
  let min = vals.length ? Math.floor((Math.min(...vals) - rule.pad) / rule.step) * rule.step : m.min;
  min = Math.max(m.min, Math.min(min, m.max - rule.span));
  const tick = k === 'sat' ? (m.max - min > 600 ? 200 : 100) : (k === 'gpa' && m.max - min > 2.5 ? 1 : .5);
  const ticks = [];
  for (let t = m.max; t >= min - 1e-9; t -= tick) ticks.unshift(+t.toFixed(2));
  return { min, max: m.max, ticks, trimmed: min > m.min };
}

// ── State ──────────────────────────────────────────────────────────────────
let allData = [], scatterData = [], collegeCount = 0, activeCollegeFilter = 'All';
let activeChartType = 'uw', searchFilter = '', activeFilter = null, slmFilter = null;
let chartView = 'chart';     // 'table' shows the chart's table in its place (Detailed and up)
let chartExpanded = false;   // false: colleges with one report are folded away
let entriesShown = 0;        // how many student cards are on screen
let view = 'colleges';        // colleges | numbers | students
const openTypes = new Set();  // school types unfolded when grouped by kind of school
const openStudents = new Set();
// Counts are of decisions, not people: one student can have several.
const DECISION_NOUN = { Accepted: ['acceptance', 'acceptances'], Waitlisted: ['waitlist', 'waitlists'], Rejected: ['rejection', 'rejections'], Pending: ['pending', 'pending'] };
const nounFor = (d, n) => DECISION_NOUN[d][n === 1 ? 0 : 1];
const capital = s => s[0].toUpperCase() + s.slice(1);
let chartSort = 'apps';
let savedOnly = false;
const STUDENT_DEFAULTS = { sort: 'shared', dir: 'desc', college: '', flags: [], q: '' };
let stu = { ...STUDENT_DEFAULTS };
const CHART_MIN_ROWS = 10, ENTRIES_PAGE = 10;
// A percentage, a filled bar or a word like "most" needs at least this many
// students' worth of evidence behind it (see nEff); below it only counts show.
const MIN_RATE_N = 5;
// Five students is enough to show a percentage, not enough to trust one. Below
// WIDE_N students a rate also carries its 95% range from chance alone (Wilson
// interval, n counted in students), so "4 of 5 (80%)" reads as the rough
// figure it is. The range can't account for who chose to share.
const WIDE_N = 30;
function wilson(yes, n) {
  if (!n) return [0, 1];
  const z = 1.96, p = yes / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
// Interval in students: the decisions' share, with the students behind them as n.
const ciOf = (yes, n, students) => students >= MIN_RATE_N && students < WIDE_N ? wilson(yes / n * students, students) : null;
const ciText = ci => ci ? `could be ${Math.round(ci[0] * 100)}–${Math.round(ci[1] * 100)}%` : '';
// For one college, where each student has at most one decision, n is students.
const admitted = (a, n) => n >= MIN_RATE_N ? `${fmtN(a)} of ${fmtN(n)} (${Math.round(a / n * 100)}%${n < WIDE_N ? `, ${ciText(wilson(a, n))}` : ''})` : `${a} of ${n}`;
// Evidence behind a set of decisions, counted in students: N² / Σmᵢ², where mᵢ
// is how many of the decisions came from student i. Seventeen decisions from
// one student count as 1, not 17; five students with one decision each are 5.
function nEff(rows) {
  const per = new Map();
  rows.forEach(r => { const k = studentKey(r); per.set(k, (per.get(k) || 0) + 1); });
  let sq = 0;
  per.forEach(m => { sq += m * m; });
  return sq ? rows.length * rows.length / sq : 0;
}
const nStudents = rows => new Set(rows.map(studentKey)).size;
const rateOk = rows => nEff(rows) >= MIN_RATE_N - 1e-9;
const fromWho = rows => { const s = nStudents(rows); return s === 1 ? 'all from 1 student' : `from ${s} students`; };
// "11 of 20 (55%) · from 9 students", or without the % when the evidence is thin.
const rateCi = rows => { const t = tally(rows), ne = nEff(rows.filter(r => r.decision === 'Accepted' || r.decision === 'Rejected')); return t.n && rateOk(rows) ? ciOf(t.yes, t.n, ne) : null; };
const rateText = rows => {
  const t = tally(rows), ci = rateCi(rows);
  return `${t.yes} of ${t.n}${rateOk(rows) ? ` (${Math.round(t.yes / t.n * 100)}%)` : ''} <span class="n">${fromWho(rows)}</span>${ci ? `<span class="n bar-ci-t">${ciText(ci)}</span>` : ''}`;
};
// One admission rate everywhere: accepted ÷ (accepted + rejected). Waitlists
// and pending decisions aren't resolved, so they're counted beside the rate
// instead of quietly lowering it in some views and not others.
function tally(rows) {
  const t = { yes: 0, no: 0, open: 0, wait: 0, pend: 0, missing: 0 };
  rows.forEach(r => {
    if (r.decision === 'Accepted') t.yes++;
    else if (r.decision === 'Rejected') t.no++;
    else if (r.decision === 'Waitlisted') { t.open++; t.wait++; }
    else if (r.decision === 'Pending') { t.open++; t.pend++; }
    else t.missing++;   // older entries saved without a decision
  });
  t.n = t.yes + t.no;
  return t;
}
// What a rate leaves out, by name: "10 waitlisted and 19 pending".
const openText = t => {
  const parts = [t.wait ? `${fmtN(t.wait)} waitlisted` : '', t.pend ? `${fmtN(t.pend)} pending` : '', t.missing ? `${fmtN(t.missing)} with no decision` : ''].filter(Boolean);
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0] || '';
};
// The one label for that rate, wherever it appears.
const RATE_BASIS = 'out of accepted + rejected';
// Honour the OS "reduce motion" setting everywhere: every effect below checks
// this and falls back to showing the final state immediately.
const REDUCED_MOTION = window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let currentPage = 'results';
let _targetPage = 'results', _pageSeq = 0;   // where a page switch in progress is heading
let _openCollegeName = null; // for URL sync only — which college's modal is open
let _suppressUrlWrite = false; // true while popstate is restoring, so restoring doesn't itself push history
let _loadSeq = 0, _loadState = 'idle', _dataLoadedAt = null; // results feed request state
let _chartCols = [];         // display names of the chart's current rows, in order
let _chartRovingKey = null;  // canonKey of the college holding the chart's single Tab stop
let _openModalId = null, _modalReturn = null;

// ── URL state sync ───────────────────────────────────────────────────────
// The tab, category, metric, searches, sorts, filters and the open college are
// in the query string, so views can be shared and Back works. "Students like
// me" (a student's own GPA and scores) and saved colleges are deliberately kept
// out of it: they are personal, and URLs get shared and logged.
const VIEWS = ['colleges', 'numbers', 'students'];
function readStateFromUrl() {
  const p = new URLSearchParams(location.search);
  const pick = (k, list, def) => list.includes(p.get(k)) ? p.get(k) : def;
  return {
    page: p.get('page') === 'submit' ? 'submit' : 'results',
    view: pick('view', VIEWS, 'colleges'),
    chart: pick('chart', Object.keys(METRICS), 'uw'),
    schools: pick('schools', COLLEGE_FILTER_TABS, 'All'),
    sort: pick('sort', Object.keys(CHART_SORTS), 'apps'),
    q: p.get('q') || '',
    decision: pick('decision', DECISION_ORDER, null),
    college: p.get('college') || null,
    stu: {
      sort: pick('by', Object.keys(STUDENT_SORTS), 'shared'),
      dir: pick('dir', ['asc', 'desc'], null) || STUDENT_SORTS[pick('by', Object.keys(STUDENT_SORTS), 'shared')].dir,
      college: p.get('at') || '',
      flags: (p.get('only') || '').split(',').filter(f => STUDENT_FLAGS[f]),
      q: p.get('find') || '',
    },
  };
}
function writeUrlState(push) {
  const p = new URLSearchParams();
  if (currentPage !== 'results') p.set('page', currentPage);
  if (view !== 'colleges') p.set('view', view);
  if (activeChartType !== 'uw') p.set('chart', activeChartType);
  if (chartSort !== 'apps') p.set('sort', chartSort);
  if (activeCollegeFilter !== 'All') p.set('schools', activeCollegeFilter);
  if (searchFilter) p.set('q', searchFilter);
  if (activeFilter) p.set('decision', activeFilter);
  if (stu.sort !== 'shared') p.set('by', stu.sort);
  if (stu.dir !== STUDENT_SORTS[stu.sort].dir) p.set('dir', stu.dir);
  if (stu.college) p.set('at', stu.college);
  if (stu.flags.length) p.set('only', stu.flags.join(','));
  if (stu.q) p.set('find', stu.q);
  if (_openCollegeName) p.set('college', _openCollegeName);
  const qs = p.toString();
  const url = location.pathname + (qs ? '?' + qs : '');
  if (push) history.pushState({}, '', url);
  else history.replaceState({}, '', url);
}
// Push state vars into the controls that don't re-render themselves.
function syncControlsToState() {
  const search = document.getElementById('college-search');
  if (search && search.value.toLowerCase().trim() !== searchFilter) search.value = searchFilter;
  document.querySelectorAll('[data-metric]').forEach(b =>
    b.setAttribute('aria-pressed', b.dataset.metric === activeChartType ? 'true' : 'false'));
  document.getElementById('chart-sort').value = chartSort;
  syncView();
}

// ── Navigation ────────────────────────────────────────────────────────────
function updateNav() {
  const sub = HAS_SUBMITTED();
  document.getElementById('nav-submit').textContent = sub ? 'Edit Submission' : 'Add your results';
  document.documentElement.classList.toggle('no-cta', sub);
}

// ── Page transitions ───────────────────────────────────────────────────────
function showPage(name, opts) {
  const fromPopstate = !!(opts && opts.fromPopstate);
  if (name === _targetPage) return;
  _targetPage = name;
  const seq = ++_pageSeq;
  const oldEl = document.getElementById('page-' + currentPage);
  const newEl = document.getElementById('page-' + name);

  document.querySelectorAll('.nav-link').forEach(l => { l.classList.remove('active'); l.removeAttribute('aria-current'); });
  const navEl = document.getElementById('nav-' + name);
  navEl.classList.add('active');
  navEl.setAttribute('aria-current', 'page');
  updateNav();
  setDocTitle(name);

  if (name === currentPage) {
    // Changed their mind while the other page was still fading in: put it back.
    document.querySelectorAll('.page').forEach(el => { el.style.cssText = ''; el.classList.toggle('active', el === newEl); });
    syncView();
    if (!fromPopstate) writeUrlState(false);
    return;
  }

  if (REDUCED_MOTION) {
    oldEl.classList.remove('active');
    newEl.classList.add('active');
    currentPage = name;
    syncView();
    if (!fromPopstate) writeUrlState(true);
    if (name === 'results') loadData();
    if (name === 'submit') openSubmitPage();
    if (opts && opts.focus) focusPageStart(name);
    return;
  }

  oldEl.style.cssText = 'opacity:0;transform:translateY(-5px);transition:opacity 0.16s ease,transform 0.16s ease;pointer-events:none;';

  setTimeout(() => {
    if (seq !== _pageSeq) return;
    oldEl.classList.remove('active');
    oldEl.style.cssText = '';
    newEl.style.cssText = 'opacity:0;transform:translateY(10px);transition:none;display:block;';
    void newEl.offsetWidth;
    newEl.style.cssText = 'opacity:0;transform:translateY(10px);transition:opacity 0.22s ease,transform 0.22s cubic-bezier(0.16,1,0.3,1);display:block;';
    void newEl.offsetWidth;
    newEl.style.opacity = '1';
    newEl.style.transform = 'translateY(0)';
    setTimeout(() => {
      if (seq !== _pageSeq) return;
      newEl.style.cssText = '';
      newEl.classList.add('active');
      currentPage = name;
      syncView();
      if (!fromPopstate) writeUrlState(true);
      if (name === 'results') loadData();
      if (name === 'submit') openSubmitPage();
      if (opts && opts.focus) focusPageStart(name);
    }, 220);
  }, 160);
}

// After a nav link switches views, put keyboard focus at the start of the new
// view instead of leaving it on a link in the other one. Results has a real
// heading; the submit view's title is part of the untouched form, so focus
// goes to the main region there.
function focusPageStart(name) {
  const target = name === 'results'
    ? document.getElementById('results-title')
    : document.getElementById('main-content');
  if (target) target.focus();
}
function setDocTitle(name) {
  document.title = name === 'submit' ? 'Submit your results — College Results — Live Oak'
    : (view === 'numbers' ? 'Statistics — ' : view === 'students' ? 'Students — ' : '') + 'College Results — Live Oak';
}

// ── Data ───────────────────────────────────────────────────────────────────
async function loadData() {
  // Results load in three distinct outcomes: fresh data, a failed request,
  // or a response that isn't the expected list. Only fresh data replaces what
  // is on screen; a failure keeps the last good data and says how old it is.
  // A sequence number drops responses that arrive after a newer request.
  const seq = ++_loadSeq;
  setLoadState('loading');
  let rows;
  try {
    const res = await fetch('/api/submissions');
    if (!res.ok) throw { kind: 'http', status: res.status };
    let json;
    try { json = await res.json(); } catch (e) { throw { kind: 'malformed' }; }
    if (!Array.isArray(json)) throw { kind: 'malformed' };
    rows = json.filter(r => r && typeof r === 'object');
  } catch (e) {
    if (seq !== _loadSeq) return;
    setLoadState('error', e && e.kind ? e : { kind: 'network' });
    return;
  }
  if (seq !== _loadSeq) return;
  allData = rows;
  migrateSaved();
  _dataLoadedAt = new Date();
  setLoadState('ready');
  renderResults();
}

function setLoadState(state, err) {
  _loadState = state;
  const box = document.getElementById('load-status');
  if (!box) return;
  box.textContent = '';
  box.removeAttribute('role');
  if (state === 'loading') {
    // Only announce the first load; quiet background refreshes stay quiet.
    if (!_dataLoadedAt) { box.setAttribute('role', 'status'); box.textContent = 'Loading results…'; }
    return;
  }
  if (state !== 'error') return;
  const reason = err.kind === 'http'
    ? (err.status === 429 ? 'Too many requests right now.' : `The server returned an error (${err.status}).`)
    : err.kind === 'malformed' ? 'The server sent a response this page could not read.'
    : 'The server could not be reached. Check your connection.';
  const wrap = document.createElement('div');
  wrap.className = 'load-error';
  wrap.setAttribute('role', 'alert');
  const msg = document.createElement('span');
  msg.textContent = _dataLoadedAt
    ? `Couldn't refresh results. ${reason} Still showing results loaded at ${_dataLoadedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
    : `Couldn't load results. ${reason}`;
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.dataset.action = 'retry-load';
  retry.textContent = 'Try again';
  wrap.append(msg, retry);
  box.appendChild(wrap);
  if (!_dataLoadedAt) {
    document.getElementById('page-meta').textContent = 'Results unavailable';
    document.getElementById('summary').textContent = 'Nothing to show until the results load.';
    document.getElementById('chart-main').innerHTML = '<div class="chart-empty"><p>The chart will appear once the results load.</p></div>';
  }
}

// The page shows one set of rows: Class of 2026, in the selected school
// category, from students who match "Students like me". scatterData is that
// set before the student filter, because the chart keeps non-matching dots as
// faint context.
function getViewData() {
  const allYear = allData.filter(r => r.grad_year == 2026);
  return activeCollegeFilter === 'All'
    ? allYear
    : allYear.filter(r => matchesCollegeFilter(r, activeCollegeFilter));
}
const viewRows = () => scatterData.filter(slmMatches);
const studentKey = r => r.session_id || `${r.gpa}|${r.sat}|${r.act}|${r.major}`;
const isNoCollege = r => !r.college_name || r.college_name.trim().toLowerCase() === 'none';

// opts.motion: rows and dots glide to their new places (off for typing).
function renderResults(opts) {
  updateCollegeFilterTabs();
  scatterData = getViewData();
  populateMajorOptions();
  const rows = viewRows();
  renderSummary(rows);
  renderField(rows);
  renderYou(rows);
  renderSlmChips();
  syncSlmStatus();
  buildChart({ motion: !!(opts && opts.motion), morph: !!(opts && opts.morph) });
  renderFacts(rows);
  renderStatsInline(rows);
  entriesShown = ENTRIES_PAGE;
  renderEntries(rows);
  initStatsDisclaimerGate();
}

// The category buttons are in the page's HTML; only their state changes, so
// keyboard focus stays on the button that was just pressed.
function updateCollegeFilterTabs() {
  const bar = document.getElementById('college-filter-bar');
  const year = allData.filter(r => r.grad_year == 2026 && !isNoCollege(r) && slmMatches(r));
  bar.querySelectorAll('[data-schools]').forEach(b => {
    if (_dataLoadedAt) {
      const n = new Set(year.filter(r => matchesCollegeFilter(r, b.dataset.schools)).map(studentKey)).size;
      let c = b.querySelector('.n');
      if (!c) { c = document.createElement('span'); c.className = 'n'; c.setAttribute('aria-hidden', 'true'); b.appendChild(c); }
      c.textContent = n;
      b.classList.toggle('is-empty', !n);
    }
    const on = b.dataset.schools === activeCollegeFilter;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (!on) return;
    // Keep the selected category in view in the sideways-scrolling strip.
    const l = b.offsetLeft - bar.offsetLeft;
    if (l < bar.scrollLeft || l + b.offsetWidth > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = Math.max(0, l - 40);
  });
}

function setCollegeFilter(f, opts) {
  activeCollegeFilter = f;
  // Analytics fire only from the category buttons themselves, exactly as
  // before; "Show all schools" shortcuts added for empty states don't record.
  if (!(opts && opts.track === false)) trackEvent('filter_click', f);
  activeFilter = null;
  writeUrlState(true);
  renderResults({ motion: true });
  announceChart();
}

// ── Summary sentence ───────────────────────────────────────────────────────
const categoryLabel = c => ({ T20: 'Top 20', LACs: 'Liberal arts' })[c] || c;
const CATEGORY_NOUN = {
  UCs: 'a UC', CSUs: 'a CSU', Public: 'a public four-year college', Private: 'a private college',
  T20: 'a top-20 college', Ivies: 'an Ivy', Community: 'a community college', Trade: 'a trade school', LACs: 'a liberal arts college',
};
// Counts read as 2,248, not 2248.
const fmtN = v => Number(v).toLocaleString('en-US');
function renderSummary(rows) {
  const students = new Map();
  rows.forEach(r => {
    const k = studentKey(r);
    if (!students.has(k)) students.set(k, { gpa: parseFloat(r.gpa), ok: false });
    if (r.decision === 'Accepted' && !isNoCollege(r)) students.get(k).ok = true;
  });
  const n = students.size, ok = [...students.values()].filter(s => s.ok).length;
  const gpas = [...students.values()].map(s => s.gpa).filter(g => !isNaN(g));
  // Per application, at colleges that can say no (open-admission colleges
  // accept everyone, which pushed this to ~99%).
  const t = tally(rows.filter(isFourYear));

  const el = document.getElementById('summary');
  el.textContent = '';
  const num = (id, v) => { const b = document.createElement('b'); b.id = id; b.textContent = v; return b; };
  const all = activeCollegeFilter === 'All', noun = CATEGORY_NOUN[activeCollegeFilter];
  if (!n) {
    el.textContent = slmFilter ? 'No students match these filters.'
      : all ? 'Nobody has shared results yet.' : `Nobody has reported applying to ${noun} yet.`;
  } else {
    if (n < MIN_RATE_N) el.append(Object.assign(document.createElement('b'), { className: 'few', textContent: 'Too few students to draw a conclusion.' }), ' ');
    // The page header already says how many shared; say it once, as the denominator.
    el.append(num('s1', fmtN(ok)), ' of ', num('s0', fmtN(n)), ` student${n !== 1 ? 's' : ''}${slmFilter ? ' in your range' : ''}${all ? '' : ' who applied to ' + noun} got into at least one ${all ? 'college' : 'of them'}.`);
    // Community colleges take everyone, so also say how many got into a four-year college.
    if (all) { const four = new Set(rows.filter(r => isFourYear(r) && r.decision === 'Accepted').map(studentKey)).size; if (four !== ok) el.append(` ${fmtN(four)} got into a four-year college.`); }
    const decided4 = rows.filter(r => isFourYear(r) && (r.decision === 'Accepted' || r.decision === 'Rejected'));
    if (t.n) el.append(' Four-year colleges admitted ', num('s2', `${fmtN(t.yes)} of ${fmtN(t.n)}`), `${rateOk(decided4) ? ` (${Math.round(t.yes / t.n * 100)}%${rateCi(decided4) ? `, ${ciText(rateCi(decided4))}` : ''})` : `, ${fromWho(decided4)}`}, ${RATE_BASIS}.${openText(t) ? ` Not counted: ${openText(t)}.` : ''}`);
    if (gpas.length) el.append(' Average unweighted GPA: ', num('s3', (gpas.reduce((a, b) => a + b, 0) / gpas.length).toFixed(2)), '.');
  }
  // The lede introduces the Colleges view (on phones, only its first sentence).
  const scopeLine = document.getElementById('chart-scope');
  // The page title already gives the whole class; this line appears only when
  // the chart covers fewer students than that, or too few to go on.
  scopeLine.textContent = n && (slmFilter || !all || n < MIN_RATE_N) ? `${n} student${n !== 1 ? 's' : ''}${slmFilter ? ' in your range' : ''}${all ? '' : ' who applied to ' + noun}${slmFilter ? '. Only their decisions are counted; other students are greyed out.' : ' · shared voluntarily'}` : '';
  const cohort = new Set(allData.filter(r => r.grad_year == 2026).map(studentKey)).size;
  document.getElementById('page-cohort').textContent = cohort ? `${fmtN(cohort)} student${cohort !== 1 ? 's' : ''} shared their results` : '';
  if (n && n < MIN_RATE_N) scopeLine.prepend(Object.assign(document.createElement('b'), { textContent: 'Too few students to draw a conclusion.' }), ' ');
  const lede = document.getElementById('lede');
  lede.textContent = '';
  if (!n) lede.textContent = el.textContent;
  else {
    const few = n < MIN_RATE_N ? 'Too few students to draw a conclusion. ' : '', who = `${fmtN(n)} student${n !== 1 ? 's' : ''}${slmFilter ? ' in your range' : ''}`;
    // Phones get the short version, so the first college still shows above the tab bar.
    lede.append(Object.assign(document.createElement('span'), { className: 'lede-long', textContent: `${few}Where Live Oak students applied and what each college decided, shared voluntarily. Past results can't predict anyone's admission.` }),
      Object.assign(document.createElement('span'), { className: 'lede-short', textContent: `${few}Shared voluntarily by ${who}. Past results can't predict anyone's admission.` }));
  }
  document.getElementById('page-meta').textContent =
    `Class of 2026${all ? '' : ', ' + categoryLabel(activeCollegeFilter)}${slmFilter ? ', ' + slmParts().map(p => p.text).join(', ') : ''}`;
}

// ── Decision field ─────────────────────────────────────────────────────────
// Every decision on the site as one mark, grouped by outcome. Marks stay put
// and fade when a filter leaves them out. The sentence beside it says the same
// thing in words, so this is hidden from assistive technology.
function renderField(rows) {
  document.getElementById('field-key').innerHTML = DECISION_ORDER.map(d => [d, rows.filter(r => r.decision === d && !isNoCollege(r)).length]).filter(x => x[1])
    .map(([d, n]) => `<span>${decisionIcon(d).outerHTML}<b>${fmtN(n)}</b> ${nounFor(d, n)}</span>`).join('');
}

const med = a => { const v = [...a].sort((x, y) => x - y); return v.length ? (v[Math.floor((v.length - 1) / 2)] + v[Math.ceil((v.length - 1) / 2)]) / 2 : 0; };
const gMed = g => med(g.pts.filter(p => p.match).map(p => p.v));
const CHART_SORTS = {
  apps:   { label: 'Most applied to',  fn: (a, b) => b.n - a.n },
  kind:   { label: 'Grouped by kind of school', fn: (a, b) => b.n - a.n },
  name:   { label: 'Name, A to Z',     fn: () => 0 },
  high:   { label: 'Highest GPA or SAT',  fn: (a, b) => gMed(b) - gMed(a) },
  low:    { label: 'Lowest GPA or SAT',   fn: (a, b) => gMed(a) - gMed(b) },
  going:  { label: 'Most going',       fn: (a, b) => gGoing(b) - gGoing(a) || b.n - a.n },
  nos:    { label: "Most no's",        fn: (a, b) => gNos(b) - gNos(a) || b.n - a.n },
  near:   { label: 'Closest to you',   fn: (a, b) => gNear(a) - gNear(b) },
};
const gGoing = g => g.pts.filter(p => p.match && p.r.enrolling === 'yes').length;
const gNos = g => g.pts.filter(p => p.match && p.r.decision === 'Rejected').length;
const YOU = { uw: { kind: 'gpa', start: 3.2, name: 'GPA' }, gpa: { kind: 'weighted', start: 3.6, name: 'weighted GPA' }, sat: { kind: 'sat', start: 1150, name: 'SAT' } };
const youNow = () => (slmFilter && slmFilter[YOU[activeChartType].kind]) || null;
const youValue = () => youNow() && youNow().v;
const gNear = g => { const y = youValue(); return y ? Math.abs(gMed(g) - y) : -g.n; };
function setChartSort(v) { chartSort = v; chartExpanded = false; writeUrlState(true); buildChart({ motion: true }); announceChart(); }

// Saved colleges live in this browser only.
const SAVED_KEY = 'cr_saved';
let saved = new Set((() => { try { return JSON.parse(localStorage.getItem(SAVED_KEY)) || []; } catch (e) { return []; } })());
// Stars saved before Cal State names kept their "csu" (Dec 5) used the bare
// city as the key; move them to the college's current key.
function migrateSaved() {
  const keys = new Set(allData.map(r => canonKey(r.college_name)));
  const moved = [...saved].map(k => !keys.has(k) && keys.has('csu' + k) ? 'csu' + k : k);
  if (moved.some(k => !saved.has(k))) {
    saved = new Set(moved);
    try { localStorage.setItem(SAVED_KEY, JSON.stringify([...saved])); } catch (e) {}
  }
}
function toggleSaved(key) {
  saved.has(key) ? saved.delete(key) : saved.add(key);
  try { saved.size ? localStorage.setItem(SAVED_KEY, JSON.stringify([...saved])) : localStorage.removeItem(SAVED_KEY); } catch (e) {}
  if (!saved.size) savedOnly = false;
  if (savedOnly) buildChart({ motion: true });
  syncSaved();
}
function syncSaved() {
  document.querySelectorAll('[data-save]').forEach(b => {
    const on = saved.has(b.dataset.save);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    const t = b.querySelector('[data-save-text]');
    if (t) t.textContent = on ? 'Saved' : 'Save';
  });
  const f = document.getElementById('saved-filter');
  f.hidden = !saved.size;
  f.setAttribute('aria-pressed', savedOnly ? 'true' : 'false');
  f.querySelector('.n').textContent = saved.size;
}

function dotKey(r, i) {
  return String((r.session_id || 'r' + i) + '|' + (r.college_name || '') + '|' + (r.decision || '') + '|' + (r.decision_type || ''));
}
function filterChart(val) { searchFilter = val.toLowerCase().trim(); writeUrlState(false); buildChart(); announceChart(); }
function switchChart(type) {
  activeChartType = type;
  trackEvent('chart_switch', type);
  syncControlsToState();
  writeUrlState(true);
  buildChart({ motion: true });
  announceChart();
}
function toggleFilter(d) { activeFilter = activeFilter === d ? null : d; writeUrlState(true); buildChart(); announceChart(); }

// One short, polite summary after a chart control changes, debounced so typing
// in the search box doesn't produce an announcement per keystroke.
let _announceTimer = 0;
function announceChart() {
  clearTimeout(_announceTimer);
  _announceTimer = setTimeout(() => {
    const el = document.getElementById('chart-status');
    if (!el || !_dataLoadedAt) return;
    const n = _chartCols.length;
    let msg = n
      ? `Chart lists ${n} college${n !== 1 ? 's' : ''}${activeCollegeFilter !== 'All' ? ' in ' + activeCollegeFilter : ''}.`
      : (document.querySelector('#chart-main .chart-empty p') || {}).textContent || 'No colleges in the chart.';
    if (n && activeFilter) msg += ` Showing ${DECISION_NOUN[activeFilter][1]}.`;
    if (n && chartSort !== 'apps') msg += ` Sorted by ${CHART_SORTS[chartSort].label.toLowerCase()}.`;
    el.textContent = msg;
  }, 500);
}

// Where every row and mark is now, so the next render can glide from here.
function captureChart(el) {
  const rows = new Map(), dots = new Map(), at = dotPlaces(el);
  el.querySelectorAll('.c-row').forEach(n => rows.set(n.dataset.key, n.offsetTop));
  el.querySelectorAll('.chart-dot').forEach(n => dots.set(n.dataset.key, [+n.dataset.cx, +n.dataset.cy]));
  return { rows, dots, at };
}
// Every mark's place in the whole chart, so it can travel between rows.
function dotPlaces(el) {
  const base = el.getBoundingClientRect(), out = new Map();
  el.querySelectorAll('.c-row svg').forEach(svg => {
    const r = svg.getBoundingClientRect();
    svg.querySelectorAll('.chart-dot').forEach(n => out.set(n.dataset.key, [r.left - base.left + +n.dataset.cx, r.top - base.top + +n.dataset.cy]));
  });
  return out;
}
// Motion is for what's on screen: marks in rows far outside the viewport just
// appear, and each animation is dropped once it ends. Thousands of finished
// animations otherwise stay on the compositor, and hiding the chart then
// stalls the page for seconds with a large class (measured: about 7 s for
// 14,000 marks).
function nearView(el) {
  const top = -300, bottom = innerHeight + 300;
  return [...el.querySelectorAll('.c-row')].filter(r => { const b = r.getBoundingClientRect(); return b.bottom > top && b.top < bottom; });
}
const dotsNearView = el => nearView(el).flatMap(r => [...r.querySelectorAll('.chart-dot')]);
const once = a => { a.finished.then(() => a.cancel(), () => {}); return a; };
// When rows split apart or merge, the marks themselves fly to their new rows.
let _morphTimer = 0;
function morphChart(el, prev) {
  const now = dotPlaces(el), H = el.clientHeight || 1;
  el.classList.add('is-morphing');
  clearTimeout(_morphTimer);
  _morphTimer = setTimeout(() => el.classList.remove('is-morphing'), 900);
  dotsNearView(el).forEach(n => {
    const a = prev.at.get(n.dataset.key), b = now.get(n.dataset.key);
    if (!a) { once(n.animate([{ opacity: 0 }, {}], { duration: 260, delay: 260, fill: 'backwards' })); return; }
    const dx = a[0] - b[0], dy = a[1] - b[1];
    if (dx || dy) once(n.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 560, delay: Math.min(160, b[1] / H * 160), easing: 'cubic-bezier(0.77,0,0.175,1)', fill: 'backwards' }));
  });
  el.querySelectorAll('.c-row:not(.c-axis) > :not(.c-plot)').forEach(n => n.animate([{ opacity: 0 }, {}], { duration: 320, delay: 240, easing: 'ease-out', fill: 'backwards' }));
}

// Rows carry their marks to the new order; marks glide within a row when the
// metric changes; new rows fade in. Interruptible: nothing is left mid-state
// because the final position is always the un-animated one.
function playChart(el, prev) {
  const move = { duration: 340, easing: 'cubic-bezier(0.77,0,0.175,1)' };
  el.querySelectorAll('.c-row').forEach(n => {
    const was = prev.rows.get(n.dataset.key);
    if (was === undefined) { n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 120, easing: 'ease-out', fill: 'backwards' }); return; }
    const dy = was - n.offsetTop;
    if (dy) n.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], move);
  });
  dotsNearView(el).forEach(n => {
    const was = prev.dots.get(n.dataset.key);
    if (!was) return;
    const dx = was[0] - n.dataset.cx, dy = was[1] - n.dataset.cy;
    if (dx || dy) once(n.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], move));
  });
}

const TYPE_NAMES = { 'Community college': 'Community college', CSU: 'CSU', UC: 'UC', 'Private 4-year': 'Private', 'Public (out of state)': 'Out-of-state public', 'Trade school': 'Trade school' };
function toggleType(key) {
  openTypes.has(key) ? openTypes.delete(key) : openTypes.add(key);
  buildChart({ motion: true, morph: true });
}

// First paint only: marks arrive left to right along the GPA axis, then the
// "You" handle nudges once to show it can be dragged.
let _introDone = false;
function playIntro(el, W) {
  dotsNearView(el).forEach(n => once(n.animate(
    [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }],
    { duration: 300, delay: n.dataset.cx / W * 420, easing: 'cubic-bezier(0.23,1,0.32,1)', fill: 'backwards' })));
  const you = el.querySelector('.c-you.is-idle');
  if (you) you.animate(['-50%', 'calc(-50% + 9px)', 'calc(-50% - 5px)', '-50%'].map(x => ({ transform: `translateX(${x})` })), { duration: 620, delay: 950, easing: 'cubic-bezier(0.77,0,0.175,1)' });
}

// A read-only strip of one college's decisions, for details and Compare.
function stripSvg(rows, W, withAxis) {
  const m = { ...METRICS.uw, ...axisDomain('uw') }, PAD = 12, R = 5;
  const x = v => PAD + (Math.min(m.max, Math.max(m.min, v)) - m.min) / (m.max - m.min) * (W - PAD * 2);
  const pts = rows.map(r => ({ r, v: parseFloat(r.gpa) })).filter(p => !isNaN(p.v));
  pts.forEach(p => { p.x = x(p.v); });
  const ext = layoutLanes(pts, R, 7), H = Math.max(30, Math.round(ext.above + ext.below + R * 2 + 10)), cy = Math.round(5 + R + ext.above + (H - (ext.above + ext.below + R * 2 + 10)) / 2);
  let s = m.ticks.map(t => `<line class="c-grid" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="0" y2="${H}"/>`).join('');
  if (slmFilter && slmFilter.gpa) s += `<line class="c-youline" x1="${x(slmFilter.gpa.v).toFixed(1)}" x2="${x(slmFilter.gpa.v).toFixed(1)}" y1="0" y2="${H}"/>`;
  s += `<line class="c-base" x1="${PAD}" x2="${W - PAD}" y1="${cy}" y2="${cy}"/>`;
  s += pts.map(p => dotSvg(p.r.decision, p.x.toFixed(1), (cy + p.dy).toFixed(1), R, `class="strip-dot d-${PILL_CLASS[p.r.decision] ? p.r.decision : 'none'}${p.over ? ' is-over' : ''}"`)).join('');
  s += stackLabels(ext.labels, cy, R);
  if (withAxis) s += m.ticks.map(t => `<text class="strip-tick" x="${x(t).toFixed(1)}" y="${H + 16}" text-anchor="middle">${m.fmt(t)}</text>`).join('');
  return `<svg class="strip" width="${W}" height="${H + (withAxis ? 22 : 0)}" data-cy="${cy}" aria-hidden="true">${s}</svg>`;
}

// A mirrored dot plot. Acceptances stack up from a baseline and every other
// answer hangs below it (rejections nearest the line, then waitlists, then
// pending), so the yes/no split by grade reads at a glance however many
// decisions a college has. Marks sit in columns one mark wide (about 0.02 of
// a GPA point on a desktop), so neighbours never half-overlap and a column's
// height reads as a count. A column stops growing at `cap` marks: the rest sit
// on its top mark and a "+n" says how many, so a common GPA like 3.7 doesn't
// grow a tower. Every mark is still drawn and still opens its student, and
// its tooltip gives the exact value.
const BELOW_ORDER = ['Rejected', 'Waitlisted', 'Pending'];
const LABEL_H = 13;
function layoutLanes(points, r, cap) {
  const gap = r * 2 + 1, half = r + 1.5, labels = [];
  const up = points.filter(p => p.r.decision === 'Accepted'), down = points.filter(p => p.r.decision !== 'Accepted');
  const lay = (pts, rank, below) => {
    const cols = new Map();
    let n = 0, tall = 0;
    pts.sort((a, b) => a.x - b.x || rank(a) - rank(b));
    pts.forEach(p => {
      p.over = false;
      const k = Math.round(p.x / gap), col = cols.get(k) || [];
      cols.set(k, col);
      p.x = k * gap;
      if (cap && col.length >= cap) {
        const top = col[cap - 1];
        p.lane = cap - 1;
        p.over = true;
        if (!top.more) labels.push(top.more = { x: top.x, lane: cap - 1, n: 0, below });
        top.more.n++;
        tall = 1;
        return;
      }
      p.lane = col.length;
      col.push(p);
      n = Math.max(n, col.length);
    });
    return { n, tall };
  };
  const u = lay(up, () => 0, false), d = lay(down, p => { const k = BELOW_ORDER.indexOf(p.r.decision); return k < 0 ? 9 : k; }, true);
  up.forEach(p => { p.dy = -half - p.lane * gap; delete p.more; });
  down.forEach(p => { p.dy = half + p.lane * gap; delete p.more; });
  labels.forEach(l => { l.top = (l.below ? half : -half) + (l.below ? 1 : -1) * l.lane * gap; });
  return {
    above: u.n ? half + (u.n - 1) * gap + u.tall * LABEL_H : 0,
    below: d.n ? half + (d.n - 1) * gap + d.tall * LABEL_H : 0,
    labels,
  };
}
// Neighbouring counts on the same side merge, so a dense row on a phone
// shows one "+6" instead of a run of overlapping "+1"s.
const mergeLabels = labels => {
  const out = [];
  [...labels].sort((a, b) => a.below - b.below || a.x - b.x).forEach(l => {
    const prev = out[out.length - 1];
    if (prev && prev.below === l.below && l.x - prev.x < 22) {
      prev.x = (prev.x * prev.n + l.x * l.n) / (prev.n + l.n);
      prev.n += l.n;
      prev.top = l.below ? Math.max(prev.top, l.top) : Math.min(prev.top, l.top);
    } else out.push({ ...l });
  });
  return out;
};
const stackLabels = (labels, cy, R) => mergeLabels(labels).map(c => `<text class="c-stackn" x="${c.x.toFixed(1)}" y="${(cy + c.top + (c.below ? R + 10 : -R - 4)).toFixed(1)}" text-anchor="middle">+${c.n}</text>`).join('');

function buildChart(opts) {
  const el = document.getElementById('chart-main');
  const prev = opts && opts.motion && !REDUCED_MOTION && el.querySelector('.c-row') ? captureChart(el) : null;
  const m = { ...METRICS[activeChartType], ...axisDomain(activeChartType) };
  const rows = scatterData.filter(r => !isNoCollege(r));
  const name = displayNamer(rows);

  // Group by college; a college is listed only if a matching student has a
  // value for this metric there.
  const groups = new Map();
  rows.forEach(r => {
    const v = parseFloat(r[m.key]);
    if (isNaN(v)) return;
    const k = canonKey(r.college_name);
    if (!groups.has(k)) groups.set(k, { key: k, name: name(r.college_name), pts: [], n: 0 });
    const g = groups.get(k), match = _dragging || slmMatches(r);
    if (match) g.n++;
    g.pts.push({ r, v, match });
  });
  let cols = [...groups.values()].filter(g => g.n);
  // Every matching report per college, with or without this metric, so the SAT
  // (or weighted) chart can say "3 of 13 reports include SAT".
  const reportsAt = new Map();
  rows.forEach(r => { if (_dragging || slmMatches(r)) { const k = canonKey(r.college_name); reportsAt.set(k, (reportsAt.get(k) || 0) + 1); } });
  cols.sort((a, b) => (CHART_SORTS[chartSort].fn(a, b)) || a.name.localeCompare(b.name));
  const simple = chartSort === 'kind';
  if (savedOnly) cols = cols.filter(g => saved.has(g.key));
  if (searchFilter) cols = cols.filter(g => nameMatches(g.name, searchFilter) || g.pts.some(p => nameMatches(p.r.college_name, searchFilter)));
  // The legend and the count above the chart describe exactly the marks the
  // chart can show: after search and saved, before highlighting or folding.
  const shown = cols.flatMap(g => g.pts.filter(p => p.match).map(p => p.r));
  // Highlighting a decision narrows the list to colleges that have one.
  const used = DECISION_ORDER.filter(d => cols.some(g => g.pts.some(p => p.match && p.r.decision === d)));
  if (activeFilter && used.includes(activeFilter)) cols = cols.filter(g => g.pts.some(p => p.match && p.r.decision === activeFilter));
  // Colleges with a single report start folded away, when there are many.
  const total = cols.length;
  const keep = chartSort === 'apps' ? Math.max(CHART_MIN_ROWS, cols.filter(g => g.n > 1).length) : 15;
  const foldable = !simple && !searchFilter && !activeFilter && !savedOnly && total > keep + 3;
  const more = foldable && !chartExpanded;
  if (more) cols = cols.slice(0, keep);
  // Sorted by kind of school: one row per kind. An open one becomes a heading and
  // its marks move into rows for its colleges.
  if (simple) {
    const types = DEST_ORDER.map(t => ({ key: 't:' + t, name: TYPE_NAMES[t], kind: 'type', kids: cols.filter(g => destOf(g.pts[0].r) === t) })).filter(t => t.kids.length);
    types.forEach(t => { t.all = t.kids.flatMap(k => k.pts); t.n = t.all.filter(p => p.match).length; t.open = openTypes.has(t.key); t.pts = t.open ? [] : t.all; });
    types.sort((a, b) => b.n - a.n);
    cols = types.flatMap(t => t.open ? [t, ...t.kids.map(k => ({ ...k, kid: true }))] : [t]);
  }

  document.getElementById('chart-col-count').textContent = simple || !total ? ''
    : `${fmtN(total)} college${total !== 1 ? 's' : ''} · ${fmtN(shown.length)} application${shown.length !== 1 ? 's' : ''}`;

  document.getElementById('chart-axis-title').hidden = !cols.length;
  document.getElementById('chart-instructions').textContent = simple
    ? 'Each kind of school is a button that opens or closes its colleges. Use Up and Down arrow keys to move between rows, Enter on a college to open its details, and Right arrow to step through its decisions. Escape hides a decision\'s details.'
    : `College names are buttons. Use Up and Down arrow keys to move between colleges, Enter to open a college's details, S to save it, and Right arrow to step through that college's decisions. Escape hides a decision's details.`;
  document.getElementById('chart-axis-title').textContent = m.title;
  document.querySelector('#chart-sort [value="near"]').disabled = !youValue();

  // A rebuild replaces every chart node: remember what had focus and put it
  // back on the same college/mark/legend button afterwards.
  const active = document.activeElement;
  const refocusKey = active && el.contains(active) ? active.dataset.focusKey : null;
  const legendEl = document.getElementById('legend');
  const refocusLegend = active && legendEl.contains(active) ? active.dataset.decision : null;
  if (_tooltipDot) unpinDot();

  _chartCols = cols.map(g => g.name);
  const moreBtn = document.getElementById('chart-more');
  moreBtn.hidden = !foldable;
  moreBtn.textContent = more ? `Show ${total - keep} more colleges` : 'Show fewer colleges';
  moreBtn.setAttribute('aria-expanded', more ? 'false' : 'true');
  document.getElementById('chart-foot').hidden = !cols.length;

  renderLegend(legendEl, used, shown);
  // Table view swaps the marks for the table; an empty view keeps its message.
  const section = document.getElementById('chart-section');
  section.dataset.show = cols.length && !simple ? chartView : 'chart';
  document.getElementById('chart-table-wrap').open ||= section.dataset.show === 'table';
  document.querySelectorAll('[data-chart-view]').forEach(b => b.setAttribute('aria-pressed', b.dataset.chartView === chartView ? 'true' : 'false'));
  if (!cols.length) {
    el.textContent = '';
    renderChartEmpty(el, rows);
    renderChartTable([]);
    return;
  }

  // The axis is laid out on the same grid as the rows; measure its plot cell.
  el.innerHTML = `<div class="c-row c-axis"><div class="c-star"></div><div class="c-name c-axis-l">${escHtml(m.title)}${m.trimmed ? `<small>starts at ${m.fmt(m.min)}, below the lowest shared</small>` : ''}</div><div class="c-plot"></div><div class="c-count" title="Waitlisted and pending decisions are counted separately, as not final">Yes · No</div></div>`;
  const axisPlot = el.querySelector('.c-plot');
  const W = Math.max(200, Math.round(axisPlot.clientWidth) || 600);
  const narrow = el.clientWidth < 680;
  const R = simple ? (narrow ? 4.8 : 5.4) : narrow ? 4.4 : 5, PADX = 14, MIN_H = simple && !narrow ? 48 : narrow ? 34 : 38;
  const x = v => PADX + (Math.min(m.max, Math.max(m.min, v)) - m.min) / (m.max - m.min) * (W - PADX * 2);
  axisPlot.innerHTML = m.ticks.map(t => `<span aria-hidden="true" style="left:${x(t).toFixed(1)}px">${m.fmt(t)}</span>`).join('');

  // "You": the value typed into the filters, when it's on this axis.
  const you = youNow();
  axisPlot.parentNode.classList.add('has-you');

  _axis = { x, inv: px => m.min + (px - PADX) / (W - PADX * 2) * (m.max - m.min), metric: activeChartType };
  addYouHandle(axisPlot, you, m, x);
  let roving = cols.findIndex(g => g.key === _chartRovingKey);
  if (roving < 0) roving = 0;
  _chartRovingKey = cols[roving].key;

  let html = '';
  cols.forEach((g, i) => {
    g.pts.forEach(p => { p.x = x(p.v); });
    const ext = layoutLanes(g.pts, R, g.kind === "type" ? 5 : 4);
    const body = ext.above + ext.below + R * 2 + 14;
    const H = Math.max(MIN_H, Math.round(body));
    const cy = Math.round((H - body) / 2 + 7 + R + ext.above);
    const shown = (g.all || g.pts).filter(p => p.match);
    const counts = {};
    shown.forEach(p => { counts[p.r.decision] = (counts[p.r.decision] || 0) + 1; });
    const t = tally(shown.map(p => p.r));
    const summary = DECISION_ORDER.filter(d => counts[d]).map(d => `${fmtN(counts[d])} ${nounFor(d, counts[d])}`).join(', ');
    const all = g.kind === 'type' ? 0 : reportsAt.get(g.key) || 0;
    // Community colleges admit everyone: a yes/no count there says nothing.
    const open = openCollege(shown.map(p => p.r));
    const sub = all > shown.length ? `${shown.length} of ${all} applications include ${m.label === 'SAT' ? 'SAT' : 'a ' + m.label}` : '';

    let s = '<g aria-hidden="true">';
    if (you) s += `<rect class="c-band" x="${x(you.v - you.range).toFixed(1)}" y="0" width="${Math.max(2, x(you.v + you.range) - x(you.v - you.range)).toFixed(1)}" height="${H}"/>`;
    m.ticks.forEach(t => { const tx = x(t).toFixed(1); s += `<line class="c-grid" x1="${tx}" x2="${tx}" y1="0" y2="${H}"/>`; });
    s += `<line class="c-base" x1="${PADX - 6}" x2="${W - PADX + 6}" y1="${cy}" y2="${cy}"/>`;
    if (you) s += `<line class="c-youline" x1="${x(you.v).toFixed(1)}" x2="${x(you.v).toFixed(1)}" y1="0" y2="${H}"/>`;
    s += '</g>';
    // Faded context first, so matching marks sit on top.
    [...g.pts].sort((a, b) => a.match - b.match).forEach(p => {
      const idx = scatterData.indexOf(p.r);
      const off = !p.match || (activeFilter && p.r.decision !== activeFilter);
      const key = dotKey(p.r, idx);
      const px = p.x.toFixed(1), py = (cy + p.dy).toFixed(1);
      const a11y = p.match
        ? `role="button" tabindex="-1" aria-label="${escHtml(`${p.r.decision || 'No decision'}, ${m.label} ${p.r[m.key]}${off ? ', not highlighted' : ''}`)}" data-focus-key="dot:${escHtml(key)}"`
        : 'aria-hidden="true"';
      s += dotSvg(p.r.decision, px, py, R, `class="${p.match ? 'chart-dot' : 'ghost-dot'} d-${escHtml(p.r.decision || 'none')}${off ? ' off' : ''}${p.over ? ' is-over' : ''}" data-col="${i}" data-idx="${idx}" data-key="${escHtml(key)}" data-v="${p.v}" data-cx="${px}" data-cy="${py}" ${a11y}`);
    });
    s += `<g aria-hidden="true">${stackLabels(ext.labels, cy, R)}</g>`;

    const type = g.kind === 'type';
    html += `<div class="c-row${type ? ' is-type' : ''}${g.open ? ' is-open' : ''}${g.kid ? ' is-kid' : ''}" data-key="${escHtml(g.key)}" data-kind="${type ? 'type' : 'college'}">
      ${type ? `<span class="c-star c-caret" aria-hidden="true"><svg><use href="#i-caret"/></svg></span>` : ''}<button type="button" class="c-star"${type ? ' hidden' : ''} data-save="${escHtml(g.key)}" tabindex="-1" aria-pressed="${saved.has(g.key)}" aria-label="Save ${escHtml(g.name)}"><svg aria-hidden="true"><use href="#i-star"/></svg></button>
      <button type="button" class="c-name" data-col="${i}" data-focus-key="col:${escHtml(g.key)}" tabindex="${i === roving ? 0 : -1}" ${type ? `aria-expanded="${g.open}"` : ''} aria-label="${escHtml(g.name)}, ${shown.length} application${shown.length !== 1 ? 's' : ''}: ${summary}. ${sub ? sub + '. ' : ''}${type ? (g.open ? 'Hide colleges' : 'Show colleges') : 'Open details'}"><span title="${escHtml(g.name)}">${escHtml(g.name)}</span>${type ? '' : '<svg class="c-go" aria-hidden="true"><use href="#i-caret"/></svg>'}${sub ? `<small class="c-sub">${sub}</small>` : ''}</button>
      <div class="c-plot"><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="${escHtml(g.name)} decisions">${s}</svg></div>
      <div class="c-count" aria-hidden="true">${open ? '<span class="c-open">Open admission</span>' : t.n ? `<b class="yes${t.yes ? '' : ' is-zero'}">${t.yes}</b> yes <span class="c-sep">·</span> <b class="no${t.no ? '' : ' is-zero'}">${t.no}</b> no${t.open ? `<span class="c-more">+${t.open} not final</span>` : ''}` : `<span class="c-open">${t.open ? `${t.open} not final yet` : 'None final'}</span>`}</div>
    </div>`;
  });
  el.insertAdjacentHTML('beforeend', html);

  if (prev && opts.morph) morphChart(el, prev);
  else if (prev) playChart(el, prev);
  else if (!_introDone && view === 'colleges' && !REDUCED_MOTION && !document.hidden) playIntro(el, W);
  _introDone = true;
  syncSaved();
  renderChartTable(cols.filter(g => !g.open));

  if (refocusKey) {
    const again = el.querySelector(`[data-focus-key="${CSS.escape(refocusKey)}"]`) || el.querySelector('.c-name[tabindex="0"]');
    if (again) focusChartItem(again);
  } else if (refocusLegend) {
    (legendEl.querySelector(`[data-decision="${refocusLegend}"]`) || document.getElementById('college-search')).focus();
  }
}

// ── "You" on the axis ──────────────────────────────────────────────────────
// A slider: drag it, or use the arrow keys. While dragging, rows hold still and
// marks brighten or fade; letting go applies the filter. A click without a drag
// turns it off. A value set here lasts only while the Colleges tab is open; one
// typed into a field follows the student to every tab.
let _dragging = false, _axis = null;
function youInput() { return document.getElementById('slm-' + YOU[activeChartType].kind); }
function claimYouInput() {
  const inp = youInput();
  onlyOneGpa(YOU[activeChartType].kind);
  if (!inp.value) inp.dataset.dragged = '1';
  return inp;
}
function dropDragged() {
  document.querySelectorAll('[data-dragged]').forEach(inp => { inp.value = ''; delete inp.dataset.dragged; });
  applySlm();
}
// Weighted and unweighted are two ways to say the same thing, so setting one
// replaces the other.
function onlyOneGpa(kind) {
  if (kind === 'gpa') document.getElementById('slm-weighted').value = '';
  if (kind === 'weighted') document.getElementById('slm-gpa').value = '';
}
function addYouHandle(host, you, m, x) {
  const sat = activeChartType === 'sat', conf = YOU[activeChartType], v = you ? you.v : conf.start;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'c-you' + (you ? '' : ' is-idle');
  b.setAttribute('role', 'slider');
  b.setAttribute('aria-label', 'Your ' + (conf.kind === 'gpa' ? 'unweighted GPA' : conf.name));
  b.setAttribute('aria-valuemin', m.min); b.setAttribute('aria-valuemax', m.max); b.setAttribute('aria-valuenow', v);
  b.setAttribute('aria-valuetext', you ? `${v}` : 'Not set');
  b.dataset.focusKey = 'you';
  b.style.left = x(v).toFixed(1) + 'px';
  b.textContent = you ? `You ${sat ? v : v.toFixed(2)}` : `Your ${conf.name}`;
  b.title = you ? 'Click to turn off, drag to move' : `Drag to set your ${conf.name}`;
  host.appendChild(b);
  const fmt = n => sat ? String(Math.round(n / 10) * 10) : (Math.round(n * 20) / 20).toFixed(2);
  const clamp = n => Math.min(m.max, Math.max(m.min, n));
  const turnOff = () => {
    youInput().value = '';
    applySlm();
    const h = document.querySelector('#chart-main .c-you'); if (h) h.focus({ preventScroll: true });
  };
  b.addEventListener('keydown', e => {
    if (you && ['Enter', ' ', 'Delete', 'Backspace'].includes(e.key)) { e.preventDefault(); e.stopPropagation(); turnOff(); return; }
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault(); e.stopPropagation();
    claimYouInput().value = fmt(clamp(v + (you ? step * (sat ? 10 : .05) : 0)));
    applySlm();
  });
  b.addEventListener('pointerdown', e => {
    if (e.button) return;
    e.preventDefault();
    const box = host.getBoundingClientRect(), inp = youInput(), x0 = e.clientX;
    // A value is set or moved only by dragging. A plain click turns a set one
    // off, or, when unset, moves to its field.
    let started = false;
    const begin = px => {
      started = true; _dragging = true;
      claimYouInput();
      inp.value = fmt(clamp(_axis.inv(px)));
      slmFilter = readSlm().filter;
      buildChart();
      document.body.classList.add('is-dragging');
    };
    const paint = px => {
      const val = +fmt(clamp(_axis.inv(px))), range = +document.getElementById(`slm-${conf.kind}-range`).value;
      inp.value = fmt(val);
      const a = _axis.x(val), lo = _axis.x(val - range), hi = _axis.x(val + range);
      const h = document.querySelector('#chart-main .c-you');
      h.style.left = a + 'px'; h.textContent = 'You ' + fmt(val);
      document.querySelectorAll('#chart-main .c-youline').forEach(l => { l.setAttribute('x1', a); l.setAttribute('x2', a); });
      document.querySelectorAll('#chart-main .c-band').forEach(r => { r.setAttribute('x', lo); r.setAttribute('width', Math.max(2, hi - lo)); });
      document.querySelectorAll('#chart-main .chart-dot').forEach(d => d.classList.toggle('off', Math.abs(d.dataset.v - val) > range + 1e-9));
    };
    const move = ev => {
      if (!started) { if (Math.abs(ev.clientX - x0) < 4) return; begin(ev.clientX - box.left); }
      paint(ev.clientX - box.left);
    };
    const up = ev => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (!started) { if (ev.type === 'pointerup') { if (you) turnOff(); else inp.focus(); } return; }
      _dragging = false; document.body.classList.remove('is-dragging');
      slmFilter = null; applySlm();
      const h = document.querySelector('#chart-main .c-you'); if (h) h.focus({ preventScroll: true });
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}

// Legend swatches mirror the plotted shape, so the key works without colour.
function renderLegend(host, used, rows) {
  const side = d => d === 'Accepted' ? '<span class="lg-side">Above the line</span>' : d === used.find(u => u !== 'Accepted') ? '<span class="lg-side">Below</span>' : '';
  host.innerHTML = used.map(d => `${side(d)}<button type="button" class="legend-item" data-decision="${d}" aria-pressed="${activeFilter === d ? 'true' : 'false'}">
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">${dotSvg(d, 7, 7, 5, `class="d-${d}"`)}</svg><b>${fmtN(rows.filter(r => r.decision === d).length)}</b> <span class="lg-w">${nounFor(d, rows.filter(r => r.decision === d).length)}</span></button>`).join('');
  host.classList.toggle('has-active', !!activeFilter);
}

// Empty chart: say which control caused it and offer the reset that fixes it.
function renderChartEmpty(el, rows) {
  const box = document.createElement('div');
  box.className = 'chart-empty';
  const p = document.createElement('p');
  const actions = document.createElement('div');
  actions.className = 'chart-empty-actions';
  const add = (label, action) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn-quiet'; b.dataset.action = action; b.textContent = label;
    actions.appendChild(b);
  };
  const cat = activeCollegeFilter, m = METRICS[activeChartType];
  const rawSearch = (document.getElementById('college-search').value || '').trim();
  if (!allData.some(r => r.grad_year == 2026)) {
    p.textContent = 'No Class of 2026 submissions yet.';
  } else if (!rows.length) {
    p.textContent = `No submissions in the ${cat} category yet. Other categories may have results.`;
    add('Show all schools', 'schools-all');
  } else if (savedOnly && !searchFilter) {
    p.textContent = 'None of your saved colleges are in this view.';
    add('Show every college', 'saved-off');
  } else if (searchFilter && activeChartType !== 'uw' && rows.some(r => nameMatches(r.college_name, searchFilter))) {
    // The college is here, just not on this axis: weighted GPA and SAT are
    // optional, and a blank isn't plotted (or read as zero).
    p.textContent = `Decisions at “${rawSearch || searchFilter}” don't include ${activeChartType === 'sat' ? 'an SAT score' : 'a ' + m.label}, so they aren't on this chart.`;
    add('Show by unweighted GPA', 'chart-uw');
  } else if (searchFilter) {
    p.textContent = `No colleges match “${rawSearch || searchFilter}”${cat !== 'All' ? ' in ' + categoryLabel(cat) : ''}.`;
    // The school may be on the site under another category: offer it directly.
    if (cat !== 'All') {
      const elsewhere = [...new Set(allData.filter(r => r.grad_year == 2026 && !isNoCollege(r) && nameMatches(r.college_name, searchFilter)).map(r => canonKey(r.college_name)))];
      if (elsewhere.length) {
        const first = allData.find(r => r.grad_year == 2026 && canonKey(r.college_name) === elsewhere[0]);
        add(elsewhere.length === 1 ? `Show ${displayNamer(allData)(first.college_name)} in All colleges` : `Show ${elsewhere.length} matches in All colleges`, 'schools-all');
      }
    }
    add('Clear search', 'clear-search');
  } else if (activeFilter && !slmFilter) {
    p.textContent = `No ${activeFilter.toLowerCase()} decisions in this view.`;
    add('Show every decision', 'decision-clear');
  } else if (slmFilter) {
    p.textContent = 'No students match these filters. Try a wider range or remove one.';
    add('Clear student filters', 'slm-clear');
  } else {
    p.textContent = `None of these submissions reported ${activeChartType === 'sat' ? 'an SAT score' : (/^[aeiou]/.test(m.label) ? 'an ' : 'a ') + m.label}.`;
  }
  box.append(p, actions);
  el.appendChild(box);
}

// Text alternative to the chart: the same colleges and the same plotted
// decisions, counted.
function renderChartTable(cols) {
  const host = document.getElementById('chart-table');
  host.textContent = '';
  if (!cols.length) return;
  const table = document.createElement('table');
  table.className = 'chart-table';
  const cap = document.createElement('caption');
  cap.textContent = `Applications plotted in the chart (${METRICS[activeChartType].label}), by college. Same colleges and order as the chart.`;
  table.appendChild(cap);
  const thead = table.createTHead().insertRow();
  // Decision columns are headed by the legend's shapes; on phones the words
  // are left to screen readers so the table fits without sideways scrolling.
  ['College', 'Total', ...DECISION_ORDER].forEach((h, i) => {
    const th = document.createElement('th'); th.scope = 'col';
    if (i < 2) th.textContent = h;
    else th.append(decisionIcon(h), Object.assign(document.createElement('span'), { className: 'th-l', textContent: capital(DECISION_NOUN[h][1]) }));
    thead.appendChild(th);
  });
  const tbody = table.createTBody();
  cols.forEach(g => {
    const rows = g.pts.filter(p => p.match);
    const tr = tbody.insertRow();
    const th = document.createElement('th');
    th.scope = 'row';
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.openCollege = g.name;
    b.dataset.focusKey = 'tbl:' + g.key;
    b.textContent = g.name;
    th.appendChild(b);
    tr.appendChild(th);
    tr.insertCell().textContent = rows.length;
    DECISION_ORDER.forEach(d => { const n = rows.filter(p => p.r.decision === d).length, td = tr.insertCell(); td.textContent = n; if (!n) td.className = 'zero'; });
  });
  host.appendChild(table);
}

function focusChartItem(node) {
  if (node.matches('.c-name')) {
    document.querySelectorAll('#chart-main .c-name[data-col]').forEach(t => t.setAttribute('tabindex', t === node ? '0' : '-1'));
    _chartRovingKey = node.closest('.c-row').dataset.key;
  }
  node.focus();
}

// ── Mark details ───────────────────────────────────────────────────────────
// Hover previews a mark; a click, tap or keyboard focus pins it.
let _tooltipDot = null, _tooltipPinned = false;
function unpinDot() {
  if (_tooltipDot) _tooltipDot.classList.remove('pinned');
  _tooltipDot = null; _tooltipPinned = false;
  const tip = document.getElementById('dot-tooltip');
  tip.style.display = 'none';
  tip.classList.remove('is-pinned', 'is-live');
  clearTimeout(showDot.t);
}
function showDot(dot, pin, point) {
  if (_tooltipDot && _tooltipDot !== dot) _tooltipDot.classList.remove('pinned');
  _tooltipDot = dot; _tooltipPinned = pin;
  dot.classList.add('pinned');
  const tip = document.getElementById('dot-tooltip');
  tip.classList.toggle('is-pinned', pin);
  // While the pointer sweeps across marks the preview lets it pass through;
  // once it rests on one, the preview can be hovered and its text selected.
  tip.classList.remove('is-live');
  clearTimeout(showDot.t);
  if (!pin) showDot.t = setTimeout(() => tip.classList.add('is-live'), 350);
  showTooltip(scatterData[+dot.dataset.idx], point || dotAnchor(dot));
}
function dotAnchor(dot) {
  const rect = dot.getBoundingClientRect();
  return { x: rect.right, y: rect.top };
}
// The mark nearest the pointer in this row's plot, within a finger's reach.
function nearestDot(svg, e, reach) {
  const box = svg.getBoundingClientRect();
  const px = e.clientX - box.left, py = e.clientY - box.top;
  let best = null, bd = reach;
  svg.querySelectorAll('.chart-dot').forEach(n => {
    const d = Math.hypot(n.dataset.cx - px, n.dataset.cy - py);
    if (d < bd) { bd = d; best = n; }
  });
  return best;
}
function positionTooltipNear(x, y) {
  // Keep the whole pane on screen, and flip it to the left of the mark rather
  // than covering it. On phones CSS docks the pane to the bottom edge.
  const tip = document.getElementById('dot-tooltip');
  const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let left = x + 16;
  if (left + w > vw - 10) left = Math.max(10, x - 24 - w);
  let top = Math.max(y - 10, 10);
  if (top + h > vh - 10) top = Math.max(10, vh - h - 10);
  tip.style.left = left + 'px';
  tip.style.top = top + 'px';
}
function repositionTooltip() {
  if (!_tooltipDot) return;
  if (!_tooltipDot.isConnected || !_tooltipPinned) { unpinDot(); return; }
  const a = dotAnchor(_tooltipDot);
  positionTooltipNear(a.x, a.y);
}
// Built from DOM nodes and textContent, so college names and majors are shown
// literally and can never become markup.
function showTooltip(r, pos) {
  const key = studentKey(r);
  const sibs = scatterData.filter(x => studentKey(x) === key);
  const tip = document.getElementById('dot-tooltip');
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  tip.textContent = '';
  const facts = [];
  if (r.gpa) facts.push(`GPA ${(+r.gpa).toFixed(2)}`);
  if (r.gpa_weighted) facts.push(`Weighted ${(+r.gpa_weighted).toFixed(2)}`);
  if (r.sat) facts.push(`SAT ${r.sat}`);
  if (r.act) facts.push(`ACT ${r.act}`);
  if (r.class_rank) facts.push(`Class rank ${r.class_rank}`);
  if (r.essay_rating) facts.push(`Own essay rating ${r.essay_rating}/5`);
  const fl = el('div', 'tip-facts');
  facts.forEach(f => fl.appendChild(el('span', null, f)));
  tip.appendChild(fl);
  if (r.major) tip.appendChild(el('div', null, r.major));
  if (r.first_gen === 'yes') tip.appendChild(el('div', null, 'First-generation student'));
  const decs = el('ul', 'tip-decs');
  sibs.forEach(s => {
    const li = el('li', s === r ? 'is-this' : null);
    li.append(decisionIcon(s.decision), el('span', null, `${s.college_name}: ${s.decision}`));
    const extras = decisionExtras(s);
    if (extras.length) li.append(' ', el('small', null, extras.join(', ')));
    decs.appendChild(li);
  });
  tip.appendChild(decs);
  if (r.extracurriculars) {
    tip.appendChild(el('div', 'tip-label', 'Extracurriculars'));
    tip.appendChild(el('div', 'tip-ecs', r.extracurriculars));
  }
  tip.style.display = 'block';
  positionTooltipNear(pos.x, pos.y);
}
function decisionIcon(d) {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="d-icon" width="12" height="12" viewBox="0 0 14 14" aria-hidden="true">${dotSvg(d, 7, 7, 5, `class="d-${PILL_CLASS[d] ? d : 'none'}"`)}</svg>`;
  return t.content.firstChild;
}
function decisionExtras(c) {
  const x = [];
  const round = { EA: 'Early action', ED: 'Early decision', Rolling: 'Rolling', RD: '' }[c.decision_type];
  if (round === undefined ? c.decision_type : round) x.push(round || c.decision_type);
  if (c.school_type === 'Trade') x.push('Trade school');
  if (c.enrolling === 'yes') x.push('Enrolling');
  if (c.scholarship === 'yes') x.push('Scholarship');
  if (c.sport === 'yes') x.push('Recruited');
  return x;
}
// What a single report adds beyond its decision and round, for the details table.
function reportNotes(c) {
  return [c.school_type === 'Trade' && 'Trade school', c.enrolling === 'yes' && 'Enrolling', c.scholarship === 'yes' && 'Scholarship', c.sport === 'yes' && 'Recruited athlete'].filter(Boolean);
}
// A tap on a mark focuses it, which opens its details at the bottom of a
// phone screen, under the finger; the click that ends the same tap then
// lands outside the chart. Ignore exactly that click, however long a busy
// phone takes to deliver it. (This used to be a 450 ms window, which closed
// the details again whenever the page was slow, and made a test flaky.)
let _tapFromPlot = false;
document.addEventListener('pointerdown', e => { _tapFromPlot = !!(e.target.closest && e.target.closest('.c-plot')); }, true);
['pointercancel', 'keydown'].forEach(t => document.addEventListener(t, () => { _tapFromPlot = false; }, true));
document.addEventListener('click', e => {
  if (_tapFromPlot) { _tapFromPlot = false; return; }
  if (_tooltipDot && !e.target.closest('.c-plot') && !e.target.closest('#dot-tooltip')) unpinDot();
});
window.addEventListener('scroll', repositionTooltip, { passive: true });
window.addEventListener('resize', repositionTooltip, { passive: true });

// ── College details ────────────────────────────────────────────────────────
const scopeText = () => slmFilter ? ` Only students matching ${slmParts().map(p => p.text).join(', ')}.` : '';
function rangeText(rows, key, digits) {
  const v = rows.map(r => parseFloat(r[key])).filter(x => !isNaN(x));
  if (!v.length) return null;
  const f = x => x.toFixed(digits), lo = Math.min(...v), hi = Math.max(...v);
  return { range: lo === hi ? f(lo) : `${f(lo)} to ${f(hi)}`, avg: f(v.reduce((a, b) => a + b, 0) / v.length), n: v.length };
}
function openCollegeDetail(name, opts) {
  // Pull in every spelling variant, not just rows with this exact string.
  const key = canonKey(name);
  const rows = viewRows().filter(r => !isNoCollege(r) && canonKey(r.college_name) === key);
  if (!rows.length) return;
  if (!(opts && opts.track === false)) trackEvent('college_click', name);
  const shownName = displayNamer(scatterData)(rows[0].college_name);
  const total = rows.length, acc = rows.filter(r => r.decision === 'Accepted'), t = tally(rows);
  // The four counts as figures over one split bar: the drawer's headline.
  const counts = DECISION_ORDER.map(d => [d, rows.filter(r => r.decision === d).length]);
  const figs = `<div class="md-figs">${counts.map(([d, n]) => `<p class="md-fig${n ? '' : ' is-zero'}"><b>${fmtN(n)}</b><span>${decisionIcon(d).outerHTML}${DECISION_LABEL[d].toLowerCase()}</span></p>`).join('')}</div>
    <div class="md-split" aria-hidden="true">${counts.filter(x => x[1]).map(([d, n]) => `<i class="b-${d}" style="flex:${n}"></i>`).join('')}</div>`;
  const facts = [['gpa', 'Unweighted GPA', 2], ['gpa_weighted', 'Weighted GPA', 2], ['sat', 'SAT', 0]].map(([k, label, dg]) => {
    const a = rangeText(acc, k, dg);
    // An average needs at least MIN_RATE_N students behind it.
    return a ? `<tr><th scope="row">${label}</th><td>${a.range}</td>${acc.length >= MIN_RATE_N ? `<td>${a.n >= MIN_RATE_N ? a.avg : '<span class="none">–</span>'}</td>` : ''}<td class="n">${a.n} of ${acc.length}</td></tr>` : '';
  }).join('');
  // Each report on its own line: the chart's dots are too small to be the only way in.
  const fmt = (v, d) => { const x = parseFloat(v); return isNaN(x) ? '<span class="none">–</span>' : x.toFixed(d); };
  const roundName = { EA: 'Early action', ED: 'Early decision', RD: 'Regular', Rolling: 'Rolling' };
  const listed = [...rows].sort((a, b) => DECISION_ORDER.indexOf(a.decision) - DECISION_ORDER.indexOf(b.decision) || (parseFloat(b.gpa) || 0) - (parseFloat(a.gpa) || 0));
  const hasW = rows.some(r => !isNaN(parseFloat(r.gpa_weighted))), hasSat = rows.some(r => !isNaN(parseFloat(r.sat)));
  const decisionList = `<div class="modal-section"><h3>Each application</h3><div class="cmp-scroll"><table class="decision-list"><thead><tr><th scope="col">Decision</th><th scope="col">Round</th><th scope="col" class="num">GPA</th>${hasW ? '<th scope="col" class="num">Weighted</th>' : ''}${hasSat ? '<th scope="col" class="num">SAT</th>' : ''}</tr></thead><tbody>${listed.map(r => `<tr><td><span class="dl-dec">${PILL_CLASS[r.decision] ? decisionIcon(r.decision).outerHTML : ''}${r.decision ? escHtml(r.decision) : '<span class="none">No decision</span>'}</span>${reportNotes(r).length ? `<small class="dl-note">${escHtml(reportNotes(r).join(' · '))}</small>` : ''}</td><td>${escHtml(roundName[r.decision_type] || r.decision_type || '') || '<span class="none">–</span>'}</td><td class="num">${fmt(r.gpa, 2)}</td>${hasW ? `<td class="num">${fmt(r.gpa_weighted, 2)}</td>` : ''}${hasSat ? `<td class="num">${fmt(r.sat, 0)}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>`;
  document.getElementById('college-modal-content').innerHTML = `
    <h2 id="college-modal-title" tabindex="-1">${escHtml(shownName)}</h2>
    <p class="modal-sub">${fmtN(total)} application${total !== 1 ? 's' : ''} reported by Live Oak students${t.missing ? `, ${t.missing} with no decision` : ''}</p>
    <div class="modal-lead">${figs}</div>
    <p class="modal-rate">${openCollege(rows) ? 'Open admission: community colleges take everyone who applies, so a yes here says nothing about grades' : t.n ? `${admitted(t.yes, t.n)} admitted, ${RATE_BASIS}${openText(t) ? `. Not counted: ${openText(t)}, not decided yet` : ''}` : `No accepted or rejected decisions yet${openText(t) ? ` (${openText(t)})` : ''}`}.${programNo(rows) ? ' The college itself admits everyone; a no or a waitlist here was most likely for a selective program, such as nursing.' : ''}${escHtml(scopeText())}</p>
    <div class="modal-acts"><button type="button" class="btn-quiet" data-compare-with="${escHtml(shownName)}">Compare</button><button type="button" class="btn-link" data-students-at="${escHtml(shownName)}">${nStudents(rows) === 1 ? 'See this student' : `See these ${fmtN(nStudents(rows))} students`} <span aria-hidden="true">→</span></button><button type="button" class="btn-plain btn-save" data-save="${escHtml(key)}" aria-pressed="${saved.has(key)}" aria-label="Save ${escHtml(shownName)}"><svg aria-hidden="true"><use href="#i-star"/></svg><span data-save-text>${saved.has(key) ? 'Saved' : 'Save'}</span></button></div>
    ${total < MIN_RATE_N ? `<p class="scope-note">Only ${total} application${total !== 1 ? 's' : ''} reported. That's too few to say anything about anyone's chances.</p>` : ''}
    <div class="modal-section"><h3>Unweighted GPA of everyone who applied</h3><div id="detail-strip"></div></div>
    ${facts ? `<div class="modal-section"><h3>Admitted students</h3><table class="mini-table"><thead><tr><td></td><th scope="col">${acc.length === 1 ? 'Value' : 'Range'}</th>${acc.length >= MIN_RATE_N ? '<th scope="col">Average</th>' : ''}<th scope="col">Reported by</th></tr></thead><tbody>${facts}</tbody></table></div>` : ''}
    ${decisionList}
    <p class="scope-note">Reports Live Oak students chose to share. <a href="/methodology.html">How these numbers work</a></p>`;
  _openCollegeName = shownName;
  if (!_suppressUrlWrite) writeUrlState(true);
  openModal('college-modal', { returnKey: 'col:' + key });
  const strip = document.getElementById('detail-strip');
  strip.innerHTML = stripSvg(rows, strip.clientWidth || 320, true);
}

function openCompare(first) {
  const rows = viewRows().filter(r => !isNoCollege(r));
  const name = displayNamer(scatterData);
  const colleges = [...new Set(rows.map(r => name(r.college_name)))].sort((a, b) => a.localeCompare(b));
  const host = document.getElementById('compare-modal-content');
  host.innerHTML = `
    <h2 id="compare-modal-title">Compare colleges</h2>
    <p class="modal-sub">Pick up to three.${escHtml(scopeText())}</p>`;
  if (colleges.length < 2) {
    const p = document.createElement('p');
    p.className = 'scope-note';
    p.textContent = 'Need at least 2 colleges with submissions in this view to compare.';
    host.appendChild(p);
    openModal('compare-modal');
    return;
  }
  const picker = (id, label, list, withNone) => {
    const lab = document.createElement('label');
    lab.append(label);
    const sel = document.createElement('select');
    sel.id = id;
    if (withNone) sel.add(new Option('None', ''));
    list.forEach(c => sel.add(new Option(c, c)));
    lab.appendChild(sel);
    return lab;
  };
  // Start from the two most-applied colleges in view, not A and B of the alphabet.
  const mine = colleges.filter(c => saved.has(canonKey(c)));
  let top = mine.length > 1 ? mine : _chartCols.filter(c => colleges.includes(c));
  // From a college's details: that college first, then the usual next one.
  if (first && colleges.includes(first)) top = [first, ...top.filter(c => c !== first)];
  const lead = (c, list) => c ? [c, ...list.filter(x => x !== c)] : list;
  const pick = document.createElement('div');
  pick.className = 'compare-pick';
  pick.append(
    picker('cmp-a', 'First college', lead(top[0], colleges)),
    picker('cmp-b', 'Second college', lead(top[1] || colleges.find(c => c !== (top[0] || colleges[0])), colleges)),
    picker('cmp-c', 'Third college (optional)', colleges, true));
  if (mine.length > 2) pick.querySelector('#cmp-c').value = mine[2];
  const result = document.createElement('div');
  result.id = 'cmp-result';
  result.setAttribute('aria-live', 'polite');
  host.append(pick, result);
  openModal('compare-modal');
  renderCompare();
}
function renderCompare() {
  const unique = [...new Set(['cmp-a', 'cmp-b', 'cmp-c'].map(id => document.getElementById(id).value).filter(Boolean))];
  const host = document.getElementById('cmp-result');
  if (unique.length < 2) { host.innerHTML = '<p class="scope-note">Pick at least two different colleges.</p>'; return; }
  const all = viewRows().filter(r => !isNoCollege(r));
  const cols = unique.map(name => ({ name, rows: all.filter(r => canonKey(r.college_name) === canonKey(name)) }));
  cols.forEach(c => { c.acc = c.rows.filter(r => r.decision === 'Accepted'); });
  const count = (c, f) => c.rows.filter(f).length;
  // Every figure carries the number of reports behind it.
  const nOf = n => ` <span class="n">n=${n}</span>`;
  const range = (c, k, d) => { const a = rangeText(c.acc, k, d); return a ? a.range + nOf(a.n) : null; };
  const round = (c, types) => { const t = tally(c.rows.filter(x => types.includes(x.decision_type))); return t.n ? admitted(t.yes, t.n) : null; };
  const lines = [
    [`Admitted (${RATE_BASIS})`, c => { if (openCollege(c.rows)) return 'Open admission'; const t = tally(c.rows); return t.n ? admitted(t.yes, t.n) : null; }],
    ['Waitlists', c => count(c, r => r.decision === 'Waitlisted') || null],
    ['Rejections', c => count(c, r => r.decision === 'Rejected') || null],
    ['Pending', c => count(c, r => r.decision === 'Pending') || null],
    ['Applications reported', c => c.rows.length],
    ['GPA of those admitted', c => range(c, 'gpa', 2)],
    ['Weighted GPA of those admitted', c => range(c, 'gpa_weighted', 2)],
    ['SAT of those admitted', c => range(c, 'sat', 0)],
    ['Early (EA or ED)', c => round(c, ['EA', 'ED'])],
    ['Going there', c => count(c, r => r.enrolling === 'yes') || null],
    ['Got a scholarship', c => count(c, r => r.scholarship === 'yes') || null],
    ['Recruited athletes', c => count(c, r => r.sport === 'yes') || null],
  ].map(([label, f]) => [label, cols.map(f)]).filter(([, v]) => v.some(x => x !== null));
  host.innerHTML = `<div class="cmp-strips">${cols.map((c, k) => `<div class="cmp-strip"><div class="cmp-strip-name">${escHtml(c.name)}</div><div data-strip="${k}"></div></div>`).join('')}</div>
    <div class="cmp-scroll"><table class="cmp-table"><caption class="sr-only">Comparison of ${cols.length} colleges</caption>
    <thead><tr><td></td>${cols.map(c => `<th scope="col" class="cmp-col">${escHtml(c.name)}</th>`).join('')}</tr></thead>
    <tbody>${lines.map(([label, v]) => `<tr><th scope="row">${label}</th>${v.map(x => `<td>${x === null ? '<span class="none">–</span>' : x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  // Each name lines up with its own strip's baseline (the last strip also
  // carries the axis, which would otherwise push its name below its marks).
  host.querySelectorAll('[data-strip]').forEach((n, k) => {
    n.innerHTML = stripSvg(cols[k].rows, n.clientWidth || 300, k === cols.length - 1);
    n.closest('.cmp-strip').style.setProperty('--cy', n.firstElementChild.dataset.cy + 'px');
  });
}
// ── Modal accessibility: focus trap + focus restore ─────────────────────────
// Tab used to escape straight into the page behind the overlay, and closing
// a modal dropped focus back to <body> instead of wherever you opened it
// from. Both are single-instance globals because this app never stacks
// more than one modal at a time.
let _modalKeydownHandler = null;
function _focusableIn(modal) {
  return [...modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')]
    .filter(el => el.offsetParent !== null);
}
function openModal(id, opts) {
  const overlay = document.getElementById(id);
  const modal = overlay.querySelector('.modal');
  // Re-opening an open dialog (e.g. Back/Forward to another college) only
  // refreshes it: no second focus-trap listener, and the original trigger
  // stays the place focus returns to.
  if (overlay.classList.contains('open')) { focusModalStart(modal); return; }
  // Only one dialog at a time.
  if (_openModalId && _openModalId !== id) closeModal(_openModalId, { restoreFocus: false });
  const trigger = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  _modalReturn = {
    el: trigger,
    key: (opts && opts.returnKey) || (trigger && trigger.dataset && trigger.dataset.focusKey) || null,
    fallback: (opts && opts.fallback) || null,
  };
  unpinDot();
  overlay.classList.add('open');
  _openModalId = id;
  setBackgroundInert(true, overlay);
  lockScroll(true);
  focusModalStart(modal);
  _modalKeydownHandler = (e) => {
    if (e.key !== 'Tab') return;
    const focusables = _focusableIn(modal);
    if (!focusables.length) { e.preventDefault(); return; }
    const idx = focusables.indexOf(document.activeElement);
    if (e.shiftKey && idx <= 0) { e.preventDefault(); focusables[focusables.length - 1].focus(); }
    else if (!e.shiftKey && (idx === focusables.length - 1 || idx === -1)) { e.preventDefault(); focusables[0].focus(); }
  };
  modal.addEventListener('keydown', _modalKeydownHandler);
}
// Focus the dialog's heading so its title is read first, then Tab reaches
// the controls inside.
function focusModalStart(modal) {
  const h = modal.querySelector('h2');
  if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
  else { modal.setAttribute('tabindex', '-1'); modal.focus(); }
  modal.scrollTop = 0;
}
// While a dialog is open everything behind it is inert: no Tab stops, no
// clicks, nothing for a screen reader's virtual cursor to wander into.
function setBackgroundInert(on, except) {
  const nodes = [...document.body.children].filter(n =>
    n !== except && n.tagName !== 'SCRIPT' && n.id !== 'celebration-overlay' && n.id !== 'dot-tooltip');
  nodes.forEach(n => { if (on) n.setAttribute('inert', ''); else n.removeAttribute('inert'); });
}
// Stop the page behind a dialog from scrolling, and always restore exactly
// what was there before (no leftover overflow:hidden after closing).
let _scrollLock = null;
function lockScroll(on) {
  const b = document.body;
  if (on && !_scrollLock) {
    const gap = window.innerWidth - document.documentElement.clientWidth;
    _scrollLock = { overflow: b.style.overflow, paddingRight: b.style.paddingRight };
    b.style.overflow = 'hidden';
    if (gap > 0) b.style.paddingRight = gap + 'px';
  } else if (!on && _scrollLock) {
    b.style.overflow = _scrollLock.overflow;
    b.style.paddingRight = _scrollLock.paddingRight;
    _scrollLock = null;
  }
}
function closeModal(id, opts) {
  const overlay = document.getElementById(id);
  // Closing a dialog that isn't open is a no-op. Previously it still ran the
  // cleanup, which (via Escape) detached the stats notice's focus trap and
  // threw focus behind it while the notice stayed on screen.
  if (!overlay || !overlay.classList.contains('open')) return;
  overlay.classList.remove('open');
  const modal = overlay.querySelector('.modal');
  if (_modalKeydownHandler) { modal.removeEventListener('keydown', _modalKeydownHandler); _modalKeydownHandler = null; }
  _openModalId = null;
  setBackgroundInert(false);
  lockScroll(false);
  const ret = _modalReturn;
  _modalReturn = null;
  if (!(opts && opts.restoreFocus === false)) restoreFocusAfterModal(ret);
  if (id === 'college-modal' && _openCollegeName) {
    _openCollegeName = null;
    if (!_suppressUrlWrite) writeUrlState(true);
  }
}
// Back to the control that opened the dialog. If a re-render replaced that
// control (the chart rebuilds on resize), find its replacement by key; if it
// is gone entirely, land on the page heading rather than on <body>.
function restoreFocusAfterModal(ret) {
  let target = ret && ret.el && ret.el.isConnected && !ret.el.closest('[inert]') ? ret.el : null;
  if (!target && ret && ret.key) target = document.querySelector(`[data-focus-key="${CSS.escape(ret.key)}"]`);
  if (!target && ret && ret.fallback) {
    target = document.getElementById(ret.fallback);
    if (target) target.setAttribute('tabindex', '-1');
  }
  if (!target && currentPage === 'results') target = document.getElementById('results-title');
  if (target) target.focus();
}

// ── Students like me ───────────────────────────────────────────────────────
// GPA, SAT and major, in any mix. They apply as you type, and to everything on
// the page: the summary, the chart, the statistics and the student list.
const normMajor = m => String(m || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();

// Majors actually in the data, grouped ignoring case/punctuation, shown with
// the most common spelling and how many students picked it.
function populateMajorOptions() {
  const sel = document.getElementById('slm-major');
  const groups = new Map();
  const seen = new Set();
  scatterData.forEach(r => {
    const k = normMajor(r.major);
    if (!k || seen.has(studentKey(r) + '|' + k)) return;
    seen.add(studentKey(r) + '|' + k);
    const g = groups.get(k) || { n: 0, names: new Map() };
    g.n++;
    g.names.set(r.major.trim(), (g.names.get(r.major.trim()) || 0) + 1);
    groups.set(k, g);
  });
  const opts = [...groups.entries()].map(([k, g]) => ({
    k, n: g.n, label: [...g.names.entries()].sort((a, b) => b[1] - a[1])[0][0],
  })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  const cur = slmFilter && slmFilter.major;
  if (cur && !opts.some(o => o.k === cur.key)) opts.unshift({ k: cur.key, n: 0, label: cur.label });
  sel.innerHTML = '<option value="">Any major</option>' + opts.map(o =>
    `<option value="${escHtml(o.k)}" data-label="${escHtml(o.label)}"${cur && o.k === cur.key ? ' selected' : ''}>${escHtml(o.label)} (${o.n})</option>`).join('');
}

function readSlm() {
  const next = {}, problems = [];
  const field = (id, lo, hi, msg) => {
    const input = document.getElementById(id), raw = input.value.trim(), v = parseFloat(raw);
    const bad = raw !== '' && (isNaN(v) || v < lo || v > hi);
    input.setAttribute('aria-invalid', bad ? 'true' : 'false');
    if (bad) problems.push(msg(v));
    return raw === '' || bad ? null : v;
  };
  const gpa = field('slm-gpa', 1, 4, v => `Unweighted GPA is 1.0 to 4.0.${v > 4 ? ' Did you mean your weighted GPA?' : ''}`);
  const weighted = field('slm-weighted', 1, 5, () => 'Weighted GPA is 1.0 to 5.0.');
  if (weighted !== null) next.weighted = { v: weighted, range: parseFloat(document.getElementById('slm-weighted-range').value) };
  const sat = field('slm-sat', 400, 1600, () => 'SAT scores are 400 to 1600.');
  if (gpa !== null) next.gpa = { v: gpa, range: parseFloat(document.getElementById('slm-gpa-range').value) };
  if (sat !== null) next.sat = { v: sat, range: parseInt(document.getElementById('slm-sat-range').value) };
  const maj = document.getElementById('slm-major');
  if (maj.value) next.major = { key: maj.value, label: maj.selectedOptions[0].dataset.label };
  return { filter: Object.keys(next).length ? next : null, problems };
}
function applySlm() {
  const { filter, problems } = readSlm();
  const before = JSON.stringify(slmFilter);
  slmFilter = filter;
  if (JSON.stringify(filter) !== before) renderResults({ motion: true });
  syncSlmStatus(problems);
}
// Counts the students in the current view (category included), so it agrees
// with the panel beside it after a category change, not just after typing.
function syncSlmStatus(problems) {
  const st = document.getElementById('slm-status');
  if (!problems) { if (st.classList.contains('is-error')) return; problems = []; }
  const n = new Set(viewRows().map(studentKey)).size;
  const where = activeCollegeFilter === 'All' ? '' : ` who applied to ${CATEGORY_NOUN[activeCollegeFilter]}`;
  const msg = problems.join(' ') || (slmFilter
    ? (n ? `${n} student${n !== 1 ? 's' : ''}${where} match${n === 1 ? 'es' : ''}. Everything on the page now shows only ${n !== 1 ? 'them' : 'that student'}.` : `No students${where} match. Try a wider range.`)
    : '');
  if (st.textContent !== msg) st.textContent = msg;
  st.classList.toggle('is-error', !!problems.length);
}
let _slmTimer = 0;
function applySlmSoon() { clearTimeout(_slmTimer); _slmTimer = setTimeout(applySlm, 350); }
function removeSlm(kind) {
  if (kind === 'schools') { setCollegeFilter('All', { track: false }); return; }
  document.getElementById('slm-' + kind).value = '';
  applySlm();
}
function clearSlm() {
  ['gpa', 'weighted', 'sat', 'major'].forEach(k => { document.getElementById('slm-' + k).value = ''; });
  applySlm();
}
function slmParts() {
  if (!slmFilter) return [];
  const f = slmFilter, parts = [];
  if (f.gpa) parts.push({ kind: 'gpa', text: `GPA ${Math.max(1, f.gpa.v - f.gpa.range).toFixed(2)} to ${Math.min(4, f.gpa.v + f.gpa.range).toFixed(2)}` });
  if (f.weighted) parts.push({ kind: 'weighted', text: `Weighted ${Math.max(1, f.weighted.v - f.weighted.range).toFixed(2)} to ${Math.min(5, f.weighted.v + f.weighted.range).toFixed(2)}` });
  if (f.sat) parts.push({ kind: 'sat', text: `SAT ${Math.max(400, f.sat.v - f.sat.range)} to ${Math.min(1600, f.sat.v + f.sat.range)}` });
  if (f.major) parts.push({ kind: 'major', text: f.major.label });
  return parts;
}
function renderSlmChips() {
  // The kind of school lives in the closed Filters panel, so it shows here too.
  const parts = [...(activeCollegeFilter !== 'All' ? [{ kind: 'schools', text: categoryLabel(activeCollegeFilter) }] : []), ...slmParts()];
  document.getElementById('slm-active').innerHTML = parts.map(p =>
    `<button type="button" class="slm-chip" data-slm-remove="${p.kind}" aria-label="Remove filter: ${escHtml(p.text)}">${escHtml(p.text)}<svg aria-hidden="true"><use href="#i-x"/></svg></button>`).join('')
    + (parts.length > 1 ? '<button type="button" class="btn-link" data-action="filters-clear">Clear all</button>' : '');
  const more = parts.filter(p => p.kind !== 'gpa').length;
  document.getElementById('slm-toggle-n').textContent = more ? ` (${more})` : '';
  const share = document.getElementById('share-label');
  if (share && !shareView.t) share.textContent = shareLabel();
}
// Every row carries its student's own values. Filtering by SAT only includes
// students who reported one.
function slmMatches(r) {
  if (!slmFilter) return true;
  const { gpa, weighted, sat, major } = slmFilter;
  if (weighted && !(Math.abs(parseFloat(r.gpa_weighted) - weighted.v) <= weighted.range + 1e-9)) return false;
  if (gpa && !(Math.abs(parseFloat(r.gpa) - gpa.v) <= gpa.range + 1e-9)) return false;
  if (sat && !(parseInt(r.sat) && Math.abs(parseInt(r.sat) - sat.v) <= sat.range)) return false;
  if (major && normMajor(r.major) !== major.key) return false;
  return true;
}

function renderYou(rows) {
  const host = document.getElementById('you-panel');
  if (!host) return;
  host.hidden = !slmFilter;
  if (!slmFilter) return;
  const n = new Set(rows.map(studentKey)).size;
  if (!n) { host.innerHTML = '<p>No students match. Try a wider range.</p>'; return; }
  const name = displayNamer(rows), by = new Map();
  const going = rows.filter(r => r.enrolling === 'yes' && !isNoCollege(r));
  going.forEach(r => { const k = canonKey(r.college_name), g = by.get(k) || { name: name(r.college_name), n: 0 }; g.n++; by.set(k, g); });
  const top = [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, 3);
  host.innerHTML = `<p><b>${fmtN(n)} student${n !== 1 ? 's' : ''} with numbers near yours.</b> ${top.length ? 'Where the most of them are enrolling:' : ''}</p>${top.map(t => `<button type="button" data-open-college="${escHtml(t.name)}">${escHtml(t.name)} <span>${t.n}</span></button>`).join('')}`;
}

// ── Student sorting and filters ────────────────────────────────────────────
// Class rank and extracurriculars are deliberately not sortable or searchable:
// they'd make it easy to look up one particular classmate.
const numOf = (g, k) => { const v = parseFloat(g[k]); return isNaN(v) ? null : v; };
const STUDENT_SORTS = {
  shared:   { label: 'Order shared', dir: 'desc', get: null },
  gpa:      { label: 'GPA',          dir: 'desc', get: g => numOf(g, 'gpa'), then: g => numOf(g, 'gpa_weighted') },
  weighted: { label: 'Weighted GPA', dir: 'desc', get: g => numOf(g, 'gpa_weighted') },
  sat:      { label: 'SAT',          dir: 'desc', get: g => numOf(g, 'sat') },
  act:      { label: 'ACT',          dir: 'desc', get: g => numOf(g, 'act') },
  major:    { label: 'Major',        dir: 'asc',  get: g => normMajor(g.major) || null },
  applied:  { label: 'Colleges applied to', dir: 'desc', get: g => g.colleges.length },
  yes:      { label: 'Acceptances', dir: 'desc', get: g => g.colleges.filter(c => c.decision === 'Accepted').length },
};
const STUDENT_FLAGS = {
  no:          { label: "Has a rejection",     test: g => g.colleges.some(c => c.decision === 'Rejected') },
  waitlist:    { label: 'Waitlisted',   test: g => g.colleges.some(c => c.decision === 'Waitlisted') },
  scholarship: { label: 'Scholarship',  test: g => g.colleges.some(c => c.scholarship === 'yes') },
  first:       { label: 'First-gen',    test: g => g.first_gen === 'yes' },
  sport:       { label: 'Recruited',    test: g => g.colleges.some(c => c.sport === 'yes') },
  sat:         { label: 'Has an SAT',   test: g => numOf(g, 'sat') !== null },
};
const stuFiltered = () => !!(stu.college || stu.flags.length || stu.q);
function studentsInView(rows) {
  let list = groupStudents(rows);
  const key = stu.college && canonKey(stu.college), q = stu.q.trim().toLowerCase();
  if (key) list = list.filter(g => g.colleges.some(c => !isNoCollege(c) && canonKey(c.college_name) === key));
  stu.flags.forEach(f => { list = list.filter(STUDENT_FLAGS[f].test); });
  if (q) list = list.filter(g => (g.major || '').toLowerCase().includes(q) || g.colleges.some(c => nameMatches(c.college_name, q)));
  const s = STUDENT_SORTS[stu.sort];
  if (s.get) {
    const sign = stu.dir === 'asc' ? 1 : -1;
    // Students without a value go last, whichever way it's sorted.
    const by = (a, b) => (a === null) - (b === null) || (a === null ? 0 : (a < b ? -1 : a > b ? 1 : 0) * sign);
    list = list.map((g, i) => ({ g, i, v: s.get(g), t: s.then ? s.then(g) : null })).sort((a, b) =>
      by(a.v, b.v) || by(a.t, b.t) || a.i - b.i).map(x => x.g);
  }
  return list;
}
function updateStudents(patch, opts) {
  Object.assign(stu, patch);
  entriesShown = ENTRIES_PAGE;
  writeUrlState(!(opts && opts.typing));
  renderEntries(viewRows());
  announceStudents();
}
let _stuTimer = 0;
function announceStudents() {
  clearTimeout(_stuTimer);
  _stuTimer = setTimeout(() => {
    const n = studentsInView(viewRows()).length;
    document.getElementById('entries-status').textContent = `${n} student${n !== 1 ? 's' : ''}${STUDENT_SORTS[stu.sort].get ? `, sorted by ${STUDENT_SORTS[stu.sort].label}, ${sortDirText()}` : ''}.`;
  }, 500);
}
const sortDirText = () => stu.sort === 'major' ? (stu.dir === 'asc' ? 'A to Z' : 'Z to A') : stu.dir === 'asc' ? 'lowest first' : 'highest first';
function syncStudentControls(rows) {
  document.getElementById('stu-sort').value = stu.sort;
  const dir = document.getElementById('stu-dir');
  dir.hidden = !STUDENT_SORTS[stu.sort].get;
  dir.textContent = sortDirText()[0].toUpperCase() + sortDirText().slice(1);
  const find = document.getElementById('stu-find');
  if (document.activeElement !== find) find.value = stu.q;
  const name = displayNamer(scatterData), cols = new Map();
  rows.filter(r => !isNoCollege(r)).forEach(r => { const k = canonKey(r.college_name); cols.set(k, { name: name(r.college_name), n: (cols.get(k) ? cols.get(k).n : 0) + 1 }); });
  const sel = document.getElementById('stu-college'), cur = stu.college && canonKey(stu.college);
  const list = [...cols.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  if (cur && !cols.has(cur)) list.unshift([cur, { name: prettyName(stu.college), n: 0 }]);
  sel.innerHTML = '<option value="">Any college</option>' + list.map(([k, c]) => `<option value="${escHtml(c.name)}"${k === cur ? ' selected' : ''}>${escHtml(c.name)} (${c.n})</option>`).join('');
  const groups = groupStudents(rows);
  document.getElementById('stu-flags').querySelectorAll('[data-flag]').forEach(b => {
    b.setAttribute('aria-pressed', stu.flags.includes(b.dataset.flag) ? 'true' : 'false');
    const n = groups.filter(STUDENT_FLAGS[b.dataset.flag].test).length;
    b.querySelector('.n').textContent = n;
    // A filter nobody in view matches would only empty the list, so it stays
    // on show (the option still exists) but can't be pressed.
    b.disabled = !n && !stu.flags.includes(b.dataset.flag);
  });
  document.getElementById('stu-clear').hidden = !stuFiltered();
}

// ── Student list ───────────────────────────────────────────────────────────
function groupStudents(rows) {
  const groups = [], seen = new Map();
  rows.forEach(r => {
    const k = studentKey(r);
    if (!seen.has(k)) { seen.set(k, groups.length); groups.push({ ...r, colleges: [] }); }
    groups[seen.get(k)].colleges.push(r);
  });
  return groups;
}
function renderEntries(rows) {
  const el = document.getElementById('entries'), head = document.getElementById('entries-heading');
  const more = document.getElementById('entries-more'), sub = document.getElementById('entries-sub');
  const groups = studentsInView(rows), total = groupStudents(rows).length;
  syncStudentControls(rows);
  head.textContent = slmFilter ? `${total} student${total !== 1 ? 's' : ''} in your range` : 'Every student';
  if (!groups.length) {
    sub.textContent = ''; more.hidden = true;
    const any = allData.some(r => r.grad_year == 2026);
    el.innerHTML = total
      ? '<div class="empty-state" role="listitem"><h3>No students match</h3><p>Nobody in this view fits those filters together.</p><button type="button" class="btn-quiet" data-action="stu-clear">Clear these filters</button></div>'
      : slmFilter
      ? '<div class="empty-state" role="listitem"><h3>No matches</h3><p>No submissions match these filters yet. Try a wider range or remove one.</p><button type="button" class="btn-quiet" data-action="slm-clear">Clear student filters</button></div>'
      : (any && activeCollegeFilter !== 'All')
      ? `<div class="empty-state" role="listitem"><h3>No ${escHtml(activeCollegeFilter)} submissions yet</h3><p>Nobody has reported a decision from this category so far. Other categories have results.</p><button type="button" class="btn-quiet" data-action="schools-all">Show all schools</button></div>`
      : '<div class="empty-state" role="listitem"><h3>No results yet for 2026</h3><p>Be the first from Live Oak to share your college decisions.</p><button type="button" class="btn-main" data-action="go-submit">Add your results</button></div>';
    return;
  }
  const shown = Math.min(entriesShown || ENTRIES_PAGE, groups.length);
  sub.textContent = `${groups.length !== total ? `${groups.length} of ${total} students` : `${total} student${total !== 1 ? 's' : ''}`}${shown < groups.length ? `, showing ${shown}` : ''}`;
  // Every API string is escaped and shown exactly as typed.
  const e = v => escHtml(v == null ? '' : v);
  const gpa2 = v => isNaN(parseFloat(v)) ? e(v) || '<i>–</i>' : parseFloat(v).toFixed(2);
  // Every row shows the value the list is sorted by.
  const sk = stu.sort, by = { weighted: 'Weighted', sat: 'SAT', act: 'ACT', applied: 'Applied to', yes: 'Acceptances' }[sk];
  el.innerHTML = groups.slice(0, shown).map((g, i) => {
    const real = g.colleges.filter(c => !isNoCollege(c)), yes = real.filter(c => c.decision === 'Accepted').length;
    const sortVal = { act: e(g.act) || '<i>–</i>' }[sk];
    const bits = [g.act ? `ACT ${e(g.act)}` : '', g.class_rank ? `Class rank ${e(g.class_rank)}` : '', g.essay_rating ? `Own essay rating ${e(g.essay_rating)}/5` : '', g.first_gen === 'yes' ? 'First-gen' : ''].filter(Boolean).map(x => `<span>${x}</span>`).join('');
    // Outcome first, sized by what the student actually has: one group per
    // answer they got (Accepted, Waitlisted, Rejected, Pending), each headed by
    // its count, flowing into as many columns as the list needs. A rejection
    // is set exactly like an acceptance; only its mark and heading differ.
    const kinds = [...DECISION_ORDER, ...new Set(g.colleges.map(c => c.decision || '').filter(d => !DECISION_ORDER.includes(d)))];
    const rank = c => kinds.indexOf(c.decision || '');
    const list = [...g.colleges].sort((a, b) => rank(a) - rank(b) || (b.enrolling === 'yes') - (a.enrolling === 'yes'));
    const li = c => {
      const extras = decisionExtras(c).filter(x => x !== 'Enrolling');
      const going = c.enrolling === 'yes', d = c.decision || '';
      return `<li class="${going ? 'is-going' : ''}" data-d="${e(d || 'none')}">${decisionIcon(d).outerHTML}<span class="e-c">${isNoCollege(c) ? `<span class="e-col-plain">${e(c.college_name)}</span>` : `<button type="button" class="e-col" data-open-college="${e(c.college_name)}">${e(c.college_name)}</button>`}<span class="sr-only">: ${e(DECISION_LABEL[d] || d || 'no decision')}</span>${going ? ' <b class="e-going">Enrolling</b>' : ''}${extras.length ? ` <small>${e(extras.join(' · '))}</small>` : ''}</span></li>`;
    };
    const grouped = kinds.map(d => [d, list.filter(c => (c.decision || '') === d)]).filter(x => x[1].length);
    // Only a profile with one outcome flows its list across columns: a second
    // column with no heading would read as a different outcome otherwise.
    const groupsHtml = grouped
      .map(([d, cs]) => `<div class="e-grp${cs.length > 7 && grouped.length === 1 ? ' is-long' : ''}" data-d="${e(d || 'none')}"><p class="e-gh"><b>${cs.length}</b> ${e((DECISION_LABEL[d] || d || 'no decision').toLowerCase())}</p><ul>${cs.map(li).join('')}</ul></div>`).join('');
    const count = sk === 'yes' ? `<b class="e-sortval">${yes} of ${real.length}</b> accepted` : sk === 'applied' ? `<b class="e-sortval">${g.colleges.length}</b> college${g.colleges.length !== 1 ? 's' : ''}` : `${real.length} college${real.length !== 1 ? 's' : ''}`;
    const label = `Student, GPA ${isNaN(parseFloat(g.gpa)) ? 'not given' : parseFloat(g.gpa).toFixed(2)}, ${real.length} college${real.length !== 1 ? 's' : ''}, ${yes} accepted`;
    const num = (k, l, v) => `<div class="e-num${k === 'gpa' ? ' e-gpa' : ''}${sk === k ? ' is-sorted' : ''}"><b>${v}</b><span class="e-l">${l}</span></div>`;
    const sat = g.sat || sk === 'sat' ? num('sat', 'SAT', e(g.sat) || '<i>–</i>') : '';
    return `<article class="entry-card" role="listitem" tabindex="-1" data-entry="${i}" aria-label="${e(label)}">
      <div class="e-who"><div class="e-nums">${num('gpa', 'GPA', gpa2(g.gpa))}${num('weighted', 'Weighted', g.gpa_weighted ? gpa2(g.gpa_weighted) : '<i>–</i>')}${sat}</div>
      <div class="e-major">${sk === 'act' ? `<p class="e-sortval">ACT <b>${sortVal}</b></p>` : ''}${g.major ? `<p class="e-major-v">${e(g.major)}</p>` : ''}<p class="e-of">${count}</p>${bits ? `<div class="e-bits">${bits}</div>` : ''}</div></div>
      <div class="e-main"><div class="e-list${list.length < 5 ? ' is-short' : ''}${grouped.length > 1 ? ' is-fixed' : ''}">${groupsHtml}</div>
      ${g.extracurriculars ? `<details class="entry-ecs"><summary>Extracurriculars</summary><p>${e(g.extracurriculars)}</p></details>` : ''}</div>
    </article>`;
  }).join('');
  more.hidden = shown >= groups.length;
  more.textContent = `Show ${Math.min(ENTRIES_PAGE, groups.length - shown)} more`;
}
function showMoreEntries() {
  const from = entriesShown;
  entriesShown += ENTRIES_PAGE;
  renderEntries(viewRows());
  const first = document.querySelector(`[data-entry="${from}"]`);
  if (first) first.focus({ preventScroll: true });
}

// ── Statistics ─────────────────────────────────────────────────────────────
// Organised around questions. Counts always show; a percentage or a filled
// bar appears only when enough different students are behind it (rateOk).
// Below the threshold a row says so in words instead of drawing an empty track.
const TOO_FEW = `<span class="bar-few">Too few students to chart</span>`;
const rowLabel = (label, attr) => `<div class="bar-label">${attr ? `<button type="button" ${attr}>${escHtml(label)}</button>` : escHtml(label)}</div>`;
const barRow = (label, pct, value, attr) => `<div class="bar-row">${rowLabel(label, attr)}<div class="bar-track${pct === null ? ' is-few' : ''}" aria-hidden="true">${pct === null ? TOO_FEW : `<div class="bar-fill" style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></div>`}</div><div class="bar-val">${value}</div></div>`;
// A bar split by outcome: its length is `scale` (0–1) of the track, its parts
// are [decision, count] in order. Shows the yes and the no together.
const splitRow = (label, parts, scale, value, attr, ci) => {
  const sum = parts.reduce((a, p) => a + p[1], 0);
  const range = ci && scale !== null ? `<b class="bar-ci" style="left:${(ci[0] * 100).toFixed(1)}%;width:${Math.max(.5, (ci[1] - ci[0]) * 100).toFixed(1)}%"></b>` : '';
  return `<div class="bar-row">${rowLabel(label, attr)}<div class="bar-track is-split${scale === null ? ' is-few' : ''}" aria-hidden="true">${scale === null ? TOO_FEW : `<div class="bar-split" style="width:${(Math.max(0, Math.min(1, scale)) * 100).toFixed(1)}%">${parts.filter(p => p[1]).map(([d, n]) => `<i class="b-${d}" style="width:${(n / sum * 100).toFixed(2)}%"></i>`).join('')}</div>${range}`}</div><div class="bar-val">${value}</div></div>`;
};
// Yes out of yes + no for a group of decisions, gated on the students behind it.
const rateRow = (label, rows) => { const t = tally(rows); return splitRow(label, [['Accepted', t.yes], ['Rejected', t.no]], rateOk(rows) ? 1 : null, rateText(rows), null, rateCi(rows)); };
// Long lists show their first 10; the rest are one tap away.
const capRows = (rows, noun) => rows.length <= 10 ? rows.join('') : rows.slice(0, 10).join('') + `<details class="stat-more"><summary>Show all ${rows.length} ${noun}</summary>${rows.slice(10).join('')}</details>`;
const statBlock = (title, body, note) => body ? `<div class="stat-block"><h4>${title}</h4>${note ? `<p class="scope-note">${note}</p>` : ''}${body}</div>` : '';
// A comparison needs at least two groups that can carry a percentage.
const compareNote = groups => groups.filter(rateOk).length < 2 ? `<p class="scope-note stat-thin">Not enough students yet to compare these as percentages (it takes ${MIN_RATE_N} different students in each group), so only counts are shown.</p>` : '';

// Builds the "for example" line in the statistics notice from the data on the
// page, so it can't go stale the way a hand-written example would.
function buildHardestRejectQuote(data) {
  const HI_GPA = 4.5;
  const rows = data.filter(r =>
    !isOpenAdmission(r) && parseFloat(r.gpa_weighted) >= HI_GPA &&
    (r.decision === 'Rejected' || r.decision === 'Waitlisted') && r.college_name);
  const seen = new Set(), names = [];
  rows.forEach(r => {
    const k = canonKey(r.college_name);
    if (seen.has(k)) return;
    seen.add(k); names.push(r.college_name);
  });
  if (!names.length) return null;
  const shown = names.slice(0, 5);
  const list = shown.length === 1 ? shown[0]
    : shown.slice(0, -1).join(', ') + ' and ' + shown[shown.length - 1];
  return shown.length === 1
    ? `For example: the one "no" from a student with a ${HI_GPA}+ weighted GPA is from ${list}. It's not a sign the GPA didn't work, just that it's a hard school.`
    : `For example: most of the "no"s from students with a ${HI_GPA}+ weighted GPA are from ${list}. It's not a sign the GPA didn't work, just that those are hard schools.`;
}

const DEST_ORDER = ['Community college', 'CSU', 'UC', 'Private 4-year', 'Public (out of state)', 'Trade school'];
function destOf(r) {
  const n = r.college_name || '';
  if (r.school_type === 'Trade') return 'Trade school';
  if (isOpenAdmission(r)) return 'Community college';
  if (UC_RE.test(n)) return 'UC';
  if (CSU_RE.test(n)) return 'CSU';
  if (isPublic(n)) return 'Public (out of state)';
  return 'Private 4-year';
}
const CA_PRIVATE_RE = /stanford|santa clara|chapman|university of san diego|usd\b|simpson|pepperdine|usc|occidental|pomona|claremont|harvey mudd|scripps|pitzer|loyola marymount|saint mary|university of the pacific|whittier|redlands|la verne|menlo|dominican/i;
const isInState = r => {
  const n = r.college_name || '';
  return UC_RE.test(n) || CSU_RE.test(n) || isOpenAdmission(r) || CA_PRIVATE_RE.test(n);
};
const openAttr = n => `data-open-college="${escHtml(n)}"`;
const share = (n, total) => total >= MIN_RATE_N ? `${fmtN(n)} (${Math.round(n / total * 100)}%)` : String(n);

// Plain-words shares for Statistics ("About 6 in 10"), with exact counts under five.
function inTen(n, t) {
  if (t < MIN_RATE_N) return `${n} of ${t}`;
  if (n === t) return 'All';
  const k = Math.round(n / t * 10);
  return k === 5 ? 'About half' : k === 10 ? 'Nearly all' : k === 0 ? 'Very few' : `About ${k} in 10`;
}
// "1 of 1 is", "2 of 3 are", "About half are".
const areOf = (n, t) => `${inTen(n, t)} ${t < MIN_RATE_N && n === 1 ? 'is' : 'are'}`;
// Each Statistics question opens with its answer in plain words; the figures
// under it are the evidence. Only findings that hold up are said in words.
let _leads = {};
function renderFacts(allRows) {
  const data = allRows.filter(r => !isNoCollege(r));
  _leads = {};
  if (!data.length) return;
  const uniq = rows => new Set(rows.map(studentKey)).size;
  const going = data.filter(r => r.enrolling === 'yes');
  // A sentence about enrollment only once five students say where they're going:
  // with fewer, a headline would describe (and nearly point at) one person.
  if (uniq(going) >= MIN_RATE_N) {
    const by = DEST_ORDER.map(d => [d, uniq(going.filter(r => destOf(r) === d))]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
    const t = by.reduce((s, x) => s + x[1], 0), [top, n] = by[0];
    const noun = { 'Community college': 'community college', CSU: 'a CSU', UC: 'a UC', 'Private 4-year': 'a private college', 'Public (out of state)': 'a public college in another state', 'Trade school': 'a trade school' };
    const placed = going.filter(r => destOf(r) !== 'Trade school'), home = uniq(placed.filter(isInState)), all = uniq(placed);
    _leads.enrolling = `Of the ${t} student${t !== 1 ? 's' : ''} who said where they're enrolling, ${n} ${n === 1 ? 'is' : 'are'} going to ${noun[top]}${all ? ` and ${home}${all < t ? ` of the ${all} going to a college` : ''} ${home === 1 ? 'is' : 'are'} staying in California` : ''}.`;
  }
  const majors = new Map(), seen = new Set();
  data.forEach(r => {
    const k = studentKey(r), m = normMajor(r.major);
    if (seen.has(k)) return;
    seen.add(k);
    if (m) { const g = majors.get(m) || { n: 0, label: r.major.trim() }; g.n++; majors.set(m, g); }
  });
  const top = [...majors.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  // "Most common" only when it clearly is: 3+ students and ahead of the next.
  if (top[0] && top[0].n >= 3 && (!top[1] || top[0].n > top[1].n)) _leads.study = `The most common major is ${escHtml(top[0].label)}.`;
}

function renderStatsInline(allRows) {
  const quote = buildHardestRejectQuote(scatterData);
  const qEl = document.getElementById('stats-disclaimer-quote');
  qEl.textContent = quote || '';
  qEl.hidden = !quote;

  const data = allRows.filter(r => !isNoCollege(r));
  const el = document.getElementById('stats-inline');
  const section = document.getElementById('stats-section');
  section.hidden = false;
  if (!data.length) { el.innerHTML = ''; document.getElementById('stats-scope-note').textContent = ''; document.getElementById('stats-heading').textContent = 'At a glance'; return; }
  const scope = activeCollegeFilter === 'All' ? 'all schools' : categoryLabel(activeCollegeFilter);
  document.getElementById('stats-heading').textContent = activeCollegeFilter === 'All' ? 'At a glance' : `At a glance: ${scope}`;
  const students = nStudents(data);
  document.getElementById('stats-scope-note').textContent =
    `Based on ${fmtN(students)} student${students !== 1 ? 's' : ''} and ${fmtN(data.length)} application${data.length !== 1 ? 's' : ''}${slmFilter ? ` matching ${slmParts().map(p => p.text).join(', ')}` : ''}. Percentages appear only when at least ${MIN_RATE_N} different students are behind them, so one student with many applications can't make a trend. Under ${WIDE_N} students a figure can swing a lot by luck, so a "could be" range shows how far.`;

  const name = displayNamer(data);
  const isYes = r => r.decision === 'Accepted';
  const decided = r => r.decision === 'Accepted' || r.decision === 'Rejected';
  const fourYear = data.filter(isFourYear);
  const pctOf = (n, total) => total >= MIN_RATE_N ? `${n} (${Math.round(n / total * 100)}%)` : String(n);
  const barOf = (n, total) => total >= MIN_RATE_N ? n / total * 100 : null;

  // 1. Enrolment: only students who said where they're going. No fallback to
  // acceptances under this heading; those are the next question.
  const enrolled = data.filter(r => r.enrolling === 'yes');
  const enrollN = nStudents(enrolled);
  const byDest = DEST_ORDER.map(d => ({ d, n: nStudents(enrolled.filter(r => destOf(r) === d)) })).filter(x => x.n).sort((a, b) => b.n - a.n);
  const placed = enrolled.filter(r => destOf(r) !== 'Trade school');
  const inN = nStudents(placed.filter(isInState)), outN = nStudents(placed.filter(r => !isInState(r)));
  const tradeN = nStudents(enrolled.filter(r => destOf(r) === 'Trade school'));
  const apps = new Map();
  data.forEach(r => {
    const k = canonKey(r.college_name);
    const a = apps.get(k) || { name: name(r.college_name), rows: [] };
    a.rows.push(r);
    apps.set(k, a);
  });
  [...apps.values()].forEach(a => { a.n = nStudents(a.rows); a.enr = nStudents(a.rows.filter(r => r.enrolling === 'yes')); });
  const enrollList = [...apps.values()].filter(a => a.enr > 1).sort((a, b) => b.enr - a.enr || a.name.localeCompare(b.name));
  const enrolling = !enrollN ? '<p class="scope-note">Nobody in this view has said where they\'re enrolling yet.</p>' :
    statBlock('Kind of school', byDest.map(x => barRow(TYPE_NAMES[x.d], barOf(x.n, enrollN), pctOf(x.n, enrollN))).join(''), `${enrollN} of ${students} student${students !== 1 ? 's' : ''} said where they're enrolling.`) +
    statBlock('In or out of California', inN + outN ? barRow('In California', barOf(inN, inN + outN), pctOf(inN, inN + outN)) + barRow('Out of state', barOf(outN, inN + outN), pctOf(outN, inN + outN)) : '',
      inN + outN && tradeN ? `${fmtN(inN + outN)} students. ${tradeN} going to a trade school aren't counted, since their location isn't known.` : '') +
    // Same scale as "Kind of school": share of the students who said where
    // they're enrolling, not of the biggest bar.
    statBlock('Colleges with more than one student enrolling', capRows(enrollList.map(a => barRow(a.name, barOf(a.enr, enrollN), pctOf(a.enr, enrollN), openAttr(a.name))), 'colleges'), `Out of the ${enrollN} students who said where they're enrolling.`);

  // 2. Admission, counted in students: of the students who applied to a kind
  // of school, how many got into at least one.
  // Open-admission kinds (everyone gets in) would only ever read 100%.
  const openKinds = DEST_ORDER.filter(d => openCollege(data.filter(r => destOf(r) === d)));
  const gotIn = DEST_ORDER.filter(d => !openKinds.includes(d)).map(d => {
    const applied = data.filter(r => destOf(r) === d), ap = nStudents(applied), yes = nStudents(applied.filter(isYes));
    const ci = ciOf(yes, ap, ap);
    return ap ? splitRow(TYPE_NAMES[d], [['Accepted', yes], ['rest', ap - yes]], ap >= MIN_RATE_N ? 1 : null, `${yes} of ${ap} student${ap !== 1 ? 's' : ''}${ap >= MIN_RATE_N ? ` (${Math.round(yes / ap * 100)}%)` : ''}${ci ? `<span class="n bar-ci-t">${ciText(ci)}</span>` : ''}`, null, ci) : '';
  }).join('');
  const plural = { 'Community college': 'community colleges', 'Trade school': 'trade schools' };
  const openNote = openKinds.length ? ` ${openKinds.map(d => plural[d] || TYPE_NAMES[d] + 's').join(' and ').replace(/^./, c => c.toUpperCase())} admit everyone who applies, so they're left out.` : '';
  const admission = statBlock('Got into at least one', gotIn, 'Out of the students who applied to that kind of school. A student can count in more than one row.' + openNote);

  // 3. Where students applied: colleges two or more students applied to.
  const top = [...apps.values()].filter(a => a.n >= 2).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, 30);
  const appliedLead = top[0] && top[0].n >= MIN_RATE_N && (!top[1] || top[0].n > top[1].n)
    ? `More students applied to ${escHtml(top[0].name)} than anywhere else: ${fmtN(top[0].n)}.` : '';
  const applied = statBlock('Most applied to', capRows(top.map(a => { const yes = nStudents(a.rows.filter(r => r.decision === 'Accepted')), no = nStudents(a.rows.filter(r => r.decision === 'Rejected')); return splitRow(a.name, [['Accepted', yes], ['Rejected', no], ['rest', a.n - yes - no]], a.n / top[0].n, `${a.n} applied <span class="n">${openCollege(a.rows) ? 'open admission' : `${yes} yes · ${no} no`}</span>`, openAttr(a.name)); }), 'colleges'), 'Colleges at least two students applied to, counted in students. Green is yes, red is no; the plain part is waitlisted or still pending.');

  // 4. Grades of admitted students, one mark per student. A box (middle half
  // and median) only from 10 students; below that, the marks themselves.
  const dom = axisDomain('uw'), pos = v => Math.max(0, Math.min(100, (v - dom.min) / (dom.max - dom.min) * 100));
  const q = (arr, p) => { const a = [...arr].sort((x, y) => x - y); return a[Math.floor((a.length - 1) * p)]; };
  const gpaOf = rows => { const seen = new Map(); rows.forEach(r => { const v = parseFloat(r.gpa); if (!isNaN(v)) seen.set(studentKey(r), v); }); return [...seen.values()]; };
  const admitted = DEST_ORDER.map(d => ({ d, g: gpaOf(data.filter(r => isYes(r) && destOf(r) === d)) })).filter(x => x.g.length);
  // The lead names the kind of school with the most admitted students, and
  // only once there are enough of them for a middle half to mean something.
  const big = [...admitted].sort((a, b) => b.g.length - a.g.length)[0];
  const gradesLead = big && big.g.length >= 10 && big.d !== 'Community college'
    ? `The middle half of students admitted to ${{ CSU: 'a CSU', UC: 'a UC', 'Private 4-year': 'a private college', 'Public (out of state)': 'an out-of-state public college', 'Trade school': 'a trade school' }[big.d]} had unweighted GPAs from ${q(big.g, .25).toFixed(2)} to ${q(big.g, .75).toFixed(2)}.` : '';
  const grades = admitted.map(({ d, g }) => {
    const box = g.length >= 10;
    const lo = q(g, .25), mid = q(g, .5), hi = q(g, .75);
    const marks = box ? `<i style="left:${pos(lo)}%;width:${Math.max(1, pos(hi) - pos(lo))}%"></i><u style="left:${pos(mid)}%"></u>` : g.map(v => `<s style="left:${pos(v)}%"></s>`).join('');
    const val = box ? `${lo.toFixed(2)}–${hi.toFixed(2)}` : g.length === 1 ? `${g[0].toFixed(2)} <span class="n">1 student</span>` : `${Math.min(...g).toFixed(2)}–${Math.max(...g).toFixed(2)} <span class="n">${g.length} students</span>`;
    return `<div class="bar-row"><div class="bar-label">${TYPE_NAMES[d]}</div><div class="bar-track is-scale" aria-hidden="true">${marks}</div><div class="bar-val">${val}</div></div>`;
  }).join('');
  const profile = statBlock('Unweighted GPA of admitted students', grades, `One mark per student, on a ${METRICS.uw.fmt(dom.min)} to ${METRICS.uw.fmt(dom.max)} scale. From 10 students the bar shows the middle half and the line the median.`);

  // 5. Outcomes by group. Each group holds different colleges, so the notes
  // say these aren't odds.
  const bandDefs = [['Under 2.5', 0, 2.5], ['2.5 to 3.0', 2.5, 3], ['3.0 to 3.5', 3, 3.5], ['3.5 to 4.0', 3.5, 4.01]];
  const bandRows = bandDefs.map(([label, lo, hi]) => [label, fourYear.filter(r => { const g = parseFloat(r.gpa); return decided(r) && g >= lo && g < hi; })]).filter(([, rows]) => rows.length);
  const roundRows = [['Early (EA or ED)', ['EA', 'ED']], ['Regular (RD)', ['RD']]].map(([label, types]) => [label, fourYear.filter(r => decided(r) && types.includes(r.decision_type))]).filter(([, rows]) => rows.length);
  const noRound = fourYear.filter(r => decided(r) && !['EA', 'ED', 'RD'].includes(r.decision_type)).length;
  // What each rate block leaves out, said in the same words as everywhere else.
  const inBands = fourYear.filter(r => { const g = parseFloat(r.gpa); return g >= bandDefs[0][1] && g < bandDefs[bandDefs.length - 1][2]; });
  const leftOut = rows => { const x = openText(tally(rows)); return x ? ` Not counted: ${x}.` : ''; };
  const scholRows = DEST_ORDER.filter(d => d !== 'Community college').map(d => [TYPE_NAMES[d], data.filter(r => isYes(r) && destOf(r) === d)]).filter(([, rows]) => rows.length);
  const scholRow = (label, rows) => { const n = rows.filter(r => r.scholarship === 'yes').length; return barRow(label, rateOk(rows) ? n / rows.length * 100 : null, `${n} of ${rows.length}${rateOk(rows) ? ` (${Math.round(n / rows.length * 100)}%)` : ''} <span class="n">${fromWho(rows)}</span>`); };
  const outcomes =
    statBlock('Four-year admissions by unweighted GPA', bandRows.map(([l, r]) => rateRow(l, r)).join('') + compareNote(bandRows.map(x => x[1])), `Admitted, ${RATE_BASIS}.${leftOut(inBands)} Each band holds different students applying to different colleges, so a difference between bands isn't evidence about GPA itself. Don't read the bands as odds.`) +
    statBlock('Early or regular (four-year colleges)', roundRows.map(([l, r]) => rateRow(l, r)).join('') + compareNote(roundRows.map(x => x[1])), `Admitted, ${RATE_BASIS}.${leftOut(fourYear.filter(r => ['EA', 'ED', 'RD'].includes(r.decision_type)))} Early and regular applications went to different colleges, so these can't be compared as odds.` + (noRound ? ` ${fmtN(noRound)} decision${noRound !== 1 ? 's' : ''} with no round given ${noRound !== 1 ? 'are' : 'is'} left out.` : '')) +
    statBlock('Acceptances that came with a scholarship', scholRows.map(([l, r]) => scholRow(l, r)).join(''), 'Counted in acceptances. Community colleges aren\'t included.');

  // 6. Majors, counted once per student.
  const majors = new Map(), seen = new Set();
  data.forEach(r => {
    const k = studentKey(r), m = normMajor(r.major);
    if (seen.has(k)) return;
    seen.add(k);
    if (m) { const g = majors.get(m) || { n: 0, label: r.major.trim() }; g.n++; majors.set(m, g); }
  });
  const topMajors = [...majors.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, 8);
  const study = statBlock('Intended majors', topMajors.map(m => barRow(m.label, m.n / topMajors[0].n * 100, m.n, `data-major="${escHtml(normMajor(m.label))}" aria-label="Show only ${escHtml(m.label)}"`)).join(''), 'Students, counted once each. Pick a major to see only those students.');

  el.innerHTML = [
    ['Where are students enrolling?', enrolling, _leads.enrolling],
    ['Where did students get in?', admission + applied, appliedLead],
    ['What grades did admitted students have?', profile, gradesLead],
    ['How did outcomes differ?', outcomes, 'Each group applied to different colleges, so these are descriptions, not odds.'],
    ['What do they plan to study?', study, _leads.study],
  ].map(([t, html, lead]) =>
    `<section class="stat-group"><div class="stat-side"><h3 class="stat-q">${t}</h3>${lead ? `<p class="stat-lead">${lead}</p>` : ''}</div><div class="stat-panel">${html || '<p class="scope-note">Not enough data in this view yet.</p>'}</div></section>`).join('');
}
// ── College autocomplete ───────────────────────────────────────────────────
// One suggestion per college, using the same key as the chart and the
// duplicate check: a submitted "SJSU" isn't offered beside "San Jose State".
function getKnownColleges() {
  const byKey = new Map();
  [...ALL_COLLEGES, ...allData.map(r => r.college_name).filter(Boolean)].forEach(c => {
    const k = canonKey(c) || c.toLowerCase();
    if (!byKey.has(k)) byKey.set(k, c);
  });
  return [...byKey.values()].sort();
}
function addCollege(name='', decision='', decisionType='', schoolType='University', enrolling='', scholarship='', sport='') {
  const id = collegeCount++;
  const div = document.createElement('div');
  div.id = `cr-${id}`;
  div.className = 'college-row';
  const opt = (v, cur, label) => `<option value="${v}"${v === cur ? ' selected' : ''}>${label}</option>`;
  const box = (key, on, label) => `<label class="college-check"><input type="checkbox" id="${key}-${id}"${on === 'yes' ? ' checked' : ''}> ${label}</label>`;
  const extras = schoolType !== 'University' || [enrolling, scholarship, sport].includes('yes');
  div.innerHTML = `
    <div class="college-card-head">
      <h3 class="college-num"></h3>
      <button type="button" class="college-row-remove" onclick="removeCollege('cr-${id}')">Remove</button>
    </div>
    <div class="college-row-name">
      <label for="cn-${id}">College name</label>
      <input type="text" id="cn-${id}" value="${escHtml(name)}" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="next"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="sug-${id}"
        oninput="showSuggestions('cn-${id}')" onkeydown="suggestionKey(event)" onblur="setTimeout(()=>hideSuggestions('cn-${id}'),350)">
      <div class="sug-drop" id="sug-${id}" role="listbox" aria-label="Matching colleges" data-for="cn-${id}"></div>
    </div>
    <div class="college-row-decision">
      <label for="cd-${id}">Decision</label>
      <select id="cd-${id}">
        <option value="" disabled${decision ? '' : ' selected'}>Choose a decision</option>
        ${DECISIONS.map(d => `<option${d === decision ? ' selected' : ''}>${d}</option>`).join('')}
      </select>
    </div>
    <div class="college-row-decision">
      <label for="cat-${id}">Application round</label>
      <select id="cat-${id}">${opt('', decisionType, 'Not sure')}${opt('RD', decisionType, 'Regular Decision')}${opt('EA', decisionType, 'Early Action')}${opt('ED', decisionType, 'Early Decision')}${opt('Rolling', decisionType, 'Rolling')}</select>
    </div>
    <details class="college-more"${extras ? ' open' : ''}>
      <summary>Optional details<span class="college-more-hint"></span></summary>
      <div class="college-more-in">
        <label for="st-${id}">School type</label>
        <select id="st-${id}">${opt('University', schoolType, '4-year university')}${opt('Community', schoolType, 'Community college')}${opt('Trade', schoolType, 'Trade / vocational school')}</select>
        ${box('en', enrolling, 'Enrolling here')}${box('sc', scholarship, 'Got scholarship')}${box('sp', sport, 'Sports recruitment')}
      </div>
    </details>`;
  document.getElementById('college-inputs').appendChild(div);
  renumberColleges();
}
// "+ Add another college": the new card's name field gets focus and is
// scrolled clear of the phone tab bar, so typing can start right away.
function addCollegeAndFocus() {
  addCollege();
  const input = document.querySelector('#college-inputs .college-row:last-child input[id^="cn-"]');
  if (!input) return;
  input.focus({ preventScroll: true });
  input.scrollIntoView({ block: 'center', behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
}
function removeCollege(id) {
  const el = document.getElementById(id);
  el.style.cssText = 'opacity:0;transform:translateX(8px);transition:opacity .15s,transform .15s;';
  setTimeout(() => { el.remove(); renumberColleges(); }, 150);
}
function showSuggestions(inputId) {
  const input = document.getElementById(inputId);
  const sug = document.getElementById(inputId.replace('cn-','sug-'));
  const val = input.value.toLowerCase().trim();
  const matches = val ? getKnownColleges().filter(c => nameMatches(c, val)).slice(0, 7) : [];
  if (!matches.length) { hideSuggestions(inputId); return; }
  sug.innerHTML = matches.map((c, i) =>
    `<div class="sug-item" role="option" id="${sug.id}-${i}" aria-selected="false" data-val="${escHtml(c)}" onmousedown="pickSuggestion(event, this)">${escHtml(c)}</div>`
  ).join('');
  sug.style.display = 'block';
  input.setAttribute('aria-expanded', 'true');
  input.removeAttribute('aria-activedescendant');
}
function selectSuggestion(inputId, val) { document.getElementById(inputId).value=val; hideSuggestions(inputId); }
function hideSuggestions(inputId) {
  const s = document.getElementById(inputId.replace('cn-','sug-')), input = document.getElementById(inputId);
  if (s) s.style.display = 'none';
  if (input) { input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); }
}
// One handler for both autocompletes (colleges and major): a list's data-for
// names its input. Mouse picks with mousedown so the input doesn't blur first.
function pickSuggestion(e, opt) {
  e.preventDefault();
  const input = document.getElementById(opt.parentNode.dataset.for);
  input.value = opt.dataset.val;
  if (input.id === 'f-major') hideMajorSuggestions(); else hideSuggestions(input.id);
  input.dispatchEvent(new Event('change', { bubbles: true }));
}
// Arrow keys move through the open list, Enter picks, Escape closes.
function suggestionKey(e) {
  const input = e.target, list = document.getElementById(input.getAttribute('aria-controls'));
  const opts = list && list.style.display === 'block' ? [...list.querySelectorAll('[role="option"]')] : [];
  if (!opts.length) return;
  let i = opts.findIndex(o => o.getAttribute('aria-selected') === 'true');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    i = e.key === 'ArrowDown' ? (i + 1) % opts.length : (i <= 0 ? opts.length - 1 : i - 1);
    opts.forEach((o, k) => o.setAttribute('aria-selected', k === i ? 'true' : 'false'));
    input.setAttribute('aria-activedescendant', opts[i].id);
    opts[i].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && i >= 0) {
    pickSuggestion(e, opts[i]);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    if (input.id === 'f-major') hideMajorSuggestions(); else hideSuggestions(input.id);
  }
}

// ── Major autocomplete ─────────────────────────────────────────────────────
function showMajorSuggestions() {
  const input = document.getElementById('f-major');
  const sug = document.getElementById('major-sug');
  const val = input.value.toLowerCase().trim();
  const matches = val ? ALL_MAJORS.filter(m => m.toLowerCase().includes(val)).slice(0, 7) : [];
  if (!matches.length) { hideMajorSuggestions(); return; }
  sug.innerHTML = matches.map((m, i) =>
    `<div class="sug-item" role="option" id="major-sug-${i}" aria-selected="false" data-val="${escHtml(m)}" onmousedown="pickSuggestion(event, this)">${escHtml(m)}</div>`
  ).join('');
  sug.style.display = 'block';
  input.setAttribute('aria-expanded', 'true');
  input.removeAttribute('aria-activedescendant');
}
function hideMajorSuggestions() {
  document.getElementById('major-sug').style.display='none';
  const input = document.getElementById('f-major');
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}

// ── College cards: numbers, progress, optional-details summary ────────────
function renumberColleges() {
  document.querySelectorAll('#college-inputs .college-row').forEach((row, i) => {
    row.querySelector('.college-num').textContent = `College ${i + 1}`;
    row.querySelector('.college-row-remove').setAttribute('aria-label', `Remove college ${i + 1}`);
    syncCollegeRow(row);
  });
  updateAppsProgress();
}
// "6 of 9 entered", counting cards with a college name. Saving a partial list
// is fine; the line says so.
function updateAppsProgress() {
  const el = document.getElementById('apps-progress');
  if (!el) return;
  // Distinct colleges, by the same key as the chart: "SJSU" and "San Jose
  // State" are one college, so they don't make a list look complete.
  const names = [...document.querySelectorAll('#college-inputs .college-row-name input')].map(i => i.value.trim()).filter(Boolean);
  const named = new Set(names.map(n => canonKey(n) || n.toLowerCase())).size, twice = names.length - named;
  const total = parseInt(document.getElementById('f-apps').value);
  const dup = twice ? ` ${twice === 1 ? 'One college is' : `${twice} colleges are`} listed twice.` : '';
  const msg = !(total >= 1 && total <= 60) ? (twice ? dup.trim() : '')
    : named === total ? `All ${total} entered.${dup}`
    : named > total ? `${named} entered, more than the ${total} you applied to.${dup}`
    : `${named} of ${total} entered.${dup || ' You can submit now and add the rest when decisions arrive.'}`;
  if (el.textContent !== msg) el.textContent = msg;
}
// What's set under "Optional details", so a closed section still shows it.
// A community college picked by name is marked as one unless changed by hand.
function syncCollegeRow(row, changed) {
  const id = row.id.slice(3), st = document.getElementById(`st-${id}`), name = document.getElementById(`cn-${id}`).value;
  if (changed && changed.id === `cn-${id}` && !st.dataset.touched && JUCO_RE.test(name)) st.value = 'Community';
  if (changed && changed.id === `st-${id}`) st.dataset.touched = '1';
  const parts = [st.value !== 'University' ? st.selectedOptions[0].textContent : '',
    ...[['en', 'enrolling'], ['sc', 'scholarship'], ['sp', 'recruited']].filter(([k]) => document.getElementById(`${k}-${id}`).checked).map(([, l]) => l)].filter(Boolean);
  row.querySelector('.college-more-hint').textContent = parts.length ? `: ${parts.join(', ')}` : '';
}

// ── Form errors: one summary at the top, each message under its field ─────
function clearFormErrors() {
  document.querySelectorAll('#page-submit .field-err').forEach(clearFieldError);
  const box = document.getElementById('form-errors');
  box.hidden = true; box.innerHTML = '';
}
function clearFieldError(p) {
  const field = document.getElementById(p.id.replace(/-err$/, ''));
  if (field) {
    field.removeAttribute('aria-invalid');
    const rest = (field.getAttribute('aria-describedby') || '').split(' ').filter(t => t && t !== p.id).join(' ');
    rest ? field.setAttribute('aria-describedby', rest) : field.removeAttribute('aria-describedby');
  }
  p.remove();
}
function showFormErrors(errs) {
  clearFormErrors();
  // A folded college with a problem opens, so its message has somewhere to show.
  errs.forEach(e => { const f = e.id && document.getElementById(e.id), row = f && f.closest('.college-row'); if (row) openRowEdit(row, false); });
  errs.filter(e => e.id).forEach(({ id, msg }) => {
    const field = document.getElementById(id);
    const p = document.createElement('p');
    p.className = 'field-err'; p.id = id + '-err'; p.textContent = msg;
    if (field.type === 'checkbox') field.closest('label').after(p);
    else (field.closest('.college-row-name, .college-row-decision, .apps-total, .form-group') || field.parentNode).appendChild(p);
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), p.id].filter(Boolean).join(' '));
  });
  const box = document.getElementById('form-errors');
  box.innerHTML = `<h2>${errs.length === 1 ? 'Fix this to submit' : `Fix these ${errs.length} things to submit`}</h2><ul>${errs.map(e =>
    `<li>${e.id ? `<a href="#${e.id}" data-field="${e.id}">${escHtml(e.msg)}</a>` : escHtml(e.msg)}</li>`).join('')}</ul>`;
  box.hidden = false;
  box.focus();
}
// A draft survives moving between pages during the visit (looking a college
// up mid-list used to wipe the form). Only a successful save, a delete or a
// reload starts it over; closing the tab with unsaved changes asks first.
let _formDirty = false;
function openSubmitPage() {
  document.getElementById('draft-note').hidden = !_formDirty;
  if (!_formDirty) loadExistingSubmission().then(offerDraft);
}
function showSavedNote(rows, total) {
  const n = rows.length, pending = rows.filter(r => r.decision === 'Pending').length;
  document.getElementById('saved-note-text').textContent =
    `Saved: ${total ? `${n} of ${total}` : n} college${(total || n) !== 1 ? 's' : ''}${pending ? `, ${pending} still pending` : ''}.` +
    (total && n < total ? ' Add the rest when decisions arrive.' : pending ? ' Update them when decisions arrive.' : '');
  document.getElementById('saved-note').hidden = false;
  clearDraft();
}
function bindFormUi() {
  ['input', 'change'].forEach(t => document.getElementById('page-submit').addEventListener(t, () => { _formDirty = true; saveDraftSoon(); }));
  initComposer();
  window.addEventListener('beforeunload', e => { if (_formDirty) { e.preventDefault(); e.returnValue = ''; } });
  const inputs = document.getElementById('college-inputs');
  inputs.addEventListener('input', e => { if (e.target.id.startsWith('cn-')) updateAppsProgress(); });
  inputs.addEventListener('change', e => { const row = e.target.closest('.college-row'); if (row) syncCollegeRow(row, e.target); });
  // Fixing a field clears its message; the summary stays until the next try.
  ['input', 'change'].forEach(t => document.getElementById('page-submit').addEventListener(t, e => {
    const p = e.target.id && document.getElementById(e.target.id + '-err');
    if (p && e.target.getAttribute('aria-invalid') === 'true') clearFieldError(p);
  }));
  document.getElementById('form-errors').addEventListener('click', e => {
    const a = e.target.closest('[data-field]');
    if (!a) return;
    e.preventDefault();
    const field = document.getElementById(a.dataset.field);
    const row = field.closest('.college-row');
    if (row) openRowEdit(row, false);
    const more = field.closest('details');
    if (more) more.open = true;
    field.scrollIntoView({ block: 'center', behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
    field.focus({ preventScroll: true });
  });
}

// ── College composer ───────────────────────────────────────────────────────
// A faster way in: one line to type a college, pick its decision and add it,
// over a growing list where each finished college folds to a single line.
// The list is still the form's own college rows (made by addCollege and read
// by submitForm, both unchanged), so what gets saved is exactly what the rows
// say; the composer only fills them in and folds them away.
const CMP_KEYS = { a: 'Accepted', w: 'Waitlisted', r: 'Rejected', p: 'Pending', 1: 'Accepted', 2: 'Waitlisted', 3: 'Rejected', 4: 'Pending' };
const rowName = row => row.querySelector('input[id^="cn-"]').value.trim();
const rowField = (row, k) => document.getElementById(`${k}-${row.id.slice(3)}`);
function initComposer() {
  const host = document.querySelector('#page-submit .form-colleges');
  if (!host || document.getElementById('composer')) return;
  const box = document.createElement('div');
  box.className = 'composer'; box.id = 'composer';
  box.innerHTML = `
    <div class="cmp-name"><label for="cmp-name">College</label>
      <input id="cmp-name" type="text" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="Start typing, like SJSU or UC Davis"
        role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="cmp-sug" aria-describedby="cmp-help">
      <div class="cmp-sug" id="cmp-sug" role="listbox" aria-label="Matching colleges" hidden></div></div>
    <fieldset class="cmp-dec"><legend>Decision</legend><div class="cmp-dec-opts">${DECISION_ORDER.map((d, i) => `<label class="cmp-opt" data-d="${d}"><input type="radio" name="cmp-dec" value="${d}">${decisionIcon(d).outerHTML}<span>${DECISION_LABEL[d]}</span><kbd aria-hidden="true">${i + 1}</kbd></label>`).join('')}</div></fieldset>
    <div class="cmp-round"><label for="cmp-round">Round</label><select id="cmp-round"><option value="">Not sure</option><option value="RD">Regular</option><option value="EA">Early action</option><option value="ED">Early decision</option><option value="Rolling">Rolling</option></select></div>
    <details class="cmp-more" id="cmp-more"><summary>More about this college <span>(optional)</span></summary>
      <div class="cmp-flags">${[['en', 'Enrolling here'], ['sc', 'Got a scholarship'], ['sp', 'Recruited athlete']].map(([k, l]) => `<label class="cmp-flag"><input type="checkbox" data-flag="${k}">${l}</label>`).join('')}</div>
      <p class="cmp-flags-note">Shown with your entry, like the rest of it. In a class this size a recruited-athlete flag can point to you, so leave out anything you'd rather keep private.</p></details>
    <button type="button" class="btn-main cmp-add" id="cmp-add">Add college</button>
    <p class="cmp-help" id="cmp-help">Enter picks a college, then 1–4 picks the decision and Enter adds it.</p>
    <p class="cmp-msg" id="cmp-msg" role="status" aria-live="polite"></p>`;
  const list = document.getElementById('college-inputs');
  list.before(box);
  const tally = document.createElement('p');
  tally.className = 'cmp-tally'; tally.id = 'cmp-tally';
  list.before(tally);
  host.classList.add('has-composer');
  // "How many did you apply to?" is about the whole list, so it follows it
  // rather than standing between the student and their first college.
  const apps = host.querySelector('.apps-total'), addRow = host.querySelector('.form-add-row');
  if (apps && addRow) addRow.before(apps);
  const name = box.querySelector('#cmp-name'), sug = box.querySelector('#cmp-sug');
  let opts = [], at = -1;
  const showSug = () => {
    const q = name.value.toLowerCase().trim();
    opts = q ? composerColleges().map(c => ({ c, s: c.toLowerCase().startsWith(q) ? 0 : c.toLowerCase().includes(q) ? 1 : nameMatches(c, q) ? 2 : 9 })).filter(o => o.s < 9).sort((a, b) => a.s - b.s || a.c.length - b.c.length).slice(0, 7).map(o => o.c) : [];
    at = -1;
    sug.innerHTML = opts.map((c, i) => `<div class="cmp-opt-s" role="option" id="cmp-sug-${i}" aria-selected="false" data-i="${i}">${escHtml(c)}${canonKey(q).length >= 3 && canonKey(c) === canonKey(q) && !c.toLowerCase().includes(q) ? `<small>matches “${escHtml(name.value.trim())}”</small>` : ''}</div>`).join('');
    sug.hidden = !opts.length;
    name.setAttribute('aria-expanded', opts.length ? 'true' : 'false');
    name.removeAttribute('aria-activedescendant');
  };
  const hideSug = () => { sug.hidden = true; name.setAttribute('aria-expanded', 'false'); name.removeAttribute('aria-activedescendant'); };
  const choose = i => { name.value = opts[i]; hideSug(); box.querySelector('.cmp-dec input:checked, .cmp-dec input').focus(); };
  name.addEventListener('input', () => { showSug(); cmpMsg(''); });
  name.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== name) hideSug(); }, 200));
  sug.addEventListener('mousedown', e => { const o = e.target.closest('[data-i]'); if (o) { e.preventDefault(); choose(+o.dataset.i); } });
  name.addEventListener('keydown', e => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !sug.hidden) {
      e.preventDefault();
      at = e.key === 'ArrowDown' ? (at + 1) % opts.length : at <= 0 ? opts.length - 1 : at - 1;
      [...sug.children].forEach((o, k) => o.setAttribute('aria-selected', k === at ? 'true' : 'false'));
      name.setAttribute('aria-activedescendant', `cmp-sug-${at}`);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!sug.hidden && at >= 0) choose(at);
      else if (!sug.hidden && opts.length && sureMatch(name.value, opts)) choose(0);
      else if (name.value.trim()) { hideSug(); box.querySelector('.cmp-dec input:checked, .cmp-dec input').focus(); }
    } else if (e.key === 'Escape') hideSug();
  });
  box.querySelector('.cmp-dec').addEventListener('keydown', e => {
    const d = CMP_KEYS[e.key.toLowerCase()];
    if (d) { e.preventDefault(); const r = box.querySelector(`.cmp-dec input[value="${d}"]`); r.checked = true; r.focus(); }
    else if (e.key === 'Enter') { e.preventDefault(); composerAdd(); }
  });
  box.querySelector('#cmp-add').addEventListener('click', composerAdd);
  // Rows: fold finished ones, keep their one-line summaries current.
  new MutationObserver(syncRows).observe(list, { childList: true });
  list.addEventListener('input', syncRowsSoon);
  list.addEventListener('change', syncRowsSoon);
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-cr]');
    if (!b) return;
    const row = b.closest('.college-row'), act = b.dataset.cr;
    if (act === 'edit') openRowEdit(row, true);
    else if (act === 'done') closeRowEdit(row);
    else if (act === 'remove') { const n = rowName(row); removeCollege(row.id); cmpMsg(`Removed ${n}.`); setTimeout(syncRows, 200); }
    else if (DECISIONS.includes(act)) {
      const sel = rowField(row, 'cd');
      sel.value = act;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      cmpMsg(`${rowName(row)}: ${act}.`);
      syncRows();
      const again = document.querySelector(`#${row.id} [data-cr="edit"]`);
      if (again) again.focus();
    }
  });
  syncRows();
}
// Suggestions use the names the chart shows: the site's own list first, then
// each college classmates typed, under its tidiest spelling ("San Diego State
// University", never "san diego state").
let _cmpNames = null;
function composerColleges() {
  if (_cmpNames && _cmpNames.n === allData.length) return _cmpNames.list;
  const m = new Map();
  ALL_COLLEGES.forEach(c => { const k = canonKey(c) || c.toLowerCase(); if (!m.has(k)) m.set(k, c); });
  canonicalNames(allData).forEach((v, k) => { if (k && !m.has(k)) m.set(k, prettyName(v)); });
  _cmpNames = { n: allData.length, list: [...m.values()].sort() };
  return _cmpNames.list;
}
// Enter takes the top match only when it's clearly what was meant: the start
// of its name, its abbreviation ("SJSU"), or the only match left. Anything
// else stays as typed, so a college the site doesn't know can still be added.
function sureMatch(typed, opts) {
  const q = typed.trim().toLowerCase(), k = canonKey(q), top = opts[0].toLowerCase(), tk = canonKey(top);
  return (q.length >= 2 && top.startsWith(q)) || (k.length >= 3 && tk === k) || (opts.length === 1 && k.length >= 3 && tk.startsWith(k));
}
function cmpMsg(t) { const m = document.getElementById('cmp-msg'); if (m) m.textContent = t; }
let _rowsTimer = 0;
function syncRowsSoon() { clearTimeout(_rowsTimer); _rowsTimer = setTimeout(syncRows, 120); }
function syncRows() {
  const rows = [...document.querySelectorAll('#college-inputs .college-row')];
  rows.forEach(row => {
    const n = rowName(row), d = rowField(row, 'cd').value;
    row.classList.toggle('is-blank', !n && !row.classList.contains('is-editing'));
    row.classList.toggle('is-filed', !!(n && d));
    let sum = row.querySelector('.cr-sum');
    if (!sum) {
      sum = document.createElement('div'); sum.className = 'cr-sum'; row.prepend(sum);
      const done = document.createElement('button'); done.type = 'button'; done.className = 'cr-done btn-quiet'; done.dataset.cr = 'done'; done.textContent = 'Done';
      row.append(done);
    }
    const round = rowField(row, 'cat'), st = rowField(row, 'st');
    const meta = [round.value ? round.selectedOptions[0].textContent : '', st.value !== 'University' ? st.selectedOptions[0].textContent : '',
      ...[['en', 'Enrolling'], ['sc', 'Scholarship'], ['sp', 'Recruited']].filter(([k]) => rowField(row, k).checked).map(x => x[1])].filter(Boolean).join(' · ');
    const quick = d === 'Pending' ? `<span class="cr-quick" role="group" aria-label="Heard back from ${escHtml(n)}?"><span class="cr-quick-l">Heard back?</span>${['Accepted', 'Waitlisted', 'Rejected'].map(x => `<button type="button" data-cr="${x}">${decisionIcon(x).outerHTML}${x}</button>`).join('')}</span>` : '';
    const html = n ? `${decisionIcon(d).outerHTML}<span class="cr-name">${escHtml(n)}<span class="sr-only">: </span><span class="cr-d">${escHtml(d || 'No decision yet')}</span>${meta ? `<small>${escHtml(meta)}</small>` : ''}</span>${quick}<span class="cr-acts"><button type="button" data-cr="edit" aria-label="Edit ${escHtml(n)}">Edit</button><button type="button" data-cr="remove" aria-label="Remove ${escHtml(n)}">Remove</button></span>` : '';
    // Rebuilt only when it changes, so a click in progress never loses its button.
    if (sum._html !== html) { sum.innerHTML = html; sum._html = html; }
  });
  const named = rows.filter(r => rowName(r));
  const by = DECISION_ORDER.map(d => [d, named.filter(r => rowField(r, 'cd').value === d).length]).filter(x => x[1]);
  const t = document.getElementById('cmp-tally');
  if (t) t.innerHTML = named.length ? `<b>${named.length} college${named.length !== 1 ? 's' : ''}</b>${by.length ? ': ' + by.map(([d, n]) => `${n} ${DECISION_LABEL[d].toLowerCase()}`).join(', ') : ''}` : '';
}
function openRowEdit(row, focus) {
  row.classList.add('is-editing'); row.classList.remove('is-blank');
  if (focus) rowField(row, 'cn').focus();
}
function closeRowEdit(row) {
  row.classList.remove('is-editing');
  syncRows();
  const b = row.querySelector('[data-cr="edit"]');
  (b || document.getElementById('cmp-name')).focus();
}
function composerAdd() {
  const input = document.getElementById('cmp-name'), name = input.value.trim().replace(/\s+/g, ' ');
  const dec = document.querySelector('.cmp-dec input:checked'), round = document.getElementById('cmp-round');
  if (!name) { cmpMsg('Type a college first.'); input.focus(); return; }
  if (!dec) { cmpMsg(`Pick what ${name} decided.`); document.querySelector('.cmp-dec input').focus(); return; }
  // Same college twice, by the chart's key: "SJSU" is San Jose State.
  const k = canonKey(name) || name.toLowerCase();
  const twin = [...document.querySelectorAll('#college-inputs .college-row')].find(r => rowName(r) && (canonKey(rowName(r)) || rowName(r).toLowerCase()) === k);
  if (twin) {
    const m = document.getElementById('cmp-msg');
    m.innerHTML = `${escHtml(rowName(twin))} is already on your list${rowName(twin).toLowerCase() !== name.toLowerCase() ? ` (the same college as ${escHtml(name)})` : ''}. <button type="button" class="btn-link" id="cmp-twin">Edit it instead</button>`;
    document.getElementById('cmp-twin').onclick = () => openRowEdit(twin, true);
    return;
  }
  const type = JUCO_RE.test(name) ? 'Community' : 'University';
  const blank = [...document.querySelectorAll('#college-inputs .college-row')].find(r => !rowName(r));
  if (blank) {
    rowField(blank, 'cn').value = name; rowField(blank, 'cd').value = dec.value; rowField(blank, 'cat').value = round.value; rowField(blank, 'st').value = type;
    ['cn', 'cd', 'cat', 'st'].forEach(f => rowField(blank, f).dispatchEvent(new Event('change', { bubbles: true })));
  } else addCollege(name, dec.value, round.value, type);
  // Optional extras land on the row's own checkboxes, which the form already submits.
  const row = blank || [...document.querySelectorAll('#college-inputs .college-row')].filter(r => rowName(r)).pop();
  const flags = [...document.querySelectorAll('#cmp-more [data-flag]')];
  flags.forEach(f => { const box = rowField(row, f.dataset.flag); if (box && f.checked) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); } f.checked = false; });
  const more = document.getElementById('cmp-more'); if (more) more.open = false;
  _formDirty = true; saveDraftSoon();
  updateAppsProgress(); syncRows();
  const n = [...document.querySelectorAll('#college-inputs .college-row')].filter(r => rowName(r)).length;
  cmpMsg(`Added ${name}, ${dec.value.toLowerCase()}. ${n} college${n !== 1 ? 's' : ''} so far.`);
  input.value = ''; dec.checked = false; round.value = '';
  input.focus();
}

// ── Draft recovery ─────────────────────────────────────────────────────────
// Unsaved changes are kept in this browser for a week, so a closed tab or a
// phone that drops the page doesn't lose a half-entered list. A save clears it.
const DRAFT_KEY = 'cr_form_draft', DRAFT_DAYS = 7;
const PROFILE_FIELDS = ['f-gpa', 'f-gpa-w', 'f-sat', 'f-act', 'f-rank', 'f-major', 'f-ecs', 'f-essay', 'f-apps'];
let _draftTimer = 0;
function saveDraftSoon() { clearTimeout(_draftTimer); _draftTimer = setTimeout(saveDraft, 500); }
function readForm() {
  const rows = [...document.querySelectorAll('#college-inputs .college-row')].filter(r => rowName(r)).map(r => ({
    name: rowName(r), d: rowField(r, 'cd').value, round: rowField(r, 'cat').value, type: rowField(r, 'st').value,
    en: rowField(r, 'en').checked ? 'yes' : '', sc: rowField(r, 'sc').checked ? 'yes' : '', sp: rowField(r, 'sp').checked ? 'yes' : '' }));
  const fields = {};
  PROFILE_FIELDS.forEach(id => { fields[id] = document.getElementById(id).value; });
  fields['f-first-gen'] = document.getElementById('f-first-gen').checked;
  return { rows, fields };
}
function saveDraft() {
  if (!_formDirty) return;
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ at: Date.now(), ...readForm() })); } catch (e) { /* storage full or blocked: nothing to keep */ }
}
function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (e) {} }
function offerDraft() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) {}
  const note = document.getElementById('draft-note');
  if (!d || !d.rows || Date.now() - d.at > DRAFT_DAYS * 864e5) { clearDraft(); return; }
  if (JSON.stringify({ rows: d.rows, fields: d.fields }) === JSON.stringify(readForm())) return;
  const when = new Date(d.at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  note.innerHTML = `You have unsaved changes from ${escHtml(when)} (${d.rows.length} college${d.rows.length !== 1 ? 's' : ''}). <button type="button" class="btn-link" data-draft="restore">Restore them</button> <button type="button" class="btn-link" data-draft="discard">Discard</button>`;
  note.hidden = false;
  note.onclick = e => {
    const act = e.target.dataset && e.target.dataset.draft;
    if (!act) return;
    if (act === 'restore') {
      document.getElementById('college-inputs').innerHTML = '';
      d.rows.forEach(r => addCollege(r.name, r.d, r.round, r.type || 'University', r.en, r.sc, r.sp));
      if (!d.rows.length) addCollege();
      PROFILE_FIELDS.forEach(id => { if (d.fields && id in d.fields) document.getElementById(id).value = d.fields[id]; });
      document.getElementById('f-first-gen').checked = !!(d.fields && d.fields['f-first-gen']);
      _formDirty = true; updateAppsProgress(); syncRows();
      note.textContent = 'Your unsaved changes are back. Submit to save them.';
    } else { clearDraft(); note.hidden = true; }
    note.onclick = null;
  };
}
document.addEventListener('DOMContentLoaded', bindFormUi);

// ── Load existing submission ───────────────────────────────────────────────
async function loadExistingSubmission() {
  try {
    const res = await fetch(`/api/submissions/${SESSION_ID}`);
    const data = await res.json();
    document.getElementById('college-inputs').innerHTML = '';
    collegeCount = 0;
    clearFormErrors();
    if (data && data.length > 0) {
      const r = data[0];
      document.getElementById('f-gpa').value = r.gpa||'';
      document.getElementById('f-gpa-w').value = r.gpa_weighted||'';
      document.getElementById('f-sat').value = r.sat||'';
      document.getElementById('f-act').value = r.act||'';
      document.getElementById('f-rank').value = r.class_rank||'';
      document.getElementById('f-major').value = r.major||'';
      document.getElementById('f-ecs').value = r.extracurriculars||'';
      document.getElementById('f-first-gen').checked = r.first_gen==='yes';
      document.getElementById('f-year').value = '2026';
      if (r.essay_rating) document.getElementById('f-essay').value = r.essay_rating;
      document.getElementById('f-apps').value = r.apps_total || '';
      data.forEach(row => addCollege(row.college_name||'', DECISIONS.includes(row.decision) ? row.decision : '', row.decision_type||'', row.school_type||'University', row.enrolling||'', row.scholarship||'', row.sport||''));
      document.getElementById('submit-btn').textContent = 'Update Submission';
      document.getElementById('form-title').textContent = 'Edit your college results';
      document.getElementById('form-subtitle').textContent = 'Add schools you left out and update decisions as they arrive.';
      document.getElementById('anon-badge').style.display = 'none';
      document.getElementById('delete-wrap').style.display = 'block';
    } else {
      ['f-gpa','f-gpa-w','f-sat','f-act','f-rank','f-major','f-ecs','f-apps']
        .forEach(id => document.getElementById(id).value='');
      document.getElementById('f-year').value = '2026';
      document.getElementById('f-first-gen').checked = false;
      document.getElementById('f-essay').value = '';
      addCollege();
      document.getElementById('submit-btn').textContent = 'Submit';
      document.getElementById('form-title').textContent = 'Add your college results';
      document.getElementById('form-subtitle').textContent = 'Include acceptances, rejections, waitlists, and schools you\'re still waiting on. You can come back in this browser to add or update decisions.';
      document.getElementById('anon-badge').style.display = 'flex';
      document.getElementById('delete-wrap').style.display = 'none';
    }
  } catch(e) { addCollege(); }
  updateAppsProgress();
  _formDirty = false;
  document.getElementById('draft-note').hidden = true;
}

// ── Submit ─────────────────────────────────────────────────────────────────
async function submitForm() {
  const gpa = parseFloat(document.getElementById('f-gpa').value);
  const gpaW = parseFloat(document.getElementById('f-gpa-w').value)||null;
  const year = parseInt(document.getElementById('f-year').value);
  const appsRaw = document.getElementById('f-apps').value, apps = parseInt(appsRaw) || null;
  const sat = document.getElementById('f-sat').value, act = document.getElementById('f-act').value;
  const errs = [], err = (id, msg) => errs.push({ id, msg });
  if (!gpa) err('f-gpa', 'Enter your unweighted GPA.');
  else if (gpa>4) err('f-gpa', 'Unweighted GPA cannot be more than 4.0.');
  // Weighted GPA is optional (operator decision, 2026-12-06): blank is sent as
  // null and is left out of every weighted figure, never counted as zero.
  if (gpaW>5) err('f-gpa-w', 'Weighted GPA cannot be more than 5.0.');
  if (!year) err('f-year', 'Choose your graduation year.');
  if (sat && !(+sat >= 400 && +sat <= 1600)) err('f-sat', 'SAT score must be between 400 and 1600.');
  if (act && !(+act >= 1 && +act <= 36)) err('f-act', 'ACT score must be between 1 and 36.');
  const cards = [...document.querySelectorAll('#college-inputs .college-row')].map(r => r.id.slice(3));
  const named = cards.filter(i => document.getElementById(`cn-${i}`).value.trim());
  if (appsRaw && !(apps >= 1 && apps <= 60)) err('f-apps', 'Enter a number from 1 to 60.');
  else if (apps && named.length > apps) err('f-apps', `You've entered ${named.length} colleges, more than the ${apps} you applied to.`);
  if (!named.length && cards.length) err(`cn-${cards[0]}`, 'Add at least one college.');
  named.forEach(i => { if (!document.getElementById(`cd-${i}`).value) err(`cd-${i}`, `Choose a decision for ${document.getElementById(`cn-${i}`).value.trim()}.`); });
  // Same college twice, by the key the chart groups by, so "SJSU" and "San
  // Jose State" count as one (and an exact repeat would overwrite on save).
  const seenNames = new Map();
  named.forEach(i => {
    const n = document.getElementById(`cn-${i}`).value.trim(), k = canonKey(n) || n.toLowerCase();
    const first = seenNames.get(k);
    if (first !== undefined) err(`cn-${i}`, first.toLowerCase() === n.toLowerCase()
      ? `${n} is already on your list. Remove one of them.`
      : `${n} is the same college as ${first}, already on your list. Remove one of them.`);
    else seenNames.set(k, n);
  });
  if (!document.getElementById('f-consent').checked) err('f-consent', 'Check the box to confirm your results will be shown publicly without your name.');
  if (!cards.length) errs.push({ id: null, msg: 'Add at least one college.' });
  if (errs.length) { showFormErrors(errs); return; }
  clearFormErrors();
  const rows = [];
  for (let i=0; i<collegeCount; i++) {
    const cn = document.getElementById(`cn-${i}`), cd = document.getElementById(`cd-${i}`);
    if (cn && cn.value.trim()) rows.push({
      gpa, grad_year: year, gpa_weighted: gpaW,
      sat: parseInt(document.getElementById('f-sat').value)||null,
      act: parseInt(document.getElementById('f-act').value)||null,
      class_rank: parseInt(document.getElementById('f-rank').value)||null,
      major: document.getElementById('f-major').value.trim()||null,
      extracurriculars: document.getElementById('f-ecs').value.trim()||null,
      sport: document.getElementById(`sp-${i}`)?.checked ? 'yes' : null,
      first_gen: document.getElementById('f-first-gen').checked?'yes':null,
      essay_rating: document.getElementById('f-essay').value||null,
      decision_type: document.getElementById(`cat-${i}`)?.value||null,
      school_type: document.getElementById(`st-${i}`)?.value||'University',
      enrolling: document.getElementById(`en-${i}`)?.checked ? 'yes' : null,
      scholarship: document.getElementById(`sc-${i}`)?.checked ? 'yes' : null,
      apps_total: apps,
      college_name: cn.value.trim(), decision: cd.value, session_id: SESSION_ID
    });
  }

  try {
    const res = await fetch('/api/submissions', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({session_id: SESSION_ID, colleges: rows})
    });
    const result = await res.json();
    if (!result.success) { showFormErrors([{ id: null, msg: 'Something went wrong saving your results. Try again.' }]); return; }
  } catch(e) { showFormErrors([{ id: null, msg: 'Something went wrong saving your results. Check your connection and try again.' }]); return; }
  localStorage.setItem('cr_submitted','1');
  _formDirty = false;
  document.getElementById('draft-note').hidden = true;
  showSavedNote(rows, apps);
  updateNav();
  showCelebration(() => showPage('results'));
}
async function deleteSubmission() {
  if (!confirm('Delete your submission? This cannot be undone.')) return;
  try {
    await fetch(`/api/submissions/${SESSION_ID}`, {method:'DELETE'});
    localStorage.removeItem('cr_submitted');
    document.getElementById('saved-note').hidden = true;
    updateNav();
    loadExistingSubmission();
  } catch(e) { alert('Error deleting submission.'); }
}

// ── Chatbot ────────────────────────────────────────────────────────────────
function toggleChat(force) {
  const panel = document.getElementById('chat-panel');
  const fab = document.getElementById('chat-fab');
  const open = typeof force === 'boolean' ? force : !panel.classList.contains('open');
  const hadFocus = panel.contains(document.activeElement);
  panel.classList.toggle('open', open);
  fab.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) document.getElementById('chat-input').focus();
  else if (hadFocus) fab.focus();
}
// Questions go to /api/questions and show up on the admin page.
async function sendChat() {
  const input = document.getElementById('chat-input');
  const msgs = document.getElementById('chat-msgs');
  const sendBtn = document.querySelector('.chat-send');
  const text = input.value.trim();
  if (!text || input.disabled) return;
  const addMsg = (cls, str) => {
    const m = document.createElement('div');
    m.className = cls; m.textContent = str;
    msgs.appendChild(m); msgs.scrollTop = msgs.scrollHeight;
    return m;
  };
  addMsg('chat-msg-user', text);
  input.value = '';
  input.disabled = true; if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = 'Sending…'; }
  let ok = false, errMsg = '';
  try {
    const res = await fetch('/api/questions', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ question: text })
    });
    ok = res.ok;
    if (!ok) errMsg = res.status === 429 ? 'Too many messages. Wait a minute and try again.' : 'Something went wrong on our end.';
  } catch (e) { errMsg = "Couldn't reach the server. Check your connection."; }
  input.disabled = false; if (sendBtn) { sendBtn.disabled = false; sendBtn.textContent = 'Send'; }
  if (ok) {
    addMsg('chat-msg-bot', "Sent. The site admins will see your question on their admin page. They can't reply in this box.");
  } else {
    addMsg('chat-msg-bot', errMsg + ' Your question was not sent.');
    input.value = text;
  }
  input.focus();
}

// ── Theme ──────────────────────────────────────────────────────────────────
// boot.js sets the theme and text size before first paint. No saved choice
// means the device's own light/dark setting.
// Browser bar colours; boot.js and the <meta> tags use the same two values.
const THEME_BAR = { light: '#f8f6f1', dark: '#13120f' };
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.content = theme === 'dark' ? THEME_BAR.dark : THEME_BAR.light; });
  const label = document.getElementById('theme-toggle-text');
  if (label) label.textContent = theme === 'dark' ? 'Light' : 'Dark';
  const btn = document.getElementById('theme-toggle');
  if (btn) { btn.title = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'; btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false'); }
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem('cr_theme', next); } catch(e) {}
}
// ── Text size ──────────────────────────────────────────────────────────────
const TEXT_SIZES = [1, 1.15, 1.3, 1.5];
let textScale = 1.15;
function applyTextSize(scale, rebuild) {
  textScale = TEXT_SIZES.includes(scale) ? scale : 1.15;
  document.documentElement.style.setProperty('--fs', textScale);
  const i = TEXT_SIZES.indexOf(textScale);
  // aria-disabled rather than disabled: a disabled button drops keyboard
  // focus to <body> the moment you reach the largest or smallest size.
  const sm = document.getElementById('text-smaller'), bg = document.getElementById('text-bigger');
  if (sm) sm.setAttribute('aria-disabled', i === 0 ? 'true' : 'false');
  if (bg) bg.setAttribute('aria-disabled', i === TEXT_SIZES.length - 1 ? 'true' : 'false');
  if (rebuild && _dataLoadedAt) buildChart();
}
function changeTextSize(dir) {
  const i = TEXT_SIZES.indexOf(textScale);
  const next = TEXT_SIZES[Math.min(TEXT_SIZES.length - 1, Math.max(0, i + dir))];
  try { localStorage.setItem('cr_textsize', String(next)); } catch(e) {}
  applyTextSize(next, true);
}
applyTheme(document.documentElement.dataset.theme);
try { applyTextSize(parseFloat(localStorage.getItem('cr_textsize')) || 1.15, false); } catch(e) {}

// ── Event wiring ───────────────────────────────────────────────────────────
// Listeners instead of inline handlers, so these surfaces work under a
// Content-Security-Policy without 'unsafe-inline'. The submission form keeps
// its own inline handlers (see deploy/proposed).
const UI_ACTIONS = {
  'cta-share': () => showPage('submit', { focus: true }),
  'retry-load': () => loadData(),
  'share-view': shareView,
  'schools-all': () => setCollegeFilter('All', { track: false }),
  'clear-search': () => {
    const s = document.getElementById('college-search');
    s.value = ''; filterChart(''); s.focus();
  },
  'decision-clear': () => { if (activeFilter) toggleFilter(activeFilter); document.getElementById('college-search').focus(); },
  'chart-uw': () => { switchChart('uw'); document.querySelector('[data-metric="uw"]')?.focus(); },
  'saved-off': () => { savedOnly = false; buildChart({ motion: true }); document.getElementById('chart-sort').focus(); },
  'stu-clear': () => { updateStudents({ college: '', flags: [], q: '' }); document.getElementById('stu-find').focus(); },
  'slm-clear': () => { clearSlm(); document.getElementById('slm-gpa').focus(); },
  'filters-clear': () => { clearSlm(); if (activeCollegeFilter !== 'All') setCollegeFilter('All', { track: false }); document.getElementById('slm-gpa').focus(); },
  'go-submit': () => { document.getElementById('saved-note').hidden = true; showPage('submit', { focus: true }); },
  'saved-dismiss': () => { document.getElementById('saved-note').hidden = true; document.getElementById('results-title').focus(); },
};

// Shares the address of the current view. It never contains a student's own
// GPA, scores or saved colleges.
// GPA filters stay on this device, so a shared link can't reproduce them or
// the "closest to you" sort that depends on them.
const shareLabel = () => slmFilter ? 'Copy link (without your GPA)' : 'Copy link to this view';
async function shareView(btn) {
  const u = new URL(location.href);
  if (u.searchParams.get('sort') === 'near') u.searchParams.delete('sort');
  const url = u.href;
  if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: document.title, url }); } catch (e) {}
    return;
  }
  const label = btn.querySelector('span');
  try { await navigator.clipboard.writeText(url); label.textContent = 'Link copied'; }
  catch (e) { label.textContent = 'Copy the address bar'; }
  clearTimeout(shareView.t);
  shareView.t = setTimeout(() => { shareView.t = 0; label.textContent = shareLabel(); }, 2200);
}

function bindUi() {
  const $ = id => document.getElementById(id);

  // Nav links are real links (new tab, copy link and the like still work);
  // a plain click switches views in place.
  document.querySelectorAll('.nav-link[data-page]').forEach(a => a.addEventListener('click', e => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (a.dataset.view) setView(a.dataset.view, { focus: true });
    else showPage(a.dataset.page, { focus: true });
  }));
  $('text-smaller').addEventListener('click', () => changeTextSize(-1));
  $('text-bigger').addEventListener('click', () => changeTextSize(1));
  $('theme-toggle').addEventListener('click', toggleTheme);
  // Text size and theme share one small menu, so the header leads with the views.
  const disp = $('display-btn'), pop = $('display-pop');
  const setDisp = open => { pop.hidden = !open; disp.setAttribute('aria-expanded', open ? 'true' : 'false'); };
  disp.addEventListener('click', () => setDisp(pop.hidden));
  document.addEventListener('click', e => { if (!pop.hidden && !e.target.closest('.display-menu')) setDisp(false); });
  pop.addEventListener('keydown', e => { if (e.key === 'Escape') { setDisp(false); disp.focus(); } });

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-action]');
    if (a && UI_ACTIONS[a.dataset.action]) UI_ACTIONS[a.dataset.action](a);
  });

  // Filters
  $('college-filter-bar').addEventListener('click', e => {
    const b = e.target.closest('[data-schools]');
    if (b) setCollegeFilter(b.dataset.schools);
  });
  // Filters: kinds of school and the rest of "Students like you", in one
  // panel that opens under the toolbar at every width.
  $('slm-toggle').addEventListener('click', () => {
    const open = $('filters').classList.toggle('open');
    $('slm-toggle').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) return;
    $('filters').scrollIntoView({ block: 'nearest', behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
    ($('college-filter-bar').querySelector('[aria-pressed="true"]') || $('college-filter-bar').querySelector('button')).focus({ preventScroll: true });
  });
  ['slm-gpa', 'slm-weighted', 'slm-sat'].forEach(id => {
    $(id).addEventListener('input', () => { delete $(id).dataset.dragged; if ($(id).value) onlyOneGpa(id.slice(4)); applySlmSoon(); });
    $(id).addEventListener('change', applySlm);
  });
  ['slm-gpa-range', 'slm-weighted-range', 'slm-sat-range', 'slm-major'].forEach(id => $(id).addEventListener('change', applySlm));
  $('slm-form').addEventListener('submit', e => { e.preventDefault(); applySlm(); });
  $('slm-active').addEventListener('click', e => {
    const b = e.target.closest('[data-slm-remove]');
    if (!b) return;
    removeSlm(b.dataset.slmRemove);
    ($('slm-active').querySelector('button') || $('slm-toggle')).focus();
    if (document.activeElement === document.body) $('slm-gpa').focus();
  });

  // Chart
  document.querySelectorAll('[data-metric]').forEach(b => b.addEventListener('click', () => switchChart(b.dataset.metric)));
  $('compare-open').addEventListener('click', openCompare);
  document.querySelectorAll('[data-chart-view]').forEach(b => b.addEventListener('click', () => {
    chartView = b.dataset.chartView;
    buildChart();
    if (chartView === 'table') document.getElementById('chart-table').focus({ preventScroll: true });
  }));
  $('college-search').addEventListener('input', e => {
    filterChart(e.target.value);
  });
  $('legend').addEventListener('click', e => {
    const b = e.target.closest('[data-decision]');
    if (b) toggleFilter(b.dataset.decision);
  });
  $('chart-more').addEventListener('click', () => {
    chartExpanded = !chartExpanded;
    buildChart();
    if (!chartExpanded) $('chart-section').scrollIntoView({ block: 'start' });
  });
  $('chart-table').addEventListener('click', e => {
    const b = e.target.closest('[data-open-college]');
    if (b) openCollegeDetail(b.dataset.openCollege, { track: false });
  });
  if ($('you-panel')) $('you-panel').addEventListener('click', e => { const b = e.target.closest('[data-open-college]'); if (b) openCollegeDetail(b.dataset.openCollege, { track: false }); });
  bindChartInteractions($('chart-main'));
  // Redraw on width changes only: phones fire "resize" whenever the address
  // bar slides away.
  let lastW = 0;
  new ResizeObserver(() => {
    const w = $('chart-main').clientWidth;
    if (w && lastW && w !== lastW && _dataLoadedAt) buildChart();
    if (w) lastW = w;
  }).observe($('chart-main'));

  // Numbers: college names open details, majors filter the page
  $('stats-inline').addEventListener('click', e => {
    const c = e.target.closest('[data-open-college]');
    if (c) return openCollegeDetail(c.dataset.openCollege, { track: false });
    const m = e.target.closest('[data-major]');
    if (m) { $('slm-major').value = m.dataset.major; applySlm(); $('filters').classList.add('open'); $('slm-toggle').setAttribute('aria-expanded', 'true'); $('results-title').focus({ preventScroll: true }); window.scrollTo(0, 0); }
  });

  // Students
  $('entries-more').addEventListener('click', showMoreEntries);
  $('entries').addEventListener('click', e => {
    const b = e.target.closest('[data-open-student]');
    if (!b) return;
    const i = +b.dataset.openStudent, key = studentKey(studentsInView(viewRows())[i]);
    openStudents.has(key) ? openStudents.delete(key) : openStudents.add(key);
    renderEntries(viewRows());
    document.querySelector(`[data-open-student="${i}"]`).focus();
  });
  $('entries').addEventListener('click', e => { const c = e.target.closest('[data-open-college]'); if (c) openCollegeDetail(c.dataset.openCollege, { track: false }); });
  $('stu-sort').addEventListener('change', e => updateStudents({ sort: e.target.value, dir: STUDENT_SORTS[e.target.value].dir }));
  $('stu-dir').addEventListener('click', () => updateStudents({ dir: stu.dir === 'asc' ? 'desc' : 'asc' }));
  $('stu-find').addEventListener('input', e => updateStudents({ q: e.target.value }, { typing: true }));
  $('stu-college').addEventListener('change', e => updateStudents({ college: e.target.value }));
  $('stu-flags').addEventListener('click', e => {
    const b = e.target.closest('[data-flag]');
    if (!b) return;
    const f = b.dataset.flag;
    updateStudents({ flags: stu.flags.includes(f) ? stu.flags.filter(x => x !== f) : [...stu.flags, f] });
  });

  // Saved colleges and chart order
  $('chart-sort').addEventListener('change', e => setChartSort(e.target.value));
  $('saved-filter').addEventListener('click', () => { savedOnly = !savedOnly; buildChart({ motion: true }); announceChart(); syncSaved(); });
  $('college-modal').addEventListener('click', e => {
    const s = e.target.closest('[data-save]');
    if (s) return toggleSaved(s.dataset.save);
    const c = e.target.closest('[data-compare-with]');
    if (c) { closeModal('college-modal', { restoreFocus: false }); return openCompare(c.dataset.compareWith); }
    const b = e.target.closest('[data-students-at]');
    if (!b) return;
    const at = b.dataset.studentsAt;
    closeModal('college-modal', { restoreFocus: false });
    stu = { ...STUDENT_DEFAULTS, flags: [], college: at };
    entriesShown = ENTRIES_PAGE;
    setView('students', { focus: true });
    renderEntries(viewRows());
  });
  syncSaved();

  // Dialogs
  document.querySelectorAll('[data-close-modal]').forEach(b => b.addEventListener('click', () => closeModal(b.dataset.closeModal)));
  document.querySelectorAll('.modal-overlay[data-dismissable]').forEach(o => o.addEventListener('click', e => {
    if (e.target === o) closeModal(o.id);
  }));
  $('sd-ack').addEventListener('click', acknowledgeStatsDisclaimer);
  $('compare-modal').addEventListener('change', e => { if (e.target.matches('.compare-pick select')) renderCompare(); });

  // Question panel
  $('chat-fab').addEventListener('click', () => toggleChat());
  $('chat-close').addEventListener('click', () => toggleChat(false));
  $('chat-send').addEventListener('click', sendChat);
  $('chat-input').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat(); });
  document.addEventListener('pointerdown', e => {
    if ($('chat-panel').classList.contains('open') && !$('chat-panel').contains(e.target) && !$('chat-fab').contains(e.target)) toggleChat(false);
  });

  // One Escape handler, in priority order: the open dialog (except the stats
  // notice, which is closed only by "Got it"), then the question panel, then
  // a mark's details pane.
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (_openModalId) {
      const o = document.getElementById(_openModalId);
      if (o && o.dataset.dismissable) { e.preventDefault(); closeModal(_openModalId); }
      return;
    }
    const panel = $('chat-panel');
    if (panel.classList.contains('open')) {
      toggleChat(false); $('chat-fab').focus(); return;
    }
    if (_tooltipDot) unpinDot();
  });

  // Keep anchor jumps, focused controls and the chart's axis clear of the
  // sticky nav, whose height changes with text size.
  const nav = document.querySelector('nav');
  const setNavH = () => document.documentElement.style.setProperty('--nav-h', (getComputedStyle(nav).position === 'sticky' ? nav.offsetHeight : 0) + 'px');
  setNavH();
  new ResizeObserver(setNavH).observe(nav);
}

// Colleges, Numbers and Students are links to ?view=…; a plain click swaps the
// view in place.
function setView(v, opts) {
  if (v === view && _targetPage === 'results') { window.scrollTo(0, 0); return; }
  view = v;
  document.getElementById('page-results').classList.add('switched');
  // showPage writes the URL itself once it has switched.
  if (_targetPage !== 'results') showPage('results');
  else writeUrlState(true);
  syncView();
  if (v !== 'colleges') dropDragged();
  if (v === 'colleges' && _dataLoadedAt) buildChart();
  if (opts && opts.focus) document.getElementById('results-title').focus();
  window.scrollTo(0, 0);
}
// Each tab leads with its own heading; the class and the count stay above it.
const VIEW_TITLES = { colleges: 'Class of 2026 college results', students: 'Class of 2026, student by student', numbers: 'Class of 2026 in numbers' };
function syncView() {
  document.getElementById('page-results').dataset.view = view;
  const h1 = document.getElementById('results-title');
  if (h1 && h1.lastChild && h1.lastChild.nodeType === 3) h1.lastChild.textContent = VIEW_TITLES[view] || VIEW_TITLES.colleges;
  document.querySelectorAll('.nav-link[data-view]').forEach(a => {
    const on = currentPage === 'results' && a.dataset.view === view;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  setDocTitle(currentPage);
}

// Chart: click or tap anywhere in a row to pick its nearest mark; click a name
// for details. Keyboard: one Tab stop on the college names, Up/Down between
// them, Enter for details, Right into a college's marks, Left/Right along
// them, Escape to hide a mark's pane and return to its name.
function bindChartInteractions(chartMain) {
  const nameOf = t => t && t.closest && t.closest('.c-name[data-col]');
  const dotOf = t => t && t.closest && t.closest('.chart-dot');
  const names = () => [...chartMain.querySelectorAll('.c-name[data-col]')];
  const dotsIn = col => [...chartMain.querySelectorAll(`.chart-dot[data-col="${col}"]`)]
    .sort((a, b) => a.dataset.cx - b.dataset.cx || a.dataset.cy - b.dataset.cy);
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  chartMain.addEventListener('mousemove', e => {
    if (!canHover || _tooltipPinned) return;
    const svg = e.target.closest('.c-plot svg');
    const d = svg && nearestDot(svg, e, 14);
    // A short grace period lets the pointer travel onto the preview, so its
    // text can be read and selected (WCAG 1.4.13, hoverable).
    clearTimeout(hideSoon.t);
    if (!d) { if (_tooltipDot) hideSoon(); return; }
    if (d !== _tooltipDot) showDot(d, false, { x: e.clientX, y: e.clientY });
  });
  const tipEl = document.getElementById('dot-tooltip');
  function hideSoon() { clearTimeout(hideSoon.t); hideSoon.t = setTimeout(() => { if (_tooltipDot && !_tooltipPinned) unpinDot(); }, 300); }
  chartMain.addEventListener('mouseleave', e => { if (_tooltipDot && !_tooltipPinned && !tipEl.contains(e.relatedTarget)) hideSoon(); });
  tipEl.addEventListener('mouseenter', () => clearTimeout(hideSoon.t));
  tipEl.addEventListener('mouseleave', e => { if (!_tooltipPinned && !chartMain.contains(e.relatedTarget)) hideSoon(); });
  chartMain.addEventListener('click', e => {
    const star = e.target.closest('[data-save]');
    if (star) return toggleSaved(star.dataset.save);
    const l = nameOf(e.target);
    if (l) {
      focusChartItem(l);
      const row = l.closest('.c-row');
      return row.dataset.kind === 'type' ? toggleType(row.dataset.key) : openCollegeDetail(_chartCols[+l.dataset.col]);
    }
    // A tap on or near a mark shows that decision; anywhere else on a row
    // opens the college (or a kind of school), like its name does. A tap
    // while a decision's details are showing only closes them.
    const svg = e.target.closest('.c-plot svg');
    if (svg) {
      const d = dotOf(e.target) || nearestDot(svg, e, 24);
      if (d) return showDot(d, true, { x: e.clientX, y: e.clientY });
      if (_tooltipDot) return unpinDot();
    }
    const btn = e.target.closest('.c-row:not(.c-axis)')?.querySelector('.c-name[data-col]');
    if (btn && !String(window.getSelection && window.getSelection()).trim()) btn.click();
  });
  chartMain.addEventListener('focusin', e => {
    const d = dotOf(e.target);
    if (d) { if (d !== _tooltipDot) showDot(d, true); }
    else if (_tooltipDot) unpinDot();
  });
  chartMain.addEventListener('focusout', e => {
    if (e.relatedTarget && chartMain.contains(e.relatedTarget)) return;
    if (_tooltipDot && dotOf(e.target)) unpinDot();
  });
  chartMain.addEventListener('keydown', e => {
    const l = nameOf(e.target), d = dotOf(e.target);
    if (!l && !d) return;
    const all = names(), col = +(l || d).dataset.col;
    const moveTo = i => { if (all[i]) focusChartItem(all[i]); };
    let handled = true;
    if (e.key === 'ArrowDown') moveTo(Math.min(all.length - 1, col + 1));
    else if (e.key === 'ArrowUp') moveTo(Math.max(0, col - 1));
    else if (e.key === 'Home') moveTo(0);
    else if (e.key === 'End') moveTo(all.length - 1);
    else if (l) {
      if (e.key === 'ArrowRight') { const ds = dotsIn(col); if (ds.length) ds[0].focus(); }
      else if (e.key === 's' || e.key === 'S') { if (e.metaKey || e.ctrlKey || e.altKey) return; if (l.closest('.c-row').dataset.kind !== 'type') toggleSaved(l.closest('.c-row').dataset.key); }
      else handled = false;                       // Enter/Space are a real button's click
    } else {
      const ds = dotsIn(col), i = ds.indexOf(d);
      if (e.key === 'ArrowRight') { if (ds[i + 1]) ds[i + 1].focus(); }
      else if (e.key === 'ArrowLeft') { if (ds[i - 1]) ds[i - 1].focus(); else moveTo(col); }
      else if (e.key === 'Escape') { e.stopPropagation(); unpinDot(); moveTo(col); }
      else if (e.key === 'Enter' || e.key === ' ') showDot(d, true);
      else handled = false;
    }
    if (handled) e.preventDefault();
  });
}

// ── Init ───────────────────────────────────────────────────────────────────
function applyUrlState(s) {
  activeChartType = s.chart;
  activeCollegeFilter = s.schools;
  searchFilter = s.q.toLowerCase().trim();
  activeFilter = s.decision;
  view = s.view;
  chartSort = s.sort;
  stu = s.stu;
  syncControlsToState();
}
document.addEventListener('DOMContentLoaded', bindUi);
document.addEventListener('DOMContentLoaded', async () => {
  // Restore whatever view the URL describes before the first render.
  const initial = readStateFromUrl();
  applyUrlState(initial);
  updateCollegeFilterTabs();
  if (initial.page === 'submit') {
    document.getElementById('page-results').classList.remove('active');
    document.getElementById('page-submit').classList.add('active');
    document.getElementById('nav-results').classList.remove('active');
    document.getElementById('nav-results').removeAttribute('aria-current');
    document.getElementById('nav-submit').classList.add('active');
    document.getElementById('nav-submit').setAttribute('aria-current', 'page');
    setDocTitle('submit');
    currentPage = _targetPage = 'submit';
    loadExistingSubmission().then(offerDraft);
  }
  updateNav();
  await loadData();
  if (initial.college) openCollegeDetail(initial.college);
  fetch('/api/track', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:SESSION_ID})}).catch(()=>{});
});

window.addEventListener('popstate', () => {
  _suppressUrlWrite = true;
  try {
    const state = readStateFromUrl();
    applyUrlState(state);
    if (view !== 'colleges') dropDragged();
    closeModal('college-modal');
    if (state.page !== _targetPage) showPage(state.page, {fromPopstate: true});
    if (currentPage === 'results' && _dataLoadedAt) renderResults();
    if (state.college) openCollegeDetail(state.college);
  } finally {
    _suppressUrlWrite = false;
  }
});

function trackEvent(type, value) {
  fetch('/api/track/event', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ type, value: value == null ? null : String(value), session_id: SESSION_ID })
  }).catch(()=>{});
}

// ── Statistics notice ──────────────────────────────────────────────────────
// Shown once, as the statistics scroll into view. Acknowledged state is
// remembered so returning visitors aren't nagged again.
const STATS_DISCLAIMER_KEY = 'cr_stats_disclaimer_ack';
let statsGateObserver = null;
function initStatsDisclaimerGate() {
  if (localStorage.getItem(STATS_DISCLAIMER_KEY) === '1') return;
  const target = document.getElementById('stats-section');
  if (!target || target.dataset.gateBound) return;
  target.dataset.gateBound = '1';
  statsGateObserver = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      openModal('stats-disclaimer-modal', { fallback: 'stats-heading' });
      statsGateObserver.unobserve(e.target);
    });
  }, { threshold: 0, rootMargin: '0px 0px -35% 0px' });
  statsGateObserver.observe(target);
}
function acknowledgeStatsDisclaimer() {
  localStorage.setItem(STATS_DISCLAIMER_KEY, '1');
  closeModal('stats-disclaimer-modal');
}

// ── Celebration overlay ────────────────────────────────────────────────────
function showCelebration(onDone) {
  // The same plain confirmation for every outcome (operator decision,
  // 2026-12-06): no confetti and no "Congratulations", because many students
  // share rejections too.
  const overlay = document.getElementById('celebration-overlay');
  if (showCelebration._running) return;
  showCelebration._running = true;
  let done = false;
  function finish() {
    if (done) return;
    done = true;
    overlay.classList.add('fading');
    setTimeout(() => {
      overlay.classList.remove('visible', 'fading');
      overlay.setAttribute('aria-hidden', 'true');
      showCelebration._running = false;
      onDone();
    }, 420);
  }
  overlay.classList.remove('fading');
  overlay.setAttribute('aria-hidden', 'false');
  overlay.classList.add('visible');
  overlay.addEventListener('click', finish, { once: true });
  // A timer rather than animation frames, so a tab left in the background
  // still moves on instead of returning to a stuck full-screen overlay.
  setTimeout(finish, 3000);
}
