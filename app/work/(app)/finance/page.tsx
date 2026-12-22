import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import type { FinIncome } from "@/lib/work/data";
import {
  getApps,
  getBudgets,
  getClients,
  getExpenses,
  getHrProfiles,
  getIncome,
  getMe,
  getPayrollParams,
  getProjects,
  getRecurringCosts,
  getRequests,
  getTimeEntries,
  getUsers,
  getCashCounts,
  getPayConfirmations,
} from "@/lib/work/data";
import { editsFinance, seesFinance } from "@/lib/work/people";
import { BONUS_PART, days360, isSalaryPart, monthlyCost, payDetails, payParts, splitBonus, pilaAmount, yearBenefits, type PilaPart } from "@/lib/work/payroll";
import { PayConfirmButtons } from "@/components/work/hr/pay-confirm";
import {
  APP_STATUS_LABEL,
  appsMonth,
  CATEGORY_LABEL,
  FIN_CATEGORIES,
  FREQ_LABEL,
  dueInMonth,
  lastMonths,
  monthLabel,
  monthlyEquivalent,
  PILA_VENDOR,
  pilaDescription,
  upcomingPayments,
} from "@/lib/work/finance";
import { cn } from "@/lib/work/utils";
import { PageHeader, ClientMark } from "@/components/work/shared/page-header";
import { MetricCard } from "@/components/work/shared/metric-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/work/ui/card";
import { Button } from "@/components/work/ui/button";
import { money } from "@/components/work/hr/labels";
import {
  BudgetEditor,
  ConfirmPaymentButton,
  DeleteButton,
  ExpenseDialog,
  IncomeDialog,
  PilaPaidButton,
  CashCountButton,
  DeleteCashCount,
  MarkPaidButton,
  RecurringDialog,
} from "@/components/work/finance/forms";
import { AppDialog, DeleteAppItem, PlanDialog, SubscribersInput } from "@/components/work/finance/apps";

export const metadata: Metadata = { title: "Finanzas · O R-K WORK" };

const TABS = [
  { id: "summary", label: "Resumen" },
  { id: "expenses", label: "Gastos" },
  { id: "fixed", label: "Gastos fijos" },
  { id: "payroll", label: "Nómina" },
  { id: "income", label: "Ingresos" },
  { id: "budget", label: "Presupuesto" },
  { id: "projects", label: "Rentabilidad" },
  { id: "apps", label: "Aplicaciones" },
] as const;

/** The benefit columns of the Nómina tab, for the year on screen. */
const BENEFIT_COLUMNS = [
  { key: "prima-1", part: 3, label: "Prima de junio", period: (y: number) => `${y}-06`, due: (y: number) => `${y}-06-30` },
  { key: "prima-2", part: 3, label: "Prima de diciembre", period: (y: number) => `${y}-12`, due: (y: number) => `${y}-12-20` },
  { key: "cesantias", part: 4, label: "Cesantías", period: (y: number) => `${y}-12`, due: (y: number) => `${y + 1}-02-14` },
  { key: "interests", part: 5, label: "Intereses a cesantías", period: (y: number) => `${y}-12`, due: (y: number) => `${y + 1}-01-31` },
] as const;

