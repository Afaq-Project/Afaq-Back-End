# Technical Audit & Root-Cause Analysis Report: Opportunity & Matching APIs

**Date:** October 27, 2026  
**Author:** AI Engineering & Architecture Team  
**Review Target:** `Afaq-backend` (NestJS) & `Afaq-AI-Service` (FastAPI)  
**Reference Report:** *"مشكلات واجهة برمجة الفرص والمطابقة"* (Oct 25, 2026 by @Abdullah Abusharekh)  

---

## 1. Executive Summary

A comprehensive forensic audit of `Afaq-backend`, `Afaq-AI-Service`, their live PostgreSQL databases, and API specification contracts (`Levora_API.postman_collection.json` and SpecKit markdown contracts) was performed.

### Verdict Summary
- **Overall Accuracy:** All **14 reported issues are 100% verified and valid**. None are mere misunderstandings or errors by the frontend team.
- **Root Cause of the English Blocker (Issues 1, 2, 3, 13):**
  1. Profile mutations in `Afaq-backend` update database fields (`completion_pct`, `is_matchable`, `matching_version`), but **never trigger** `Afaq-AI-Service`'s matching endpoint (`POST /api/v1/matching/user`).
  2. Batch matching only ever ran on **2026-10-21 (15:25–15:43 UTC)** against the only source available at that time: `almin7` (an Arabic scholarship source containing 52 opportunities).
  3. The 4 English sources (`opportunitydesk`, `scholars4dev`, `youthop`, `scholarshipscorner`, totaling 476 opportunities) were scraped on **2026-10-22 (13:33–13:56 UTC)**, but scraping completion does not trigger matching. Hence, zero English opportunities were ever evaluated or scored for any user.
  4. The database currently contains **141 total match scores, and 100% of them are from `almin7`**. Because the English frontend filters out titles containing Arabic script, users see 0 matches.
- **Root Cause of Data Incompleteness (Issues 4, 5, 6, 7):**
  The generic `WordPressApiAdapter` used for `opportunitydesk`, `youthop`, and `scholarshipscorner` extracts neither `eligibility` nor `organization`, and prioritizes WordPress's auto-generated `excerpt.rendered` (which truncates at ~55 words and appends `[…]`) over the full article text in `content.rendered`.
- **Root Cause of Filter & Response Structure Failures (Issues 8, 9, 10, 11, 14):**
  - Parameter naming diverges between frontend expectations and NestJS DTO class-validators.
  - In PostgreSQL, `deadline >= deadline_from` drops all 167 opportunities where `deadline IS NULL`.
  - In `TransformInterceptor`, `isPaginated()` checks for `'pagination' in meta`. Because `RecommendationsService` returns `meta: { page, limit, total, pages, synced_at }` without a nested `pagination` object, the interceptor fails the check and wraps the payload into `data: { data: [...], meta }`.
  - No parameter or endpoint exists to query the match score of an individual opportunity.

---

## 2. Issues Assessment Matrix: Validity & Classification

| # | Issue Title | Target System | Classification | Frontend Misunderstanding? | Status |
|:---:|:---|:---|:---:|:---:|:---:|
| **1** | Recalculation Not Triggered After Profile Edit | `Afaq-backend` | **Architectural Gap** | **No** (Valid Defect) | Confirmed |
| **2** | Matching Only Calculated for Arabic Opportunities | `Afaq-AI-Service` | **Pipeline Execution Gap** | **No** (Valid Defect) | Confirmed |
| **3** | No `language` Field or Filter on Opportunities | Both / Database | **Schema & Filter Gap** | **No** (Valid Defect) | Confirmed |
| **4** | `eligibility` is `{}` on `/opportunities/:id` | `Afaq-AI-Service` Scraper | **Data Ingestion Defect** | **No** (Valid Defect) | Confirmed |
| **5** | Missing Required Documents Field | Both / Database | **Data Model Gap** | **No** (Valid Defect) | Confirmed |
| **6** | `scholarshipscorner` Description Truncated `[…]` | `Afaq-AI-Service` Scraper | **Adapter Logic Defect** | **No** (Valid Defect) | Confirmed |
| **7** | `organization` is `null` Across Most Opportunities | `Afaq-AI-Service` Scraper | **Adapter Ingestion Defect** | **No** (Valid Defect) | Confirmed |
| **8** | Query Parameter Mismatches (`search`, `type`, etc.) | `Afaq-backend` DTOs | **API Contract Mismatch** | **No** (Valid Defect) | Confirmed |
| **9** | Missing "Open Only" Filter & Aggregation Endpoint | `Afaq-backend` Recommendations | **Design / Contract Gap** | **No** (Valid Defect) | Confirmed |
| **10** | `deadline_from` Drops Opportunities Without Deadline | `Afaq-backend` Filter Builder | **SQL / Filter Defect** | **No** (Valid Defect) | Confirmed |
| **11** | Response Envelope Double-Nesting & Stale Breakdown | `Afaq-backend` & Postman | **Interceptor & Doc Defect** | **No** (Valid Defect) | Confirmed |
| **12** | Undocumented Types (`exchange_program`) & Zero Examples | API Specs / Postman | **Documentation Gap** | **No** (Valid Defect) | Confirmed |
| **13** | `isMatchable: false` Inconsistency with Live Matches | Cross-Service Logic | **Contract Synchronization Defect**| **No** (Valid Defect) | Confirmed |
| **14** | No Endpoint/Filter for Single Opportunity Match | `Afaq-backend` Gateway | **Missing Endpoint** | **No** (Valid Defect) | Confirmed |

