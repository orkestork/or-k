import type { HrProfile } from "@/types/work/domain";

export type PayrollParams = {
  year: number;
  minimumWage: number;
  transportAllowance: number;
  /** Company exempt from health 8.5%, SENA and ICBF for salaries < 10 SMMLV (art. 114-1 E.T.). */
  exempt: boolean;
  /** True when HR overrode the legal values for that year. */
  manual?: boolean;
};

/** SMMLV and transport allowance as decreed by the Government each year. */
export const LEGAL_PAYROLL: Record<number, { minimumWage: number; transportAllowance: number; source: string }> = {
  2024: { minimumWage: 1_300_000, transportAllowance: 162_000, source: "Decretos 2292 y 2293 de 2023" },
  2025: { minimumWage: 1_423_500, transportAllowance: 200_000, source: "Decretos 1572 y 1573 de 2024" },
  2026: {
    minimumWage: 1_750_905,
    transportAllowance: 249_095,
    source: "Decretos 1469 y 1470 de 2025, ratificado transitoriamente por el Decreto 0159 de 2026",
  },
};

/** Legal values for a year (the latest known one if that year isn't loaded yet). */
export function legalPayroll(year: number) {
  const known = Object.keys(LEGAL_PAYROLL).map(Number).sort((x, y) => x - y);
  const use = known.filter((y) => y <= year).at(-1) ?? known[0];
  return { year, ...LEGAL_PAYROLL[use], outdated: use !== year };
}

/**
 * Parameters in force for `year`: the legal values, unless HR set a manual
 * override for that same year. The exemption flag is the company's own.
 */
export function resolvePayroll(stored: Partial<PayrollParams> | null, year: number): PayrollParams & { source: string; outdated: boolean } {
  const legal = legalPayroll(year);
  const exempt = stored?.exempt ?? true;
  if (stored?.manual && stored.year === year && stored.minimumWage && stored.transportAllowance) {
    return { year, minimumWage: stored.minimumWage, transportAllowance: stored.transportAllowance, exempt, manual: true, source: "Valor manual de Talento humano", outdated: false };
  }
  return { year, minimumWage: legal.minimumWage, transportAllowance: legal.transportAllowance, exempt, manual: false, source: legal.source, outdated: legal.outdated };
}

export const DEFAULT_PAYROLL: PayrollParams = resolvePayroll(null, new Date().getFullYear());

/** ARL employer rate by risk class (Decreto 1772/1994). */
export const ARL_RATE = [0.00522, 0.01044, 0.02436, 0.0435, 0.0696] as const;
export const ARL_LABEL = ["I · Mínimo (oficina)", "II · Bajo", "III · Medio", "IV · Alto", "V · Máximo"];

export const isEmployment = (t: HrProfile["contractType"]) =>
  t === "indefinite" || t === "fixed" || t === "work" || t === "apprentice";

export type CostLine = { label: string; amount: number; hint?: string };

/**
 * Monthly cost of a person in Colombia (estimate).
 * Employment: salary + bonus + transport allowance + employer social security,
 * payroll taxes and benefits. Contractors: the fee, with the social security
 * they must pay themselves (40% IBC) shown for reference.
 */
/** The payments of a month, as HR confirms them: biweekly pays twice, everything else once. */
export const payParts = (frequency: string | null | undefined): { part: 1 | 2; label: string }[] =>
  frequency === "biweekly"
    ? [
        { part: 1, label: "1ª quincena" },
        { part: 2, label: "2ª quincena" },
      ]
    : [{ part: 1, label: "Pago del mes" }];

/** Benefits the payer confirms apart from the monthly payments, as parts of a pay confirmation. */
export const BENEFIT_PART = { prima: 3, cesantias: 4, interests: 5 } as const;
/** The monthly bonus, confirmed apart from the payment it goes with. */
export const BONUS_PART = 6;
/** The month's own payments: the fortnights (or the month's payment) and the bonus. */
export const isSalaryPart = (part: number) => part === 1 || part === 2 || part === BONUS_PART;