const short = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)} M` : n >= 1000 ? `$${Math.round(n / 1000)} mil` : money(n);
const day = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString("es", { day: "numeric", month: "short" });

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ tab?: string; month?: string }> }) {
  const sp = await searchParams;
  const me = await getMe();
  if (!seesFinance(me)) redirect("/work/home");
  const readOnly = !editsFinance(me);

  const today = new Date().toLocaleDateString("en-CA");
  const ym = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7);
  const tab = TABS.some((t) => t.id === sp.tab) ? sp.tab! : "summary";
  const [year, month] = ym.split("-").map(Number);
  const months12 = lastMonths(ym, 12);
  const from12 = `${months12[0]}-01`;
  const monthEnd = new Date(year, month, 0).toLocaleDateString("en-CA");
  const prevYm = lastMonths(ym, 2)[0];
  const nextMonth = new Date(year, month, 1).toLocaleDateString("en-CA").slice(0, 7);
  // Income and expenses load 12 months ahead too, for the month-by-month balance.
  const horizonEnd = new Date(year + 1, month, 0).toLocaleDateString("en-CA");

  const [recurring, allExpenses, income, budgets, prevBudgets, nextBudgets, lastYearBudgets, files, params, users, clients, projects, requests, entries, appData] =
    await Promise.all([
      getRecurringCosts(),
      getExpenses(from12, horizonEnd),
      getIncome(from12, horizonEnd),
      getBudgets(year),
      getBudgets(Number(prevYm.slice(0, 4))),
      getBudgets(year + 1),
      getBudgets(year - 1),
      getHrProfiles(),
      getPayrollParams(),
      getUsers(),
      getClients(),
      getProjects(),
      getRequests(),
      getTimeEntries(),
      getApps(),
    ]);
  const [payConfirmations, cashCounts] = await Promise.all([getPayConfirmations(months12[0]), getCashCounts()]);

  // The social-security form (PILA) is recorded as a payroll expense only to track that it was paid:
  // its cost is already in payroll, so it stays out of every expense total.
  const isPila = (e: (typeof allExpenses)[number]) => e.category === "payroll" && e.vendor === PILA_VENDOR;
  const pilaPaid = allExpenses.filter(isPila);
  const expenses = allExpenses.filter((e) => !isPila(e));

  /* ----------------------------------------------------- payroll --- */
  const staff = users.filter((u) => u.active && u.role !== "client");
  const monthStart = `${ym}-01`;
  const people = staff
    .map((u) => {
      const f = files.find((x) => x.userId === u.id);
      const c = f ? monthlyCost(f, params) : null;
      // The extra bonus starts the month after someone joins, unless they join on the 1st.
      const nb = f?.bonus ? monthlyCost({ ...f, bonus: 0 }, params) : c;
      return f && c && nb
        ? {
            user: u,
            file: f,
            full: c.company,
            net: c.employeeNet,
            ss: c.socialSecurity,
            fullNoBonus: nb.company,
            netNoBonus: nb.employeeNet,
            ssNoBonus: nb.socialSecurity,
          }
        : null;
    })
    .filter(Boolean) as {
    user: (typeof users)[number];
    file: (typeof files)[number];
    full: number;
    net: number;
    ss: PilaPart[];
    fullNoBonus: number;
    netNoBonus: number;
    ssNoBonus: PilaPart[];
  }[];
  /** Payroll of a month, prorated by the days each person is hired in it. */
  const payrollFor = (m: string) => {
    const [y, mo] = m.split("-").map(Number);
    const days = new Date(y, mo, 0).getDate();
    const first = `${m}-01`;
    const last = `${m}-${String(days).padStart(2, "0")}`;
    return people
      .map((x) => {
        const from = x.file.startDate && x.file.startDate > first ? x.file.startDate : first;
        const to = x.file.endDate && x.file.endDate < last ? x.file.endDate : last;
        if (from > to) return null;
        const worked = Number(to.slice(8)) - Number(from.slice(8)) + 1;
        const joined = !!x.file.startDate && x.file.startDate > first;
        const [full, net, ss] = joined ? [x.fullNoBonus, x.netNoBonus, x.ssNoBonus] : [x.full, x.net, x.ss];
        return {
          ...x,
          days: worked,
          cost: Math.round((full * worked) / days),
          monthNet: Math.round((net * worked) / days),
          // The PILA form counts days on a 30-day month.
          monthSs: pilaAmount(ss, days360(from, to)),
          /** The same form, by fund, as the operator rounds each one. */
          ssFunds: ss.map((f) => ({ label: f.label, amount: pilaAmount([f], days360(from, to)) })),
          // Share of the month's payments HR confirmed as paid.
          // Share of the month's payments (the fortnights and the bonus) confirmed as paid.
          paidShare:
            payConfirmations.filter((c) => c.userId === x.user.id && c.period === m && isSalaryPart(c.part)).length /
            (payParts(x.file.paymentFrequency).length + (x.file.bonus && !joined && worked === days ? 1 : 0)),
          noBonus: joined && x.full !== x.fullNoBonus,
          partial: worked < days,
        };
      })
      .filter(Boolean) as ((typeof people)[number] & { days: number; cost: number; monthNet: number; monthSs: number; ssFunds: { label: string; amount: number }[]; paidShare: number; noBonus: boolean; partial: boolean })[];
  };
  const payrollRows = payrollFor(ym);
  /** Social-security form of a month: amount due and, once confirmed, the payment. */
  const pilaFor = (m: string) => ({
    m,
    amount: payrollFor(m).reduce((a, r) => a + r.monthSs, 0),
    people: payrollFor(m).filter((r) => r.monthSs > 0),
    paid: pilaPaid.find((e) => e.description === pilaDescription(m)) ?? null,
  });
  const pilaMonths = [pilaFor(prevYm), pilaFor(ym)].filter((x) => x.amount || x.paid);
  const payroll = payrollRows.reduce((a, r) => a + r.cost, 0);
  /**
   * Each payment of a person in the month, as HR pays it: the bonus goes whole in the month's last payment.
   * A month someone joins or leaves splits the prorated net evenly instead.
   */
  const paymentsOf = (r: (typeof payrollRows)[number]) => {
    const parts = payParts(r.file.paymentFrequency);
    const nets = r.partial || r.noBonus ? null : payDetails(r.file, params, { today, vacationDays: 0 })?.payments;
    const pays = parts.map((p, i) => ({ ...p, amount: nets?.[i]?.net ?? Math.round(r.monthNet / parts.length) }));
    // The bonus is its own payment, confirmed apart; a month someone joins has none, one they leave keeps it prorated.
    return nets ? splitBonus(pays, r.file.bonus ?? 0) : pays;
  };
  /** What makes up each fortnight (salary, transport allowance, deductions), without the bonus, which is paid apart. */
  const linesOf = (r: (typeof payrollRows)[number]) => {
    if (r.partial || r.noBonus) return null;
    const payments = payDetails(r.file, params, { today, vacationDays: 0 })?.payments ?? [];
    return payments.map((p) => p.lines.filter((l) => !/^Bono/.test(l.label)));
  };
  const pilaNow = pilaFor(ym);
  /* What the payer confirmed for the month on screen: each payment, then the year's benefits. */
  const salaryDue = payrollRows.flatMap((r) =>
    paymentsOf(r).map((p) => ({ userId: r.user.id, part: p.part, amount: p.amount })),
  );
  const isPaid = (userId: string, period: string, part: number) =>
    payConfirmations.find((c) => c.userId === userId && c.period === period && c.part === part);
  const netDue = salaryDue.reduce((a, x) => a + x.amount, 0);
  const paidSalary = salaryDue.map((x) => isPaid(x.userId, ym, x.part)).filter(Boolean);
  const netPaid = paidSalary.reduce((a, c) => a + c!.amount, 0);
  const paidCount = paidSalary.length;
  const dueCount = salaryDue.length;
  // Cesantías and their interest are paid in January and February, so those months still show the year before.
  const benefitYear = month <= 2 ? year - 1 : year;
  const benefitRows = people
    .map((x) => ({ user: x.user, benefits: yearBenefits(x.file, params, benefitYear) }))
    .filter((x) => x.benefits.length);
  const benefitsDue = benefitRows.reduce((a, x) => a + x.benefits.reduce((b, y) => b + y.amount, 0), 0);
  const benefitsPaid = benefitRows.reduce(
    (a, x) => a + x.benefits.reduce((b, y) => b + (isPaid(x.user.id, y.period, y.part)?.amount ?? 0), 0),
    0,
  );
  // Monthly run-rate: everyone hired, full month. From the current month on it also counts those starting
  // later; a past month only shows who had already joined by its end.
  const pastMonth = ym < today.slice(0, 7);
  const active = people.filter(
    (x) => (!x.file.endDate || x.file.endDate >= monthStart) && !(pastMonth && x.file.startDate && x.file.startDate > monthEnd),
  );
  const payrollRunRate = active.reduce((a, x) => a + x.full, 0);
  const upcomingHires = active.filter((x) => x.file.startDate && x.file.startDate > monthEnd);

  /* ---------------------------------------------- this month's costs --- */
  const inMonth = (d: string) => d.slice(0, 7) === ym;
  const monthExpenses = expenses.filter((e) => inMonth(e.spentOn));
  const dueThisMonth = recurring
    .map((r) => ({ r, due: dueInMonth(r, ym) }))
    .filter((x): x is { r: (typeof recurring)[number]; due: string } => !!x.due);
  const registeredRecurring = new Set(monthExpenses.map((e) => e.recurringId).filter(Boolean));
  const pendingRecurring = dueThisMonth.filter((x) => !registeredRecurring.has(x.r.id));

  /** Fixed costs that exist in the month on screen: started by its end and not ended before it. */
  const recurringInMonth = recurring.filter((r) => r.startOn <= monthEnd && (!r.endOn || r.endOn >= monthStart));
  const fixedMonthly = recurringInMonth.filter((r) => r.active).reduce((a, r) => a + monthlyEquivalent(r), 0);
  const fixedByCategory = recurringInMonth
    .filter((r) => r.active)
    .reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.category]: (acc[r.category] ?? 0) + monthlyEquivalent(r) }), {});

  const spentByCategory: Record<string, number> = { payroll };
  for (const e of monthExpenses) spentByCategory[e.category] = (spentByCategory[e.category] ?? 0) + e.amount;
  for (const x of pendingRecurring) spentByCategory[x.r.category] = (spentByCategory[x.r.category] ?? 0) + x.r.amount;

  const totalCost = Object.values(spentByCategory).reduce((a, b) => a + b, 0);
  // Income only counts once finance confirms the money came in, in the month it came in.
  const thisMonth = today.slice(0, 7);
  // Pending installments of an inactive client are no longer expected.
  const inactiveClients = new Set(clients.filter((c) => !c.active).map((c) => c.id));
  const paidIn = (i: (typeof income)[number], m: string) => i.status === "paid" && (i.paidOn ?? i.issuedOn).slice(0, 7) === m;
  const awaiting = (i: (typeof income)[number]) =>
    (i.status === "scheduled" || i.status === "invoiced") && !(i.status === "scheduled" && i.clientId && inactiveClients.has(i.clientId));
  /** Not confirmed yet: due in `m`, plus anything overdue from earlier months when `m` is the current month. */
  const awaitingIn = (i: (typeof income)[number], m: string) =>
    awaiting(i) && (i.issuedOn.slice(0, 7) === m || (m === thisMonth && i.issuedOn.slice(0, 7) < m));
  const incomeTotal = income.filter((i) => paidIn(i, ym)).reduce((a, i) => a + i.amount, 0);
  const pendingMonthList = income.filter((i) => awaitingIn(i, ym)).sort((a, b) => a.issuedOn.localeCompare(b.issuedOn));
  const pendingMonth = pendingMonthList.reduce((a, i) => a + i.amount, 0);
  const receivable = income.filter(awaiting).filter((i) => i.issuedOn <= today).reduce((a, i) => a + i.amount, 0);
  const margin = incomeTotal - totalCost;

  const budgetFor = (y: number, m: number, list: typeof budgets) =>
    Object.fromEntries(list.filter((b) => b.month === m).map((b) => [b.category, b.amount])) as Record<string, number>;
  const budget = budgetFor(year, month, budgets);
  const prevBudget = budgetFor(Number(prevYm.slice(0, 4)), Number(prevYm.slice(5, 7)), prevBudgets);
  const budgetTotal = Object.values(budget).reduce((a, b) => a + b, 0);

  /* ----------------------------------------------------- 12-month --- */
  const trend = months12.map((m) => {
    const ex = expenses.filter((e) => e.spentOn.slice(0, 7) === m).reduce((a, e) => a + e.amount, 0);
    const pend = m === ym ? pendingRecurring.reduce((a, x) => a + x.r.amount, 0) : 0;
    const inc = income.filter((i) => paidIn(i, m)).reduce((a, i) => a + i.amount, 0);
    return { m, cost: ex + pend + payrollFor(m).reduce((a, r) => a + r.cost, 0), income: inc };
  });
  const trendMax = Math.max(1, ...trend.flatMap((t) => [t.cost, t.income]));

  /* ---------------------------------------------- profitability --- */
  const hourlyCost = new Map(people.map((r) => [r.user.id, r.full / 160]));
  const projectOf = new Map(requests.map((r) => [r.id, r.projectId]));
  const laborOf = (list: typeof entries) => list.reduce((a, e) => a + (e.minutes / 60) * (hourlyCost.get(e.userId) ?? 0), 0);
  // Everything in the month on screen: money confirmed in it, what is still to confirm, its costs and hours.
  const row = (inc: typeof income, ex: typeof expenses, work: typeof entries) => {
    const real = inc.filter((i) => paidIn(i, ym)).reduce((a, i) => a + i.amount, 0);
    const scheduled = inc.filter((i) => awaitingIn(i, ym)).reduce((a, i) => a + i.amount, 0);
    ex = ex.filter((e) => inMonth(e.spentOn));
    work = work.filter((e) => inMonth(e.workedOn));
    const direct = ex.reduce((a, e) => a + e.amount, 0);
    const labor = laborOf(work);
    const minutes = work.reduce((a, e) => a + e.minutes, 0);
    const cost = direct + labor;
    return { real, scheduled, direct, labor, minutes, cost, margin: real - cost, projected: real + scheduled - cost };
  };
  const clientOfProject = new Map(projects.map((p) => [p.id, p.clientId]));
  const profit = projects
    .map((p) => ({
      p,
      ...row(
        income.filter((i) => i.projectId === p.id),
        expenses.filter((e) => e.projectId === p.id),
        entries.filter((e) => projectOf.get(e.requestId) === p.id),
      ),
    }))
    .filter((x) => x.real || x.scheduled || x.cost)
    .sort((a, b) => b.real + b.scheduled - (a.real + a.scheduled));
  const profitByClient = clients
    .map((c) => ({
      c,
      ...row(
        income.filter((i) => i.clientId === c.id),
        expenses.filter((e) => e.clientId === c.id || (e.projectId && clientOfProject.get(e.projectId) === c.id)),
        entries.filter((e) => clientOfProject.get(projectOf.get(e.requestId) ?? "") === c.id),
      ),
    }))
    .filter((x) => x.real || x.scheduled || x.cost)
    .sort((a, b) => b.real + b.scheduled - (a.real + a.scheduled));

  /* ------------------------------------------- income vs general costs --- */
  /** Income and general costs of one month. Client income only counts once its payment is confirmed. */
  const balanceFor = (m: string): BalanceRow => {
    const ex = expenses.filter((e) => e.spentOn.slice(0, 7) === m);
    const paid = new Set(ex.map((e) => e.recurringId).filter(Boolean));
    // Fixed costs not registered yet still count from the current month on.
    const due = m >= thisMonth ? recurring.filter((r) => dueInMonth(r, m) && !paid.has(r.id)).reduce((a, r) => a + r.amount, 0) : 0;
    // Budget not spent yet counts as planned spend; payroll already comes from HR.
    const [by, bm] = m.split("-").map(Number);
    const plan = budgetFor(by, bm, by === year ? budgets : by === year + 1 ? nextBudgets : by === year - 1 ? lastYearBudgets : []);
    const spentIn = (cat: string) =>
      ex.filter((e) => e.category === cat).reduce((a, e) => a + e.amount, 0) +
      (m >= thisMonth ? recurring.filter((r) => r.category === cat && dueInMonth(r, m) && !paid.has(r.id)).reduce((a, r) => a + r.amount, 0) : 0);
    const budgeted = Object.entries(plan)
      .filter(([cat]) => cat !== "payroll")
      .reduce((a, [cat, amount]) => a + Math.max(0, amount - spentIn(cat)), 0);
    const apps = appsMonth(appData.apps, appData.plans, appData.subscribers, m);
    return {
      apps: apps.reduce((a, x) => a + x.mrr, 0),
      appsCost: apps.reduce((a, x) => a + x.cost, 0),
      budgeted,
      m,
      paid: income.filter((i) => paidIn(i, m)).reduce((a, i) => a + i.amount, 0),
      pending: income.filter((i) => awaitingIn(i, m)).reduce((a, i) => a + i.amount, 0),
      // From the current month on, payroll and fixed costs only count once someone confirms they were paid;
      // the rest waits apart as "falta pagar". Past months count all their payroll.
      payroll: m >= thisMonth ? payrollFor(m).reduce((a, r) => a + r.cost * Math.min(1, r.paidShare), 0) : payrollFor(m).reduce((a, r) => a + r.cost, 0),
      payrollPending: m >= thisMonth ? payrollFor(m).reduce((a, r) => a + r.cost * Math.max(0, 1 - r.paidShare), 0) : 0,
      fixed: ex.filter((e) => e.recurringId).reduce((a, e) => a + e.amount, 0),
      fixedPending: due,
      other: ex.filter((e) => !e.recurringId).reduce((a, e) => a + e.amount, 0),
    };
  };
  const balance = balanceFor(ym);
  /**
   * Money left from every month before `m`, starting from the oldest month loaded (12 back from the one on
   * screen): each month's confirmed income minus its general costs, carried over.
   */
  const openingOf = (m: string) =>
    months12
      .filter((x) => x < m)
      .map(balanceFor)
      .reduce((a, r) => a + r.paid + r.apps - (r.payroll + r.fixed + r.appsCost + r.other + r.budgeted), 0);

  /* ------------------------------------------------------ money today --- */
  /**
   * Money in the bank today: the latest balance finance read from the bank, plus the client payments
   * confirmed after that day, minus the expenses and the payroll and benefit payments confirmed after it.
   * With no bank balance yet it adds up everything loaded, from zero.
   */
  const cashAnchor = cashCounts.find((c) => c.countedOn <= today) ?? null;
  const afterAnchor = (d: string | null | undefined) => !!d && (!cashAnchor || d > cashAnchor.countedOn) && d <= today;
  const userName = (id: string) => users.find((u) => u.id === id)?.name ?? "Persona";
  const payLabel = (part: number) =>
    part === 1 ? "1ª quincena o pago del mes" : part === 2 ? "2ª quincena" : part === 3 ? "prima" : part === 4 ? "cesantías" : part === 5 ? "intereses a cesantías" : "bono";
  const cashMoves = [
    ...income
      .filter((i) => i.status === "paid" && afterAnchor(i.paidOn ?? i.issuedOn))
      .map((i) => ({
        id: `in-${i.id}`,
        on: (i.paidOn ?? i.issuedOn)!,
        label: `${clients.find((c) => c.id === i.clientId)?.name ?? "Ingreso"} · ${i.description}`,
        amount: i.amount,
      })),
    ...allExpenses
      .filter((e) => e.paid !== false && afterAnchor(e.spentOn))
      .map((e) => ({ id: `ex-${e.id}`, on: e.spentOn, label: [e.vendor, e.description].filter(Boolean).join(" · ") || "Gasto", amount: -e.amount })),
    ...payConfirmations
      .filter((c) => afterAnchor(c.paidOn))
      .map((c) => ({ id: `pay-${c.id}`, on: c.paidOn, label: `Nómina · ${userName(c.userId)} · ${payLabel(c.part)}`, amount: -c.amount })),
    // A closed month's payroll counts as paid even if nobody confirmed it, as in the balance below:
    // each unconfirmed payment leaves on the month's last day, for its net.
    ...months12
      .filter((m) => m < thisMonth)
      .flatMap((m) => {
        const [y, mo] = m.split("-").map(Number);
        const last = new Date(y, mo, 0).toLocaleDateString("en-CA");
        if (!afterAnchor(last)) return [];
        return payrollFor(m).flatMap((r) =>
          paymentsOf(r)
            .filter((p) => !payConfirmations.some((c) => c.userId === r.user.id && c.period === m && c.part === p.part))
            .map((p) => ({
              id: `assumed-${m}-${r.user.id}-${p.part}`,
              on: last,
              label: `Nómina de ${monthLabel(m, { month: "long" })} · ${r.user.name} · ${p.label} (sin confirmar, se da por pagada)`,
              amount: -p.amount,
            })),
        );
      }),
  ].sort((a, b) => b.on.localeCompare(a.on) || a.amount - b.amount);
  const cashIn = cashMoves.filter((x) => x.amount > 0).reduce((a, x) => a + x.amount, 0);
  const cashOut = cashMoves.filter((x) => x.amount < 0).reduce((a, x) => a - x.amount, 0);
  const cashNow = (cashAnchor?.amount ?? 0) + cashIn - cashOut;

  /**
   * Money in the bank that is not free: what payroll has already counted as spent (the full monthly cost, with
   * the prima, cesantías, vacations and contributions it sets aside) but has not left the bank yet. It is payroll
   * counted in the balance below minus the payroll money that actually left (payments, PILA and benefits).
   */
  const payrollCounted = months12.filter((m) => m <= thisMonth).reduce((a, m) => a + balanceFor(m).payroll, 0);
  const inWindow = (d: string | null | undefined) => !!d && d >= `${months12[0]}-01` && d <= today;
  const payrollLeft =
    payConfirmations.filter((c) => inWindow(c.paidOn) && c.period >= months12[0]).reduce((a, c) => a + c.amount, 0) +
    months12
      .filter((m) => m < thisMonth)
      .reduce(
        (a, m) =>
          a +
          payrollFor(m).reduce(
            (b, r) =>
              b +
              paymentsOf(r)
                .filter((p) => !payConfirmations.some((c) => c.userId === r.user.id && c.period === m && c.part === p.part))
                .reduce((x, p) => x + p.amount, 0),
            0,
          ),
        0,
      ) +
    pilaPaid.filter((e) => inWindow(e.spentOn)).reduce((a, e) => a + e.amount, 0);
  const reserved = Math.max(0, Math.round(payrollCounted - payrollLeft));
  const freeNow = cashNow - reserved;

  /* ------------------------------------------------- subscription apps --- */
  const appsNow = appsMonth(appData.apps, appData.plans, appData.subscribers, ym);
  const appsMrr = appsNow.reduce((a, x) => a + x.mrr, 0);
  const appsCost = appsNow.reduce((a, x) => a + x.cost, 0);
  const appsSubs = appsNow.reduce((a, x) => a + x.subscribers, 0);
  const appsHistory = lastMonths(ym, 6).map((m) => ({
    m,
    byApp: new Map(appsMonth(appData.apps, appData.plans, appData.subscribers, m).map((x) => [x.app.id, x.mrr])),
  }));

  const href = (patch: { tab?: string; month?: string }) => {
    const q = new URLSearchParams({ tab, month: ym, ...patch });
    return `/work/finance?${q}`;
  };
  const projectLabel = (id: string | null) => {
    const p = projects.find((x) => x.id === id);
    return p ? `${clients.find((c) => c.id === p.clientId)?.name ?? ""} · ${p.name}` : "General";
  };
  const upcoming = upcomingPayments(recurring, today, 30);
  const incomeOfMonth = income
    .filter((i) => inMonth(i.issuedOn) || paidIn(i, ym) || awaitingIn(i, ym))
    .sort((a, b) => a.issuedOn.localeCompare(b.issuedOn));

  return (
    <div className="mx-auto max-w-[110rem]">
      <PageHeader title="Finanzas" description="Nómina, gastos fijos, gastos del mes, ingresos y presupuesto de O R-K.">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-md border border-border p-0.5 text-sm">
            {TABS.map((t) => (
              <Link
                key={t.id}
                href={href({ tab: t.id })}
                className={cn("rounded px-3 py-1", t.id === tab ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground")}
              >
                {t.label}
              </Link>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-1 text-sm">
            <Button size="icon" variant="ghost" className="size-8" asChild>
              <Link href={href({ month: prevYm })} aria-label="Mes anterior">
                <ChevronLeft className="size-4" />
              </Link>
            </Button>
            <span className="min-w-36 text-center font-medium capitalize">{monthLabel(ym)}</span>
            <Button size="icon" variant="ghost" className="size-8" asChild>
              <Link href={href({ month: nextMonth })} aria-label="Mes siguiente">
                <ChevronRight className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </PageHeader>

      {readOnly ? (
        <p className="mb-4 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Tienes acceso de solo lectura a Finanzas.
        </p>
      ) : null}
      {/* A disabled fieldset turns off every form control and dialog trigger for read-only access. */}
      <fieldset disabled={readOnly} className="contents">

      {tab === "summary" ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              label="Costo fijo mensual (nómina + fijos)"
              value={short(payrollRunRate + fixedMonthly)}
              hint={`Nómina ${short(payrollRunRate)} · fijos ${short(fixedMonthly)}${
                upcomingHires.length ? ` · incluye a ${upcomingHires.map((x) => x.user.name.split(" ")[0]).join(", ")}, que ingresa después` : ""
              }`}
            />
            <MetricCard
              label="Costos del mes"
              value={short(totalCost)}
              hint={budgetTotal ? `${Math.round((totalCost / budgetTotal) * 100)}% del presupuesto (${short(budgetTotal)})` : "Sin presupuesto definido"}
              tone={budgetTotal && totalCost > budgetTotal ? "warn" : "default"}
            />
            <MetricCard
              label="Entró en el mes"
              value={short(incomeTotal)}
              hint={`Pagos confirmados por finanzas${pendingMonth ? ` · falta confirmar ${short(pendingMonth)}` : ""}${receivable ? ` · por cobrar ${short(receivable)}` : ""}`}
              tone="positive"
            />
            <MetricCard
              label="Margen del mes"
              value={`${margin < 0 ? "−" : ""}${short(Math.abs(margin))}`}
              hint={incomeTotal ? `${Math.round((margin / incomeTotal) * 100)}% sobre lo que entró` : "Confirma los pagos que entraron para ver el margen"}
              tone={margin < 0 ? "warn" : "positive"}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
            <Card className="gap-0 py-0">
              <CardHeader className="border-b border-border py-3">
                <CardTitle className="text-sm">En qué se va la plata · {monthLabel(ym, { month: "long" })}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2.5 p-4">
                {FIN_CATEGORIES.filter((c) => (spentByCategory[c.id] ?? 0) > 0 || (budget[c.id] ?? 0) > 0)
                  .sort((a, b) => (spentByCategory[b.id] ?? 0) - (spentByCategory[a.id] ?? 0))
                  .map((c) => {
                    const spent = spentByCategory[c.id] ?? 0;
                    const bud = budget[c.id] ?? 0;
                    const max = Math.max(spent, bud, 1);
                    const over = bud > 0 && spent > bud;
                    return (
                      <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto]" title={`${c.label}: ${money(spent)}${bud ? ` de ${money(bud)} presupuestados` : ""}`}>
                        <span className="truncate text-muted-foreground">{c.label}</span>
                        <div className="relative order-last col-span-2 h-2.5 rounded-full bg-muted sm:order-none sm:col-span-1">
                          <div className={cn("h-full rounded-full", over ? "bg-tone-warn" : "bg-primary/70")} style={{ width: `${(spent / max) * 100}%` }} />
                          {bud ? <span className="absolute -top-0.5 h-3.5 w-0.5 rounded bg-foreground/60" style={{ left: `${(bud / max) * 100}%` }} /> : null}
                        </div>
                        <span className="text-right font-mono text-xs tabular-nums">
                          {short(spent)}
                          {bud ? <span className="text-muted-foreground"> / {short(bud)}</span> : null}
                        </span>
                      </div>
                    );
                  })}
                <p className="mt-1 text-xs text-muted-foreground">
                  Incluye gastos registrados, la nómina estimada de RR. HH. y los gastos fijos que vencen este mes aunque aún no se registren.
                  La rayita marca el presupuesto.
                </p>
              </CardContent>
            </Card>

            <Card className="gap-2 p-4 text-sm">
              <p className="font-medium">Próximos pagos (30 días)</p>
              {upcoming.length ? (
                <ul className="flex flex-col gap-2">
                  {upcoming.map(({ r, due }) => {
                    const done = expenses.some((e) => e.recurringId === r.id && e.spentOn.slice(0, 7) === due.slice(0, 7));
                    return (
                      <li key={`${r.id}-${due}`} className="flex items-center gap-2">
                        <span className="w-12 shrink-0 text-xs text-muted-foreground">{day(due)}</span>
                        <span className={cn("min-w-0 flex-1 truncate", done && "text-muted-foreground line-through")}>{r.name}</span>
                        <span className="font-mono text-xs">{short(r.amount)}</span>
                        {done ? null : (
                          <ExpenseDialog
                            clients={clients}
                            projects={projects}
                            preset={{ category: r.category, vendor: r.vendor, description: r.name, amount: r.amount, spentOn: due, recurringId: r.id }}
                            trigger={
                              <Button size="sm" variant="outline" className="h-7 px-2 text-xs">
                                Pagar
                              </Button>
                            }
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">Agrega tus gastos fijos para ver aquí lo que viene.</p>
              )}
            </Card>
          </div>

          <Card className="gap-0 py-0">
            <CardHeader className="border-b border-border py-3">
              <CardTitle className="flex items-center justify-between text-sm">
                Últimos 12 meses
                <span className="flex items-center gap-3 text-xs font-normal text-muted-foreground">
                  <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-primary/70" /> Costos</span>
                  <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-tone-info" /> Ingresos</span>
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              <div className="flex h-44 items-end gap-2">
                {trend.map((t) => (
                  <Link key={t.m} href={href({ month: t.m })} className="group flex flex-1 flex-col items-center gap-1" title={`${monthLabel(t.m)} · costos ${money(t.cost)} · ingresos ${money(t.income)}`}>
                    <div className="flex h-36 w-full items-end justify-center gap-0.5">
                      <div className="w-1/2 max-w-4 rounded-t bg-primary/70 group-hover:bg-primary" style={{ height: `${(t.cost / trendMax) * 100}%` }} />
                      <div className="w-1/2 max-w-4 rounded-t bg-tone-info group-hover:opacity-80" style={{ height: `${(t.income / trendMax) * 100}%` }} />
                    </div>
                    <span className={cn("text-[11px] capitalize", t.m === ym ? "font-semibold text-foreground" : "text-muted-foreground")}>
                      {monthLabel(t.m, { month: "short" })}
                    </span>
                  </Link>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">La nómina de meses anteriores se estima con las fichas actuales de RR. HH.</p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "expenses" ? (
        <Card className="gap-0 py-0">
          <CardHeader className="border-b border-border py-3">
            <CardTitle className="flex items-center justify-between text-sm">
              Gastos de {monthLabel(ym, { month: "long" })} · {short(monthExpenses.reduce((a, e) => a + e.amount, 0))}
              <ExpenseDialog clients={clients} projects={projects} />
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            {monthExpenses.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2 font-medium">Fecha</th>
                    <th className="px-3 py-2 font-medium">Categoría</th>
                    <th className="px-3 py-2 font-medium">Detalle</th>
                    <th className="px-3 py-2 font-medium">Proyecto</th>
                    <th className="px-3 py-2 text-right font-medium">Valor</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {monthExpenses.map((e) => (
                    <tr key={e.id} className="hover:bg-muted/40">
                      <td className="px-4 py-2.5 whitespace-nowrap">{day(e.spentOn)}</td>
                      <td className="px-3 py-2.5 text-muted-foreground">{CATEGORY_LABEL[e.category] ?? e.category}</td>
                      <td className="px-3 py-2.5">
                        {e.description || e.vendor}
                        {e.vendor && e.description ? <span className="text-muted-foreground"> · {e.vendor}</span> : null}
                        {!e.paid ? <span className="ml-2 rounded bg-tone-warn/15 px-1.5 py-0.5 text-xs text-tone-warn">Por pagar</span> : null}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">{projectLabel(e.projectId)}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">{money(e.amount)}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1">
                          {e.receiptUrl ? (
                            <Button size="icon" variant="ghost" className="size-7" asChild>
                              <a href={e.receiptUrl} target="_blank" rel="noreferrer" aria-label="Ver comprobante">
                                <FileText className="size-3.5" />
                              </a>
                            </Button>
                          ) : null}
                          <DeleteButton kind="expense" id={e.id} label={e.description || "gasto"} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-4 text-sm text-muted-foreground">Sin gastos registrados en este mes.</p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {tab === "fixed" ? (
        <div className="flex flex-col gap-4">
          <Card className="gap-0 py-0">
            <CardHeader className="border-b border-border py-3">
              <CardTitle className="flex items-center justify-between text-sm">
                Gastos fijos · {short(fixedMonthly)} al mes
                <RecurringDialog />
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              {recurringInMonth.length ? (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="px-4 py-2 font-medium">Gasto</th>
                      <th className="px-3 py-2 font-medium">Categoría</th>
                      <th className="px-3 py-2 font-medium">Frecuencia</th>
                      <th className="px-3 py-2 font-medium">Día</th>
                      <th className="px-3 py-2 text-right font-medium">Valor</th>
                      <th className="px-3 py-2 text-right font-medium">Equivale al mes</th>
                      <th className="px-3 py-2 text-right font-medium">En {monthLabel(ym, { month: "long" })}</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {recurringInMonth.map((r) => (
                      <tr key={r.id} className={cn("hover:bg-muted/40", !r.active && "text-muted-foreground")}>
                        <td className="px-4 py-2.5">
                          {r.name}
                          {r.vendor ? <span className="text-muted-foreground"> · {r.vendor}</span> : null}
                          {!r.active ? <span className="ml-2 text-xs">(inactivo)</span> : null}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">{CATEGORY_LABEL[r.category] ?? r.category}</td>
                        <td className="px-3 py-2.5">{FREQ_LABEL[r.frequency]}</td>
                        <td className="px-3 py-2.5">{r.dueDay}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{money(r.amount)}</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{money(Math.round(monthlyEquivalent(r)))}</td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {(() => {
                            const due = dueInMonth(r, ym);
                            if (!due) return <span className="text-xs text-muted-foreground">No se paga</span>;
                            const paid = monthExpenses.find((e) => e.recurringId === r.id);
                            if (paid) return <span className="text-xs text-tone-positive">Pagado {day(paid.spentOn)}</span>;
                            return readOnly ? (
                              <span className="text-xs text-tone-warn">Falta pagar</span>
                            ) : (
                              <ExpenseDialog
                                clients={clients}
                                projects={projects}
                                preset={{ category: r.category, vendor: r.vendor, description: r.name, amount: r.amount, spentOn: due, recurringId: r.id }}
                                trigger={
                                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs">
                                    Confirmar pago
                                  </Button>
                                }
                              />
                            );
                          })()}
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex justify-end gap-1">
                            <RecurringDialog cost={r} />
                            <DeleteButton kind="recurring" id={r.id} label={r.name} />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="p-4 text-sm text-muted-foreground">
                  {recurring.length ? `En ${monthLabel(ym, { month: "long" })} todavía no había gastos fijos. ` : ""}
                  Agrega arriendo, servicios, internet, software, contador, seguros… todo lo que se paga cada mes, trimestre o año.
                </p>
              )}
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">
            La nómina, la planilla de seguridad social y las prestaciones están en la pestaña{" "}
            <Link href={href({ tab: "payroll" })} className="font-medium text-primary hover:underline">Nómina</Link>.
          </p>
        </div>
      ) : null}

      {tab === "payroll" ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label={`Nómina neta de ${monthLabel(ym, { month: "long" })}`} value={short(netDue)} hint="Lo que reciben las personas en sus pagos del mes" />
            <MetricCard label="Ya pagado" value={short(netPaid)} hint={`${paidCount} de ${dueCount} pagos confirmados`} />
            <MetricCard label="Falta pagar" value={short(Math.max(0, netDue - netPaid))} hint={netDue > netPaid ? "Confírmalo abajo cuando se pague" : "Todo confirmado"} />
            <MetricCard
              label="Planilla (PILA)"
              value={short(pilaNow.paid?.amount ?? pilaNow.amount)}
              hint={pilaNow.paid ? `Pagada el ${day(pilaNow.paid.spentOn)}` : pilaNow.amount ? "Falta pagar" : "Sin planilla este mes"}
            />
          </div>
          {pilaMonths.length ? (
            <Card className="gap-2 p-4 text-sm">
              <p className="font-medium">Planilla de seguridad social (PILA)</p>
              <ul className="divide-y divide-border rounded-md border border-border">
                {pilaMonths.map((x) => (
                  <li key={x.m} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
                    <span className="flex-1 capitalize">{monthLabel(x.m)}</span>
                    {x.paid ? (
                      <span className="text-xs text-tone-positive">Pagada el {day(x.paid.spentOn)}</span>
                    ) : (
                      <span className="text-xs text-tone-warn">Falta pagar</span>
                    )}
                    <span className="font-mono tabular-nums">{money(x.paid?.amount ?? x.amount)}</span>
                    {readOnly ? null : <PilaPaidButton period={x.m} amount={x.amount} paid={x.paid} />}
                    {x.people.length ? <PilaBreakdown people={x.people} /> : null}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                Seguridad social de quienes tienen contrato laboral (los contratistas pagan la suya). Salud: 4% que se le descuenta a la
                persona (la empresa está exonerada del 8,5%). Pensión: 12% la empresa + 4% descontado a la persona. ARL y caja de
                compensación (4%): las paga la empresa. Ya está incluida en la nómina, así que confirmarla no suma un gasto nuevo: solo deja
                registro de que se pagó.
              </p>
            </Card>
          ) : null}
          <Card className="gap-0 py-0">
            <CardHeader className="border-b border-border py-3">
              <CardTitle className="text-sm">
                Pagos de {monthLabel(ym, { month: "long" })} · {short(payroll)}
                <span className="font-normal text-muted-foreground">
                  {" "}
                  · al mes {short(payrollRunRate)}: neto a las personas {short(active.reduce((a, x) => a + x.net, 0))}, aparte{" "}
                  {short(active.reduce((a, x) => a + x.full - x.net, 0))}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto p-0">
              {active.length ? (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="px-4 py-2 font-medium">Persona</th>
                      <th className="px-3 py-2 text-right font-medium" title="Lo que le cuesta a la empresa en el mes">Costo empresa</th>
                      <th className="px-3 py-2 text-right font-medium" title="Lo que recibe la persona en el mes">Neto al mes</th>
                      <th className="px-3 py-2 text-right font-medium">Bono</th>
                      <th className="px-3 py-2 text-right font-medium">1ª quincena</th>
                      <th className="px-4 py-2 text-right font-medium">2ª quincena</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {active.map((x) => {
                      const r = payrollRows.find((y) => y.user.id === x.user.id);
                      const all = r ? paymentsOf(r) : [];
                      const pays = all.filter((p) => p.part !== BONUS_PART);
                      const bonusPay = all.find((p) => p.part === BONUS_PART);
                      const biweekly = pays.length > 1;
                      const cellFor = (i: number) => {
                        const p = pays[i];
                        if (!p) return <span className="text-xs text-muted-foreground">{i === 1 && r ? "—" : ""}</span>;
                        const lines = r ? linesOf(r)?.[i] : null;
                        const deductions = lines?.filter((l) => l.amount < 0).reduce((a, l) => a + l.amount, 0) ?? 0;
                        return (
                          <>
                            <PayConfirmButtons
                              userId={x.user.id}
                              period={ym}
                              payments={[{ part: p.part, label: biweekly ? "Pagar" : "Pago del mes", amount: p.amount }]}
                              confirmed={payConfirmations}
                              readOnly={readOnly}
                            />
                            {lines?.length ? (
                              <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                                {lines
                                  .filter((l) => l.amount > 0)
                                  .map((l) => `${l.label === "Auxilio de transporte" ? "transporte" : l.label.toLowerCase()} ${money(l.amount)}`)
                                  .join(" + ")}
                                {deductions ? ` − salud y pensión ${money(-deductions)}` : ""}
                              </span>
                            ) : null}
                          </>
                        );
                      };
                      return (
                        <tr key={x.user.id} className="align-top hover:bg-muted/40">
                          <td className="px-4 py-2.5">
                            <Link href={`/work/hr/${x.user.id}`} className="font-medium hover:text-primary">
                              {x.user.name}
                            </Link>
                            <span className="block text-xs text-muted-foreground">
                              {!r
                                ? `ingresa ${day(x.file.startDate!)}`
                                : r.partial
                                  ? `${r.days} días este mes · costo ${money(r.cost)}`
                                  : biweekly
                                    ? "Quincenal"
                                    : "Mensual"}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">{money(x.full)}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                            {money(r ? r.monthNet : x.net)}
                            <span className="block font-sans text-xs text-muted-foreground">aparte {money(x.full - x.net)}</span>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {bonusPay ? (
                              <>
                                <PayConfirmButtons
                                  userId={x.user.id}
                                  period={ym}
                                  payments={[{ part: bonusPay.part, label: "Pagar", amount: bonusPay.amount }]}
                                  confirmed={payConfirmations}
                                  readOnly={readOnly}
                                />
                                <span className="mt-1 block text-xs text-muted-foreground">
                                  {biweekly ? "con la 2ª quincena" : "con el pago del mes"}
                                </span>
                              </>
                            ) : x.file.bonus ? (
                              <>
                                <span className="font-mono tabular-nums">{money(x.file.bonus)}</span>
                                <span className="block text-xs text-muted-foreground">
                                  {r?.noBonus ? "empieza el mes siguiente" : r?.partial ? "incluido, proporcional a los días" : ""}
                                </span>
                              </>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">{cellFor(0)}</td>
                          <td className="px-4 py-2.5 text-right">{cellFor(1)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="p-4 text-xs text-muted-foreground">Completa salario y contrato en las fichas de Recursos humanos para incluir la nómina.</p>
              )}
            </CardContent>
          </Card>
          {benefitRows.length ? (
            <Card className="gap-0 py-0">
              <CardHeader className="border-b border-border py-3">
                <CardTitle className="text-sm">
                  Prima y cesantías de {benefitYear} · pagado {short(benefitsPaid)} de {short(benefitsDue)}
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="px-4 py-2 font-medium">Persona</th>
                      {BENEFIT_COLUMNS.map((c) => (
                        <th key={c.key} className="px-3 py-2 text-right font-medium">
                          {c.label}
                          <span className="block font-normal">se paga {day(c.due(benefitYear))}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {benefitRows.map(({ user, benefits }) => (
                      <tr key={user.id} className="align-top hover:bg-muted/40">
                        <td className="px-4 py-2.5">
                          <Link href={`/work/hr/${user.id}`} className="hover:text-primary">{user.name}</Link>
                        </td>
                        {BENEFIT_COLUMNS.map((c) => {
                          const b = benefits.find((x) => x.part === c.part && x.period === c.period(benefitYear));
                          return (
                            <td key={c.key} className="px-3 py-2.5 text-right">
                              {b ? (
                                <>
                                  <span className="block font-mono text-xs tabular-nums">{money(b.amount)}</span>
                                  <span className="mt-1 block">
                                    <PayConfirmButtons
                                      userId={user.id}
                                      period={b.period}
                                      payments={[{ part: b.part, label: "Pagar", amount: b.amount }]}
                                      confirmed={payConfirmations}
                                      readOnly={readOnly}
                                    />
                                  </span>
                                </>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
                  Estimado con el salario y el auxilio de transporte de cada ficha, proporcional a los días trabajados. Ya está incluido
                  en el costo mensual de la nómina, así que confirmarlo no suma un gasto nuevo: solo deja registro de que se pagó.
                </p>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "income" ? (
        <Card className="gap-0 py-0">
          <CardHeader className="border-b border-border py-3">
            <CardTitle className="flex items-center justify-between text-sm">
              Ingresos de {monthLabel(ym, { month: "long" })} · entró {short(incomeTotal)}
              {pendingMonth ? ` · falta confirmar ${short(pendingMonth)}` : ""}
              <IncomeDialog clients={clients} projects={projects} />
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            {incomeOfMonth.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="px-4 py-2 font-medium">Fecha</th>
                    <th className="px-3 py-2 font-medium">Cliente / proyecto</th>
                    <th className="px-3 py-2 font-medium">Concepto</th>
                    <th className="px-3 py-2 font-medium">Estado</th>
                    <th className="px-3 py-2 text-right font-medium">Valor</th>
                    <th className="px-4 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {incomeOfMonth.map((i) => {
                    const c = clients.find((x) => x.id === i.clientId);
                    const late = (i.status === "scheduled" || i.status === "invoiced") && i.issuedOn < today;
                    return (
                      <tr key={i.id} className="hover:bg-muted/40">
                        <td className="px-4 py-2.5 whitespace-nowrap">{day(i.issuedOn)}</td>
                        <td className="px-3 py-2.5">
                          <span className="flex items-center gap-2">
                            {c ? <ClientMark name={c.name} logoText={c.logoText} color={c.accentColor} size={18} /> : null}
                            {c?.name ?? "—"}
                            {i.projectId ? <span className="text-muted-foreground">· {projects.find((p) => p.id === i.projectId)?.name}</span> : null}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          {i.description}
                          {i.invoiceNumber ? <span className="text-muted-foreground"> · {i.invoiceNumber}</span> : null}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-xs",
                              i.status === "paid" && "bg-tone-positive/15 text-tone-positive",
                              (late || i.status === "invoiced") && "bg-tone-warn/15 text-tone-warn",
                              !late && (i.status === "quoted" || i.status === "scheduled") && "bg-muted text-muted-foreground",
                            )}
                          >
                            {i.status === "paid"
                              ? `Entró ${i.paidOn ? day(i.paidOn) : ""}`
                              : late
                                ? "Sin confirmar"
                                : i.status === "invoiced"
                                ? "Por cobrar"
                                : i.status === "scheduled"
                                  ? "Programado"
                                  : "Cotizado"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">{money(i.amount)}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex justify-end gap-1">
                            <MarkPaidButton income={i} />
                            <IncomeDialog clients={clients} projects={projects} income={i} />
                            <DeleteButton kind="income" id={i.id} label={i.description || "ingreso"} />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="p-4 text-sm text-muted-foreground">No hay ingresos ni cuotas en {monthLabel(ym, { month: "long" })}.</p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {tab === "budget" ? (
        <Card className="gap-0 py-0">
          <CardHeader className="border-b border-border py-3">
            <CardTitle className="text-sm capitalize">Presupuesto de {monthLabel(ym)}</CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <BudgetEditor
              key={ym}
              year={year}
              month={month}
              current={budget}
              previous={prevBudget}
              payroll={payroll}
              fixedByCategory={fixedByCategory}
            />
          </CardContent>
        </Card>
      ) : null}

      {tab === "apps" ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard label={`Ingreso mensual (MRR) · ${monthLabel(ym, { month: "long" })}`} value={money(Math.round(appsMrr))} tone="positive" hint="Suscripciones de las apps lanzadas" />
            <MetricCard label="Ingreso anual (ARR)" value={short(appsMrr * 12)} hint="MRR × 12" />
            <MetricCard label="Suscriptores" value={appsSubs.toLocaleString("es-CO")} hint={`${appData.apps.filter((a) => a.status === "live").length} app(s) lanzada(s)`} />
            <MetricCard
              label="Ganancia de las apps"
              value={`${appsMrr - appsCost < 0 ? "−" : ""}${money(Math.round(Math.abs(appsMrr - appsCost)))}`}
              hint={`Costo de operación ${money(Math.round(appsCost))} al mes`}
              tone={appsMrr - appsCost < 0 ? "warn" : "positive"}
            />
          </div>

          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Registra cada mes cuántos suscriptores tiene cada plan. Si un mes no tiene dato se usa el último registrado (marcado como estimado).
            </p>
            <AppDialog />
          </div>

          {appsNow.length ? (
            appsNow.map((x) => (
              <Card key={x.app.id} className="gap-0 py-0">
                <CardHeader className="border-b border-border py-3">
                  <CardTitle className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: x.app.accentColor }} />
                      <span className="truncate">{x.app.name}</span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-normal",
                          x.app.status === "live" ? "bg-tone-positive/15 text-tone-positive" : "bg-muted text-muted-foreground",
                        )}
                      >
                        {APP_STATUS_LABEL[x.app.status]}
                        {x.app.launchOn ? ` · ${x.app.status === "live" ? "desde" : "lanza"} ${day(x.app.launchOn)}` : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-1">
                      <PlanDialog appId={x.app.id} />
                      <AppDialog app={x.app} />
                      <DeleteAppItem kind="app" id={x.app.id} label={x.app.name} />
                    </span>
                  </CardTitle>
                  {x.app.description ? <p className="text-xs text-muted-foreground">{x.app.description}</p> : null}
                </CardHeader>
                <CardContent className="overflow-x-auto p-0">
                  {x.rows.length ? (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-muted-foreground">
                          <th className="px-4 py-2 font-medium">Plan</th>
                          <th className="px-3 py-2 text-right font-medium">Precio</th>
                          <th className="px-3 py-2 text-right font-medium">Suscriptores en {monthLabel(ym, { month: "long" })}</th>
                          <th className="px-3 py-2 text-right font-medium">Ingreso mensual</th>
                          <th className="px-4 py-2" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {x.rows.map((r) => (
                          <tr key={r.plan.id} className={cn("hover:bg-muted/40", !r.plan.active && "text-muted-foreground")}>
                            <td className="px-4 py-2">
                              {r.plan.name}
                              {!r.plan.active ? <span className="ml-2 text-xs">(inactivo)</span> : null}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">
                              {money(r.plan.price)} <span className="text-xs text-muted-foreground">/{r.plan.billing === "annual" ? "año" : "mes"}</span>
                            </td>
                            <td className="px-3 py-2">
                              <SubscribersInput key={`${r.plan.id}-${ym}-${r.count}`} ym={ym} planId={r.plan.id} count={r.count} estimated={r.estimated} />
                              {r.estimated ? <span className="block text-right text-xs text-muted-foreground">estimado del último mes</span> : null}
                            </td>
                            <td className="px-3 py-2 text-right font-mono tabular-nums">{money(Math.round(r.mrr))}</td>
                            <td className="px-4 py-2">
                              <div className="flex justify-end gap-1">
                                <PlanDialog appId={x.app.id} plan={r.plan} />
                                <DeleteAppItem kind="plan" id={r.plan.id} label={r.plan.name} />
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="p-4 text-sm text-muted-foreground">Agrega los planes de suscripción de esta app (por ejemplo Básico y Pro) con su precio.</p>
                  )}
                  <div className="flex flex-wrap items-end justify-between gap-4 border-t border-border px-4 py-3 text-sm">
                    <div className="flex gap-6">
                      <span>
                        <span className="block text-xs text-muted-foreground">Ingreso mensual</span>
                        <span className="font-mono">{money(Math.round(x.mrr))}</span>
                      </span>
                      <span>
                        <span className="block text-xs text-muted-foreground">Costo de operación</span>
                        <span className="font-mono">{money(Math.round(x.cost))}</span>
                      </span>
                      <span>
                        <span className="block text-xs text-muted-foreground">Ganancia</span>
                        <span className={cn("font-mono", x.net < 0 ? "text-tone-warn" : "text-tone-positive")}>
                          {x.net < 0 ? "−" : ""}
                          {money(Math.round(Math.abs(x.net)))}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-end gap-1.5" title="Ingreso mensual de los últimos 6 meses">
                      {appsHistory.map((h) => {
                        const v = h.byApp.get(x.app.id) ?? 0;
                        const max = Math.max(1, ...appsHistory.map((y) => y.byApp.get(x.app.id) ?? 0));
                        return (
                          <span key={h.m} className="flex flex-col items-center gap-1" title={`${monthLabel(h.m)} · ${money(Math.round(v))}`}>
                            <span className="flex h-10 w-4 items-end rounded-sm bg-muted">
                              <span className="w-full rounded-sm bg-tone-positive/60" style={{ height: `${(v / max) * 100}%` }} />
                            </span>
                            <span className={cn("text-[10px] capitalize", h.m === ym ? "text-foreground" : "text-muted-foreground")}>
                              {monthLabel(h.m, { month: "short" })}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          ) : (
            <Card className="p-6 text-sm text-muted-foreground">
              Aún no hay aplicaciones. Crea la primera con su costo de operación y luego agrega sus planes de suscripción.
            </Card>
          )}
          <p className="text-xs text-muted-foreground">
            Los planes anuales se reparten en 12 meses. Las apps solo facturan cuando están lanzadas y desde su fecha de lanzamiento; su costo
            de operación cuenta salvo que estén pausadas. Este ingreso también se suma en Rentabilidad → ¿Cuánto gano?
          </p>
        </div>
      ) : null}

      {tab === "projects" ? (
        <div className="flex flex-col gap-4">
          <Card className="gap-0 py-0">
            <CardHeader className="border-b border-border py-3">
              <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  Dinero actual{" "}
                  <span className="font-normal text-muted-foreground">
                    · hoy, {new Date(`${today}T12:00:00`).toLocaleDateString("es", { day: "numeric", month: "long" })}
                  </span>
                </span>
                {readOnly ? null : <CashCountButton label={cashAnchor ? "Actualizar saldo" : "Registrar saldo del banco"} />}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 p-4">
              <div className="grid max-w-md gap-3">
                <MetricCard
                  label="Dinero actual"
                  value={`${freeNow < 0 ? "−" : ""}${money(Math.round(Math.abs(freeNow)))}`}
                  hint={`${
                    reserved
                      ? `Lo que queda libre después de guardar ${money(reserved)} para prima, cesantías, vacaciones y aportes.`
                      : "Lo que queda libre hoy."
                  } ${
                    cashAnchor
                      ? `Parte del saldo del banco del ${day(cashAnchor.countedOn)}.`
                      : "Estimado desde cero: registra el saldo del banco para que sea exacto."
                  }`}
                  tone={freeNow < 0 ? "warn" : "positive"}
                />
              </div>
              {cashMoves.length ? (
                <details className="group">
                  <summary className="cursor-pointer list-none text-xs font-medium text-primary marker:hidden">
                    <span className="group-open:hidden">Ver los {cashMoves.length} movimientos</span>
                    <span className="hidden group-open:inline">Ocultar movimientos</span>
                  </summary>
                  <ul className="mt-2 divide-y divide-border rounded-md border border-border text-sm">
                    {cashMoves.map((x) => (
                      <li key={x.id} className="flex items-center gap-3 px-3 py-1.5">
                        <span className="w-16 shrink-0 text-xs text-muted-foreground">{day(x.on)}</span>
                        <span className="min-w-0 flex-1 truncate">{x.label}</span>
                        <span className={cn("font-mono tabular-nums", x.amount < 0 ? "text-tone-warn" : "text-tone-positive")}>
                          {x.amount < 0 ? "−" : "+"}
                          {money(Math.abs(x.amount))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {cashCounts.length > 1 && !readOnly ? (
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">Saldos registrados</summary>
                  <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                    {cashCounts.map((c) => (
                      <li key={c.id} className="flex items-center gap-3 px-3 py-1">
                        <span className="w-16 shrink-0 text-muted-foreground">{day(c.countedOn)}</span>
                        <span className="min-w-0 flex-1 truncate">{c.note}</span>
                        <span className="font-mono tabular-nums">{money(c.amount)}</span>
                        <DeleteCashCount id={c.id} />
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Solo cuenta lo confirmado: un cliente que no se ha marcado como pagado, o una quincena de este mes sin confirmar en
                Nómina, no cambia el dinero actual; la nómina de los meses ya cerrados se da por pagada. Lo guardado para prima,
                cesantías, vacaciones y aportes sigue en caja hasta que se paga, pero no cuenta como dinero libre. Si algo no cuadra
                con el banco, actualiza el saldo y la cuenta vuelve a empezar desde ahí.
              </p>
            </CardContent>
          </Card>
          <CashBalance
            month={balance}
            previous={balanceFor(prevYm)}
            opening={openingOf(prevYm)}
            pendingList={pendingMonthList.map((i) => ({ income: i, client: clients.find((c) => c.id === i.clientId) ?? null }))}
            today={today}
            breakEven={payrollRunRate + fixedMonthly}
            inactiveFixed={recurring.filter((r) => !r.active).length}
            fixedHref={href({ tab: "fixed" })}
          />
          <ProfitTable
            title="Rentabilidad por cliente"
            rows={profitByClient.map((x) => ({
              id: x.c.id,
              href: `/work/clients/${x.c.id}`,
              label: x.c.active ? x.c.name : `${x.c.name} (inactivo)`,
              mark: x.c,
              ...x,
            }))}
          />
          <ProfitTable
            title="Rentabilidad por proyecto"
            rows={profit.map((x) => ({ id: x.p.id, href: `/work/projects/${x.p.id}`, label: projectLabel(x.p.id), ...x }))}
            empty="Asocia ingresos o gastos a un proyecto (o registra horas en sus tareas) para verlo aquí."
          />
          <p className="text-xs text-muted-foreground">
            Solo {monthLabel(ym)}. Real = lo que finanzas confirmó que entró en el mes − (gastos directos + costo de horas del mes). Si
            entra lo que falta suma además las cuotas del mes que aún no se confirman. Costo de horas = horas registradas × (costo
            mensual de la persona en RR. HH. ÷ 160 h).
          </p>
        </div>
      ) : null}
      </fieldset>
    </div>
  );
}

type BalanceRow = {
  m: string;
  /** Payroll and fixed costs of the month not confirmed as paid yet: they don't count until they are. */
  payrollPending: number;
  fixedPending: number;
  /** Client money finance confirmed came in this month. */
  paid: number;
  /** Client installments of the month not confirmed yet (they do not count). */
  pending: number;
  /** Subscription revenue of O R-K's own apps. */
  apps: number;
  payroll: number;
  /** Fixed costs plus what the apps cost to run. */
  fixed: number;
  appsCost: number;
  other: number;
  budgeted: number;
};

/** Company-wide, for one month: of what came in, how much goes to general costs and how much is left. */
function CashBalance({
  month,
  previous,
  opening,
  pendingList,
  today,
  breakEven,
  inactiveFixed,
  fixedHref,
}: {
  month: BalanceRow;
  /** The month before, to show what was left from it. */
  previous: BalanceRow;
  /** Money left from all the months before `previous`. */
  opening: number;
  pendingList: { income: FinIncome; client: { name: string; logoText: string; accentColor: string } | null }[];
  today: string;
  breakEven: number;
  inactiveFixed: number;
  fixedHref: string;
}) {
  const signed = (n: number) => `${n < 0 ? "−" : ""}${money(Math.round(Math.abs(n)))}`;
  const totals = (r: BalanceRow) => {
    const income = r.paid + r.apps;
    const cost = r.payroll + r.fixed + r.appsCost + r.other + r.budgeted;
    return { income, cost, profit: income - cost };
  };
  const { income: mIncome, cost: mCost, profit: mProfit } = totals(month);
  const prev = totals(previous);
  /** Money left at the start of each row's month, and at its end. */
  const startOf = (r: BalanceRow) => (r === month ? opening + prev.profit : opening);
  const left = opening + prev.profit;
  const prevName = monthLabel(previous.m, { month: "long" });
  const owed = (r: BalanceRow) => r.payrollPending + r.fixedPending;
  const ifAll = mProfit + month.pending - owed(month);
  const scale = Math.max(1, mIncome + month.pending, mCost);
  const pct = (n: number) => `${(n / scale) * 100}%`;
  const ofIncome = (n: number) => (mIncome ? `${Math.round((n / mIncome) * 100)}%` : "—");
  const parts = [
    { label: "Nómina", value: month.payroll, className: "bg-primary/80" },
    { label: "Gastos fijos", value: month.fixed + month.appsCost, className: "bg-primary/50" },
    { label: "Otros gastos", value: month.other, className: "bg-primary/25" },
    { label: "Presupuestado", value: month.budgeted, className: "bg-primary/10" },
    { label: mProfit < 0 ? "Pérdida" : "Ganancia", value: Math.abs(mProfit), className: mProfit < 0 ? "bg-tone-warn" : "bg-tone-positive" },
  ];
  const cell = "px-3 py-2 text-right font-mono tabular-nums";

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b border-border py-3">
        <CardTitle className="text-sm">
          ¿Cuánto gano? <span className="font-normal capitalize text-muted-foreground">· {monthLabel(month.m)}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 p-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-5">
          <MetricCard
            label="Entra en el mes"
            value={money(Math.round(mIncome))}
            hint={`Confirmado ${money(month.paid)} · falta confirmar ${money(month.pending)}${month.apps ? ` · aplicaciones ${money(Math.round(month.apps))}` : ""}`}
          />
          <MetricCard
            label="Gastos generales del mes"
            value={money(Math.round(mCost))}
            hint={`Ya pagado: nómina ${money(Math.round(month.payroll))} · fijos ${money(Math.round(month.fixed + month.appsCost))} · otros ${money(Math.round(month.other))} · presupuestado ${money(Math.round(month.budgeted))}${
              owed(month) ? `. Falta pagar ${money(Math.round(owed(month)))} (nómina ${money(Math.round(month.payrollPending))} · fijos ${money(Math.round(month.fixedPending))}): no se resta hasta confirmarlo` : ""
            }`}
          />
          <MetricCard
            label="Ganancia del mes"
            value={signed(mProfit)}
            hint={
              month.pending
                ? `Con lo confirmado. Si entra y se paga lo que falta: ${signed(ifAll)}`
                : mIncome
                  ? mProfit < 0
                    ? `Los gastos superan lo que entró en ${money(Math.round(-mProfit))}`
                    : `Te quedan $${Math.round((mProfit / mIncome) * 100)} de cada $100 que entran`
                  : "Confirma los pagos que entraron para ver la ganancia"
            }
            tone={mProfit < 0 ? "warn" : "positive"}
          />
          <MetricCard
            label={`Saldo al cerrar ${prevName}`}
            value={signed(left)}
            hint={`${opening ? `Venía ${signed(opening)} · ` : ""}${prevName}: entró ${money(Math.round(prev.income))}, gastos ${money(Math.round(prev.cost))}. Al final de este mes quedaría: ${signed(left + mProfit)}`}
            tone={left < 0 ? "warn" : "positive"}
          />
          <MetricCard
            label="Punto de equilibrio"
            value={money(Math.round(breakEven))}
            hint="Lo que hay que facturar cada mes para cubrir nómina y gastos fijos activos"
          />
        </div>

        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-sm whitespace-nowrap">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Mes</th>
                <th className="px-3 py-2 text-right font-medium" title="Pagos de clientes que finanzas confirmó">Clientes</th>
                <th className="px-3 py-2 text-right font-medium" title="Cuotas del mes que aún no se confirman: no suman">Falta confirmar</th>
                <th className="px-3 py-2 text-right font-medium">Aplicaciones</th>
                <th className="px-3 py-2 text-right font-medium">Entra (total)</th>
                <th className="px-3 py-2 text-right font-medium">Nómina</th>
                <th className="px-3 py-2 text-right font-medium">Gastos fijos</th>
                <th className="px-3 py-2 text-right font-medium">Otros</th>
                <th className="px-3 py-2 text-right font-medium" title="Presupuesto que aún no se ha gastado en el mes (sin nómina)">Presupuestado</th>
                <th className="px-3 py-2 text-right font-medium" title="Nómina y gastos fijos del mes que aún no se confirman como pagados: no se restan">
                  Falta pagar
                </th>
                <th className="px-3 py-2 text-right font-medium">Gastos generales</th>
                <th className="px-3 py-2 text-right font-medium">Ganancia</th>
                <th className="px-3 py-2 text-right font-medium" title="Lo que quedó de los meses anteriores">Viene de antes</th>
                <th className="px-3 py-2 text-right font-medium" title="Lo que venía más la ganancia del mes. Ya resta lo que se guarda para prima, cesantías y vacaciones">Saldo al final (con prestaciones)</th>
              </tr>
            </thead>
            <tbody>
              {[previous, month].map((r) => {
                const t = totals(r);
                const current = r === month;
                return (
                  <tr key={r.m} className={current ? "bg-muted/60 font-medium" : "border-b border-border"}>
                    <td className="px-3 py-2 capitalize">{monthLabel(r.m, { month: "short", year: "numeric" })}</td>
                    <td className={cn(cell, "text-muted-foreground")}>{money(r.paid)}</td>
                    <td className={cn(cell, "text-muted-foreground")}>{money(r.pending)}</td>
                    <td className={cn(cell, "text-muted-foreground")}>{money(Math.round(r.apps))}</td>
                    <td className={cell}>{money(Math.round(t.income))}</td>
                    <td className={cn(cell, "text-muted-foreground")}>{money(Math.round(r.payroll))}</td>
                    <td className={cn(cell, "text-muted-foreground")}>{money(Math.round(r.fixed + r.appsCost))}</td>
                    <td className={cn(cell, "text-muted-foreground")}>{money(Math.round(r.other))}</td>
                    <td className={cn(cell, "text-muted-foreground")}>{money(Math.round(r.budgeted))}</td>
                    <td className={cn(cell, owed(r) ? "text-tone-warn" : "text-muted-foreground")}>{money(Math.round(owed(r)))}</td>
                    <td className={cell}>{money(Math.round(t.cost))}</td>
                    <td className={cn(cell, t.profit < 0 ? "text-tone-warn" : "text-tone-positive")}>{signed(t.profit)}</td>
                    <td className={cn(cell, "text-muted-foreground")}>{signed(startOf(r))}</td>
                    <td className={cn(cell, startOf(r) + t.profit < 0 ? "text-tone-warn" : "text-tone-positive")}>
                      {signed(startOf(r) + t.profit)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 text-sm">
          <p className="text-xs font-medium capitalize">{monthLabel(month.m)} en detalle</p>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[6rem_minmax(0,1fr)_auto]">
            <span className="text-muted-foreground">Entra</span>
            <div className="order-last col-span-2 flex h-3 overflow-hidden rounded-full bg-muted sm:order-none sm:col-span-1">
              <div className="h-full bg-tone-info" style={{ width: pct(month.paid) }} title={`Confirmado ${money(month.paid)}`} />
              <div className="h-full bg-tone-positive/60" style={{ width: pct(month.apps) }} title={`Aplicaciones ${money(Math.round(month.apps))}`} />
              <div className="h-full bg-tone-info/25" style={{ width: pct(month.pending) }} title={`Falta confirmar ${money(month.pending)}`} />
            </div>
            <span className="text-right font-mono text-xs tabular-nums">{money(Math.round(mIncome))}</span>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[6rem_minmax(0,1fr)_auto]">
            <span className="text-muted-foreground">Se reparte en</span>
            <div className="order-last col-span-2 flex h-3 overflow-hidden rounded-full bg-muted sm:order-none sm:col-span-1">
              {parts.map((p) => (
                <div key={p.label} className={cn("h-full", p.className)} style={{ width: pct(p.value) }} title={`${p.label} ${money(Math.round(p.value))}`} />
              ))}
            </div>
            <span className="text-right font-mono text-xs tabular-nums">{money(Math.round(Math.max(mIncome, mCost)))}</span>
          </div>
          <ul className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2 sm:pl-[6.75rem] lg:grid-cols-4">
            <li className="flex items-center gap-2">
              <span className="size-2 shrink-0 rounded-sm bg-tone-info" />
              <span className="text-muted-foreground">Confirmado</span>
              <span className="ml-auto font-mono tabular-nums">{money(month.paid)}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="size-2 shrink-0 rounded-sm bg-tone-info/25" />
              <span className="text-muted-foreground">Falta confirmar</span>
              <span className="ml-auto font-mono tabular-nums">{money(month.pending)}</span>
            </li>
            {parts.map((p) => (
              <li key={p.label} className="flex items-center gap-2">
                <span className={cn("size-2 shrink-0 rounded-sm", p.className)} />
                <span className="text-muted-foreground">{p.label}</span>
                <span className="ml-auto font-mono tabular-nums">
                  {money(Math.round(p.value))} <span className="text-muted-foreground">· {ofIncome(p.value)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        {pendingList.length ? (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-xs font-medium">Pagos por confirmar · {money(month.pending)}</p>
            <ul className="divide-y divide-border rounded-md border border-border">
              {pendingList.map(({ income: i, client: c }) => (
                <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5">
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    {c ? <ClientMark name={c.name} logoText={c.logoText} color={c.accentColor} size={18} /> : null}
                    <span className="truncate">
                      {c?.name ?? "—"} <span className="text-muted-foreground">· {i.description}</span>
                    </span>
                  </span>
                  <span className={cn("text-xs", i.issuedOn < today ? "text-tone-warn" : "text-muted-foreground")}>
                    {i.issuedOn < today ? "Vencía" : "Vence"} {day(i.issuedOn)}
                  </span>
                  <span className="font-mono tabular-nums">{money(i.amount)}</span>
                  <ConfirmPaymentButton income={i} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <p className="text-xs text-muted-foreground">
          Solo suma la plata de clientes que finanzas o administración confirmó que entró, en el mes en que entró; lo que falta confirmar
          se muestra aparte y no cuenta. Usa las flechas de arriba para ver otro mes. &quot;Saldo al final&quot; arrastra lo que quedó de cada mes
          anterior (hasta 12 meses atrás) más la ganancia del mes. &quot;Presupuestado&quot; es lo que pusiste en
          Presupuesto y aún no se ha gastado: al registrar el gasto real, este reemplaza al presupuesto.
          {inactiveFixed ? (
            <>
              {" "}
              Hay {inactiveFixed} gasto{inactiveFixed === 1 ? "" : "s"} fijo{inactiveFixed === 1 ? "" : "s"} marcado
              {inactiveFixed === 1 ? "" : "s"} como inactivo{inactiveFixed === 1 ? "" : "s"} que no cuenta{inactiveFixed === 1 ? "" : "n"}:{" "}
              <Link href={fixedHref} className="text-primary hover:underline">
                revisar gastos fijos
              </Link>
              .
            </>
          ) : null}
        </p>
      </CardContent>
    </Card>
  );
}

type ProfitRow = {
  id: string;
  href: string;
  label: string;
  mark?: { name: string; logoText: string; accentColor: string };
  real: number;
  scheduled: number;
  direct: number;
  labor: number;
  minutes: number;
  margin: number;
  projected: number;
};

function ProfitTable({ title, rows, empty }: { title: string; rows: ProfitRow[]; empty?: string }) {
  const pct = (m: number, base: number) => (base ? ` · ${Math.round((m / base) * 100)}%` : "");
  return (
    <Card className="gap-0 py-0">
      <CardHeader className="border-b border-border py-3">
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        {rows.length ? (
          <table className="w-full text-sm whitespace-nowrap">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="px-4 py-2 font-medium">{title.endsWith("cliente") ? "Cliente" : "Proyecto"}</th>
                <th className="px-3 py-2 text-right font-medium">Entró</th>
                <th className="px-3 py-2 text-right font-medium">Falta confirmar</th>
                <th className="px-3 py-2 text-right font-medium">Gastos directos</th>
                <th className="px-3 py-2 text-right font-medium">Horas del equipo</th>
                <th className="px-3 py-2 text-right font-medium">Margen real</th>
                <th className="px-4 py-2 text-right font-medium">Si entra lo que falta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((x) => (
                <tr key={x.id} className="hover:bg-muted/40">
                  <td className="px-4 py-2.5">
                    <Link href={x.href} className="flex items-center gap-2 hover:text-primary">
                      {x.mark ? <ClientMark name={x.mark.name} logoText={x.mark.logoText} color={x.mark.accentColor} size={20} /> : null}
                      {x.label}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{money(x.real)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-muted-foreground">{money(x.scheduled)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{money(x.direct)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {money(Math.round(x.labor))} <span className="text-xs text-muted-foreground">({Math.round(x.minutes / 6) / 10} h)</span>
                  </td>
                  <td className={cn("px-3 py-2.5 text-right font-mono tabular-nums", x.margin < 0 ? "text-tone-warn" : "text-tone-positive")}>
                    {money(Math.round(x.margin))}
                    <span className="text-xs">{pct(x.margin, x.real)}</span>
                  </td>
                  <td className={cn("px-4 py-2.5 text-right font-mono tabular-nums", x.projected < 0 ? "text-tone-warn" : "text-tone-positive")}>
                    {money(Math.round(x.projected))}
                    <span className="text-xs">{pct(x.projected, x.real + x.scheduled)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">{empty ?? "Sin movimientos todavía."}</p>
        )}
      </CardContent>
    </Card>
  );
}

/** Who and which fund a month's PILA form pays, one row per person. */
function PilaBreakdown({ people }: { people: { user: { id: string; name: string }; days: number; ssFunds: { label: string; amount: number }[]; monthSs: number }[] }) {
  const labels = [...new Set(people.flatMap((p) => p.ssFunds.map((f) => f.label)))];
  const total = (l: string) => people.reduce((a, p) => a + (p.ssFunds.find((f) => f.label === l)?.amount ?? 0), 0);
  return (
    <div className="mt-1 w-full overflow-x-auto">
      <table className="w-full text-xs">
        <thead className="text-muted-foreground">
          <tr>
            <th className="py-1 pr-3 text-left font-normal">Persona</th>
            {labels.map((l) => (
              <th key={l} className="py-1 pr-3 text-right font-normal">
                {l}
              </th>
            ))}
            <th className="py-1 text-right font-normal">Total</th>
          </tr>
        </thead>
        <tbody className="font-mono tabular-nums">
          {people.map((p) => (
            <tr key={p.user.id} className="border-t border-border">
              <td className="py-1 pr-3 font-sans">
                {p.user.name}
                {p.days < 28 ? <span className="text-muted-foreground"> · {p.days} días</span> : null}
              </td>
              {labels.map((l) => (
                <td key={l} className="py-1 pr-3 text-right">
                  {money(p.ssFunds.find((f) => f.label === l)?.amount ?? 0)}
                </td>
              ))}
              <td className="py-1 text-right">{money(p.monthSs)}</td>
            </tr>
          ))}
          {people.length > 1 ? (
            <tr className="border-t border-border font-medium">
              <td className="py-1 pr-3 font-sans">Total</td>
              {labels.map((l) => (
                <td key={l} className="py-1 pr-3 text-right">
                  {money(total(l))}
                </td>
              ))}
              <td className="py-1 text-right">{money(people.reduce((a, p) => a + p.monthSs, 0))}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
