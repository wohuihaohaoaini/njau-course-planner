# Task 5 Report: Read-Only Offering Catalog API

## Implementation

- Added `GET /api/v1/offerings` with required `academic_year`, `term`, and `campus` query parameters and optional `profile` filtering.
- Queries only `PUBLISHED` records. Availability is based on the exact academic year and term before campus/profile filtering.
- Campus results include the requested campus and `CAMPUS_UNSPECIFIED`; source versions are unique and sorted.
- The response schema exposes only public offering fields and never exposes identifiers, source digests, source row numbers, filesystem paths, or student data.
- Registered the route in the application, producing its FastAPI OpenAPI operation and validation schema.

## TDD

- RED: `.venv/Scripts/python.exe -m pytest tests/api/test_offerings.py -q` failed with eight expected `404 Not Found` assertions before the route existed.
- GREEN: the focused suite passes after the route implementation.

## Verification

- `.venv/Scripts/python.exe -m pytest tests/api/test_offerings.py -q` - 8 passed.
- `.venv/Scripts/python.exe -m pytest tests/api -q` - 90 passed.
- `.venv/Scripts/ruff.exe check app tests/api/test_offerings.py` - all checks passed.
- `git diff --check` - passed.
- OpenAPI inspection confirmed `/api/v1/offerings` with `200` and `422` responses.

## Concerns

- None.

## Review Fix: Exact Term Query Validation

### RED

- Added API coverage for exact textual terms, coercion-prone values, omitted required catalog filters, OpenAPI term schema, and no-write assertions for both empty result branches.
- `.venv/Scripts/python.exe -m pytest tests/api/test_offerings.py -q` failed as expected: `1.0`, `01`, `+1`, and whitespace-padded `1` returned `200`; the OpenAPI schema advertised integer bounds rather than an enum.

### GREEN

- Added a `BeforeValidator` that accepts only raw query strings `"1"` and `"2"`, then returns integer values for the route and response.
- Retained `Literal[1, 2]` in the query type so FastAPI publishes an integer enum in OpenAPI.
- `.venv/Scripts/python.exe -m pytest tests/api/test_offerings.py -q` - 20 passed.
- `.venv/Scripts/python.exe -m pytest tests -q` - 283 passed in 35.09s.
- `.venv/Scripts/ruff.exe check app tests` - all checks passed.
- `git diff --check` - passed.
