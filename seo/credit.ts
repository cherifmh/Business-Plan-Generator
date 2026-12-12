import { calculateLoanRepayment } from "@/utils/financialCalculations";

function initCredit(calculator: HTMLElement) {
  const form = calculator.querySelector("form")!;
  const results = calculator.querySelector<HTMLElement>("[data-credit-results]")!;
  const status = calculator.querySelector<HTMLElement>("[data-credit-status]")!;
  const body = results.querySelector("tbody")!;
  const arabic = document.documentElement.lang === "ar-TN";
  const money = new Intl.NumberFormat(arabic ? "ar-TN-u-nu-latn" : "fr-TN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const input = new FormData(form);
    const amount = Number(input.get("amount"));
    const months = Number(input.get("months"));
    const rate = Number(input.get("rate"));
    const schedule = calculateLoanRepayment(amount, months, rate, Math.ceil(months / 12));
    const totalInterest = schedule.reduce((sum, row) => sum + row.interest, 0);
    body.replaceChildren(...schedule.map(({ year, principal, interest, total, remainingBalance }) => {
      const row = document.createElement("tr");
      const heading = document.createElement("th");
      heading.scope = "row";
      heading.textContent = String(year);
      row.append(heading);
      for (const amount of [principal, interest, total, remainingBalance]) {
        row.insertCell().textContent = money.format(amount);
      }
      return row;
    }));
    status.textContent = arabic
      ? `مجموع الفوائد على ${months} شهرًا: ${money.format(totalInterest)} د.ت.`
      : `Intérêts sur ${months} mois\u00a0: ${money.format(totalInterest)} DT.`;
    results.hidden = false;
  });

  form.addEventListener("input", () => {
    results.hidden = true;
    status.textContent = "";
  });
  form.querySelector("fieldset")!.disabled = false;
}

const calculator = document.querySelector<HTMLElement>("[data-credit]");
if (calculator) initCredit(calculator);
