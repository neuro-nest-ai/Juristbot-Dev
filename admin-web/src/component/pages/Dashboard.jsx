import "../style/dashboard.css";
import React, { useState, useEffect, useRef, useMemo } from "react";
import axiosInstance from "../config/config";
import CountUp from "react-countup";
import { toast } from "react-toastify";
import { format, subDays, isSameDay } from "date-fns";
import { enUS } from "date-fns/locale";
import { DateRange } from "react-date-range";
import "react-date-range/dist/styles.css";
import "react-date-range/dist/theme/default.css";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  LabelList,
} from "recharts";
import {
  LuUsers,
  LuUserPlus,
  LuIndianRupee,
  LuTrendingUp,
  LuCalendarDays,
  LuChevronDown,
  LuChartColumn,
  LuTable,
  LuMessagesSquare,
} from "react-icons/lu";
import mascot from "../../assets/mascot.png";
import { useTheme } from "../theme/ThemeProvider";

/* ---------- helpers ---------- */
const inr = (n) => Math.round(Number(n) || 0).toLocaleString("en-IN");

const inrCompact = (n) => {
  const v = Number(n) || 0;
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(1).replace(/\.0$/, "")}Cr`;
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(1).replace(/\.0$/, "")}L`;
  if (v >= 1e3) return `₹${(v / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
  return `₹${Math.round(v)}`;
};

const greetingFor = (date) => {
  const h = date.getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
};

const safeGet = (key) => {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
};

// Format a JS Date object as DD.MM.YYYY (what the backend expects)
const formatForApi = (dateObj) => {
  const dd = String(dateObj.getDate()).padStart(2, "0");
  const mm = String(dateObj.getMonth() + 1).padStart(2, "0");
  const yyyy = dateObj.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
};

const formatForLabel = (dateObj) => format(dateObj, "dd MMM yy", { locale: enUS });

const CHART_COLORS = {
  light: { bar: "#d97706", indigo: "#4f6bd8", grid: "#eceef4", axis: "#7a8099", cursor: "rgba(23,26,43,0.04)" },
  dark: { bar: "#c98317", indigo: "#6a82e6", grid: "#262b44", axis: "#8389a6", cursor: "rgba(255,255,255,0.04)" },
};

/* ---------- small pieces ---------- */
const KpiTile = ({ icon: Icon, label, value, prefix, hint, tone = "default", delay = 0 }) => (
  <article className={`kpi kpi--${tone}`} style={{ "--d": `${delay}ms` }}>
    <div className="kpi-top">
      <span className="kpi-icon" aria-hidden="true">
        <Icon />
      </span>
      <h3 className="kpi-label">{label}</h3>
    </div>
    <p className="kpi-value">
      {prefix && <span className="kpi-prefix">{prefix}</span>}
      <CountUp end={Number(value) || 0} duration={1.6} preserveValue formattingFn={inr} />
    </p>
    {hint && <p className="kpi-hint">{hint}</p>}
  </article>
);

const RevenueTooltip = ({ active, payload }) => {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0].payload;
  return (
    <div className="chart-tip">
      <span className="chart-tip-label">{p.month}</span>
      <strong>₹{inr(p.sales)}</strong>
    </div>
  );
};

/* ================================================================ */

const Dashboard = () => {
  const { theme } = useTheme();
  const colors = CHART_COLORS[theme] || CHART_COLORS.light;

  const [userCount, setUserCount] = useState(0);
  const [newuserCount, setnewuserCount] = useState(0);
  const [userCounts, setUserCounts] = useState({ activeUsers: 0, inactiveUsers: 0 });
  const [monthlyData, setMonthlyData] = useState([]);
  const [chartLoading, setChartLoading] = useState(true);
  const [view, setView] = useState("chart");

  const today = useMemo(() => new Date(), []);
  const [dateRange, setDateRange] = useState([{ startDate: today, endDate: today, key: "selection" }]);
  const [showPicker, setShowPicker] = useState(false);
  const pickerRef = useRef(null);

  const [activeUserCount, setActiveUserCount] = useState(0);
  const [usageLoading, setUsageLoading] = useState(false);
  const [totalAmount, setTotalAmount] = useState(0);
  const [monthlyRevenue, setMonthlyRevenue] = useState(0);

  const username = safeGet("username") || "there";

  /* ---------- data: revenue ---------- */
  useEffect(() => {
    const fetchTotalAmount = async () => {
      try {
        const response = await axiosInstance.get(`/admin/total-amount`);
        setTotalAmount(response.data.total_amount);
      } catch (err) {
        console.log(err.message);
      }
    };
    const fetchMonthlyRevenue = async () => {
      try {
        const response = await axiosInstance.get(`/admin/monthly-revenue`);
        setMonthlyRevenue(response.data.monthly_revenue);
      } catch (err) {
        console.log(err.message);
      }
    };
    fetchTotalAmount();
    fetchMonthlyRevenue();
  }, []);

  /* ---------- data: chat usage for a date range ---------- */
  const fetchActiveUsersRange = async (endpoint, setter, start, end) => {
    try {
      const { data } = await axiosInstance.post(endpoint, {
        startDate: formatForApi(start),
        endDate: formatForApi(end),
      });
      const countValue = Object.values(data || {}).find((v) => typeof v === "number") || 0;
      setter(countValue);
    } catch (error) {
      // non-2xx responses land here too (axios throws for them)
      console.log(`Failed to fetch active users from ${endpoint}`, error.response?.data || error.message);
      setter(0);
    }
  };

  const fetchAllUsageCounts = async (start, end) => {
    if (!start || !end) return;
    setUsageLoading(true);
    await Promise.all([fetchActiveUsersRange("/admincount/active-userscout", setActiveUserCount, start, end)]);
    setUsageLoading(false);
  };

  const applyRange = (startDate, endDate) => {
    setDateRange([{ startDate, endDate, key: "selection" }]);
    fetchAllUsageCounts(startDate, endDate);
  };

  const handleRangeChange = (ranges) => {
    const { startDate, endDate } = ranges.selection;
    applyRange(startDate, endDate);
  };

  const presets = [
    { id: "today", label: "Today", start: today, end: today },
    { id: "7d", label: "7 days", start: subDays(today, 6), end: today },
    { id: "30d", label: "30 days", start: subDays(today, 29), end: today },
  ];

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target)) setShowPicker(false);
    };
    const handleKey = (e) => e.key === "Escape" && setShowPicker(false);
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  useEffect(() => {
    fetchAllUsageCounts(today, today);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- data: monthly chart ---------- */
  useEffect(() => {
    const fetchMonthlyData = async () => {
      try {
        const { data: result } = await axiosInstance.get("/admin/monthlypichart");
        if (result.success) {
          setMonthlyData(
            (result.data || []).map((item) => ({ month: item.Month, sales: parseFloat(item.Sales) || 0 }))
          );
        }
      } catch (error) {
        console.error("Error fetching monthly sales data:", error);
      } finally {
        setChartLoading(false);
      }
    };
    fetchMonthlyData();
  }, []);

  /* ---------- data: users ---------- */
  useEffect(() => {
    const fetchUserCount = async () => {
      try {
        const response = await axiosInstance.get(`/admin/users`);
        setUserCount(response.data.userCount);
      } catch (err) {
        console.error("Error fetching user count:", err);
      }
    };
    const fetchNewUsers = async () => {
      try {
        const response = await axiosInstance.get(`/admin/newusers`);
        setnewuserCount(response.data.userCount);
      } catch (err) {
        console.error("Error fetching user data:", err);
      }
    };
    const fetchUserStatus = async () => {
      try {
        const response = await axiosInstance.get(`/admin/userstatus`);
        setUserCounts(response.data);
      } catch (err) {
        console.log(err, "failed");
        toast.error("Couldn't load user status. Check that the API server is running.");
      }
    };
    fetchUserCount();
    fetchNewUsers();
    fetchUserStatus();
  }, []);

  /* ---------- derived ---------- */
  const { startDate, endDate } = dateRange[0];
  const activePreset = presets.find((p) => isSameDay(p.start, startDate) && isSameDay(p.end, endDate));

  const active = Number(userCounts.activeUsers) || 0;
  const inactive = Number(userCounts.inactiveUsers) || 0;
  const statusTotal = active + inactive;
  const activePct = statusTotal ? Math.round((active / statusTotal) * 100) : 0;

  const revenueTotal = monthlyData.reduce((s, d) => s + d.sales, 0);
  const bestMonth = monthlyData.reduce((best, d) => (!best || d.sales > best.sales ? d : best), null);

  const rangeSentence = isSameDay(startDate, endDate)
    ? isSameDay(startDate, today)
      ? "chatted with Juristbot today"
      : `chatted on ${format(startDate, "d MMM yyyy")}`
    : `chatted between ${format(startDate, "d MMM")} and ${format(endDate, "d MMM yyyy")}`;

  return (
    <div className="dash">
      {/* ================= Hero ================= */}
      <section className="dash-hero" aria-label="Welcome">
        <div className="dash-hero-copy">
          <p className="dash-hero-date">{format(today, "EEEE, d MMMM")}</p>
          <h2 className="dash-hero-title">
            {greetingFor(new Date())}, <span className="dash-hero-name">{username}</span>
          </h2>
          <p className="dash-hero-sub">Here's how Juristbot is doing right now.</p>
          <div className="dash-hero-pills">
            <span className="hero-pill">
              <strong>{inr(newuserCount)}</strong> new sign-ups
            </span>
            <span className="hero-pill">
              <strong>{inr(active)}</strong> active users
            </span>
            <span className="hero-pill hero-pill--amber">
              <strong>₹{inr(monthlyRevenue)}</strong> this month
            </span>
          </div>
        </div>
        <div className="dash-hero-art" aria-hidden="true">
          <span className="hero-disc" />
          <span className="hero-ring" />
          <img src={mascot} alt="" className="hero-mascot" />
        </div>
      </section>

      {/* ================= Chat usage ================= */}
      <section className="panel usage" aria-labelledby="usage-title">
        <div className="panel-head">
          <div className="panel-title-wrap">
            <span className="panel-icon">
              <LuMessagesSquare />
            </span>
            <h3 id="usage-title" className="panel-title">
              Chat usage
            </h3>
          </div>
        </div>

        <div className="usage-body">
          <p className={`usage-number ${usageLoading ? "is-loading" : ""}`}>
            <CountUp end={Number(activeUserCount) || 0} duration={1.2} preserveValue formattingFn={inr} />
          </p>
          <p className="usage-caption">people {rangeSentence}</p>
        </div>

        <div className="usage-controls">
          <div className="seg" role="group" aria-label="Quick date ranges">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`seg-btn ${activePreset?.id === p.id ? "is-on" : ""}`}
                onClick={() => applyRange(p.start, p.end)}
                aria-pressed={activePreset?.id === p.id}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="range" ref={pickerRef}>
            <button
              type="button"
              className={`range-btn ${!activePreset ? "is-custom" : ""}`}
              onClick={() => setShowPicker((prev) => !prev)}
              aria-expanded={showPicker}
              aria-haspopup="dialog"
            >
              <LuCalendarDays aria-hidden="true" />
              <span>
                {formatForLabel(startDate)} – {formatForLabel(endDate)}
              </span>
              <LuChevronDown className={`range-caret ${showPicker ? "is-up" : ""}`} aria-hidden="true" />
            </button>

            {showPicker && (
              <div className="range-pop" role="dialog" aria-label="Choose a date range">
                <DateRange
                  editableDateInputs={true}
                  onChange={handleRangeChange}
                  moveRangeOnFirstSelection={false}
                  ranges={dateRange}
                  maxDate={today}
                  rangeColors={["#ffb81c"]}
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ================= KPI tiles ================= */}
      <div className="kpis">
        <KpiTile icon={LuUsers} label="Total users" value={userCount} hint="Everyone who has signed up" delay={0} />
        <KpiTile icon={LuUserPlus} label="New users" value={newuserCount} hint="Recently joined" tone="indigo" delay={60} />
        <KpiTile
          icon={LuIndianRupee}
          label="Total revenue"
          value={totalAmount}
          prefix="₹"
          hint="All-time collections"
          tone="brand"
          delay={120}
        />
        <KpiTile
          icon={LuTrendingUp}
          label="Monthly revenue"
          value={monthlyRevenue}
          prefix="₹"
          hint="Collected this month"
          tone="green"
          delay={180}
        />
      </div>

      {/* ================= Revenue chart ================= */}
      <section className="panel revenue" aria-labelledby="rev-title">
        <div className="panel-head">
          <div>
            <h3 id="rev-title" className="panel-title">
              Revenue by month
            </h3>
            <p className="panel-sub">
              {monthlyData.length
                ? `₹${inr(revenueTotal)} across ${monthlyData.length} month${monthlyData.length > 1 ? "s" : ""}${
                    bestMonth ? `, best was ${bestMonth.month}` : ""
                  }`
                : "Monthly collections from subscriptions"}
            </p>
          </div>
          <div className="seg seg--icons" role="group" aria-label="Choose view">
            <button
              type="button"
              className={`seg-btn ${view === "chart" ? "is-on" : ""}`}
              onClick={() => setView("chart")}
              aria-pressed={view === "chart"}
              title="Chart view"
            >
              <LuChartColumn aria-hidden="true" />
              <span className="seg-text">Chart</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${view === "table" ? "is-on" : ""}`}
              onClick={() => setView("table")}
              aria-pressed={view === "table"}
              title="Table view"
            >
              <LuTable aria-hidden="true" />
              <span className="seg-text">Table</span>
            </button>
          </div>
        </div>

        {chartLoading ? (
          <div className="chart-skeleton" aria-label="Loading chart">
            {Array.from({ length: 8 }).map((_, i) => (
              <span key={i} style={{ height: `${30 + ((i * 37) % 60)}%` }} />
            ))}
          </div>
        ) : monthlyData.length === 0 ? (
          <div className="empty">
            <LuChartColumn aria-hidden="true" />
            <p>No revenue recorded yet. Collections will show here once the first subscription is paid.</p>
          </div>
        ) : view === "chart" ? (
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData} margin={{ top: 28, right: 8, left: -8, bottom: 0 }} barCategoryGap="28%">
                <CartesianGrid vertical={false} stroke={colors.grid} />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: colors.axis, fontSize: 12 }}
                  interval="preserveStartEnd"
                  dy={6}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: colors.axis, fontSize: 12 }}
                  tickFormatter={inrCompact}
                  width={60}
                />
                <Tooltip content={<RevenueTooltip />} cursor={{ fill: colors.cursor, radius: 8 }} />
                <Bar dataKey="sales" radius={[6, 6, 0, 0]} maxBarSize={44} animationDuration={700}>
                  {monthlyData.map((d) => (
                    <Cell key={d.month} fill={colors.bar} fillOpacity={bestMonth && d.month === bestMonth.month ? 1 : 0.6} />
                  ))}
                  <LabelList
                    dataKey="sales"
                    position="top"
                    offset={8}
                    content={({ x, y, width, value, index }) =>
                      bestMonth && monthlyData[index]?.month === bestMonth.month ? (
                        <text
                          x={x + width / 2}
                          y={y - 8}
                          textAnchor="middle"
                          className="bar-label"
                          fill="currentColor"
                        >
                          {inrCompact(value)}
                        </text>
                      ) : null
                    }
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="rev-table-wrap">
            <table className="rev-table">
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col">Revenue</th>
                  <th scope="col">Share</th>
                </tr>
              </thead>
              <tbody>
                {monthlyData.map((d) => (
                  <tr key={d.month}>
                    <td>{d.month}</td>
                    <td>₹{inr(d.sales)}</td>
                    <td>{revenueTotal ? Math.round((d.sales / revenueTotal) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ================= User status ================= */}
      <section className="panel dash-activity" aria-labelledby="status-title">
        <div className="panel-head">
          <div>
            <h3 id="status-title" className="panel-title">
              User activity
            </h3>
            <p className="panel-sub">{inr(statusTotal)} accounts in total</p>
          </div>
        </div>

        <div className="status-hero">
          <span className="status-pct">{activePct}%</span>
          <span className="status-pct-label">of accounts are active</span>
        </div>

        <div
          className="propbar"
          role="img"
          aria-label={`${inr(active)} active and ${inr(inactive)} inactive users`}
        >
          {statusTotal === 0 ? (
            <span className="propbar-empty" />
          ) : (
            <>
              {active > 0 && <span className="propbar-seg propbar-seg--a" style={{ flexGrow: active }} />}
              {inactive > 0 && <span className="propbar-seg propbar-seg--b" style={{ flexGrow: inactive }} />}
            </>
          )}
        </div>

        <ul className="status-legend">
          <li>
            <span className="dot dot--a" aria-hidden="true" />
            <span className="status-legend-label">Active</span>
            <strong>{inr(active)}</strong>
          </li>
          <li>
            <span className="dot dot--b" aria-hidden="true" />
            <span className="status-legend-label">Inactive</span>
            <strong>{inr(inactive)}</strong>
          </li>
        </ul>
      </section>
    </div>
  );
};

export default Dashboard;