---

## 3. Deep-Dive on Specific Issues

### 3.1 Issue 5: Required Documents (`requiredDocuments`)

#### Analysis of Schema and Service Pipelines
1. **Database Schema:**
   Inspecting `Afaq-backend/prisma/ai-schema.prisma` and `Afaq-AI-Service/prisma/schema.prisma` confirms the `CleanedOpportunity` model definition:
   ```prisma
   model CleanedOpportunity {
     id                 String         @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
     raw_opportunity_id String         @unique @map("raw_opportunity_id") @db.Uuid
     source_id          String?        @map("source_id") @db.Uuid
     title              String         @db.Text
     organization       String?        @db.Text
     opportunity_type   String?        @db.Text
     description        String?        @db.Text
     eligibility        Json?
     location           String?        @db.Text
     is_remote          Boolean?
     funding_type       String?        @db.Text
     deadline           DateTime?
     application_url    String?        @db.Text
     source_url         String         @db.Text
     country            String?        @db.Text
     study_levels       String[]       @default([])
     fields_of_study    String[]       @default([])
     // ... status, error_message, content_hash, timestamps
   }
   ```
   There is **no `required_documents` or `requiredDocuments` column, JSON field, or relation**.
2. **AI Extraction Pipeline:**
   In `Afaq-AI-Service/src/modules/matching/services/requirement_extractor.py`, NLP extraction targets only:
   - `NATIONALITY`
   - `EDUCATION_LEVEL`
   - `GPA`
   - `AGE`
   - `LANGUAGE`
   - `EXPERIENCE`
   - `FINANCIAL_NEED`
   - `FIELD_OF_STUDY`
   No extraction rule exists for documents (e.g., transcripts, letters of recommendation, passports, motivation letters).
3. **Backend Service Behavior:**
   In `Afaq-backend/src/modules/opportunities/opportunities.service.ts` (`findById`), the repository queries `CleanedOpportunity` directly from the AI database. Because the field does not exist, `GET /opportunities/:id` cannot provide required documents.

#### Validity Determination
**100% Valid Defect.** The frontend expectation of having required documents (or `requiredDocuments: [{ name, documentTypeId }]`) is justified because the detail UI needs to display actionable document checklists. The backend and AI schemas omitted this capability entirely.

---

### 3.2 Issue 7: `organization` Field is `null` in Most Opportunities

#### Database Evidence
A forensic query across all 528 records in `cleaned_opportunities` reveals:
- Total opportunities: **528**
- Opportunities with `organization IS NULL`: **274 (51.89%)**
- Source breakdown:
  - `opportunitydesk`: **145 out of 145 are `null` (100%)**
  - `scholarshipscorner`: **100 out of 100 are `null` (100%)**
  - `scholars4dev`: 17 are `null`, 64 populated
  - `youthop`: 12 are `null`, 138 populated
  - `almin7`: 0 are `null`, 52 populated

#### Root Cause Analysis
1. `opportunitydesk` and `scholarshipscorner` use `WordPressApiAdapter` (`Afaq-AI-Service/src/modules/scraping/adapters/wordpress_api_adapter.py`).
2. In `WordPressApiAdapter.parse()`, the adapter parses `title`, `content`, `excerpt`, `description`, `source_url`, `published_at`, `categories`, and `fields_of_study`. It does **not** map or extract `organization`:
   ```python
   return {
       "title": title_rendered,
       "description": description,
       "content": content_rendered,
       "source_url": source_url,
       "published_at": published_at,
       "categories": category_names,
       "fields_of_study": fields_of_study,
       "raw_payload": raw_item,
   }
   ```
