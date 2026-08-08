# CinemaSeat - Milestone 1 & 2 Checklist

## PROJECT STRUCTURE ANALYSIS

```
CUET_ByteBrains_IEEECS/
├── backend/
│   ├── src/
│   │   ├── server.js ✅ [Mostly done - has API endpoints]
│   │   ├── db.js ✅ [Connection pool]
│   │   └── worker.js ❌ [Empty - needs hold expiry cleanup]
│   ├── Dockerfile ✅ [Ready]
│   └── package.json ✅ [Updated]
├── frontend/
│   ├── index.html ✅ [Exists with HTML]
│   ├── css/
│   │   └── style.css ✅ [Styling done]
│   └── js/
│       ├── app.js ⚠️ [Structure exists, incomplete]
│       ├── apiService.js ❌ [Needs to be written]
│       ├── config.js ❌ [Needs config]
│       └── mockData.js ❌ [May not be needed]
├── database/
│   ├── init.sql ✅ [Complete schema]
│   └── seed.sql ✅ [Sample data]
├── tests/
│   ├── concurrency.js ❌ [Placeholder - Scenario A & B needed]
│   └── [unit tests] ❌ [Missing]
├── docker-compose.yml ✅ [Complete]
├── README.md ⚠️ [Minimal - needs completion]
├── DECISIONS.md ⚠️ [Minimal - needs 3 key decisions]
└── .env.example ✅ [Ready]
```

---

## MILESTONE 1: SYSTEM DESIGN (25 marks)
**Status: 70% Complete - Needs Documentation**

### What's ✅ Done:
- Architecture is implemented in code (database schema, API endpoints, services)
- Data models are clear (movies, theatres, showtimes, seats, bookings, payments, otps)
- API design is functional (11 endpoints implemented)
- Containerization is set up (Docker + docker-compose)

### What's ❌ Missing (Required):
1. **Architecture Diagram**
   - [ ] Create visual diagram showing:
     - Frontend → Backend → Database flow
     - Gateway integration
     - Service boundaries
     - Data flow for booking process
   - **File**: Add to README.md or create ARCHITECTURE.md

2. **System Design Document**
   - [ ] Explain how system avoids double-booking:
     - Row-level locking on seats
     - `seat_status` table with status tracking
     - Transactional safety
   - [ ] Explain hold expiry mechanism:
     - HOLD_TTL_SECONDS in environment
     - Background worker cleans up expired holds
   - [ ] Explain callback deduplication:
     - event_id tracking in `processed_events` table
   - **File**: Update README.md with "Design Decisions" section

3. **Database Design**
   - [ ] Diagram showing table relationships
   - [ ] Explain why `seat_status` is separate (isolation from seats)
   - [ ] Explain concurrency safety strategy
   - **File**: Update README.md with "Database Schema" section

---

## MILESTONE 2: IMPLEMENTATION (40 marks total)
### Breakdown: Functionality (25) + Code Quality & Testing (15)

---

## PART A: FUNCTIONALITY (25 marks)
**Status: 60% Complete**

### ✅ What's Working:
- [x] Docker setup (`docker compose up` ready)
- [x] Database initialization and seeding
- [x] API server starts on port 3000
- [x] GET /health endpoint
- [x] GET /api/movies
- [x] GET /api/showtimes with filters
- [x] GET /api/showtimes/:id/seats (seat map)
- [x] POST /api/seats/hold (seat holding logic)
- [x] POST /api/payment/charge (gateway integration)
- [x] POST /webhooks/payment (callback handler with deduplication)
- [x] POST /api/otp/send and /api/otp/verify

### ❌ What's Missing (CRITICAL):

#### 1. Frontend Integration (**MUST DO**)
- [ ] **Complete `frontend/js/apiService.js`**
  ```javascript
  // Needed functions:
  - api.getMovies()
  - api.getShowtimes(movieId, theatreId, date)
  - api.getSeatMap(showtimeId)
  - api.holdSeat(seatId, userId, phone)
  - api.initiatePayment(bookingRef, amount)
  - api.sendOtp(phone, bookingRef)
  - api.verifyOtp(bookingRef, code)
  - api.getBookingStatus(bookingRef)
  ```
  - **Impact**: Without this, frontend cannot call backend

