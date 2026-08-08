import { useEffect, useMemo, useState } from "react";
import { API } from "./api.js";
import "./App.css";

// PART 75 — screens
//   movies → showtimes → seat map → hold + countdown → phone → OTP
//         → pay → processing → confirmed
// PART 77 — seat map poll every 2s
// PART 78 — booking poll every 1.5s, stop on CONFIRMED / PAYMENT_FAILED / EXPIRED

const FINAL_BOOKING_STATUSES = new Set([
  "CONFIRMED",
  "PAYMENT_FAILED",
  "EXPIRED",
]);

export default function App() {
  const [screen, setScreen] = useState("movies");
  const [movies, setMovies] = useState([]);
  const [movieError, setMovieError] = useState("");
  const [movie, setMovie] = useState(null);
  const [showtimes, setShowtimes] = useState([]);
  const [showtimeLoading, setShowtimeLoading] = useState(false);
  const [showtimeError, setShowtimeError] = useState("");
  const [showtime, setShowtime] = useState(null);
  const [seats, setSeats] = useState([]);
  const [seatLoading, setSeatLoading] = useState(false);
  const [seatError, setSeatError] = useState("");
  const [seat, setSeat] = useState(null);
  const [hold, setHold] = useState(null);
  const [booking, setBooking] = useState(null);
  const [phone, setPhone] = useState("01700000000");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("Browse a title, pick a show, then hold a seat.");
  const [mockMode, setMockMode] = useState("deterministic");

  const activeShowId = showtime?.id ?? null;
  const activeSeatLabel = seat?.seat_code ?? "No seat selected";

  const bookingStatus = booking?.status ?? hold?.status ?? "IDLE";

  const selectedShowSummary = useMemo(() => {
    if (!showtime) return "Choose a showtime to load the seat map.";
    return `${showtime.theatre ?? "Theatre"} · ${new Date(
      showtime.starts_at
    ).toLocaleString()}`;
  }, [showtime]);

  function reset() {
    setScreen("movies");
    setMovies([]);
    setMovieError("");
    setMovie(null);
    setShowtimes([]);
    setShowtimeLoading(false);
    setShowtimeError("");
    setShowtime(null);
    setSeats([]);
    setSeatLoading(false);
    setSeatError("");
    setSeat(null);
    setHold(null);
    setBooking(null);
    setOtp("");
    setError("");
    setInfo("Browse a title, pick a show, then hold a seat.");
  }

  useEffect(() => {
    let ignore = false;

    async function loadMovies() {
      try {
        const response = await fetch(`${API}/movies`);
        const data = await response.json();

        if (!ignore) {
          setMovies(Array.isArray(data) ? data : []);
          setMovieError("");

          if (!movie && Array.isArray(data) && data.length > 0) {
            setMovie(data[0]);
          }
        }
      } catch {
        if (!ignore) {
          setMovieError("Unable to load movies right now.");
        }
      }
    }

    loadMovies();

    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    if (!movie) return;

    let ignore = false;
    setShowtimeLoading(true);
    setShowtimeError("");
    setShowtimes([]);
    setShowtime(null);
    setSeats([]);
    setSeat(null);
    setHold(null);
    setBooking(null);
    setScreen("showtimes");

    async function loadShowtimes() {
      try {
        const response = await fetch(`${API}/movies/${movie.id}/showtimes`);
        const data = await response.json();

        if (!ignore) {
          const list = Array.isArray(data) ? data : [];
          setShowtimes(list);
          setShowtimeLoading(false);

          if (list.length > 0) {
            setShowtime(list[0]);
            setInfo(`Loaded ${list.length} showtime${list.length === 1 ? "" : "s"} for ${movie.title}.`);
          } else {
            setShowtimeError("No showtimes are seeded for this title yet.");
          }
        }
      } catch {
        if (!ignore) {
          setShowtimeLoading(false);
          setShowtimeError("Unable to load showtimes right now.");
        }
      }
    }

    loadShowtimes();

    return () => {
      ignore = true;
    };
  }, [movie]);

  useEffect(() => {
    if (!showtime) return undefined;

    let ignore = false;
    let timerId = null;

    async function loadSeatMap() {
      try {
        setSeatLoading(true);
        const response = await fetch(`${API}/shows/${showtime.id}/seats`);
        const data = await response.json();

        if (!ignore) {
          setSeats(Array.isArray(data) ? data : []);
          setSeatLoading(false);

          if (seat) {
            const latest = data.find(entry => entry.id === seat.id);
            if (latest) {
              setSeat(latest);
            }
          }
        }
      } catch {
        if (!ignore) {
          setSeatLoading(false);
          setSeatError("Seat map is temporarily unavailable.");
        }
      }
    }

    loadSeatMap();
    timerId = window.setInterval(() => {
      loadSeatMap();
    }, 2000);

    return () => {
      ignore = true;
      if (timerId) {
        window.clearInterval(timerId);
      }
    };
  }, [showtime, seat]);

  useEffect(() => {
    if (!hold || !seat) return undefined;

    const holdExpiresAt = new Date(hold.expires_at).getTime();
    let timerId = null;

    function expireHold() {
      setInfo("The hold expired. Pick the seat again if it is still available.");
      setHold(null);
      setBooking(null);
      setSeat(null);
      setScreen("seats");
    }

    function syncRemaining() {
      const remainingMs = Math.max(0, holdExpiresAt - Date.now());
      const remainingSeconds = Math.ceil(remainingMs / 1000);

      if (remainingSeconds <= 0) {
        expireHold();
      }
    }

    syncRemaining();
    timerId = window.setInterval(syncRemaining, 500);

    return () => {
      if (timerId) {
        window.clearInterval(timerId);
      }
    };
  }, [hold, seat]);

  useEffect(() => {
    if (!hold || !showtime) return undefined;

    let ignore = false;
    let timerId = null;

    async function checkBooking() {
      try {
        const response = await fetch(`${API}/bookings/${hold.booking_ref}`);
        const data = await response.json();

        if (ignore) return;

        if (response.ok) {
          setBooking(data);

          if (FINAL_BOOKING_STATUSES.has(data.status)) {
            setScreen("done");
            setInfo(`Booking finished with status ${data.status}.`);
            if (timerId) {
              window.clearInterval(timerId);
            }
          }
        }
      } catch {
        if (!ignore) {
          setError("Could not refresh booking status.");
        }
      }
    }

    if (screen === "processing" || screen === "done") {
      checkBooking();
      timerId = window.setInterval(checkBooking, 1500);
    }

    return () => {
      ignore = true;
      if (timerId) {
        window.clearInterval(timerId);
      }
    };
  }, [hold, showtime, screen]);

  function beginSeatFlow(nextSeat) {
    setSeat(nextSeat);
    setHold(null);
    setBooking(null);
    setError("");
    setInfo(`Seat ${nextSeat.seat_code} selected. Hold it before the timer runs out.`);
    setScreen("hold");
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <div>
          <p className="eyebrow">CinemaSeat · live booking demo</p>
          <h1 onClick={reset} role="button" tabIndex={0}>When everyone wants the same seat</h1>
          <p className="hero-copy">
            Browse movies, pick a showtime, hold a seat, verify OTP, and watch the booking resolve against the live backend.
          </p>
        </div>

        <div className="hero-meta">
          <div>
            <span className="meta-label">API</span>
            <strong>{API}</strong>
          </div>
          <div>
            <span className="meta-label">Seat</span>
            <strong>{activeSeatLabel}</strong>
          </div>
          <div>
            <span className="meta-label">Booking</span>
            <strong>{bookingStatus}</strong>
          </div>
          <button className="secondary" onClick={reset}>Restart flow</button>
        </div>
      </header>

      <main className="layout">
        <section className="panel stack">
          <div className="panel-header">
            <div>
              <p className="section-kicker">Step 1</p>
              <h2>Movies</h2>
            </div>
            <p className="mini-copy">Loaded from <span>{API}/movies</span></p>
          </div>

          {movieError && <p className="inline-error">{movieError}</p>}

          <div className="movie-grid">
            {movies.map(entry => (
              <button
                key={entry.id}
                className={`movie-card ${movie?.id === entry.id ? "active" : ""}`}
                onClick={() => setMovie(entry)}
              >
                <span className="movie-art">{entry.title.slice(0, 2).toUpperCase()}</span>
                <span className="movie-title">{entry.title}</span>
              </button>
            ))}
          </div>

          {movie && (
            <div className="selection-banner">
              <div>
                <p className="section-kicker">Selected movie</p>
                <h3>{movie.title}</h3>
              </div>
              <button className="secondary" onClick={() => setScreen("showtimes")}>View showtimes</button>
            </div>
          )}
        </section>

        <section className="panel stack">
          <div className="panel-header">
            <div>
              <p className="section-kicker">Step 2</p>
              <h2>Showtimes</h2>
            </div>
            <p className="mini-copy">Live from <span>{movie ? `/movies/${movie.id}/showtimes` : "catalog"}</span></p>
          </div>

          {!movie && <p className="muted">Pick a movie to load its showtimes.</p>}
          {showtimeLoading && <p className="muted">Loading showtimes…</p>}
          {showtimeError && <p className="inline-error">{showtimeError}</p>}

          <div className="showtime-list">
            {showtimes.map(entry => (
              <button
                key={entry.id}
                className={`showtime-card ${showtime?.id === entry.id ? "active" : ""}`}
                onClick={() => {
                  setShowtime(entry);
                  setSeat(null);
                  setHold(null);
                  setBooking(null);
                  setScreen("seats");
                  setInfo(`Showtime selected: ${new Date(entry.starts_at).toLocaleString()}`);
                }}
              >
                <span>{new Date(entry.starts_at).toLocaleString()}</span>
                <strong>{entry.theatre}</strong>
              </button>
            ))}
          </div>

          {showtime && (
            <div className="selection-banner subtle">
              <div>
                <p className="section-kicker">Selected showtime</p>
                <h3>{selectedShowSummary}</h3>
              </div>
              <button className="secondary" onClick={() => setScreen("seats")}>Open seat map</button>
            </div>
          )}
        </section>

        <section className="panel stack wide">
          <div className="panel-header">
            <div>
              <p className="section-kicker">Step 3</p>
              <h2>Seats</h2>
            </div>
            <p className="mini-copy">Polled every 2s from <span>/shows/{activeShowId ?? "?"}/seats</span></p>
          </div>

          {seatError && <p className="inline-error">{seatError}</p>}
          {!showtime && <p className="muted">Choose a showtime to load the live seat map.</p>}
          {seatLoading && <p className="muted">Refreshing seats…</p>}

          {showtime && (
            <SeatMap
              seats={seats}
              onPick={async chosen => {
                try {
                  setError("");
                  const response = await fetch(
                    `${API}/shows/${showtime.id}/seats/${chosen.seat_id}/hold`,
                    { method: "POST" }
                  );
                  const body = await response.json();

                  if (!response.ok) {
                    throw new Error(body.error || "Seat hold failed");
                  }

                  setSeat(chosen);
                  setHold(body);
                  setBooking(null);
                  setScreen("hold");
                  setInfo(`Seat ${chosen.seat_code} held until ${new Date(body.expires_at).toLocaleTimeString()}.`);
                } catch (exception) {
                  setError(exception.message);
                }
              }}
            />
          )}
        </section>

        <section className="panel sidebar stack">
          <div className="panel-header">
            <div>
              <p className="section-kicker">Step 4</p>
              <h2>Checkout</h2>
            </div>
            <button className="ghost" onClick={() => setMockMode(prev => prev === "deterministic" ? "" : "deterministic")}>Mock: {mockMode || "off"}</button>
          </div>

          <div className="summary-card">
            <p className="mini-copy">Current status</p>
            <h3>{screen === "processing" ? "Processing payment" : screen === "done" ? "Booking complete" : screen === "hold" ? "Seat held" : "Ready"}</h3>
            <p>{info}</p>
          </div>

          {screen === "hold" && seat && hold && (
            <HoldPanel
              seat={seat}
              hold={hold}
              onExpire={() => {
                setInfo("The hold expired. Pick the seat again if it is still available.");
                setHold(null);
                setBooking(null);
                setSeat(null);
                setScreen("seats");
              }}
              onContinue={() => setScreen("phone")}
            />
          )}

          {screen === "phone" && hold && (
            <Phone
              phone={phone}
              setPhone={setPhone}
              mockMode={mockMode}
              onSend={async () => {
                try {
                  const headers = { "Content-Type": "application/json" };
                  if (mockMode) {
                    headers["X-Mock-Mode"] = mockMode;
                  }

                  const response = await fetch(`${API}/checkout/bookings/${hold.booking_ref}/otp/send`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({ phone }),
                  });

                  if (!response.ok) {
                    throw new Error("OTP send failed");
                  }

                  setScreen("otp");
                  setInfo(`OTP requested for ${phone}.`);
                } catch (exception) {
                  setError(exception.message);
                }
              }}
            />
          )}

          {screen === "otp" && hold && (
            <OTP
              otp={otp}
              setOtp={setOtp}
              mockMode={mockMode}
              onVerify={async () => {
                try {
                  const headers = { "Content-Type": "application/json" };
                  if (mockMode) {
                    headers["X-Mock-Mode"] = mockMode;
                  }

                  const response = await fetch(`${API}/checkout/bookings/${hold.booking_ref}/otp/verify`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({ code: otp }),
                  });

                  if (!response.ok) {
                    throw new Error("OTP verify failed");
                  }

                  setScreen("pay");
                  setInfo("OTP verified. Ready to charge the booking.");
                } catch (exception) {
                  setError(exception.message);
                }
              }}
            />
          )}

          {screen === "pay" && hold && (
            <Pay
              mockMode={mockMode}
              onPay={async () => {
                try {
                  const headers = { "Content-Type": "application/json" };
                  if (mockMode) {
                    headers["X-Mock-Mode"] = mockMode;
                  }

                  const response = await fetch(`${API}/checkout/bookings/${hold.booking_ref}/pay`, {
                    method: "POST",
                    headers,
                    body: "{}",
                  });

                  if (response.status !== 202) {
                    throw new Error("Payment not accepted");
                  }

                  setScreen("processing");
                  setInfo("Payment accepted. Waiting for the gateway callback.");
                } catch (exception) {
                  setError(exception.message);
                }
              }}
            />
          )}

          {screen === "processing" && hold && (
            <Processing
              ref_={hold.booking_ref}
              onResolved={resolved => {
                setBooking(resolved);
                setScreen("done");
              }}
            />
          )}

          {screen === "done" && booking && (
            <Done booking={booking} onRestart={reset} />
          )}
        </section>
      </main>

      {error && <p className="err" onClick={() => setError("")}>⚠ {error} (click to dismiss)</p>}
    </div>
  );
}