/** Takes the bonus out of the month's last payment, as a payment of its own that is confirmed apart. */
export function splitBonus<T extends { part: number; label: string; amount: number }>(payments: T[], bonus: number) {
  if (!(bonus > 0) || !payments.length) return payments.map((p) => ({ part: p.part, label: p.label, amount: p.amount }));
  const last = payments.length - 1;
  return [
    ...payments.map((p, i) => ({ part: p.part, label: p.label, amount: i === last ? p.amount - bonus : p.amount })),
    { part: BONUS_PART, label: "Bono", amount: bonus },
  ];
}

export type YearBenefit = { part: 3 | 4 | 5; period: string; label: string; amount: number; due: string };

/**
 * The benefits of a calendar year for a regular employee (Colombia, estimate): both primas,
 * the year's cesantías and their interest, prorated by the days worked (30-day months).
 * Apprentices and contractors have none.
 */
export function yearBenefits(
  p: Pick<HrProfile, "contractType" | "salary" | "transportAllowance" | "startDate" | "endDate">,
  params: PayrollParams,
  year: number,
): YearBenefit[] {
  const base = p.salary ?? 0;
  if (!base || !p.startDate || !isEmployment(p.contractType) || p.contractType === "apprentice") return [];
  const transport = (p.transportAllowance ?? base <= 2 * params.minimumWage) ? params.transportAllowance : 0;
  const pay = base + transport;
  const worked = (from: string, to: string) =>
    days360(p.startDate! > from ? p.startDate! : from, p.endDate && p.endDate < to ? p.endDate : to);
  const first = worked(`${year}-01-01`, `${year}-06-30`);
  const second = worked(`${year}-07-01`, `${year}-12-31`);
  const cesantias = (pay * (first + second)) / 360;
  return [
    { part: 3 as const, period: `${year}-06`, label: "Prima de junio", amount: Math.round((pay * first) / 360), due: `${year}-06-30` },
    { part: 3 as const, period: `${year}-12`, label: "Prima de diciembre", amount: Math.round((pay * second) / 360), due: `${year}-12-20` },
    { part: 4 as const, period: `${year}-12`, label: `Cesantías ${year}`, amount: Math.round(cesantias), due: `${year + 1}-02-14` },
    {
      part: 5 as const, period: `${year}-12`, label: `Intereses a cesantías ${year}`,
      amount: Math.round((cesantias * 0.12 * (first + second)) / 360), due: `${year + 1}-01-31`,
    },
  ].filter((b) => b.amount > 0);
}

/** One fund's monthly contribution in the PILA form, unrounded. */
export type PilaPart = { label: string; amount: number };

/**
 * What the PILA form charges for `days` worked (30-day month): each fund's
 * contribution is prorated and rounded up to the next $100, as the operators do.
 */
export function pilaAmount(parts: PilaPart[], days: number) {
  return parts.reduce((a, p) => a + Math.ceil((p.amount * Math.min(30, days)) / 30 / 100) * 100, 0);
}