3. In `CleaningService.clean()` (`Afaq-AI-Service/src/modules/scraping/services/cleaning_service.py`):
   ```python
   organization = clean_text(clean_html(raw_data.get("organization"))) or None
   ```
   Because `raw_data.get("organization")` is `None`, `organization` is stored as `NULL` in the database.

#### Validity Determination
**100% Valid Defect.** More than half the database records are missing host/organization names because the adapter never attempts to extract them from author metadata, tags, or content headings.

---

### 3.3 Issue 9: `/recommendations/*` Missing "Open Only" Filter & Actual API Parameters

#### Full Inventory of Present API Parameters in `ListMatchesDto`
In `Afaq-backend/src/modules/recommendations/dto/list-matches.dto.ts`, the endpoint accepts:
1. `page?: number` — Page number (default: `1`, minimum: `1`).
2. `limit?: number` — Items per page (default: `20`, min: `1`, max: `100`).
3. `min_score?: number` — Minimum match score filter (min: `1`, max: `100`).
4. `sort?: string` — Sorting option: `score_desc`, `score_asc`, or `calculated_at_desc` (default: `score_desc`).
5. `calculated_after?: string` — ISO 8601 datetime to filter matches calculated after a certain timestamp.
6. `include_expired?: boolean` — Boolean flag (default: `false`).
7. **Inherited Parameters from `ListOpportunitiesDto`:**
   - `q?: string` — Keyword search on `title` and `description`.
   - `country?: string` — Exact match country filter.
   - `opportunity_type?: string` — Exact match opportunity type.
   - `funding_type?: string` — Exact match funding type.
   - `is_remote?: boolean` — Remote filter.
   - `deadline_from?: string` — ISO 8601 datetime.
   - `deadline_to?: string` — ISO 8601 datetime.
   - `source_id?: string` — Source UUID.
   - `study_levels?: string` — Comma-separated study levels (`hasSome`).
   - `fields_of_study?: string` — Comma-separated fields of study (`hasSome`).

*Forbidden / Rejected Parameters:* `user_id`, `fields`.

#### Technical Analysis: Why the Frontend Experienced an Issue
1. **The Backend Default Behavior:**
   In `RecommendationsRepository.buildWhere()` (`Afaq-backend/src/modules/recommendations/recommendations.repository.ts`):
   ```typescript
   if (!dto.include_expired) {
     const now = new Date();
     const expiredRule = {
       OR: [{ deadline: null }, { deadline: { gte: now } }],
     };
     // ... appended to where clause
     opportunityWhere.status = { notIn: INACTIVE_OPPORTUNITY_STATUSES };
   }
   ```
   When `include_expired` is omitted or `false`, the repository filters out past deadlines.
2. **Why Dashboard Counts Are Skewed:**
   - **No Dashboard Aggregation Endpoint:** The Dashboard needs total counts of matches broken down into tiers: `strong` (≥70%), `possible` (40–69%), and `low` (<40%) for the user's active language and actionable opportunity types.
   - **Absence of Language and Segment Filters:** All 11 matches currently in `match_scores` are Arabic opportunities. The English frontend filters them out client-side. When the dashboard reads a paginated list of matches, it receives items that it discards, resulting in zero visible cards and incorrect counts.
   - To get accurate counts, the frontend would have to fetch all pages of recommendations and manually filter them in JavaScript.

#### Validity Determination
**100% Valid Architectural Gap.** While `include_expired: false` exists, the lack of language segmentation, opportunity type filters aligned with frontend naming, and a dedicated aggregation endpoint (`GET /recommendations/summary`) forces the frontend into fragile client-side filtering.

---

### 3.4 Issue 10: `/opportunities` `deadline_from` Excludes Null Deadlines

#### Analysis of Code & SQL Behavior
1. In `Afaq-backend/src/modules/opportunities/opportunity-filter.builder.ts`:
   ```typescript
   if (dto.deadline_from || dto.deadline_to) {
     where.deadline = {};
     if (dto.deadline_from) {
       where.deadline.gte = new Date(dto.deadline_from);
     }
     if (dto.deadline_to) {
       where.deadline.lte = new Date(dto.deadline_to);
     }
   }
   ```