- [ ] **Complete `frontend/js/app.js`**
  - [ ] Implement `onMovieSelect()` flow
  - [ ] Implement `onShowtimeSelect()` flow
  - [ ] Implement `onSeatSelect()` → hold seat
  - [ ] Implement payment flow → call gateway
  - [ ] Implement OTP verification flow
  - [ ] Implement booking confirmation
  - [ ] Add error handling and loading states
  - **Impact**: UI will be interactive and complete booking flow

- [ ] **Configure `frontend/js/config.js`**
  ```javascript
  // Should contain:
  - API_BASE_URL: "http://localhost:3000"
  - GATEWAY_URL: "http://localhost:9000"
  - etc.
  ```

#### 2. Backend Critical Gaps (**MUST DO**)
- [ ] **Implement `backend/src/worker.js`**
  - [ ] Background job to clean up expired holds every 30s
  - [ ] Query: holds with `hold_expires_at < NOW()`
  - [ ] Update: set status back to 'AVAILABLE'
  - [ ] Why: Seats won't be released if payment times out
  - **Impact**: High - without this, seats stay stuck HELD forever

- [ ] **Add Payment Timeout Handler**
  - Currently payment is "fire and forget"
  - If gateway callback never arrives, booking is orphaned
  - Need: Cancel booking if no callback within 5 minutes
  - **Impact**: Prevents orphaned bookings

- [ ] **Add Request Validation**
  - Validate phone number format
  - Validate seat existence
  - Validate showtime exists
  - **Impact**: Prevents invalid data in database

#### 3. Serve Frontend (**MUST DO**)
- [ ] **Update `backend/src/server.js`** to serve static files:
  ```javascript
  app.use(express.static('../frontend'));
  ```
  - Or: Create nginx reverse proxy in docker-compose
  - **Impact**: Users can access UI at `http://localhost:3000`

#### 4. Environment Configuration
- [ ] Ensure `.env` file is created with proper values
- [ ] Set `DATABASE_URL=postgresql://...`
- [ ] Set `GATEWAY_SECRET=z2p-2026-secret`
- [ ] Set `HOLD_TTL_SECONDS=300`

### Core Booking Path (End-to-End Test Needed):
```
User Flow:
1. Browse movies → GET /api/movies
2. Select movie & date → GET /api/showtimes?movieId=1&date=2026-08-09
3. View seat map → GET /api/showtimes/1/seats
4. Hold seat → POST /api/seats/hold
5. Send OTP → POST /api/otp/send
6. Verify OTP → POST /api/otp/verify
7. Pay → POST /api/payment/charge
8. [Gateway callback] → POST /webhooks/payment
9. Confirm booking → GET /api/bookings/bk_xxx
```

---

## PART B: CODE QUALITY & TESTING (15 marks)
**Status: 5% Complete**

### ❌ Unit Tests (CRITICAL)
- [ ] **Create `backend/tests/concurrency.test.js`**
  ```javascript
  Scenario A: One seat, many buyers
  - 100 concurrent hold requests for same seat
  - Verify: exactly 1 success, 99 rejections, oversell = 0
  - Check: seat map shows held only once
  ```

- [ ] **Create `backend/tests/duplicate-callback.test.js`**
  ```javascript
  Scenario: Duplicate payment callback
  - Send same event_id twice
  - Verify: first succeeds, second is silently ignored
  - Check: booking not double-confirmed
  ```

- [ ] **Create `backend/tests/hold-expiry.test.js`**
  ```javascript
  Scenario B: Abandoned hold
  - Hold a seat
  - Wait for TTL to expire
  - Verify: seat returns to AVAILABLE
  - Hold it again with different user
  - Verify: second hold succeeds
  ```

- [ ] **Create `backend/tests/unit/*`**
  - Database query functions
  - Payment validation
  - OTP validation
  - Deduplication logic

### ❌ Integration Tests
- [ ] Full booking flow from seat selection to confirmation
- [ ] Test with gateway control headers:
  - `X-Mock-Mode: deterministic`
  - `X-Mock-Force: fail`
  - `X-Mock-Force: duplicate`
  - `X-Mock-Force: race`

### ✅ Code Quality
- [ ] Add JSDoc comments to all functions
- [ ] Error handling: All endpoints should handle errors gracefully
- [ ] Input validation: Sanitize and validate all inputs
- [ ] Database: Use parameterized queries (already done ✅)
- [ ] Async/await: Use consistent async patterns (already done ✅)

---

## WHAT TO DO NOW (Priority Order)

