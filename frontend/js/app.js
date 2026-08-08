// =============================================================================
// app.js — CinemaSeat UI controller
// =============================================================================
// Responsibilities:
//   - hold application state
//   - render UI
//   - wire up event handlers
//   - call api.* for all data
//   - display loading / error / empty / success states
//
// Hard rules:
//   - never call fetch()
//   - never read mockData directly
//   - never know API URLs or backend technology
// =============================================================================

(function () {
  // -- state -----------------------------------------------------------------

  const state = {
    movies: [],
    selectedMovie: null,
    showtimes: [],
    selectedShowtime: null,
    seats: [],
    selectedSeat: null,
    booking: null,
    countdownIntervalId: null,
    isLoading: {
      movies: false,
      showtimes: false,
      seats: false,
      hold: false,
    },
  };

  // -- DOM helpers -----------------------------------------------------------

  function $(sel) {
    return document.querySelector(sel);
  }
  function $$(sel) {
    return Array.prototype.slice.call(document.querySelectorAll(sel));
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        if (k === "class") {
          node.className = attrs[k];
        } else if (k === "dataset") {
          for (const dk in attrs.dataset) {
            node.dataset[dk] = attrs.dataset[dk];
          }
        } else if (k === "html") {
          node.innerHTML = attrs[k];
        } else if (k.startsWith("on") && typeof attrs[k] === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
        } else {
          node.setAttribute(k, attrs[k]);
        }
      }
    }
    if (children) {
      (Array.isArray(children) ? children : [children]).forEach(function (c) {
        if (c == null) return;
        if (typeof c === "string") {
          node.appendChild(document.createTextNode(c));
        } else {
          node.appendChild(c);
        }
      });
    }
    return node;
  }

  function show(node) {
    if (node) node.hidden = false;
  }
  function hide(node) {
    if (node) node.hidden = true;
  }

  function formatTime(hhmm) {
    if (!hhmm) return "";
    const parts = hhmm.split(":");
    let h = parseInt(parts[0], 10);
    const m = parts[1];
    const suffix = h >= 12 ? "PM" : "AM";
    h = h % 12;
    if (h === 0) h = 12;
    return h + ":" + m + " " + suffix;
  }

  function formatDate(iso) {
    if (!iso) return "";
    const d = new Date(iso + "T00:00:00");
    if (isNaN(d.getTime())) return iso;
    const opts = { weekday: "short", month: "short", day: "numeric" };
    return d.toLocaleDateString(undefined, opts);
  }

  function formatBDT(amount) {
    if (amount == null || isNaN(amount)) return "৳0";
    return "৳" + Number(amount).toLocaleString("en-IN");
  }

  function showToast(message, type) {
    const t = $("#toast");
    if (!t) return;
    t.textContent = message;
    t.className = "toast" + (type === "error" ? " error" : "");
    show(t);
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      hide(t);
    }, 3200);
  }

  // -- skeleton --------------------------------------------------------------

  function renderMovieSkeletons(container, count) {
    container.innerHTML = "";
    for (let i = 0; i < count; i++) {
      container.appendChild(
        el("div", { class: "movie-card-skeleton", role: "listitem" }, [
          el("div", { class: "poster" }),
          el("div", { class: "body" }, [
            el("div", { class: "line" }),
            el("div", { class: "line short" }),
            el("div", { class: "line btn" }),
          ]),
        ])
      );
    }
  }

  // -- rendering: hero -------------------------------------------------------

  function renderHero() {
    const featured = state.movies[0];
    const heroBg = $("#heroBg");
    const title = $("#heroTitle");
    const meta = $("#heroMeta");
    const desc = $("#heroDesc");
    if (!featured) {
      title.textContent = "Welcome to CinemaSeat";
      meta.textContent = "";
      desc.textContent = "Pick a movie below to begin booking.";
      heroBg.style.backgroundImage =
        "linear-gradient(135deg, #1a2245, #0e1430)";
      return;
    }
    title.textContent = featured.title;
    meta.innerHTML =
      '<span class="star">★ ' +
      featured.rating.toFixed(1) +
      "</span>" +
      '<span class="dot"></span>' +
      "<span>" +
      featured.genre +
      "</span>" +
      '<span class="dot"></span>' +
      "<span>" +
      featured.duration +
      " min</span>";
    desc.textContent = featured.description || "";
    if (featured.banner) {
      heroBg.style.backgroundImage = 'url("' + featured.banner + '")';
    } else {
      heroBg.style.backgroundImage =
        "linear-gradient(135deg, #1a2245, #0e1430)";
    }
  }

  // -- rendering: now showing ------------------------------------------------

  function renderMovies() {
    const grid = $("#movieGrid");
    grid.innerHTML = "";

    if (!state.movies.length) {
      hide(grid);
      show($("#moviesEmpty"));
      return;
    }
    show(grid);
    hide($("#moviesEmpty"));

    state.movies.forEach(function (movie) {
      const card = el(
        "div",
        { class: "movie-card", role: "listitem", dataset: { id: movie.id } },
        [
          el("div", { class: "movie-poster" }, [
            el("img", {
              src: movie.poster,
              alt: movie.title + " poster",
              loading: "lazy",
              onerror: function (e) {
                e.target.style.display = "none";
                e.target.parentNode.style.background =
                  "linear-gradient(135deg, #1a2245, #0e1430)";
              },
            }),
            el("span", { class: "movie-rating" }, movie.rating.toFixed(1)),
          ]),
          el("div", { class: "movie-body" }, [
            el("h3", { class: "movie-title" }, movie.title),
            el("div", { class: "movie-meta" }, [
              el("span", null, movie.genre),
              el("span", { class: "dot" }),
              el("span", null, movie.duration + " min"),
            ]),
            el(
              "button",
              {
                class: "btn btn-primary",
                type: "button",
                "data-movie": movie.id,
                onclick: function () {
                  onPickMovie(movie.id);
                },
              },
              "View Showtimes"
            ),
          ]),
        ]
      );
      grid.appendChild(card);
    });
  }

  // -- rendering: showtimes --------------------------------------------------

  function renderShowtimes() {
    const container = $("#showtimesList");
    container.innerHTML = "";

    if (!state.showtimes.length) {
      hide(container);
      show($("#showtimesEmpty"));
      return;
    }
    show(container);
    hide($("#showtimesEmpty"));

    // group by theatre + location
    const groups = {};
    state.showtimes.forEach(function (s) {
      const key = s.theatreId + "|" + s.theatreName + "|" + s.location;
      if (!groups[key]) groups[key] = [];
      groups[key].push(s);
    });

    Object.keys(groups).forEach(function (key) {
      const first = groups[key][0];
      const group = el(
        "div",
        { class: "showtime-group", role: "listitem" },
        [
          el("div", { class: "showtime-theatre" }, [
            el("h4", null, first.theatreName),
            el("p", null, first.location),
          ]),
          el(
            "div",
            { class: "showtime-chips" },
            groups[key].map(function (s) {
              return el(
                "button",
                {
                  class: "showtime-chip",
                  type: "button",
                  "data-showtime": s.id,
                  onclick: function () {
                    onPickShowtime(s.id);
                  },
                },
                [
                  formatTime(s.startTime),
                  el("span", { class: "price" }, formatBDT(s.price)),
                ]
              );
            })
          ),
        ]
      );
      container.appendChild(group);
    });

    const sub = $("#showtimesSub");
    if (state.selectedMovie) {
      sub.textContent =
        "Showtimes for " + state.selectedMovie.title + " near " +
        (CONFIG.DEFAULT_LOCATION || "you");
    } else {
      sub.textContent = "Select a movie first to see showtimes.";
    }
  }

  // -- rendering: seats ------------------------------------------------------

  function renderSeats() {
    const map = $("#seatMap");
    map.innerHTML = "";

    if (!state.seats.length) {
      hide(map);
      return;
    }
    show(map);

    // group by row
    const rows = {};
    state.seats.forEach(function (s) {
      if (!rows[s.row]) rows[s.row] = [];
      rows[s.row].push(s);
    });

    Object.keys(rows)
      .sort()
      .forEach(function (row) {
        const rowEl = el("div", { class: "seat-row" }, [
          el("div", { class: "seat-row-label" }, row),
        ]);

        rows[row]
          .sort(function (a, b) {
            return a.number - b.number;
          })
          .forEach(function (seat, idx) {
            // Add a visual gap after seat 6 to simulate an aisle.
            if (idx === 6) {
              rowEl.appendChild(
                el("div", { class: "seat gap", "aria-hidden": "true" })
              );
            }
            const status = seat.status; // AVAILABLE | HELD | BOOKED
            const isSelected =
              state.selectedSeat && state.selectedSeat.id === seat.id;
            const cls =
              "seat " +
              (isSelected
                ? "selected"
                : status === "AVAILABLE"
                ? "available"
                : status === "HELD"
                ? "held"
                : "booked");

            const seatBtn = el(
              "button",
              {
                class: cls,
                type: "button",
                dataset: { seatId: seat.id },
                "aria-label":
                  "Seat " +
                  seat.seatNumber +
                  " " +
                  status +
                  (isSelected ? " selected" : ""),
                disabled:
                  status === "HELD" ||
                  status === "BOOKED" ||
                  state.isLoading.hold
                    ? true
                    : null,
                onclick: function () {
                  onPickSeat(seat.id);
                },
              },
              String(seat.number)
            );
            rowEl.appendChild(seatBtn);
          });

        map.appendChild(rowEl);
      });
  }

  // -- rendering: booking summary -------------------------------------------

  function computeTotals() {
    const ticket = state.selectedSeat ? state.selectedSeat.price : 0;
    const fee = state.selectedSeat ? CONFIG.SERVICE_FEE : 0;
    return {
      ticket: ticket,
      fee: fee,
      total: ticket + fee,
    };
  }

  function renderSummary() {
    const sumMovie = state.selectedMovie ? state.selectedMovie.title : "-";
    const sumTheatre = state.selectedShowtime
      ? state.selectedShowtime.theatreName +
        " (" +
        state.selectedShowtime.location +
        ")"
      : "-";
    const sumDate = state.selectedShowtime
      ? formatDate(state.selectedShowtime.date)
      : "-";
    const sumShowtime = state.selectedShowtime
      ? formatTime(state.selectedShowtime.startTime)
      : "-";
    const sumSeat = state.selectedSeat ? state.selectedSeat.seatNumber : "-";

    $("#sumMovie").textContent = sumMovie;
    $("#sumTheatre").textContent = sumTheatre;
    $("#sumDate").textContent = sumDate;
    $("#sumShowtime").textContent = sumShowtime;
    $("#sumSeat").textContent = sumSeat;

    const totals = computeTotals();
    $("#sumTicket").textContent = formatBDT(totals.ticket);
    $("#sumFee").textContent = formatBDT(totals.fee);
    $("#sumTotal").textContent = formatBDT(totals.total);

    const holdBtn = $("#holdSeatBtn");
    const canHold =
      !!state.selectedSeat &&
      state.selectedSeat.status === "AVAILABLE" &&
      !state.isLoading.hold;
    holdBtn.disabled = !canHold;

    const hint = $("#summaryHint");
    if (!state.selectedShowtime) {
      hint.textContent = "Please select a showtime first.";
    } else if (!state.selectedSeat) {
      hint.textContent = "Please select an available seat to continue.";
    } else if (state.selectedSeat.status !== "AVAILABLE") {
      hint.textContent =
        "This seat is " +
        state.selectedSeat.status.toLowerCase() +
        ". Please pick another.";
    } else {
      hint.textContent =
        "Your seat will be held for " +
        CONFIG.HOLD_DURATION_MINUTES +
        " minutes.";
    }
  }

  // -- subtitle above seat map ----------------------------------------------

  function renderSeatSubtitle() {
    const sub = $("#seatSubtitle");
    if (!state.selectedShowtime || !state.selectedMovie) {
      sub.textContent = "";
      return;
    }
    sub.textContent =
      state.selectedMovie.title +
      " • " +
      state.selectedShowtime.theatreName +
      " • " +
      formatDate(state.selectedShowtime.date) +
      " • " +
      formatTime(state.selectedShowtime.startTime);
  }

  // -- data loading ---------------------------------------------------------

  function loadMovies() {
    state.isLoading.movies = true;
    renderMovieSkeletons($("#movieGrid"), 6);

    return api
      .getMovies()
      .then(function (movies) {
        state.movies = movies || [];
        renderHero();
        renderMovies();
      })
      .catch(function (err) {
        console.error(err);
        showToast("Could not load movies. Please try again.", "error");
        $("#movieGrid").innerHTML = "";
        hide($("#moviesEmpty"));
        $("#moviesEmpty").innerHTML =
          "<p>Could not load movies. Please try again.</p>";
        show($("#moviesEmpty"));
      })
      .then(function () {
        state.isLoading.movies = false;
      });
  }

  function loadShowtimes(movieId) {
    state.isLoading.showtimes = true;
    const container = $("#showtimesList");
    container.innerHTML = "";
    container.appendChild(
      el(
        "div",
        { class: "empty-state" },
        "Loading showtimes..."
      )
    );
    show(container);

    return api
      .getShowtimes(movieId)
      .then(function (list) {
        state.showtimes = list || [];
        renderShowtimes();
      })
      .catch(function (err) {
        console.error(err);
        showToast("Could not load showtimes. Please try again.", "error");
        container.innerHTML = "";
        hide(container);
        $("#showtimesEmpty").innerHTML =
          "<p>Could not load showtimes. Please try again.</p>";
        show($("#showtimesEmpty"));
      })
      .then(function () {
        state.isLoading.showtimes = false;
      });
  }

  function loadSeats(showtimeId) {
    state.isLoading.seats = true;
    const map = $("#seatMap");
    map.innerHTML = "";
    map.appendChild(
      el(
        "div",
        { class: "empty-state", style: "width:100%" },
        "Loading seats..."
      )
    );
    show(map);

    return api
      .getSeats(showtimeId)
      .then(function (seats) {
        state.seats = seats || [];
        state.selectedSeat = null;
        renderSeats();
        renderSummary();
        hide($("#seatError"));
      })
      .catch(function (err) {
        console.error(err);
        showToast("Could not load seats. Please try again.", "error");
        map.innerHTML = "";
        hide(map);
      })
      .then(function () {
        state.isLoading.seats = false;
      });
  }

  // -- event handlers -------------------------------------------------------

  function onPickMovie(movieId) {
    const movie = state.movies.find(function (m) {
      return m.id === movieId;
    });
    if (!movie) return;

    state.selectedMovie = movie;
    state.selectedShowtime = null;
    state.seats = [];
    state.selectedSeat = null;

    hide($("#seatSection"));
    hide($("#countdownBanner"));
    stopCountdown();
    state.booking = null;
    hideSuccessModal();

    // scroll to showtimes
    $("#showtimesSection").scrollIntoView({ behavior: "smooth", block: "start" });

    loadShowtimes(movieId);
  }

  function onPickShowtime(showtimeId) {
    const showtime = state.showtimes.find(function (s) {
      return s.id === showtimeId;
    });
    if (!showtime) return;

    state.selectedShowtime = showtime;
    state.seats = [];
    state.selectedSeat = null;

    show($("#seatSection"));
    renderSeatSubtitle();
    renderSeats();
    renderSummary();

    $("#seatSection").scrollIntoView({ behavior: "smooth", block: "start" });

    loadSeats(showtimeId);
  }

  function onPickSeat(seatId) {
    if (state.isLoading.hold) return;
    const seat = state.seats.find(function (s) {
      return s.id === seatId;
    });
    if (!seat) return;
    if (seat.status !== "AVAILABLE") return;

    state.selectedSeat = seat;
    hide($("#seatError"));
    renderSeats();
    renderSummary();
  }

  function onBackToShowtimes() {
    hide($("#seatSection"));
    state.selectedShowtime = null;
    state.seats = [];
    state.selectedSeat = null;
    state.booking = null;
    hide($("#countdownBanner"));
    stopCountdown();
    renderSummary();
    $("#showtimesSection").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function onHoldClick() {
    if (!state.selectedSeat) return;
    openHoldModal();
  }

  // -- hold modal -----------------------------------------------------------

  function openHoldModal() {
    if (!state.selectedSeat) return;
    const seat = state.selectedSeat;
    const totals = computeTotals();

    $("#modalSeat").textContent = seat.seatNumber;
    $("#modalTicket").textContent = formatBDT(totals.ticket);
    $("#modalTotal").textContent = formatBDT(totals.total);

    $("#phoneInput").value = "";
    hide($("#phoneError"));

    const confirmBtn = $("#holdConfirmBtn");
    confirmBtn.disabled = false;
    confirmBtn.innerHTML = "Confirm Hold";

    show($("#holdModal"));
    setTimeout(function () {
      $("#phoneInput").focus();
    }, 50);
  }

  function closeHoldModal() {
    hide($("#holdModal"));
  }

  function validatePhone(value) {
    const trimmed = (value || "").replace(/\s|-/g, "");
    // Bangladesh-style: 11 digits starting with 01, with optional +88 prefix.
    if (/^01\d{9}$/.test(trimmed)) return true;
    if (/^\+8801\d{9}$/.test(trimmed)) return true;
    if (/^8801\d{9}$/.test(trimmed)) return true;
    return false;
  }

  function onHoldSubmit(e) {
    e.preventDefault();
    if (state.isLoading.hold) return;
    const seat = state.selectedSeat;
    if (!seat || !state.selectedShowtime) return;

    const phone = $("#phoneInput").value.trim();
    if (!validatePhone(phone)) {
      const err = $("#phoneError");
      err.textContent =
        "Please enter a valid phone number (e.g. 017XXXXXXXX).";
      show(err);
      return;
    }
    hide($("#phoneError"));

    const confirmBtn = $("#holdConfirmBtn");
    confirmBtn.disabled = true;
    confirmBtn.innerHTML =
      '<span class="spinner" aria-hidden="true"></span> Holding...';

    state.isLoading.hold = true;

    api
      .holdSeat({
        showtimeId: state.selectedShowtime.id,
        seatId: seat.id,
        phone: phone,
      })
      .then(function (result) {
        state.booking = result;
        closeHoldModal();
        // update local seat list so the map reflects HELD state immediately.
        const local = state.seats.find(function (s) {
          return s.id === seat.id;
        });
        if (local) {
          local.status = "HELD";
          local.holdExpiresAt = result.holdExpiresAt;
        }
        state.selectedSeat = null;
        renderSeats();
        renderSummary();
        openSuccessModal(result);
        startCountdown(result.holdExpiresAt);
        showToast("Seat held successfully!");
      })
      .catch(function (err) {
        state.isLoading.hold = false;
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = "Confirm Hold";

        // 409: someone else took the seat.
        if (err && err.status === 409) {
          showSeatError(
            "This seat was just taken by another customer. Please choose a different seat."
          );
          closeHoldModal();
          state.selectedSeat = null;
          // refresh the seat map to reflect latest server state.
          return loadSeats(state.selectedShowtime.id).then(function () {
            renderSummary();
          });
        }

        // 0 = network, anything else = generic.
        const msg =
          err && err.message
            ? err.message
            : "Could not hold the seat. Please try again.";
        const errBox = $("#phoneError");
        errBox.textContent = msg;
        show(errBox);
      });
  }

  function showSeatError(message) {
    const box = $("#seatError");
    box.textContent = message;
    show(box);
  }

  // -- success modal --------------------------------------------------------

  function openSuccessModal(booking) {
    $("#successRef").textContent = booking.bookingRef || "-";
    $("#successMovie").textContent = state.selectedMovie
      ? state.selectedMovie.title
      : "-";
    $("#successShowtime").textContent = state.selectedShowtime
      ? formatTime(state.selectedShowtime.startTime) +
        " • " +
        formatDate(state.selectedShowtime.date)
      : "-";
    $("#successSeat").textContent = booking.seatNumber || "-";
    $("#successCountdown").textContent = "05:00";
    show($("#successModal"));
  }

  function hideSuccessModal() {
    hide($("#successModal"));
  }

  function onSuccessContinue() {
    hideSuccessModal();
    // Scroll back to showtimes so the user can browse more movies / pick more seats.
    $("#showtimesSection").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // -- countdown ------------------------------------------------------------

  function startCountdown(expiresAtIso) {
    stopCountdown();
    const banner = $("#countdownBanner");
    const text = $("#countdownText");
    const ref = $("#countdownRef");
    const successText = $("#successCountdown");

    show(banner);
    banner.classList.remove("expired");
    ref.textContent = state.booking
      ? "Ref: " + state.booking.bookingRef
      : "";

    const expiresAt = new Date(expiresAtIso).getTime();

    function tick() {
      const msLeft = expiresAt - Date.now();
      if (msLeft <= 0) {
        text.textContent = "00:00";
        if (successText) successText.textContent = "00:00";
        onHoldExpired();
        return;
      }
      const totalSec = Math.floor(msLeft / 1000);
      const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
      const ss = String(totalSec % 60).padStart(2, "0");
      text.textContent = mm + ":" + ss;
      if (successText) successText.textContent = mm + ":" + ss;
    }

    tick();
    state.countdownIntervalId = setInterval(tick, 1000);
  }

  function stopCountdown() {
    if (state.countdownIntervalId) {
      clearInterval(state.countdownIntervalId);
      state.countdownIntervalId = null;
    }
  }

  function onHoldExpired() {
    stopCountdown();
    const banner = $("#countdownBanner");
    const text = $("#countdownText");
    banner.classList.add("expired");
    text.textContent = "Hold expired";

    // Clear booking state, deselect seat.
    state.booking = null;
    state.selectedSeat = null;

    // Refresh the seat map so the HELD seat becomes AVAILABLE again.
    if (state.selectedShowtime) {
      // Avoid stacking error toasts if reload also fails.
      api
        .getSeats(state.selectedShowtime.id)
        .then(function (seats) {
          state.seats = seats || [];
          renderSeats();
          renderSummary();
        })
        .catch(function () {
          // swallow
        });
    }

    showToast("Your seat hold has expired. Please try again.", "error");
  }

  // -- modal click outside / ESC --------------------------------------------

  function setupModalDismiss() {
    // Click on the overlay closes the modal.
    ["#holdModal", "#successModal"].forEach(function (id) {
      const overlay = $(id);
      if (!overlay) return;
      overlay.addEventListener("click", function (e) {
        if (e.target === overlay) {
          if (id === "#holdModal") {
            if (!state.isLoading.hold) closeHoldModal();
          } else {
            onSuccessContinue();
          }
        }
      });
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (!$("#holdModal").hidden && !state.isLoading.hold) closeHoldModal();
        else if (!$("#successModal").hidden) onSuccessContinue();
      }
    });
  }

  // -- wire up --------------------------------------------------------------

  function wireEvents() {
    $("#heroBookBtn").addEventListener("click", function () {
      if (state.movies.length) {
        onPickMovie(state.movies[0].id);
      }
    });

    $("#heroDetailsBtn").addEventListener("click", function () {
      $("#nowShowingSection").scrollIntoView({ behavior: "smooth" });
    });

    $("#backToShowtimes").addEventListener("click", onBackToShowtimes);

    $("#holdSeatBtn").addEventListener("click", onHoldClick);

    $("#holdModalClose").addEventListener("click", function () {
      if (!state.isLoading.hold) closeHoldModal();
    });

    $("#holdCancelBtn").addEventListener("click", function () {
      if (!state.isLoading.hold) closeHoldModal();
    });

    $("#holdForm").addEventListener("submit", onHoldSubmit);

    $("#successContinueBtn").addEventListener("click", onSuccessContinue);

    $("#phoneInput").addEventListener("input", function () {
      // Hide error as the user starts correcting it.
      if (!$("#phoneError").hidden) hide($("#phoneError"));
    });
  }

  // -- bootstrap ------------------------------------------------------------

  function bootstrap() {
    // Apply default location from CONFIG to the header dropdown.
    const loc = $("#location");
    if (loc && CONFIG.DEFAULT_LOCATION) {
      const opts = Array.prototype.slice.call(loc.options).map(function (o) {
        return o.value;
      });
      if (opts.indexOf(CONFIG.DEFAULT_LOCATION) >= 0) {
        loc.value = CONFIG.DEFAULT_LOCATION;
      }
    }

    wireEvents();
    setupModalDismiss();

    // Initial state
    hide($("#seatSection"));
    hide($("#countdownBanner"));
    hide($("#showtimesEmpty"));
    hide($("#moviesEmpty"));

    loadMovies();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})();