// --- Screens -------------------------------------------------------------

function SeatMap({ seats, onPick }) {
  const rows = useMemo(() => {
    const grouped = new Map();

    for (const seat of seats) {
      const row = seat.seat_code?.[0] ?? "-";
      if (!grouped.has(row)) {
        grouped.set(row, []);
      }
      grouped.get(row).push(seat);
    }

    return Array.from(grouped.entries()).map(([row, items]) => ({
      row,
      items: items.sort((left, right) => left.seat_code.localeCompare(right.seat_code)),
    }));
  }, [seats]);

  return (
    <>
      <div className="screen-rail">
        <span className="screen-dot" />
        Screen
        <span className="screen-dot" />
      </div>

      <div className="seat-map">
        {rows.map(group => (
          <div className="seat-row" key={group.row}>
            <span className="row-label">{group.row}</span>
            <div className="seat-row-grid">
              {group.items.map(seat => {
                const status = seat.status.toLowerCase();
                return (
                  <button
                    key={seat.id}
                    disabled={seat.status !== "AVAILABLE"}
                    className={`seat ${status}`}
                    onClick={() => seat.status === "AVAILABLE" && onPick(seat)}
                  >
                    <span>{seat.seat_code}</span>
                    <small>{seat.status}</small>
                    <strong>{seat.price} BDT</strong>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="seat-legend">
        <span><i className="legend-dot available" /> Available</span>
        <span><i className="legend-dot held" /> Held</span>
        <span><i className="legend-dot sold" /> Sold</span>
      </div>
    </>
  );
}

function HoldPanel({ seat, hold, onExpire, onContinue }) {
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((new Date(hold.expires_at) - Date.now()) / 1000)));
  useEffect(() => {
    const h = setInterval(() => {
      const r = Math.max(0, Math.ceil((new Date(hold.expires_at) - Date.now()) / 1000));
      setRemaining(r);
      if (r === 0) { clearInterval(h); onExpire(); }
    }, 500);
    return () => clearInterval(h);
  }, [hold.expires_at, onExpire]);

  return (
    <div className="flow-card">
      <p className="section-kicker">Hold information</p>
      <h3>Seat {seat.seat_code} is reserved</h3>
      <p>Booking ref: <code>{hold.booking_ref}</code></p>
      <p>Expires in <strong>{remaining}s</strong></p>
      <button onClick={onContinue}>Continue to phone</button>
    </div>
  );
}

function Phone({ phone, setPhone, mockMode, onSend }) {
  return (
    <div className="flow-card">
      <p className="section-kicker">Phone input</p>
      <h3>Request the OTP</h3>
      <p className="muted">Mock mode is {mockMode || "off"}. Use the gateway-provided flow for the real callback path.</p>
      <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="01700000000" />
      <button onClick={onSend}>Send OTP</button>
    </div>
  );
}

function OTP({ otp, setOtp, mockMode, onVerify }) {
  return (
    <div className="flow-card">
      <p className="section-kicker">OTP input</p>
      <h3>Verify the code</h3>
      <p>Use <code>123456</code> in deterministic mode. Mock mode is {mockMode || "off"}.</p>
      <input value={otp} onChange={e => setOtp(e.target.value)} placeholder="123456" />
      <button onClick={onVerify} disabled={otp.length === 0}>Verify</button>
    </div>
  );
}

function Pay({ mockMode, onPay }) {
  return (
    <div className="flow-card">
      <p className="section-kicker">Payment</p>
      <h3>Charge the booking</h3>
      <p>Gateway mode: {mockMode || "live"}</p>
      <button onClick={onPay}>Charge 450 BDT</button>
    </div>
  );
}

function Processing({ ref_, onResolved }) {
  const [st, setSt] = useState("PAYMENT_PENDING");
  useEffect(() => {
    let stop = false;
    async function check() {
      try {
        const b = await (await fetch(`${API}/bookings/${ref_}`)).json();
        if (stop) return;
        setSt(b.status);
        if (["CONFIRMED", "PAYMENT_FAILED", "EXPIRED"].includes(b.status)) {
          stop = true;
          onResolved(b);
        }
      } catch { /* ignore */ }
    }
    check();
    const h = setInterval(() => { if (!stop) check(); }, 1500);
    return () => { stop = true; clearInterval(h); };
  }, [ref_, onResolved]);

  return (
    <div className="flow-card">
      <p className="section-kicker">Processing</p>
      <h3>Waiting for the gateway callback</h3>
      <p>Status: <strong>{st}</strong></p>
    </div>
  );
}

function Done({ booking, onRestart }) {
  return (
    <div className="flow-card success">
      <p className="section-kicker">Confirmed result</p>
      <h3>{booking.status === "CONFIRMED" ? "Booking confirmed" : booking.status === "PAYMENT_FAILED" ? "Payment failed" : "Hold expired"}</h3>
      <p>Booking ref: <code>{booking.booking_ref}</code></p>
      <p>Amount: {booking.amount} BDT</p>
      <p>Status: <strong>{booking.status}</strong></p>
      <button onClick={onRestart}>Book another</button>
    </div>
  );
}