### **IMMEDIATE (Do First - 1 hour):**
1. **Implement `frontend/js/apiService.js`** (20 min)
   - Copy the API client template below
   - Hook all endpoints

2. **Implement `backend/src/worker.js`** (15 min)
   - Cleanup expired holds every 30s

3. **Serve frontend from backend** (10 min)
   - Add `app.use(express.static('../frontend'))`

4. **Test docker-compose startup** (5 min)
   - `docker-compose up`
   - Hit `http://localhost:3000`

### **SHORT TERM (Next 2 hours):**
5. **Complete `frontend/js/app.js`** booking flow (45 min)
6. **Add unit tests for concurrency** (45 min)
7. **Test end-to-end booking** (30 min)

### **DOCUMENTATION (1 hour):**
8. **Update README.md** with:
   - Architecture diagram
   - How to run locally
   - Example API requests
   - Deployed URL (later)

9. **Update DECISIONS.md** with 3 key decisions

---

## KEY FILES TO EDIT

| File | Status | Priority | Effort |
|------|--------|----------|--------|
| `frontend/js/apiService.js` | ❌ | 🔴 CRITICAL | 20 min |
| `frontend/js/app.js` | ⚠️ | 🔴 CRITICAL | 45 min |
| `backend/src/worker.js` | ❌ | 🔴 CRITICAL | 15 min |
| `backend/src/server.js` | ✅ | 🟡 ENHANCE | 10 min |
| `tests/concurrency.js` | ❌ | 🟡 REQUIRED | 45 min |
| `README.md` | ⚠️ | 🟡 REQUIRED | 30 min |
| `DECISIONS.md` | ⚠️ | 🟢 NICE | 15 min |

---

## CODE TEMPLATES

### apiService.js Template:
```javascript
const API_BASE = 'http://localhost:3000';

const api = {
  async getMovies() {
    return fetch(`${API_BASE}/api/movies`).then(r => r.json());
  },

  async getShowtimes(movieId, theatreId, date) {
    const params = new URLSearchParams();
    if (movieId) params.append('movieId', movieId);
    if (theatreId) params.append('theatreId', theatreId);
    if (date) params.append('date', date);
    return fetch(`${API_BASE}/api/showtimes?${params}`).then(r => r.json());
  },

  async getSeatMap(showtimeId) {
    return fetch(`${API_BASE}/api/showtimes/${showtimeId}/seats`).then(r => r.json());
  },

  async holdSeat(seatId, userId, phone) {
    return fetch(`${API_BASE}/api/seats/hold`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seatId, userId, phone })
    }).then(r => r.json());
  },

  async initiatePayment(bookingRef, amount) {
    return fetch(`${API_BASE}/api/payment/charge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingRef, amount })
    }).then(r => r.json());
  },

  // ... etc for other endpoints
};
```

### worker.js Template:
```javascript
const db = require('./db');

async function cleanupExpiredHolds() {
  try {
    const result = await db.query(`
      UPDATE seat_status
      SET status = 'AVAILABLE', held_by = NULL
      WHERE status = 'HELD' AND hold_expires_at < NOW()
    `);
    console.log(`Cleaned up ${result.rowCount} expired holds`);
  } catch (err) {
    console.error('Cleanup error:', err);
  }
}

// Run every 30 seconds
setInterval(cleanupExpiredHolds, 30000);
console.log('Worker started - cleanup running every 30s');
```

---

## JUDGING HOOKS (Must Have)

From problem statement:
1. ✅ `GET /health` returns 200 in <1s
2. ⚠️ `HOLD_TTL_SECONDS` read from environment
3. ❌ README lists exact request for holding a seat & fetching seat map
4. ⚠️ `docker compose up` works from clean clone

---

## Success Criteria

**Milestone 1 Complete When:**
- [ ] Architecture diagram in README
- [ ] Design decisions documented
- [ ] Data model explained
- [ ] Concurrency strategy described

**Milestone 2 Complete When:**
- [ ] `docker compose up` starts all services
- [ ] Frontend loads at http://localhost:3000
- [ ] Can browse movies → select showtime → view seats
- [ ] Can hold a seat (1 user succeeds, others rejected)
- [ ] Can complete payment flow
- [ ] Hold expires after HOLD_TTL_SECONDS
- [ ] 100 concurrent requests on same seat → 1 success, 99 rejections
- [ ] Duplicate callbacks are silently ignored
- [ ] Unit tests pass
- [ ] README complete with examples