export function monthlyCost(
  p: Pick<HrProfile, "contractType" | "salary" | "salaryPeriod" | "arlRiskLevel" | "transportAllowance" | "paysOwnSocialSecurity"> &
    Partial<Pick<HrProfile, "bonus">>,
  params: PayrollParams,
) {
  const base = p.salary ?? 0;
  if (!base) return null;
  const bonus = Math.max(0, p.bonus ?? 0);

  if (!isEmployment(p.contractType)) {
    const fee = base + bonus;
    const ibc = Math.max(params.minimumWage, fee * 0.4);
    const own = ibc * (0.125 + 0.16 + ARL_RATE[0]);
    return {
      kind: "contractor" as const,
      lines: [{ label: "Honorarios", amount: base }, ...(bonus ? [{ label: "Bono", amount: bonus }] : [])] as CostLine[],
      company: fee,
      employeeNet: fee,
      /** Paid through the PILA social-security form: none, contractors pay their own. */
      socialSecurity: [] as PilaPart[],
      reference: p.paysOwnSocialSecurity
        ? [{ label: "Seguridad social que paga el contratista (≈40% IBC)", amount: Math.round(own) }]
        : [],
    };
  }

  if (p.contractType === "apprentice") {
    // SENA apprentice: support payment + health and ARL only.
    const health = base * 0.125;
    const arl = base * ARL_RATE[(p.arlRiskLevel ?? 1) - 1];
    return {
      kind: "apprentice" as const,
      lines: [
        { label: "Apoyo de sostenimiento", amount: base } as CostLine,
        { label: "Salud (12.5%)", amount: Math.round(health) },
        { label: "ARL", amount: Math.round(arl) },
      ],
      company: Math.round(base + health + arl),
      employeeNet: base,
      socialSecurity: [
        { label: "Salud", amount: health },
        { label: "ARL", amount: arl },
      ] as PilaPart[],
      reference: [],
    };
  }

  const smmlv = params.minimumWage;
  // The bonus is paid apart from the salary (non-salary, art. 128 C.S.T.): no benefits, no payroll taxes.
  // Only the part above 40% of the total pay joins the social-security base (art. 30 Ley 1393/2010).
  const freeBonus = bonus;
  const salary = base;
  const excess = Math.max(0, freeBonus - 0.4 * (salary + freeBonus));
  const ibc = salary + excess;
  const transport = (p.transportAllowance ?? salary <= 2 * smmlv) ? params.transportAllowance : 0;
  const exempt = params.exempt && salary < 10 * smmlv;
  const risk = ARL_RATE[(p.arlRiskLevel ?? 1) - 1];
  const withTransport = salary + transport;

  const lines: CostLine[] = [
    { label: "Salario", amount: base },
    ...(freeBonus ? [{ label: "Bono extra", amount: freeBonus, hint: "aparte, sin prestaciones" }] : []),
    ...(transport ? [{ label: "Auxilio de transporte", amount: transport }] : []),
    ...(exempt ? [] : [{ label: "Salud empleador (8.5%)", amount: ibc * 0.085 }]),
    { label: "Pensión empleador (12%)", amount: ibc * 0.12 },
    { label: `ARL (${(risk * 100).toFixed(3)}%)`, amount: ibc * risk },
    { label: "Caja de compensación (4%)", amount: salary * 0.04 },
    ...(exempt ? [] : [{ label: "ICBF (3%) + SENA (2%)", amount: salary * 0.05 }]),
    { label: "Prima de servicios (8.33%)", amount: withTransport * 0.0833, hint: "provisión mensual" },
    { label: "Cesantías (8.33%)", amount: withTransport * 0.0833, hint: "provisión mensual" },
    { label: "Intereses a cesantías (1%)", amount: withTransport * 0.01, hint: "provisión mensual" },
    { label: "Vacaciones (4.17%)", amount: salary * 0.0417, hint: "provisión mensual" },
  ].map((l) => ({ ...l, amount: Math.round(l.amount) }));

  const solidarity = ibc >= 4 * smmlv ? 0.01 : 0;
  const deductions = ibc * (0.04 + 0.04 + solidarity);
  return {
    kind: "employee" as const,
    lines,
    company: lines.reduce((a, l) => a + l.amount, 0),
    /** Paid through the PILA form, by fund: employer contributions plus what is withheld from the person. */
    socialSecurity: [
      { label: "Salud", amount: ibc * ((exempt ? 0 : 0.085) + 0.04) },
      { label: "Pensión", amount: ibc * (0.12 + 0.04 + solidarity) },
      { label: "ARL", amount: ibc * risk },
      { label: "Caja de compensación", amount: salary * 0.04 },
      ...(exempt ? [] : [{ label: "ICBF y SENA", amount: salary * 0.05 }]),
    ] as PilaPart[],
    employeeNet: Math.round(withTransport + freeBonus - deductions),
    reference: [
      { label: `Descuentos al empleado: salud 4% + pensión 4%${solidarity ? " + FSP 1%" : ""}`, amount: Math.round(deductions) },
      ...(excess
        ? [{ label: "El bono supera el 40% de lo que gana la persona; ese excedente cotiza salud y pensión (Ley 1393 de 2010), pero no prestaciones", amount: Math.round(excess) }]
        : []),
    ],
    exempt,
  };
}

