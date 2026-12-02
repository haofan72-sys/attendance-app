(() => {
  "use strict";

  const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
  const STORE_PREFIX = "attendance-app:";
  const HINT_KEY = "attendance-app:hint-dismissed";
  const SETTINGS_KEY = "attendance-app:settings";
  const WEEKEND_OT_HOURS = 8;
  const DEFAULT_SETTINGS = { basePay: 3000000, overtimeRate: 15000 };

  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, "0");
  const monthKey = (y, m) => `${y}-${pad(m + 1)}`;
  const dayKey = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
  const isWeekend = (y, m, d) => {
    const dow = new Date(y, m, d).getDay();
    return dow === 0 || dow === 6;
  };
  const todayParts = () => {
    const n = new Date();
    return { y: n.getFullYear(), m: n.getMonth(), d: n.getDate() };
  };
  const formatWon = (n) => `${Math.round(n).toLocaleString("ko-KR")}원`;
  const formatDigits = (n) => Math.round(n).toLocaleString("ko-KR");
  const parseMoney = (raw) => {
    const n = Number(String(raw).replace(/[^\d]/g, ""));
    return Number.isFinite(n) ? n : NaN;
  };

  const loadMonth = (y, m) => {
    try {
      const raw = localStorage.getItem(STORE_PREFIX + monthKey(y, m));
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };
  const saveMonth = (y, m, data) => {
    localStorage.setItem(STORE_PREFIX + monthKey(y, m), JSON.stringify(data));
  };

  const loadSettings = () => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const o = JSON.parse(raw);
      const basePay = Number(o.basePay);
      const overtimeRate = Number(o.overtimeRate);
      return {
        basePay: Number.isFinite(basePay) && basePay >= 0 ? Math.round(basePay) : DEFAULT_SETTINGS.basePay,
        overtimeRate: Number.isFinite(overtimeRate) && overtimeRate >= 0 ? Math.round(overtimeRate) : DEFAULT_SETTINGS.overtimeRate,
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  };
  const saveSettings = (settings) => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  };

  let viewY, viewM;
  let selectedKey = null;
  let toastTimer = null;
  let salaryOpen = false;

  const setViewToToday = () => {
    const t = todayParts();
    viewY = t.y;
    viewM = t.m;
  };
  setViewToToday();

  const showToast = (msg) => {
    const el = $("toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  };

  const recordOf = (data, y, m, d) => data[dayKey(y, m, d)] || null;

  const summarize = (y, m, data) => {
    let attend = 0, weekdayOt = 0, weekendDays = 0;
    const days = [];
    const last = new Date(y, m + 1, 0).getDate();
    for (let d = 1; d <= last; d++) {
      const rec = recordOf(data, y, m, d);
      if (!rec || !rec.attended) continue;
      attend += 1;
      const recordedOt = Number(rec.overtime) || 0;
      const weekend = isWeekend(y, m, d);
      let payOt;
      if (weekend) {
        weekendDays += 1;
        payOt = WEEKEND_OT_HOURS;
      } else {
        weekdayOt += recordedOt;
        payOt = recordedOt;
      }
      const dow = WEEKDAYS[new Date(y, m, d).getDay()];
      days.push(`${m + 1}/${d}(${dow}) 출근, 잔업 ${payOt}시간`);
    }
    const weekendOt = weekendDays * WEEKEND_OT_HOURS;
    const totalOt = weekdayOt + weekendOt;
    return { attend, weekdayOt, weekendDays, weekendOt, totalOt, days };
  };

  const computeSalary = (y, m, data, settings) => {
    const s = summarize(y, m, data);
    const cfg = settings || loadSettings();
    const otPay = s.totalOt * cfg.overtimeRate;
    const totalPay = cfg.basePay + otPay;
    return { ...s, basePay: cfg.basePay, overtimeRate: cfg.overtimeRate, otPay, totalPay };
  };

  // Share/export for the boss: attendance and overtime hours only. No pay, rates, or 원 amounts.
  const buildShareText = (y, m, data) => {
    const s = summarize(y, m, data);
    const lines = [
      `${y}년 ${m + 1}월 출퇴근 기록`,
      "",
      `출근일수: ${s.attend}일`,
      `평일 잔업시간: ${s.weekdayOt}시간`,
      `주말 출근일수: ${s.weekendDays}일 (잔업 ${s.weekendOt}시간)`,
      `총 잔업시간: ${s.totalOt}시간`,
      "",
    ];
    if (s.days.length) {
      lines.push("상세:");
      lines.push(...s.days);
    } else {
      lines.push("아직 기록이 없습니다.");
    }
    return lines.join("\n");
  };

  const copyText = async (text) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch { /* fallback below */ }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
    return ok;
  };

  const fillSalaryInputs = () => {
    const settings = loadSettings();
    const base = $("basePayInput");
    const rate = $("rateInput");
    if (document.activeElement !== base) base.value = formatDigits(settings.basePay);
    if (document.activeElement !== rate) rate.value = formatDigits(settings.overtimeRate);
  };

  const renderSalary = () => {
    const data = loadMonth(viewY, viewM);
    const pay = computeSalary(viewY, viewM, data);
    $("salBase").textContent = formatWon(pay.basePay);
    $("salWeekdayOt").textContent = `${pay.weekdayOt}시간`;
    $("salWeekend").textContent = `${pay.weekendDays}일 × 8시간 = ${pay.weekendOt}시간`;
    $("salTotalOt").textContent = `${pay.totalOt}시간`;
    $("salOtPay").textContent = formatWon(pay.otPay);
    $("salTotal").textContent = formatWon(pay.totalPay);
  };

  const setSalaryOpen = (open) => {
    salaryOpen = !!open;
    $("salaryPanel").hidden = !salaryOpen;
    $("salaryToggle").classList.toggle("open", salaryOpen);
    $("salaryToggle").setAttribute("aria-expanded", salaryOpen ? "true" : "false");
    $("salaryToggleLabel").textContent = salaryOpen ? "월급 숨기기" : "월급 보기";
    if (salaryOpen) {
      fillSalaryInputs();
      renderSalary();
    }
  };

  const commitSettingInput = (which) => {
    const settings = loadSettings();
    const el = which === "basePay" ? $("basePayInput") : $("rateInput");
    const n = parseMoney(el.value);
    if (Number.isFinite(n)) {
      settings[which] = n;
      saveSettings(settings);
    }
    fillSalaryInputs();
    renderSalary();
  };

  const render = () => {
    const t = todayParts();
    const data = loadMonth(viewY, viewM);
    $("monthTitle").textContent = `${viewY}년 ${viewM + 1}월`;
    $("todayPill").textContent = `오늘 · ${t.m + 1}월 ${t.d}일(${WEEKDAYS[new Date(t.y, t.m, t.d).getDay()]})`;

    const s = summarize(viewY, viewM, data);
    $("statAttend").innerHTML = `<span>${s.attend}</span>일`;
    $("statOvertime").innerHTML = `<span>${s.weekdayOt}</span>시간`;
    $("statWeekend").innerHTML = `<span>${s.weekendDays}</span>일`;

    const strip = $("statusStrip");
    const todayRec = loadMonth(t.y, t.m)[dayKey(t.y, t.m, t.d)];
    if (todayRec && todayRec.attended) {
      strip.textContent = `${t.m + 1}월 ${t.d}일 출근 ✓`;
      strip.className = "status-strip ok";
    } else {
      strip.textContent = `${t.m + 1}월 ${t.d}일 미출근`;
      strip.className = "status-strip off";
    }

    const cal = $("calendar");
    cal.innerHTML = "";
    const firstDow = new Date(viewY, viewM, 1).getDay();
    const last = new Date(viewY, viewM + 1, 0).getDate();
    for (let i = 0; i < firstDow; i++) {
      const empty = document.createElement("div");
      empty.className = "day empty";
      empty.setAttribute("aria-hidden", "true");
      cal.appendChild(empty);
    }
    for (let d = 1; d <= last; d++) {
      const dow = new Date(viewY, viewM, d).getDay();
      const rec = recordOf(data, viewY, viewM, d);
      const attended = !!(rec && rec.attended);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "day";
      const isToday = viewY === t.y && viewM === t.m && d === t.d;
      if (isToday) btn.classList.add("today");
      if (attended) btn.classList.add("attended");
      else if (dow === 0) btn.classList.add("sun");
      else if (dow === 6) btn.classList.add("sat");
      else btn.classList.add("weekday");

      let label = "미출근";
      if (attended) label = "출근";
      else if (dow === 0 || dow === 6) label = "주말";

      btn.setAttribute("aria-label", `${viewM + 1}월 ${d}일 ${label}`);
      btn.innerHTML = `<span class="num">${d}</span><span class="lbl">${label}</span>`;
      if (attended) {
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.2 16.2 5.3 12.3l-1.4 1.4 5.3 5.3 12-12-1.4-1.4z"/></svg>`;
        btn.appendChild(badge);
      }
      btn.addEventListener("click", () => onDayTap(d));
      cal.appendChild(btn);
    }

    if (salaryOpen) renderSalary();
  };

  const onDayTap = (d) => {
    const data = loadMonth(viewY, viewM);
    const key = dayKey(viewY, viewM, d);
    let rec = data[key];
    if (!rec || !rec.attended) {
      data[key] = { attended: true, overtime: rec ? (Number(rec.overtime) || 0) : 0 };
      saveMonth(viewY, viewM, data);
    }
    openSheet(d);
    render();
  };

  const openSheet = (d) => {
    selectedKey = dayKey(viewY, viewM, d);
    $("sheetOverlay").hidden = false;
    refreshSheet();
  };

  const closeSheet = () => {
    $("sheetOverlay").hidden = true;
    selectedKey = null;
  };

  const refreshSheet = () => {
    if (!selectedKey) return;
    const [ys, ms, ds] = selectedKey.split("-").map(Number);
    const y = ys, m = ms - 1, d = ds;
    const data = loadMonth(y, m);
    const rec = data[selectedKey] || { attended: false, overtime: 0 };
    const dow = WEEKDAYS[new Date(y, m, d).getDay()];
    const weekend = isWeekend(y, m, d);
    const status = rec.attended ? "출근" : "미출근";
    $("sheetTitle").textContent = `${m + 1}월 ${d}일 (${dow}) · ${status}`;
    $("toggleOn").classList.toggle("on", !!rec.attended);
    $("toggleOff").classList.toggle("on", !rec.attended);
    $("otRow").hidden = weekend;
    $("otLabel").hidden = weekend;
    $("otWeekendNote").hidden = !weekend;
    if (!weekend) {
      $("otRow").classList.toggle("disabled", !rec.attended);
      $("otRow").querySelectorAll(".ot-chip").forEach((chip) => {
        const h = Number(chip.dataset.hours);
        chip.classList.toggle("on", !!rec.attended && (Number(rec.overtime) || 0) === h);
      });
    }
  };

  const updateSelected = (patch) => {
    if (!selectedKey) return;
    const [ys, ms] = selectedKey.split("-").map(Number);
    const y = ys, m = ms - 1;
    const data = loadMonth(y, m);
    const prev = data[selectedKey] || { attended: false, overtime: 0 };
    const next = { ...prev, ...patch };
    if (!next.attended) {
      delete data[selectedKey];
    } else {
      data[selectedKey] = { attended: true, overtime: Number(next.overtime) || 0 };
    }
    saveMonth(y, m, data);
    refreshSheet();
    render();
  };

  $("toggleOn").addEventListener("click", () => updateSelected({ attended: true }));
  $("toggleOff").addEventListener("click", () => updateSelected({ attended: false }));
  $("otRow").addEventListener("click", (e) => {
    const chip = e.target.closest(".ot-chip");
    if (!chip) return;
    updateSelected({ attended: true, overtime: Number(chip.dataset.hours) });
  });
  $("sheetClose").addEventListener("click", closeSheet);
  $("sheetOverlay").addEventListener("click", (e) => {
    if (e.target === $("sheetOverlay")) closeSheet();
  });

  $("prevMonth").addEventListener("click", () => {
    if (viewM === 0) { viewY -= 1; viewM = 11; } else viewM -= 1;
    render();
  });
  $("nextMonth").addEventListener("click", () => {
    if (viewM === 11) { viewY += 1; viewM = 0; } else viewM += 1;
    render();
  });
  $("todayPill").addEventListener("click", () => {
    setViewToToday();
    render();
  });

  $("resetBtn").addEventListener("click", () => {
    $("confirmOverlay").hidden = false;
  });
  $("confirmCancel").addEventListener("click", () => {
    $("confirmOverlay").hidden = true;
  });
  $("confirmOverlay").addEventListener("click", (e) => {
    if (e.target === $("confirmOverlay")) $("confirmOverlay").hidden = true;
  });
  $("confirmOk").addEventListener("click", () => {
    localStorage.removeItem(STORE_PREFIX + monthKey(viewY, viewM));
    $("confirmOverlay").hidden = true;
    closeSheet();
    render();
    showToast("이달 기록을 초기화했습니다.");
  });

  $("salaryToggle").addEventListener("click", () => setSalaryOpen(!salaryOpen));
  $("basePayInput").addEventListener("blur", () => commitSettingInput("basePay"));
  $("rateInput").addEventListener("blur", () => commitSettingInput("overtimeRate"));
  ["basePayInput", "rateInput"].forEach((id) => {
    $(id).addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.target.blur();
      }
    });
  });

  $("sendBtn").addEventListener("click", async () => {
    const data = loadMonth(viewY, viewM);
    const text = buildShareText(viewY, viewM, data);
    if (navigator.share) {
      try {
        await navigator.share({ title: `${viewY}년 ${viewM + 1}월 출퇴근 기록`, text });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }
    const ok = await copyText(text);
    showToast(ok ? "복사했어요. 사장님께 붙여넣어 보내 주세요." : "복사를 할 수 없어요. 화면의 요약을 직접 보내 주세요.");
  });

  if (localStorage.getItem(HINT_KEY) === "1") {
    $("installHint").hidden = true;
  }
  $("hintClose").addEventListener("click", () => {
    localStorage.setItem(HINT_KEY, "1");
    $("installHint").hidden = true;
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("sheetOverlay").hidden) closeSheet();
    $("confirmOverlay").hidden = true;
  });

  render();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();