2. **PostgreSQL Execution Semantics:**
   When Prisma translates `where.deadline.gte = ...` to SQL:
   ```sql
   WHERE "deadline" >= '2026-10-27T00:00:00.000Z'
   ```
   In three-valued SQL logic, if `deadline` is `NULL`, `NULL >= '2026-10-27'` evaluates to `UNKNOWN` (falsy in a `WHERE` clause).
3. **Database Statistics:**
   - Total opportunities: **528**
   - Opportunities with `deadline IS NULL`: **167 (31.63%)**
   - Opportunities with a set deadline: **361 (68.37%)**
4. When the browse page supplies `deadline_from = today` to show current and future opportunities, all 167 rolling/ongoing opportunities are dropped from the query result.
5. In contrast, `RecommendationsRepository` explicitly handled this via:
   `OR: [{ deadline: null }, { deadline: { gte: now } }]`.
   `opportunity-filter.builder.ts` failed to include `deadline: null`.

#### Validity Determination
**100% Valid Filter Defect.** Applying `deadline_from` unconditionally purges nearly a third of all catalog opportunities.

---

### 3.5 Issue 11: Contract and Response-Shape Mismatch on `/recommendations/matches*`

#### Detailed Breakdown of Response Structure & Interceptor Logic
1. **The Contract in `Levora_API.postman_collection.json` and Spec 009:**
   ```json
   {
     "statusCode": 200,
     "message": "Matches retrieved successfully",
     "data": [
       {
         "opportunity_id": "uuid",
         "score_pct": 87,
         "score_breakdown": { "study_level": 30, "field": 40, "country": 17 },
         "calculation_version": 1,
         "calculated_at": "2026-10-05T10:00:00.000Z"
       }
     ],
     "meta": { "page": 1, "limit": 20, "total": 42, "pages": 3, "synced_at": "..." },
     "timestamp": "..."
   }
   ```
2. **The Live Interceptor Code:**
   In `Afaq-backend/src/common/interceptors/transform.interceptor.ts`:
   ```typescript
   interface PaginatedShape {
     data: unknown[];
     meta: {
       pagination: {
         total: number;
         page: number;
         limit: number;
         totalPages: number;
         hasNext: boolean;
         hasPrev: boolean;
       };
     };
   }

   function isPaginated(value: unknown): value is PaginatedShape {
     return (
       value !== null &&
       typeof value === 'object' &&
       'data' in value &&
       'meta' in value &&
       typeof (value as Record<string, unknown>).meta === 'object' &&
       'pagination' in
         ((value as Record<string, unknown>).meta as Record<string, unknown>)
     );
   }
   ```
3. **Why Double-Nesting Occurs:**
   - `OpportunitiesService.findMany()` returns `{ data, meta: { pagination: { ... } } }`. Here, `'pagination' in meta` is `true`. `TransformInterceptor` hoists `meta` to the root: `{ statusCode: 200, data: [...], meta: { pagination: ... } }`.
   - `RecommendationsService.getMatches()` returns:
     ```typescript
     const result: MatchListResponseDto = {
       data: data.map((d) => toMatchDto(d)),
       meta: { page, limit, total, pages, synced_at },
     };
     ```
   - Because `meta` lacks the `pagination` property, `isPaginated()` returns `false`.
   - The interceptor falls back to wrapping the entire return object under `data`:
     ```json
     {
       "statusCode": 200,
       "message": "Matches retrieved successfully",
       "data": {
         "data": [ ... ],
         "meta": { "page": 1, "limit": 20, "total": 11, "pages": 1, "synced_at": "..." }
       },
       "timestamp": "..."
     }
     ```
4. **Live Score Breakdown Structure:**
   The Postman collection examples display `{ "study_level": 30, "field": 40, "country": 17 }`.
   However, the Python Matching Engine (`FeedRanker` and `MatchCalculator`) stores:
   ```json
   "score_breakdown": {
     "total_score": 100.0,
     "is_preliminary": true,
     "category_scores": [
       { "category": "field_of_study", "weight": 30.0, "score": null, "is_applicable": false, "reason": "..." },
       { "category": "opportunity_requirements", "weight": 25.0, "score": null, "is_applicable": false, "reason": "..." },
       { "category": "gpa", "weight": 20.0, "score": null, "is_applicable": false, "reason": "..." },
       { "category": "language", "weight": 15.0, "score": null, "is_applicable": false, "reason": "..." },
       { "category": "experience", "weight": 10.0, "score": null, "is_applicable": false, "reason": "..." }
     ]
   }
   ```

