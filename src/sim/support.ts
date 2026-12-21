import type { Content, Crop, Marketing, Scenario, Stage, SupportProgram } from "../content/schema.ts";
import { Rng } from "./rng.ts";

export interface Loan { programId: string; principal: number; balance: number; annualRate: number; startMonth: number; graceMonths: number; repayMonths: number }

export interface Enrollment { program: SupportProgram; startMonth: number }

export interface ApplicationResult { programId: string; month: number; result: "selected" | "rejected" | "ineligible"; reason?: string }

/** 지원사업 상태: 선정된 사업, 대출, 연간 한도 사용량 */
export class SupportState {
  enrolled: Enrollment[] = [];
  loans: Loan[] = [];
  applications: ApplicationResult[] = [];
  private used = new Map<string, number>(); // `${programId}:${year}` → 올해 받은 금액

  constructor(private c: Content, private m: Marketing, private s: Scenario) {}

  /** 신청 → 자격 확인 → 선정 추첨 */
  apply(monthNo: number, calendarMonth: number, stage: Stage, rng: Rng) {
    for (const req of this.s.player.programs.filter((x) => x.applyMonth === monthNo)) {
      const prog = this.m.support.find((x) => x.id === req.id);
      if (!prog) continue;
      const why = this.ineligible(prog, monthNo, calendarMonth, stage);
      if (why) { this.applications.push({ programId: prog.id, month: monthNo, result: "ineligible", reason: why }); continue; }
      if (rng.next() >= prog.selectionRate) { this.applications.push({ programId: prog.id, month: monthNo, result: "rejected", reason: "경쟁에서 탈락" }); continue; }
      this.applications.push({ programId: prog.id, month: monthNo, result: "selected" });
      this.enrolled.push({ program: prog, startMonth: monthNo });
      for (const e of prog.effects) {
        if (e.type !== "loan") continue;
        const principal = Math.min(e.maxPrincipal, req.amount ?? e.maxPrincipal);
        this.loans.push({
          programId: prog.id, principal, balance: principal, annualRate: e.annualRate,
          startMonth: monthNo, graceMonths: Math.round(e.graceYears * 12), repayMonths: Math.round(e.repayYears * 12),
        });
      }
    }
  }

  ineligible(prog: SupportProgram, monthNo: number, calendarMonth: number, stage: Stage): string | undefined {
    const el = prog.eligibility;
    const pr = this.s.player.profile;
    const yearsFarming = pr.farmingYears + (monthNo - 1) / 12;
    if (this.enrolled.some((x) => x.program.id === prog.id)) return "이미 선정됨";
    if (!prog.applyMonths.includes(calendarMonth)) return "모집 기간 아님";
    if (pr.age < el.minAge || pr.age > el.maxAge) return `나이 조건 (${el.minAge}~${el.maxAge}세)`;
    if (yearsFarming > el.maxFarmingYears) return `영농 경력 ${el.maxFarmingYears}년 이하`;
    if (el.requiresFarmerRegistration && !(pr.farmerRegisteredMonth && pr.farmerRegisteredMonth <= monthNo)) return "농업경영체 미등록";
    if (pr.educationHours < el.requiresEducationHours) return `교육 ${el.requiresEducationHours}시간 미달`;
    const min = this.m.stages.find((x) => x.id === el.minStage);
    if (min && stage.order < min.order) return `사업 단계 '${min.name}' 이상 필요`;
    return undefined;
  }

  /** 생산 단가 배수: 비용 구성(농자재·노동·기계) 중 지원받는 부분만 줄어듦 */
  costMultiplier(crop: Crop): number {
    const shares = crop.costShares ?? this.c.economy.costShares;
    let cut = 0;
    for (const en of this.enrolled) for (const e of en.program.effects) {
      if (e.type === "costReduction") cut += (shares[e.component] ?? 0) * e.rate;
    }
    return Math.max(0, 1 - cut);
  }

  /** 매월 첫날: 정착지원금 */
  monthlyStipend(monthNo: number): number {
    let sum = 0;
    for (const en of this.enrolled) for (const e of en.program.effects) {
      if (e.type !== "stipend") continue;
      const yearIdx = Math.floor((monthNo - en.startMonth) / 12);
      sum += e.monthlyByYear[yearIdx] ?? 0;
    }
    return sum;
  }

  /** 매월 첫날: 대출 이자와 원금 상환 */
  loanPayments(monthNo: number): { interest: number; principal: number } {
    let interest = 0, principal = 0;
    for (const l of this.loans) {
      if (monthNo <= l.startMonth || l.balance <= 0) continue;
      interest += l.balance * (l.annualRate / 12);
      const since = monthNo - l.startMonth;
      if (since > l.graceMonths) {
        const pay = Math.min(l.balance, l.principal / l.repayMonths);
        l.balance -= pay; principal += pay;
      }
    }
    return { interest, principal };
  }

  /** 비용 환급·단위당 지원 (연간 한도 적용) */
  subsidy(target: "packaging" | "marketing" | "shipping", spent: number, units: number, year: number): number {
    let total = 0;
    for (const en of this.enrolled) for (const e of en.program.effects) {
      let amt = 0;
      if (e.type === "reimburse" && e.target === target) amt = spent * e.rate;
      else if (e.type === "perUnit" && e.target === target) amt = units * e.amount;
      else continue;
      const key = `${en.program.id}:${e.type}:${year}`;
      const left = Math.max(0, e.annualCap - (this.used.get(key) ?? 0));
      const give = Math.min(left, amt);
      this.used.set(key, (this.used.get(key) ?? 0) + give);
      total += give;
    }
    return total;
  }
}