/* ------------------------------------------------ payments and benefits --- */

/** Days between two dates, both included, on the 30-day commercial calendar used for benefits (360 a year). */
export function days360(from: string, to: string) {
  if (to < from) return 0;
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  const last2 = new Date(y2, m2, 0).getDate();
  const a = Math.min(d1, 30);
  const b = d2 === last2 ? 30 : Math.min(d2, 30);
  return (y2 - y1) * 360 + (m2 - m1) * 30 + (b - a) + 1;
}

const later = (a: string, b: string) => (a > b ? a : b);
const sooner = (a: string, b: string) => (a < b ? a : b);

export type PayLine = { label: string; amount: number };
export type Payment = { label: string; window: string; due: string | null; lines: PayLine[]; net: number };
export type Benefit = { label: string; amount: number; accrued: number; due: string; note: string };

/**
 * What a person is paid each period and what the company owes in benefits (Colombia, estimate):
 * net pay per payment, prima (semiannual), cesantías and their interest (yearly), vacation pay
 * and what a settlement (liquidación) would add up to today. Not included: withholding tax,
 * overtime, incapacities and severance for dismissal without cause.
 */
export function payDetails(
  p: Pick<
    HrProfile,
    "contractType" | "salary" | "salaryPeriod" | "transportAllowance" | "paymentFrequency" | "payWindows" | "startDate" | "endDate"
  > &
    Partial<Pick<HrProfile, "bonus">>,
  params: PayrollParams,
  opts: { today: string; vacationDays: number },
) {
  const base = p.salary ?? 0;
  if (!base) return null;
  const { today } = opts;
  const bonus = Math.max(0, p.bonus ?? 0);
  const employment = isEmployment(p.contractType);
  const smmlv = params.minimumWage;
  const perDelivery = p.paymentFrequency === "per_delivery";
  const parts = p.paymentFrequency === "biweekly" ? 2 : 1;

  /** Next date a payment window closes, from today on. */
  const nextDue = (w: { from: number; to: number } | undefined) => {
    if (!w) return null;
    for (let k = 0; k < 2; k++) {
      const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + k, 1);
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const due = new Date(d.getFullYear(), d.getMonth(), Math.min(w.to, last)).toLocaleDateString("en-CA");
      if (due >= today) return due;
    }
    return null;
  };
  const windowLabel = (i: number) => {
    const w = p.payWindows?.[i];
    return w ? `del ${w.from} al ${w.to}` : "";
  };

  // Monthly pay and deductions.
  let monthly: PayLine[];
  let deductions: PayLine[] = [];
  let benefitBase = 0;
  if (!employment) {
    monthly = [{ label: "Honorarios", amount: base }, ...(bonus ? [{ label: "Bono", amount: bonus }] : [])];
  } else if (p.contractType === "apprentice") {
    monthly = [{ label: "Apoyo de sostenimiento", amount: base }];
  } else {
    const excess = Math.max(0, bonus - 0.4 * (base + bonus));
    const ibc = base + excess;
    const transport = (p.transportAllowance ?? base <= 2 * smmlv) ? params.transportAllowance : 0;
    monthly = [
      { label: "Salario", amount: base },
      ...(transport ? [{ label: "Auxilio de transporte", amount: transport }] : []),
      ...(bonus ? [{ label: "Bono extra", amount: bonus }] : []),
    ];
    deductions = [
      { label: "Salud (4%)", amount: -ibc * 0.04 },
      { label: "Pensión (4%)", amount: -ibc * 0.04 },
      ...(ibc >= 4 * smmlv ? [{ label: "Fondo de solidaridad (1%)", amount: -ibc * 0.01 }] : []),
    ];
    benefitBase = base + transport;
  }

  const payments: Payment[] = perDelivery
    ? []
    : Array.from({ length: parts }, (_, i) => {
        // The bonus is paid once a month, in full, with the last payment of the month.
        const isBonus = (l: PayLine) => l.label === "Bono extra" || l.label === "Bono";
        const lines = [...monthly, ...deductions]
          .filter((l) => !isBonus(l) || i === parts - 1)
          .map((l) => ({ ...l, amount: Math.round(isBonus(l) ? l.amount : l.amount / parts) }))
          .map((l) => (isBonus(l) && parts > 1 ? { ...l, label: `${l.label} (mensual)` } : l));
        return {
          label: parts === 2 ? (i ? "Segunda quincena" : "Primera quincena") : "Pago del mes",
          window: windowLabel(i),
          due: nextDue(p.payWindows?.[i]),
          lines,
          net: lines.reduce((a, l) => a + l.amount, 0),
        };
      });
  const monthlyNet = Math.round([...monthly, ...deductions].reduce((a, l) => a + l.amount, 0));

  // Benefits: regular employment contracts only (apprentices and contractors have none).
  const benefits: Benefit[] = [];
  let settlement: { lines: PayLine[]; total: number } | null = null;
  if (benefitBase && p.startDate) {
    const year = Number(today.slice(0, 4));
    const end = p.endDate ?? `${year}-12-31`;
    const firstHalf = today.slice(5) <= "06-30";
    const semFrom = firstHalf ? `${year}-01-01` : `${year}-07-01`;
    const semTo = firstHalf ? `${year}-06-30` : `${year}-12-31`;
    const workedIn = (from: string, to: string, upTo: string) => days360(later(from, p.startDate!), sooner(sooner(to, end), upTo));

    const primaDays = workedIn(semFrom, semTo, semTo);
    const primaSoFar = workedIn(semFrom, semTo, today);
    benefits.push({
      label: firstHalf ? "Prima de junio" : "Prima de diciembre",
      amount: Math.round((benefitBase * primaDays) / 360),
      accrued: Math.round((benefitBase * primaSoFar) / 360),
      due: firstHalf ? `${year}-06-30` : `${year}-12-20`,
      note: `Medio salario por semestre, proporcional a ${primaDays} días trabajados`,
    });

    const yearDays = workedIn(`${year}-01-01`, `${year}-12-31`, `${year}-12-31`);
    const yearSoFar = workedIn(`${year}-01-01`, `${year}-12-31`, today);
    const cesantias = (benefitBase * yearDays) / 360;
    const cesantiasSoFar = (benefitBase * yearSoFar) / 360;
    benefits.push({
      label: `Cesantías ${year}`,
      amount: Math.round(cesantias),
      accrued: Math.round(cesantiasSoFar),
      due: `${year + 1}-02-14`,
      note: "Un salario por año; se consignan al fondo de cesantías",
    });
    benefits.push({
      label: `Intereses a cesantías ${year}`,
      amount: Math.round((cesantias * 0.12 * yearDays) / 360),
      accrued: Math.round((cesantiasSoFar * 0.12 * yearSoFar) / 360),
      due: `${year + 1}-01-31`,
      note: "12% anual sobre las cesantías; se pagan directo a la persona",
    });

    const vacation = Math.max(0, opts.vacationDays) * (base / 30);
    const lines = [
      { label: `Prima (${primaSoFar} días del semestre)`, amount: Math.round((benefitBase * primaSoFar) / 360) },
      { label: `Cesantías (${yearSoFar} días del año)`, amount: Math.round(cesantiasSoFar) },
      { label: "Intereses a cesantías", amount: Math.round((cesantiasSoFar * 0.12 * yearSoFar) / 360) },
      { label: `Vacaciones pendientes (${Math.max(0, opts.vacationDays)} días)`, amount: Math.round(vacation) },
    ];
    settlement = { lines, total: lines.reduce((a, l) => a + l.amount, 0) };
  }

  return { kind: !employment ? ("contractor" as const) : p.contractType === "apprentice" ? ("apprentice" as const) : ("employee" as const), payments, monthlyNet, benefits, settlement, perDelivery };
}