#### Validity Determination
**100% Valid Defect.** The backend service returns an inconsistent pagination shape that triggers double-wrapping by the global interceptor, and the Postman documentation shows an obsolete schema.

---

### 3.6 Issue 14: Verifying Whether Any Existing Filter Addresses Single Opportunity Match

#### Verification Against Code & Endpoints
1. **Existing Recommendations Endpoints:**
   In `Afaq-backend/src/modules/recommendations/recommendations.controller.ts`:
   - `GET /recommendations/matches`
   - `GET /recommendations/matches-with-opportunities`
   Neither route accepts a path parameter for `:opportunityId`.
2. **Verification of Query Parameters:**
   Can a client pass `?opportunity_id=<UUID>` or `?id=<UUID>` to filter the list down to 1 item?
   - In `ListMatchesDto` (`Afaq-backend/src/modules/recommendations/dto/list-matches.dto.ts`), there is **no `opportunity_id` or `id` field**.
   - NestJS uses `ValidationPipe({ whitelist: true })`. Any undeclared query parameter passed in the request is **silently stripped**.
   - Even if bypassed, `RecommendationsRepository.buildWhere()` does not query `where.opportunityId`.
3. **Verification of Opportunity Endpoints:**
   Does `GET /opportunities/:id` return the score?
   - In `OpportunitiesController.findById()` (`Afaq-backend/src/modules/opportunities/opportunities.controller.ts#L54`), the endpoint calls `opportunitiesService.findById(id, fields)`.
   - `findById()` executes a simple `findUnique` against `CleanedOpportunity`. It does not extract the user's JWT, nor does it query `match_scores`.
4. **Underlying AI Service Capability:**
   The Python service already implements:
   - `POST /api/v1/matching/calculate` with payload `{"user_id": "...", "opportunity_id": "..."}`.
   - The PostgreSQL database has a unique index on `match_scores(user_id, opportunity_id)`.
   However, `Afaq-backend` never exposed an endpoint to fetch this single record.

#### Validity Determination
**100% Valid Architectural Gap.** No existing filter or query parameter can satisfy this requirement. A user navigating directly to `/discover/:id` (via external link or bookmark) cannot view their match percentage without a dedicated endpoint or join.

---

## 4. Root Causes for Remaining Issues (1–4, 6, 8, 12, 13)

### Issue 1: Recalculation Not Triggered After Profile Edit
- `ProfileService.recalculate(userId)` recalculates `completionPct`, sets `isMatchable`, and increments `matchingVersion` in `user_profiles`.
- **Root Cause:** It contains no outbound HTTP call or event emitter targeting `Afaq-AI-Service` (`POST /api/v1/matching/user`), nor does it clear Redis cache keys.

### Issue 2: Matching Only Calculated for Arabic Opportunities
- In `match_scores`, all 141 rows belong to source `almin7`.
- **Root Cause:** The batch rematch was executed on 2026-10-21 when only `almin7` existed. The 4 English sources were scraped on 2026-10-22, but `ScraperService.run()` does not trigger matching upon completing a scrape run.

### Issue 3: No `language` Field for Opportunities
- **Root Cause:** `CleanedOpportunity` in Prisma contains no `language` column. Scrapers do not tag the content language, and no DTO filter exists. The frontend is forced to check Arabic Unicode ranges (`[\u0600-\u06FF]`) on title strings.

### Issue 4: `eligibility` is `{}`
- **Root Cause:** 410 out of 528 opportunities (77.65%) have `eligibility = {}` (100% of `opportunitydesk`, `youthop`, and `scholarshipscorner`). These sources use `WordPressApiAdapter`, which has no field extraction for eligibility.

### Issue 6: `scholarshipscorner` Description Truncated With `[…]`
- **Root Cause:** 100 out of 100 records from `scholarshipscorner` end with `[…]` (lengths 325–412 characters). In `WordPressApiAdapter.parse()`, line 171 uses `(excerpt_rendered or content_rendered)`. Because WordPress provides an auto-truncated `excerpt.rendered` ending in `[…]`, it is picked over the full body text in `content_rendered`.

### Issue 8: Query Parameters Missing on `/opportunities` & `/recommendations`
- **Root Cause:** Frontend queries use `search`, `type`, `field`, and `funding`. The backend DTOs only accept `q`, `opportunity_type`, `fields_of_study`, and `funding_type`. ValidationPipe strips the frontend's parameters. Furthermore, `q` searches only `title` and `description`, omitting `organization`.

