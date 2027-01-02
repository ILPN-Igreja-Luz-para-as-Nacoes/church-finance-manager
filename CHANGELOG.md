# Changelog

## 0.7.1 - 2027-01-02

### Changed
- Event drop-downs on Income and Expenses also show the ministry, or "Church-wide".

## 0.7.0 - 2027-01-02

### Fixed
- "Google Sheets is busy": all tabs are now read with one request, and a busy answer is retried for a few seconds.

### Changed
- Event drop-downs on Income and Expenses show year, campus and status, most recent first.
- Events are sorted by campus, date (most recent first) and name; submitted proposals by campus, year and ministry. Both are marked with the campus color.

## 0.6.0 - 2027-01-01

### Added
- Balance (income less expenses) on the proposal form and proposal screen.
- The submission switch also accepts the previous year.

### Changed
- Ministries are sorted by campus, then name, and marked with the campus color.
- The budget preview column "Net" is now "Balance" in English.

## 0.5.0 - 2027-01-01

### Added
- Budget preview: monthly income, expenses and net from budget submissions, for Admin, Editor, Auditor and Board Member.

### Changed
- Drop-down lists are sorted alphabetically. Months, years and report periods keep their natural order.
- Proposal screen is sorted by month, event, income then expense; expense amounts are red.

## 0.4.0 - 2026-12-30
Phase 4: budget proposals and audit.

### Added
- Submission switch per campus (Admin and Editor), off by default, to accept proposals outside October and November.
- Budget proposals per ministry with income, expenses and new events; "Delayed" flag for November submissions.
- Review flow: Submitted, In Review, Approved (as is), Approved with notes or Denied. Approval creates the forecasts.
- Audit questions on expenses, with replies and closing.

### Changed
- Existing spreadsheets get the new tabs and the new Events column automatically.

## 0.3.0 - 2026-12-30
Phase 3: forecasts and reports.

### Added
- Income and expense budget forecasts per month, optionally repeated over up to 24 months.
- Monthly exchange rates.
- Reports: projected vs actual (with same month across years), categories with drill-down, variances, trends, events, campus comparison and reimbursements by person.
- Year-to-date budget spent and year-end projection.
- Currencies are shown separately, or converted on request.

## 0.2.0 - 2026-12-29
Phase 2: ministries, categories, events and records.

### Added
- Ministries per campus.
- Income and expense categories, with one level of sub-category ("Parent > Child").
- Events per campus, owned by a ministry or church-wide, marked "Unplanned" when added during their own year.
- Income and expense records with filters and totals per currency; refunds set the final amount.
- "Refunded to" and notes are never sent to the Public role.

### Changed
- Ministry Leader is now assigned per ministry. Existing leaders must be assigned again.
- A campus currency is locked once it has records.
- The spreadsheet gets the new tabs automatically.

## 0.1.0 - 2026-12-29
Phase 1: foundation.

### Added
- Google sign-in with server-side sessions.
- Roles: Admin, and per campus Editor, Auditor, Board Member, Ministry Leader and Public.
- Campus management (short name, name, color, currency).
- User management for Admins; Public access grants for Editors.
- Portuguese (Brazil), English and French.
- Public home page, Privacy Policy and Terms of Service.
- Version number in the footer and this changelog screen.
- GitHub Actions deployment to Netlify (Development and Production).
