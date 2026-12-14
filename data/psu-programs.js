/* PSU majors and undergraduate certificates for CampusPath — written by hand from the 2026–27 Bulletin website, page by page.
   Batch 1 checked Dec 8, 2026. More are added in batches; a program that isn't here still works with its own (What-If) DARS.
   Re-check with: node tools/fetch-programs.js <folder>, then node tools/check-programs.js <folder> (reports pages that changed).
   Same row shape as data/psu-minors.js: [name, page, page fingerprint, total credits, groups, rules]
     groups: [label, spec] — "all: …" every class · "pick 2: …" that many classes · "cr 20: …" that many credits · "adv 8" credits an advisor approves
             course ranges: "EC 410 TO 499"; "not …" excludes classes
     rules:  res = credits at PSU · grade = minimum · pnp: 0 = pass/no pass doesn't count · only / no = majors it's limited to / closed to
             also = other conditions, shown to the student as written rules to check
   A major lists only its major requirements: PSU's degree requirements (University Studies, B.A./B.S.) come from the student's own DARS.
   CampusPath checks these against the classes on the student's one DARS; only a DARS applies exceptions and substitutions. */
window.CAMPUSPATH_PROGRAMS = window.CAMPUSPATH_PROGRAMS || {};
window.CAMPUSPATH_PROGRAMS.psu = {
  checked: '2026-12-08', catalog: '2026–27', base: 'https://pdx.smartcatalogiq.com/en/2026-2027/bulletin/',
  majors: [
    ['Art History', 'college-of-the-arts/schnitzer-school-of-art-and-art-history-and-design/undergraduate-programs/art-history-b-a-b-s', '172ac9eb67e0', 58,
      [['Core: two of ArH 106/110, Art 104, Art 105', 'pick 2: ARH 106, 110, ART 104, 105'], ['Surveys', 'all: ARH 204, 205, 206'], ['Seminars', 'pick 2: ARH 401, 407, 410, 449'], ['Upper-division art history', 'pick 6: ARH 3**, 4**'], ['Advisor-approved art, design or liberal arts courses', 'adv 8']],
      { also: ['The core is two of three: ArH 106 or 110, Art 104, and Art 105 (ArH 106 and 110 count as one). 4 transferred ArH or Art credits can stand in for one.', 'If you transfer in other lower-division ArH classes, ask an advisor about waiving part of the survey.'] }],
    ['Black Studies', 'college-of-liberal-arts-and-sciences/black-studies/black-studies-b-a-b-s', '536b7f410063', 60,
      [['Core', 'all: BST 202, 396'], ['Seminar', 'pick 1: BST 407, 411, 413, 414, 415, 430, 440, 450, 466, 467, 484, 489'], ['One more BSt course numbered 411 or above', 'pick 1: BST 411 TO 499'], ['Lower-division Black Studies', 'cr 8: BST 1**, 2**'], ['Upper-division Black Studies', 'cr 24: BST 3**, 4**'], ['Related upper-division courses (advisor-approved)', 'adv 12']],
      { res: 30, pnp: 0, also: ['A 2.50 GPA in major courses is required.', 'At least 30 of the 60 major credits, or 45 of your total credits, must be taken at PSU.'] }],
    ['Communication', 'college-of-liberal-arts-and-sciences/communication/undergraduate-programs/communication-b-a-b-s', 'ad31cdc7f9db', 56,
      [['Required', 'all: COMM 300, 311'], ['Theory', 'pick 1: COMM 316, 326'], ['Electives numbered 410 or above', 'cr 12: COMM 410 TO 499'], ['More 400-level electives', 'cr 4: COMM 4**'], ['More upper-division electives', 'cr 12: COMM 3**, 4**'], ['Communication electives', 'cr 16: COMM ***']],
      { grade: 'C-', pnp: 0, also: ['At most 4 credits from Comm 401–409 (including internships) count toward the major.'] }],
    ['Criminology and Criminal Justice', 'college-of-urban-and-public-affairs/criminology-and-criminal-justice/undergraduate-program/criminology-and-criminal-justice-b-a-b-s', '83b83aea9aaa', 64,
      [['Core', 'all: CCJ 200, 230, 240, 310, 317, 320U, 330U, 340, 380, 420'], ['Upper-division CCJ electives', 'cr 16: CCJ 3**, 4**'], ['CCJ electives', 'cr 8: CCJ ***']],
      { grade: 'C-', pnp: 0, also: ['PSU lists 61–64 credits; transfer equivalents may carry different credits.', 'Some courses require senior standing.'] }],
    ['Economics', 'college-of-urban-and-public-affairs/economics/undergraduate-programs/economics-b-a-b-s', 'b7539973ca70', 60,
      [['Economics core', 'all: EC 201Z, 202Z, 312'], ['Intermediate microeconomics', 'pick 1: EC 311, 415'], ['Special interest course', 'pick 1: EC 427, 456, 457, 460, 469'], ['Statistics', 'all: STAT 243Z, 244'], ['Math', 'pick 1: EC 380, MTH 251Z'], ['Economics electives numbered 410 or above', 'cr 16: EC 410 TO 499 not EC 415'], ['More economics electives', 'cr 12: EC *** not EC 415']],
      { res: 24, grade: 'C-', pnp: 0, also: ['At least 24 upper-division credits must be taken in the department at PSU, with a 2.00 GPA there.', 'Up to 4 credits of Ec 418 count as an elective.'] }],
    ['History', 'college-of-liberal-arts-and-sciences/history/undergraduate-program/history-b-a-b-s', '10ddf699712c', 60,
      [['Required', 'all: HST 300, 490, 491'], ['Research seminar', 'pick 1: HST 492, 411'], ['Upper-division history electives', 'cr 24: HST 3**, 4**'], ['History electives (at most 20 lower-division)', 'cr 20: HST ***']],
      { res: 32, grade: 'C-', pnp: 0, also: ['At least 20 history credits must be 400-level (the required seminars count).', 'At most 20 lower-division history credits count.', 'With the chair’s approval, up to 8 credits of non-history electives taken at PSU may count.'] }],
    ['Philosophy', 'college-of-liberal-arts-and-sciences/philosophy/undergraduate-program/philosophy-b-a-b-s', '8296f703f85d', 56,
      [['Required', 'all: PHL 301U, 303U, 308U, 324U, 380'], ['400-level philosophy electives', 'cr 16: PHL 4**'], ['Philosophy electives', 'cr 20: PHL ***, BST 378, NAS 351U']],
      { res: 8, also: ['At most 4 credits of philosophy taken pass/no pass count.'] }],
    ['Sociology', 'college-of-liberal-arts-and-sciences/sociology/undergraduate-programs/sociology-b-a-b-s', '5f007f9d0efb', 53,
      [['Required', 'all: SOC 204Z, 301, 302, 397, 398'], ['Statistics', 'pick 1: STAT 243Z, SOC 396'], ['400-level sociology electives', 'cr 12: SOC 4**'], ['Sociology electives', 'cr 16: SOC ***']],
      { grade: 'C', also: ['Up to 10 elective credits in 200- or 300-level sociology may be pass/no pass.', 'Pass Soc 301 and Soc 302 with a C or better before taking the other required courses.', 'Soc 396 counts for statistics for sociology majors only.'] }],
  ],
  certificates: [
    ['Black Studies', 'college-of-liberal-arts-and-sciences/black-studies/black-studies-certificate', 'a80661b96544', 16,
      [['Diaspora list', 'pick 2: BST 199, 202, 203, 204, 206, 207, 212, 214, 221, 261, 299, 302U, 304, 316, 318U, 325U, 326U, 335U, 339U, 342U, 345U, 351U, 352U, 356U, 357U, 359U, 377U, 378, 396, 399, 407, 410, 411, 413, 414, 415, 419, 420, 421, 425, 426, 430, 440, 444, 450, 466, 484, 489'], ['Any Black Studies courses', 'pick 2: BST ***']],
      { also: ['Courses may be taken pass/no pass.'] }],
    ['Business Administration: Entrepreneurship', 'the-school-of-business/undergraduate-certificates/business-administration-entrepreneurship-undergraduate-certificate', '60e43fb6e744', 16,
      [['Required', 'all: FIN 310U, MKTG 338U'], ['Entrepreneurship', 'pick 1: MGMT 481, BA 346U'], ['Elective', 'pick 1: GSCM 439, MGMT 310, 428, 445']],
      { only: 'Business', also: ['Awarded with a business administration degree.', 'A business practicum or internship, or a course from another business certificate, can replace a class with advisor approval.'] }],
    ['Chicanx/Latinx Studies', 'college-of-liberal-arts-and-sciences/chicanx-latinx-studies/chicanx-latinx-studies-certificate', '1b4420e40280', 36,
      [['Core', 'all: CHLA 201, 301U, 302U, 303U'], ['Spanish', 'all: SPAN 301, 302'], ['400-level ChLa', 'cr 4: CHLA 4**'], ['300- or 400-level ChLa', 'cr 8: CHLA 3**, 4**']], {}],
    ['Comics Studies', 'college-of-liberal-arts-and-sciences/english/certificates/comics-studies-undergraduate-certificate', '94bbb88703d9', 24,
      [['Core', 'all: ENG 496'], ['Electives', 'pick 5: ART 297, 299, 356, 370, 399, 455, ENG 410, 497, JPN 344U, 345U, 346U, PHL 317U, WLL 383U, WR 300, 398, 400, 460, 462, 471']],
      { grade: 'C', also: ['All courses must be taken at PSU; no transfer credit.', 'A Pass also counts.', 'Art 299/399 and Eng 410 count only for the comics topics the Bulletin lists.'] }],
    ['Middle East Studies', 'college-of-urban-and-public-affairs/politics-and-global-affairs/international-studies/middle-east-studies-certificate', '1d0975a9c354', 24,
      [['Advisor-approved courses', 'adv 24']],
      { grade: 'C-', pnp: 0, also: ['All 24 credits are chosen with an advisor; there’s no fixed list.', 'Meeting PSU’s B.A. second language requirement counts as 4 of the 24 credits.', 'Study abroad courses can count through the Course Substitution process.'] }],
    ['Women’s Leadership', 'college-of-urban-and-public-affairs/politics-and-global-affairs/political-science/undergraduate-programs/womens-leadership-undergraduate-certificate', 'de397db446a4', 20,
      [['Core', 'all: PS 380U, 381U, WS 101'], ['Electives', 'pick 2: CCJ 350U, NAS 344, PA 312U, PS 425, 471, WS 307U, 424, 451']], {}],
  ],
};