### Issue 12: Contract Documentation Mismatches & Omitted Types
- **Root Cause:** `Levora_API.postman_collection.json` has 0 examples for opportunity endpoints. Live data contains 8 distinct types (`scholarship`, `fellowship`, `grant`, `internship`, `training`, `exchange_program`, `competition`, `volunteering`), while documentation only referenced 3.

### Issue 13: `isMatchable` Inconsistency
- **Root Cause:** In `Afaq-AI-Service`, `FeedRanker` intentionally runs preliminary matching (`is_preliminary = true`) even when `is_matchable == false`. The user was assigned 11 matches while their profile was incomplete. When the user later completed their profile, no recalculation was triggered, leaving the old preliminary matches unchanged.

---

## 5. Architectural Remediation Plan

```mermaid
flowchart TD
    subgraph Frontend["Afaq-Front-end"]
        UI_Prof["User Profile Updates"]
        UI_Disc["Discover & Detail Views"]
    end

    subgraph Backend["Afaq-backend (NestJS)"]
        ProfServ["ProfileService.recalculate()"]
        MatchGW["Recommendations Module"]
        FilterBuild["opportunity-filter.builder.ts"]
        TransInt["TransformInterceptor"]
    end

    subgraph AIService["Afaq-AI-Service (FastAPI)"]
        MatchAPI["POST /api/v1/matching/user"]
        Scraper["ScraperService.run()"]
        WPAdapter["WordPressApiAdapter"]
        MatchDB[("match_scores")]
        OppDB[("cleaned_opportunities")]
    end

    UI_Prof -->|1. Updates Profile| ProfServ
    ProfServ -->|2. Trigger Rematch (NEW)| MatchAPI
    MatchAPI -->|3. Calculate & Persist| MatchDB
    ProfServ -->|4. Invalidate Cache| MatchGW
    
    Scraper -->|5. Ingest Opportunities| OppDB
    Scraper -->|6. Trigger Opportunity Match (NEW)| MatchAPI
    
    WPAdapter -->|Fix: Full content, org & elig| OppDB
    FilterBuild -->|Fix: OR deadline IS NULL| OppDB
    TransInt -->|Fix: Standardize meta.pagination| MatchGW
    
    UI_Disc -->|Query Match by ID (NEW)| MatchGW
    MatchGW -->|Fetch Single Score| MatchDB
```

### Action Items for `Afaq-backend`
1. **Trigger Rematch on Profile Updates:**
   In `ProfileService.recalculate(userId)`, add an HTTP dispatch or job queue event calling `Afaq-AI-Service` at `POST /api/v1/matching/user` with `{"user_id": userId}`. Invalidate Redis cache keys under `CACHE_PREFIX_MATCHES` and `CACHE_PREFIX_COMBINED`.
2. **Align Response Pagination Shape:**
   In `RecommendationsService`, wrap pagination metadata in `meta: { pagination: { total, page, limit, totalPages, hasNext, hasPrev } }` to match `OpportunitiesService`, allowing `TransformInterceptor` to unwrap the response correctly.
3. **Correct `deadline_from` Logic:**
   Update `opportunity-filter.builder.ts` to include null deadlines when filtering by `deadline_from`:
   ```typescript
   if (dto.deadline_from) {
     where.OR = [
       { deadline: { gte: new Date(dto.deadline_from) } },
       { deadline: null }
     ];
   }
   ```
4. **Implement Single Opportunity Match Endpoint:**
   Add `GET /recommendations/matches/:opportunityId` (or return `match_score` inside `GET /opportunities/:id` for authenticated requests).
5. **Support Parameter Aliases and Search Expansion:**
   Allow `search`, `type`, `field`, and `funding` as accepted aliases in `ListOpportunitiesDto` and `ListMatchesDto`. Expand `q` to search `organization`.

### Action Items for `Afaq-AI-Service`
1. **Trigger Matching Upon Scraping:**
   In `ScraperService.run()`, invoke `MatchingService.match_opportunity()` for newly inserted opportunities or schedule a full background rematch.
2. **Fix `WordPressApiAdapter`:**
   - In `WordPressApiAdapter.parse()`, prefer `content_rendered` over `excerpt_rendered` when `description` is unmapped to prevent `[…]` truncations.
   - Extract `organization` from post metadata, author, or tags.
   - Extract `eligibility` using structured HTML section targeting or LLM enrichment.
3. **Add `language` Column:**
   Add a `language` column (e.g., `'ar'`, `'en'`) to `CleanedOpportunity`, populate it during ingestion via `langdetect` or source metadata, and expose it through filter parameters.
